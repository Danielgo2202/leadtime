"""Agente 4: riesgo. Fechas/niveles en Python; el LLM solo redacta la narrativa."""
from __future__ import annotations

import logging
from datetime import date

from app import llm
from app.agents.base import Outcome, load_prompt, to_json
from app.risk_rules import compute_critical_path, compute_risk_item, template_summary
from app.schemas import Category, ProjectSpec, RiskItem, RiskReport

log = logging.getLogger("leadtime.agents.risk_analyst")

MAX_MITIGATIONS = 3

__all__ = ["compute_item", "fallback_report", "apply_computed", "run"]


def compute_item(category: Category, spec: ProjectSpec, today: date) -> RiskItem:
    """Cálculo determinista por categoría (incluye textos de plantilla como fallback)."""
    return compute_risk_item(category, spec, today)


def fallback_report(items: list[RiskItem], spec: ProjectSpec, today: date) -> RiskReport:
    return RiskReport(
        items=items,
        critical_path=compute_critical_path(items),
        summary=template_summary(items, spec, today),
    )


def apply_computed(
    proposed: RiskReport, computed: list[RiskItem], spec: ProjectSpec, today: date
) -> RiskReport:
    """Sobrescribe en Python todo lo numérico; del LLM solo se toma la narrativa."""
    narrative = {}
    for item in proposed.items:
        narrative.setdefault(item.category, item)
    items: list[RiskItem] = []
    for calc in computed:
        llm_item = narrative.get(calc.category)
        explanation = (llm_item.explanation.strip() if llm_item else "") or calc.explanation
        mitigations = [m.strip() for m in (llm_item.mitigations if llm_item else []) if m.strip()]
        items.append(
            calc.model_copy(
                update={
                    "explanation": explanation,
                    "mitigations": mitigations[:MAX_MITIGATIONS] or calc.mitigations,
                }
            )
        )
    return RiskReport(
        items=items,
        critical_path=compute_critical_path(items),
        summary=proposed.summary.strip() or template_summary(items, spec, today),
    )


async def run(
    spec: ProjectSpec,
    computed: list[RiskItem],
    *,
    today: date,
    use_llm: bool = True,
) -> Outcome[RiskReport]:
    if not use_llm:
        return Outcome(fallback_report(computed, spec, today), "fallback", "modo offline")
    numeric = [
        i.model_dump(mode="json", exclude={"explanation", "mitigations"}) for i in computed
    ]
    try:
        proposed, verified = await llm.call_json_verified(
            system=load_prompt("risk_analyst"),
            user=(
                f"Fecha de hoy: {today.isoformat()}\n\n"
                f"ProjectSpec:\n{to_json(spec)}\n\n"
                f"Valores YA CALCULADOS por categoría (cópialos tal cual):\n{to_json(numeric)}\n\n"
                f"critical_path calculado: {to_json([c.value for c in compute_critical_path(computed)])}"
            ),
            output_model=RiskReport,
            step_name="risk_analyst",
            critical=True,
            max_tokens=5000,
        )
    except llm.LLMError as exc:
        log.info("risk_analyst → fallback: %s", exc)
        return Outcome(fallback_report(computed, spec, today), "fallback", str(exc))
    return Outcome(apply_computed(proposed, computed, spec, today), "llm", verified=verified)
