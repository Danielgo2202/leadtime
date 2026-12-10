import {
  CATEGORY_LABEL,
  CATEGORY_PURPOSE,
  SUPPLIER_SOURCE_LABEL,
  SUPPLIER_TYPE_HELP,
  SUPPLIER_TYPE_LABEL,
  SUPPLIER_TYPE_STYLE,
} from "@/lib/labels";
import type { Category, SupplierShortlist, SupplierType } from "@/lib/types";
import { Badge, Panel, Spinner } from "./ui";

const TYPES: SupplierType[] = ["oem", "refurbished", "rental", "distributor"];

/** Qué significa cada etiqueta de proveedor. */
export function SupplierLegend() {
  return (
    <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {TYPES.map((t) => (
        <div key={t} className="rounded-lg border border-white/10 bg-black/20 px-3.5 py-3">
          <Badge className={SUPPLIER_TYPE_STYLE[t]}>{SUPPLIER_TYPE_LABEL[t]}</Badge>
          <p className="mt-1.5 text-sm leading-snug text-zinc-400">{SUPPLIER_TYPE_HELP[t]}</p>
        </div>
      ))}
    </div>
  );
}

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
    <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {categories.map((cat) => {
        const sl = shortlists[cat];
        return (
          <Panel key={cat} className="flex flex-col p-5">
            <div className="mb-3 border-b border-white/5 pb-3">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-[17px] font-semibold leading-snug text-zinc-50">{CATEGORY_LABEL[cat]}</h3>
                {sl ? (
                  <span className="shrink-0 text-sm text-zinc-500">{sl.suppliers.length} opciones</span>
                ) : pending ? (
                  <Spinner />
                ) : null}
              </div>
              <p className="mt-0.5 text-sm leading-snug text-zinc-500">{CATEGORY_PURPOSE[cat]}</p>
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
                  <li key={s.name} className="animate-fade-up rounded-lg border border-white/5 bg-black/25 p-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[15px] font-semibold text-zinc-100 [overflow-wrap:anywhere]">
                          {s.url ? (
                            <a href={s.url} target="_blank" rel="noreferrer" className="rounded hover:text-amber-300 hover:underline">
                              {s.name}
                              <span aria-hidden> ↗</span>
                              <span className="sr-only"> (abre en otra pestaña)</span>
                            </a>
                          ) : (
                            s.name
                          )}
                        </div>
                        <div className="text-xs text-zinc-500">
                          Sede: {s.hq_country}
                        </div>
                      </div>
                      <Badge className={SUPPLIER_TYPE_STYLE[s.supplier_type]} title={SUPPLIER_TYPE_HELP[s.supplier_type]}>{SUPPLIER_TYPE_LABEL[s.supplier_type]}</Badge>
                    </div>
                    <p className="mt-1.5 text-sm leading-relaxed text-zinc-400">{s.why_relevant}</p>
                    {s.lead_time_signal && (
                      <p className="mt-1.5 flex gap-1.5 text-sm leading-relaxed text-amber-200/90">
                        <span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-amber-400" aria-hidden />
                        {s.lead_time_signal}
                      </p>
                    )}
                    <div className="mt-2">
                      <span
                        className={`inline-flex rounded-md px-1.5 py-0.5 text-xs font-medium ring-1 ring-inset ${
                          s.source === "web" ? "text-sky-300 ring-sky-400/40" : "text-zinc-300 ring-white/15"
                        }`}
                        title={
                          s.source === "web"
                            ? "Encontrado con búsqueda web: confirma los datos con el proveedor"
                            : "Proveedor de nuestro catálogo revisado"
                        }
                      >
                        {SUPPLIER_SOURCE_LABEL[s.source]}
                      </span>
                    </div>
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
