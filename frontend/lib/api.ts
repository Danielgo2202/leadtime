import type { AnalysisResult, AnalyzeRequest, Category, Health, Pace, Scenario, SpecInput, StreamEvent } from "./types";

/** Backend real por defecto; el mock solo se activa con NEXT_PUBLIC_USE_MOCK=1. */
export const USE_MOCK = process.env.NEXT_PUBLIC_USE_MOCK === "1";
/** Solo con mock: `vertex` simula Vertex AI + doble validación (para revisar la UI de F2 sin backend). */
const MOCK_VERTEX = USE_MOCK && process.env.NEXT_PUBLIC_MOCK_ENGINE === "vertex";
export const API_URL = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");

/** Mismo límite que backend/app/main.py (MAX_TEXT_CHARS). Python cuenta code points. */
export const MAX_TEXT_CHARS = 5000;

/** Puerto del backend derivado de API_URL (para el comando de arranque que se muestra al administrador). */
export const API_PORT: string = (() => {
  try {
    const u = new URL(API_URL);
    return u.port || (u.protocol === "https:" ? "443" : "80");
  } catch {
    return "8000";
  }
})();
export const BACKEND_START_CMD = `cd backend && .venv/Scripts/python -m uvicorn app.main:app --port ${API_PORT}`;

/** Mensajes para el público (sin jerga ni detalles de red). */
export const OFFLINE_MESSAGE =
  "No podemos conectar con el servidor de análisis. Revisa que esté encendido y vuelve a intentar.";
export const CONNECTION_LOST_MESSAGE =
  "Se perdió la conexión con el servidor de análisis a mitad del proceso. Vuelve a intentar en un momento.";

/** ¿Es un error de red / servidor apagado (y no un error con mensaje propio)? */
export function isNetworkError(e: unknown): boolean {
  if (!(e instanceof Error)) return false;
  if (e.name === "TimeoutError" || e.name === "AbortError") return true;
  const m = e.message.toLowerCase();
  return (
    e.name === "TypeError" &&
    (m.includes("failed to fetch") || m.includes("networkerror") || m.includes("load failed") || m.includes("network"))
  );
}

/** Traduce cualquier error a un texto corto en español apto para el público. */
export function friendlyError(e: unknown): string {
  if (isNetworkError(e)) return OFFLINE_MESSAGE;
  if (e instanceof Error && /HTTP \d+/.test(e.message)) {
    return "El servidor de análisis respondió con un error. Vuelve a intentar en un momento.";
  }
  return OFFLINE_MESSAGE;
}

/** Detalle técnico en bruto (solo para el bloque "Detalles técnicos"). */
export function technicalError(e: unknown): string {
  return e instanceof Error ? `${e.name}: ${e.message}` : String(e);
}

/** Longitud tal como la mide el backend: `len(text.strip())` en Python (code points, no UTF-16). */
export function textLength(text: string): number {
  return [...text.trim()].length;
}

/**
 * Convención REAL de los eventos SSE (backend/app/pipeline.py, NOTES.md). `data` llega ya como JSON:
 *  - spec/done                    → ProjectSpec
 *  - bom/done                     → Bom
 *  - suppliers/done + category    → SupplierShortlist
 *  - risk/done + category         → RiskItem (fechas deterministas)
 *  - risk/done (sin category)     → RiskReport final (llega después de todos los RiskItem)
 *  - rfq/done + category          → Rfq (uno por categoría)
 *  - done/done                    → AnalysisResult completo (siempre el último evento)
 *  - done/error                   → error fatal o de entrada; `message` = motivo, sin `data`
 * Solo `risk` tiene eventos sin categoría además de spec/bom; suppliers/rfq solo emiten por categoría.
 * `status="error"` en cualquier otro step es INFORMATIVO: después siempre llega un `done` con el
 * resultado del fallback determinista, así que no se aborta ni se cierra la conexión.
 * `message` contiene "(LLM)" o "fallback determinista: <motivo>" según el origen del paso.
 */
export type Unsubscribe = () => void;

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------
export async function getHealth(timeoutMs = 4000): Promise<Health> {
  if (MOCK_VERTEX) {
    return {
      status: "ok",
      llm_enabled: true,
      provider: "vertex",
      model: "gemini-2.5-flash (mock)",
      web_search: false,
      mode: "llm",
      reason: null,
      double_validate: "critical",
    };
  }
  if (USE_MOCK) {
    return {
      status: "ok",
      llm_enabled: false,
      provider: "mock",
      model: "mock",
      web_search: false,
      mode: "mock",
      reason: "NEXT_PUBLIC_USE_MOCK=1: datos simulados",
      demo_pacing: false,
    };
  }
  const res = await fetch(`${API_URL}/api/health`, { signal: AbortSignal.timeout(timeoutMs), cache: "no-store" });
  if (!res.ok) throw new Error(`GET /api/health → HTTP ${res.status}`);
  return (await res.json()) as Health;
}

