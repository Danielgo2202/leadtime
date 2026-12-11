import { formatDate } from "@/lib/dates";
import { countryName, sizeInfo } from "@/lib/form";
import { COOLING_LABEL, REDUNDANCY_INFO } from "@/lib/labels";
import type { ProjectSpec } from "@/lib/types";
import { Panel } from "./ui";

export function SpecSummary({ spec }: { spec: ProjectSpec }) {
  const facility = spec.it_load_mw * spec.pue_assumed;
  const size = sizeInfo(spec.it_load_mw);
  const red = REDUNDANCY_INFO[spec.redundancy];
  const stats: { label: string; value: string; sub?: string }[] = [
    { label: "Tamaño", value: `${fmtNum(spec.it_load_mw)} MW`, sub: `${size.label} · edificio ≈ ${fmtNum(facility)} MW` },
    { label: "Ubicación", value: spec.location, sub: countryName(spec.country) },
    {
      label: "Enfriamiento",
      value: COOLING_LABEL[spec.cooling],
      sub: `${Math.round(spec.liquid_fraction * 100)}% con líquido`,
    },
    { label: "Empezar a operar", value: formatDate(spec.target_energization), sub: "día en que recibe electricidad" },
    { label: "Respaldo", value: red.title, sub: `nivel ${red.tag}` },
  ];
  return (
    <Panel className="p-6">
      <div className="mb-4 flex items-center gap-3">
        <span className="h-7 w-1.5 rounded bg-amber-400" />
        <h3 className="text-2xl font-semibold tracking-tight text-zinc-50">{spec.name}</h3>
      </div>
      <div className="grid grid-cols-2 gap-px overflow-hidden sm:grid-cols-3 lg:grid-cols-5 rounded-lg border border-white/10 bg-white/10">
        {stats.map((s) => (
          <div key={s.label} className="bg-zinc-950/80 px-4 py-3.5">
            <div className="text-sm font-medium text-zinc-500">{s.label}</div>
            <div className="mt-1 text-lg font-semibold leading-tight text-zinc-50">{s.value}</div>
            {s.sub && <div className="mt-0.5 text-sm text-zinc-400">{s.sub}</div>}
          </div>
        ))}
      </div>
      {spec.assumptions.length > 0 && (
        <details className="mt-4">
          <summary className="cursor-pointer select-none text-[15px] font-medium text-amber-300/90 hover:text-amber-200">
            Ver los {spec.assumptions.length} supuestos que hicimos para completar tu proyecto
          </summary>
          <ul className="mt-2 grid gap-x-8 md:grid-cols-2 gap-y-1.5 text-[15px] text-zinc-300">
            {spec.assumptions.map((a, i) => (
              <li key={i} className="flex gap-2">
                <span className="mt-2.5 h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400/70" />
                <span>{a}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Panel>
  );
}

function fmtNum(n: number) {
  return n.toLocaleString("es-MX", { maximumFractionDigits: 1 });
}
