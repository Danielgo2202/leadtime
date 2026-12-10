"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { BomTable } from "@/components/BomTable";
import { ExecutiveSummary } from "@/components/ExecutiveSummary";
import { InputPanel } from "@/components/InputPanel";
import { ProgressPanel } from "@/components/ProgressPanel";
import { RfqList } from "@/components/RfqList";
import { RiskTable } from "@/components/RiskTable";
import { SpecSummary } from "@/components/SpecSummary";
import { SupplierCards } from "@/components/SupplierCards";
import { Timeline } from "@/components/Timeline";
import { Section, type RiskFilter } from "@/components/ui";
import { initialState, reduceEvent, type AnalysisState } from "@/lib/analysis";
import {
  API_URL,
  BACKEND_START_CMD,
  getHealth,
  getScenarios,
  MAX_TEXT_CHARS,
  streamAnalysis,
  textLength,
  USE_MOCK,
  type Unsubscribe,
} from "@/lib/api";
import {
  CATEGORIES,
  type AnalyzeRequest,
  type Category,
  type Health,
  type Rfq,
  type RiskItem,
  type Scenario,
} from "@/lib/types";

type BackendState = { kind: "loading" } | { kind: "ok"; health: Health } | { kind: "offline"; error: string };
type BackendLoad = { backend: BackendState; scenarios: Scenario[] | null; scenarioError: string | null };

const errMsg = (e: unknown) =>
  e instanceof Error ? (e.name === "TimeoutError" ? "tiempo de espera agotado" : e.message) : String(e);

/** Consulta /api/health y luego /api/scenarios. Nunca lanza: los fallos quedan en el resultado. */
async function loadBackend(): Promise<BackendLoad> {
  let health: Health;
  try {
    health = await getHealth();
  } catch (e: unknown) {
    return { backend: { kind: "offline", error: errMsg(e) }, scenarios: null, scenarioError: null };
  }
  try {
    return { backend: { kind: "ok", health }, scenarios: await getScenarios(), scenarioError: null };
  } catch (e: unknown) {
    return { backend: { kind: "ok", health }, scenarios: null, scenarioError: errMsg(e) };
  }
}

const DEFAULT_DISCLAIMER = "Estimaciones para planificación; validar con proveedores.";

