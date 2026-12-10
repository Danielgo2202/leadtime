"use client";

import { useState } from "react";
import { buildMarkdownReport, downloadTextFile, slugifyFilename } from "@/lib/export";
import { CATEGORY_LABEL, CATEGORY_SHORT } from "@/lib/labels";
import type { AnalysisResult, Rfq } from "@/lib/types";
import { CheckIcon, Chevron, CopyIcon, DownloadIcon, Panel } from "./ui";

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

/** Todos los correos en Markdown, listos para pegar en un documento o en un ticket. */
function rfqsToMarkdown(rfqs: Rfq[], title: string): string {
  const parts = [`# Solicitudes de cotización — ${title}`, ""];
  rfqs.forEach((r) => {
    parts.push(`## ${CATEGORY_LABEL[r.category]} · ${r.supplier_name}`, "", `**Asunto:** ${r.subject}`, "", r.body.trim(), "", "---", "");
  });
  return parts.join("\n");
}

const TOOL_BUTTON =
  "inline-flex min-h-10 items-center gap-2 rounded-lg border border-white/15 px-4 py-2 text-sm font-semibold text-zinc-200 transition hover:border-amber-400/50 hover:text-amber-200 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50";

export function RfqList({ rfqs, report }: { rfqs: Rfq[]; /** Resultado completo, para exportar el reporte. */ report?: AnalysisResult }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const flash = (key: string) => {
    setCopied(key);
    setTimeout(() => setCopied((c) => (c === key ? null : c)), 2000);
  };
  const title = report?.spec.name ?? "Proyecto";
  const base = `leadtime-${slugifyFilename(title)}`;
  const exportHint = report ? undefined : "Disponible cuando termine el análisis";

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          className={TOOL_BUTTON}
          onClick={async () => {
            if (await copyText(rfqsToMarkdown(rfqs, title))) flash("__all");
          }}
        >
          {copied === "__all" ? <CheckIcon /> : <CopyIcon />}
          {copied === "__all" ? "¡Copiados!" : "Copiar todos (Markdown)"}
        </button>
        <button
          type="button"
          className={TOOL_BUTTON}
          disabled={!report}
          title={exportHint}
          onClick={() => report && downloadTextFile(`${base}.md`, buildMarkdownReport(report), "text/markdown;charset=utf-8")}
        >
          <DownloadIcon /> Descargar reporte .md
        </button>
        <button
          type="button"
          className={TOOL_BUTTON}
          disabled={!report}
          title={exportHint}
          onClick={() => report && downloadTextFile(`${base}.json`, JSON.stringify(report, null, 2), "application/json;charset=utf-8")}
        >
          <DownloadIcon /> Descargar datos .json
        </button>
        <span className="sr-only" aria-live="polite">
          {copied ? "Copiado al portapapeles" : ""}
        </span>
      </div>
      <div className="space-y-2">
      {rfqs.map((r, i) => {
        const key = `${r.category}-${r.supplier_name}-${i}`;
        const isOpen = openKey === key;
        const isCopied = copied === key;
        const bodyId = `rfq-body-${i}`;
        return (
          <Panel key={key} className={`animate-fade-up overflow-hidden ${isOpen ? "border-amber-400/30" : ""}`}>
            <div className="flex items-center gap-3 px-5 py-4">
              <button
                type="button"
                onClick={() => setOpenKey(isOpen ? null : key)}
                className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-0.5 rounded text-left md:flex-nowrap"
                aria-expanded={isOpen}
                aria-controls={bodyId}
              >
                <Chevron open={isOpen} />
                <span className="shrink-0 text-sm font-semibold text-amber-300 md:w-48">
                  {CATEGORY_SHORT[r.category]}
                </span>
                <span className="shrink-0 truncate text-[15px] font-semibold text-zinc-100 md:w-52">Para: {r.supplier_name}</span>
                <span className="min-w-0 basis-full truncate text-[15px] text-zinc-400 md:basis-auto">{r.subject}</span>
              </button>
              <button
                type="button"
                aria-label={`Copiar el correo para ${r.supplier_name}`}
                onClick={async () => {
                  if (await copyText(`Asunto: ${r.subject}\n\n${r.body}`)) flash(key);
                }}
                className={`inline-flex shrink-0 items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition ${
                  isCopied
                    ? "border-emerald-500/50 bg-emerald-500/15 text-emerald-300"
                    : "border-white/15 text-zinc-300 hover:border-amber-400/50 hover:text-amber-200"
                }`}
              >
                {isCopied ? (
                  <>
                    <CheckIcon />
                    <span className="hidden sm:inline">¡Copiado!</span>
                  </>
                ) : (
                  <>
                    <CopyIcon className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">Copiar texto</span>
                  </>
                )}
              </button>
            </div>
            {isOpen && (
              <div id={bodyId} className="border-t border-white/5 bg-black/30 px-5 py-4">
                <div className="mb-3 text-[15px]">
                  <span className="text-zinc-500">Asunto: </span>
                  <span className="font-medium text-zinc-100">{r.subject}</span>
                </div>
                <pre className="whitespace-pre-wrap font-sans [overflow-wrap:anywhere] text-[15px] leading-relaxed text-zinc-200">{r.body}</pre>
              </div>
            )}
          </Panel>
        );
      })}
      </div>
    </div>
  );
}
