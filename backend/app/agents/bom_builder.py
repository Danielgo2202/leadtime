"""Agente 2: ProjectSpec → Bom. Cantidades por reglas; el LLM solo ajusta textos."""
from __future__ import annotations

import logging
import re

from app import llm
from app.agents.base import Outcome, load_prompt, to_json
from app.bom_rules import build_bom
from app.schemas import Bom, BomItem, ProjectSpec

log = logging.getLogger("leadtime.agents.bom_builder")

# Un cambio de cantidad del LLM solo se acepta si es moderado y está justificado.
MAX_QTY_DEVIATION = 0.25
_JUSTIFICATION_RE = re.compile(
    r"ajust|cambi|reduc|aument|increment|en lugar de|en vez de|instead|adjust|"
    r"redonde|se modific|se elev|se baj",
    re.I,
)


def _qty_change_justified(rule_item: BomItem, llm_item: BomItem) -> bool:
    if llm_item.quantity == rule_item.quantity:
        return True
    if rule_item.quantity == 0 or llm_item.quantity <= 0:
        return False
    deviation = abs(llm_item.quantity - rule_item.quantity) / rule_item.quantity
    if deviation > MAX_QTY_DEVIATION:
        return False
    rationale = llm_item.sizing_rationale or ""
    mentions_number = str(rule_item.quantity) in rationale or str(llm_item.quantity) in rationale
    return bool(_JUSTIFICATION_RE.search(rationale)) and mentions_number


def merge_bom(preliminary: Bom, proposed: Bom) -> tuple[Bom, list[str]]:
    """Fusiona la propuesta del LLM sobre el BOM de reglas.

    - Categorías fuera del preliminar → se descartan.
    - Categorías faltantes en la propuesta → se mantiene el item de reglas.
    - Textos (description/rating/rationale) del LLM si no están vacíos.
    - Cantidad del LLM solo si el cambio es moderado y justificado; si no, la de reglas
      (y el rationale de reglas, para que el texto no contradiga la cantidad).
    """
    notes: list[str] = []
    by_cat: dict = {}
    for item in proposed.items:
        by_cat.setdefault(item.category, item)
    allowed = {i.category for i in preliminary.items}
    dropped = sorted({i.category.value for i in proposed.items} - {c.value for c in allowed})
    if dropped:
        notes.append(f"categorías fuera del BOM preliminar descartadas: {', '.join(dropped)}")

    merged: list[BomItem] = []
    for rule_item in preliminary.items:
        cand = by_cat.get(rule_item.category)
        if cand is None:
            notes.append(f"{rule_item.category.value}: sin propuesta del LLM, se usan reglas")
            merged.append(rule_item)
            continue
        description = cand.description.strip() or rule_item.description
        rating = cand.rating.strip() or rule_item.rating
        if _qty_change_justified(rule_item, cand):
            quantity = cand.quantity
            rationale = cand.sizing_rationale.strip() or rule_item.sizing_rationale
            if quantity != rule_item.quantity:
                notes.append(
                    f"{rule_item.category.value}: cantidad ajustada por LLM {rule_item.quantity}→{quantity}"
                )
        else:
            notes.append(
                f"{rule_item.category.value}: cambio de cantidad sin justificación "
                f"({rule_item.quantity}→{cand.quantity}) rechazado"
            )
            quantity = rule_item.quantity
            rationale = rule_item.sizing_rationale
        merged.append(
            BomItem(
                category=rule_item.category,
                description=description,
                rating=rating,
                quantity=quantity,
                sizing_rationale=rationale,
            )
        )
    return Bom(items=merged), notes


async def run(spec: ProjectSpec, *, use_llm: bool = True) -> Outcome[Bom]:
    preliminary = build_bom(spec)
    if not use_llm:
        return Outcome(preliminary, "fallback", "modo offline")
    try:
        proposed, verified = await llm.call_json_verified(
            system=load_prompt("bom_builder"),
            user=(
                f"ProjectSpec:\n{to_json(spec)}\n\n"
                f"BOM preliminar (cantidades calculadas con reglas deterministas):\n{to_json(preliminary)}"
            ),
            output_model=Bom,
            step_name="bom_builder",
            critical=False,
            max_tokens=4000,
        )
    except llm.LLMError as exc:
        log.info("bom_builder → fallback: %s", exc)
        return Outcome(preliminary, "fallback", str(exc))
    merged, notes = merge_bom(preliminary, proposed)
    return Outcome(merged, "llm", "; ".join(notes) or None, verified=verified)
