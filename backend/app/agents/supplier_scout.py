"""Agente 3: shortlist de proveedores por categoría (seed primero; web opcional)."""
from __future__ import annotations

import logging
import os
import re
from typing import Any

from app import llm
from app.agents.base import Outcome, load_prompt, to_json
from app.data import load_seed_suppliers
from app.labels import CATEGORY_ES
from app.schemas import BomItem, Category, ProjectSpec, Supplier, SupplierShortlist

log = logging.getLogger("leadtime.agents.supplier_scout")

MIN_SUPPLIERS = 4
MAX_SUPPLIERS = 6
WEB_SEARCH_TOOL_TYPE = os.getenv("LEADTIME_WEB_SEARCH_TOOL", "web_search_20250305")
BRIDGE_TYPES = ("refurbished", "rental", "distributor")
COUNTRY_TOKENS = {
    "MX": ["México", "Mexico", "Monterrey"],
    "BR": ["Brasil", "Brazil"],
    "CA": ["Canadá", "Canada", "Norteamérica"],
    "ES": ["España", "Europa"],
}


def candidates_for(category: Category) -> list[dict[str, Any]]:
    """Proveedores del seed que fabrican/venden la categoría (en el orden del archivo)."""
    return [s for s in load_seed_suppliers() if category.value in s.get("categories", [])]


def _local_score(sup: dict[str, Any], spec: ProjectSpec) -> int:
    tokens = [t.strip() for t in spec.location.split(",") if t.strip()]
    tokens += COUNTRY_TOKENS.get(spec.country, [])
    notes = sup.get("notes", "")
    return int(any(re.search(rf"\b{re.escape(t)}\b", notes, re.I) for t in tokens))


def _is_international(sup: dict[str, Any], spec: ProjectSpec) -> bool:
    if sup["hq_country"] != spec.country:
        return True
    return spec.country != "MX" and bool(re.search(r"México|Mexico|nearshoring", sup.get("notes", "")))


def _strip_period(text: str) -> str:
    text = text.strip()
    # Conserva el punto de abreviaturas como "EE. UU."
    if text.endswith(".") and not (len(text) > 1 and text[-2].isupper()):
        return text[:-1]
    return text


def _why_relevant(sup: dict[str, Any], spec: ProjectSpec, bom_item: BomItem | None,
                  category: Category) -> str:
    note = _strip_period(sup.get("notes", ""))
    scope = f"{bom_item.quantity}× {bom_item.rating}" if bom_item else CATEGORY_ES[category]
    if sup["supplier_type"] == "distributor":
        return f"{note}; podría cubrir parte de {scope} para {spec.location}."
    if sup["supplier_type"] in ("refurbished", "rental"):
        return f"{note}; aplicable a la primera fase de {spec.name} en {spec.location}."
    return f"{note}; candidato para {scope} en {spec.location} ({spec.it_load_mw:g} MW IT)."


def _seed_signal(sup: dict[str, Any]) -> str | None:
    """Señal cualitativa SOLO si los datos semilla la respaldan. Nunca plazos concretos."""
    notes = sup.get("notes", "").lower()
    if sup["supplier_type"] in ("refurbished", "rental"):
        return ("Renta/reacondicionado como puente mientras llega el equipo nuevo "
                "(dato semilla; confirmar disponibilidad).")
    if sup["supplier_type"] == "distributor" and "inventario" in notes:
        return "Puede tener inventario disponible (dato semilla; confirmar)."
    return None


def _to_supplier(sup: dict[str, Any], spec: ProjectSpec, bom_item: BomItem | None,
                 category: Category) -> Supplier:
    return Supplier(
        name=sup["name"],
        hq_country=sup["hq_country"],
        supplier_type=sup["supplier_type"],
        why_relevant=_why_relevant(sup, spec, bom_item, category),
        lead_time_signal=_seed_signal(sup),
        source="seed",
        url=None,
    )


def select_fallback(category: Category, spec: ProjectSpec, bom_item: BomItem | None = None) -> SupplierShortlist:
    """Selección determinista desde el seed: 2–3 OEM + 1 internacional/nearshoring + 1 puente."""
    cands = candidates_for(category)
    oems = sorted((c for c in cands if c["supplier_type"] == "oem"),
                  key=lambda c: -_local_score(c, spec))
    bridges = sorted((c for c in cands if c["supplier_type"] != "oem"),
                     key=lambda c: BRIDGE_TYPES.index(c["supplier_type"]))

    selected = oems[:3]
    if not any(_is_international(s, spec) for s in selected):
        intl = next((s for s in oems[3:] if _is_international(s, spec)), None)
        if intl:
            selected.append(intl)
    if bridges:
        selected.append(bridges[0])
    for extra in oems[3:] + bridges[1:]:
        if len(selected) >= MIN_SUPPLIERS:
            break
        if extra not in selected:
            selected.append(extra)
    return SupplierShortlist(
        category=category,
        suppliers=[_to_supplier(s, spec, bom_item, category) for s in selected[:MAX_SUPPLIERS]],
    )


