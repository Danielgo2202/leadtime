"""API HTTP de LeadTime.

Endpoints:
- GET  /api/health           → estado y modo (LLM o determinista).
- GET  /api/scenarios        → escenarios precargados para el demo.
- POST /api/analyze          → AnalyzeRequest → AnalysisResult (bloqueante, nunca espera).
- GET  /api/analyze/stream   → SSE con un StreamEvent (JSON) por mensaje; el último es step="done".
                               Entrada: ?spec=<JSON SpecInput> | ?scenario_id= | ?text=
                               (prioridad spec > scenario_id > text); ?pace=demo|fast.

Arranque (desde backend/): uvicorn app.main:app --reload --port 8000
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import re
from datetime import date
from contextlib import aclosing
from typing import AsyncIterator

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ValidationError
from sse_starlette import EventSourceResponse, ServerSentEvent

from app import llm  # importar llm carga .env
from app import pacing
from app.agents.spec_parser import form_from_text
from app.data import get_scenario, load_scenarios
from app.pipeline import run_pipeline, stream_pipeline
from app.schemas import AnalysisResult, AnalyzeRequest, SpecInput, StreamEvent

log = logging.getLogger("leadtime.api")

MAX_TEXT_CHARS = 5000
SSE_PING_SECONDS = 15
SSE_RETRY_MS = 3000
DEMO_PACE_SCALE = 1.0  # factor sobre pacing.DEMO_DURATIONS (los tests lo reducen)

DEFAULT_CORS_ORIGINS = ("http://localhost:3000", "http://127.0.0.1:3000")


def _cors_origins() -> list[str]:
    raw = (os.getenv("CORS_ORIGINS") or "").strip()
    if not raw:
        return list(DEFAULT_CORS_ORIGINS)
    origins = [o.strip() for o in raw.split(",") if o.strip()]
    return origins or list(DEFAULT_CORS_ORIGINS)


app = FastAPI(
    title="LeadTime API",
    version="0.1.0",
    description="Copiloto de compras para equipos críticos de data centers.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins(),
    # localhost / 127.0.0.1 en cualquier puerto (el frontend puede correr en otro puerto).
    allow_origin_regex=r"^https?://(localhost|127\.0\.0\.1)(:\d+)?$",
    allow_credentials=False,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["*"],
)


# ------------------------------------------------------------------ modelos de respuesta
class Health(BaseModel):
    status: str
    llm_enabled: bool
    provider: str            # vertex | anthropic | gemini | ollama | none
    model: str
    web_search: bool
    double_validate: str = "critical"
    mode: str                # "llm" | "deterministic"
    reason: str | None = None  # por qué no hay LLM (si llm_enabled=false)
    demo_pacing: bool        # ritmo de demo por defecto en el SSE (LEADTIME_DEMO_PACING)


class Scenario(BaseModel):
    id: str
    label: str
    text: str
    form: SpecInput          # prellenado equivalente para el formulario


# ------------------------------------------------------------------ validación de entrada
class InputError(ValueError):
    """Entrada inválida (ni texto ni escenario, escenario inexistente, texto demasiado largo)."""


_FIELD_LABELS = {
    "name": "nombre", "it_load_mw": "carga IT (MW)", "location": "ubicación", "country": "país",
    "cooling": "enfriamiento", "target_energization": "fecha de energización",
    "redundancy": "redundancia", "liquid_fraction": "fracción líquida",
}


def _num(x) -> str:
    return f"{x:g}" if isinstance(x, (int, float)) else str(x)


def _options_es(expected: str) -> str:
    """"'air', 'liquid' or 'hybrid'" (texto de Pydantic) → "air, liquid o hybrid"."""
    opts = [o.strip().strip("'\"") for o in re.split(r",| or ", expected) if o.strip()]
    if len(opts) <= 1:
        return "".join(opts)
    return ", ".join(opts[:-1]) + " o " + opts[-1]


def _error_text(err: dict) -> str:
    etype, ctx = err.get("type", ""), err.get("ctx") or {}
    if etype == "missing":
        return "es obligatorio"
    if etype == "greater_than":
        return f"debe ser mayor que {_num(ctx.get('gt'))}"
    if etype == "greater_than_equal":
        return f"debe ser mayor o igual que {_num(ctx.get('ge'))}"
    if etype == "less_than":
        return f"debe ser menor que {_num(ctx.get('lt'))}"
    if etype == "less_than_equal":
        return f"debe ser menor o igual que {_num(ctx.get('le'))}"
    if etype in {"float_parsing", "float_type", "finite_number"}:
        return "debe ser un número"
    if etype.startswith("date"):
        return "debe ser una fecha válida YYYY-MM-DD"
    if etype in {"enum", "literal_error"}:
        return f"valor no válido (opciones: {_options_es(str(ctx.get('expected', '')))})"
    if etype in {"string_type", "string_parsing"}:
        return "debe ser texto"
    if etype == "extra_forbidden":
        return "campo no permitido"
    return err.get("msg", "valor no válido")


_LOCATION_REQUIRED = "ubicación (`location`): es obligatorio"
_AIR_WITH_LIQUID = ("fracción líquida (`liquid_fraction`): con enfriamiento por aire (`air`) debe ser 0 o "
                    "quedar vacía; si parte de la carga usa líquido, elige enfriamiento híbrido (`hybrid`)")


def _cross_field_errors(payload: dict) -> list[str]:
    """Reglas que Pydantic no cubre: ubicación vacía y aire con fracción líquida > 0."""
    errors = []
    loc = payload.get("location")
    if isinstance(loc, str) and not loc.strip():
        errors.append(_LOCATION_REQUIRED)
    lf = payload.get("liquid_fraction")
    if payload.get("cooling") == "air" and isinstance(lf, (int, float)) and not isinstance(lf, bool) and lf > 0:
        errors.append(_AIR_WITH_LIQUID)
    return errors


def _spec_error_message(parts: list[str]) -> str:
    return "Formulario inválido: " + "; ".join(parts) + "."


def format_spec_error(exc: ValidationError, extra: list[str] | None = None) -> str:
    """ValidationError de SpecInput → mensaje legible en español indicando qué campo falló.

    `extra` añade errores de reglas entre campos para reportarlos todos a la vez.
    """
    parts: list[str] = []
    for err in exc.errors():
        loc = [str(x) for x in err.get("loc", ()) if x != "spec"]
        field = loc[0] if loc else ""
        if err.get("type") == "model_type" or not field:
            parts.append("`spec` debe ser un objeto JSON con los campos del formulario")
            continue
        label = _FIELD_LABELS.get(field, field)
        parts.append(f"{label} (`{'.'.join(loc)}`): {_error_text(err)}")
    for e in extra or []:
        if e not in parts:
            parts.append(e)
    return _spec_error_message(parts)


def parse_spec_param(raw: str) -> SpecInput:
    """`?spec=<JSON>` → SpecInput. Errores → InputError con mensaje en español."""
    try:
        payload = json.loads(raw)
    except json.JSONDecodeError as exc:
        raise InputError(f"`spec` no es JSON válido ({exc.msg}, posición {exc.pos}).") from None
    if not isinstance(payload, dict):
        raise InputError("`spec` debe ser un objeto JSON con los campos del formulario.")
    extra = _cross_field_errors(payload)
    try:
        spec = SpecInput.model_validate(payload)
    except ValidationError as exc:
        raise InputError(format_spec_error(exc, extra)) from None
    if extra:
        raise InputError(_spec_error_message(extra))
    return spec


def validate_input(
    text: str | None, scenario_id: str | None, spec: SpecInput | None = None
) -> tuple[str | None, str | None, SpecInput | None]:
    """Normaliza y valida la entrada. Prioridad: spec > scenario_id > text.

    Devuelve (text, scenario_id, spec) con solo uno de los tres distinto de None.
    """
    if spec is not None:
        extra = _cross_field_errors(spec.model_dump(mode="json"))
        if extra:
            raise InputError(_spec_error_message(extra))
        return None, None, spec
    text = text.strip() if text else None
    scenario_id = scenario_id.strip() if scenario_id else None
    if scenario_id:
        try:
            get_scenario(scenario_id)
        except KeyError as exc:
            raise InputError(exc.args[0]) from None
        return None, scenario_id, None
    if not text:
        raise InputError("Se requiere `spec` (formulario), `text` (descripción del proyecto) o `scenario_id`.")
    if len(text) > MAX_TEXT_CHARS:
        raise InputError(f"`text` demasiado largo ({len(text)} caracteres; máximo {MAX_TEXT_CHARS}).")
    return text, None, None


# ------------------------------------------------------------------ endpoints
@app.get("/api/health", response_model=Health)
async def health() -> Health:
    info = llm.describe()
    return Health(
        status="ok",
        llm_enabled=info["llm_enabled"],
        provider=info["provider"],
        model=info["model"],
        web_search=info["web_search"],
        double_validate=info["double_validate"],
        mode="llm" if info["llm_enabled"] else "deterministic",
        reason=info["reason"],
        demo_pacing=pacing.demo_pacing_default(),
    )


@app.get("/api/scenarios", response_model=list[Scenario])
async def scenarios() -> list[Scenario]:
    today = date.today()
    return [
        Scenario(id=sc["id"], label=sc["label"], text=sc["text"], form=form_from_text(sc["text"], today))
        for sc in load_scenarios()
    ]


@app.post("/api/analyze", response_model=AnalysisResult)
async def analyze(req: AnalyzeRequest) -> AnalysisResult:
    try:
        text, scenario_id, spec = validate_input(req.text, req.scenario_id, req.spec)
    except InputError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    try:
        return await run_pipeline(text, scenario_id, spec_input=spec)
    except (KeyError, ValueError) as exc:  # no debería ocurrir tras validate_input
        raise HTTPException(status_code=400, detail=str(exc)) from None


def _sse(event: StreamEvent, event_id: int) -> ServerSentEvent:
    # Sin `event:` → el navegador lo entrega en EventSource.onmessage.
    return ServerSentEvent(data=event.model_dump_json(), id=str(event_id), retry=SSE_RETRY_MS)


async def _event_stream(
    text: str | None,
    scenario_id: str | None,
    spec: str | SpecInput | None = None,
    *,
    paced: bool = False,
) -> AsyncIterator[ServerSentEvent]:
    event_id = 0
    try:
        spec_input = parse_spec_param(spec) if isinstance(spec, str) else spec
        text, scenario_id, spec_input = validate_input(text, scenario_id, spec_input)
    except InputError as exc:
        yield _sse(StreamEvent(step="done", status="error", message=str(exc)), event_id)
        return
    events = stream_pipeline(text, scenario_id, spec_input=spec_input)
    if paced:
        events = pacing.pace_events(events, scale=DEMO_PACE_SCALE)
    try:
        async with aclosing(events) as it:
            async for event in it:
                yield _sse(event, event_id)
                event_id += 1
    except asyncio.CancelledError:
        # Cliente desconectado: aclosing cancela la tarea del pipeline; sin traceback.
        log.info("cliente SSE desconectado; análisis cancelado")
        raise
    except Exception as exc:  # defensivo: stream_pipeline ya convierte errores en done/error
        log.exception("error inesperado en el stream")
        yield _sse(StreamEvent(step="done", status="error", message=f"{type(exc).__name__}: {exc}"),
                   event_id)


@app.get("/api/analyze/stream")
async def analyze_stream(
    text: str | None = Query(default=None, description="Descripción libre del proyecto"),
    scenario_id: str | None = Query(default=None, description="ID de demo_scenarios.json"),
    spec: str | None = Query(default=None, description="JSON (URL-encoded) de SpecInput; gana sobre los demás"),
    pace: str | None = Query(default=None, description="demo | fast (default: LEADTIME_DEMO_PACING)"),
) -> EventSourceResponse:
    spec = spec if spec and spec.strip() else None
    return EventSourceResponse(
        _event_stream(text, scenario_id, spec, paced=pacing.resolve_pace(pace)),
        ping=SSE_PING_SECONDS,
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
