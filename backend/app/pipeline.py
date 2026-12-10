"""Orquestador de LeadTime.

spec → bom → por categoría en paralelo: (supplier_scout ‖ riesgo determinista) → rfq_writer
                 └─ en paralelo: narrativa del risk_analyst (una llamada para todo el reporte)

Cada paso emite `StreamEvent`s (listos para SSE). Convenciones:
- `running` al empezar, `done` al terminar con `data` = payload del paso (model_dump JSON).
- `message` indica si vino del LLM o del fallback determinista (y por qué).
- Si un agente revienta de forma inesperada se emite `error` (informativo) y luego `done`
  con el resultado del fallback: ningún fallo de un agente rompe el flujo.
- Al final: `step="done", status="done"` con `data` = AnalysisResult completo.
"""
from __future__ import annotations

import asyncio
import inspect
import logging
import time
from datetime import date
from typing import Any, AsyncIterator, Awaitable, Callable, TypeVar

from app import llm
from app.agents import bom_builder, rfq_writer, risk_analyst, spec_parser, supplier_scout
from app.agents.base import Outcome
from app.bom_rules import build_bom
from app.schemas import (
    AnalysisResult, BomItem, Category, ProjectSpec, RiskItem, Rfq, SpecInput, StreamEvent,
    SupplierShortlist,
)

log = logging.getLogger("leadtime.pipeline")

EventHandler = Callable[[StreamEvent], Awaitable[None] | None]
T = TypeVar("T")


def _describe(outcome: Outcome[Any], label: str) -> str:
    if outcome.fallback:
        return f"{label} (fallback determinista: {outcome.note or 'sin detalle'})"
    tag = "LLM · doble validación" if outcome.verified else "LLM"
    return f"{label} ({tag})" + (f" — ajustes: {outcome.note}" if outcome.note else "")


class _Run:
    def __init__(self, on_event: EventHandler | None, today: date, use_llm: bool):
        self.on_event = on_event
        self.today = today
        self.use_llm = use_llm

    async def emit(
        self,
        step: str,
        status: str,
        category: Category | None = None,
        data: dict | None = None,
        message: str | None = None,
    ) -> None:
        if self.on_event is None:
            return
        event = StreamEvent(step=step, status=status, category=category, data=data, message=message)
        try:
            res = self.on_event(event)
            if inspect.isawaitable(res):
                await res
        except Exception:  # un consumidor roto no debe tumbar el análisis
            log.exception("on_event falló para %s/%s", step, status)

    async def guarded(
        self,
        step: str,
        category: Category | None,
        agent: Callable[[], Awaitable[Outcome[T]]],
        fallback: Callable[[], T],
    ) -> Outcome[T]:
        """Ejecuta un agente; ante una excepción inesperada usa el fallback determinista."""
        try:
            return await agent()
        except Exception as exc:
            log.exception("agente %s[%s] falló", step, category.value if category else "-")
            await self.emit(step, "error", category,
                            message=f"{type(exc).__name__}: {exc}; se usa fallback determinista")
            return Outcome(fallback(), "fallback", f"error inesperado: {exc}")


