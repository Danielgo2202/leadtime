"""Contrato JSON de LeadTime. Fuente de verdad entre agentes, API y frontend."""
from __future__ import annotations

from datetime import date
from enum import Enum
from typing import Literal

from pydantic import BaseModel, Field


class CoolingType(str, Enum):
    air = "air"
    liquid = "liquid"          # direct-to-chip
    hybrid = "hybrid"
    immersion = "immersion"


class Category(str, Enum):
    large_power_transformer = "large_power_transformer"   # HV subestación (>= 60 MVA)
    mv_transformer = "mv_transformer"                     # unit substation / pad-mount MV/LV
    mv_switchgear = "mv_switchgear"
    lv_switchgear = "lv_switchgear"                       # switchboards / circuit breakers
    generator = "generator"
    ups = "ups"
    cdu = "cdu"                                           # coolant distribution unit
    chiller = "chiller"
    busway = "busway"


# ---------- Agente 1: Spec parser ----------
class ProjectSpec(BaseModel):
    name: str = Field(description="Nombre corto del proyecto")
    it_load_mw: float = Field(gt=0, description="Carga IT en MW")
    location: str
    country: str = "US"
    cooling: CoolingType
    liquid_fraction: float = Field(ge=0, le=1, description="Fracción de la carga IT enfriada por líquido")
    target_energization: date
    redundancy: Literal["N", "N+1", "2N"] = "N+1"
    pue_assumed: float = 1.3
    assumptions: list[str] = Field(default_factory=list, description="Supuestos hechos por el agente")


# ---------- Agente 2: BOM builder ----------
class BomItem(BaseModel):
    category: Category
    description: str
    rating: str = Field(description="Ej: '80 MVA 138/34.5 kV', '3 MVA 34.5kV/480V', '2.5 MW diesel'")
    quantity: int = Field(ge=0)
    sizing_rationale: str


class Bom(BaseModel):
    items: list[BomItem]


# ---------- Agente 3: Supplier scout ----------
class Supplier(BaseModel):
    name: str
    hq_country: str
    supplier_type: Literal["oem", "refurbished", "rental", "distributor"]
    why_relevant: str
    lead_time_signal: str | None = Field(default=None, description="Señal cualitativa de disponibilidad")
    source: Literal["seed", "web"] = "seed"
    url: str | None = None


class SupplierShortlist(BaseModel):
    category: Category
    suppliers: list[Supplier]


# ---------- Agente 4: Risk analyst ----------
class RiskLevel(str, Enum):
    critical = "critical"   # ya vas tarde
    high = "high"           # pedir en < 3 meses
    medium = "medium"
    low = "low"


class RiskItem(BaseModel):
    category: Category
    lead_time_weeks_low: int
    lead_time_weeks_high: int
    install_buffer_weeks: int
    order_by: date = Field(description="Fecha límite de orden usando el extremo alto del lead time")
    risk: RiskLevel
    explanation: str
    mitigations: list[str]


class RiskReport(BaseModel):
    items: list[RiskItem]
    critical_path: list[Category]
    summary: str


# ---------- Agente 5: RFQ writer ----------
class Rfq(BaseModel):
    category: Category
    supplier_name: str
    subject: str
    body: str


# ---------- Resultado final ----------
class AnalysisResult(BaseModel):
    spec: ProjectSpec
    bom: Bom
    suppliers: list[SupplierShortlist]
    risk: RiskReport
    rfqs: list[Rfq]
    disclaimer: str = "Estimaciones para planificación; validar con proveedores."


class SpecInput(BaseModel):
    """Entrada estructurada desde el formulario (alternativa a `text`/`scenario_id`)."""
    name: str | None = None
    it_load_mw: float = Field(gt=0, le=2000)
    location: str               # ej. "Texas" o "Querétaro"
    country: str = "US"         # código ISO-2: US, MX, CA, BR, CL, CO, ES...
    cooling: CoolingType
    target_energization: date
    redundancy: Literal["N", "N+1", "2N"] = "N+1"
    liquid_fraction: float | None = Field(default=None, ge=0, le=1)  # si None, se deriva de cooling


class AnalyzeRequest(BaseModel):
    """Prioridad de entrada: spec > scenario_id > text."""
    text: str | None = None
    scenario_id: str | None = None
    spec: SpecInput | None = None


class StreamEvent(BaseModel):
    step: Literal["spec", "bom", "suppliers", "risk", "rfq", "done"]
    status: Literal["running", "done", "error"]
    category: Category | None = None
    data: dict | None = None
    message: str | None = None
