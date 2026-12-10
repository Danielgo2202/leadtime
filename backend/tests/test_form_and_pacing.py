"""Entrada estructurada (SpecInput) y ritmo de demo del SSE."""
import asyncio
import json
import time
from datetime import date

import pytest
from fastapi.testclient import TestClient

from app import main, pacing
from app.agents import spec_parser
from app.pipeline import run_pipeline
from app.schemas import AnalysisResult, CoolingType, SpecInput, StreamEvent

TODAY = date(2026, 12, 10)
FORM = {
    "it_load_mw": 100,
    "location": "Texas",
    "country": "US",
    "cooling": "liquid",
    "target_energization": "2028-06-01",
    "redundancy": "N+1",
}


@pytest.fixture
def client():
    with TestClient(main.app) as c:
        yield c


def _read_sse(response) -> list[StreamEvent]:
    return [StreamEvent.model_validate_json(line[len("data:"):].strip())
            for line in response.iter_lines() if line.startswith("data:")]


# ---------------------------------------------------------------- SpecInput → ProjectSpec
def test_spec_from_input_defaults():
    spec = spec_parser.spec_from_input(SpecInput(**FORM), TODAY)
    assert spec.name == "Proyecto Texas 100 MW"
    assert spec.it_load_mw == 100
    assert spec.location == "Texas" and spec.country == "US"
    assert spec.cooling is CoolingType.liquid
    assert spec.liquid_fraction == 0.8
    assert spec.target_energization == date(2028, 6, 1)
    assert spec.redundancy == "N+1" and spec.pue_assumed == 1.3
    assert spec.assumptions[0] == spec_parser.FORM_ASSUMPTION
    assert any("derivada" in a and "0.8" in a for a in spec.assumptions)


@pytest.mark.parametrize("cooling,expected", [
    ("air", 0.0), ("liquid", 0.8), ("hybrid", 0.5), ("immersion", 0.95),
])
def test_liquid_fraction_derived(cooling, expected):
    spec = spec_parser.spec_from_input(SpecInput(**{**FORM, "cooling": cooling}), TODAY)
    assert spec.liquid_fraction == expected


def test_liquid_fraction_explicit_and_name_country():
    inp = SpecInput(**{**FORM, "cooling": "hybrid", "liquid_fraction": 0.3, "name": "Mi DC",
                       "country": " mx ", "location": "Querétaro"})
    spec = spec_parser.spec_from_input(inp, TODAY)
    assert spec.liquid_fraction == 0.3
    assert spec.name == "Mi DC" and spec.country == "MX"
    assert not any("derivada" in a for a in spec.assumptions)


def test_spec_from_input_past_date_warns():
    spec = spec_parser.spec_from_input(SpecInput(**{**FORM, "target_energization": "2026-01-01"}), TODAY)
    assert any("ya pasó" in a for a in spec.assumptions)


@pytest.mark.parametrize("bad", [{"it_load_mw": 0}, {"it_load_mw": 2001}, {"liquid_fraction": 1.5},
                                 {"redundancy": "3N"}, {"cooling": "water"}])
def test_spec_input_validation(bad):
    with pytest.raises(ValueError):
        SpecInput(**{**FORM, **bad})


async def test_pipeline_with_spec_input_skips_llm(monkeypatch):
    async def boom(*a, **k):
        raise AssertionError("el paso spec no debe llamar al LLM con formulario")

    monkeypatch.setattr(spec_parser, "run", boom)
    events: list[StreamEvent] = []
    result = await run_pipeline(spec_input=SpecInput(**FORM), today=TODAY, on_event=events.append)
    assert result.spec.name == "Proyecto Texas 100 MW"
    assert [e.status for e in events if e.step == "spec"] == ["running", "done"]
    assert len(result.rfqs) == len(result.bom.items)


# ---------------------------------------------------------------- prioridad
def test_validate_input_priority():
    inp = SpecInput(**FORM)
    assert main.validate_input("texto", "hyperscale_texas", inp) == (None, None, inp)
    assert main.validate_input("texto", "hyperscale_texas", None) == (None, "hyperscale_texas", None)
    assert main.validate_input("texto", None, None) == ("texto", None, None)


