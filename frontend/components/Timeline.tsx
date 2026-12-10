"use client";

import { useState } from "react";
import { DAY_MS, formatDate, parseISODate, todayUTC, weeksBetween } from "@/lib/dates";
import { CATEGORY_SHORT, RISK_LABEL, RISK_STYLE } from "@/lib/labels";
import type { Category, RiskItem } from "@/lib/types";
import { Panel, RiskFilterBar, RiskIcon, type RiskFilter } from "./ui";

/**
 * Timeline "pedir antes de": por categoría, una barra desde order_by hasta la energización.
 * El tramo order_by→hoy (si ya pasó) se pinta con franjas rojas = retraso acumulado.
 */
export function Timeline({
  items,
  target,
  criticalPath,
  filter: controlledFilter,
  onFilterChange,
}: {
  items: RiskItem[];
  target: string;
  criticalPath: Category[];
  filter?: RiskFilter;
  onFilterChange?: (next: RiskFilter) => void;
}) {
  const [localFilter, setLocalFilter] = useState<RiskFilter>("all");
  const filter = controlledFilter ?? localFilter;
  const setFilter = onFilterChange ?? setLocalFilter;

  const filtered = items.filter((item) => filter === "all" || item.risk === filter);
  const today = todayUTC();
  const targetMs = parseISODate(target);
  const orderDates = (filtered.length > 0 ? filtered : items).map((i) => parseISODate(i.order_by));
  const rawStart = Math.min(today, ...orderDates);
  const rawEnd = Math.max(targetMs, today);
  const pad = Math.max((rawEnd - rawStart) * 0.04, 30 * DAY_MS);
  const start = rawStart - pad;
  const end = rawEnd + pad;
  const pos = (ms: number) => ((ms - start) / (end - start)) * 100;

  // Ticks: por año si el rango es > 2.5 años, si no por trimestre.
  const spanYears = (end - start) / (365 * DAY_MS);
  const ticks: { ms: number; label: string; major: boolean }[] = [];
  const s = new Date(start);
  for (let y = s.getUTCFullYear(); y <= new Date(end).getUTCFullYear() + 1; y++) {
    for (let q = 0; q < 4; q++) {
      const ms = Date.UTC(y, q * 3, 1);
      if (ms < start || ms > end) continue;
      if (spanYears > 2.5 && q !== 0) {
        ticks.push({ ms, label: "", major: false });
        continue;
      }
      ticks.push({ ms, label: q === 0 ? String(y) : `T${q + 1} ${String(y).slice(2)}`, major: q === 0 });
    }
  }

  const sorted = [...filtered].sort((a, b) => parseISODate(a.order_by) - parseISODate(b.order_by));
  const todayPos = pos(today);
  const targetPos = pos(targetMs);
  const overdue = filtered.filter((i) => parseISODate(i.order_by) < today).length;

  return (
    <Panel className="p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.08] pb-3">
        <RiskFilterBar items={items} value={filter} onChange={setFilter} />
        <span className="font-mono text-xs tabular-nums text-zinc-400">
          {overdue}/{filtered.length} con fecha límite vencida
        </span>
      </div>

      <div className="mb-4 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-zinc-400">
        <Legend swatch="hazard-stripes" label="Retraso: fecha límite ya vencida" />
        <Legend swatch="bg-amber-400/80" label="Ventana de fabricación + instalación" />
        <Legend swatch="bg-zinc-600/60" label="Holgura antes de ordenar" />
      </div>

      {sorted.length === 0 ? (
        <div className="py-8 text-center text-sm text-zinc-400">
          No hay equipos en el timeline para el nivel{" "}
          <span className="font-semibold text-zinc-200">{filter === "all" ? "" : RISK_LABEL[filter]}</span>.{" "}
          <button
            type="button"
            onClick={() => setFilter("all")}
            className="ml-1 font-medium text-amber-400 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
          >
            Ver todos
          </button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <div className="grid min-w-[640px] grid-cols-[175px_1fr] gap-x-4">
            {/* Eje superior */}
            <div />
            <div className="relative h-11">
              {ticks.map((t) => (
                <div key={t.ms} className="absolute bottom-0 -translate-x-1/2" style={{ left: `${pos(t.ms)}%` }}>
                  {t.label && <div className="mb-1 font-mono text-[11px] tabular-nums text-zinc-500">{t.label}</div>}
                </div>
              ))}
              <Marker left={todayPos} label="Hoy" className="text-zinc-100" />
              <Marker left={targetPos} label="Energización" className="text-amber-300" />
            </div>

            {/* Filas */}
            <div className="relative col-span-2 grid grid-cols-[175px_1fr] gap-x-4">
              {/* Líneas de fondo sobre el track */}
              <div className="pointer-events-none absolute inset-y-0 left-[191px] right-0">
                {ticks.map((t) => (
                  <div
                    key={t.ms}
                    className={`absolute inset-y-0 w-px ${t.major ? "bg-white/10" : "bg-white/[0.04]"}`}
                    style={{ left: `${pos(t.ms)}%` }}
                  />
                ))}
                <div className="absolute inset-y-0 w-px bg-zinc-100/80" style={{ left: `${todayPos}%` }} />
                <div
                  className="absolute inset-y-0 w-0.5 bg-amber-400 shadow-[0_0_12px_rgba(245,165,36,0.8)]"
                  style={{ left: `${targetPos}%` }}
                />
              </div>

              {sorted.map((r) => {
                const ob = parseISODate(r.order_by);
                const isLate = ob < today;
                const obPos = pos(ob);
                const onCp = criticalPath.includes(r.category);
                const deltaW = weeksBetween(today, ob);
                return (
                  <div key={r.category} className="contents">
                    <div className="flex h-11 items-center justify-end gap-1.5 text-right">
                      {onCp && <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" title="Ruta crítica" />}
                      <span className={`text-sm ${onCp ? "font-semibold text-zinc-100" : "text-zinc-300"}`}>
                        {CATEGORY_SHORT[r.category]}
                      </span>
                      <span className={RISK_STYLE[r.risk].text} title={`Riesgo ${RISK_LABEL[r.risk]}`}>
                        <RiskIcon level={r.risk} className="h-3.5 w-3.5" />
                      </span>
                    </div>
                    <div className="relative h-11">
                      {isLate ? (
                        <>
                          <div
                            className="hazard-stripes absolute top-1/2 h-3.5 -translate-y-1/2 rounded-l-sm"
                            style={{ left: `${obPos}%`, width: `${todayPos - obPos}%` }}
                          />
                          <div
                            className="absolute top-1/2 h-3.5 -translate-y-1/2 rounded-r-sm bg-amber-400/80"
                            style={{ left: `${todayPos}%`, width: `${targetPos - todayPos}%` }}
                          />
                        </>
                      ) : (
                        <>
                          <div
                            className="absolute top-1/2 h-1 -translate-y-1/2 bg-zinc-600/60"
                            style={{ left: `${todayPos}%`, width: `${obPos - todayPos}%` }}
                          />
                          <div
                            className="absolute top-1/2 h-3.5 -translate-y-1/2 rounded-sm bg-amber-400/80"
                            style={{ left: `${obPos}%`, width: `${targetPos - obPos}%` }}
                          />
                        </>
                      )}
                      {/* Marcador "pedir antes de" */}
                      <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2" style={{ left: `${obPos}%` }}>
                        <div
                          className={`h-3.5 w-3.5 rotate-45 border-2 border-zinc-950 ${RISK_STYLE[r.risk].bar} ${
                            isLate ? "shadow-[0_0_10px_rgba(239,68,68,0.9)]" : ""
                          }`}
                        />
                      </div>
                      <div
                        className={`absolute top-0 whitespace-nowrap font-mono text-[10.5px] tabular-nums ${
                          isLate ? "text-red-400" : "text-zinc-300"
                        } ${obPos > 75 ? "-translate-x-full pr-2" : "pl-2"}`}
                        style={{ left: `${obPos}%` }}
                      >
                        {formatDate(r.order_by)} · {isLate ? `${-deltaW} sem tarde` : `faltan ${deltaW} sem`}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </Panel>
  );
}

function Marker({ left, label, className }: { left: number; label: string; className: string }) {
  return (
    <div className="absolute bottom-0 -translate-x-1/2" style={{ left: `${left}%` }}>
      <div className={`mb-[18px] whitespace-nowrap rounded bg-zinc-950/90 px-1.5 text-[10px] font-bold uppercase tracking-wider ${className}`}>
        {label}
      </div>
    </div>
  );
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <span className="flex items-center gap-2">
      <span className={`h-2.5 w-6 rounded-sm ${swatch}`} aria-hidden="true" />
      {label}
    </span>
  );
}