// ---------------------------------------------------------------------------
// Escenarios
// ---------------------------------------------------------------------------
export async function getScenarios(): Promise<Scenario[]> {
  if (USE_MOCK) {
    const mod = await import("@/mocks/scenarios.json");
    return mod.default as Scenario[];
  }
  const res = await fetch(`${API_URL}/api/scenarios`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
  if (!res.ok) throw new Error(`GET /api/scenarios → HTTP ${res.status}`);
  const json: unknown = await res.json();
  return Array.isArray(json) ? (json as Scenario[]) : [];
}

/**
 * Ejemplos de respaldo (mocks/scenarios.json) para cuando el backend no responde: los botones de
 * ejemplo siguen visibles, pero analizar requiere el backend (no se simulan resultados).
 */
export async function getFallbackScenarios(): Promise<Scenario[]> {
  const mod = await import("@/mocks/scenarios.json");
  return mod.default as Scenario[];
}

// ---------------------------------------------------------------------------
// Streaming del análisis
// ---------------------------------------------------------------------------
export interface StreamOptions {
  /** Ritmo del stream. Sin valor, el backend usa su default (`/api/health.demo_pacing`). */
  pace?: Pace;
}

/**
 * Prioridad igual que el backend: spec > scenario_id > text.
 * `spec` viaja como JSON url-encoded en `?spec=`; JSON inválido → un único done/error.
 */
export function streamAnalysis(
  req: AnalyzeRequest,
  onEvent: (ev: StreamEvent) => void,
  opts: StreamOptions = {},
): Unsubscribe {
  // Validación en cliente (el backend responde lo mismo con done/error, pero evitamos el viaje).
  if (!req.spec && !req.scenario_id) {
    const len = textLength(req.text ?? "");
    const reason =
      len === 0
        ? "Describe tu proyecto o elige uno de los ejemplos."
        : len > MAX_TEXT_CHARS
          ? `La descripción es demasiado larga (${len} caracteres; máximo ${MAX_TEXT_CHARS}).`
          : null;
    if (reason) {
      const t = setTimeout(() => onEvent({ step: "done", status: "error", message: reason }), 0);
      return () => clearTimeout(t);
    }
  }
  return USE_MOCK ? streamMock(onEvent, req.spec ?? null, opts.pace) : streamReal(req, onEvent, opts);
}

/** Query string del stream (exportada para pruebas). */
export function streamParams(req: AnalyzeRequest, opts: StreamOptions = {}): URLSearchParams {
  const params = new URLSearchParams();
  if (req.spec) params.set("spec", JSON.stringify(req.spec));
  else if (req.scenario_id) params.set("scenario_id", req.scenario_id);
  else params.set("text", (req.text ?? "").trim());
  if (opts.pace) params.set("pace", opts.pace);
  return params;
}

function streamReal(req: AnalyzeRequest, onEvent: (ev: StreamEvent) => void, opts: StreamOptions): Unsubscribe {
  const params = streamParams(req, opts);

  const es = new EventSource(`${API_URL}/api/analyze/stream?${params.toString()}`);
  let finished = false;
  let received = 0;

  const stop = () => {
    finished = true;
    es.close();
  };

  es.onmessage = (e: MessageEvent<string>) => {
    if (finished) return;
    let ev: StreamEvent;
    try {
      ev = JSON.parse(e.data) as StreamEvent;
    } catch {
      return; // línea no-JSON: se ignora
    }
    received++;
    // Cerrar SOLO con el evento final; si no, EventSource reconecta y relanza el análisis.
    if (ev.step === "done") stop();
    onEvent(ev);
  };

  es.onerror = () => {
    if (finished) return;
    // Sin `done` todavía: conexión caída o rechazada. No dejamos que EventSource reintente
    // (relanzaría el análisis desde cero).
    stop();
    onEvent({
      step: "done",
      status: "error",
      message: received === 0 ? OFFLINE_MESSAGE : CONNECTION_LOST_MESSAGE,
    });
  };

  return stop;
}

/** SSE simulado con la misma convención que el backend real (solo con NEXT_PUBLIC_USE_MOCK=1). */
function streamMock(onEvent: (ev: StreamEvent) => void, spec: SpecInput | null, pace?: Pace): Unsubscribe {
  const timers: ReturnType<typeof setTimeout>[] = [];
  let cancelled = false;
  const speed = pace === "demo" ? 2.5 : 1;

  void import("@/mocks/result.json").then((mod) => {
    if (cancelled) return;
    const base = mod.default as unknown as AnalysisResult;
    // El mock refleja los datos del formulario en la especificación (BOM y fechas son fijos).
    const result: AnalysisResult = spec
      ? {
          ...base,
          spec: {
            ...base.spec,
            name: spec.name?.trim() || base.spec.name,
            it_load_mw: spec.it_load_mw,
            location: spec.location,
            country: spec.country,
            cooling: spec.cooling,
            target_energization: spec.target_energization,
            redundancy: spec.redundancy,
            liquid_fraction: spec.liquid_fraction ?? base.spec.liquid_fraction,
          },
        }
      : base;
    const schedule: { t: number; ev: StreamEvent }[] = [];
    const at = (t: number, ev: StreamEvent) => schedule.push({ t, ev });
    const asData = (x: unknown) => x as Record<string, unknown>;
    const plain = MOCK_VERTEX ? "(LLM)" : "(fallback determinista: mock)";
    // Pasos críticos (spec, risk, rfq) con doble validación cuando se simula Vertex AI.
    const src = MOCK_VERTEX ? "(LLM · doble validación)" : plain;

    at(0, { step: "spec", status: "running", message: "Interpretando el proyecto — modo mock" });
    at(1300, { step: "spec", status: "done", data: asData(result.spec), message: `Especificación lista ${src}` });
    at(1400, { step: "bom", status: "running", message: "Dimensionando equipos de largo lead time" });
    at(3000, { step: "bom", status: "done", data: asData(result.bom), message: `BOM listo ${plain}` });

    // Agentes 3/4/5 "en paralelo" por categoría, con jitter determinista.
    const cats: Category[] = result.bom.items.map((i) => i.category);
    const jitter = (i: number, salt: number) => ((i * 7919 + salt * 104729) % 1000) / 1000;
    const t0 = 3200;
    let lastRisk = t0;
    let last = t0;
    cats.forEach((cat, i) => {
      const sStart = t0 + i * 180 + jitter(i, 1) * 300;
      const sEnd = sStart + 1500 + jitter(i, 2) * 2200;
      const shortlist = result.suppliers.find((s) => s.category === cat);
      at(sStart, { step: "suppliers", status: "running", category: cat, message: "Buscando proveedores" });
      at(sEnd, {
        step: "suppliers",
        status: "done",
        category: cat,
        data: shortlist ? asData(shortlist) : null,
        message: `${shortlist?.suppliers.length ?? 0} proveedores ${plain}`,
      });

      const rStart = t0 + i * 150 + jitter(i, 3) * 300;
      const rEnd = rStart + 1200 + jitter(i, 4) * 2000;
      const riskItem = result.risk.items.find((r) => r.category === cat);
      at(rStart, { step: "risk", status: "running", category: cat, message: "Calculando fecha 'pedir antes de'" });
      at(rEnd, { step: "risk", status: "done", category: cat, data: riskItem ? asData(riskItem) : null });
      lastRisk = Math.max(lastRisk, rEnd);

      // El RFQ de cada categoría arranca cuando ya hay proveedores y riesgo (un Rfq por evento).
      const qStart = Math.max(sEnd, rEnd) + 100;
      const qEnd = qStart + 900 + jitter(i, 5) * 1500;
      at(qStart, { step: "rfq", status: "running", category: cat, message: "Redactando RFQ" });
      result.rfqs
        .filter((r) => r.category === cat)
        .forEach((r, k) => at(qEnd + k * 50, { step: "rfq", status: "done", category: cat, data: asData(r), message: `RFQ listo ${src}` }));
      last = Math.max(last, sEnd, qEnd + 100);
    });
    at(lastRisk + 50, { step: "risk", status: "running", message: "Redactando análisis de riesgo y resumen ejecutivo" });
    at(lastRisk + 1200, { step: "risk", status: "done", data: asData(result.risk), message: `Reporte de riesgo listo ${src}` });
    at(Math.max(last, lastRisk + 1200) + 300, { step: "done", status: "done", data: asData(result), message: "Análisis completo — modo mock" });

    schedule
      .sort((a, b) => a.t - b.t)
      .forEach(({ t, ev }) => {
        timers.push(
          setTimeout(() => {
            if (!cancelled) onEvent(ev);
          }, t * speed),
        );
      });
  });

  return () => {
    cancelled = true;
    timers.forEach(clearTimeout);
  };
}
