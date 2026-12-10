import type {
  AnalysisResult,
  Bom,
  Category,
  ProjectSpec,
  Rfq,
  RiskItem,
  RiskReport,
  StreamEvent,
  StreamStatus,
  SupplierShortlist,
} from "./types";

export type AgentStep = "spec" | "bom" | "suppliers" | "risk" | "rfq";
export type AgentStatus = "pending" | StreamStatus;

export const AGENT_STEPS: { step: AgentStep; title: string; subtitle: string; perCategory: boolean }[] = [
  {
    step: "spec",
    title: "Entendiendo tu proyecto",
    subtitle: "Ordena los datos y completa lo que falta con supuestos razonables.",
    perCategory: false,
  },
  {
    step: "bom",
    title: "Calculando equipos necesarios",
    subtitle: "Estima qué equipos grandes necesitas y cuántos de cada uno.",
    perCategory: false,
  },
  {
    step: "suppliers",
    title: "Buscando proveedores",
    subtitle: "Fabricantes, revendedores, equipos reacondicionados y de renta.",
    perCategory: true,
  },
  {
    step: "risk",
    title: "Evaluando riesgos de plazos",
    subtitle: "Calcula cuándo hay que pedir cada equipo para llegar a tiempo.",
    perCategory: true,
  },
  {
    step: "rfq",
    title: "Redactando solicitudes de cotización",
    subtitle: "Prepara correos listos para pedir precio y plazo a cada proveedor.",
    perCategory: true,
  },
];

/** Origen del resultado de un paso, leído de `message`: "(LLM)" o "fallback determinista: <motivo>". */
export type StepSource = "llm" | "fallback";

export interface StepState {
  status: AgentStatus;
  running: Category[];
  done: Category[];
  /** Categorías con un `error` informativo (luego llega `done` con fallback, o nada si el riesgo falló). */
  errors: Category[];
  message?: string;
  llm: number;
  doubleValidated: number;
  fallback: number;
  fallbackReason?: string;
}

export interface AnalysisState {
  phase: "idle" | "running" | "done" | "error";
  steps: Record<AgentStep, StepState>;
  spec?: ProjectSpec;
  bom?: Bom;
  suppliers: Partial<Record<Category, SupplierShortlist>>;
  riskItems: Partial<Record<Category, RiskItem>>;
  riskReport?: RiskReport;
  rfqs: Partial<Record<Category, Rfq[]>>;
  result?: AnalysisResult;
  /** Error fatal (done/error): el análisis terminó sin resultado. */
  error?: string;
  /** Errores informativos de agentes (el flujo siguió con el fallback determinista). */
  warnings: string[];
  /** Mensaje del evento final (incluye duración y modo). */
  finalMessage?: string;
}

const emptyStep = (): StepState => ({
  status: "pending",
  running: [],
  done: [],
  errors: [],
  llm: 0,
  doubleValidated: 0,
  fallback: 0,
});

export function initialState(phase: AnalysisState["phase"] = "idle"): AnalysisState {
  return {
    phase,
    steps: { spec: emptyStep(), bom: emptyStep(), suppliers: emptyStep(), risk: emptyStep(), rfq: emptyStep() },
    suppliers: {},
    riskItems: {},
    rfqs: {},
    warnings: [],
  };
}

const without = (arr: Category[], c: Category) => arr.filter((x) => x !== c);
const withC = (arr: Category[], c: Category) => (arr.includes(c) ? arr : [...arr, c]);

function isObj(x: unknown): x is Record<string, unknown> {
  return !!x && typeof x === "object" && !Array.isArray(x);
}

export function parseSource(message?: string | null): {
  source?: StepSource;
  doubleValidated?: boolean;
  reason?: string;
} {
  if (!message) return {};
  const fb = /fallback determinista(?::\s*([^)]*))?/i.exec(message);
  if (fb) return { source: "fallback", reason: fb[1]?.trim() || undefined };
  const dv = /doble validaci[oó]n|double_validat/i.test(message);
  if (message.includes("(LLM") || dv) return { source: "llm", doubleValidated: dv };
  return {};
}

function finalize(state: AnalysisState, result: AnalysisResult, message?: string | null): AnalysisState {
  const steps = { ...state.steps };
  (Object.keys(steps) as AgentStep[]).forEach((k) => {
    steps[k] = { ...steps[k], status: "done", running: [] };
  });
  return {
    ...state,
    phase: "done",
    steps,
    result,
    finalMessage: message ?? undefined,
    spec: result.spec,
    bom: result.bom,
    riskReport: result.risk,
    suppliers: Object.fromEntries(result.suppliers.map((s) => [s.category, s])),
    riskItems: Object.fromEntries(result.risk.items.map((r) => [r.category, r])),
    rfqs: result.rfqs.reduce<Partial<Record<Category, Rfq[]>>>((acc, r) => {
      (acc[r.category] ??= []).push(r);
      return acc;
    }, {}),
  };
}

