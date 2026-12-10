"""Camino LLM completo del pipeline con un cliente falso que responde según el agente."""
import asyncio
import json
import re
from datetime import date

from app import llm, pipeline
from app.agents import risk_analyst, supplier_scout
from app.agents.spec_parser import parse_spec_text, resolve_input
from app.bom_rules import build_bom
from app.schemas import Category, RiskReport, StreamEvent
from tests.fakes import _Block, _Resp

TODAY = date(2026, 12, 10)


class SmartFake:
    def __init__(self):
        self.spec = parse_spec_text(resolve_input(None, "hyperscale_texas"), TODAY)
        self.calls: list[dict] = []
        self.active = 0
        self.max_active = 0
        self.messages = self

    def _answer(self, system: str, user: str) -> str:
        spec = self.spec
        if system.startswith("Eres el Agente de Especificación"):
            return json.dumps(spec.model_dump(mode="json") | {"name": "Proyecto Texas LLM"})
        if system.startswith("Eres el Agente de BOM"):
            bom = build_bom(spec).model_dump(mode="json")
            for it in bom["items"]:
                it["description"] = "LLM " + it["description"]
            return "```json\n" + json.dumps(bom) + "\n```"
        if system.startswith("Eres el Agente de Proveedores"):
            cat = Category(re.search(r"Categoría: (\w+)", user).group(1))
            sl = supplier_scout.select_fallback(cat, spec).model_dump(mode="json")
            for s in sl["suppliers"]:
                s["why_relevant"] = "LLM " + s["why_relevant"]
            return json.dumps(sl)
        if system.startswith("Eres el Analista de Riesgo"):
            items = [risk_analyst.compute_item(c, spec, TODAY) for c in Category]
            rep = RiskReport(
                items=[i.model_copy(update={"explanation": "LLM explicación"}) for i in items],
                critical_path=[], summary="LLM resumen ejecutivo.",
            )
            return rep.model_dump_json()
        if system.startswith("Eres el Redactor de RFQ"):
            cat = re.search(r'BomItem:\s*\{\s*"category":\s*"(\w+)"', user).group(1)
            return json.dumps({"category": cat, "supplier_name": "X", "subject": f"RFQ LLM {cat}",
                               "body": "Body LLM"})
        raise AssertionError(f"prompt inesperado: {system[:40]}")

    async def create(self, **kwargs):
        self.calls.append(kwargs)
        self.active += 1
        self.max_active = max(self.max_active, self.active)
        try:
            await asyncio.sleep(0.01)
            return _Resp(content=[_Block(text=self._answer(kwargs["system"], kwargs["messages"][0]["content"]))])
        finally:
            self.active -= 1


async def test_pipeline_llm_path(monkeypatch):
    fake = SmartFake()
    monkeypatch.setattr(llm, "llm_available", lambda: True)
    monkeypatch.setattr(llm, "get_client", lambda: fake)
    events: list[StreamEvent] = []
    result = await pipeline.run_pipeline(scenario_id="hyperscale_texas", today=TODAY, on_event=events.append)

    n = len(result.bom.items)
    assert len(fake.calls) == 1 + 1 + n + 1 + n      # spec, bom, scouts, narrativa, rfqs
    assert fake.max_active > 1                        # paralelismo real por categoría
    assert result.spec.name == "Proyecto Texas LLM"
    assert all(i.description.startswith("LLM ") for i in result.bom.items)
    assert all(s.why_relevant.startswith("LLM ") for sl in result.suppliers for s in sl.suppliers)
    assert all(i.explanation == "LLM explicación" for i in result.risk.items)
    assert result.risk.summary == "LLM resumen ejecutivo."
    assert result.risk.critical_path                   # recalculado en Python, no el [] del LLM
    for sl, rfq in zip(result.suppliers, result.rfqs):
        assert rfq.subject == f"RFQ LLM {rfq.category.value}"
        assert rfq.supplier_name == sl.suppliers[0].name
    agent_done = [e for e in events if e.status == "done" and e.step != "done"
                  and not (e.step == "risk" and e.category)]
    assert all("(LLM)" in e.message for e in agent_done), [e.message for e in agent_done]
