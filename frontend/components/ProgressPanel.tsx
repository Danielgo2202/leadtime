import { AGENT_STEPS, type AgentStatus, type AnalysisState, type StepState } from "@/lib/analysis";
import { CATEGORY_SHORT } from "@/lib/labels";
import type { Category } from "@/lib/types";
import { Spinner } from "./ui";

const STATUS_LABEL: Record<AgentStatus, string> = {
  pending: "Pendiente",
  running: "Corriendo",
  done: "Listo",
  error: "Error",
};

export function ProgressPanel({ state, categories }: { state: AnalysisState; categories: Category[] }) {
  const total = categories.length || 9;
  return (
    <div className="grid grid-cols-5 gap-3">
      {AGENT_STEPS.map((a, i) => {
        const s = state.steps[a.step];
        const doneCount = s.done.length;
        const pct = a.perCategory
          ? s.status === "done"
            ? 100
            : Math.round((doneCount / total) * 100)
          : s.status === "done"
            ? 100
            : 0;
        const tone =
          s.status === "done"
            ? "border-emerald-500/40 bg-emerald-500/[0.06]"
            : s.status === "running"
              ? "border-amber-400/60 bg-amber-400/[0.07] shadow-[0_0_24px_rgba(245,165,36,0.12)]"
              : s.status === "error"
                ? "border-red-500/50 bg-red-500/[0.07]"
                : "border-white/10 bg-zinc-900/50";
        return (
          <div
            key={a.step}
            title={s.message}
            className={`relative overflow-hidden rounded-lg border p-3.5 transition-colors ${tone}`}
          >
            <div className="flex items-center justify-between">
              <span className="font-mono text-[11px] text-zinc-500">AGENTE {i + 1}</span>
              <StatusIcon status={s.status} />
            </div>
            <div className="mt-1 text-base font-semibold text-zinc-100">{a.title}</div>
            <div className="text-xs text-zinc-500">{a.subtitle}</div>
            <div className="mt-2.5 flex items-center justify-between text-xs">
              <span
                className={
                  s.status === "done"
                    ? "text-emerald-400"
                    : s.status === "running"
                      ? "text-amber-300"
                      : s.status === "error"
                        ? "text-red-400"
                        : "text-zinc-600"
                }
              >
                {STATUS_LABEL[s.status]}
              </span>
              {a.perCategory && (
                <span className="font-mono text-zinc-400">
                  {s.status === "done" ? total : doneCount}/{total}
                </span>
              )}
            </div>
            {a.perCategory && (
              <>
                <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/5">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${s.status === "done" ? "bg-emerald-500" : "bg-amber-400"}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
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
                    const note = s.errors.includes(c) ? " (error → fallback)" : "";
                    return <span key={c} title={CATEGORY_SHORT[c] + note} className={`h-1.5 w-3.5 rounded-sm ${st}`} />;
                  })}
                </div>
              </>
            )}
            {!a.perCategory && (
              <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-white/5">
                <div
                  className={`h-full rounded-full transition-all duration-700 ${
                    s.status === "done" ? "w-full bg-emerald-500" : s.status === "running" ? "w-2/3 animate-pulse bg-amber-400" : "w-0"
                  }`}
                />
              </div>
            )}
            <SourceLine s={s} perCategory={a.perCategory} />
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

/** Origen del resultado (LLM vs reglas deterministas), leído del `message` de cada evento. */
function SourceLine({ s, perCategory }: { s: StepState; perCategory: boolean }) {
  if (!s.llm && !s.fallback) return <div className="mt-2 h-4" />;
  const reason = s.fallbackReason ? `Fallback determinista: ${s.fallbackReason}` : "Fallback determinista";
  const parts: { label: string; cls: string; title: string }[] = [];
  if (s.llm) parts.push({ label: perCategory ? `LLM ${s.llm}` : "LLM", cls: "text-sky-300/80", title: "Generado por el LLM" });
  if (s.fallback)
    parts.push({ label: perCategory ? `Reglas ${s.fallback}` : "Reglas", cls: "text-zinc-400", title: reason });
  return (
    <div className="mt-2 flex h-4 items-center gap-2 font-mono text-[10.5px] uppercase tracking-wider">
      {parts.map((p) => (
        <span key={p.label} title={p.title} className={p.cls}>
          {p.label}
        </span>
      ))}
    </div>
  );
}
