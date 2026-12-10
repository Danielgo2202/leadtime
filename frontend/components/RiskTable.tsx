"use client";

import { Fragment, useState } from "react";
import { formatDate, parseISODate, todayUTC, weeksBetween } from "@/lib/dates";
import { CATEGORY_LABEL, RISK_LABEL, RISK_ORDER, RISK_STYLE } from "@/lib/labels";
import type { BomItem, Category, RiskItem } from "@/lib/types";
import { Badge, Chevron, Panel, RiskFilterBar, RiskIcon, type RiskFilter } from "./ui";

export function RiskTable({
  items,
  bom,
  criticalPath,
  filter: controlledFilter,
  onFilterChange,
}: {
  items: RiskItem[];
  bom: BomItem[];
  criticalPath: Category[];
  filter?: RiskFilter;
  onFilterChange?: (next: RiskFilter) => void;
}) {
  const [open, setOpen] = useState<Set<Category>>(new Set());
  const [localFilter, setLocalFilter] = useState<RiskFilter>("all");
  const filter = controlledFilter ?? localFilter;
  const setFilter = onFilterChange ?? setLocalFilter;

  const today = todayUTC();
  const sorted = [...items]
    .filter((item) => filter === "all" || item.risk === filter)
    .sort((a, b) => RISK_ORDER[a.risk] - RISK_ORDER[b.risk] || parseISODate(a.order_by) - parseISODate(b.order_by));

  const toggle = (c: Category) =>
    setOpen((prev) => {
      const n = new Set(prev);
      if (n.has(c)) n.delete(c);
      else n.add(c);
      return n;
    });
  const allOpen = sorted.length > 0 && sorted.every((i) => open.has(i.category));

  return (
    <Panel className="overflow-hidden">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] bg-black/25 px-4 py-2.5">
        <RiskFilterBar items={items} value={filter} onChange={setFilter} />
        <button
          type="button"
          onClick={() => setOpen(allOpen ? new Set() : new Set(sorted.map((i) => i.category)))}
          disabled={sorted.length === 0}
          className="rounded px-2 py-1 text-[11px] font-semibold uppercase tracking-wider text-amber-400/90 transition-colors hover:text-amber-300 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 disabled:opacity-40 motion-reduce:transition-none"
        >
          {allOpen ? "Contraer todo" : "Expandir todo"}
        </button>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[760px] text-sm">
          <thead>
            <tr className="border-b border-white/[0.08] bg-black/30 text-left text-[11px] uppercase tracking-wider text-zinc-400">
              <th className="w-10 py-2.5 pl-4" aria-label="Semáforo" />
              <th className="py-2.5 pr-3 font-medium">Equipo</th>
              <th className="py-2.5 pr-3 text-right font-medium">Cant.</th>
              <th className="py-2.5 pr-3 font-medium">Rating</th>
              <th className="py-2.5 pr-3 text-right font-medium">Lead time</th>
              <th className="py-2.5 pr-3 text-right font-medium">Buffer</th>
              <th className="py-2.5 pr-3 font-medium">Pedir antes de</th>
              <th className="py-2.5 pr-3 font-medium">Riesgo</th>
              <th className="w-12 py-2.5 pr-4 text-right font-medium" aria-label="Detalle" />
            </tr>
          </thead>
          <tbody>
            {sorted.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-8 text-center text-sm text-zinc-400">
                  No hay equipos con nivel de riesgo <span className="font-semibold text-zinc-200">{filter === "all" ? "" : RISK_LABEL[filter]}</span>.{" "}
                  <button
                    type="button"
                    onClick={() => setFilter("all")}
                    className="ml-1 font-medium text-amber-400 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                  >
                    Ver todos
                  </button>
                </td>
              </tr>
            ) : (
              sorted.map((r) => {
                const b = bom.find((x) => x.category === r.category);
                const isOpen = open.has(r.category);
                const onCp = criticalPath.includes(r.category);
                const deltaW = weeksBetween(today, parseISODate(r.order_by));
                const st = RISK_STYLE[r.risk];
                return (
                  <Fragment key={r.category}>
                    <tr
                      onClick={() => toggle(r.category)}
                      className={`cursor-pointer border-b border-white/5 transition-colors duration-150 hover:bg-white/[0.03] motion-reduce:transition-none ${
                        onCp ? "bg-amber-400/[0.04]" : ""
                      }`}
                    >
                      <td className={`py-3 pl-4 ${onCp ? "border-l-2 border-amber-400" : "border-l-2 border-transparent"}`}>
                        <span className={`inline-flex items-center ${st.text}`} title={`Riesgo ${RISK_LABEL[r.risk]}`}>
                          <RiskIcon level={r.risk} className="h-4 w-4" />
                        </span>
                      </td>
                      <td className="py-3 pr-3">
                        <div className="font-medium text-zinc-100">{CATEGORY_LABEL[r.category]}</div>
                        {onCp && (
                          <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-wider text-amber-400">
                            Ruta crítica
                          </div>
                        )}
                      </td>
                      <td className="py-3 pr-3 text-right font-mono tabular-nums text-zinc-200">{b?.quantity ?? "—"}</td>
                      <td className="max-w-[220px] py-3 pr-3 text-zinc-300">{b?.rating ?? "—"}</td>
                      <td className="whitespace-nowrap py-3 pr-3 text-right font-mono tabular-nums text-zinc-200">
                        {r.lead_time_weeks_low}–{r.lead_time_weeks_high} <span className="text-zinc-500">sem</span>
                      </td>
                      <td className="whitespace-nowrap py-3 pr-3 text-right font-mono tabular-nums text-zinc-400">
                        +{r.install_buffer_weeks} <span className="text-zinc-500">sem</span>
                      </td>
                      <td className="whitespace-nowrap py-3 pr-3">
                        <div className={`font-mono font-semibold tabular-nums ${st.text}`}>{formatDate(r.order_by)}</div>
                        <div className="font-mono text-xs tabular-nums text-zinc-400">
                          {deltaW < 0 ? `vencida hace ${-deltaW} sem` : deltaW === 0 ? "esta semana" : `en ${deltaW} sem`}
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <Badge className={st.badge}>
                          <RiskIcon level={r.risk} className="h-3 w-3" />
                          {RISK_LABEL[r.risk]}
                        </Badge>
                      </td>
                      <td className="py-3 pr-4 text-right">
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggle(r.category);
                          }}
                          aria-expanded={isOpen}
                          aria-label={`${isOpen ? "Contraer" : "Expandir"} detalle de ${CATEGORY_LABEL[r.category]}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded hover:bg-white/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                        >
                          <Chevron open={isOpen} />
                        </button>
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="border-b border-white/5 bg-black/30">
                        <td />
                        <td colSpan={8} className="py-4 pr-6">
                          <div className="grid grid-cols-1 gap-6 md:grid-cols-[1.3fr_1fr]">
                            <div>
                              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                                Explicación
                              </div>
                              <p className="leading-relaxed text-zinc-300">{r.explanation}</p>
                              {b?.sizing_rationale && (
                                <p className="mt-2 font-mono text-xs text-zinc-400">Dimensionamiento: {b.sizing_rationale}</p>
                              )}
                            </div>
                            <div>
                              <div className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                                Mitigaciones
                              </div>
                              <ul className="space-y-1.5">
                                {r.mitigations.map((m, i) => (
                                  <li key={i} className="flex gap-2 text-zinc-300">
                                    <span className="mt-0.5 font-mono text-xs tabular-nums text-amber-400">
                                      {String(i + 1).padStart(2, "0")}
                                    </span>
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
              })
            )}
          </tbody>
        </table>
      </div>
    </Panel>
  );
}
