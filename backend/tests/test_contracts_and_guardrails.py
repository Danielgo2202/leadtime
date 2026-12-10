"""Tests de contratos, guardrails deterministas, CORS, SSE fallback e infra."""
from __future__ import annotations

import importlib
import json
import re
from datetime import date
from pathlib import Path

from fastapi.testclient import TestClient

from app import llm, main
from app.agents import bom_builder, risk_analyst, spec_parser
from app.bom_rules import build_bom
from app.data import REPO_ROOT
from app.risk_rules import compute_critical_path, compute_risk_item
from app.schemas import AnalysisResult, Bom, BomItem, Category, RiskLevel, RiskReport, StreamEvent
from tests.fakes import FakeClient

TODAY = date(2026, 12, 10)


# ---------------------------------------------------------------- Guardrails deterministas
async def test_bom_builder_preserves_rules_even_if_llm_and_critic_alter_quantities(monkeypatch):
    monkeypatch.setenv("LEADTIME_DOUBLE_VALIDATE", "all")
    spec = spec_parser.parse_spec_text("100 MW Texas liquid Q4 2027", TODAY)
    expected_bom = build_bom(spec)

    # LLM propone cantidades alteradas sin justificación (y una categoría extra o cero)
    altered_items = [
        BomItem(
            category=item.category,
            description=f"{item.description} (LLM)",
            rating=item.rating,
            quantity=999 if idx % 2 == 0 else 0,
            sizing_rationale="Cantidad inventada sin referencia",
        )
        for idx, item in enumerate(expected_bom.items)
    ]
    altered_bom = Bom(items=altered_items)
    critic_reject = json.dumps({"approved": False, "issues": ["revisar textos"]})
    # Refinamiento del LLM sigue intentando colar cantidades alteradas y el crítico no puede cambiarlas
    refined_bom = Bom(
        items=[
            it.model_copy(update={"quantity": 777, "sizing_rationale": "Sigue sin justificación"})
            for it in altered_items
        ]
    )

    client = FakeClient(responses=[altered_bom.model_dump_json(), critic_reject, refined_bom.model_dump_json()])
    monkeypatch.setattr(llm, "get_client", lambda: client)

    out = await bom_builder.run(spec, use_llm=True)
    assert not out.fallback
    assert out.verified is True
    assert [i.category for i in out.value.items] == [i.category for i in expected_bom.items]
    for real, merged in zip(expected_bom.items, out.value.items):
        assert merged.quantity == real.quantity
        assert merged.sizing_rationale == real.sizing_rationale


async def test_risk_analyst_preserves_rules_even_if_llm_and_critic_alter_dates_and_numbers(monkeypatch):
    monkeypatch.setenv("LEADTIME_DOUBLE_VALIDATE", "critical")
    spec = spec_parser.parse_spec_text("100 MW Texas liquid Q4 2027", TODAY)
    bom = build_bom(spec)
    computed = [compute_risk_item(it.category, spec, TODAY) for it in bom.items]
    expected_cp = compute_critical_path(computed)

    bogus_draft = RiskReport(
        items=[
            c.model_copy(
                update={
                    "lead_time_weeks_low": 1,
                    "lead_time_weeks_high": 2,
                    "install_buffer_weeks": 0,
                    "order_by": date(2099, 12, 31),
                    "risk": RiskLevel.low,
                    "explanation": "Borrador inicial.",
                    "mitigations": ["M1"],
                }
            )
            for c in computed
        ],
        critical_path=[Category.busway],
        summary="Borrador",
    )
    critic_reject = json.dumps({"approved": False, "issues": ["Ampliar explicación de transformadores"]})
    bogus_refined = RiskReport(
        items=[
            c.model_copy(
                update={
                    "lead_time_weeks_low": 999,
                    "lead_time_weeks_high": 999,
                    "install_buffer_weeks": 50,
                    "order_by": date(2035, 1, 1),
                    "risk": RiskLevel.low,
                    "explanation": "Explicación refinada por LLM.",
                    "mitigations": ["M1", "M2", "M3", "M4_descartada"],
                }
            )
            for c in computed
        ],
        critical_path=[],
        summary="Resumen refinado por LLM.",
    )

    client = FakeClient(responses=[bogus_draft.model_dump_json(), critic_reject, bogus_refined.model_dump_json()])
    monkeypatch.setattr(llm, "get_client", lambda: client)

    out = await risk_analyst.run(spec, computed, today=TODAY, use_llm=True)
    assert not out.fallback
    assert out.verified is True
    assert out.value.critical_path == expected_cp
    assert out.value.summary == "Resumen refinado por LLM."
    for real, merged in zip(computed, out.value.items):
        assert merged.lead_time_weeks_low == real.lead_time_weeks_low
        assert merged.lead_time_weeks_high == real.lead_time_weeks_high
        assert merged.install_buffer_weeks == real.install_buffer_weeks
        assert merged.order_by == real.order_by
        assert merged.risk == real.risk
        assert merged.explanation == "Explicación refinada por LLM."
        assert len(merged.mitigations) <= risk_analyst.MAX_MITIGATIONS


