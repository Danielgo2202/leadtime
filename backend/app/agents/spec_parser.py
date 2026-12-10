"""Agente 1: texto libre (o escenario de demo) → ProjectSpec."""
from __future__ import annotations

import calendar
import logging
import re
from datetime import date

from app import llm
from app.agents.base import Outcome, load_prompt
from app.data import get_scenario
from app.schemas import CoolingType, ProjectSpec, SpecInput

log = logging.getLogger("leadtime.agents.spec_parser")

DEFAULT_PUE = 1.3
LIQUID_FRACTION = {
    CoolingType.liquid: 0.8,
    CoolingType.hybrid: 0.5,
    CoolingType.immersion: 0.95,
    CoolingType.air: 0.0,
}

MONTHS = {
    # español
    "enero": 1, "febrero": 2, "marzo": 3, "abril": 4, "mayo": 5, "junio": 6, "julio": 7,
    "agosto": 8, "septiembre": 9, "setiembre": 9, "octubre": 10, "noviembre": 11, "diciembre": 12,
    # inglés
    "january": 1, "february": 2, "march": 3, "april": 4, "may": 5, "june": 6, "july": 7,
    "august": 8, "september": 9, "october": 10, "november": 11, "december": 12,
    # abreviaturas comunes
    "ene": 1, "jan": 1, "feb": 2, "mar": 3, "abr": 4, "apr": 4, "jun": 6, "jul": 7,
    "ago": 8, "aug": 8, "sep": 9, "sept": 9, "oct": 10, "nov": 11, "dic": 12, "dec": 12,
}
ORDINAL_QUARTER = {
    "primer": 1, "primero": 1, "first": 1, "segundo": 2, "second": 2,
    "tercer": 3, "tercero": 3, "third": 3, "cuarto": 4, "fourth": 4,
}

US_STATES = [
    "Texas", "Virginia", "Arizona", "Ohio", "Georgia", "Oregon", "Iowa", "Nevada", "Utah",
    "Illinois", "North Carolina", "South Carolina", "California", "New York", "Washington",
    "Nebraska", "Wyoming", "Indiana", "Pennsylvania", "Louisiana", "Mississippi", "Oklahoma",
    "Tennessee", "Alabama", "Florida", "New Jersey", "Minnesota", "Wisconsin", "Michigan",
    "Colorado", "New Mexico", "Nuevo México", "Kentucky", "Missouri", "Kansas", "Idaho",
    "Montana", "Dakota", "Maryland", "Massachusetts",
]
MX_PLACES = [
    "México", "Mexico", "Querétaro", "Queretaro", "Monterrey", "Nuevo León", "Nuevo Leon",
    "Jalisco", "Guadalajara", "Guanajuato", "Hidalgo", "Coahuila", "Chihuahua", "Sonora",
    "Baja California", "Puebla", "Yucatán", "Tijuana", "Saltillo", "CDMX",
]
COUNTRY_KEYWORDS = [
    ("BR", ["Brasil", "Brazil", "São Paulo", "Sao Paulo"]),
    ("CL", ["Chile", "Santiago de Chile"]),
    ("CO", ["Colombia", "Bogotá", "Bogota"]),
    ("ES", ["España", "Spain", "Madrid"]),
    ("CA", ["Canadá", "Canada", "Quebec", "Ontario", "Alberta"]),
    ("US", ["EE. UU.", "EE.UU.", "Estados Unidos", "USA", "United States"]),
]

_WORD = r"(?:[A-ZÁÉÍÓÚÑ][a-záéíóúñü'\-]+|[A-Z]{2})(?![\wÁÉÍÓÚÑáéíóúñü])"
_PLACE = rf"{_WORD}(?:\s+(?:de\s+|del\s+)?{_WORD})*"
_LOCATION_RE = re.compile(rf"\b(?:en|in|near|cerca de)\s+({_PLACE}(?:,\s*{_PLACE})?)")
_NOT_PLACES = {"Tier", "Q1", "Q2", "Q3", "Q4", "IT", "TI", "MW", "GPU", "UPS", "CDU", "PUE", "N"}


# ---------------------------------------------------------------- helpers
def _add_months(d: date, months: int) -> date:
    total = d.month - 1 + months
    year, month = d.year + total // 12, total % 12 + 1
    return date(year, month, min(d.day, calendar.monthrange(year, month)[1]))


