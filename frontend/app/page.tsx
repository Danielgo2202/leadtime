"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BomTable } from "@/components/BomTable";
import { ExecutiveSummary } from "@/components/ExecutiveSummary";
import { Glossary } from "@/components/Glossary";
import { ProgressPanel } from "@/components/ProgressPanel";
import { ProjectForm, type InputMode } from "@/components/ProjectForm";
import { RfqList } from "@/components/RfqList";
import { RiskLegend, RiskTable } from "@/components/RiskTable";
import { SpecSummary } from "@/components/SpecSummary";
import { SupplierCards, SupplierLegend } from "@/components/SupplierCards";
import { Timeline } from "@/components/Timeline";
import { Section } from "@/components/ui";
import { initialState, reduceEvent, type AnalysisState } from "@/lib/analysis";
import {
  API_URL,
  BACKEND_START_CMD,
  friendlyError,
  getFallbackScenarios,
  getHealth,
  getScenarios,
  MAX_TEXT_CHARS,
  streamAnalysis,
  technicalError,
  textLength,
  USE_MOCK,
  type Unsubscribe,
} from "@/lib/api";
import { formFromSpec, INITIAL_FORM, type FormState } from "@/lib/form";
import {
  CATEGORIES,
  type AnalyzeRequest,
  type Category,
  type Health,
  type Pace,
  type Rfq,
  type RiskItem,
  type Scenario,
} from "@/lib/types";
import { useToday } from "@/lib/useToday";

type BackendState =
  | { kind: "loading" }
  | { kind: "ok"; health: Health }
  | { kind: "offline"; message: string; detail: string };
type BackendLoad = { backend: BackendState; scenarios: Scenario[] | null; scenarioError: string | null };

/** Ejemplos locales de respaldo; si ni eso carga, la lista queda vacía (el formulario sigue usable). */
async function fallbackScenarios(): Promise<Scenario[] | null> {
  try {
    return await getFallbackScenarios();
  } catch {
    return null;
  }
}

/**
 * Consulta /api/health y luego /api/scenarios. Nunca lanza: los fallos quedan en el resultado.
 * Si el backend no responde, los ejemplos salen de mocks/scenarios.json (solo para rellenar el
 * formulario; analizar sigue necesitando el backend y mostrará el error amable).
 */
async function loadBackend(): Promise<BackendLoad> {
  let health: Health;
  try {
    health = await getHealth();
  } catch (e: unknown) {
    const fb = await fallbackScenarios();
    return {
      backend: { kind: "offline", message: friendlyError(e), detail: technicalError(e) },
      scenarios: fb,
      scenarioError: fb ? null : "no disponibles por ahora",
    };
  }
  try {
    return { backend: { kind: "ok", health }, scenarios: await getScenarios(), scenarioError: null };
  } catch {
    const fb = await fallbackScenarios();
    return { backend: { kind: "ok", health }, scenarios: fb, scenarioError: fb ? null : "no disponibles por ahora" };
  }
}

const DEFAULT_DISCLAIMER = "Estimaciones para planificación; validar con proveedores.";