# ---------------------------------------------------------------- CORS múltiples orígenes
def test_cors_origins_multiple_with_spaces_and_whitespace_fallback(monkeypatch):
    monkeypatch.setenv(
        "CORS_ORIGINS",
        "  https://leadtime-web.run.app , https://second.example.com,  http://localhost:3000  ",
    )
    assert main._cors_origins() == [
        "https://leadtime-web.run.app",
        "https://second.example.com",
        "http://localhost:3000",
    ]

    importlib.reload(main)
    try:
        with TestClient(main.app) as client:
            r_second = client.get("/api/health", headers={"Origin": "https://second.example.com"})
            r_unlisted = client.get("/api/health", headers={"Origin": "https://evil.example.com"})
        assert r_second.headers.get("access-control-allow-origin") == "https://second.example.com"
        assert r_unlisted.headers.get("access-control-allow-origin") is None

        monkeypatch.setenv("CORS_ORIGINS", " , , ")
        assert main._cors_origins() == list(main.DEFAULT_CORS_ORIGINS)
    finally:
        monkeypatch.delenv("CORS_ORIGINS", raising=False)
        importlib.reload(main)


# ---------------------------------------------------------------- SSE /api/analyze/stream fallback del Crítico IA
def test_sse_stream_ends_with_done_when_critical_agent_critic_fails(monkeypatch):
    monkeypatch.setenv("LEADTIME_PROVIDER", "vertex")
    monkeypatch.setenv("GOOGLE_CLOUD_PROJECT", "leadtime-test")
    monkeypatch.setenv("LEADTIME_DOUBLE_VALIDATE", "critical")
    monkeypatch.setattr(llm, "_has_vertex_credentials", lambda: True)

    draft_spec = json.dumps(
        {
            "name": "Campus Texas 50 MW",
            "it_load_mw": 50.0,
            "location": "Texas",
            "country": "US",
            "cooling": "air",
            "liquid_fraction": 0.0,
            "target_energization": "2027-12-01",
            "redundancy": "N+1",
            "pue_assumed": 1.3,
            "assumptions": [],
        }
    )
    # 1) spec_parser borrador OK; 2) Crítico IA de spec_parser falla -> fallback determinista en spec_parser;
    # 3+) cualquier llamada posterior de otros agentes también falla -> fallback rápido.
    client = FakeClient(responses=[draft_spec, RuntimeError("Critic IA timeout")])
    monkeypatch.setattr(llm, "get_client", lambda: client)

    with TestClient(main.app) as http:
        resp = http.get("/api/analyze/stream", params={"text": "50 MW Texas aire Q4 2027"})

    assert resp.status_code == 200
    events: list[StreamEvent] = []
    for line in resp.text.splitlines():
        if line.startswith("data:"):
            payload = line[len("data:") :].strip()
            if payload:
                events.append(StreamEvent.model_validate_json(payload))

    assert len(events) >= 3
    spec_done = next(e for e in events if e.step == "spec" and e.status == "done")
    assert "fallback determinista" in (spec_done.message or "")

    last = events[-1]
    assert last.step == "done"
    assert last.status == "done"
    assert last.data is not None
    AnalysisResult.model_validate(last.data)


# ---------------------------------------------------------------- Infraestructura sin secretos hardcoded
_SECRET_PATTERNS = [
    re.compile(r"sk-ant-[A-Za-z0-9_-]{10,}"),
    re.compile(r"AIza[0-9A-Za-z_-]{20,}"),
    re.compile(r"ghp_[A-Za-z0-9]{20,}"),
    re.compile(r"glpat-[A-Za-z0-9_-]{15,}"),
    re.compile(r"AKIA[0-9A-Z]{16}"),
    re.compile(r"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----"),
]


def test_infra_and_deploy_files_exist_without_hardcoded_secrets():
    files = {
        "terraform": Path(REPO_ROOT) / "infra" / "terraform" / "main.tf",
        "dockerfile": Path(REPO_ROOT) / "backend" / "Dockerfile",
        "deploy_script": Path(REPO_ROOT) / "scripts" / "deploy_gcp.sh",
    }
    contents: dict[str, str] = {}
    for key, path in files.items():
        assert path.is_file(), f"Falta archivo esperado: {path}"
        text = path.read_text(encoding="utf-8")
        assert text.strip(), f"Archivo vacío: {path}"
        for pattern in _SECRET_PATTERNS:
            assert not pattern.search(text), f"Posible secreto hardcoded en {path}: {pattern.pattern}"
        contents[key] = text

    assert "google_cloud_run_v2_service" in contents["terraform"]
    assert "USER appuser" in contents["dockerfile"]
    assert "uvicorn app.main:app" in contents["dockerfile"]
    assert "set -euo pipefail" in contents["deploy_script"]
