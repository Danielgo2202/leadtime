import { CATEGORY_LABEL } from "@/lib/labels";
import type { BomItem } from "@/lib/types";
import { Panel } from "./ui";

export function BomTable({ items }: { items: BomItem[] }) {
  return (
    <Panel className="overflow-hidden">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-white/10 bg-black/30 text-left text-[11px] uppercase tracking-wider text-zinc-500">
            <th className="py-2.5 pl-4 pr-3 font-medium">Categoría</th>
            <th className="py-2.5 pr-3 font-medium">Descripción</th>
            <th className="py-2.5 pr-3 font-medium">Rating</th>
            <th className="py-2.5 pr-3 text-right font-medium">Cant.</th>
            <th className="py-2.5 pr-4 font-medium">Criterio de dimensionamiento</th>
          </tr>
        </thead>
        <tbody>
          {items.map((b) => (
            <tr key={b.category} className="border-b border-white/5 align-top last:border-0">
              <td className="py-2.5 pl-4 pr-3 font-medium text-zinc-100">{CATEGORY_LABEL[b.category]}</td>
              <td className="py-2.5 pr-3 text-zinc-300">{b.description}</td>
              <td className="py-2.5 pr-3 text-zinc-400">{b.rating}</td>
              <td className="py-2.5 pr-3 text-right font-mono text-base font-semibold text-amber-300">{b.quantity}</td>
              <td className="py-2.5 pr-4 font-mono text-xs leading-relaxed text-zinc-500">{b.sizing_rationale}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Panel>
  );
}