def test_post_spec_wins_over_scenario_and_text(client):
    r = client.post("/api/analyze", json={"spec": FORM, "scenario_id": "hyperscale_texas",
                                          "text": "algo de 5 MW"})
    assert r.status_code == 200
    result = AnalysisResult.model_validate(r.json())
    assert result.spec.it_load_mw == 100 and result.spec.name == "Proyecto Texas 100 MW"
    assert spec_parser.FORM_ASSUMPTION in result.spec.assumptions


def test_post_invalid_spec_422(client):
    r = client.post("/api/analyze", json={"spec": {**FORM, "it_load_mw": -1}})
    assert r.status_code == 422


def test_post_blank_location_400(client):
    r = client.post("/api/analyze", json={"spec": {**FORM, "location": "  "}})
    assert r.status_code == 400 and "location" in r.json()["detail"]


# ---------------------------------------------------------------- stream con ?spec
def test_stream_with_valid_spec(client):
    with client.stream("GET", "/api/analyze/stream",
                       params={"spec": json.dumps(FORM), "scenario_id": "edge_mexico"}) as r:
        assert r.status_code == 200
        events = _read_sse(r)
    assert events[0].step == "spec" and events[0].status == "running"
    assert "formulario" in events[0].message
    final = events[-1]
    assert final.step == "done" and final.status == "done"
    result = AnalysisResult.model_validate(final.data)
    assert result.spec.it_load_mw == 100 and result.spec.location == "Texas"
    assert not any(e.status == "error" for e in events)


@pytest.mark.parametrize("raw,needles", [
    ("{no es json", ["JSON"]),
    ("[1, 2]", ["objeto"]),
    (json.dumps({**FORM, "it_load_mw": 0}), ["carga IT", "it_load_mw", "mayor que 0"]),
    (json.dumps({**FORM, "target_energization": "pronto"}), ["target_energization", "fecha"]),
    (json.dumps({k: v for k, v in FORM.items() if k != "cooling"}), ["cooling", "obligatorio"]),
    (json.dumps({**FORM, "liquid_fraction": 2}), ["liquid_fraction", "menor o igual que 1"]),
])
def test_stream_with_invalid_spec(client, raw, needles):
    with client.stream("GET", "/api/analyze/stream", params={"spec": raw}) as r:
        assert r.status_code == 200
        events = _read_sse(r)
    assert len(events) == 1
    ev = events[0]
    assert ev.step == "done" and ev.status == "error" and ev.data is None
    for needle in needles:
        assert needle in ev.message


# ---------------------------------------------------------------- escenarios con form
def test_scenarios_have_valid_form(client):
    data = client.get("/api/scenarios").json()
    forms = {sc["id"]: SpecInput.model_validate(sc["form"]) for sc in data}
    tx = forms["hyperscale_texas"]
    assert tx.it_load_mw == 200 and tx.cooling is CoolingType.liquid
    assert tx.target_energization == date(2027, 12, 1) and tx.country == "US"
    mx = forms["edge_mexico"]
    assert mx.country == "MX" and mx.redundancy == "2N" and mx.cooling is CoolingType.hybrid
    assert forms["colo_virginia"].cooling is CoolingType.air
    # el form produce la misma spec (salvo nombre/assumptions) que el texto del escenario
    for sc in data:
        from_form = spec_parser.spec_from_input(forms[sc["id"]], TODAY)
        from_text = spec_parser.parse_spec_text(sc["text"], TODAY)
        keys = {"it_load_mw", "location", "country", "cooling", "liquid_fraction",
                "target_energization", "redundancy"}
        assert from_form.model_dump(include=keys) == from_text.model_dump(include=keys)


# ---------------------------------------------------------------- CORS
@pytest.mark.parametrize("origin", ["http://localhost:3005", "http://127.0.0.1:5173", "http://localhost"])
def test_cors_any_local_port(client, origin):
    r = client.options("/api/analyze", headers={
        "Origin": origin, "Access-Control-Request-Method": "POST",
        "Access-Control-Request-Headers": "content-type"})
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == origin


