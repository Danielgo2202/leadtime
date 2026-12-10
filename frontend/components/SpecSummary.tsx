import { formatDate } from "@/lib/dates";
import { COOLING_LABEL } from "@/lib/labels";
import type { ProjectSpec } from "@/lib/types";
import { Panel } from "./ui";

export function SpecSummary({ spec }: { spec: ProjectSpec }) {
  const facility = spec.it_load_mw * spec.pue_assumed;
  const stats: { label: string; value: string; sub?: string }[] = [
    { label: "Carga IT", value: `${fmtNum(spec.it_load_mw)} MW`, sub: `≈ ${fmtNum(facility)} MW instalación` },
    { label: "Ubicación", value: spec.location, sub: spec.country },
    {
      label: "Enfriamiento",
      value: COOLING_LABEL[spec.cooling],
      sub: `${Math.round(spec.liquid_fraction * 100)}% de la carga por líquido`,
    },
    { label: "Energización objetivo", value: formatDate(spec.target_energization), sub: spec.target_energization },
    { label: "Redundancia", value: spec.redundancy, sub: `PUE supuesto ${spec.pue_assumed}` },
  ];
  return (
    <Panel className="p-5">
      <div className="mb-4 flex items-center gap-3">
        <span className="h-6 w-1 rounded bg-amber-400" />
        <h3 className="text-xl font-semibold tracking-tight text-zinc-50">{spec.name}</h3>
      </div>
      <div className="grid grid-cols-5 gap-px overflow-hidden rounded-md border border-white/10 bg-white/10">
        {stats.map((s) => (
          <div key={s.label} className="bg-zinc-950/80 px-4 py-3">
            <div className="text-[11px] font-medium uppercase tracking-wider text-zinc-500">{s.label}</div>
            <div className="mt-1 text-lg font-semibold leading-tight text-zinc-100">{s.value}</div>
            {s.sub && <div className="mt-0.5 font-mono text-xs text-zinc-500">{s.sub}</div>}
          </div>
        ))}
      </div>
      {spec.assumptions.length > 0 && (
        <div className="mt-4">
          <div className="mb-1.5 text-xs font-medium uppercase tracking-wider text-zinc-500">Supuestos del agente</div>
          <ul className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm text-zinc-400">
            {spec.assumptions.map((a, i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-amber-400/70" />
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
