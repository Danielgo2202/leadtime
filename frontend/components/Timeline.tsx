import { DAY_MS, formatDate, parseISODate, weeksBetween } from "@/lib/dates";
import { CATEGORY_SHORT, RISK_LABEL, RISK_STYLE } from "@/lib/labels";
import type { Category, RiskItem } from "@/lib/types";
import { useToday } from "@/lib/useToday";
import { Panel } from "./ui";

/**
 * Timeline "pedir antes de": por categoría, una barra desde order_by hasta la energización.
 * El tramo order_by→hoy (si ya pasó) se pinta con franjas rojas = retraso acumulado.
 */
export function Timeline({
  items,
  scaleItems = items,
  target,
  criticalPath,
}: {
  /** Equipos visibles (ya filtrados por nivel del semáforo). */
  items: RiskItem[];
  /** Equipos que fijan la escala del eje: todos, para que filtrar no la mueva. */
  scaleItems?: RiskItem[];
  target: string;
  criticalPath: Category[];
}) {
  const clientToday = useToday();
  if (clientToday === null) return null;
  const today = clientToday;
  const targetMs = parseISODate(target);
  const orderDates = scaleItems.map((i) => parseISODate(i.order_by));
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

  const sorted = [...items].sort((a, b) => parseISODate(a.order_by) - parseISODate(b.order_by));
  const todayPos = pos(today);
  const targetPos = pos(targetMs);
  const overdue = items.filter((i) => parseISODate(i.order_by) < today).length;

  return (
    <Panel className="p-5">
      <div className="mb-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-zinc-300">
        <Legend diamond swatch="" label="Último día para hacer el pedido" />
        <Legend swatch="hazard-stripes" label="Tiempo perdido: el pedido ya va tarde" />
        <Legend swatch="bg-amber-400/80" label="Fabricación, envío e instalación" />
        <Legend swatch="bg-zinc-600/60" label="Tiempo que aún te queda para pedir" />
        <span className={`ml-auto font-semibold ${overdue ? "text-red-400" : "text-green-400"}`}>
          {overdue === 0 ? "Ningún pedido va tarde" : `${overdue} de ${items.length} pedidos ya van tarde`}
        </span>
      </div>

      <div className="overflow-x-auto">
      <div className="grid min-w-[680px] grid-cols-[200px_1fr] gap-x-4">
        {/* Eje superior */}
        <div />
        <div className="relative h-14">
          {ticks.map((t) => (
            <div key={t.ms} className="absolute bottom-0 -translate-x-1/2" style={{ left: `${pos(t.ms)}%` }}>
              {t.label && <div className="mb-1 font-mono text-xs text-zinc-500">{t.label}</div>}
            </div>
          ))}
          <Marker left={todayPos} label="Hoy" className="bg-zinc-100 text-zinc-950" />
          <Marker left={targetPos} label="Arranque" className="bg-amber-400 text-zinc-950" />
        </div>

        {/* Filas */}
        <div className="col-span-2 relative grid grid-cols-[200px_1fr] gap-x-4">
          {/* Líneas de fondo sobre el track (absoluto: no ocupa celda del grid) */}
          <div className="pointer-events-none absolute inset-y-0 left-[216px] right-0">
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

          {sorted.length === 0 && (
            <div className="col-span-2 py-8 text-center text-zinc-400">Ningún equipo con los niveles seleccionados.</div>
          )}
          {sorted.map((r) => {
            const ob = parseISODate(r.order_by);
            const isLate = ob < today;
            const obPos = pos(ob);
            const onCp = criticalPath.includes(r.category);
            const deltaW = weeksBetween(today, ob);
            return (
              <div key={r.category} className="contents">
                <div className="flex h-12 items-center justify-end gap-2 text-right">
                  {onCp && <span className="h-1.5 w-1.5 rounded-full bg-amber-400" title="Equipo clave: si se retrasa, se retrasa todo el proyecto" />}
                  <span className={`text-[15px] ${onCp ? "font-semibold text-zinc-50" : "text-zinc-300"}`}>
                    {CATEGORY_SHORT[r.category]}
                  </span>
                </div>
                <div className="relative h-12">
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
                  <div
                    className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2"
                    style={{ left: `${obPos}%` }}
                    role="img"
                    aria-label={`${RISK_LABEL[r.risk]}: pedir antes de ${formatDate(r.order_by)}`}
                    title={RISK_LABEL[r.risk]}
                  >
                    <div
                      className={`h-3.5 w-3.5 rotate-45 border-2 border-zinc-950 ${RISK_STYLE[r.risk].bar} ${isLate ? "shadow-[0_0_10px_rgba(239,68,68,0.9)]" : ""}`}
                    />
                  </div>
                  <div
                    className={`absolute top-0 whitespace-nowrap text-xs font-medium ${isLate ? "text-red-400" : "text-zinc-300"} ${
                      obPos > 75 ? "-translate-x-full pr-2" : "pl-2"
                    }`}
                    style={{ left: `${obPos}%` }}
                  >
                    Pedir antes de {formatDate(r.order_by)} · {isLate ? `${-deltaW} sem tarde` : `quedan ${deltaW} sem`}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
      </div>
    </Panel>
  );
}

function Marker({ left, label, className }: { left: number; label: string; className: string }) {
  return (
    <div className="absolute bottom-0 -translate-x-1/2" style={{ left: `${left}%` }}>
      <div className={`mb-[22px] whitespace-nowrap rounded px-2 py-0.5 text-xs font-bold uppercase tracking-wider ${className}`}>
        {label}
      </div>
    </div>
  );
}

function Legend({ swatch, label, diamond }: { swatch: string; label: string; diamond?: boolean }) {
  return (
    <span className="flex items-center gap-2">
      {diamond ? (
        <span className="mx-1 inline-block h-3 w-3 rotate-45 border-2 border-zinc-950 bg-amber-400 ring-1 ring-amber-400" />
      ) : (
        <span className={`inline-block h-3 w-6 rounded-sm ${swatch}`} />
      )}
      {label}
    </span>
  );
}