export default function Home() {
  const today = useToday();
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [mode, setMode] = useState<InputMode>("form");
  const [form, setForm] = useState<FormState>(INITIAL_FORM);
  const [text, setText] = useState("");
  const [scenarioId, setScenarioId] = useState<string | null>(null);
  /** null = seguir el default del backend (`/api/health.demo_pacing`). */
  const [paceOverride, setPaceOverride] = useState<boolean | null>(null);
  const [state, setState] = useState<AnalysisState>(() => initialState());
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [scenarioError, setScenarioError] = useState<string | null>(null);
  const [backend, setBackend] = useState<BackendState>({ kind: "loading" });
  const unsubRef = useRef<Unsubscribe | null>(null);
  /** Última petición lanzada (para el botón "Reintentar" tras un error). */
  const [lastReq, setLastReq] = useState<AnalyzeRequest | null>(null);
  const progressRef = useRef<HTMLDivElement | null>(null);

  const running = state.phase === "running";
  const demoPace = paceOverride ?? (backend.kind === "ok" ? !!backend.health.demo_pacing : false);
  const demoPaceRef = useRef(demoPace);
  useEffect(() => {
    demoPaceRef.current = demoPace;
  }, [demoPace]);

  const run = useCallback((req: AnalyzeRequest, pace?: Pace) => {
    unsubRef.current?.();
    setLastReq(req);
    setState(initialState("running"));
    setStartedAt(Date.now());
    setElapsed(0);
    unsubRef.current = streamAnalysis(req, (ev) => setState((s) => reduceEvent(s, ev)), {
      pace: pace ?? (demoPaceRef.current ? "demo" : "fast"),
    });
    requestAnimationFrame(() => progressRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  }, []);

  /** Rellena el formulario (o el texto, si el backend no envía `form`) con un escenario. */
  const applyScenario = useCallback((s: Scenario) => {
    setScenarioId(s.id);
    setText(s.text);
    if (s.form) {
      setForm(formFromSpec(s.form));
      setMode("form");
    } else {
      setMode("text");
    }
  }, []);

  /** Aplica el resultado de `loadBackend` (callback de promesa, nunca síncrono en el effect). */
  const applyBackend = useCallback(
    (r: BackendLoad, autoDemo: boolean) => {
      setBackend(r.backend);
      setScenarioError(r.scenarioError);
      if (!r.scenarios) return;
      setScenarios(r.scenarios);
      // `?demo=<scenario_id>` precarga y lanza un escenario (útil para el proyector).
      // Con el backend caído solo se precarga: no se lanza un análisis que va a fallar.
      const demoId = autoDemo ? new URLSearchParams(window.location.search).get("demo") : null;
      const s = demoId ? r.scenarios.find((x) => x.id === demoId) : undefined;
      if (s) {
        applyScenario(s);
        if (r.backend.kind === "ok") {
          run(s.form ? { spec: s.form } : { scenario_id: s.id }, r.backend.health.demo_pacing ? "demo" : "fast");
        }
      }
    },
    [run, applyScenario],
  );

  useEffect(() => {
    let alive = true;
    void loadBackend().then((r) => {
      if (alive) applyBackend(r, true);
    });
    return () => {
      alive = false;
      unsubRef.current?.();
    };
  }, [applyBackend]);

  const retryConnect = useCallback(() => {
    setBackend({ kind: "loading" });
    void loadBackend().then((r) => applyBackend(r, false));
  }, [applyBackend]);

  /** Reintenta el último análisis y, de paso, vuelve a comprobar la conexión. */
  const retryAnalysis = useCallback(() => {
    if (!lastReq) return;
    void loadBackend().then((r) => applyBackend(r, false));
    run(lastReq);
  }, [applyBackend, run, lastReq]);

  useEffect(() => {
    if (!running || startedAt === null) return;
    const id = setInterval(() => setElapsed((Date.now() - startedAt) / 1000), 100);
    return () => clearInterval(id);
  }, [running, startedAt]);

  const cancel = useCallback(() => {
    unsubRef.current?.();
    unsubRef.current = null;
    setState((s) => ({ ...s, phase: "error", error: "Cancelaste el análisis. Puedes cambiar los datos y volver a empezar." }));
  }, []);

  const categories: Category[] = state.bom?.items.map((i) => i.category) ?? CATEGORIES;
  const riskItems = categories.map((c) => state.riskItems[c]).filter((x): x is RiskItem => !!x);
  const rfqs = categories.flatMap((c) => state.rfqs[c] ?? ([] as Rfq[]));
  const criticalPath = state.riskReport?.critical_path ?? [];
  const disclaimer = state.result?.disclaimer ?? DEFAULT_DISCLAIMER;
  const started = state.phase !== "idle";
  const supplierStep = state.steps.suppliers.status;
  const riskComplete = riskItems.length >= categories.length && !!state.bom;

  return (
    <div className="flex min-h-screen flex-col">
      {/* Encabezado */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0a0c0f]/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-[1240px] items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <Logo />
            <div className="flex items-baseline gap-3">
              <span className="text-xl font-bold tracking-tight text-zinc-50">
                Lead<span className="text-amber-400">Time</span>
              </span>
              <span className="hidden text-[15px] text-zinc-400 md:inline">
                Qué equipos pedir para tu data center, cuándo y a quién
              </span>
            </div>
          </div>
          <div className="flex items-center gap-4 text-sm">
            <a href="#glosario" className="font-medium text-zinc-300 hover:text-amber-300">
              Glosario
            </a>
            {started && (
              <span className={`font-mono ${running ? "text-amber-300" : "text-zinc-500"}`}>{elapsed.toFixed(1)} s</span>
            )}
            <ModeBadge backend={backend} />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1240px] flex-1 space-y-12 px-6 pb-28 pt-8">
        <div className="space-y-4">
          {backend.kind === "offline" && (
            <BackendOffline message={backend.message} detail={backend.detail} onRetry={retryConnect} />
          )}
          <ProjectForm
            form={form}
            onFormChange={(f) => {
              setForm(f);
              setScenarioId(null);
            }}
            mode={mode}
            onModeChange={setMode}
            text={text}
            onTextChange={(t) => {
              setText(t);
              setScenarioId(null);
            }}
            textLength={textLength(text)}
            maxChars={MAX_TEXT_CHARS}
            scenarios={scenarios}
            scenarioError={scenarioError}
            selectedScenario={scenarioId}
            onSelectScenario={applyScenario}
            onAnalyze={(req) => run(req)}
            onCancel={cancel}
            running={running}
            today={today}
            demoPace={demoPace}
            onDemoPaceChange={setPaceOverride}
            showPaceToggle={backend.kind === "ok"}
          />
        </div>

        {started && (
          <div ref={progressRef} className="scroll-mt-24">
            <Section
              title={running ? "Analizando tu proyecto…" : state.phase === "done" ? "Análisis terminado" : "El análisis se detuvo"}
              subtitle="Cinco asistentes trabajan en orden; los tres últimos revisan cada equipo a la vez."
            >
              <ProgressPanel state={state} categories={categories} />
              {state.error && (
                <div
                  role="alert"
                  className="mt-4 flex items-center justify-between gap-4 rounded-xl border border-red-500/40 bg-red-500/10 px-5 py-3.5 text-[15px] text-red-200"
                >
                  <span>{state.error}</span>
                  {!running && lastReq && (
                    <button
                      type="button"
                      onClick={retryAnalysis}
                      className="shrink-0 rounded-lg border border-red-400/40 px-4 py-1.5 text-sm font-semibold text-red-100 hover:border-amber-400/60 hover:text-amber-200"
                    >
                      Reintentar
                    </button>
                  )}
                </div>
              )}
              {state.warnings.length > 0 && (
                <details className="mt-3 text-sm text-orange-300/90">
                  <summary className="cursor-pointer select-none">
                    {state.warnings.length} paso(s) usaron el cálculo de respaldo con reglas fijas (detalles técnicos)
                  </summary>
                  <ul className="mt-1.5 space-y-0.5 font-mono text-xs text-zinc-400">
                    {state.warnings.map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </details>
              )}
              {state.phase === "done" && state.finalMessage && (
                <p className="mt-2 font-mono text-xs text-zinc-600">{state.finalMessage}</p>
              )}
            </Section>
          </div>
        )}

        {riskItems.length > 0 && (
          <Section
            id="resumen"
            index="01"
            title="Lo más importante"
            subtitle="Cuántos equipos hay que pedir ya, cuántos pronto y cuántos pueden esperar."
            right={
              !riskComplete ? (
                <span className="text-sm text-amber-300">
                  {riskItems.length} de {categories.length} equipos revisados…
                </span>
              ) : null
            }
          >
            <ExecutiveSummary summary={state.riskReport?.summary} items={riskItems} />
          </Section>
        )}

        {state.spec && (
          <Section index="02" title="Tu proyecto" subtitle="Así entendimos los datos que nos diste.">
            <SpecSummary spec={state.spec} />
          </Section>
        )}

        {riskItems.length > 0 && (
          <Section
            id="riesgo"
            index="03"
            title="¿Qué pedir y cuándo?"
            subtitle="Cada equipo con su semáforo. Haz clic en una fila para ver por qué y qué puedes hacer."
          >
            <div className="space-y-4">
              <RiskLegend />
              <RiskTable items={riskItems} bom={state.bom?.items ?? []} criticalPath={criticalPath} />
            </div>
          </Section>
        )}

        {state.spec && riskItems.length > 0 && (
          <Section
            index="04"
            title="Calendario de pedidos"
            subtitle="Desde hoy hasta que el data center empieza a operar. El rombo marca el último día para pedir cada equipo."
          >
            <Timeline items={riskItems} target={state.spec.target_energization} criticalPath={criticalPath} />
          </Section>
        )}

        {state.bom && (supplierStep !== "pending" || Object.keys(state.suppliers).length > 0) && (
          <Section
            index="05"
            title="¿A quién comprarle?"
            subtitle="Proveedores sugeridos por equipo. Combinar varios tipos ayuda a conseguir antes los equipos más lentos."
          >
            <SupplierLegend />
            <SupplierCards shortlists={state.suppliers} categories={categories} pending={supplierStep === "running"} />
          </Section>
        )}

        {rfqs.length > 0 && (
          <Section
            index="06"
            title="Solicitudes de cotización (RFQ)"
            subtitle="Un RFQ es un correo para pedir precio y plazo de entrega a un proveedor. Aquí los tienes redactados: ábrelos, cópialos y pégalos en tu email."
            right={<span className="text-sm text-zinc-500">{rfqs.length} correos listos</span>}
          >
            <RfqList rfqs={rfqs} />
          </Section>
        )}

        {state.bom && (
          <Section index="07" title="Detalle técnico" subtitle="La lista completa de equipos (BOM) con el criterio de cálculo, para tu equipo de ingeniería.">
            <details className="group">
              <summary className="mb-3 inline-flex cursor-pointer select-none items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-[15px] font-medium text-zinc-200 hover:border-amber-400/50">
                <span className="group-open:hidden">Mostrar lista de equipos ({state.bom.items.length})</span>
                <span className="hidden group-open:inline">Ocultar lista de equipos</span>
              </summary>
              <BomTable items={state.bom.items} />
            </details>
          </Section>
        )}

        {!started && <EmptyState />}

        <Glossary />
      </main>

      {/* Aviso fijo */}
      <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-amber-400/40 bg-[#0d0f12]/95 backdrop-blur">
        <div className="mx-auto flex h-12 max-w-[1240px] items-center gap-3 px-6">
          <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5 shrink-0 text-amber-400" aria-hidden>
            <path
              fillRule="evenodd"
              d="M8.5 2.6a1.7 1.7 0 0 1 3 0l6.3 11.4A1.7 1.7 0 0 1 16.3 16.5H3.7A1.7 1.7 0 0 1 2.2 14L8.5 2.6ZM10 6.5a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 6.5Zm0 7.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
              clipRule="evenodd"
            />
          </svg>
          <span className="text-base font-semibold text-amber-200">{disclaimer}</span>
          <span className="ml-auto hidden text-sm text-zinc-500 md:inline">Plazos ilustrativos · no es una cotización</span>
        </div>
      </footer>
    </div>
  );
}

function ModeBadge({ backend }: { backend: BackendState }) {
  if (USE_MOCK)
    return (
      <span className="rounded-md border border-violet-500/40 px-2 py-0.5 text-violet-300" title="Datos simulados (NEXT_PUBLIC_USE_MOCK=1)">
        Datos de prueba
      </span>
    );
  if (backend.kind === "loading") return <span className="text-zinc-600">conectando…</span>;
  if (backend.kind === "offline")
    return (
      <span className="rounded-md border border-red-500/40 px-2 py-0.5 text-red-300" title={backend.message}>
        Sin conexión
      </span>
    );
  const h = backend.health;
  const llm = h.llm_enabled;
  return (
    <span
      className={`rounded-md border px-2 py-0.5 ${llm ? "border-sky-500/40 text-sky-300" : "border-zinc-500/40 text-zinc-300"}`}
      title={`${API_URL} · ${llm ? `IA: ${h.provider}/${h.model}` : "modo determinista"}${h.reason ? ` · ${h.reason}` : ""}${h.web_search ? " · búsqueda web activa" : ""}`}
    >
      {llm ? "Con IA" : "Cálculo con reglas"}
    </span>
  );
}

function BackendOffline({ message, detail, onRetry }: { message: string; detail: string; onRetry: () => void }) {
  return (
    <div role="alert" className="rounded-xl border border-red-500/40 bg-red-500/[0.07] px-6 py-4">
      <div className="flex items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="text-lg font-semibold text-red-300">{message}</div>
          <p className="mt-1 text-[15px] text-zinc-400">
            Mientras tanto puedes revisar los ejemplos y llenar el formulario; podrás analizar en cuanto vuelva la conexión.
          </p>
          <details className="mt-2 text-sm text-zinc-500">
            <summary className="cursor-pointer select-none hover:text-zinc-300">Detalles técnicos</summary>
            <p className="mt-1.5">
              Dirección: <span className="font-mono">{API_URL}</span> · <span className="font-mono">{detail}</span>
            </p>
            <p className="mt-1">Para arrancarlo, desde la raíz del proyecto:</p>
            <code className="mt-1 block select-all rounded-lg bg-black/50 px-3 py-2 font-mono text-sm text-amber-200">
              {BACKEND_START_CMD}
            </code>
          </details>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="shrink-0 rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-zinc-200 hover:border-amber-400/50 hover:text-amber-200"
        >
          Reintentar
        </button>
      </div>
    </div>
  );
}

function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="h-9 w-9" aria-hidden>
      <rect x="1" y="1" width="30" height="30" rx="6" fill="#16181d" stroke="rgba(245,165,36,0.5)" />
      <path d="M9 8v16h14" stroke="#f5a524" strokeWidth="3" fill="none" strokeLinecap="square" />
      <path d="M14 18l4-5 3 3 3-5" stroke="#e4e4e7" strokeWidth="2" fill="none" strokeLinejoin="round" />
    </svg>
  );
}

function EmptyState() {
  const steps = [
    { n: "1", t: "Lista de equipos", d: "Qué equipos grandes necesita tu data center y cuántos de cada uno." },
    { n: "2", t: "Semáforo de plazos", d: "Cuánto tarda cada equipo y la última fecha para pedirlo a tiempo." },
    { n: "3", t: "Proveedores", d: "Fabricantes, revendedores y opciones reacondicionadas o de renta." },
    { n: "4", t: "Correos listos", d: "Solicitudes de cotización redactadas para copiar y enviar." },
  ];
  return (
    <div>
      <h2 className="mb-3 text-xl font-semibold text-zinc-200">¿Qué vas a obtener?</h2>
      <div className="grid grid-cols-4 gap-4">
        {steps.map((s) => (
          <div key={s.n} className="rounded-xl border border-dashed border-white/15 p-5">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-amber-400/15 font-mono text-sm font-bold text-amber-300">
              {s.n}
            </div>
            <div className="mt-3 text-lg font-semibold text-zinc-100">{s.t}</div>
            <p className="mt-1 text-[15px] leading-relaxed text-zinc-400">{s.d}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
