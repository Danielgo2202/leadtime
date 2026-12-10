// Reflejo 1:1 de backend/app/schemas.py (fuente de verdad). No cambiar sin actualizar el backend.
// Fechas (`date` en Pydantic) viajan como strings ISO "YYYY-MM-DD".

export type CoolingType = "air" | "liquid" | "hybrid" | "immersion";

export type Category =
  | "large_power_transformer"
  | "mv_transformer"
  | "mv_switchgear"
  | "lv_switchgear"
  | "generator"
  | "ups"
  | "cdu"
  | "chiller"
  | "busway";

export const CATEGORIES: Category[] = [
  "large_power_transformer",
  "mv_transformer",
  "mv_switchgear",
  "lv_switchgear",
  "generator",
  "ups",
  "cdu",
  "chiller",
  "busway",
];

export type Redundancy = "N" | "N+1" | "2N";

// ---------- Agente 1: Spec parser ----------
export interface ProjectSpec {
  name: string;
  it_load_mw: number;
  location: string;
  country: string; // default "US"
  cooling: CoolingType;
  liquid_fraction: number; // 0..1
  target_energization: string; // ISO date
  redundancy: Redundancy; // default "N+1"
  pue_assumed: number; // default 1.3
  assumptions: string[];
}

// ---------- Agente 2: BOM builder ----------
export interface BomItem {
  category: Category;
  description: string;
  rating: string;
  quantity: number;
  sizing_rationale: string;
}

export interface Bom {
  items: BomItem[];
}

// ---------- Agente 3: Supplier scout ----------
export type SupplierType = "oem" | "refurbished" | "rental" | "distributor";

export interface Supplier {
  name: string;
  hq_country: string;
  supplier_type: SupplierType;
  why_relevant: string;
  lead_time_signal: string | null;
  source: "seed" | "web";
  url: string | null;
}

export interface SupplierShortlist {
  category: Category;
  suppliers: Supplier[];
}

// ---------- Agente 4: Risk analyst ----------
export type RiskLevel = "critical" | "high" | "medium" | "low";

export interface RiskItem {
  category: Category;
  lead_time_weeks_low: number;
  lead_time_weeks_high: number;
  install_buffer_weeks: number;
  order_by: string; // ISO date
  risk: RiskLevel;
  explanation: string;
  mitigations: string[];
}

export interface RiskReport {
  items: RiskItem[];
  critical_path: Category[];
  summary: string;
}

// ---------- Agente 5: RFQ writer ----------
export interface Rfq {
  category: Category;
  supplier_name: string;
  subject: string;
  body: string;
}

// ---------- Resultado final ----------
export interface AnalysisResult {
  spec: ProjectSpec;
  bom: Bom;
  suppliers: SupplierShortlist[];
  risk: RiskReport;
  rfqs: Rfq[];
  disclaimer: string;
}

// ---------- Entrada estructurada del formulario (prioridad: spec > scenario_id > text) ----------
export interface SpecInput {
  name?: string | null;
  it_load_mw: number; // > 0, <= 2000
  location: string;
  country: string; // ISO-2, default "US"
  cooling: CoolingType;
  target_energization: string; // ISO date "YYYY-MM-DD"
  redundancy: Redundancy; // default "N+1"
  liquid_fraction?: number | null; // 0..1
}

export interface AnalyzeRequest {
  text?: string | null;
  scenario_id?: string | null;
  spec?: SpecInput | null;
}

/** Ritmo del stream: "demo" alarga las pausas (~15–20 s) para presentar; "fast" va a máxima velocidad. */
export type Pace = "demo" | "fast";

export type StreamStep = "spec" | "bom" | "suppliers" | "risk" | "rfq" | "done";
export type StreamStatus = "running" | "done" | "error";

export interface StreamEvent {
  step: StreamStep;
  status: StreamStatus;
  category?: Category | null;
  data?: Record<string, unknown> | null;
  message?: string | null;
}

// ---------- Escenarios demo (data/demo_scenarios.json) ----------
export interface Scenario {
  id: string;
  label: string;
  text: string;
  /** Valores para autocompletar el formulario (backends antiguos pueden no enviarlo). */
  form?: SpecInput | null;
}

// ---------- GET /api/health (backend/app/main.py: Health) ----------
export interface Health {
  status: string;
  llm_enabled: boolean;
  provider: string; // vertex | anthropic | gemini | ollama | none
  model: string;
  web_search: boolean;
  mode: "llm" | "deterministic" | string;
  reason?: string | null;
  /** true si el backend alarga el stream por defecto (modo presentación). */
  demo_pacing?: boolean;
  /** LEADTIME_DOUBLE_VALIDATE del backend: "critical" (default) | "all" | "off". */
  double_validate?: string | null;
}
