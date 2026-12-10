import { formatDate } from "@/lib/dates";
import { COOLING_LABEL } from "@/lib/labels";
import type { ProjectSpec } from "@/lib/types";
import { Panel } from "./ui";

export function SpecSummary({ spec }: { spec: ProjectSpec }) {
  const facility = spec.it_load_mw * spec.pue_assumed;
  const stats: { label: string; value: string; sub?: string; mono?: boolean }[] = [
    { label: "Carga IT", value: `${fmtNum(spec.it_load_mw)} MW`, sub: `≈ ${fmtNum(facility)} MW instalación`, mono: true },
    { label: "Ubicación", value: spec.location, sub: spec.country },
    {
      label: "Enfriamiento",
      value: COOLING_LABEL[spec.cooling],
      sub: `${Math.round(spec.liquid_fraction * 100)}% carga líquida`,
    },
    { label: "Energización objetivo", value: formatDate(spec.target_energization), sub: spec.target_energization, mono: true },
    { label: "Redundancia", value: spec.redundancy, sub: `PUE supuesto ${spec.pue_assumed}`, mono: true },
  ];
  return (
    <Panel className="p-4 sm:p-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="h-6 w-1 shrink-0 rounded bg-[#f5a524]" aria-hidden="true" />
        <h3 className="text-xl font-semibold tracking-tight text-zinc-50">{spec.name}</h3>
      </div>
      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-white/[0.08] bg-white/[0.08] sm:grid-cols-3 lg:grid-cols-5">
        {stats.map((s) => (
          <div key={s.label} className="bg-[#0a0c0f]/90 px-4 py-3">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-400">{s.label}</div>
            <div className={`mt-1 text-lg font-semibold leading-tight text-zinc-100 ${s.mono ? "font-mono tabular-nums" : ""}`}>
              {s.value}
            </div>
            {s.sub && <div className="mt-0.5 font-mono text-xs tabular-nums text-zinc-400">{s.sub}</div>}
          </div>
        ))}
      </div>
      {spec.assumptions.length > 0 && (
        <div className="mt-4">
          <div className="mb-1.5 text-xs font-medium uppercase tracking-wider text-zinc-400">Supuestos del agente</div>
          <ul className="grid grid-cols-1 gap-x-6 gap-y-1.5 text-sm text-zinc-300 md:grid-cols-2">
            {spec.assumptions.map((a, i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-amber-400/70" aria-hidden="true" />
                <span>{a}</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

function fmtNum(n: number) {
  return n.toLocaleString("es-MX", { maximumFractionDigits: 1 });
}
