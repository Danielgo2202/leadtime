import type { ReactNode } from "react";
import { AGENT_STEPS, type AgentStatus, type AgentStep, type AnalysisState, type StepState } from "@/lib/analysis";
import { CATEGORY_SHORT } from "@/lib/labels";
import type { Category } from "@/lib/types";
import { CheckIcon, ShieldCheckIcon, Spinner } from "./ui";

const STATUS_LABEL: Record<AgentStatus, string> = {
  pending: "En espera",
  running: "Trabajando…",
  done: "Listo",
  error: "Con problemas",
};

const STATUS_TEXT: Record<AgentStatus, string> = {
  pending: "text-zinc-400",
  running: "font-medium text-amber-300",
  done: "font-medium text-emerald-400",
  error: "font-medium text-red-400",
};

const STATUS_TONE: Record<AgentStatus, string> = {
  pending: "border-white/10 bg-zinc-900/50",
  running: "border-amber-400/70 bg-amber-400/[0.08] shadow-[0_0_28px_rgba(245,165,36,0.15)]",
  done: "border-emerald-500/40 bg-emerald-500/[0.06]",
  error: "border-red-500/50 bg-red-500/[0.07]",
};

const SEQUENTIAL: AgentStep[] = ["spec", "bom"];
const PARALLEL: AgentStep[] = ["suppliers", "risk", "rfq"];

export function ProgressPanel({
  state,
  categories,
  validatedSteps = [],
}: {
  state: AnalysisState;
  categories: Category[];
  /** Pasos con doble validación IA activa en el backend (vacío sin IA o con LEADTIME_DOUBLE_VALIDATE=off). */
  validatedSteps?: AgentStep[];
}) {
  const total = categories.length || 9;
  const card = (step: AgentStep) => {
    const i = AGENT_STEPS.findIndex((a) => a.step === step);
    return (
      <StepCard
        key={step}
        index={i + 1}
        meta={AGENT_STEPS[i]}
        s={state.steps[step]}
        categories={categories}
        total={total}
        doubleValidated={validatedSteps.includes(step)}
      />
    );
  };

  return (
    <div>
      <p className="sr-only" aria-live="polite" aria-atomic="true">
        {AGENT_STEPS.map((a) => `${a.title}: ${STATUS_LABEL[state.steps[a.step].status]}`).join(". ")}
      </p>
      <div className="grid gap-4 lg:grid-cols-[2fr_3fr]">
        <Phase label="Primero, en orden">
          <div className="grid gap-3 sm:grid-cols-2">{SEQUENTIAL.map(card)}</div>
        </Phase>
        <Phase
          label="Después, a la vez para cada equipo"
          active={PARALLEL.some((p) => state.steps[p].status === "running")}
        >
          <div className="grid gap-3 sm:grid-cols-3">{PARALLEL.map(card)}</div>
        </Phase>
      </div>
      {validatedSteps.length > 0 && (
        <p className="mt-3 flex items-start gap-2 text-sm text-zinc-400">
          <ShieldCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-sky-300" />
          <span>
            <b className="font-semibold text-zinc-200">Doble validación:</b> en los pasos marcados, una segunda IA revisa el
            resultado antes de mostrarlo. Cantidades, fechas y niveles del semáforo siempre se calculan con reglas fijas.
          </span>
        </p>
      )}
    </div>
  );
}

function Phase({ label, active = false, children }: { label: string; active?: boolean; children: ReactNode }) {
  return (
    <div>
      <div className="mb-2 flex items-center gap-3 text-xs font-semibold uppercase tracking-wider">
        <span className={`shrink-0 ${active ? "text-amber-300" : "text-zinc-400"}`}>{label}</span>
        <span className="h-px flex-1 bg-white/10" aria-hidden />
      </div>
      {children}
    </div>
  );
}

