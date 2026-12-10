import { CATEGORY_LABEL, SUPPLIER_TYPE_LABEL, SUPPLIER_TYPE_STYLE } from "@/lib/labels";
import type { Category, SupplierShortlist } from "@/lib/types";
import { Badge, Panel, Spinner } from "./ui";

export function SupplierCards({
  shortlists,
  categories,
  pending,
}: {
  shortlists: Partial<Record<Category, SupplierShortlist>>;
  categories: Category[];
  pending: boolean;
}) {
  return (
    <div className="grid grid-cols-3 gap-3">
      {categories.map((cat) => {
        const sl = shortlists[cat];
        return (
          <Panel key={cat} className="flex flex-col p-4">
            <div className="mb-3 flex items-center justify-between border-b border-white/5 pb-2">
              <h3 className="text-sm font-semibold text-zinc-100">{CATEGORY_LABEL[cat]}</h3>
              {sl ? (
                <span className="font-mono text-xs text-zinc-500">{sl.suppliers.length} opciones</span>
              ) : pending ? (
                <Spinner />
              ) : null}
            </div>
            {!sl && (
              <div className="space-y-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-10 animate-pulse rounded bg-white/[0.03]" />
                ))}
              </div>
            )}
            {sl && (
              <ul className="space-y-2.5">
                {sl.suppliers.map((s) => (
                  <li key={s.name} className="animate-fade-up rounded-md border border-white/5 bg-black/25 p-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="truncate text-sm font-semibold text-zinc-100" title={s.name}>
                          {s.url ? (
                            <a href={s.url} target="_blank" rel="noreferrer" className="hover:text-amber-300 hover:underline">
                              {s.name}
                            </a>
                          ) : (
                            s.name
                          )}
                        </div>
                        <div className="font-mono text-[11px] text-zinc-500">
                          {s.hq_country}
                          {s.source === "web" && " · web"}
                        </div>
                      </div>
                      <Badge className={SUPPLIER_TYPE_STYLE[s.supplier_type]}>{SUPPLIER_TYPE_LABEL[s.supplier_type]}</Badge>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-zinc-400">{s.why_relevant}</p>
                    {s.lead_time_signal && (
                      <p className="mt-1.5 flex gap-1.5 text-xs leading-relaxed text-amber-200/80">
                        <span className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-amber-400" />
                        {s.lead_time_signal}
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Panel>
        );
      })}
    </div>
  );
}
