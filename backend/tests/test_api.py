import asyncio
import json

import pytest
from fastapi.testclient import TestClient

from app import main
from app.schemas import AnalysisResult, StreamEvent

SCENARIO_IDS = {"hyperscale_texas", "colo_virginia", "edge_mexico"}
FREE_TEXT = "Data center de 30 MW en Monterrey, México, enfriamiento por aire, energizar en Q2 2028."


@pytest.fixture
def client():
    with TestClient(main.app) as c:
        yield c


def _read_sse(response) -> list[StreamEvent]:
    events = []
    for line in response.iter_lines():
        if line.startswith("data:"):
            events.append(StreamEvent.model_validate_json(line[len("data:"):].strip()))
    return events


# ---------------------------------------------------------------- health / scenarios
def test_health_deterministic_without_key(client):
    r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok"
    assert body["llm_enabled"] is False
    assert body["mode"] == "deterministic"
    assert body["web_search"] is False
    assert isinstance(body["model"], str) and body["model"]


def test_health_placeholder_key_is_not_enabled(client, monkeypatch):
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-...")
    assert client.get("/api/health").json()["llm_enabled"] is False


def test_scenarios(client):
    r = client.get("/api/scenarios")
    assert r.status_code == 200
    data = r.json()
    assert {sc["id"] for sc in data} == SCENARIO_IDS
    for sc in data:
        assert set(sc) == {"id", "label", "text", "form"}
        assert sc["label"] and sc["text"]


def test_cors_preflight(client):
    r = client.options(
        "/api/analyze",
        headers={"Origin": "http://localhost:3000", "Access-Control-Request-Method": "POST",
                 "Access-Control-Request-Headers": "content-type"},
    )
    assert r.status_code == 200
    assert r.headers["access-control-allow-origin"] == "http://localhost:3000"
    r = client.get("/api/health", headers={"Origin": "http://127.0.0.1:3000"})
    assert r.headers["access-control-allow-origin"] == "http://127.0.0.1:3000"


# ---------------------------------------------------------------- POST /api/analyze
def test_analyze_by_scenario(client):
    r = client.post("/api/analyze", json={"scenario_id": "hyperscale_texas"})
    assert r.status_code == 200
    result = AnalysisResult.model_validate(r.json())
    assert result.spec.it_load_mw == 200
    assert len(result.bom.items) == len(result.suppliers) == len(result.rfqs)
    assert result.disclaimer.startswith("Estimaciones para planificación")


def test_analyze_by_text(client):
    r = client.post("/api/analyze", json={"text": FREE_TEXT})
    assert r.status_code == 200
    result = AnalysisResult.model_validate(r.json())
    assert result.spec.it_load_mw == 30
    assert result.bom.items


@pytest.mark.parametrize("body", [{}, {"text": "   "}, {"text": None, "scenario_id": None},
                                  {"scenario_id": ""}])
def test_analyze_missing_input_400(client, body):
    r = client.post("/api/analyze", json=body)
    assert r.status_code == 400
    assert "scenario_id" in r.json()["detail"]


def test_analyze_unknown_scenario_400(client):
    r = client.post("/api/analyze", json={"scenario_id": "nope"})
    assert r.status_code == 400
    assert "nope" in r.json()["detail"]


def test_analyze_text_too_long_400(client):
    r = client.post("/api/analyze", json={"text": "x" * (main.MAX_TEXT_CHARS + 1)})
    assert r.status_code == 400


@pytest.mark.parametrize("body", [{"text": 123}, {"scenario_id": ["a"]}, "not json"])
def test_analyze_invalid_body_422(client, body):
    if isinstance(body, str):
        r = client.post("/api/analyze", content=body, headers={"content-type": "application/json"})
    else:
        r = client.post("/api/analyze", json=body)
    assert r.status_code == 422


# ---------------------------------------------------------------- SSE
def _assert_full_stream(events: list[StreamEvent]) -> AnalysisResult:
    assert events, "no llegaron eventos"
    assert events[0].step == "spec" and events[0].status == "running"
    final = events[-1]
    assert final.step == "done" and final.status == "done"
    result = AnalysisResult.model_validate(final.data)
    cats = {i.category for i in result.bom.items}
    for step in ("spec", "bom"):
        assert any(e.step == step and e.status == "done" and e.data for e in events)
    for step in ("suppliers", "risk", "rfq"):
        assert {e.category for e in events if e.step == step and e.status == "done" and e.category} == cats
    # narrativa global del riesgo
    assert any(e.step == "risk" and e.category is None and e.status == "done" for e in events)
    assert not any(e.status == "error" for e in events)
    # el modo determinista queda marcado en los mensajes
    assert any(e.message and "fallback determinista" in e.message for e in events)
    return result