function StepCard({
  index,
  meta,
  s,
  categories,
  total,
  doubleValidated,
}: {
  index: number;
  meta: (typeof AGENT_STEPS)[number];
  s: StepState;
  categories: Category[];
  total: number;
  doubleValidated: boolean;
}) {
  const doneCount = s.status === "done" ? total : s.done.length;
  const pct = meta.perCategory ? Math.round((doneCount / total) * 100) : s.status === "done" ? 100 : 0;
  return (
    <div
      title={s.message}
      className={`relative flex h-full flex-col overflow-hidden rounded-xl border p-4 transition-colors ${STATUS_TONE[s.status]}`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">Paso {index}</span>
        <span className="flex items-center gap-1.5">
          {doubleValidated && (
            <span
              className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-semibold text-sky-300 ring-1 ring-inset ring-sky-400/40"
              title="Doble validación: una segunda IA revisa este paso"
            >
              <ShieldCheckIcon className="h-3.5 w-3.5" />
              2×
            </span>
          )}
          <StatusIcon status={s.status} />
        </span>
      </div>
      <div className="mt-1.5 text-[17px] font-semibold leading-snug text-zinc-50">{meta.title}</div>
      <div className="mt-1 flex-1 text-sm leading-relaxed text-zinc-400">{meta.subtitle}</div>
      <div className="mt-3 flex items-center justify-between gap-2 text-sm">
        <span className={STATUS_TEXT[s.status]}>{STATUS_LABEL[s.status]}</span>
        {meta.perCategory && (
          <span className="text-zinc-300">
            <b className="font-mono">{doneCount}</b> de {total} equipos
          </span>
        )}
      </div>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/5">
        {meta.perCategory ? (
          <div
            className={`h-full rounded-full transition-all duration-500 ${s.status === "done" ? "bg-emerald-500" : "bg-amber-400"}`}
            style={{ width: `${pct}%` }}
          />
        ) : (
          <div
            className={`h-full rounded-full transition-all duration-700 ${
              s.status === "done" ? "w-full bg-emerald-500" : s.status === "running" ? "w-2/3 animate-pulse bg-amber-400" : "w-0"
            }`}
          />
        )}
      </div>
      {meta.perCategory && (
        <ul className="mt-2 flex flex-wrap gap-1" aria-label="Avance por equipo">
          {categories.map((c) => {
            const failed = s.errors.includes(c);
            const done = s.done.includes(c) || s.status === "done";
            const [cls, label] = failed
              ? done
                ? ["bg-orange-400", "se usó el cálculo de respaldo"]
                : ["bg-red-500", "con problemas"]
              : done
                ? ["bg-emerald-500", "listo"]
                : s.running.includes(c)
                  ? ["animate-pulse bg-amber-400", "trabajando"]
                  : ["bg-zinc-700", "en espera"];
            const text = `${CATEGORY_SHORT[c]}: ${label}`;
            return <li key={c} title={text} aria-label={text} className={`h-2 w-4 rounded-sm ${cls}`} />;
          })}
        </ul>
      )}
      <SourceLine s={s} doubleValidated={doubleValidated} />
    </div>
  );
}

function StatusIcon({ status }: { status: AgentStatus }) {
  if (status === "running") return <Spinner />;
  if (status === "done")
    return (
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400" aria-hidden>
        <CheckIcon />
      </span>
    );
  if (status === "error")
    return (
      <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5 text-red-400" aria-hidden>
        <path d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-.75 4.5a.75.75 0 0 1 1.5 0v4a.75.75 0 0 1-1.5 0v-4ZM10 14.5a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z" />
      </svg>
    );
  return <span className="h-3 w-3 rounded-full border-2 border-zinc-600" aria-hidden />;
}

/** Origen del resultado (IA, revisado por una segunda IA, o reglas), leído del `message` de cada evento. */
function SourceLine({ s, doubleValidated }: { s: StepState; doubleValidated: boolean }) {
  if (!s.llm && !s.fallback) return <div className="mt-2 h-4" />;
  const parts: { label: string; cls: string; title: string }[] = [];
  if (s.llm) parts.push({ label: "Con IA", cls: "text-sky-300", title: `Generado por el modelo de IA (${s.llm})` });
  if (doubleValidated && s.doubleValidated)
    parts.push({ label: "Revisado 2×", cls: "text-emerald-300", title: `Aprobado por la segunda IA (${s.doubleValidated})` });
  if (s.fallback)
    parts.push({
      label: "Con reglas",
      cls: "text-zinc-400",
      title: `Calculado con reglas fijas (${s.fallback})${s.fallbackReason ? `: ${s.fallbackReason}` : ""}`,
    });
  return (
    <div className="mt-2 flex h-4 items-center gap-2.5 text-xs">
      {parts.map((p) => (
        <span key={p.label} title={p.title} className={p.cls}>
          {p.label}
        </span>
      ))}
    </div>
  );
}
