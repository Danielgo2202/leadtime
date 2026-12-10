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
    <Panel className="p-5">
      <label htmlFor="project-text" className="mb-2 block text-sm font-medium text-zinc-300">
        Describe tu proyecto de data center
      </label>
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
        className={`w-full resize-none rounded-md border bg-black/40 px-4 py-3 text-[15px] leading-relaxed text-zinc-100 placeholder:text-zinc-600 focus:border-amber-400/60 focus:outline-none focus:ring-2 focus:ring-amber-400/20 disabled:opacity-60 ${
          tooLong ? "border-red-500/60" : "border-white/10"
        }`}
      />
      <div className={`mt-1 text-right font-mono text-[11px] ${tooLong ? "text-red-400" : "text-zinc-600"}`}>
        {tooLong && "Demasiado largo · "}
        {textLength.toLocaleString("es-MX")} / {maxChars.toLocaleString("es-MX")}
      </div>
      <div className="mt-1 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-medium uppercase tracking-wider text-zinc-500">Escenarios demo</span>
          {scenarios.map((s) => {
            const active = selectedScenario === s.id;
            return (
              <button
                key={s.id}
                type="button"
                disabled={running}
                onClick={() => onSelectScenario(s)}
                className={`rounded-full border px-3 py-1.5 text-sm transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  active
                    ? "border-amber-400/70 bg-amber-400/15 text-amber-200"
                    : "border-white/10 bg-white/[0.03] text-zinc-300 hover:border-amber-400/40 hover:text-zinc-100"
                }`}
              >
                {s.label}
              </button>
            );
          })}
          {scenarios.length === 0 && <span className="text-sm text-zinc-600">Cargando…</span>}
        </div>
        {running ? (
          <button
            type="button"
            onClick={onCancel}
            className="inline-flex items-center gap-2 rounded-md border border-white/15 px-5 py-2.5 text-sm font-semibold text-zinc-200 hover:bg-white/5"
          >
            <Spinner /> Cancelar
          </button>
        ) : (
          <button
            type="button"
            onClick={onAnalyze}
            disabled={!canAnalyze}
            className="inline-flex items-center gap-2 rounded-md bg-amber-400 px-6 py-2.5 text-sm font-bold uppercase tracking-wide text-zinc-950 shadow-[0_0_24px_rgba(245,165,36,0.25)] transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:bg-zinc-700 disabled:text-zinc-400 disabled:shadow-none"
          >
            Analizar
            <svg viewBox="0 0 20 20" fill="currentColor" className="h-4 w-4" aria-hidden>
              <path d="M3 10a.75.75 0 0 1 .75-.75h10.64l-4.2-4.2a.75.75 0 1 1 1.06-1.06l5.48 5.48a.75.75 0 0 1 0 1.06l-5.48 5.48a.75.75 0 1 1-1.06-1.06l4.2-4.2H3.75A.75.75 0 0 1 3 10Z" />
            </svg>
          </button>
        )}
      </div>
    </Panel>
  );
}