/** Categorías esperadas por paso (para saber cuándo un paso por categoría terminó). */
function expectedCount(state: AnalysisState, step: AgentStep): number | null {
  const total = state.bom?.items.length;
  if (total === undefined) return null;
  if (step !== "rfq") return total;
  // Sin RiskItem para una categoría no hay RFQ (pipeline.py: category_flow devuelve None).
  const risk = state.steps.risk;
  return total - risk.errors.filter((c) => !risk.done.includes(c)).length;
}

export function reduceEvent(state: AnalysisState, ev: StreamEvent): AnalysisState {
  if (ev.step === "done") {
    if (ev.status === "error") {
      const steps = { ...state.steps };
      (Object.keys(steps) as AgentStep[]).forEach((k) => {
        if (steps[k].status === "running") steps[k] = { ...steps[k], status: "error", running: [] };
      });
      return { ...state, steps, phase: "error", error: ev.message || "El análisis no pudo completarse. Vuelve a intentar en un momento." };
    }
    if (ev.status !== "done") return state;
    const result = ev.data as unknown as AnalysisResult | undefined;
    if (!isObj(result) || !isObj(result.risk) || !Array.isArray(result.rfqs)) {
      return { ...state, phase: "error", error: "El servidor de análisis terminó sin devolver un resultado. Vuelve a intentar en un momento." };
    }
    return finalize(state, result, ev.message);
  }

  const step = ev.step;
  const prev = state.steps[step];
  if (!prev) return state; // step desconocido: se ignora
  const next: StepState = { ...prev };
  const cat = ev.category ?? null;
  const newState: AnalysisState = { ...state };

  if (ev.status === "error") {
    // Informativo: el agente falló y el pipeline sigue con el fallback. No cambia el estado global.
    if (cat) {
      next.running = without(prev.running, cat);
      next.errors = withC(prev.errors, cat);
    }
    newState.warnings = [...state.warnings, `${step}${cat ? `/${cat}` : ""}: ${ev.message ?? "error"}`];
  } else if (cat) {
    if (ev.status === "running") {
      next.running = withC(prev.running, cat);
      if (next.status === "pending") next.status = "running";
    } else {
      next.running = without(prev.running, cat);
      next.done = withC(prev.done, cat);
    }
  } else {
    next.status = ev.status;
    if (ev.status === "done") next.running = [];
  }
  if (ev.message && ev.status !== "error") next.message = ev.message;

  if (ev.status === "done") {
    const { source, doubleValidated, reason } = parseSource(ev.message);
    if (source === "llm") {
      next.llm = prev.llm + 1;
      if (doubleValidated) next.doubleValidated = prev.doubleValidated + 1;
    }
    if (source === "fallback") {
      next.fallback = prev.fallback + 1;
      next.fallbackReason = reason ?? prev.fallbackReason;
    }
  }

  newState.steps = { ...state.steps, [step]: next };

  const d = ev.data;
  if (ev.status === "done" && isObj(d)) {
    if (step === "spec") newState.spec = d as unknown as ProjectSpec;
    if (step === "bom" && Array.isArray(d.items)) newState.bom = d as unknown as Bom;
    if (step === "suppliers" && cat && Array.isArray(d.suppliers)) {
      newState.suppliers = { ...state.suppliers, [cat]: d as unknown as SupplierShortlist };
    }
    if (step === "risk" && cat && "order_by" in d) {
      newState.riskItems = { ...state.riskItems, [cat]: d as unknown as RiskItem };
    }
    if (step === "risk" && !cat && Array.isArray(d.items) && "summary" in d) {
      const report = d as unknown as RiskReport;
      newState.riskReport = report;
      // El reporte final trae los RiskItem definitivos (mismas fechas, textos del LLM).
      newState.riskItems = { ...newState.riskItems, ...Object.fromEntries(report.items.map((r) => [r.category, r])) };
    }
    if (step === "rfq" && cat && typeof d.subject === "string") {
      const rfq = d as unknown as Rfq;
      const list = (state.rfqs[cat] ?? []).filter((r) => r.supplier_name !== rfq.supplier_name);
      newState.rfqs = { ...state.rfqs, [cat]: [...list, rfq] };
    }
  }

  // Pasos por categoría: "listo" cuando todas las categorías esperadas terminaron.
  // (risk además espera el reporte final sin categoría.)
  for (const s of ["suppliers", "rfq"] as const) {
    const st = newState.steps[s];
    const expected = expectedCount(newState, s);
    if (st.status === "running" && expected !== null && expected > 0 && st.done.length >= expected && st.running.length === 0) {
      newState.steps = { ...newState.steps, [s]: { ...st, status: "done" } };
    }
  }
  return newState;
}
