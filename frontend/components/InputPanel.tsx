"use client";

import type { Scenario } from "@/lib/types";
import { Panel, Spinner } from "./ui";

export function InputPanel({
  text,
  onTextChange,
  scenarios,
  selectedScenario,
  onSelectScenario,
  onAnalyze,
  onCancel,
  running,
  textLength,
  maxChars,
}: {
  text: string;
  onTextChange: (t: string) => void;
  scenarios: Scenario[];
  selectedScenario: string | null;
  onSelectScenario: (s: Scenario) => void;
  onAnalyze: () => void;
  onCancel: () => void;
  running: boolean;
  textLength: number;
  maxChars: number;
}) {
  const tooLong = textLength > maxChars;
  const canAnalyze = textLength > 0 && !tooLong;
  return (
    <Panel className="p-4 sm:p-5">
      <div className="mb-2 flex items-baseline justify-between gap-2">
        <label htmlFor="project-text" className="block text-sm font-medium text-zinc-200">
          Describe tu proyecto de data center
        </label>
        <span className="hidden font-mono text-[11px] text-zinc-500 sm:inline">
          Ctrl/⌘ + Enter para analizar
        </span>
      </div>
      <textarea
        id="project-text"
        value={text}
        onChange={(e) => onTextChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && (e.metaKey || e.ctrlKey) && !running && canAnalyze) onAnalyze();
        }}
        rows={3}
        disabled={running}
        placeholder="Ej: 100 MW IT en Dallas, Texas, enfriamiento líquido, energizar en Q4 2027, redundancia N+1"
        aria-invalid={tooLong}
        className={`w-full resize-none rounded-md border bg-black/40 px-4 py-3 text-[15px] leading-relaxed text-zinc-100 placeholder:text-zinc-500 transition-[border-color,box-shadow] duration-150 focus-visible:border-amber-400/70 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400/40 disabled:opacity-60 motion-reduce:transition-none ${
          tooLong ? "border-red-500/60" : "border-white/10"
        }`}
      />
      <div className={`mt-1.5 text-right font-mono text-[11px] tabular-nums ${tooLong ? "text-red-400" : "text-zinc-500"}`}>
        {tooLong && "Demasiado largo · "}
        {textLength.toLocaleString("es-MX")} / {maxChars.toLocaleString("es-MX")}
      </div>
      <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-medium uppercase tracking-wider text-zinc-400">Escenarios demo</span>
          {scenarios.map((s) => {
            const active = selectedScenario === s.id;
            return (
              <button
                key={s.id}
                type="button"
                disabled={running}
                onClick={() => onSelectScenario(s)}
                className={`min-h-[36px] rounded-full border px-3 py-1.5 text-sm transition-[border-color,background-color,color,transform] duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none ${
                  active
                    ? "border-amber-400/70 bg-amber-400/15 text-amber-200"
                    : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-amber-400/40 hover:text-zinc-100"
                }`}
              >
                {s.label}
              </button>
            );
          })}
          {scenarios.length === 0 && <span className="text-sm text-zinc-500">Cargando…</span>}
        </div>
        {running ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md border border-white/15 bg-white/[0.03] px-5 py-2.5 text-sm font-semibold text-zinc-200 transition-[border-color,background-color,transform] duration-150 ease-out hover:border-white/25 hover:bg-white/[0.07] active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 motion-reduce:transition-none"
          >
            <Spinner /> Cancelar
          </button>
        ) : (
          <button
            type="button"
            onClick={onAnalyze}
            disabled={!canAnalyze}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-md bg-[#f5a524] px-6 py-2.5 text-sm font-bold uppercase tracking-wide text-zinc-950 shadow-[0_0_24px_rgba(245,165,36,0.22)] transition-[background-color,transform,opacity] duration-150 ease-out hover:bg-amber-300 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-300 focus-visible:ring-offset-2 focus-visible:ring-offset-[#0a0c0f] disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-zinc-400 disabled:shadow-none motion-reduce:transition-none"
          >
            Analizar
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden="true">
              <path d="M3 10a.75.75 0 0 1 .75-.75h10.64l-4.2-4.2a.75.75 0 1 1 1.06-1.06l5.48 5.48a.75.75 0 0 1 0 1.06l-5.48 5.48a.75.75 0 1 1-1.06-1.06l4.2-4.2H3.75A.75.75 0 0 1 3 10Z" />
            </svg>
          </button>
        )}
      </div>
    </Panel>
  );
}
