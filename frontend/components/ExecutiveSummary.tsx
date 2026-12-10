import { RISK_LABEL, RISK_STYLE } from "@/lib/labels";
import type { RiskItem, RiskLevel } from "@/lib/types";

export function ExecutiveSummary({ summary, items }: { summary: string; items: RiskItem[] }) {
  const counts: Record<RiskLevel, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  items.forEach((i) => counts[i.risk]++);
  const worst: RiskLevel = counts.critical ? "critical" : counts.high ? "high" : counts.medium ? "medium" : "low";
  const accent =
    worst === "critical"
      ? "border-red-500/50 from-red-500/[0.12]"
      : worst === "high"
        ? "border-orange-500/50 from-orange-500/[0.10]"
        : "border-amber-400/40 from-amber-400/[0.08]";
  return (
    <div className={`animate-fade-up rounded-lg border bg-gradient-to-br to-transparent p-6 ${accent}`}>
      <div className="flex items-start gap-6">
        <div className="min-w-0 flex-1">
          <div className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">Resumen ejecutivo</div>
          <p className="text-[1.35rem] font-medium leading-snug text-zinc-50">{summary}</p>
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-2">
          {(Object.keys(counts) as RiskLevel[]).map((lvl) => (
            <div key={lvl} className="w-24 rounded-md border border-white/10 bg-black/30 px-3 py-2">
              <div className="flex items-center gap-1.5">
                <span className={`h-2 w-2 rounded-full ${RISK_STYLE[lvl].dot}`} />
                <span className="text-[11px] uppercase tracking-wider text-zinc-400">{RISK_LABEL[lvl]}</span>
              </div>
              <div className={`mt-0.5 font-mono text-2xl font-bold ${counts[lvl] ? RISK_STYLE[lvl].text : "text-zinc-700"}`}>
                {counts[lvl]}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
