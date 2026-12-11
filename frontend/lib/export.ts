import { CATEGORY_LABEL, COOLING_LABEL, RISK_LABEL, SUPPLIER_TYPE_LABEL } from "./labels";
import type { AnalysisResult } from "./types";

export function slugifyFilename(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return slug || "proyecto";
}

export function buildMarkdownReport(report: AnalysisResult): string {
  const lines: string[] = [];
  const { spec, bom, risk, suppliers, rfqs, disclaimer } = report;

  lines.push(`# LeadTime — Reporte de Compras: ${spec.name}`);
  lines.push("");
  lines.push(`> ${disclaimer}`);
  lines.push("");
  lines.push("## 1. Especificación del Proyecto");
  lines.push(`- **Carga IT:** ${spec.it_load_mw} MW (≈ ${(spec.it_load_mw * spec.pue_assumed).toFixed(1)} MW instalación, PUE ${spec.pue_assumed})`);
  lines.push(`- **Ubicación:** ${spec.location} (${spec.country})`);
  lines.push(`- **Enfriamiento:** ${COOLING_LABEL[spec.cooling]} (${Math.round(spec.liquid_fraction * 100)}% líquido)`);
  lines.push(`- **Energización objetivo:** ${spec.target_energization}`);
  lines.push(`- **Redundancia:** ${spec.redundancy}`);
  if (spec.assumptions.length > 0) {
    lines.push("- **Supuestos:**");
    spec.assumptions.forEach((a) => lines.push(`  - ${a}`));
  }
  lines.push("");

  lines.push("## 2. Resumen Ejecutivo y Mapa de Riesgo");
  lines.push(risk.summary);
  lines.push("");
  if (risk.critical_path.length > 0) {
    lines.push(`**Ruta crítica:** ${risk.critical_path.map((c) => CATEGORY_LABEL[c]).join(" · ")}`);
    lines.push("");
  }
  lines.push("| Equipo | Riesgo | Pedir antes de | Lead time (sem) | Buffer (sem) |");
  lines.push("|---|---|---|---:|---:|");
  risk.items.forEach((r) => {
    lines.push(
      `| ${CATEGORY_LABEL[r.category]} | ${RISK_LABEL[r.risk]} | ${r.order_by} | ${r.lead_time_weeks_low}–${r.lead_time_weeks_high} | +${r.install_buffer_weeks} |`,
    );
  });
  lines.push("");

  lines.push("## 3. BOM de Equipos Críticos");
  lines.push("| Categoría | Descripción | Rating | Cant. | Criterio |");
  lines.push("|---|---|---|---:|---|");
  bom.items.forEach((b) => {
    lines.push(`| ${CATEGORY_LABEL[b.category]} | ${b.description} | ${b.rating} | ${b.quantity} | ${b.sizing_rationale} |`);
  });
  lines.push("");

  lines.push("## 4. Proveedores Alternativos");
  suppliers.forEach((sl) => {
    lines.push(`### ${CATEGORY_LABEL[sl.category]}`);
    sl.suppliers.forEach((s) => {
      const link = s.url ? ` (${s.url})` : "";
      const signal = s.lead_time_signal ? ` — _${s.lead_time_signal}_` : "";
      lines.push(`- **${s.name}** [${SUPPLIER_TYPE_LABEL[s.supplier_type]}, ${s.hq_country}]${link}: ${s.why_relevant}${signal}`);
    });
    lines.push("");
  });

  lines.push("## 5. Borradores de RFQ");
  rfqs.forEach((r, idx) => {
    lines.push(`### ${idx + 1}. ${CATEGORY_LABEL[r.category]} — ${r.supplier_name}`);
    lines.push(`**Asunto:** ${r.subject}`);
    lines.push("");
    lines.push("```text");
    lines.push(r.body);
    lines.push("```");
    lines.push("");
  });

  return lines.join("\n");
}

export function downloadTextFile(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
