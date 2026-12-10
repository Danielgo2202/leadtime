"""API HTTP de LeadTime.

Endpoints:
- GET  /api/health           → estado y modo (LLM o determinista).
- GET  /api/scenarios        → escenarios precargados para el demo.
- POST /api/analyze          → AnalyzeRequest → AnalysisResult (bloqueante).
- GET  /api/analyze/stream   → SSE con un StreamEvent (JSON) por mensaje; el último es step="done".

Arranque (desde backend/): uvicorn app.main:app --reload --port 8000
"""
from __future__ import annotations

import asyncio
import logging
import os
from contextlib import aclosing
from typing import AsyncIterator

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from sse_starlette import EventSourceResponse, ServerSentEvent

from app import llm  # importar llm carga .env
from app.data import get_scenario, load_scenarios
from app.pipeline import run_pipeline, stream_pipeline
from app.schemas import AnalysisResult, AnalyzeRequest, StreamEvent

log = logging.getLogger("leadtime.api")

MAX_TEXT_CHARS = 5000
SSE_PING_SECONDS = 15
SSE_RETRY_MS = 3000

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


class Scenario(BaseModel):
    id: str
    label: str
    text: str


# ------------------------------------------------------------------ validación de entrada
class InputError(ValueError):
    """Entrada inválida (ni texto ni escenario, escenario inexistente, texto demasiado largo)."""


def validate_input(text: str | None, scenario_id: str | None) -> tuple[str | None, str | None]:
    """Normaliza y valida la entrada. Devuelve (text, scenario_id) listos para el pipeline."""
    text = text.strip() if text else None
    scenario_id = scenario_id.strip() if scenario_id else None
    if scenario_id:
        try:
            get_scenario(scenario_id)
        except KeyError as exc:
            raise InputError(exc.args[0]) from None
        return None, scenario_id
    if not text:
        raise InputError("Se requiere `text` (descripción del proyecto) o `scenario_id`.")
    if len(text) > MAX_TEXT_CHARS:
        raise InputError(f"`text` demasiado largo ({len(text)} caracteres; máximo {MAX_TEXT_CHARS}).")
    return text, None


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
    )


@app.get("/api/scenarios", response_model=list[Scenario])
async def scenarios() -> list[Scenario]:
    return [Scenario(id=sc["id"], label=sc["label"], text=sc["text"]) for sc in load_scenarios()]


@app.post("/api/analyze", response_model=AnalysisResult)
async def analyze(req: AnalyzeRequest) -> AnalysisResult:
    try:
        text, scenario_id = validate_input(req.text, req.scenario_id)
    except InputError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from None
    try:
        return await run_pipeline(text, scenario_id)
    except (KeyError, ValueError) as exc:  # no debería ocurrir tras validate_input
        raise HTTPException(status_code=400, detail=str(exc)) from None


def _sse(event: StreamEvent, event_id: int) -> ServerSentEvent:
    # Sin `event:` → el navegador lo entrega en EventSource.onmessage.
    return ServerSentEvent(data=event.model_dump_json(), id=str(event_id), retry=SSE_RETRY_MS)


async def _event_stream(text: str | None, scenario_id: str | None) -> AsyncIterator[ServerSentEvent]:
    event_id = 0
    try:
        text, scenario_id = validate_input(text, scenario_id)
    except InputError as exc:
        yield _sse(StreamEvent(step="done", status="error", message=str(exc)), event_id)
        return
    try:
        async with aclosing(stream_pipeline(text, scenario_id)) as events:
            async for event in events:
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
) -> EventSourceResponse:
    return EventSourceResponse(
        _event_stream(text, scenario_id),
        ping=SSE_PING_SECONDS,
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