def _to_float(num: str) -> float:
    if re.fullmatch(r"\d{1,3}(,\d{3})+", num):        # 1,000 → miles
        return float(num.replace(",", ""))
    return float(num.replace(",", "."))


def _fmt_mw(x: float) -> str:
    return f"{x:.1f}".rstrip("0").rstrip(".")


def resolve_input(text: str | None, scenario_id: str | None) -> str:
    if scenario_id:
        return get_scenario(scenario_id)["text"]
    if text and text.strip():
        return text.strip()
    raise ValueError("Se requiere `text` o `scenario_id`.")


# ------------------------------------------------------- fallback regex
def _parse_pue(text: str, assumptions: list[str]) -> float:
    m = re.search(r"PUE\s*(?:de|of|=|:)?\s*(\d(?:[.,]\d+)?)", text, re.I)
    if m:
        return _to_float(m.group(1))
    assumptions.append(f"Se asume un PUE de {DEFAULT_PUE} para dimensionar la carga de instalación.")
    return DEFAULT_PUE


def _parse_it_load(text: str, pue: float, assumptions: list[str]) -> float:
    m = re.search(r"(\d+(?:[.,]\d+)*)\s*(?:MW|megavatios|megawatts?)\b", text, re.I)
    if not m:
        assumptions.append("No se indicó la carga; se asume 50 MW de carga IT.")
        return 50.0
    mw = _to_float(m.group(1))
    window = text[max(0, m.start() - 40): m.end() + 40]
    is_it = re.search(r"\bIT\b|\bTI\b|carga\s+(?:de\s+)?(?:IT|TI|cr[ií]tica)|IT\s+load|critical\s+load", window)
    is_facility = re.search(
        r"total(?:es)?\b|instalaci[oó]n|facility|utility|de\s+red|grid|subestaci[oó]n|interconexi[oó]n",
        window, re.I,
    )
    if is_it:
        return mw
    if is_facility:
        it = round(mw / pue, 2)
        assumptions.append(
            f"Se interpretan {_fmt_mw(mw)} MW como carga total de la instalación; carga IT = "
            f"{_fmt_mw(mw)} / PUE {pue} ≈ {_fmt_mw(it)} MW."
        )
        return it
    assumptions.append(f"Se asume que los {_fmt_mw(mw)} MW indicados corresponden a carga IT.")
    return mw


def _parse_date(text: str, today: date, assumptions: list[str]) -> date:
    m = re.search(r"\b(20\d{2})-(\d{2})-(\d{2})\b", text)
    if m:
        return date(int(m.group(1)), int(m.group(2)), int(m.group(3)))

    m = re.search(r"\b[QT]([1-4])\s*(?:de\s+|del\s+|of\s+)?['’]?(20\d{2})\b", text, re.I) or \
        re.search(r"\b(20\d{2})\s*[-/ ]?\s*[QT]([1-4])\b", text, re.I)
    if m:
        a, b = m.group(1), m.group(2)
        quarter, year = (int(a), int(b)) if len(a) == 1 else (int(b), int(a))
        return date(year, quarter * 3, 1)

    m = re.search(
        r"\b(primer|primero|segundo|tercer|tercero|cuarto|first|second|third|fourth)\s+"
        r"(?:trimestre|quarter)\s+(?:de\s+|del\s+|of\s+)?(20\d{2})\b",
        text, re.I,
    )
    if m:
        return date(int(m.group(2)), ORDINAL_QUARTER[m.group(1).lower()] * 3, 1)

    m = re.search(r"\b(?:H|S)([12])\s*(?:de\s+)?(20\d{2})\b", text)
    if m:
        return date(int(m.group(2)), 6 if m.group(1) == "1" else 12, 1)

    month_alt = "|".join(sorted(MONTHS, key=len, reverse=True))
    m = re.search(rf"\b({month_alt})\.?\s+(?:de\s+|del\s+|of\s+)?(20\d{{2}})\b", text, re.I)
    if m:
        return date(int(m.group(2)), MONTHS[m.group(1).lower()], 1)

    m = re.search(r"\b(20[2-4]\d)\b", text)
    if m:
        assumptions.append(f"Solo se indicó el año {m.group(1)}; se asume energización el 1 de diciembre.")
        return date(int(m.group(1)), 12, 1)

    target = _add_months(today, 24)
    assumptions.append("No se indicó fecha de energización; se asumen 24 meses desde hoy.")
    return target


