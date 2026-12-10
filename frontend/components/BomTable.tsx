import { CATEGORY_LABEL, CATEGORY_PURPOSE } from "@/lib/labels";
import type { BomItem } from "@/lib/types";
import { Panel } from "./ui";

export function BomTable({ items }: { items: BomItem[] }) {
  return (
    <Panel className="overflow-hidden">
      <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-[15px]">
        <thead>
          <tr className="border-b border-white/10 bg-black/30 text-left text-sm text-zinc-400">
            <th className="py-3 pl-4 pr-3 font-medium">Equipo</th>
            <th className="py-3 pr-3 font-medium">Descripción</th>
            <th className="py-3 pr-3 font-medium">Tamaño de cada uno</th>
            <th className="py-3 pr-3 text-right font-medium">Cantidad</th>
            <th className="py-3 pr-4 font-medium">Cómo se calculó</th>
          </tr>
        </thead>
        <tbody>
          {items.map((b) => (
            <tr key={b.category} className="border-b border-white/5 align-top last:border-0">
              <td className="py-3 pl-4 pr-3">
                <div className="font-semibold text-zinc-100">{CATEGORY_LABEL[b.category]}</div>
                <div className="text-sm text-zinc-500">{CATEGORY_PURPOSE[b.category]}</div>
              </td>
              <td className="py-3 pr-3 text-zinc-300">{b.description}</td>
              <td className="py-3 pr-3 text-zinc-400">{b.rating}</td>
              <td className="py-3 pr-3 text-right font-mono text-base font-semibold text-amber-300">{b.quantity}</td>
              <td className="py-3 pr-4 text-sm leading-relaxed text-zinc-500">{b.sizing_rationale}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
    </Panel>
  );
}
