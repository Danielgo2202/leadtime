import { CATEGORY_LABEL, SUPPLIER_SOURCE_LABEL, SUPPLIER_TYPE_LABEL, SUPPLIER_TYPE_STYLE } from "@/lib/labels";
import type { Category, SupplierShortlist } from "@/lib/types";
import { Badge, Panel, Spinner } from "./ui";

function safeUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : null;
  } catch {
    return null;
  }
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
    <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
      {categories.map((cat) => {
        const sl = shortlists[cat];
        return (
          <Panel key={cat} className="flex flex-col p-4">
            <div className="mb-3 flex items-center justify-between border-b border-white/[0.06] pb-2">
              <h3 className="text-sm font-semibold text-zinc-100">{CATEGORY_LABEL[cat]}</h3>
              {sl ? (
                <span className="font-mono text-xs tabular-nums text-zinc-400">{sl.suppliers.length} opciones</span>
              ) : pending ? (
                <Spinner />
              ) : null}
            </div>
            {!sl && (
              <div className="space-y-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-10 animate-pulse rounded bg-white/[0.03] motion-reduce:animate-none" />
                ))}
              </div>
            )}
            {sl && (
              <ul className="space-y-2.5">
                {sl.suppliers.map((s) => {
                  const href = safeUrl(s.url);
                  return (
                    <li key={s.name} className="animate-fade-up rounded-md border border-white/[0.06] bg-black/25 p-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="text-sm font-semibold text-zinc-100 [overflow-wrap:anywhere]" title={s.name}>
                            {href ? (
                              <a
                                href={href}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 rounded text-zinc-100 transition-colors duration-150 hover:text-amber-300 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 motion-reduce:transition-none"
                              >
                                <span>{s.name}</span>
                                <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true">
                                  <path
                                    fillRule="evenodd"
                                    d="M4.25 5.5a.75.75 0 0 0-.75.75v8.5c0 .414.336.75.75.75h8.5a.75.75 0 0 0 .75-.75v-4a.75.75 0 0 1 1.5 0v4A2.25 2.25 0 0 1 12.75 17h-8.5A2.25 2.25 0 0 1 2 14.75v-8.5A2.25 2.25 0 0 1 4.25 4h5a.75.75 0 0 1 0 1.5h-5Zm7.25-.75a.75.75 0 0 1 .75-.75h3.5a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0V6.31l-5.47 5.47a.75.75 0 1 1-1.06-1.06l5.47-5.47H12.25a.75.75 0 0 1-.75-.75Z"
                                    clipRule="evenodd"
                                  />
                                </svg>
                              </a>
                            ) : (
                              s.name
                            )}
                          </div>
                          <div className="font-mono text-[11px] text-zinc-400">
                            {s.hq_country}
                          </div>
                        </div>
                        <Badge className={SUPPLIER_TYPE_STYLE[s.supplier_type]}>
                          {SUPPLIER_TYPE_LABEL[s.supplier_type]}
                        </Badge>
                      </div>
                      <p className="mt-1.5 text-xs leading-relaxed text-zinc-300">{s.why_relevant}</p>
                      {s.lead_time_signal && (
                        <p className="mt-1.5 flex gap-1.5 text-xs leading-relaxed text-amber-200/85">
                          <span className="mt-[5px] h-1 w-1 shrink-0 rounded-full bg-amber-400" aria-hidden="true" />
                          <span>{s.lead_time_signal}</span>
                        </p>
                      )}
                      <div className="mt-2">
                        <span
                          className={`inline-flex items-center rounded px-1.5 py-px font-mono text-[11px] ring-1 ring-inset ${
                            s.source === "web" ? "text-sky-300 ring-sky-400/40" : "text-zinc-300 ring-white/15"
                          }`}
                          title={s.source === "web" ? "Encontrado con búsqueda web: verificar con el proveedor" : "De data/seed_suppliers.json"}
                        >
                          {SUPPLIER_SOURCE_LABEL[s.source]}
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </Panel>
        );
      })}
    </div>
  );
}
