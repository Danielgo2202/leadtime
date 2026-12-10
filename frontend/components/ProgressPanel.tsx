import { AGENT_STEPS, type AgentStatus, type AnalysisState, type StepState } from "@/lib/analysis";
import { CATEGORY_SHORT } from "@/lib/labels";
import type { Category } from "@/lib/types";
import { CheckIcon, Spinner } from "./ui";

const STATUS_LABEL: Record<AgentStatus, string> = {
  pending: "En espera",
  running: "Trabajando…",
  done: "Listo",
  error: "Con problemas",
};

export function ProgressPanel({ state, categories }: { state: AnalysisState; categories: Category[] }) {
  const total = categories.length || 9;
  return (
    <div className="grid grid-cols-5 gap-3">
      {AGENT_STEPS.map((a, i) => {
        const s = state.steps[a.step];
        const doneCount = s.status === "done" ? total : s.done.length;
        const pct = a.perCategory
          ? Math.round((doneCount / total) * 100)
          : s.status === "done"
            ? 100
            : 0;
        const tone =
          s.status === "done"
            ? "border-emerald-500/40 bg-emerald-500/[0.06]"
            : s.status === "running"
              ? "border-amber-400/70 bg-amber-400/[0.08] shadow-[0_0_28px_rgba(245,165,36,0.15)]"
              : s.status === "error"
                ? "border-red-500/50 bg-red-500/[0.07]"
                : "border-white/10 bg-zinc-900/50 opacity-80";
        return (
          <div key={a.step} title={s.message} className={`relative flex flex-col overflow-hidden rounded-xl border p-4 transition-colors ${tone}`}>
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-500">Paso {i + 1}</span>
              <StatusIcon status={s.status} />
            </div>
            <div className="mt-1.5 text-[17px] font-semibold leading-snug text-zinc-50">{a.title}</div>
            <div className="mt-1 flex-1 text-sm leading-relaxed text-zinc-400">{a.subtitle}</div>
            <div className="mt-3 flex items-center justify-between text-sm">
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
                <span className="text-zinc-300">
                  <b className="font-mono">{doneCount}</b> de {total} equipos
                </span>
              )}
            </div>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/5">
              {a.perCategory ? (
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
                        ? "animate-pulse bg-amber-400"
                        : "bg-zinc-700";
                  const note = s.errors.includes(c) ? " (se usó el cálculo de respaldo)" : "";
                  return <span key={c} title={CATEGORY_SHORT[c] + note} className={`h-2 w-4 rounded-sm ${st}`} />;
                })}
              </div>
            )}
            <SourceLine s={s} />
          </div>
        );
      })}
    </div>
  );
}

function StatusIcon({ status }: { status: AgentStatus }) {
  if (status === "running") return <Spinner />;
  if (status === "done")
    return (
      <span className="flex h-6 w-6 items-center justify-center rounded-full bg-emerald-500/20 text-emerald-400" aria-label="Listo">
        <CheckIcon />
      </span>
    );
  if (status === "error")
    return (
      <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5 text-red-400" aria-label="Error">
        <path d="M10 2a8 8 0 1 0 0 16 8 8 0 0 0 0-16Zm-.75 4.5a.75.75 0 0 1 1.5 0v4a.75.75 0 0 1-1.5 0v-4ZM10 14.5a1 1 0 1 1 0-2 1 1 0 0 1 0 2Z" />
      </svg>
    );
  return <span className="h-3 w-3 rounded-full border-2 border-zinc-600" aria-label="En espera" />;
}

/** Origen del resultado (IA vs reglas), leído del `message` de cada evento. Discreto: es información técnica. */
function SourceLine({ s }: { s: StepState }) {
  if (!s.llm && !s.fallback) return <div className="mt-2 h-4" />;
  const parts: { label: string; cls: string; title: string }[] = [];
  if (s.llm) parts.push({ label: "Con IA", cls: "text-sky-300/80", title: `Generado por el modelo de IA (${s.llm})` });
  if (s.fallback)
    parts.push({
      label: "Con reglas",
      cls: "text-zinc-500",
      title: `Calculado con reglas fijas (${s.fallback})${s.fallbackReason ? `: ${s.fallbackReason}` : ""}`,
    });
  return (
    <div className="mt-2 flex h-4 items-center gap-2 text-xs">
      {parts.map((p) => (
        <span key={p.label} title={p.title} className={p.cls}>
          {p.label}
        </span>
      ))}
    </div>
  );
}
