"use client";

import { Fragment, useState } from "react";
import { formatDate, parseISODate, weeksBetween } from "@/lib/dates";
import { CATEGORY_LABEL, CATEGORY_PURPOSE, RISK_HELP, RISK_LABEL, RISK_ORDER, RISK_STYLE } from "@/lib/labels";
import type { BomItem, Category, RiskItem, RiskLevel } from "@/lib/types";
import { useToday } from "@/lib/useToday";
import { Badge, Chevron, Panel } from "./ui";

const LEVELS: RiskLevel[] = ["critical", "high", "medium", "low"];

/** Semanas → "≈ N meses" para lectores no técnicos. */
export function weeksToMonths(w: number): string {
  const m = Math.round(w / 4.345);
  return `${m} ${m === 1 ? "mes" : "meses"}`;
}

export function RiskLegend() {
  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {LEVELS.map((l) => (
        <div key={l} className="flex gap-3 rounded-lg border border-white/10 bg-black/20 px-3.5 py-3">
          <span className={`mt-1 h-3.5 w-3.5 shrink-0 rounded-full ${RISK_STYLE[l].dot}`} aria-hidden />
          <div>
            <div className={`text-[15px] font-semibold ${RISK_STYLE[l].text}`}>{RISK_LABEL[l]}</div>
            <p className="text-sm leading-snug text-zinc-400">{RISK_HELP[l]}</p>
          </div>
        </div>
      ))}
    </div>
  );
}