def test_cors_rejects_foreign_origin(client):
    r = client.get("/api/health", headers={"Origin": "http://evil.example.com"})
    assert "access-control-allow-origin" not in r.headers


# ---------------------------------------------------------------- pacing
def test_health_demo_pacing_flag(client, monkeypatch):
    assert client.get("/api/health").json()["demo_pacing"] is False  # conftest fuerza 0
    monkeypatch.setenv("LEADTIME_DEMO_PACING", "1")
    assert client.get("/api/health").json()["demo_pacing"] is True
    monkeypatch.delenv("LEADTIME_DEMO_PACING")
    assert client.get("/api/health").json()["demo_pacing"] is True  # default


def test_resolve_pace(monkeypatch):
    monkeypatch.setenv("LEADTIME_DEMO_PACING", "0")
    assert pacing.resolve_pace("demo") is True
    assert pacing.resolve_pace(None) is False
    monkeypatch.setenv("LEADTIME_DEMO_PACING", "1")
    assert pacing.resolve_pace("fast") is False
    assert pacing.resolve_pace("bogus") is True


def _nominal_total(n_categories: int) -> float:
    """Duración nominal (scale=1) del calendario de demo con llegadas instantáneas."""
    d = pacing.DEMO_DURATIONS
    last_start = d["spec"] + d["bom_gap"] + d["bom"] + d["first_category"] + (n_categories - 1) * d["stagger"]
    cat_end = last_start + max(d["suppliers"], d["risk_offset"] + d["risk"]) + d["rfq_gap"] + d["rfq"]
    return cat_end + d["final"]


def test_nominal_demo_duration_in_target_range():
    for n in (8, 9):
        assert 15 <= _nominal_total(n) <= 20


def test_stream_demo_pace_is_spaced_and_ordered(client, monkeypatch):
    scale = 0.05
    monkeypatch.setattr(main, "DEMO_PACE_SCALE", scale)
    t0 = time.perf_counter()
    with client.stream("GET", "/api/analyze/stream",
                       params={"scenario_id": "hyperscale_texas", "pace": "demo"}) as r:
        stamps = []
        for line in r.iter_lines():
            if line.startswith("data:"):
                stamps.append((time.perf_counter() - t0,
                               StreamEvent.model_validate_json(line[5:].strip())))
    total = stamps[-1][0]
    events = [e for _, e in stamps]
    result = AnalysisResult.model_validate(events[-1].data)
    expected = _nominal_total(len(result.bom.items)) * scale
    assert expected * 0.9 <= total <= expected + 1.5, (total, expected)
    assert total < 2.5
    # orden natural: spec → bom → categorías → done; running antes que done por clave
    order = [(e.step, e.status) for e in events]
    assert order[:4] == [("spec", "running"), ("spec", "done"), ("bom", "running"), ("bom", "done")]
    assert events[-1].step == "done" and events[-1].status == "done"
    seen = set()
    for e in events:
        key = (e.step, e.category)
        if e.status == "done" and e.step != "done":
            assert key in seen, f"done antes de running: {key}"
        seen.add(key)
    # spec done llega ~1.5 s (escalado) después de spec running
    t_spec_run, t_spec_done = stamps[0][0], stamps[1][0]
    assert t_spec_done - t_spec_run >= pacing.DEMO_DURATIONS["spec"] * scale * 0.8
    # el mensaje final refleja la duración real del stream
    assert "Análisis completo en" in events[-1].message


def test_stream_fast_pace_no_wait(client, monkeypatch):
    monkeypatch.setenv("LEADTIME_DEMO_PACING", "1")  # aunque el default sea demo
    t0 = time.perf_counter()
    with client.stream("GET", "/api/analyze/stream",
                       params={"scenario_id": "hyperscale_texas", "pace": "fast"}) as r:
        events = _read_sse(r)
    assert time.perf_counter() - t0 < 1.0
    assert events[-1].step == "done" and events[-1].status == "done"


def test_post_never_waits(client, monkeypatch):
    monkeypatch.setenv("LEADTIME_DEMO_PACING", "1")
    t0 = time.perf_counter()
    r = client.post("/api/analyze", json={"spec": FORM})
    assert r.status_code == 200 and time.perf_counter() - t0 < 1.0