def test_stream_by_scenario(client):
    with client.stream("GET", "/api/analyze/stream", params={"scenario_id": "edge_mexico"}) as r:
        assert r.status_code == 200
        assert r.headers["content-type"].startswith("text/event-stream")
        events = _read_sse(r)
    result = _assert_full_stream(events)
    assert result.spec.redundancy == "2N"


def test_stream_by_text(client):
    with client.stream("GET", "/api/analyze/stream", params={"text": FREE_TEXT}) as r:
        assert r.status_code == 200
        events = _read_sse(r)
    result = _assert_full_stream(events)
    assert result.spec.it_load_mw == 30


def test_stream_raw_format(client):
    """Cada mensaje: líneas `id:`, `retry:` y `data:` con un StreamEvent JSON; sin `event:`."""
    with client.stream("GET", "/api/analyze/stream", params={"scenario_id": "colo_virginia"}) as r:
        lines = list(r.iter_lines())
    assert not any(line.startswith("event:") for line in lines)
    data_lines = [line for line in lines if line.startswith("data:")]
    id_lines = [line for line in lines if line.startswith("id:")]
    assert len(id_lines) == len(data_lines)
    assert id_lines[0] == "id: 0"
    json.loads(data_lines[-1][len("data:"):])


@pytest.mark.parametrize("params,needle", [
    ({}, "scenario_id"),
    ({"text": "  "}, "scenario_id"),
    ({"scenario_id": "nope"}, "nope"),
])
def test_stream_input_error(client, params, needle):
    with client.stream("GET", "/api/analyze/stream", params=params) as r:
        assert r.status_code == 200
        events = _read_sse(r)
    assert len(events) == 1
    ev = events[0]
    assert ev.step == "done" and ev.status == "error" and ev.data is None
    assert needle in ev.message


# ---------------------------------------------------------------- desconexión del cliente
def _pending_tasks() -> set[asyncio.Task]:
    current = asyncio.current_task()
    return {t for t in asyncio.all_tasks() if t is not current and not t.done()}


@pytest.fixture
def slow_scout(monkeypatch):
    """Hace que el supplier scout tarde mucho, para que el pipeline siga vivo al desconectar."""
    from app import pipeline

    started = asyncio.Event()

    async def slow_run(*args, **kwargs):
        started.set()
        await asyncio.sleep(60)
        raise AssertionError("no debería llegar aquí")

    monkeypatch.setattr(pipeline.supplier_scout, "run", slow_run)
    return started


async def _wait_no_new_tasks(before: set[asyncio.Task], timeout: float = 2.0) -> set[asyncio.Task]:
    deadline = asyncio.get_running_loop().time() + timeout
    while (extra := _pending_tasks() - before) and asyncio.get_running_loop().time() < deadline:
        await asyncio.sleep(0.01)
    return extra


async def test_stream_cancel_while_waiting_leaves_no_tasks(slow_scout):
    """Desconexión mientras el stream espera el siguiente evento (caso típico: sse-starlette
    cancela la tarea que está dentro de __anext__). El pipeline debe quedar cancelado."""
    before = _pending_tasks()
    received: list = []

    async def consume():
        async for ev in main._event_stream(None, "hyperscale_texas"):
            received.append(ev)

    consumer = asyncio.create_task(consume())
    await asyncio.wait_for(slow_scout.wait(), timeout=10)
    await asyncio.sleep(0.05)
    assert _pending_tasks() - before - {consumer}  # el pipeline sigue corriendo
    consumer.cancel()
    with pytest.raises(asyncio.CancelledError):
        await consumer
    # sin sleeps extra: el finally de stream_pipeline espera a que el pipeline termine
    assert _pending_tasks() - before == set()
    assert received and not any(
        StreamEvent.model_validate_json(e.data).step == "done" for e in received
    )


async def test_stream_aclose_while_suspended_leaves_no_tasks(slow_scout):
    """Desconexión durante el envío: sse-starlette hace aclose() del iterador suspendido en yield."""
    before = _pending_tasks()
    gen = main._event_stream(None, "colo_virginia")
    first = await gen.__anext__()
    assert StreamEvent.model_validate_json(first.data).step == "spec"
    await asyncio.wait_for(slow_scout.wait(), timeout=10)
    assert _pending_tasks() - before
    await gen.aclose()
    assert await _wait_no_new_tasks(before) == set()