export default function Home() {
  const [scenarios, setScenarios] = useState<Scenario[]>([]);
  const [text, setText] = useState("");
  const [scenarioId, setScenarioId] = useState<string | null>(null);
  const [state, setState] = useState<AnalysisState>(() => initialState());
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [elapsed, setElapsed] = useState(0);
  const [scenarioError, setScenarioError] = useState<string | null>(null);
  const [backend, setBackend] = useState<BackendState>({ kind: "loading" });
  const [riskFilter, setRiskFilter] = useState<RiskFilter>("all");
  const unsubRef = useRef<Unsubscribe | null>(null);

  const running = state.phase === "running";

  const run = useCallback((req: AnalyzeRequest) => {
    unsubRef.current?.();
    setState(initialState("running"));
    setRiskFilter("all");
    setStartedAt(Date.now());
    setElapsed(0);
    unsubRef.current = streamAnalysis(req, (ev) => setState((s) => reduceEvent(s, ev)));
  }, []);

  /** Aplica el resultado de `loadBackend` (callback de promesa, nunca síncrono en el effect). */
  const applyBackend = useCallback(
    (r: BackendLoad, autoDemo: boolean) => {
      setBackend(r.backend);
      if (r.backend.kind !== "ok") return;
      setScenarioError(r.scenarioError);
      if (!r.scenarios) return;
      setScenarios(r.scenarios);
      // `?demo=<scenario_id>` precarga y lanza un escenario (útil para el proyector).
      const demoId = autoDemo ? new URLSearchParams(window.location.search).get("demo") : null;
      const s = demoId ? r.scenarios.find((x) => x.id === demoId) : undefined;
      if (s) {
        setText(s.text);
        setScenarioId(s.id);
        run({ scenario_id: s.id });
      }
    },
    [run],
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

  useEffect(() => {
    if (!running || startedAt === null) return;
    const id = setInterval(() => setElapsed((Date.now() - startedAt) / 1000), 100);
    return () => clearInterval(id);
  }, [running, startedAt]);

  const analyze = useCallback(() => {
    run(scenarioId ? { scenario_id: scenarioId } : { text: text.trim() });
  }, [run, scenarioId, text]);

  const textLen = textLength(text);

  const cancel = useCallback(() => {
    unsubRef.current?.();
    unsubRef.current = null;
    setState((s) => ({ ...s, phase: "error", error: "Análisis cancelado por el usuario." }));
  }, []);

  const categories: Category[] = state.bom?.items.map((i) => i.category) ?? CATEGORIES;
  const riskItems = categories.map((c) => state.riskItems[c]).filter((x): x is RiskItem => !!x);
  const rfqs = categories.flatMap((c) => state.rfqs[c] ?? ([] as Rfq[]));
  const criticalPath = state.riskReport?.critical_path ?? [];
  const disclaimer = state.result?.disclaimer ?? DEFAULT_DISCLAIMER;
  const started = state.phase !== "idle";
  const supplierStep = state.steps.suppliers.status;
  const doubleValidateEnabled =
    backend.kind === "ok" &&
    backend.health.llm_enabled &&
    Boolean(backend.health.double_validate && backend.health.double_validate !== "off");
  const exportReport =
    state.result ??
    (state.spec && state.bom && state.riskReport
      ? {
          spec: state.spec,
          bom: state.bom,
          suppliers: categories.map((c) => state.suppliers[c]).filter((x): x is NonNullable<typeof x> => !!x),
          risk: state.riskReport,
          rfqs,
          disclaimer,
        }
      : undefined);

  return (
    <div className="flex min-h-screen flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0a0c0f]/85 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-[1240px] items-center justify-between px-6">
          <div className="flex items-center gap-3">
            <Logo />
            <div className="flex items-baseline gap-3">
              <span className="text-lg font-bold tracking-tight text-zinc-50">
                Lead<span className="text-amber-400">Time</span>
              </span>
              <span className="hidden text-sm text-zinc-500 md:inline">Copiloto de compras para equipos críticos de data centers</span>
            </div>
          </div>
          <div className="flex items-center gap-3 font-mono text-xs tabular-nums">
            {started && (
              <span className={running ? "text-amber-300" : "text-zinc-400"}>
                {elapsed.toFixed(1)} s
              </span>
            )}
            <ModeBadge backend={backend} />
          </div>
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1240px] flex-1 space-y-8 px-6 pb-24 pt-6">
        <InputPanel
          text={text}
          onTextChange={(t) => {
            setText(t);
            setScenarioId(null);
          }}
          scenarios={scenarios}
          selectedScenario={scenarioId}
          onSelectScenario={(s) => {
            setText(s.text);
            setScenarioId(s.id);
          }}
          onAnalyze={analyze}
          onCancel={cancel}
          running={running}
          textLength={textLen}
          maxChars={MAX_TEXT_CHARS}
        />
        {backend.kind === "offline" && <BackendOffline error={backend.error} onRetry={retryConnect} />}
        {backend.kind === "ok" && scenarioError && (
          <p className="-mt-6 text-sm text-red-400">No se pudieron cargar los escenarios: {scenarioError}</p>
        )}

        {started && (
          <Section index="01" title="Progreso de agentes" subtitle="Spec → BOM → Proveedores / Riesgo / RFQs en paralelo">
            <ProgressPanel state={state} categories={categories} doubleValidateEnabled={doubleValidateEnabled} />
            {state.error && (
              <div className="mt-3 rounded-md border border-red-500/40 bg-red-500/10 px-4 py-2.5 text-sm text-red-300">
                {state.error}
              </div>
            )}
            {state.warnings.length > 0 && (
              <details className="mt-3 text-xs text-orange-300/90">
                <summary className="cursor-pointer select-none">
                  {state.warnings.length} aviso(s) de agentes: se usó el fallback determinista
                </summary>
                <ul className="mt-1.5 space-y-0.5 font-mono text-[11px] text-zinc-400">
                  {state.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              </details>
            )}
            {state.phase === "done" && state.finalMessage && (
              <p className="mt-2 font-mono text-xs text-zinc-500">{state.finalMessage}</p>
            )}
          </Section>
        )}

        {state.spec && (
          <Section index="02" title="Proyecto" subtitle="Especificación interpretada">
            <SpecSummary spec={state.spec} />
          </Section>
        )}

        {(state.riskReport || riskItems.length > 0) && (
          <Section
            id="riesgo"
            index="03"
            title="Mapa de riesgo"
            subtitle="Fecha límite de orden con el extremo alto del lead time"
            right={
              riskItems.length < categories.length ? (
                <span className="font-mono text-xs text-amber-300">
                  {riskItems.length}/{categories.length} analizadas…
                </span>
              ) : null
            }
          >
            <div className="space-y-4">
              {state.riskReport && <ExecutiveSummary summary={state.riskReport.summary} items={state.riskReport.items} />}
              <RiskTable
                items={riskItems}
                bom={state.bom?.items ?? []}
                criticalPath={criticalPath}
                filter={riskFilter}
                onFilterChange={setRiskFilter}
              />
            </div>
          </Section>
        )}

        {state.spec && riskItems.length > 0 && (
          <Section index="04" title="Timeline “pedir antes de”" subtitle="De la fecha límite de orden a la energización">
            <Timeline
              items={riskItems}
              target={state.spec.target_energization}
              criticalPath={criticalPath}
              filter={riskFilter}
              onFilterChange={setRiskFilter}
            />
          </Section>
        )}

        {state.bom && (
          <Section index="05" title="BOM de equipos críticos" subtitle={`${state.bom.items.length} categorías de largo lead time`}>
            <BomTable items={state.bom.items} />
          </Section>
        )}

        {state.bom && (supplierStep !== "pending" || Object.keys(state.suppliers).length > 0) && (
          <Section index="06" title="Proveedores alternativos" subtitle="OEM, reacondicionados, renta y distribuidores">
            <SupplierCards shortlists={state.suppliers} categories={categories} pending={supplierStep === "running"} />
          </Section>
        )}

        {rfqs.length > 0 && (
          <Section
            index="07"
            title="Borradores de RFQ"
            subtitle="Listos para copiar y exportar"
            right={<span className="font-mono text-xs tabular-nums text-zinc-400">{rfqs.length} borradores</span>}
          >
            <RfqList rfqs={rfqs} report={exportReport} />
          </Section>
        )}

        {!started && <EmptyState />}
      </main>

      {/* Aviso fijo */}
      <footer className="fixed inset-x-0 bottom-0 z-30 border-t border-amber-400/30 bg-[#0d0f12]/95 backdrop-blur">
        <div className="mx-auto flex h-10 max-w-[1240px] items-center gap-3 px-6 text-sm">
          <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 shrink-0 text-amber-400" aria-hidden>
            <path
              fillRule="evenodd"
              d="M8.5 2.6a1.7 1.7 0 0 1 3 0l6.3 11.4A1.7 1.7 0 0 1 16.3 16.5H3.7A1.7 1.7 0 0 1 2.2 14L8.5 2.6ZM10 6.5a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 6.5Zm0 7.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
              clipRule="evenodd"
            />
          </svg>
          <span className="font-medium text-amber-200">{disclaimer}</span>
          <span className="ml-auto hidden text-xs text-zinc-500 md:inline">
            Lead times ilustrativos · no constituyen cotización
          </span>
        </div>
      </footer>
    </div>
  );
}

function ModeBadge({ backend }: { backend: BackendState }) {
  // Con mock y health ya cargado se muestra el motor simulado con prefijo "MOCK · " (NEXT_PUBLIC_MOCK_ENGINE).
  if (USE_MOCK && backend.kind !== "ok")
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded border border-violet-500/40 bg-violet-500/10 px-2.5 py-0.5 text-violet-300"
        title="Datos simulados (NEXT_PUBLIC_USE_MOCK=1)"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-violet-400" aria-hidden="true" />
        MOCK
      </span>
    );
  if (backend.kind === "loading")
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-white/10 px-2.5 py-0.5 text-zinc-400" aria-live="polite">
        <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-amber-400 motion-reduce:animate-none" aria-hidden="true" />
        Conectando…
      </span>
    );
  if (backend.kind === "offline")
    return (
      <span
        className="inline-flex items-center gap-1.5 rounded border border-red-500/40 bg-red-500/10 px-2.5 py-0.5 text-red-300"
        title={`${API_URL}: ${backend.error}`}
        aria-live="polite"
      >
        <span className="h-1.5 w-1.5 rounded-full bg-red-400" aria-hidden="true" />
        Backend sin conexión
      </span>
    );
  const h = backend.health;
  const llm = h.llm_enabled;
  const isVertex = h.provider === "vertex";
  const hasDoubleValidate = h.double_validate !== "off" && h.double_validate !== false;
  const mockPrefix = USE_MOCK ? "MOCK · " : "";
  const fullLabel = !llm
    ? "Modo Determinista"
    : isVertex
      ? hasDoubleValidate
        ? "Vertex AI · Doble Validación"
        : `Vertex AI · ${h.model}`
      : hasDoubleValidate && h.double_validate
        ? `LLM · ${h.provider}/${h.model} · Doble Validación`
        : `LLM · ${h.provider}/${h.model}`;
  const label = mockPrefix + fullLabel;

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-0.5 ${
        llm
          ? isVertex
            ? "border-amber-400/45 bg-amber-400/10 text-amber-200"
            : "border-sky-500/40 bg-sky-500/10 text-sky-300"
          : "border-zinc-500/40 bg-zinc-500/10 text-zinc-300"
      }`}
      title={`${API_URL}${h.model && llm ? ` · ${h.model}` : ""}${h.reason ? ` · ${h.reason}` : ""}${h.web_search ? " · web search activo" : ""}`}
      aria-live="polite"
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          llm ? (isVertex ? "bg-amber-400" : "bg-sky-400") : "bg-emerald-400"
        }`}
        aria-hidden="true"
      />
      {label}
    </span>
  );
}