export function RiskTable({
  items,
  bom,
  criticalPath,
  filtered = false,
}: {
  /** Equipos a mostrar (ya filtrados por nivel del semáforo). */
  items: RiskItem[];
  bom: BomItem[];
  criticalPath: Category[];
  /** Hay un filtro activo (cambia el mensaje cuando no queda ningún equipo). */
  filtered?: boolean;
}) {
  const [open, setOpen] = useState<Set<Category>>(new Set());
  const today = useToday();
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
  const allOpen = items.length > 0 && items.every((i) => open.has(i.category));

  return (
    <Panel className="overflow-hidden">
      <div className="overflow-x-auto">
      <table className="w-full min-w-[860px] text-[15px]">
        <caption className="sr-only">
          Equipos ordenados por urgencia. Usa el botón de cada equipo para ver por qué tiene ese nivel y qué puedes hacer.
        </caption>
        <thead>
          <tr className="border-b border-white/10 bg-black/30 text-left text-sm text-zinc-400">
            <th scope="col" className="w-10 py-3 pl-5">
              <span className="sr-only">Semáforo</span>
            </th>
            <th scope="col" className="py-3 pr-4 font-medium">Equipo y para qué sirve</th>
            <th className="py-3 pr-4 text-right font-medium">Cantidad</th>
            <th className="py-3 pr-4 font-medium">Tamaño de cada uno</th>
            <th className="py-3 pr-4 font-medium">Tarda en llegar</th>
            <th className="py-3 pr-4 font-medium">Pedir antes de</th>
            <th className="py-3 pr-5 text-right font-medium">
              <button
                type="button"
                onClick={() => setOpen(allOpen ? new Set() : new Set(items.map((i) => i.category)))}
                className="rounded text-sm text-amber-400/90 hover:text-amber-300"
              >
                {allOpen ? "Ocultar detalles" : "Ver todos los detalles"}
              </button>
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.length === 0 && (
            <tr>
              <td colSpan={7} className="px-5 py-10 text-center text-zinc-400">
                {filtered ? "Ningún equipo con los niveles seleccionados." : "Revisando equipos…"}
              </td>
            </tr>
          )}
          {sorted.map((r) => {
            const b = bom.find((x) => x.category === r.category);
            const isOpen = open.has(r.category);
            const onCp = criticalPath.includes(r.category);
            const deltaW = today !== null ? weeksBetween(today, parseISODate(r.order_by)) : null;
            const st = RISK_STYLE[r.risk];
            const detailId = `risk-detail-${r.category}`;
            return (
              <Fragment key={r.category}>
                <tr
                  onClick={() => toggle(r.category)}
                  className={`cursor-pointer border-b border-white/5 align-top transition hover:bg-white/[0.03] ${
                    onCp ? "bg-amber-400/[0.04]" : ""
                  }`}
                >
                  <td className={`py-4 pl-5 ${onCp ? "border-l-[3px] border-amber-400" : "border-l-[3px] border-transparent"}`}>
                    <span className={`mt-1 block h-4 w-4 rounded-full ${st.dot}`} title={RISK_LABEL[r.risk]} aria-hidden />
                  </td>
                  <td className="max-w-[360px] py-4 pr-4">
                    <button
                      type="button"
                      aria-expanded={isOpen}
                      aria-controls={detailId}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggle(r.category);
                      }}
                      className="rounded text-left text-[17px] font-semibold text-zinc-50 hover:text-amber-200"
                    >
                      {CATEGORY_LABEL[r.category]}
                    </button>
                    <div className="mt-0.5 text-sm leading-snug text-zinc-400">{CATEGORY_PURPOSE[r.category]}</div>
                    {onCp && (
                      <div
                        className="mt-1.5 inline-block rounded bg-amber-400/15 px-1.5 py-0.5 text-xs font-semibold text-amber-300"
                        title="Si este equipo se retrasa, se retrasa todo el proyecto"
                      >
                        Marca el ritmo de todo el proyecto
                      </div>
                    )}
                  </td>
                  <td className="py-4 pr-4 text-right font-mono text-lg font-semibold text-zinc-100">{b?.quantity ?? "—"}</td>
                  <td className="max-w-[200px] py-4 pr-4 text-sm text-zinc-400">{b?.rating ?? "—"}</td>
                  <td className="whitespace-nowrap py-4 pr-4">
                    <div className="text-zinc-100">
                      {weeksToMonths(r.lead_time_weeks_low)} a {weeksToMonths(r.lead_time_weeks_high)}
                    </div>
                    <div className="font-mono text-xs text-zinc-500">
                      {r.lead_time_weeks_low}–{r.lead_time_weeks_high} semanas
                    </div>
                  </td>
                  <td className="whitespace-nowrap py-4 pr-4">
                    <div className={`font-semibold ${st.text}`}>{formatDate(r.order_by)}</div>
                    {deltaW !== null && (
                      <div className="text-sm text-zinc-400">
                        {deltaW < 0
                          ? `venció hace ${weeksLabel(-deltaW)}`
                          : deltaW === 0
                            ? "esta semana"
                            : `quedan ${weeksLabel(deltaW)}`}
                      </div>
                    )}
                  </td>
                  <td className="py-4 pr-5 text-right">
                    <span className="inline-flex items-center justify-end gap-2">
                      <Badge className={st.badge}>{RISK_LABEL[r.risk]}</Badge>
                      <Chevron open={isOpen} />
                    </span>
                  </td>
                </tr>
                {isOpen && (
                  <tr id={detailId} className="border-b border-white/5 bg-black/30">
                    <td />
                    <td colSpan={6} className="py-5 pr-6">
                      <div className="grid gap-8 md:grid-cols-[1.3fr_1fr]">
                        <div>
                          <div className="mb-1 text-sm font-semibold text-zinc-400">¿Por qué este nivel?</div>
                          <p className="leading-relaxed text-zinc-200">{r.explanation}</p>
                          <p className="mt-2 text-sm text-zinc-400">
                            Además de la fabricación, se reservan {r.install_buffer_weeks} semanas para transporte e instalación.
                          </p>
                          {b?.sizing_rationale && (
                            <p className="mt-2 text-sm text-zinc-500">Cómo calculamos la cantidad: {b.sizing_rationale}</p>
                          )}
                        </div>
                        <div>
                          <div className="mb-1 text-sm font-semibold text-zinc-400">¿Qué puedes hacer?</div>
                          <ul className="space-y-2">
                            {r.mitigations.map((m, i) => (
                              <li key={i} className="flex gap-2.5 text-zinc-200">
                                <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-400/15 font-mono text-xs text-amber-300">
                                  {i + 1}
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
          })}
        </tbody>
      </table>
      </div>
    </Panel>
  );
}

function weeksLabel(w: number): string {
  if (w >= 9) return `≈ ${weeksToMonths(w)}`;
  return `${w} ${w === 1 ? "semana" : "semanas"}`;
}
