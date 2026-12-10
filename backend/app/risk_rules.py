"""Cálculo de riesgo determinista a partir de `data/lead_times.json`.

order_by = target_energization − (lead_time_weeks_high + install_buffer_weeks) semanas
risk: order_by < hoy → critical; < hoy+13 sem → high; < hoy+26 sem → medium; si no → low.
"""
from __future__ import annotations

from datetime import date, timedelta
from typing import Any, Iterable

from app.data import load_lead_times
from app.labels import CATEGORY_ES, date_es, month_year_es
from app.schemas import BomItem, Category, ProjectSpec, RiskItem, RiskLevel, RiskReport

HIGH_WINDOW_WEEKS = 13
MEDIUM_WINDOW_WEEKS = 26


def compute_order_by(target_energization: date, lead_time_weeks_high: int, install_buffer_weeks: int) -> date:
    return target_energization - timedelta(weeks=lead_time_weeks_high + install_buffer_weeks)


def classify_risk(order_by: date, today: date) -> RiskLevel:
    if order_by < today:
        return RiskLevel.critical
    if order_by < today + timedelta(weeks=HIGH_WINDOW_WEEKS):
        return RiskLevel.high
    if order_by < today + timedelta(weeks=MEDIUM_WINDOW_WEEKS):
        return RiskLevel.medium
    return RiskLevel.low


# ------------------------------------------------ plantillas de fallback
MITIGATIONS_ES: dict[Category, list[str]] = {
    Category.large_power_transformer: [
        "Apartar un turno de fabricación pagando un anticipo y firmar un contrato marco con 2 fabricantes.",
        "Pedir un modelo estándar del catálogo del fabricante en lugar de uno a la medida: se fabrica antes.",
        "Evaluar un transformador reacondicionado o móvil como solución temporal y energizar por etapas.",
    ],
    Category.mv_transformer: [
        "Repartir el pedido entre 2 o 3 fabricantes, incluyendo opciones en México.",
        "Usar un solo modelo estándar para todas las unidades: así se puede comprar de inventario o en serie.",
        "Energizar por etapas: comprometer primero las unidades de la primera etapa.",
    ],
    Category.mv_switchgear: [
        "Apartar un turno de fabricación pagando un anticipo y cerrar el diseño eléctrico cuanto antes.",
        "Aceptar las configuraciones estándar del fabricante en lugar de diseños a la medida.",
        "Repartir el pedido por etapas entre dos proveedores.",
    ],
    Category.lv_switchgear: [
        "Usar tableros de modelo estándar para poder comprar de inventario.",
        "Consultar distribuidores con equipos en inventario para la primera etapa.",
        "Firmar un contrato marco por el volumen total con entregas escalonadas.",
    ],
    Category.generator: [
        "Apartar producción del año con un anticipo (los grandes operadores de nube ya lo hacen).",
        "Rentar generadores temporales para arrancar la primera etapa.",
        "Abrir la compra a 2 o 3 fabricantes con equipos equivalentes.",
    ],
    Category.ups: [
        "Hacer el pedido de la primera etapa ya, con opción de compra sobre el resto.",
        "Aceptar los módulos y baterías estándar del fabricante.",
        "Repartir el pedido entre dos fabricantes para no depender de la fila de pedidos de uno solo.",
    ],
    Category.cdu: [
        "Apartar producción con un anticipo: pocos fabricantes producen estos equipos en volumen.",
        "Aprobar al menos 2 modelos compatibles con los racks para tener alternativa.",
        "Escalonar las entregas al ritmo en que se instalan los racks.",
    ],
    Category.chiller: [
        "Hacer el pedido de los equipos grandes con anticipación y un anticipo.",
        "Rentar enfriamiento temporal para arrancar la primera etapa.",
        "Aceptar modelos estándar del catálogo del fabricante.",
    ],
    Category.busway: [
        "Definir pronto la distribución de los racks para que el fabricante pueda empezar.",
        "Asegurar el precio del cobre con un contrato marco.",
        "Pedir primero los tramos de la primera etapa.",
    ],
}

_RISK_PHRASE_ES = {
    RiskLevel.critical: "la fecha para hacer el pedido ya pasó: vas tarde y hay que actuar de inmediato",
    RiskLevel.high: "hay que hacer el pedido en menos de 3 meses",
    RiskLevel.medium: "hay que hacer el pedido en los próximos 3 a 6 meses",
    RiskLevel.low: "hay más de 6 meses de margen para pedirlo, pero conviene apartar el turno de fabricación",
}


