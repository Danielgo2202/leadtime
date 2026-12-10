import json
from datetime import date

import pytest

from app import llm
from app.agents import bom_builder, rfq_writer, risk_analyst, supplier_scout
from app.agents.base import PROMPT_FILES, load_prompt
from app.bom_rules import build_bom
from app.schemas import (
    Bom, Category, CoolingType, ProjectSpec, RiskLevel, RiskReport, Supplier, SupplierShortlist,
)
from tests.fakes import FakeClient

C = Category
TODAY = date(2026, 12, 10)


@pytest.fixture
def spec() -> ProjectSpec:
    return ProjectSpec(
        name="Campus Abilene 200 MW", it_load_mw=200, location="Abilene, Texas", country="US",
        cooling=CoolingType.liquid, liquid_fraction=0.8, target_energization=date(2027, 12, 1),
    )


@pytest.fixture
def mx_spec() -> ProjectSpec:
    return ProjectSpec(
        name="DC Querétaro 20 MW", it_load_mw=20, location="Querétaro, México", country="MX",
        cooling=CoolingType.hybrid, liquid_fraction=0.5, target_energization=date(2028, 3, 1),
        redundancy="2N",
    )


def use_fake(monkeypatch, responses):
    client = FakeClient(responses=list(responses))
    monkeypatch.setattr(llm, "get_client", lambda: client)
    return client


def test_all_prompts_load_from_files():
    for agent in PROMPT_FILES:
        assert load_prompt(agent).startswith("Eres ")


# ------------------------------------------------------------ BOM builder
async def test_bom_builder_keeps_rule_quantities_and_takes_texts(monkeypatch, spec):
    prelim = build_bom(spec)
    proposed = prelim.model_dump(mode="json")
    for it in proposed["items"]:
        it["description"] = f"LLM {it['category']}"
        it["rating"] = f"rating LLM {it['category']}"
    # cambio de cantidad SIN justificación → rechazado
    proposed["items"][0]["quantity"] = 5
    proposed["items"][0]["sizing_rationale"] = "Texto sin explicación."
    # cambio moderado y justificado → aceptado (UPS 155 → 160)
    ups = next(i for i in proposed["items"] if i["category"] == "ups")
    ups["quantity"] = 160
    ups["sizing_rationale"] = "Se ajusta de 155 a 160 bloques para cuadrar bloques de 4 por sala."
    # categoría fuera del preliminar → descartada (duplicamos una existente con otro nombre no válido)
    use_fake(monkeypatch, [json.dumps(proposed)])

    out = await bom_builder.run(spec)
    assert not out.fallback
    by_cat = {i.category: i for i in out.value.items}
    assert by_cat[C.large_power_transformer].quantity == 4
    assert by_cat[C.large_power_transformer].sizing_rationale == prelim.items[0].sizing_rationale
    assert by_cat[C.large_power_transformer].description == "LLM large_power_transformer"
    assert by_cat[C.ups].quantity == 160
    assert by_cat[C.busway].rating == "rating LLM busway"
    assert "rechazado" in out.note


def test_merge_drops_extra_categories_and_fills_missing(spec):
    prelim = build_bom(spec.model_copy(update={"liquid_fraction": 0.0, "cooling": CoolingType.air}))
    assert C.cdu not in {i.category for i in prelim.items}
    proposed = Bom(items=[
        prelim.items[0].model_copy(update={"description": "nuevo"}),
        prelim.items[0].model_copy(update={"category": C.cdu, "quantity": 10}),
    ])
    merged, notes = bom_builder.merge_bom(prelim, proposed)
    cats = [i.category for i in merged.items]
    assert cats == [i.category for i in prelim.items]
    assert C.cdu not in cats
    assert merged.items[0].description == "nuevo"
    assert [i.quantity for i in merged.items] == [i.quantity for i in prelim.items]
    assert any("cdu" in n for n in notes)


def test_merge_rejects_large_justified_change(spec):
    prelim = build_bom(spec)
    item = prelim.items[0]
    proposed = Bom(items=[item.model_copy(update={
        "quantity": item.quantity * 3,
        "sizing_rationale": f"Se aumenta de {item.quantity} a {item.quantity * 3} por expansión futura.",
    })])
    merged, _ = bom_builder.merge_bom(prelim, proposed)
    assert merged.items[0].quantity == item.quantity


async def test_bom_builder_fallback_on_double_failure(monkeypatch, spec):
    use_fake(monkeypatch, ["basura", "más basura"])
    out = await bom_builder.run(spec)
    assert out.fallback
    assert out.value == build_bom(spec)


# --------------------------------------------------------- supplier scout
def test_supplier_fallback_mix_lpt(spec):
    sl = supplier_scout.select_fallback(C.large_power_transformer, spec, build_bom(spec).items[0])
    assert sl.category == C.large_power_transformer
    assert 4 <= len(sl.suppliers) <= 6
    types = [s.supplier_type for s in sl.suppliers]
    assert types.count("oem") >= 2
    assert any(t in ("refurbished", "rental") for t in types)
    assert any(s.hq_country != "US" for s in sl.suppliers)
    assert all(s.source == "seed" and s.url is None for s in sl.suppliers)
    # nunca plazos inventados: solo la nota del seed para puentes
    assert all(s.lead_time_signal is None for s in sl.suppliers if s.supplier_type == "oem")
    assert all("Abilene, Texas" in s.why_relevant for s in sl.suppliers)


def test_supplier_fallback_only_valid_categories(spec):
    for cat in C:
        sl = supplier_scout.select_fallback(cat, spec)
        valid = {s["name"] for s in supplier_scout.candidates_for(cat)}
        assert sl.suppliers, cat
        assert {s.name for s in sl.suppliers} <= valid


