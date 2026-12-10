"use client";

import { useState } from "react";
import { buildMarkdownReport, downloadTextFile, slugifyFilename } from "@/lib/export";
import { CATEGORY_SHORT } from "@/lib/labels";
import type { AnalysisResult, Rfq } from "@/lib/types";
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

export function RfqList({ rfqs, report }: { rfqs: Rfq[]; report?: AnalysisResult }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const [exported, setExported] = useState<"json" | "md" | null>(null);

  const handleExport = (format: "json" | "md") => {
    if (!report) return;
    const slug = slugifyFilename(report.spec.name);
    if (format === "json") {
      downloadTextFile(`leadtime-${slug}.json`, JSON.stringify(report, null, 2), "application/json;charset=utf-8");
    } else {
      downloadTextFile(`leadtime-${slug}.md`, buildMarkdownReport(report), "text/markdown;charset=utf-8");
    }
    setExported(format);
    setTimeout(() => setExported((prev) => (prev === format ? null : prev)), 2000);
  };

  return (
    <div className="space-y-3">
      {report && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-white/[0.08] bg-[#11141a]/90 px-4 py-2.5">
          <span className="text-xs text-zinc-400">
            Exportar reporte completo ({report.bom.items.length} equipos, {report.rfqs.length} RFQs)
          </span>
          <div className="flex flex-wrap items-center gap-2" aria-live="polite">
            <button
              type="button"
              onClick={() => handleExport("md")}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-[border-color,background-color,color,transform] duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 motion-reduce:transition-none ${
                exported === "md"
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                  : "border-white/15 bg-white/[0.03] text-zinc-200 hover:border-amber-400/50 hover:text-amber-200"
              }`}
            >
              <DownloadIcon />
              {exported === "md" ? "Markdown descargado" : "Exportar Markdown"}
            </button>
            <button
              type="button"
              onClick={() => handleExport("json")}
              className={`inline-flex min-h-[36px] items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-[border-color,background-color,color,transform] duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 motion-reduce:transition-none ${
                exported === "json"
                  ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                  : "border-white/15 bg-white/[0.03] text-zinc-200 hover:border-amber-400/50 hover:text-amber-200"
              }`}
            >
              <DownloadIcon />
              {exported === "json" ? "JSON descargado" : "Exportar JSON"}
            </button>
          </div>
        </div>
      )}

      <div className="space-y-2">
        {rfqs.map((r, i) => {
          const key = `${r.category}-${r.supplier_name}-${i}`;
          const isOpen = openKey === key;
          const isCopied = copied === key;
          return (
            <Panel key={key} className={`animate-fade-up overflow-hidden ${isOpen ? "border-amber-400/35" : ""}`}>
              <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:flex-nowrap">
                <button
                  type="button"
                  onClick={() => setOpenKey(isOpen ? null : key)}
                  className="flex min-w-0 flex-1 items-center gap-3 rounded text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400"
                  aria-expanded={isOpen}
                >
                  <Chevron open={isOpen} />
                  <span className="w-28 shrink-0 text-xs font-semibold uppercase tracking-wider text-amber-400/90 sm:w-32">
                    {CATEGORY_SHORT[r.category]}
                  </span>
                  <span className="w-36 shrink-0 truncate text-sm font-semibold text-zinc-100 sm:w-48">
                    {r.supplier_name}
                  </span>
                  <span className="hidden min-w-0 truncate text-sm text-zinc-400 md:inline">{r.subject}</span>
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
                  aria-live="polite"
                  className={`inline-flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-md border px-3 py-1.5 text-xs font-semibold transition-[border-color,background-color,color,transform] duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 motion-reduce:transition-none ${
                    isCopied
                      ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                      : "border-white/15 bg-white/[0.02] text-zinc-300 hover:border-amber-400/50 hover:text-amber-200"
                  }`}
                >
                  {isCopied ? (
                    <>
                      <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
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
                      <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5" aria-hidden="true">
                        <path d="M7 3.5A1.5 1.5 0 0 1 8.5 2h6A1.5 1.5 0 0 1 16 3.5v9a1.5 1.5 0 0 1-1.5 1.5h-6A1.5 1.5 0 0 1 7 12.5v-9Z" />
                        <path d="M4 6.5A1.5 1.5 0 0 1 5.5 5H6v7.5A2.5 2.5 0 0 0 8.5 15H13v.5a1.5 1.5 0 0 1-1.5 1.5h-6A1.5 1.5 0 0 1 4 15.5v-9Z" />
                      </svg>
                      Copiar
                    </>
                  )}
                </button>
              </div>
              {isOpen && (
                <div className="border-t border-white/[0.06] bg-black/30 px-5 py-4">
                  <div className="mb-2 text-sm">
                    <span className="text-zinc-400">Asunto: </span>
                    <span className="font-medium text-zinc-100">{r.subject}</span>
                  </div>
                  <pre className="whitespace-pre-wrap font-sans text-sm leading-relaxed text-zinc-300 [overflow-wrap:anywhere]">
                    {r.body}
                  </pre>
                </div>
              )}
            </Panel>
          );
        })}
      </div>
    </div>
  );
}

function DownloadIcon() {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className="h-3.5 w-3.5 shrink-0" aria-hidden="true">
      <path d="M10.75 2.75a.75.75 0 0 0-1.5 0v8.614L6.295 8.235a.75.75 0 1 0-1.09 1.03l4.25 4.5a.75.75 0 0 0 1.09 0l4.25-4.5a.75.75 0 0 0-1.09-1.03l-2.955 3.129V2.75Z" />
      <path d="M3.5 12.75a.75.75 0 0 0-1.5 0v2.5A2.75 2.75 0 0 0 4.75 18h10.5A2.75 2.75 0 0 0 18 15.25v-2.5a.75.75 0 0 0-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5Z" />
    </svg>
  );
}
