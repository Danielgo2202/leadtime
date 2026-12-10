import json
from datetime import date

import pytest

from app import llm
from app.agents import spec_parser
from app.agents.spec_parser import parse_spec_text, resolve_input
from app.schemas import CoolingType
from tests.fakes import FakeClient

TODAY = date(2026, 12, 10)


def test_scenario_hyperscale_texas():
    spec = parse_spec_text(resolve_input(None, "hyperscale_texas"), TODAY)
    assert spec.it_load_mw == 200
    assert spec.location == "Abilene, Texas"
    assert spec.country == "US"
    assert spec.cooling == CoolingType.liquid
    assert spec.liquid_fraction == 0.8
    assert spec.target_energization == date(2027, 12, 1)
    assert spec.redundancy == "N+1"
    assert spec.name == "Campus Abilene 200 MW"


def test_scenario_colo_virginia():
    spec = parse_spec_text(resolve_input(None, "colo_virginia"), TODAY)
    assert spec.it_load_mw == 48
    assert spec.location == "Ashburn, Virginia"
    assert spec.cooling == CoolingType.air
    assert spec.liquid_fraction == 0.0
    assert spec.target_energization == date(2028, 6, 1)
    assert spec.redundancy == "N+1"


def test_scenario_edge_mexico():
    spec = parse_spec_text(resolve_input(None, "edge_mexico"), TODAY)
    assert spec.it_load_mw == 20
    assert spec.location == "Querétaro, México"
    assert spec.country == "MX"
    assert spec.cooling == CoolingType.hybrid
    assert spec.liquid_fraction == 0.5
    assert spec.target_energization == date(2028, 3, 1)
    assert spec.redundancy == "2N"
    assert any("carga IT" in a for a in spec.assumptions)


def test_free_text_english_short():
    spec = parse_spec_text("100MW Texas liquid cooling Q4 2027", TODAY)
    assert spec.it_load_mw == 100
    assert spec.location == "Texas"
    assert spec.country == "US"
    assert spec.cooling == CoolingType.liquid
    assert spec.target_energization == date(2027, 12, 1)
    assert spec.redundancy == "N+1"
    assert spec.assumptions  # supuestos documentados


def test_facility_mw_divided_by_pue():
    spec = parse_spec_text("Instalación de 130 MW totales en Phoenix, AZ, Tier IV, inmersión, 2029", TODAY)
    assert spec.it_load_mw == 100
    assert spec.cooling == CoolingType.immersion
    assert spec.liquid_fraction == 0.95
    assert spec.redundancy == "2N"
    assert spec.location == "Phoenix, AZ"
    assert spec.target_energization == date(2029, 12, 1)


def test_no_date_assumes_24_months():
    spec = parse_spec_text("Data center de 30 MW IT en Monterrey, aire", TODAY)
    assert spec.target_energization == date(2028, 12, 10)
    assert spec.country == "MX"
    assert any("24 meses" in a for a in spec.assumptions)


@pytest.mark.parametrize(
    "text, expected",
    [
        ("50 MW IT, energización 2028-03-15", date(2028, 3, 15)),
        ("50 MW IT para el cuarto trimestre de 2028", date(2028, 12, 1)),
        ("50 MW IT target 2028 Q2", date(2028, 6, 1)),
        ("50 MW IT, operating by September 2028", date(2028, 9, 1)),
        ("50 MW IT, H1 2029", date(2029, 6, 1)),
    ],
)
def test_date_formats(text, expected):
    assert parse_spec_text(text, TODAY).target_energization == expected


def test_high_density_racks_imply_liquid():
    spec = parse_spec_text("40 MW IT con racks de 120 kW en Ohio, Q1 2028", TODAY)
    assert spec.cooling == CoolingType.liquid


def test_resolve_input_errors():
    with pytest.raises(ValueError):
        resolve_input(None, None)
    with pytest.raises(KeyError):
        resolve_input(None, "no_existe")


async def test_run_offline_uses_fallback():
    out = await spec_parser.run(scenario_id="hyperscale_texas", today=TODAY, use_llm=False)
    assert out.fallback and out.value.it_load_mw == 200


async def test_run_without_key_falls_back():
    out = await spec_parser.run(text="100MW Texas liquid cooling Q4 2027", today=TODAY)
    assert out.fallback
    assert "ANTHROPIC_API_KEY" in out.note


async def test_run_with_llm(monkeypatch):
    payload = parse_spec_text("100MW Texas liquid cooling Q4 2027", TODAY).model_dump(mode="json")
    payload["name"] = "Proyecto LLM"
    client = FakeClient(responses=[json.dumps(payload)])
    monkeypatch.setattr(llm, "get_client", lambda: client)
    out = await spec_parser.run(text="100MW Texas liquid cooling Q4 2027", today=TODAY)
    assert not out.fallback
    assert out.value.name == "Proyecto LLM"
    assert "Fecha de hoy: 2026-12-10" in client.calls[0]["messages"][0]["content"]
    assert client.calls[0]["system"].startswith("Eres el Agente de Especificación")
