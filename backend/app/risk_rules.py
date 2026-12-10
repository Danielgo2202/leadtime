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
        "Reservar slot de producción con anticipo y framework agreement con 2 fabricantes.",
        "Especificar un rating estándar del fabricante (100 MVA, 138/34.5 kV) para entrar en su línea de producción.",
        "Evaluar transformador reacondicionado o móvil como puente y energizar por fases.",
    ],
    Category.mv_transformer: [
        "Dividir la orden entre 2–3 fabricantes, incluyendo opciones de nearshoring en México.",
        "Estandarizar a un solo rating (3,000 kVA, 34.5 kV/480 V) para acceder a inventario y producción en serie.",
        "Energizar por fases: comprometer primero las unidades del primer bloque de carga.",
    ],
    Category.mv_switchgear: [
        "Reservar slot de producción con anticipo y congelar la ingeniería del lineup cuanto antes.",
        "Aceptar configuraciones estándar del OEM (interruptores en vacío, relés de catálogo).",
        "Dividir la orden por bloques de energización entre dos proveedores.",
    ],
    Category.lv_switchgear: [
        "Estandarizar switchboards de 4000 A con interruptores de catálogo para acceder a inventario.",
        "Consultar distribuidores con inventario disponible para el primer bloque.",
        "Firmar framework agreement por el volumen total con entregas escalonadas.",
    ],
    Category.generator: [
        "Reservar capacidad de producción anual con anticipo (los hyperscalers ya lo hacen).",
        "Rentar generación temporal como puente para la primera fase.",
        "Abrir la especificación a 2–3 OEMs con motores de potencia equivalente.",
    ],
    Category.ups: [
        "Emitir orden temprana de los bloques de la primera fase con opción sobre el resto.",
        "Aceptar módulos y baterías Li-ion estándar del fabricante.",
        "Dividir la orden entre dos fabricantes para reducir la dependencia de un solo backlog.",
    ],
    Category.cdu: [
        "Reservar producción con anticipo: pocos fabricantes producen CDUs a escala.",
        "Homologar al menos 2 modelos de CDU compatibles con los racks de GPU.",
        "Escalonar entregas alineadas con el despliegue de racks por fases.",
    ],
    Category.chiller: [
        "Emitir orden temprana de las unidades de gran tonelaje con anticipo.",
        "Rentar enfriamiento temporal como puente para la primera fase.",
        "Aceptar modelos estándar del catálogo del fabricante.",
    ],
    Category.busway: [
        "Congelar el layout de racks pronto para liberar la fabricación a medida.",
        "Asegurar el precio del cobre con un contrato marco.",
        "Ordenar primero los tramos de la primera fase.",
    ],
}

_RISK_PHRASE_ES = {
    RiskLevel.critical: "la fecha límite de orden ya pasó: vas tarde y necesitas mitigación inmediata",
    RiskLevel.high: "hay que emitir la orden en menos de 3 meses",
    RiskLevel.medium: "hay que emitir la orden en los próximos 3 a 6 meses",
    RiskLevel.low: "hay margen de más de 6 meses para ordenar, pero conviene asegurar slot",
}


def template_explanation(cat: Category, risk: RiskLevel, order_by: date, lt: dict[str, Any]) -> str:
    return (
        f"{lt['bottleneck']} Con un lead time de {lt['weeks_low']}–{lt['weeks_high']} semanas, "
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
        return f"Para energizar en {target} no se identificaron equipos de largo lead time en el BOM."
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
            f"Para energizar en {target}, ya vas tarde con {_join_es(shown)}: su fecha límite de orden "
            f"(la primera, {date_es(first.order_by)}) ya pasó."
        )
        sentences.append(
            "Ordena de inmediato reservando slots de producción con anticipo, y usa equipos "
            "reacondicionados/renta y energización por fases como puente."
        )
        if high:
            verb = "deben" if len(high) > 1 else "debe"
            sentences.append(
                f"Además, {_join_es([CATEGORY_ES[i.category] for i in high])} {verb} ordenarse antes del "
                f"{date_es(high[0].order_by)}."
            )
    elif high:
        sentences.append(
            f"Para energizar en {target}, debes ordenar {_join_es([CATEGORY_ES[i.category] for i in high])} "
            f"antes del {date_es(high[0].order_by)}."
        )
        sentences.append("Asegura slots de producción con anticipo en las próximas semanas.")
    else:
        sentences.append(
            f"Para energizar en {target}, debes ordenar {CATEGORY_ES[first.category]} antes del "
            f"{date_es(first.order_by)}; hoy hay margen en todas las categorías."
        )
        sentences.append("Aprovecha el margen para negociar framework agreements y asegurar slots.")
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
