from datetime import date, timedelta

import pytest

from app.bom_rules import build_bom
from app.risk_rules import (
    build_risk_report,
    classify_risk,
    compute_critical_path,
    compute_order_by,
    compute_risk_item,
)
from app.schemas import Category, CoolingType, ProjectSpec, RiskLevel

C = Category
TODAY = date(2026, 12, 10)


def make_spec(target=date(2027, 12, 1), lf=0.8) -> ProjectSpec:
    return ProjectSpec(
        name="Test", it_load_mw=200, location="Abilene, Texas", cooling=CoolingType.liquid,
        liquid_fraction=lf, target_energization=target,
    )


def test_order_by_formula():
    assert compute_order_by(date(2027, 12, 1), 210, 16) == date(2027, 12, 1) - timedelta(weeks=226)
    assert compute_order_by(date(2027, 12, 1), 40, 4) == date(2027, 1, 27)


@pytest.mark.parametrize(
    "delta_days, expected",
    [
        (-1, RiskLevel.critical),
        (0, RiskLevel.high),                 # hoy no es < hoy
        (13 * 7 - 1, RiskLevel.high),
        (13 * 7, RiskLevel.medium),
        (26 * 7 - 1, RiskLevel.medium),
        (26 * 7, RiskLevel.low),
        (400, RiskLevel.low),
    ],
)
def test_classify_boundaries(delta_days, expected):
    assert classify_risk(TODAY + timedelta(days=delta_days), TODAY) == expected


def test_compute_risk_item_uses_lead_times():
    item = compute_risk_item(C.busway, make_spec(), TODAY)
    assert (item.lead_time_weeks_low, item.lead_time_weeks_high, item.install_buffer_weeks) == (16, 40, 4)
    assert item.order_by == date(2027, 1, 27)
    assert item.risk == RiskLevel.high
    assert item.explanation
    assert 2 <= len(item.mitigations) <= 3


def test_texas_report_with_fixed_today():
    spec = make_spec()
    report = build_risk_report(build_bom(spec).items, spec, TODAY)
    by_cat = {i.category: i for i in report.items}
    assert by_cat[C.large_power_transformer].risk == RiskLevel.critical
    assert by_cat[C.cdu].order_by == date(2027, 12, 1) - timedelta(weeks=58)
    assert by_cat[C.cdu].risk == RiskLevel.critical
    assert by_cat[C.busway].risk == RiskLevel.high
    # critical_path: critical/high ordenadas por order_by ascendente
    assert report.critical_path[0] == C.large_power_transformer
    assert report.critical_path[-1] == C.busway
    dates = [by_cat[c].order_by for c in report.critical_path]
    assert dates == sorted(dates)
    assert report.summary.startswith("Para energizar en diciembre de 2027")


def test_far_target_is_low_and_empty_critical_path():
    spec = make_spec(target=date(2032, 6, 1))
    report = build_risk_report(build_bom(spec).items, spec, TODAY)
    assert all(i.risk == RiskLevel.low for i in report.items)
    assert report.critical_path == []
    assert report.summary.startswith("Para energizar en junio de 2032, debes ordenar")


def test_critical_path_excludes_medium_low():
    spec = make_spec(target=date(2028, 9, 1), lf=0.0)
    items = [compute_risk_item(c, spec, TODAY) for c in (C.busway, C.ups, C.large_power_transformer)]
    levels = {i.category: i.risk for i in items}
    path = compute_critical_path(items)
    assert all(levels[c] in (RiskLevel.critical, RiskLevel.high) for c in path)
    assert C.busway not in path  # 2028-09-01 - 44 sem = 2027-10-28 → low