def _parse_cooling(text: str, assumptions: list[str]) -> CoolingType:
    if re.search(r"inmersi[oó]n|immersion", text, re.I):
        return CoolingType.immersion
    if re.search(r"h[ií]brid[oa]?|hybrid|mixto|mixed", text, re.I):
        return CoolingType.hybrid
    liquid = re.search(
        r"l[ií]quid[oa]?|liquid|direct[- ]to[- ]chip|\bDLC\b|\bD2C\b|GB[23]00|NVL72|cold[- ]?plate",
        text, re.I,
    )
    for m in re.finditer(r"(\d+)\s*kW", text, re.I):
        ctx = text[max(0, m.start() - 30): m.end() + 30]
        if re.search(r"rack", ctx, re.I) and int(m.group(1)) > 50:
            liquid = liquid or m
    air = re.search(r"\baire\b|\bair\b|air[- ]cooled", text, re.I)
    if liquid and air:
        assumptions.append("Se mencionan aire y líquido; se clasifica como enfriamiento híbrido.")
        return CoolingType.hybrid
    if liquid:
        return CoolingType.liquid
    if not air:
        assumptions.append("Sin señales de enfriamiento líquido; se asume enfriamiento por aire.")
    return CoolingType.air


def _parse_redundancy(text: str, assumptions: list[str]) -> str:
    if re.search(r"\b2N\b|Tier\s*(?:IV|4)\b|misi[oó]n\s+cr[ií]tica|mission[- ]critical", text, re.I):
        return "2N"
    if re.search(r"N\s*\+\s*1", text):
        return "N+1"
    if re.search(r"redundan\w*\s*:?\s*N\b(?!\s*\+)", text, re.I):
        return "N"
    if not re.search(r"Tier\s*(?:III|3)\b", text, re.I):
        assumptions.append("No se indicó redundancia; se asume N+1.")
    return "N+1"


def _parse_location(text: str, assumptions: list[str]) -> str:
    for m in _LOCATION_RE.finditer(text):
        loc = m.group(1).strip().rstrip(".")
        first = loc.split(",")[0].split()[0]
        if first in _NOT_PLACES or first.lower() in MONTHS:
            continue
        return loc
    for place in US_STATES + MX_PLACES + [k for _, kws in COUNTRY_KEYWORDS for k in kws]:
        if re.search(rf"\b{re.escape(place)}\b", text, re.I):
            return place
    assumptions.append("No se indicó ubicación; se asume Estados Unidos sin sitio definido.")
    return "Sin especificar"


def _parse_country(text: str, location: str, assumptions: list[str]) -> str:
    hay = f"{text} {location}"
    if re.search(r"New Mexico|Nuevo México", hay, re.I):
        return "US"
    if any(re.search(rf"\b{re.escape(p)}\b", hay, re.I) for p in MX_PLACES):
        return "MX"
    for code, kws in COUNTRY_KEYWORDS:
        if any(re.search(rf"(?<!\w){re.escape(k)}(?!\w)", hay) for k in kws):
            return code
    if any(re.search(rf"\b{re.escape(s)}\b", hay, re.I) for s in US_STATES):
        return "US"
    if location != "Sin especificar":
        assumptions.append("País no explícito; se asume Estados Unidos (US).")
    return "US"


def _make_name(text: str, location: str, it_mw: float) -> str:
    if re.search(r"campus", text, re.I):
        prefix = "Campus"
    elif re.search(r"colocation|\bcolo\b", text, re.I):
        prefix = "Colo"
    elif re.search(r"\bedge\b", text, re.I):
        prefix = "Edge"
    else:
        prefix = "DC"
    place = location.split(",")[0].strip() if location != "Sin especificar" else ""
    return " ".join(p for p in (prefix, place, f"{_fmt_mw(it_mw)} MW") if p)