def template_explanation(cat: Category, risk: RiskLevel, order_by: date, lt: dict[str, Any]) -> str:
    return (
        f"{lt['bottleneck']} Hoy la entrega tarda entre {lt['weeks_low']} y {lt['weeks_high']} semanas, así que "
        f"{_RISK_PHRASE_ES[risk]} (pedir antes del {date_es(order_by)})."
    )


def template_mitigations(cat: Category) -> list[str]:
    return list(MITIGATIONS_ES[cat])


# ------------------------------------------------------------ cálculo
def compute_risk_item(
    category: Category,
    spec: ProjectSpec,
    today: date,
    lead_times: dict[str, Any] | None = None,
) -> RiskItem:
    lt = (lead_times or load_lead_times())[category.value]
    order_by = compute_order_by(spec.target_energization, lt["weeks_high"], lt["install_buffer_weeks"])
    risk = classify_risk(order_by, today)
    return RiskItem(
        category=category,
        lead_time_weeks_low=lt["weeks_low"],
        lead_time_weeks_high=lt["weeks_high"],
        install_buffer_weeks=lt["install_buffer_weeks"],
        order_by=order_by,
        risk=risk,
        explanation=template_explanation(category, risk, order_by, lt),
        mitigations=template_mitigations(category),
    )


def compute_critical_path(items: Iterable[RiskItem]) -> list[Category]:
    hot = [i for i in items if i.risk in (RiskLevel.critical, RiskLevel.high)]
    return [i.category for i in sorted(hot, key=lambda i: (i.order_by, i.category.value))]


def _join_es(parts: list[str]) -> str:
    if len(parts) <= 1:
        return "".join(parts)
    return ", ".join(parts[:-1]) + " y " + parts[-1]


def template_summary(items: list[RiskItem], spec: ProjectSpec, today: date) -> str:
    target = month_year_es(spec.target_energization)
    if not items:
        return f"Para energizar en {target} no se identificaron equipos con tiempos de entrega largos en la lista de equipos."
    ordered = sorted(items, key=lambda i: i.order_by)
    critical = [i for i in ordered if i.risk == RiskLevel.critical]
    high = [i for i in ordered if i.risk == RiskLevel.high]
    first = ordered[0]
    sentences: list[str] = []
    if critical:
        shown = [CATEGORY_ES[i.category] for i in critical[:3]]
        if len(critical) > 3:
            shown.append(f"otras {len(critical) - 3} categorías")
        sentences.append(
            f"Para energizar en {target}, ya vas tarde con {_join_es(shown)}: la fecha para hacer el pedido "
            f"(la primera, {date_es(first.order_by)}) ya pasó."
        )
        sentences.append(
            "Haz el pedido de inmediato apartando turnos de fabricación con un anticipo, y considera equipos "
            "reacondicionados o rentados y energizar por etapas para no perder la fecha."
        )
        if high:
            sentences.append(
                f"Además, hay que pedir {_join_es([CATEGORY_ES[i.category] for i in high])} antes del "
                f"{date_es(high[0].order_by)}."
            )
    elif high:
        sentences.append(
            f"Para energizar en {target}, hay que pedir {_join_es([CATEGORY_ES[i.category] for i in high])} "
            f"antes del {date_es(high[0].order_by)}."
        )
        sentences.append("Aparta turnos de fabricación con un anticipo en las próximas semanas.")
    else:
        sentences.append(
            f"Para energizar en {target}, hay que pedir {CATEGORY_ES[first.category]} antes del "
            f"{date_es(first.order_by)}; hoy hay margen en todos los equipos."
        )
        sentences.append("Aprovecha el margen para negociar contratos marco y apartar turnos de fabricación.")
    return " ".join(sentences[:3])


def build_risk_report(
    bom_items: Iterable[BomItem], spec: ProjectSpec, today: date
) -> RiskReport:
    """Reporte de riesgo 100% determinista (fallback del Analista de Riesgo)."""
    items = [compute_risk_item(b.category, spec, today) for b in bom_items]
    return RiskReport(
        items=items,
        critical_path=compute_critical_path(items),
        summary=template_summary(items, spec, today),
    )
