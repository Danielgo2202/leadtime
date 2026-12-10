import json
from datetime import date

import pytest

from app import llm, pipeline
from app.agents import supplier_scout
from app.schemas import AnalysisResult, Category, RiskLevel, StreamEvent

TODAY = date(2026, 12, 10)


@pytest.mark.parametrize("scenario_id", ["hyperscale_texas", "colo_virginia", "edge_mexico"])
async def test_scenarios_offline_end_to_end(scenario_id):
    events: list[StreamEvent] = []
    result = await pipeline.run_pipeline(
        scenario_id=scenario_id, today=TODAY, use_llm=False, on_event=events.append
    )
    AnalysisResult.model_validate_json(result.model_dump_json())  # round-trip del contrato
    cats = [i.category for i in result.bom.items]
    assert [s.category for s in result.suppliers] == cats
    assert [r.category for r in result.rfqs] == cats
    assert [r.category for r in result.risk.items] == cats
    for sl, rfq in zip(result.suppliers, result.rfqs):
        assert rfq.supplier_name == sl.suppliers[0].name
    # eventos
    assert events[0].step == "spec" and events[0].status == "running"
    assert events[-1].step == "done" and events[-1].status == "done"
    assert AnalysisResult.model_validate(events[-1].data) == result
    for step in ("suppliers", "rfq"):
        done = {e.category for e in events if e.step == step and e.status == "done"}
        assert done == set(cats)
    assert any(e.step == "risk" and e.category is None and e.status == "done" for e in events)
    assert not any(e.status == "error" for e in events)


async def test_texas_offline_content():
    result = await pipeline.run_pipeline(scenario_id="hyperscale_texas", today=TODAY, use_llm=False)
    assert result.spec.it_load_mw == 200
    assert result.risk.critical_path[0] == Category.large_power_transformer
    by_cat = {i.category: i for i in result.risk.items}
    assert by_cat[Category.large_power_transformer].risk == RiskLevel.critical
    assert result.disclaimer.startswith("Estimaciones para planificación")


async def test_virginia_has_no_cdu():
    result = await pipeline.run_pipeline(scenario_id="colo_virginia", today=TODAY, use_llm=False)
    assert Category.cdu not in {i.category for i in result.bom.items}


async def test_free_text_offline():
    result = await pipeline.run_pipeline(text="100MW Texas liquid cooling Q4 2027", today=TODAY)
    assert result.spec.it_load_mw == 100
    assert len(result.rfqs) == len(result.bom.items)


async def test_agent_crash_does_not_break_flow(monkeypatch):
    async def boom(*args, **kwargs):
        raise RuntimeError("scout roto")

    monkeypatch.setattr(supplier_scout, "run", boom)
    events: list[StreamEvent] = []
    result = await pipeline.run_pipeline(
        scenario_id="edge_mexico", today=TODAY, use_llm=False, on_event=events.append
    )
    errors = [e for e in events if e.status == "error"]
    assert errors and all(e.step == "suppliers" for e in errors)
    assert all(sl.suppliers for sl in result.suppliers)  # fallback del seed


async def test_broken_event_handler_is_ignored():
    def bad_handler(_event):
        raise ValueError("consumidor roto")

    result = await pipeline.run_pipeline(
        scenario_id="hyperscale_texas", today=TODAY, use_llm=False, on_event=bad_handler
    )
    assert result.rfqs


async def test_unknown_scenario_raises():
    with pytest.raises(KeyError):
        await pipeline.run_pipeline(scenario_id="nope", today=TODAY, use_llm=False)


async def test_stream_pipeline_yields_events_and_final_result():
    events = [e async for e in pipeline.stream_pipeline(scenario_id="colo_virginia", today=TODAY, use_llm=False)]
    assert events[-1].step == "done" and events[-1].status == "done"
    AnalysisResult.model_validate(events[-1].data)


async def test_stream_pipeline_fatal_error_event():
    events = [e async for e in pipeline.stream_pipeline(scenario_id="nope", today=TODAY, use_llm=False)]
    assert events[-1].step == "done" and events[-1].status == "error"


async def test_pipeline_with_fake_llm_falls_back_on_garbage(monkeypatch):
    """Con LLM 'disponible' pero respondiendo basura, todo cae a fallback sin romperse."""

    class Garbage:
        class messages:  # noqa: N801
            @staticmethod
            async def create(**kwargs):
                from tests.fakes import _Block, _Resp
                return _Resp(content=[_Block(text="no soy json")])

    monkeypatch.setattr(llm, "llm_available", lambda: True)
    monkeypatch.setattr(llm, "get_client", lambda: Garbage())
    events: list[StreamEvent] = []
    result = await pipeline.run_pipeline(
        scenario_id="hyperscale_texas", today=TODAY, on_event=events.append
    )
    assert result.spec.it_load_mw == 200
    done_msgs = [
        e.message for e in events
        if e.status == "done" and e.step != "done" and not (e.step == "risk" and e.category)
    ]
    assert done_msgs and all("fallback determinista" in m for m in done_msgs)


@pytest.mark.parametrize(
    ("scenario_id", "expected"),
    [
        ("hyperscale_texas", {"critical": 8, "high": 1}),                      # caso urgente
        ("colo_virginia", {"critical": 2, "high": 1, "medium": 1, "low": 4}),  # junio 2029
        ("edge_mexico", {"critical": 1, "high": 1, "medium": 1, "low": 6}),    # septiembre 2029
    ],
)
async def test_demo_scenarios_risk_mix(scenario_id, expected):
    from collections import Counter

    result = await pipeline.run_pipeline(scenario_id=scenario_id, today=TODAY, use_llm=False)
    assert dict(Counter(i.risk.value for i in result.risk.items)) == expected
