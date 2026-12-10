import { RISK_LABEL, RISK_STYLE } from "@/lib/labels";
import type { RiskItem, RiskLevel } from "@/lib/types";
import { RiskIcon } from "./ui";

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
    <div className={`animate-fade-up rounded-lg border bg-gradient-to-br to-transparent p-5 sm:p-6 ${accent}`}>
      <div className="flex flex-col gap-5 lg:flex-row lg:items-start lg:gap-6">
        <div className="min-w-0 flex-1">
          <div className="mb-2 text-xs font-semibold uppercase tracking-[0.2em] text-amber-400">Resumen ejecutivo</div>
          <p className="text-lg font-medium leading-snug text-zinc-50 sm:text-[1.35rem]">{summary}</p>
        </div>
        <div className="grid shrink-0 grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2">
          {(Object.keys(counts) as RiskLevel[]).map((lvl) => (
            <div key={lvl} className="min-w-[6.25rem] rounded-md border border-white/[0.08] bg-black/35 px-3 py-2">
              <div className={`flex items-center gap-1.5 ${RISK_STYLE[lvl].text}`}>
                <RiskIcon level={lvl} className="h-3.5 w-3.5 shrink-0" />
                <span className="text-[11px] font-medium uppercase tracking-wider text-zinc-300">{RISK_LABEL[lvl]}</span>
              </div>
              <div className={`mt-0.5 font-mono text-2xl font-bold tabular-nums ${counts[lvl] ? RISK_STYLE[lvl].text : "text-zinc-600"}`}>
                {counts[lvl]}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
