from datetime import date

import pytest

from app.bom_rules import build_bom, ceil_safe, compute_quantities
from app.schemas import Category, CoolingType, ProjectSpec

C = Category


def make_spec(mw=200.0, cooling=CoolingType.liquid, lf=0.8, red="N+1", pue=1.3) -> ProjectSpec:
    return ProjectSpec(
        name="Test", it_load_mw=mw, location="Abilene, Texas", cooling=cooling,
        liquid_fraction=lf, target_energization=date(2027, 12, 1), redundancy=red, pue_assumed=pue,
    )


def test_ceil_safe_float_noise():
    assert ceil_safe(10 * 1.1) == 11
    assert ceil_safe(11.001) == 12
    assert ceil_safe(4.0) == 4


def test_hyperscale_texas_quantities():
    q = compute_quantities(make_spec())
    # facility = 260 MW
    assert q == {
        C.large_power_transformer: 4,   # ceil(286/100)=3 +1
        C.mv_transformer: 115,          # ceil(104*1.1)=115
        C.mv_switchgear: 11,            # ceil(10.4)=11 (N+1 factor 1.0)
        C.lv_switchgear: 115,           # = mv_transformer
        C.generator: 115,               # 104 + ceil(10.4)=11
        C.ups: 155,                     # ceil(134*1.15)=155
        C.cdu: 124,                     # ceil(107*1.15)=124
        C.chiller: 31,                  # ceil(104/3.5)=30 +1
        C.busway: 400,
    }


def test_redundancy_n_vs_2n():
    qn = compute_quantities(make_spec(mw=20, red="N", lf=0.5, cooling=CoolingType.hybrid))
    q2 = compute_quantities(make_spec(mw=20, red="2N", lf=0.5, cooling=CoolingType.hybrid))
    # facility = 26 MW
    assert qn[C.large_power_transformer] == 1      # ceil(28.6/100)
    assert q2[C.large_power_transformer] == 2      # duplica
    assert qn[C.mv_transformer] == 11              # ceil(10.4)
    assert q2[C.mv_transformer] == 22
    assert qn[C.mv_switchgear] == 2 and q2[C.mv_switchgear] == 4
    assert qn[C.generator] == 11 and q2[C.generator] == 22
    assert qn[C.ups] == 14 and q2[C.ups] == 28
    assert q2[C.lv_switchgear] == q2[C.mv_transformer]
    # CDU y chiller no dependen de la redundancia en las reglas
    assert qn[C.cdu] == q2[C.cdu] == 9              # ceil(ceil(6.67)=7 * 1.15)=9
    assert qn[C.chiller] == q2[C.chiller] == 5      # ceil(14/3.5)=4 +1


def test_cdu_omitted_when_air_cooled():
    bom = build_bom(make_spec(mw=48, cooling=CoolingType.air, lf=0.0))
    cats = [i.category for i in bom.items]
    assert C.cdu not in cats
    assert len(cats) == 8


def test_build_bom_shape():
    bom = build_bom(make_spec())
    assert [i.category for i in bom.items][0] == C.large_power_transformer
    lpt = bom.items[0]
    assert lpt.rating == "100 MVA, 138/34.5 kV, ONAN/ONAF"
    assert "N+1" in lpt.sizing_rationale
    for item in bom.items:
        assert item.quantity > 0
        assert item.description and item.rating and item.sizing_rationale


@pytest.mark.parametrize("red", ["N", "N+1", "2N"])
def test_more_redundancy_never_fewer_units(red):
    base = compute_quantities(make_spec(red="N"))
    other = compute_quantities(make_spec(red=red))
    for cat, qty in base.items():
        assert other[cat] >= qty
