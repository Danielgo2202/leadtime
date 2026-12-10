"""Ritmo de demo para el stream SSE.

En modo determinista el análisis completo tarda ~50 ms y el progreso en vivo no se aprecia.
`pace_events` reprograma la entrega de los eventos con **duraciones mínimas por paso**:

- Cada evento tiene una hora objetivo = max(llegada real, regla de demo).
- Las reglas dependen de la hora *programada* de eventos previos (p. ej. `bom/done` no antes de
  `bom/running` + 2.5 s; cada categoría arranca escalonada). Si el LLM ya tardó más, la llegada
  real domina y no se añade espera extra.
- Los eventos se entregan en orden de hora objetivo (estable por orden de llegada), así que las
  categorías rápidas no quedan bloqueadas detrás de una lenta.

Solo lo usa el endpoint SSE (`main._event_stream`). `POST /api/analyze` nunca espera.
"""
from __future__ import annotations

import asyncio
import heapq
import itertools
import os
import re
from contextlib import aclosing
from typing import Any, AsyncIterator

from app.schemas import StreamEvent

# Segundos (antes de aplicar `scale`). Con 9 categorías el total ronda 17 s.
DEMO_DURATIONS: dict[str, float] = {
    "spec": 1.5,            # spec running → done
    "bom_gap": 0.2,         # spec done → bom running
    "bom": 2.5,             # bom running → done
    "first_category": 0.3,  # bom done → primera categoría
    "stagger": 1.0,         # separación entre arranques de categorías
    "risk_offset": 0.15,    # suppliers running → risk running (misma categoría)
    "suppliers": 2.0,       # suppliers running → done
    "risk": 1.2,            # risk running → done (por categoría)
    "rfq_gap": 0.2,         # max(suppliers done, risk done) → rfq running
    "rfq": 1.8,             # rfq running → done
    "narrative_gap": 0.2,   # último risk done por categoría → narrativa running
    "narrative": 2.0,       # narrativa running → done
    "final": 0.6,           # último evento → done final
}

_ELAPSED_RE = re.compile(r"Análisis completo en \d+(?:\.\d+)? s")


def demo_pacing_default() -> bool:
    """`LEADTIME_DEMO_PACING` (default "1"): ritmo de demo activado por defecto en el SSE."""
    return os.getenv("LEADTIME_DEMO_PACING", "1").strip().lower() not in {"0", "false", "no", "off", ""}


def resolve_pace(pace: str | None) -> bool:
    """`pace=demo|fast` → True si hay que espaciar. Valor ausente/desconocido → default del env."""
    value = (pace or "").strip().lower()
    if value == "demo":
        return True
    if value == "fast":
        return False
    return demo_pacing_default()


class DemoSchedule:
    """Calcula la hora objetivo (segundos desde el inicio) de cada evento."""

    def __init__(self, scale: float = 1.0, durations: dict[str, float] | None = None):
        self.d = {k: v * scale for k, v in (durations or DEMO_DURATIONS).items()}
        self.sched: dict[tuple[str, str | None, str], float] = {}
        self.slots: dict[str, float] = {}
        self.max_sched = 0.0

    def _get(self, step: str, cat: str | None, status: str) -> float | None:
        return self.sched.get((step, cat, status))

    def _slot(self, cat: str) -> float:
        if cat not in self.slots:
            base = (self._get("bom", None, "done") or 0.0) + self.d["first_category"]
            self.slots[cat] = base + len(self.slots) * self.d["stagger"]
        return self.slots[cat]

    def _rule(self, ev: StreamEvent) -> float:
        d, cat = self.d, (ev.category.value if ev.category else None)
        step, status = ev.step, ev.status
        g = self._get

        if step == "done":
            return self.max_sched + d["final"]
        if status == "error":  # informativo: junto al running del mismo paso
            return g(step, cat, "running") or 0.0
        if step == "spec":
            return 0.0 if status == "running" else (g("spec", None, "running") or 0.0) + d["spec"]
        if step == "bom":
            if status == "running":
                return (g("spec", None, "done") or 0.0) + d["bom_gap"]
            return (g("bom", None, "running") or 0.0) + d["bom"]
        if cat is None:  # narrativa global del riesgo
            if status == "running":
                cat_done = [t for (s, c, st), t in self.sched.items() if s == "risk" and c and st == "done"]
                return max(cat_done, default=0.0) + d["narrative_gap"]
            return (g("risk", None, "running") or 0.0) + d["narrative"]
        if step == "suppliers":
            if status == "running":
                return self._slot(cat)
            return (g("suppliers", cat, "running") or 0.0) + d["suppliers"]
        if step == "risk":
            if status == "running":
                return self._slot(cat) + d["risk_offset"]
            return (g("risk", cat, "running") or 0.0) + d["risk"]
        if step == "rfq":
            if status == "running":
                deps = [g("suppliers", cat, "done") or 0.0, g("risk", cat, "done") or 0.0]
                return max(deps) + d["rfq_gap"]
            return (g("rfq", cat, "running") or 0.0) + d["rfq"]
        return 0.0

    def schedule(self, ev: StreamEvent, arrival: float) -> float:
        target = max(arrival, self._rule(ev))
        key = (ev.step, ev.category.value if ev.category else None, ev.status)
        if ev.status != "error":
            self.sched[key] = target
        self.max_sched = max(self.max_sched, target)
        return target


_END = object()


async def pace_events(
    events: AsyncIterator[StreamEvent], *, scale: float = 1.0
) -> AsyncIterator[StreamEvent]:
    """Reentrega `events` con ritmo de demo. Cancelación/aclose → cancela el upstream limpio."""
    loop = asyncio.get_running_loop()
    start = loop.time()
    schedule = DemoSchedule(scale)
    inbox: asyncio.Queue[Any] = asyncio.Queue()

    async def produce() -> None:
        try:
            async with aclosing(events) as it:
                async for ev in it:
                    inbox.put_nowait((loop.time() - start, ev))
        finally:
            inbox.put_nowait(_END)

    producer = asyncio.create_task(produce())
    heap: list[tuple[float, int, StreamEvent]] = []
    seq = itertools.count()
    getter: asyncio.Task | None = None
    upstream_done = False
    try:
        while heap or not upstream_done:
            now = loop.time() - start
            if heap and heap[0][0] <= now:
                _, _, ev = heapq.heappop(heap)
                if ev.step == "done" and ev.status == "done" and ev.message:
                    ev = ev.model_copy(update={
                        "message": _ELAPSED_RE.sub(f"Análisis completo en {now:.1f} s", ev.message)
                    })
                yield ev
                continue
            if upstream_done:  # solo quedan eventos programados
                await asyncio.sleep(heap[0][0] - now)
                continue
            if getter is None:
                getter = asyncio.ensure_future(inbox.get())
            timeout = (heap[0][0] - now) if heap else None
            done, _ = await asyncio.wait({getter}, timeout=timeout)
            if not done:
                continue
            item, getter = getter.result(), None
            if item is _END:
                upstream_done = True
                await asyncio.wait({producer})
                if not producer.cancelled() and (exc := producer.exception()) is not None:
                    raise exc
                continue
            arrival, ev = item
            heapq.heappush(heap, (schedule.schedule(ev, arrival), next(seq), ev))
    finally:
        if getter is not None and not getter.done():
            getter.cancel()
        if not producer.done():
            producer.cancel()
        await asyncio.wait({producer}, timeout=6)
        if producer.done() and not producer.cancelled():
            producer.exception()  # marca como recuperada