function BackendOffline({ error, onRetry }: { error: string; onRetry: () => void }) {
  return (
    <div className="-mt-4 rounded-lg border border-red-500/40 bg-red-500/[0.07] px-5 py-4 text-sm">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-red-300">No hay conexión con el backend ({API_URL})</div>
          <p className="mt-1 text-zinc-300">
            Detalle: {error}. Arráncalo desde la raíz del proyecto con:
          </p>
          <code className="mt-2 block select-all rounded bg-black/50 px-3 py-2 font-mono text-[13px] text-amber-200 [overflow-wrap:anywhere]">
            {BACKEND_START_CMD}
          </code>
        </div>
        <button
          type="button"
          onClick={onRetry}
          className="min-h-[36px] shrink-0 rounded-md border border-white/15 px-3 py-1.5 text-xs font-semibold text-zinc-200 transition-[border-color,color,transform] duration-150 hover:border-amber-400/50 hover:text-amber-200 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 motion-reduce:transition-none"
        >
          Reintentar
        </button>
      </div>
    </div>
  );
}

function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="h-8 w-8" aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="6" fill="#16181d" stroke="rgba(245,165,36,0.5)" />
      <path d="M9 8v16h14" stroke="#f5a524" strokeWidth="3" fill="none" strokeLinecap="square" />
      <path d="M14 18l4-5 3 3 3-5" stroke="#e4e4e7" strokeWidth="2" fill="none" strokeLinejoin="round" />
    </svg>
  );
}

function EmptyState() {
  const steps = [
    { n: "1", t: "BOM", d: "Equipos críticos de largo lead time con cantidades aproximadas." },
    { n: "2", t: "Mapa de riesgo", d: "Lead time por equipo y fecha “pedir antes de” para llegar a la energización." },
    { n: "3", t: "Proveedores", d: "OEMs, alternativas internacionales, reacondicionados y renta." },
    { n: "4", t: "RFQs", d: "Borradores de solicitud de cotización listos para enviar y exportar." },
  ];
  return (
    <div className="grid grid-cols-1 gap-3 pt-2 sm:grid-cols-2 lg:grid-cols-4">
      {steps.map((s) => (
        <div key={s.n} className="rounded-lg border border-dashed border-white/10 bg-[#11141a]/40 p-4">
          <div className="font-mono text-xs tabular-nums text-amber-400/80">0{s.n}</div>
          <div className="mt-1 font-semibold text-zinc-200">{s.t}</div>
          <p className="mt-1 text-sm text-zinc-400">{s.d}</p>
        </div>
      ))}
    </div>
  );
}
