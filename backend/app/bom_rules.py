"""BOM determinista a partir de `data/bom_rules.json`.

Las cantidades de LeadTime SIEMPRE salen de aquí; el LLM solo ajusta textos.
"""
from __future__ import annotations

import math
from typing import Any

from app.data import load_bom_rules
from app.schemas import Bom, BomItem, Category, ProjectSpec

# Orden de presentación (de mayor a menor lead time típico).
CATEGORY_ORDER: list[Category] = [
    Category.large_power_transformer,
    Category.mv_transformer,
    Category.mv_switchgear,
    Category.lv_switchgear,
    Category.generator,
    Category.ups,
    Category.cdu,
    Category.chiller,
    Category.busway,
]

DESCRIPTIONS_ES: dict[Category, str] = {
    Category.large_power_transformer: "Transformador de potencia de subestación HV/MV",
    Category.mv_transformer: "Transformador MV/LV tipo unit substation",
    Category.mv_switchgear: "Switchgear de media tensión (lineup)",
    Category.lv_switchgear: "Switchboard / switchgear de baja tensión",
    Category.generator: "Grupo electrógeno diésel de respaldo",
    Category.ups: "Sistema UPS modular",
    Category.cdu: "CDU (coolant distribution unit) para enfriamiento líquido",
    Category.chiller: "Chiller de gran tonelaje",
    Category.busway: "Busway de distribución a racks",
}

REDUNDANCY_ES = {
    "N": "sin redundancia (N)",
    "N+1": "redundancia N+1",
    "2N": "redundancia 2N (sistemas duplicados)",
}


def ceil_safe(x: float) -> int:
    """`ceil` robusto a errores de coma flotante (p. ej. 10 * 1.1 = 11.000000000000002)."""
    return math.ceil(round(x, 6))


def facility_mw(spec: ProjectSpec) -> float:
    return spec.it_load_mw * spec.pue_assumed


def _fmt(x: float) -> str:
    return f"{x:,.1f}".rstrip("0").rstrip(".")


def compute_quantities(spec: ProjectSpec, rules: dict[str, Any] | None = None) -> dict[Category, int]:
    """Cantidades por categoría según las reglas. Omite CDU si liquid_fraction == 0."""
    r = rules or load_bom_rules()
    red = spec.redundancy
    fac = facility_mw(spec)
    it = spec.it_load_mw
    lf = spec.liquid_fraction
    q: dict[Category, int] = {}

    # Transformador de potencia: ceil(fac*1.1/unit) + extra (N:0, N+1:+1, 2N: duplica)
    lpt = r["large_power_transformer"]
    base = ceil_safe(fac * 1.1 / lpt["unit_mva"])
    extra = lpt["redundancy_extra"][red]
    q[Category.large_power_transformer] = base * 2 if extra == "double" else base + int(extra)

    # Transformador MV: ceil(ceil(fac/2.5) * factor)
    mvt = r["mv_transformer"]
    q[Category.mv_transformer] = ceil_safe(ceil_safe(fac / 2.5) * mvt["redundancy_factor"][red])

    # Switchgear MV: ceil(ceil(fac/25) * factor)
    mvs = r["mv_switchgear"]
    q[Category.mv_switchgear] = ceil_safe(ceil_safe(fac / 25) * mvs["redundancy_factor"][red])

    # Switchgear LV = cantidad de transformadores MV
    q[Category.lv_switchgear] = q[Category.mv_transformer]

    # Generadores: base + extra (N:0, N+1: ceil(base/10), 2N: base)
    gen = r["generator"]
    gbase = ceil_safe(fac / gen["unit_mw"])
    gextra = {"N": 0, "N+1": ceil_safe(gbase / 10), "2N": gbase}[red]
    q[Category.generator] = gbase + gextra

    # UPS: ceil(ceil(it/1.5) * factor)
    ups = r["ups"]
    q[Category.ups] = ceil_safe(ceil_safe(it / ups["unit_mw"]) * ups["redundancy_factor"][red])

    # CDU: ceil(ceil(it*lf/1.5) * 1.15); se omite si no hay carga líquida
    if lf > 0:
        cdu = r["cdu"]
        q[Category.cdu] = ceil_safe(ceil_safe(it * lf / cdu["unit_mw"]) * 1.15)

    # Chillers: ceil(it*(1 - lf*0.6)/3.5) + 1
    ch = r["chiller"]
    q[Category.chiller] = ceil_safe(it * (1 - lf * 0.6) / ch["unit_mw_heat"]) + 1

    # Busway: ceil(it/0.5) tramos
    q[Category.busway] = ceil_safe(it / 0.5)
    return q


def _rating(cat: Category, rules: dict[str, Any]) -> str:
    rule = rules[cat.value]
    return rule["rating_template"].format(**{k: v for k, v in rule.items() if not isinstance(v, (dict, list))})


def _rationale(cat: Category, qty: int, spec: ProjectSpec) -> str:
    fac = facility_mw(spec)
    it = spec.it_load_mw
    red = REDUNDANCY_ES[spec.redundancy]
    f, i = _fmt(fac), _fmt(it)
    lf_pct = round(spec.liquid_fraction * 100)
    texts = {
        Category.large_power_transformer: (
            f"Carga de instalación de {f} MW (IT {i} MW × PUE {spec.pue_assumed}) más 10% de margen, "
            f"en unidades de 100 MVA, con {red}: {qty} unidades."
        ),
        Category.mv_transformer: (
            f"Un transformador de 3 MVA por cada ~2.5 MW de carga de instalación ({f} MW), con {red}: {qty} unidades."
        ),
        Category.mv_switchgear: (
            f"Un lineup de 34.5 kV por cada ~25 MW de carga de instalación ({f} MW), con {red}: {qty} lineups."
        ),
        Category.lv_switchgear: (
            f"Un switchboard de 480 V por cada transformador MV/LV ({qty} unidades), heredando la {red}."
        ),
        Category.generator: (
            f"Generadores de 2.5 MWe para respaldar {f} MW de carga de instalación, con {red}: {qty} unidades."
        ),
        Category.ups: (
            f"Bloques UPS de 1.5 MW para {i} MW de carga IT, con {red}: {qty} unidades."
        ),
        Category.cdu: (
            f"CDUs de 1.5 MW para el {lf_pct}% de la carga IT enfriada por líquido "
            f"({_fmt(it * spec.liquid_fraction)} MW) más 15% de reserva: {qty} unidades."
        ),
        Category.chiller: (
            f"Chillers de ~3.5 MW térmicos (1,000 TR) para el calor residual no capturado por líquido "
            f"(enfriamiento líquido al {lf_pct}%), más 1 unidad de reserva (N+1): {qty} unidades."
        ),
        Category.busway: (
            f"Un tramo de busway (~30 m) por cada 0.5 MW de carga IT ({i} MW): {qty} tramos."
        ),
    }
    return texts[cat]


def build_bom(spec: ProjectSpec, rules: dict[str, Any] | None = None) -> Bom:
    """BOM preliminar/fallback 100% determinista."""
    r = rules or load_bom_rules()
    quantities = compute_quantities(spec, r)
    items = [
        BomItem(
            category=cat,
            description=DESCRIPTIONS_ES[cat],
            rating=_rating(cat, r),
            quantity=quantities[cat],
            sizing_rationale=_rationale(cat, quantities[cat], spec),
        )
        for cat in CATEGORY_ORDER
        if cat in quantities
    ]
    return Bom(items=items)
