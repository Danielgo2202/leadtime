import { AGENT_STEPS, type AgentStatus, type AgentStep, type AnalysisState, type StepState } from "@/lib/analysis";
import { CATEGORY_SHORT } from "@/lib/labels";
import type { Category } from "@/lib/types";
import { Spinner } from "./ui";

const STATUS_LABEL: Record<AgentStatus, string> = {
  pending: "Pendiente",
  running: "En curso",
  done: "Listo",
  error: "Error",
};

const CRITICAL_DOUBLE_VALIDATE_STEPS = new Set<AgentStep>(["spec", "risk", "rfq"]);

export function ProgressPanel({
  state,
  categories,
  doubleValidateEnabled = false,
}: {
  state: AnalysisState;
  categories: Category[];
  doubleValidateEnabled?: boolean;
}) {
  const total = categories.length || 9;
  const sequential = AGENT_STEPS.slice(0, 2);
  const parallel = AGENT_STEPS.slice(2);

  return (
    <div aria-live="polite" className="flex flex-col gap-3 lg:flex-row lg:items-stretch">
      {/* Fase 1 & 2: Spec → BOM */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:flex lg:items-stretch">
        {sequential.map((a, idx) => (
          <div key={a.step} className="flex items-stretch gap-2 lg:w-48">
            <StepCard
              stepMeta={a}
              index={idx + 1}
              s={state.steps[a.step]}
              categories={categories}
              total={total}
              doubleValidateEnabled={doubleValidateEnabled}
              className="flex-1"
            />
            <StepConnector />
          </div>
        ))}
      </div>

      {/* Fase 3: Proveedores / Riesgo / RFQs en paralelo */}
      <div className="flex-1 rounded-lg border border-white/[0.08] bg-[#11141a]/60 p-2.5">
        <div className="mb-2 flex items-center justify-between px-1">
          <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-amber-400/90">
            Fase paralela por categoría
          </span>
          <span className="font-mono text-[10.5px] tabular-nums text-zinc-500">
            {total} categorías
          </span>
        </div>
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
          {parallel.map((a, idx) => (
            <StepCard
              key={a.step}
              stepMeta={a}
              index={idx + 3}
              s={state.steps[a.step]}
              categories={categories}
              total={total}
              doubleValidateEnabled={doubleValidateEnabled}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function StepConnector() {
  return (
    <div className="hidden items-center justify-center text-zinc-600 lg:flex" aria-hidden="true">
      <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4">
        <path
          fillRule="evenodd"
          d="M7.21 14.77a.75.75 0 0 1 .02-1.06L11.168 10 7.23 6.29a.75.75 0 1 1 1.04-1.08l4.5 4.25a.75.75 0 0 1 0 1.08l-4.5 4.25a.75.75 0 0 1-1.06-.02Z"
          clipRule="evenodd"
        />
      </svg>
    </div>
  );
}

function StepCard({
  stepMeta: a,
  index,
  s,
  categories,
  total,
  doubleValidateEnabled,
  className = "",
}: {
  stepMeta: (typeof AGENT_STEPS)[number];
  index: number;
  s: StepState;
  categories: Category[];
  total: number;
  doubleValidateEnabled: boolean;
  className?: string;
}) {
  const doneCount = s.done.length;
  const ratio = a.perCategory
    ? s.status === "done"
      ? 1
      : Math.min(1, doneCount / total)
    : s.status === "done"
      ? 1
      : s.status === "running"
        ? 0.65
        : 0;

  const tone =
    s.status === "done"
      ? "border-emerald-500/40 bg-emerald-500/[0.06]"
      : s.status === "running"
        ? "border-amber-400/60 bg-amber-400/[0.07] shadow-[0_0_24px_rgba(245,165,36,0.12)]"
        : s.status === "error"
          ? "border-red-500/50 bg-red-500/[0.07]"
          : "border-white/[0.08] bg-[#11141a]/90";

  return (
    <div
      title={s.message}
      className={`relative flex flex-col justify-between overflow-hidden rounded-lg border p-3.5 transition-colors duration-200 motion-reduce:transition-none ${tone} ${className}`}
    >
      <div>
        <div className="flex items-center justify-between">
          <span className="font-mono text-[11px] tabular-nums text-zinc-400">AGENTE {index}</span>
          <StatusIcon status={s.status} />
        </div>
        <div className="mt-1 text-base font-semibold text-zinc-100">{a.title}</div>
        <div className="text-xs text-zinc-400">{a.subtitle}</div>
      </div>

      <div className="mt-2.5">
        <div className="flex items-center justify-between text-xs">
          <span
            className={
              s.status === "done"
                ? "font-medium text-emerald-400"
                : s.status === "running"
                  ? "font-medium text-amber-300"
                  : s.status === "error"
                    ? "font-medium text-red-400"
                    : "text-zinc-500"
            }
          >
            {STATUS_LABEL[s.status]}
          </span>
          {a.perCategory && (
            <span className="font-mono tabular-nums text-zinc-400">
              {s.status === "done" ? total : doneCount}/{total}
            </span>
          )}
        </div>

        <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/5">
          <div
            className={`h-full w-full origin-left rounded-full transition-transform duration-300 ease-out motion-reduce:transition-none ${
              s.status === "done"
                ? "bg-emerald-500"
                : s.status === "running"
                  ? "bg-amber-400"
                  : "bg-transparent"
            }`}
            style={{ transform: `scaleX(${ratio})` }}
          />
        </div>

        {a.perCategory && (
          <div className="mt-2 flex flex-wrap gap-1">
            {categories.map((c) => {
              const st = s.errors.includes(c)
                ? s.done.includes(c)
                  ? "bg-orange-400"
                  : "bg-red-500"
                : s.done.includes(c) || s.status === "done"
                  ? "bg-emerald-500"
                  : s.running.includes(c)
                    ? "animate-pulse bg-amber-400 motion-reduce:animate-none"
                    : "bg-zinc-700";
              const note = s.errors.includes(c) ? " (error → fallback)" : "";
              return <span key={c} title={CATEGORY_SHORT[c] + note} className={`h-1.5 w-3.5 rounded-sm ${st}`} />;
            })}
          </div>
        )}

        <SourceLine
          s={s}
          perCategory={a.perCategory}
          isDoubleValidated={s.doubleValidated > 0 || (doubleValidateEnabled && CRITICAL_DOUBLE_VALIDATE_STEPS.has(a.step))}
        />
      </div>
    </div>
  );
}

function StatusIcon({ status }: { status: AgentStatus }) {
  if (status === "running") return <Spinner />;
  if (status === "done")
    return (
      <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 text-emerald-400" aria-label="Listo">
        <path
          fillRule="evenodd"
          d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 9.7a1 1 0 1 1 1.4-1.4l3.8 3.8 6.8-6.8a1 1 0 0 1 1.4 0Z"
          clipRule="evenodd"
        />
      </svg>
    );
  if (status === "error")
    return (
      <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4 text-red-400" aria-label="Error">
        <path d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-.75 4.5a.75.75 0 0 1 1.5 0v4a.75.75 0 0 1-1.5 0v-4ZM10 14.5a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z" />
      </svg>
    );
  return <span className="h-2.5 w-2.5 rounded-full border border-zinc-600" aria-label="Pendiente" />;
}

/** Origen del resultado (LLM / Doble Validación vs Fallback determinista). */
function SourceLine({
  s,
  perCategory,
  isDoubleValidated,
}: {
  s: StepState;
  perCategory: boolean;
  isDoubleValidated: boolean;
}) {
  if (!s.llm && !s.fallback) return <div className="mt-2 h-4" />;
  const reason = s.fallbackReason ? `Fallback determinista: ${s.fallbackReason}` : "Fallback determinista";
  const parts: { label: string; cls: string; title: string }[] = [];
  if (s.llm) {
    const dvSuffix = isDoubleValidated ? " · Doble Validación" : "";
    parts.push({
      label: perCategory ? `LLM ${s.llm}${dvSuffix}` : `LLM${dvSuffix}`,
      cls: isDoubleValidated ? "text-amber-300/90" : "text-sky-300/90",
      title: isDoubleValidated ? "Generado por LLM con Doble Validación IA" : "Generado por el LLM",
    });
  }
  if (s.fallback) {
    parts.push({
      label: perCategory ? `Fallback ${s.fallback}` : "Fallback determinista",
      cls: "text-zinc-400",
      title: reason,
    });
  }
  return (
    <div className="mt-2 flex min-h-[1rem] flex-wrap items-center gap-x-2 gap-y-0.5 font-mono text-[10px] uppercase tracking-wider tabular-nums">
      {parts.map((p) => (
        <span key={p.label} title={p.title} className={p.cls}>
          {p.label}
        </span>
      ))}
    </div>
  );
}