def parse_spec_text(text: str, today: date) -> ProjectSpec:
    """Fallback determinista: extrae ProjectSpec de texto libre con regex (reglas del prompt 1)."""
    assumptions: list[str] = []
    pue = _parse_pue(text, assumptions)
    it_mw = _parse_it_load(text, pue, assumptions)
    target = _parse_date(text, today, assumptions)
    cooling = _parse_cooling(text, assumptions)
    redundancy = _parse_redundancy(text, assumptions)
    location = _parse_location(text, assumptions)
    country = _parse_country(text, location, assumptions)
    if target <= today:
        assumptions.append("La fecha de energización indicada ya pasó o es hoy; revisar.")
    return ProjectSpec(
        name=_make_name(text, location, it_mw),
        it_load_mw=it_mw,
        location=location,
        country=country,
        cooling=cooling,
        liquid_fraction=LIQUID_FRACTION[cooling],
        target_energization=target,
        redundancy=redundancy,
        pue_assumed=pue,
        assumptions=assumptions,
    )


# ------------------------------------------------------- formulario (sin LLM)
FORM_ASSUMPTION = "Datos ingresados en el formulario."


def spec_from_input(inp: SpecInput, today: date) -> ProjectSpec:
    """Convierte la entrada estructurada del formulario a ProjectSpec (determinista, sin LLM)."""
    assumptions: list[str] = [FORM_ASSUMPTION]
    location = inp.location.strip() or "Sin especificar"
    country = (inp.country or "US").strip().upper() or "US"
    if inp.liquid_fraction is None:
        liquid_fraction = LIQUID_FRACTION[inp.cooling]
        assumptions.append(
            f"Fracción de carga con enfriamiento líquido derivada del tipo de enfriamiento "
            f"({inp.cooling.value} → {liquid_fraction:g})."
        )
    else:
        liquid_fraction = inp.liquid_fraction
    assumptions.append(f"Se asume un PUE de {DEFAULT_PUE} para dimensionar la carga de instalación.")
    if inp.target_energization <= today:
        assumptions.append("La fecha de energización indicada ya pasó o es hoy; revisar.")
    name = (inp.name or "").strip()
    if not name:
        place = location.split(",")[0].strip() if location != "Sin especificar" else ""
        name = " ".join(p for p in ("Proyecto", place, f"{_fmt_mw(inp.it_load_mw)} MW") if p)
    return ProjectSpec(
        name=name,
        it_load_mw=inp.it_load_mw,
        location=location,
        country=country,
        cooling=inp.cooling,
        liquid_fraction=liquid_fraction,
        target_energization=inp.target_energization,
        redundancy=inp.redundancy,
        pue_assumed=DEFAULT_PUE,
        assumptions=assumptions,
    )


def form_from_text(text: str, today: date) -> SpecInput:
    """Prellenado del formulario equivalente a un texto (p. ej. un escenario de demo).

    `liquid_fraction` queda en None cuando coincide con la derivada del tipo de enfriamiento.
    """
    spec = parse_spec_text(text, today)
    lf = None if spec.liquid_fraction == LIQUID_FRACTION[spec.cooling] else spec.liquid_fraction
    return SpecInput(
        name=spec.name,
        it_load_mw=spec.it_load_mw,
        location=spec.location,
        country=spec.country,
        cooling=spec.cooling,
        target_energization=spec.target_energization,
        redundancy=spec.redundancy,
        liquid_fraction=lf,
    )


# ------------------------------------------------------------------ agente
async def run(
    text: str | None = None,
    scenario_id: str | None = None,
    *,
    today: date,
    use_llm: bool = True,
) -> Outcome[ProjectSpec]:
    source_text = resolve_input(text, scenario_id)
    if use_llm:
        try:
            spec, verified = await llm.call_json_verified(
                system=load_prompt("spec_parser"),
                user=f"Fecha de hoy: {today.isoformat()}\n\nDescripción del proyecto:\n{source_text}",
                output_model=ProjectSpec,
                step_name="spec_parser",
                critical=True,
                max_tokens=1500,
            )
            return Outcome(spec, "llm", verified=verified)
        except llm.LLMError as exc:
            log.info("spec_parser → fallback: %s", exc)
            reason = str(exc)
    else:
        reason = "modo offline"
    return Outcome(parse_spec_text(source_text, today), "fallback", reason)