def _match_seed(name: str, cands: list[dict[str, Any]]) -> dict[str, Any] | None:
    key = name.casefold().strip()
    for c in cands:
        if c["name"].casefold() == key:
            return c
    for c in cands:
        cn = c["name"].casefold()
        if key and (key in cn or cn in key):
            return c
    return None


def sanitize_shortlist(
    proposed: SupplierShortlist,
    category: Category,
    spec: ProjectSpec,
    bom_item: BomItem | None,
    web_enabled: bool,
) -> tuple[SupplierShortlist, list[str]]:
    """Valida la propuesta del LLM contra el seed y completa con el fallback si hace falta."""
    cands = candidates_for(category)
    notes: list[str] = []
    out: list[Supplier] = []
    seen: set[str] = set()
    for s in proposed.suppliers:
        if s.source == "web":
            if not (web_enabled and s.url):
                notes.append(f"descartado {s.name}: fuente web sin URL o web deshabilitada")
                continue
            sup = s
        else:
            seed = _match_seed(s.name, cands)
            if seed is None:
                notes.append(f"descartado {s.name}: no está en el seed para {category.value}")
                continue
            signal = s.lead_time_signal
            if signal and re.search(r"\d", signal):   # posible plazo inventado
                signal = _seed_signal(seed)
            sup = Supplier(
                name=seed["name"],
                hq_country=seed["hq_country"],
                supplier_type=seed["supplier_type"],
                why_relevant=s.why_relevant.strip() or _why_relevant(seed, spec, bom_item, category),
                lead_time_signal=signal,
                source="seed",
                url=None,
            )
        if sup.name.casefold() in seen:
            continue
        seen.add(sup.name.casefold())
        out.append(sup)

    if len(out) < MIN_SUPPLIERS:
        for s in select_fallback(category, spec, bom_item).suppliers:
            if len(out) >= MIN_SUPPLIERS:
                break
            if s.name.casefold() not in seen:
                seen.add(s.name.casefold())
                out.append(s)
                notes.append(f"completado con seed: {s.name}")
    return SupplierShortlist(category=category, suppliers=out[:MAX_SUPPLIERS]), notes


def _user_prompt(category: Category, spec: ProjectSpec, bom_item: BomItem | None,
                 cands: list[dict[str, Any]], web: bool) -> str:
    slim = [{k: c[k] for k in ("name", "hq_country", "supplier_type", "notes")} for c in cands]
    parts = [
        f"Categoría: {category.value} ({CATEGORY_ES[category]})",
        f"ProjectSpec:\n{to_json(spec)}",
    ]
    if bom_item:
        parts.append(f"Item del BOM:\n{to_json(bom_item)}")
    parts.append(f"Candidatos filtrados de seed_suppliers.json:\n{to_json(slim)}")
    parts.append(
        "Búsqueda web HABILITADA: puedes usar web_search; marca source='web' con url."
        if web else
        "Búsqueda web DESHABILITADA: usa solo los candidatos (source='seed', url=null)."
    )
    return "\n\n".join(parts)


async def _llm_shortlist(category, spec, bom_item, cands, web: bool) -> tuple[SupplierShortlist, bool]:
    kwargs: dict[str, Any] = {}
    if web:
        kwargs["tools"] = [{"type": WEB_SEARCH_TOOL_TYPE, "name": "web_search", "max_uses": 3}]
        kwargs["timeout"] = float(os.getenv("LEADTIME_WEB_TIMEOUT", "20"))
    return await llm.call_json_verified(
        system=load_prompt("supplier_scout"),
        user=_user_prompt(category, spec, bom_item, cands, web),
        output_model=SupplierShortlist,
        step_name=f"supplier_scout[{category.value}]",
        critical=False,
        max_tokens=2500,
        **kwargs,
    )


async def run(
    category: Category,
    spec: ProjectSpec,
    bom_item: BomItem | None = None,
    *,
    use_llm: bool = True,
) -> Outcome[SupplierShortlist]:
    if not use_llm:
        return Outcome(select_fallback(category, spec, bom_item), "fallback", "modo offline")
    cands = candidates_for(category)
    web = llm.web_search_enabled()
    attempts = [True, False] if web else [False]
    reasons: list[str] = []
    for use_web in attempts:
        try:
            proposed, verified = await _llm_shortlist(category, spec, bom_item, cands, use_web)
        except llm.LLMError as exc:
            reasons.append(f"{'web' if use_web else 'llm'}: {exc}")
            log.info("supplier_scout[%s] %s falló: %s", category.value, "web" if use_web else "llm", exc)
            if isinstance(exc, llm.LLMUnavailableError):
                break
            continue
        shortlist, notes = sanitize_shortlist(proposed, category, spec, bom_item, use_web)
        return Outcome(shortlist, "llm", "; ".join(reasons + notes) or None, verified=verified)
    return Outcome(select_fallback(category, spec, bom_item), "fallback", "; ".join(reasons))