async def run_pipeline(
    text: str | None = None,
    scenario_id: str | None = None,
    *,
    today: date | None = None,
    use_llm: bool | None = None,
    on_event: EventHandler | None = None,
    spec_input: SpecInput | None = None,
) -> AnalysisResult:
    """Corre el análisis completo. `use_llm=None` → usa LLM solo si hay API key.

    Prioridad de entrada: `spec_input` (formulario, sin LLM) > `scenario_id` > `text`.
    """
    started = time.perf_counter()
    today = today or date.today()
    use_llm = llm.llm_available() if use_llm is None else (use_llm and llm.llm_available())
    run = _Run(on_event, today, use_llm)
    dv = llm.get_double_validate_mode()
    dv_suffix = f", doble validación: {dv}" if dv != "off" else ""
    mode = (
        f"modo LLM ({llm.get_provider()}/{llm.get_model()}{dv_suffix})"
        if use_llm
        else "modo determinista (sin LLM)"
    )

    # ---------------------------------------------------------------- 1. spec
    if spec_input is not None:
        # Formulario: conversión determinista, nunca llama al LLM.
        await run.emit("spec", "running", message=f"Leyendo datos del formulario — {mode}")
        spec = spec_parser.spec_from_input(spec_input, today)
        await run.emit("spec", "done", data=spec.model_dump(mode="json"),
                       message="Especificación lista (datos del formulario, sin LLM)")
    else:
        await run.emit("spec", "running", message=f"Interpretando el proyecto — {mode}")
        try:
            source_text = spec_parser.resolve_input(text, scenario_id)
        except (KeyError, ValueError) as exc:
            await run.emit("spec", "error", message=str(exc))
            raise
        spec_out = await run.guarded(
            "spec", None,
            lambda: spec_parser.run(source_text, today=today, use_llm=use_llm),
            lambda: spec_parser.parse_spec_text(source_text, today),
        )
        spec = spec_out.value
        await run.emit("spec", "done", data=spec.model_dump(mode="json"),
                       message=_describe(spec_out, "Especificación lista"))

    # ----------------------------------------------------------------- 2. bom
    await run.emit("bom", "running", message="Calculando qué equipos de entrega lenta necesitas y cuántos")
    bom_out = await run.guarded(
        "bom", None,
        lambda: bom_builder.run(spec, use_llm=use_llm),
        lambda: build_bom(spec),
    )
    bom = bom_out.value
    await run.emit("bom", "done", data=bom.model_dump(mode="json"),
                   message=_describe(bom_out, f"BOM listo: {len(bom.items)} categorías"))

    # --------------------------------- 3/4/5. por categoría en paralelo + narrativa
    loop = asyncio.get_running_loop()
    risk_futures: dict[Category, asyncio.Future[RiskItem | None]] = {
        item.category: loop.create_future() for item in bom.items
    }

    async def compute_risk(item: BomItem) -> RiskItem | None:
        cat = item.category
        await run.emit("risk", "running", cat, message="Calculando fecha 'pedir antes de'")
        try:
            risk_item = risk_analyst.compute_item(cat, spec, today)
        except Exception as exc:
            log.exception("cálculo de riesgo falló para %s", cat.value)
            await run.emit("risk", "error", cat, message=f"{type(exc).__name__}: {exc}")
            risk_item = None
        else:
            await run.emit("risk", "done", cat, data=risk_item.model_dump(mode="json"),
                           message=f"Riesgo {risk_item.risk.value}: pedir antes de {risk_item.order_by}")
        risk_futures[cat].set_result(risk_item)
        return risk_item

    async def scout(item: BomItem) -> SupplierShortlist:
        cat = item.category
        await run.emit("suppliers", "running", cat, message="Buscando proveedores")
        out = await run.guarded(
            "suppliers", cat,
            lambda: supplier_scout.run(cat, spec, item, use_llm=use_llm),
            lambda: supplier_scout.select_fallback(cat, spec, item),
        )
        await run.emit("suppliers", "done", cat, data=out.value.model_dump(mode="json"),
                       message=_describe(out, f"{len(out.value.suppliers)} proveedores"))
        return out.value

    async def category_flow(item: BomItem) -> tuple[SupplierShortlist, Rfq | None]:
        shortlist, risk_item = await asyncio.gather(scout(item), compute_risk(item))
        if risk_item is None:
            return shortlist, None
        cat = item.category
        supplier = shortlist.suppliers[0] if shortlist.suppliers else None
        await run.emit("rfq", "running", cat,
                       message=f"Redactando RFQ para {supplier.name if supplier else 'proveedor'}")
        out = await run.guarded(
            "rfq", cat,
            lambda: rfq_writer.run(spec, item, supplier, risk_item, use_llm=use_llm),
            lambda: rfq_writer.template_rfq(spec, item, supplier, risk_item),
        )
        await run.emit("rfq", "done", cat, data=out.value.model_dump(mode="json"),
                       message=_describe(out, "RFQ listo"))
        return shortlist, out.value

    async def narrative():
        computed = [r for r in await asyncio.gather(*risk_futures.values()) if r is not None]
        await run.emit("risk", "running", message="Redactando análisis de riesgo y resumen ejecutivo")
        out = await run.guarded(
            "risk", None,
            lambda: risk_analyst.run(spec, computed, today=today, use_llm=use_llm),
            lambda: risk_analyst.fallback_report(computed, spec, today),
        )
        await run.emit("risk", "done", data=out.value.model_dump(mode="json"),
                       message=_describe(out, "Reporte de riesgo listo"))
        return out.value

    risk_report, *flows = await asyncio.gather(narrative(), *(category_flow(i) for i in bom.items))

    result = AnalysisResult(
        spec=spec,
        bom=bom,
        suppliers=[shortlist for shortlist, _ in flows],
        risk=risk_report,
        rfqs=[rfq for _, rfq in flows if rfq is not None],
    )
    elapsed = time.perf_counter() - started
    await run.emit("done", "done", data=result.model_dump(mode="json"),
                   message=f"Análisis completo en {elapsed:.1f} s — {mode}")
    return result


_SENTINEL = object()


async def stream_pipeline(
    text: str | None = None,
    scenario_id: str | None = None,
    *,
    today: date | None = None,
    use_llm: bool | None = None,
    spec_input: SpecInput | None = None,
) -> AsyncIterator[StreamEvent]:
    """Versión async-generator (para SSE). Errores fatales → evento final done/error."""
    queue: asyncio.Queue[Any] = asyncio.Queue()
    task = asyncio.create_task(
        run_pipeline(text, scenario_id, today=today, use_llm=use_llm, on_event=queue.put,
                     spec_input=spec_input)
    )
    task.add_done_callback(lambda _t: queue.put_nowait(_SENTINEL))
    try:
        while True:
            event = await queue.get()
            if event is _SENTINEL:
                break
            yield event
        exc = None if task.cancelled() else task.exception()
        if exc is not None:
            yield StreamEvent(step="done", status="error", message=f"{type(exc).__name__}: {exc}")
    finally:
        if not task.done():
            # Consumidor desconectado/cancelado: cancela el análisis y espera a que termine
            # (acotado) para no dejar tareas colgadas ni excepciones sin recuperar.
            task.cancel()
            await asyncio.wait({task}, timeout=5)
        if task.done() and not task.cancelled():
            task.exception()  # marca la excepción como recuperada (evita warnings en el log)