def test_supplier_fallback_prefers_local_for_mexico(mx_spec):
    sl = supplier_scout.select_fallback(C.mv_transformer, mx_spec)
    names = [s.name for s in sl.suppliers]
    assert names[0] in ("GE Vernova / Prolec GE", "WEG")


async def test_supplier_scout_llm_sanitized(monkeypatch, spec):
    proposed = SupplierShortlist(category=C.generator, suppliers=[
        Supplier(name="caterpillar", hq_country="XX", supplier_type="rental", why_relevant="Para Abilene.",
                 lead_time_signal="Entrega en 40 semanas"),
        Supplier(name="Inventado SA", hq_country="US", supplier_type="oem", why_relevant="x"),
        Supplier(name="Web Gen Co", hq_country="US", supplier_type="oem", why_relevant="x", source="web"),
        Supplier(name="Aggreko", hq_country="GB", supplier_type="rental", why_relevant="Puente en Texas."),
    ])
    use_fake(monkeypatch, [proposed.model_dump_json()])
    out = await supplier_scout.run(C.generator, spec)
    assert not out.fallback
    names = [s.name for s in out.value.suppliers]
    assert names[0] == "Caterpillar"
    cat = out.value.suppliers[0]
    assert cat.hq_country == "US" and cat.supplier_type == "oem"  # corregido desde el seed
    assert cat.lead_time_signal is None                            # plazo inventado eliminado
    assert "Inventado SA" not in names and "Web Gen Co" not in names
    assert "Aggreko" in names
    assert len(names) >= 4                                         # completado con seed


async def test_supplier_scout_offline(spec):
    out = await supplier_scout.run(C.cdu, spec, use_llm=False)
    assert out.fallback and out.value.category == C.cdu


async def test_supplier_scout_web_falls_back(monkeypatch, spec):
    monkeypatch.setenv("ENABLE_WEB_SEARCH", "1")
    monkeypatch.setenv("LEADTIME_PROVIDER", "anthropic")  # web_search solo existe en Anthropic
    client = use_fake(monkeypatch, [RuntimeError("web caído"), "no json", "tampoco"])
    out = await supplier_scout.run(C.ups, spec)
    assert out.fallback
    assert "tools" in client.calls[0] and "tools" not in client.calls[1]


# ----------------------------------------------------------- risk analyst
async def test_risk_analyst_overwrites_numbers(monkeypatch, spec):
    computed = [risk_analyst.compute_item(c, spec, TODAY) for c in (C.large_power_transformer, C.busway)]
    bogus = RiskReport(
        items=[
            computed[0].model_copy(update={
                "lead_time_weeks_high": 1, "order_by": date(2030, 1, 1), "risk": RiskLevel.low,
                "explanation": "Narrativa LLM.", "mitigations": ["a", "b", "c", "d"],
            }),
        ],
        critical_path=[C.busway],
        summary="Resumen LLM.",
    )
    use_fake(monkeypatch, [bogus.model_dump_json()])
    out = await risk_analyst.run(spec, computed, today=TODAY)
    assert not out.fallback
    lpt, bus = out.value.items
    assert lpt.lead_time_weeks_high == 210
    assert lpt.order_by == computed[0].order_by
    assert lpt.risk == RiskLevel.critical
    assert lpt.explanation == "Narrativa LLM."
    assert lpt.mitigations == ["a", "b", "c"]
    assert bus.explanation == computed[1].explanation      # sin narrativa → plantilla
    assert out.value.critical_path == [C.large_power_transformer, C.busway]
    assert out.value.summary == "Resumen LLM."


async def test_risk_analyst_offline(spec):
    computed = [risk_analyst.compute_item(c, spec, TODAY) for c in C]
    out = await risk_analyst.run(spec, computed, today=TODAY, use_llm=False)
    assert out.fallback
    assert out.value.summary.startswith("Para energizar en diciembre de 2027")


# ------------------------------------------------------------- RFQ writer
def test_rfq_template(spec):
    item = build_bom(spec).items[0]
    sup = supplier_scout.select_fallback(item.category, spec, item).suppliers[0]
    risk = risk_analyst.compute_item(item.category, spec, TODAY)
    rfq = rfq_writer.template_rfq(spec, item, sup, risk)
    assert rfq.subject == "RFQ – 4x Power Transformer – Campus Abilene 200 MW – Energization December 2027"
    assert rfq.supplier_name == sup.name
    for token in ("[Your Name]", "[Company]", "[Phone]", "10 business days", "production slots",
                  "100 MVA, 138/34.5 kV"):
        assert token in rfq.body
    assert len(rfq.body.split()) <= 220


async def test_rfq_llm_overrides_supplier_and_category(monkeypatch, spec):
    item = build_bom(spec).items[-1]
    risk = risk_analyst.compute_item(item.category, spec, TODAY)
    sup = Supplier(name="Eaton", hq_country="IE", supplier_type="oem", why_relevant="x")
    use_fake(monkeypatch, [json.dumps({
        "category": "ups", "supplier_name": "Otro", "subject": "RFQ – x", "body": "Hello",
    })])
    out = await rfq_writer.run(spec, item, sup, risk)
    assert not out.fallback
    assert out.value.category == C.busway and out.value.supplier_name == "Eaton"
    assert out.value.body == "Hello"


async def test_rfq_without_supplier(spec):
    item = build_bom(spec).items[0]
    risk = risk_analyst.compute_item(item.category, spec, TODAY)
    out = await rfq_writer.run(spec, item, None, risk, use_llm=False)
    assert out.value.supplier_name == "[Supplier]"
