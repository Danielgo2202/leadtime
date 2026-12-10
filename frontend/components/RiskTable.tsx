"use client";

import { Fragment, useState } from "react";
import { formatDate, parseISODate, todayUTC, weeksBetween } from "@/lib/dates";
import { CATEGORY_LABEL, RISK_LABEL, RISK_ORDER, RISK_STYLE } from "@/lib/labels";
import type { BomItem, Category, RiskItem } from "@/lib/types";
import { Badge, Chevron, Panel } from "./ui";

export function RiskTable({
  items,
  bom,
  criticalPath,
}: {
  items: RiskItem[];
  bom: BomItem[];
  criticalPath: Category[];
}) {
  const [open, setOpen] = useState<Set<Category>>(new Set());
  const today = todayUTC();
  const sorted = [...items].sort(
    (a, b) => RISK_ORDER[a.risk] - RISK_ORDER[b.risk] || parseISODate(a.order_by) - parseISODate(b.order_by),
  );
  const toggle = (c: Category) =>
    setOpen((prev) => {
      const n = new Set(prev);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });
  const allOpen = open.size === items.length && items.length > 0;

  return (
    <Panel className="overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-white/10 bg-black/30 text-left text-[11px] uppercase tracking-wider text-zinc-500">
            <th className="w-8 py-2.5 pl-4" />
            <th className="py-2.5 pr-3 font-medium">Equipo</th>
            <th className="py-2.5 pr-3 text-right font-medium">Cant.</th>
            <th className="py-2.5 pr-3 font-medium">Rating</th>
            <th className="py-2.5 pr-3 text-right font-medium">Lead time</th>
            <th className="py-2.5 pr-3 text-right font-medium">Buffer</th>
            <th className="py-2.5 pr-3 font-medium">Pedir antes de</th>
            <th className="py-2.5 pr-3 font-medium">Riesgo</th>
            <th className="py-2.5 pr-4 text-right font-medium">
              <button
                type="button"
                onClick={() => setOpen(allOpen ? new Set() : new Set(items.map((i) => i.category)))}
                className="text-[11px] uppercase tracking-wider text-amber-400/80 hover:text-amber-300"
              >
                {allOpen ? "Contraer" : "Expandir"}
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((r) => {
            const b = bom.find((x) => x.category === r.category);
            const isOpen = open.has(r.category);
            const onCp = criticalPath.includes(r.category);
            const deltaW = weeksBetween(today, parseISODate(r.order_by));
            const st = RISK_STYLE[r.risk];
            return (
              <Fragment key={r.category}>
                <tr
                  onClick={() => toggle(r.category)}
                  className={`cursor-pointer border-b border-white/5 transition hover:bg-white/[0.03] ${
                    onCp ? "bg-amber-400/[0.04]" : ""
                  }`}
                >
                  <td className={`py-3 pl-4 ${onCp ? "border-l-2 border-amber-400" : "border-l-2 border-transparent"}`}>
                    <span className={`block h-3 w-3 rounded-full ${st.dot}`} />
                  </td>
                  <td className="py-3 pr-3">
                    <div className="font-medium text-zinc-100">{CATEGORY_LABEL[r.category]}</div>
                    {onCp && (
                      <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                        Ruta crítica
                      </div>
                    )}
                  </td>
                  <td className="py-3 pr-3 text-right font-mono text-zinc-200">{b?.quantity ?? "—"}</td>
                  <td className="max-w-[220px] py-3 pr-3 text-zinc-400">{b?.rating ?? "—"}</td>
                  <td className="whitespace-nowrap py-3 pr-3 text-right font-mono text-zinc-200">
                    {r.lead_time_weeks_low}–{r.lead_time_weeks_high} <span className="text-zinc-500">sem</span>
                  </td>
                  <td className="whitespace-nowrap py-3 pr-3 text-right font-mono text-zinc-400">
                    +{r.install_buffer_weeks} <span className="text-zinc-600">sem</span>
                  </td>
                  <td className="whitespace-nowrap py-3 pr-3">
                    <div className={`font-mono font-semibold ${st.text}`}>{formatDate(r.order_by)}</div>
                    <div className="text-xs text-zinc-500">
                      {deltaW < 0 ? `vencida hace ${-deltaW} sem` : deltaW === 0 ? "esta semana" : `en ${deltaW} sem`}
                    </div>
                  </td>
                  <td className="py-3 pr-3">
                    <Badge className={st.badge}>{RISK_LABEL[r.risk]}</Badge>
                  </td>
                  <td className="py-3 pr-4 text-right">
                    <span className="inline-flex justify-end">
                      <Chevron open={isOpen} />
                    </span>
                  </td>
                </tr>
                {isOpen && (
                  <tr className="border-b border-white/5 bg-black/30">
                    <td />
                    <td colSpan={8} className="py-4 pr-6">
                      <div className="grid grid-cols-[1.3fr_1fr] gap-6">
                        <div>
                          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                            Explicación
                          </div>
                          <p className="leading-relaxed text-zinc-300">{r.explanation}</p>
                          {b?.sizing_rationale && (
                            <p className="mt-2 font-mono text-xs text-zinc-500">Dimensionamiento: {b.sizing_rationale}</p>
                          )}
                        </div>
                        <div>
                          <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-500">
                            Mitigaciones
                          </div>
                          <ul className="space-y-1.5">
                            {r.mitigations.map((m, i) => (
                              <li key={i} className="flex gap-2 text-zinc-300">
                                <span className="mt-0.5 font-mono text-xs text-amber-400">{String(i + 1).padStart(2, "0")}</span>
                                <span>{m}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            );
          })}
        </tbody>
      </table>
    </Panel>
  );
}
