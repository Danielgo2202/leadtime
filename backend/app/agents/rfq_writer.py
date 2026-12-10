"""Agente 5: borrador de RFQ (inglés) por categoría, dirigido al primer proveedor del shortlist."""
from __future__ import annotations

import logging
from datetime import timedelta

from app import llm
from app.agents.base import Outcome, load_prompt, to_json
from app.labels import CATEGORY_EN, date_en, month_year_en
from app.schemas import BomItem, ProjectSpec, RiskItem, RiskLevel, Rfq, Supplier

log = logging.getLogger("leadtime.agents.rfq_writer")

PLACEHOLDER_SUPPLIER = "[Supplier]"


def build_subject(spec: ProjectSpec, bom_item: BomItem) -> str:
    return (
        f"RFQ – {bom_item.quantity}x {CATEGORY_EN[bom_item.category]} – {spec.name} – "
        f"Energization {month_year_en(spec.target_energization)}"
    )


def template_rfq(spec: ProjectSpec, bom_item: BomItem, supplier: Supplier | None, risk: RiskItem) -> Rfq:
    supplier_name = supplier.name if supplier else PLACEHOLDER_SUPPLIER
    short = CATEGORY_EN[bom_item.category]
    on_site = spec.target_energization - timedelta(weeks=risk.install_buffer_weeks)
    lines = [
        f"Dear {supplier_name} team,",
        "",
        f"We are sourcing equipment for {spec.name}, a {spec.it_load_mw:g} MW IT data center in "
        f"{spec.location}, targeting energization in {month_year_en(spec.target_energization)}.",
        "",
        "Scope:",
        f"- Quantity: {bom_item.quantity}x {short}",
        f"- Rating: {bom_item.rating}",
        f"- Redundancy basis: {spec.redundancy}",
        f"- Delivery to site ({spec.location}) no later than {date_en(on_site)}",
        "",
        "Please provide:",
        "- Indicative pricing (unit and total)",
        "- Firm lead time from PO to delivery",
        "- Available production slots and reservation terms",
        "- Partial or phased delivery options",
        "- Any existing inventory or refurbished units that could meet the spec",
    ]
    if risk.risk in (RiskLevel.critical, RiskLevel.high):
        lines += [
            "",
            "Schedule is critical for this package; earliest-available options are a priority.",
        ]
    lines += [
        "",
        "We would appreciate your response within 10 business days.",
        "",
        "Best regards,",
        "[Your Name]",
        "[Company]",
        "[Phone]",
    ]
    return Rfq(
        category=bom_item.category,
        supplier_name=supplier_name,
        subject=build_subject(spec, bom_item),
        body="\n".join(lines),
    )


async def run(
    spec: ProjectSpec,
    bom_item: BomItem,
    supplier: Supplier | None,
    risk: RiskItem,
    *,
    use_llm: bool = True,
) -> Outcome[Rfq]:
    fallback = template_rfq(spec, bom_item, supplier, risk)
    if not use_llm:
        return Outcome(fallback, "fallback", "modo offline")
    try:
        proposed, verified = await llm.call_json_verified(
            system=load_prompt("rfq_writer"),
            user=(
                f"ProjectSpec:\n{to_json(spec)}\n\n"
                f"BomItem:\n{to_json(bom_item)}\n\n"
                f"Supplier:\n{to_json(supplier) if supplier else PLACEHOLDER_SUPPLIER}\n\n"
                f"RiskItem:\n{to_json(risk)}\n\n"
                f"Asunto sugerido: {fallback.subject}"
            ),
            output_model=Rfq,
            step_name=f"rfq_writer[{bom_item.category.value}]",
            critical=True,
            max_tokens=1500,
        )
    except llm.LLMError as exc:
        log.info("rfq_writer[%s] → fallback: %s", bom_item.category.value, exc)
        return Outcome(fallback, "fallback", str(exc))
    rfq = proposed.model_copy(
        update={
            "category": bom_item.category,
            "supplier_name": fallback.supplier_name,
            "subject": proposed.subject.strip() or fallback.subject,
            "body": proposed.body.strip() or fallback.body,
        }
    )
    return Outcome(rfq, "llm", verified=verified)
