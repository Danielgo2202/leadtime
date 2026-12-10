import { CATEGORY_SHORT, RISK_HELP, RISK_LABEL, RISK_STYLE } from "@/lib/labels";
import type { RiskItem, RiskLevel } from "@/lib/types";

/** Mismo orden, textos y colores que la leyenda del semáforo (RiskLegend) y la tabla. */
const LEVELS: RiskLevel[] = ["critical", "high", "medium", "low"];

/** Fondo/borde de cada tarjeta, alineado con RISK_STYLE (rojo, ámbar, cian, verde: docs/brand-guidelines.md). */
const CARD_TONE: Record<RiskLevel, string> = {
  critical: "border-red-500/60 bg-red-500/[0.10]",
  high: "border-amber-500/60 bg-amber-500/[0.08]",
  medium: "border-sky-400/50 bg-sky-400/[0.06]",
  low: "border-green-500/50 bg-green-500/[0.06]",
};

/** Resumen en lenguaje llano: 4 tarjetas (una por color del semáforo) + el resumen del analista. */
export function ExecutiveSummary({ summary, items }: { summary?: string; items: RiskItem[] }) {
  return (
    <div className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {LEVELS.map((level) => {
          const list = items.filter((i) => i.risk === level);
          const empty = list.length === 0;
          const style = RISK_STYLE[level];
          return (
            <div
              key={level}
              className={`animate-fade-up flex flex-col rounded-xl border p-4 ${empty ? "border-white/10 bg-zinc-900/50" : CARD_TONE[level]}`}
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <span className={`h-3 w-3 shrink-0 rounded-full ${empty ? "bg-zinc-600" : style.dot}`} />
                  <span className={`text-lg font-semibold leading-tight ${empty ? "text-zinc-400" : style.text}`}>
                    {RISK_LABEL[level]}
                  </span>
                </div>
                <div className={`font-mono text-5xl font-bold leading-none ${empty ? "text-zinc-700" : style.text}`}>
                  {list.length}
                </div>
              </div>
              <p className="mt-2 text-sm leading-snug text-zinc-400">{RISK_HELP[level]}</p>
              <div className="mt-3 text-sm text-zinc-500">{list.length === 1 ? "equipo" : "equipos"}</div>
              {!empty && (
                <ul className="mt-1 flex flex-wrap gap-1.5">
                  {list.map((i) => (
                    <li key={i.category} className="rounded-md bg-black/30 px-2 py-0.5 text-sm text-zinc-200">
                      {CATEGORY_SHORT[i.category]}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
      {summary && (
        <div className="animate-fade-up rounded-xl border border-amber-400/30 bg-gradient-to-br from-amber-400/[0.08] to-transparent p-6">
          <div className="mb-2 text-sm font-semibold uppercase tracking-[0.18em] text-amber-400">En pocas palabras</div>
          <p className="text-[1.4rem] font-medium leading-snug text-zinc-50">{summary}</p>
        </div>
      )}
    </div>
  );
}
