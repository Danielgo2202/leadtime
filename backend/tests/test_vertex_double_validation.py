"""Tests para proveedor Vertex AI, doble validación IA, /api/health y CORS configurable."""
from __future__ import annotations

import importlib
import json
from datetime import date
from types import SimpleNamespace

import pytest
from fastapi.testclient import TestClient

from app import llm, main, pipeline
from app.agents import bom_builder, rfq_writer, risk_analyst, spec_parser
from app.agents.base import load_prompt
from app.bom_rules import build_bom
from app.schemas import CoolingType, ProjectSpec, RiskLevel, RiskReport, Rfq, StreamEvent
from tests.fakes import FakeClient

TODAY = date(2026, 12, 10)


# ---------------------------------------------------------------- Vertex provider & autodetección
def test_vertex_autodetect_prioritized_with_project_and_adc(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLOUD_PROJECT", "leadtime-demo-123")
    monkeypatch.setenv("ANTHROPIC_API_KEY", "sk-ant-real-looking")
    monkeypatch.setattr(llm, "_has_vertex_credentials", lambda: True)

    assert llm.get_provider() == "vertex"
    assert llm.get_model("vertex") == llm.DEFAULT_VERTEX_MODEL
    assert llm.llm_available() is True


def test_vertex_autodetect_skipped_without_adc(monkeypatch):
    monkeypatch.setenv("GOOGLE_CLOUD_PROJECT", "leadtime-demo-123")
    monkeypatch.setenv("GEMINI_API_KEY", "AIzaSy-real-looking-key")
    monkeypatch.setattr(llm, "_has_vertex_credentials", lambda: False)

    assert llm.get_provider() == "gemini"


def test_vertex_explicit_without_project_is_unavailable(monkeypatch):
    monkeypatch.setenv("LEADTIME_PROVIDER", "vertex")
    assert llm.llm_available() is False
    assert "GOOGLE_CLOUD_PROJECT" in (llm.describe()["reason"] or "")


async def test_vertex_client_calls_aio_generate_content():
    recorded: list[dict] = []

    class FakeModels:
        async def generate_content(self, *, model, contents, config):
            recorded.append({"model": model, "contents": contents, "config": config})
            return SimpleNamespace(text='{"name": "Campus", "it_load_mw": 50, "location": "Texas", "country": "US", "cooling": "air", "liquid_fraction": 0.0, "target_energization": "2027-12-01", "redundancy": "N+1", "pue_assumed": 1.3, "assumptions": []}')

    fake_genai = SimpleNamespace(aio=SimpleNamespace(models=FakeModels()))
    client = llm.VertexGenAIClient("proj-1", "us-central1", genai_client=fake_genai)
    out = await llm.call_json(
        system="sys prompt",
        user="50 MW Texas",
        output_model=ProjectSpec,
        client=client,
        model="gemini-2.5-flash",
    )
    assert out.it_load_mw == 50
    assert len(recorded) == 1
    assert recorded[0]["model"] == "gemini-2.5-flash"
    assert recorded[0]["config"].response_mime_type == "application/json"
    assert recorded[0]["config"].system_instruction == "sys prompt"


async def test_vertex_client_auth_error_is_fatal():
    from google.genai import errors as genai_errors

    class FailingModels:
        async def generate_content(self, **kwargs):
            raise genai_errors.APIError(403, {"error": {"message": "Permission denied"}})

    fake_genai = SimpleNamespace(aio=SimpleNamespace(models=FailingModels()))
    client = llm.VertexGenAIClient("proj-1", "us-central1", genai_client=fake_genai)
    with pytest.raises(llm.LLMCallError):
        await llm.call_json(
            system="sys", user="u", output_model=ProjectSpec, client=client, model="gemini-2.5-flash"
        )


# ---------------------------------------------------------------- Doble validación IA
def test_double_validate_modes(monkeypatch):
    monkeypatch.delenv("LEADTIME_DOUBLE_VALIDATE", raising=False)
    assert llm.get_double_validate_mode() == "critical"
    assert llm.should_double_validate(critical=True) is True
    assert llm.should_double_validate(critical=False) is False

    monkeypatch.setenv("LEADTIME_DOUBLE_VALIDATE", "all")
    assert llm.should_double_validate(critical=False) is True

    monkeypatch.setenv("LEADTIME_DOUBLE_VALIDATE", "off")
    assert llm.should_double_validate(critical=True) is False


def test_critic_prompt_loads():
    prompt = load_prompt("critic_validator")
    assert "Crítico" in prompt


async def test_call_json_verified_approved(monkeypatch):
    monkeypatch.setenv("LEADTIME_DOUBLE_VALIDATE", "critical")
    spec_json = json.dumps({
        "name": "Campus Texas 100 MW",
        "it_load_mw": 100.0,
        "location": "Texas",
        "country": "US",
        "cooling": "liquid",
        "liquid_fraction": 0.8,
        "target_energization": "2027-12-01",
        "redundancy": "N+1",
        "pue_assumed": 1.3,
        "assumptions": [],
    })
    critic_ok = json.dumps({"approved": True, "issues": []})
    client = FakeClient(responses=[spec_json, critic_ok])
    monkeypatch.setattr(llm, "get_client", lambda: client)

    out = await spec_parser.run("100 MW Texas liquid Q4 2027", today=TODAY, use_llm=True)
    assert not out.fallback
    assert out.verified is True
    assert out.value.it_load_mw == 100.0
    assert len(client.calls) == 2


async def test_call_json_verified_rejected_triggers_refinement(monkeypatch):
    monkeypatch.setenv("LEADTIME_DOUBLE_VALIDATE", "critical")
    draft = {
        "name": "Campus Texas",
        "it_load_mw": 100.0,
        "location": "Texas",
        "country": "US",
        "cooling": "air",
        "liquid_fraction": 0.8,  # incoherente: air con liquid_fraction=0.8
        "target_energization": "2027-12-01",
        "redundancy": "N+1",
        "pue_assumed": 1.3,
        "assumptions": [],
    }
    critic_reject = json.dumps({
        "approved": False,
        "issues": ["cooling='air' no puede tener liquid_fraction=0.8"],
    })
    refined = {**draft, "cooling": "liquid"}
    client = FakeClient(responses=[json.dumps(draft), critic_reject, json.dumps(refined)])
    monkeypatch.setattr(llm, "get_client", lambda: client)

    out = await spec_parser.run("100 MW Texas liquid Q4 2027", today=TODAY, use_llm=True)
    assert not out.fallback
    assert out.verified is True
    assert out.value.cooling == CoolingType.liquid
    assert len(client.calls) == 3
    assert "liquid_fraction=0.8" in client.calls[2]["messages"][0]["content"]


async def test_critic_failure_falls_back_to_deterministic(monkeypatch):
    monkeypatch.setenv("LEADTIME_DOUBLE_VALIDATE", "critical")
    draft = json.dumps({
        "name": "Campus Texas",
        "it_load_mw": 100.0,
        "location": "Texas",
        "country": "US",
        "cooling": "liquid",
        "liquid_fraction": 0.8,
        "target_energization": "2027-12-01",
        "redundancy": "N+1",
        "pue_assumed": 1.3,
        "assumptions": [],
    })
    client = FakeClient(responses=[draft, RuntimeError("Vertex quota exceeded")])
    monkeypatch.setattr(llm, "get_client", lambda: client)

    out = await spec_parser.run("100 MW Texas liquid Q4 2027", today=TODAY, use_llm=True)
    assert out.fallback is True
    assert out.verified is False
    assert out.value.it_load_mw == 100.0


async def test_risk_analyst_double_validate_preserves_python_guardrails(monkeypatch):
    monkeypatch.setenv("LEADTIME_DOUBLE_VALIDATE", "critical")
    spec = spec_parser.parse_spec_text("100 MW Texas liquid Q4 2027", TODAY)
    bom = build_bom(spec)
    computed = [risk_analyst.compute_item(it.category, spec, TODAY) for it in bom.items]
    bogus_report = RiskReport(
        items=[
            c.model_copy(update={
                "order_by": date(2099, 1, 1),
                "risk": RiskLevel.low,
                "explanation": "Cuello de botella GOES.",
                "mitigations": ["Reservar slot"],
            })
            for c in computed
        ],
        critical_path=[],
        summary="Para energizar en dic 2027, ordenar transformadores hoy.",
    )
    critic_ok = json.dumps({"approved": True, "issues": []})
    client = FakeClient(responses=[bogus_report.model_dump_json(), critic_ok])
    monkeypatch.setattr(llm, "get_client", lambda: client)

    out = await risk_analyst.run(spec, computed, today=TODAY, use_llm=True)
    assert not out.fallback
    assert out.verified is True
    # Guardrail numérico determinista intacto: fechas y niveles vienen de Python, no de 2099-01-01
    for real, merged in zip(computed, out.value.items):
        assert merged.order_by == real.order_by
        assert merged.risk == real.risk
    assert out.value.critical_path == risk_analyst.fallback_report(computed, spec, TODAY).critical_path


async def test_stream_event_marks_double_validation(monkeypatch):
    monkeypatch.setenv("LEADTIME_DOUBLE_VALIDATE", "critical")
    spec = spec_parser.parse_spec_text("30 MW Monterrey aire Q2 2028", TODAY)
    bom = build_bom(spec)

    async def fake_spec(*args, **kwargs):
        from app.agents.base import Outcome
        return Outcome(spec, "llm", verified=True)

    monkeypatch.setattr(llm, "llm_available", lambda: True)
    monkeypatch.setattr(llm, "get_provider", lambda: "vertex")
    monkeypatch.setattr(llm, "get_model", lambda *a: "gemini-2.5-flash")
    monkeypatch.setattr(spec_parser, "run", fake_spec)
    # Fuerza fallback rápido en los demás agentes
    monkeypatch.setattr(llm, "get_client", lambda: FakeClient(responses=[]))

    events: list[StreamEvent] = []
    await pipeline.run_pipeline(text="30 MW Monterrey aire Q2 2028", today=TODAY, on_event=events.append)
    spec_done = next(e for e in events if e.step == "spec" and e.status == "done")
    assert "doble validación" in (spec_done.message or "")


# ---------------------------------------------------------------- /api/health & CORS
def test_health_reports_vertex_and_double_validate(monkeypatch):
    monkeypatch.setenv("LEADTIME_PROVIDER", "vertex")
    monkeypatch.setenv("GOOGLE_CLOUD_PROJECT", "leadtime-demo-123")
    monkeypatch.setenv("LEADTIME_DOUBLE_VALIDATE", "critical")
    monkeypatch.setattr(llm, "_has_vertex_credentials", lambda: True)

    with TestClient(main.app) as client:
        r = client.get("/api/health")
    assert r.status_code == 200
    body = r.json()
    assert body["provider"] == "vertex"
    assert body["model"] == "gemini-3.5-flash-lite"
    assert body["llm_enabled"] is True
    assert body["double_validate"] == "critical"


def test_cors_origins_from_env(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "https://leadtime-web.run.app, https://custom.example.com")
    assert main._cors_origins() == ["https://leadtime-web.run.app", "https://custom.example.com"]
    importlib.reload(main)
    try:
        with TestClient(main.app) as client:
            r = client.get("/api/health", headers={"Origin": "https://leadtime-web.run.app"})
        assert r.headers.get("access-control-allow-origin") == "https://leadtime-web.run.app"
    finally:
        monkeypatch.delenv("CORS_ORIGINS", raising=False)
        importlib.reload(main)
