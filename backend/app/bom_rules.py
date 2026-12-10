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
    Category.large_power_transformer: "Transformador principal de la subestación (recibe la alta tensión de la red)",
    Category.mv_transformer: "Transformador de distribución (baja la tensión para los equipos del edificio)",
    Category.mv_switchgear: "Tablero eléctrico de media tensión (protege y reparte la energía de la subestación)",
    Category.lv_switchgear: "Tablero eléctrico de baja tensión (reparte la energía dentro del edificio)",
    Category.generator: "Generador diésel de respaldo",
    Category.ups: "UPS: respaldo de energía ininterrumpida (baterías)",
    Category.cdu: "CDU: unidad que distribuye el líquido de enfriamiento a los racks",
    Category.chiller: "Chiller: enfriadora de agua de gran capacidad",
    Category.busway: "Busway: ducto de barras que lleva la energía a los racks",
}

REDUNDANCY_ES = {
    "N": "sin unidades de reserva (N)",
    "N+1": "una unidad de reserva (N+1)",
    "2N": "todo duplicado (2N)",
}


def ceil_safe(x: float) -> int:
    """`ceil` robusto a errores de coma flotante (p. ej. 10 * 1.1 = 11.000000000000002)."""
    return math.ceil(round(x, 6))


def facility_mw(spec: ProjectSpec) -> float:
    return spec.it_load_mw * spec.pue_assumed


def _fmt(x: float) -> str:
    return f"{x:,.1f}".rstrip("0").rstrip(".")


def _apply_redundancy(base: int, extra: int | str) -> int:
    """`extra` = unidades adicionales, o "double" para duplicar (2N)."""
    return base * 2 if extra == "double" else base + int(extra)


def transformer_sizing(spec: ProjectSpec, rules: dict[str, Any] | None = None) -> tuple[int, int]:
    """Transformador principal escalonado por carga: devuelve (unidades_base_sin_redundancia, unit_mva).

    req = facility_mw × margen. Si cabe en el tamaño mayor, 1 unidad del menor tamaño estándar que la
    cubra; si no, n = ceil(req / mayor) unidades del menor tamaño que cubra req / n.
    """
    lpt = (rules or load_bom_rules())["large_power_transformer"]
    options = sorted(lpt["unit_mva_options"])
    req = facility_mw(spec) * lpt["margin"]
    n = max(1, ceil_safe(req / options[-1]))
    per_unit = round(req / n, 6)
    unit_mva = next(o for o in options if o >= per_unit)
    return n, unit_mva


def chiller_base(spec: ProjectSpec, rules: dict[str, Any] | None = None) -> int:
    ch = (rules or load_bom_rules())["chiller"]
    return ceil_safe(spec.it_load_mw * (1 - spec.liquid_fraction * 0.6) / ch["unit_mw_heat"])


def compute_quantities(spec: ProjectSpec, rules: dict[str, Any] | None = None) -> dict[Category, int]:
    """Cantidades por categoría según las reglas. Omite CDU si liquid_fraction == 0."""
    r = rules or load_bom_rules()
    red = spec.redundancy
    fac = facility_mw(spec)
    it = spec.it_load_mw
    lf = spec.liquid_fraction
    q: dict[Category, int] = {}

    # Transformador principal: tamaño escalonado (40/60/80/100 MVA) + redundancia (N:0, N+1:+1, 2N: duplica)
    lpt_base, _ = transformer_sizing(spec, r)
    q[Category.large_power_transformer] = _apply_redundancy(
        lpt_base, r["large_power_transformer"]["redundancy_extra"][red]
    )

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

    # Chillers: ceil(it*(1 - lf*0.6)/3.5) + redundancia (N:0, N+1:+1, 2N: duplica)
    q[Category.chiller] = _apply_redundancy(chiller_base(spec, r), r["chiller"]["redundancy_extra"][red])

    # Busway: ceil(it/0.5) tramos
    q[Category.busway] = ceil_safe(it / 0.5)
    return q


def _rating(cat: Category, rules: dict[str, Any], spec: ProjectSpec) -> str:
    rule = rules[cat.value]
    fields = {k: v for k, v in rule.items() if not isinstance(v, (dict, list))}
    if cat == Category.large_power_transformer:
        fields["unit_mva"] = transformer_sizing(spec, rules)[1]
    return rule["rating_template"].format(**fields)


_CHILLER_RESERVE_ES = {
    "N": "sin unidades de reserva (N)",
    "N+1": "más 1 unidad de reserva (N+1)",
    "2N": "duplicando todas las unidades (2N)",
}


def _rationale(cat: Category, qty: int, spec: ProjectSpec, rules: dict[str, Any]) -> str:
    fac = facility_mw(spec)
    it = spec.it_load_mw
    red = REDUNDANCY_ES[spec.redundancy]
    f, i = _fmt(fac), _fmt(it)
    lf_pct = round(spec.liquid_fraction * 100)
    lpt_base, unit_mva = transformer_sizing(spec, rules)
    lpt_req = _fmt(fac * rules["large_power_transformer"]["margin"])
    texts = {
        Category.large_power_transformer: (
            f"Consumo total de la instalación de {f} MW (equipos de TI {i} MW × PUE {spec.pue_assumed}) "
            f"más 10% de margen ≈ {lpt_req} MVA, cubiertos con {lpt_base} "
            f"{'unidad' if lpt_base == 1 else 'unidades'} de {unit_mva} MVA; con {red}: {qty} unidades."
        ),
        Category.mv_transformer: (
            f"Un transformador de 3 MVA por cada ~2.5 MW del consumo total ({f} MW), con {red}: {qty} unidades."
        ),
        Category.mv_switchgear: (
            f"Un tablero de media tensión por cada ~25 MW del consumo total ({f} MW), con {red}: {qty} tableros."
        ),
        Category.lv_switchgear: (
            f"Un tablero de baja tensión por cada transformador de distribución ({qty} unidades), "
            f"con la misma redundancia ({spec.redundancy})."
        ),
        Category.generator: (
            f"Generadores de 2.5 MW para respaldar los {f} MW de consumo total, con {red}: {qty} unidades."
        ),
        Category.ups: (
            f"Bloques UPS de 1.5 MW para {i} MW de equipos de TI, con {red}: {qty} unidades."
        ),
        Category.cdu: (
            f"Unidades de 1.5 MW para el {lf_pct}% de la carga de TI enfriada con líquido "
            f"({_fmt(it * spec.liquid_fraction)} MW) más 15% de reserva: {qty} unidades."
        ),
        Category.chiller: (
            f"Chillers de ~3.5 MW de enfriamiento cada uno para "
            + (f"el calor que no retira el enfriamiento líquido (líquido al {lf_pct}%)" if lf_pct
               else f"todo el calor de los {i} MW de equipos de TI")
            + f": {chiller_base(spec, rules)} necesarios, "
            f"{_CHILLER_RESERVE_ES[spec.redundancy]}: {qty} unidades."
        ),
        Category.busway: (
            f"Un tramo de busway (~30 m) por cada 0.5 MW de equipos de TI ({i} MW): {qty} tramos."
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
            rating=_rating(cat, r, spec),
            quantity=quantities[cat],
            sizing_rationale=_rationale(cat, quantities[cat], spec, r),
        )
        for cat in CATEGORY_ORDER
        if cat in quantities
    ]
    return Bom(items=items)
