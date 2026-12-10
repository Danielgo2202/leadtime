"use client";

import { useState } from "react";
import { CATEGORY_SHORT } from "@/lib/labels";
import type { Rfq } from "@/lib/types";
import { Chevron, Panel } from "./ui";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Fallback para contextos no seguros (http en red local, proyector, etc.).
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.opacity = "0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    return ok;
  }
}

export function RfqList({ rfqs }: { rfqs: Rfq[] }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  return (
    <div className="space-y-2">
      {rfqs.map((r, i) => {
        const key = `${r.category}-${r.supplier_name}-${i}`;
        const isOpen = openKey === key;
        const isCopied = copied === key;
        return (
          <Panel key={key} className={`animate-fade-up overflow-hidden ${isOpen ? "border-amber-400/30" : ""}`}>
            <div className="flex items-center gap-3 px-4 py-3">
              <button
                type="button"
                onClick={() => setOpenKey(isOpen ? null : key)}
                className="flex min-w-0 flex-1 items-center gap-3 text-left"
                aria-expanded={isOpen}
              >
                <Chevron open={isOpen} />
                <span className="w-32 shrink-0 text-xs font-semibold uppercase tracking-wider text-amber-400/90">
                  {CATEGORY_SHORT[r.category]}
                </span>
                <span className="w-48 shrink-0 truncate text-sm font-semibold text-zinc-100">{r.supplier_name}</span>
                <span className="min-w-0 truncate text-sm text-zinc-400">{r.subject}</span>
              </button>
              <button
                type="button"
                onClick={async () => {
                  const ok = await copyText(`Asunto: ${r.subject}\n\n${r.body}`);
                  if (ok) {
                    setCopied(key);
                    setTimeout(() => setCopied((c) => (c === key ? null : c)), 2000);
                  }
                }}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition ${
                  isCopied
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                    : "border-white/15 text-zinc-300 hover:border-amber-400/50 hover:text-amber-200"
                }`}
              >
                {isCopied ? (
                  <>
                    <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5" aria-hidden>
                      <path
                        fillRule="evenodd"
                        d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 9.7a1 1 0 1 1 1.4-1.4l3.8 3.8 6.8-6.8a1 1 0 0 1 1.4 0Z"
                        clipRule="evenodd"
                      />
                    </svg>
                    Copiado
                  </>
                ) : (
                  <>
                    <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5" aria-hidden>
                      <path d="M7 3.5A1.5 1.5 0 0 1 8.5 2h6A1.5 1.5 0 0 1 16 3.5v9a1.5 1.5 0 0 1-1.5 1.5h-6A1.5 1.5 0 0 1 7 12.5v-9Z" />
                      <path d="M4 6.5A1.5 1.5 0 0 1 5.5 5H6v7.5A2.5 2.5 0 0 0 8.5 15H13v.5a1.5 1.5 0 0 1-1.5 1.5h-6A1.5 1.5 0 0 1 4 15.5v-9Z" />
                    </svg>
                    Copiar
                  </>
                )}
              </button>
            </div>
            {isOpen && (
              <div className="border-t border-white/5 bg-black/30 px-5 py-4">
                <div className="mb-2 text-sm">
                  <span className="text-zinc-500">Asunto: </span>
                  <span className="font-medium text-zinc-100">{r.subject}</span>
                </div>
                <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-zinc-300">{r.body}</pre>
              </div>
            )}
          </Panel>
        );
      })}
    </div>
  );
}