async def test_pacing_no_extra_wait_when_upstream_is_slow():
    """Si el upstream (LLM) ya tardó más que la duración mínima, no se añade espera."""
    scale = 0.01
    gap = 0.2  # mucho mayor que cualquier duración escalada

    async def slow_events():
        yield StreamEvent(step="spec", status="running")
        await asyncio.sleep(gap)
        yield StreamEvent(step="spec", status="done")
        yield StreamEvent(step="bom", status="running")
        await asyncio.sleep(gap)
        yield StreamEvent(step="bom", status="done")
        yield StreamEvent(step="done", status="done", message="Análisis completo en 0.4 s — x")

    t0 = time.perf_counter()
    out = [ev async for ev in pacing.pace_events(slow_events(), scale=scale)]
    elapsed = time.perf_counter() - t0
    assert [e.step for e in out] == ["spec", "spec", "bom", "bom", "done"]
    assert elapsed < 2 * gap + 0.15


async def test_pacing_cancel_during_wait_cancels_upstream():
    closed = asyncio.Event()

    async def upstream():
        try:
            yield StreamEvent(step="spec", status="running")
            yield StreamEvent(step="spec", status="done")
            await asyncio.sleep(60)
        finally:
            closed.set()

    async def consume():
        async for _ in pacing.pace_events(upstream(), scale=1.0):
            pass

    task = asyncio.create_task(consume())
    await asyncio.sleep(0.1)  # spec/done está retenido 1.5 s por el ritmo de demo
    task.cancel()
    with pytest.raises(asyncio.CancelledError):
        await task
    assert closed.is_set()
    pending = {t for t in asyncio.all_tasks() if t is not asyncio.current_task() and not t.done()}
    assert not pending


async def test_paced_event_stream_disconnect_leaves_no_tasks(monkeypatch):
    monkeypatch.setattr(main, "DEMO_PACE_SCALE", 1.0)
    before = {t for t in asyncio.all_tasks() if not t.done()}
    gen = main._event_stream(None, "colo_virginia", paced=True)
    first = await gen.__anext__()
    assert StreamEvent.model_validate_json(first.data).step == "spec"
    await gen.aclose()
    await asyncio.sleep(0)
    extra = {t for t in asyncio.all_tasks() if not t.done()} - before
    assert not extra


# ---------------------------------------------------------------- validaciones entre campos
def _stream_error(client, payload) -> str:
    with client.stream("GET", "/api/analyze/stream", params={"spec": json.dumps(payload)}) as r:
        events = _read_sse(r)
    assert len(events) == 1 and events[0].status == "error"
    return events[0].message


def test_stream_air_with_liquid_fraction_is_error(client):
    msg = _stream_error(client, {**FORM, "cooling": "air", "liquid_fraction": 0.4})
    assert "liquid_fraction" in msg and "aire" in msg and "hybrid" in msg


def test_air_with_zero_liquid_fraction_is_ok():
    inp = SpecInput(**{**FORM, "cooling": "air", "liquid_fraction": 0})
    assert main.validate_input(None, None, inp) == (None, None, inp)


def test_post_air_with_liquid_fraction_400(client):
    r = client.post("/api/analyze", json={"spec": {**FORM, "cooling": "air", "liquid_fraction": 0.5}})
    assert r.status_code == 400 and "liquid_fraction" in r.json()["detail"]


def test_invalid_cooling_message_is_spanish(client):
    msg = _stream_error(client, {**FORM, "cooling": "water"})
    assert "enfriamiento (`cooling`)" in msg
    assert "air, liquid, hybrid o immersion" in msg
    assert " or " not in msg


def test_all_invalid_fields_reported_together(client):
    msg = _stream_error(client, {**FORM, "it_load_mw": 0, "location": " ", "redundancy": "3N",
                                 "target_energization": "pronto"})
    for needle in ("it_load_mw", "location", "redundancy", "target_energization"):
        assert needle in msg
    assert msg.count("; ") == 3
