import type { Category, CoolingType, Redundancy, RiskLevel, SupplierType } from "./types";

/** Nombre entendible del equipo (sin jerga). */
export const CATEGORY_LABEL: Record<Category, string> = {
  large_power_transformer: "Transformador principal (subestación)",
  mv_transformer: "Transformadores de distribución",
  mv_switchgear: "Tableros eléctricos de media tensión",
  lv_switchgear: "Tableros eléctricos de baja tensión",
  generator: "Generadores de respaldo",
  ups: "UPS (baterías de respaldo)",
  cdu: "Distribuidores de líquido refrigerante",
  chiller: "Enfriadoras de agua (chillers)",
  busway: "Ductos de barras (busway)",
};

/** Nombre corto (timeline, chips). */
export const CATEGORY_SHORT: Record<Category, string> = {
  large_power_transformer: "Transformador principal",
  mv_transformer: "Transformadores",
  mv_switchgear: "Tableros media tensión",
  lv_switchgear: "Tableros baja tensión",
  generator: "Generadores",
  ups: "UPS (baterías)",
  cdu: "Refrigeración líquida",
  chiller: "Enfriadoras",
  busway: "Ductos de barras",
};

/** "Para qué sirve", en una línea. */
export const CATEGORY_PURPOSE: Record<Category, string> = {
  large_power_transformer: "Conecta el sitio a la red eléctrica de alta tensión y baja el voltaje para todo el campus.",
  mv_transformer: "Bajan la electricidad al voltaje que usan los equipos de cada sala.",
  mv_switchgear: "Reparten la energía dentro del campus y la cortan de forma segura si hay una falla.",
  lv_switchgear: "Distribuyen la energía a UPS, enfriamiento y racks, con sus protecciones.",
  generator: "Mantienen todo funcionando si se va la luz de la red.",
  ups: "Dan energía instantánea durante los segundos que tardan en arrancar los generadores.",
  cdu: "Llevan el líquido refrigerante hasta los servidores más potentes, como los de IA.",
  chiller: "Producen el agua fría que saca el calor del edificio.",
  busway: "Como cables gigantes y rígidos que llevan la energía hasta las filas de servidores.",
};

export const COOLING_LABEL: Record<CoolingType, string> = {
  air: "Aire",
  liquid: "Líquido",
  hybrid: "Híbrido (aire + líquido)",
  immersion: "Inmersión",
};

export const COOLING_HELP: Record<CoolingType, { title: string; text: string }> = {
  air: { title: "Servidores tradicionales", text: "Ventiladores y aire frío. Lo más común en data centers de empresa y colocation." },
  liquid: { title: "GPUs de IA de alta densidad", text: "El líquido llega directo al chip. Necesario para racks de IA muy potentes." },
  hybrid: { title: "Una parte y otra", text: "Algunas salas con aire y otras con líquido. Tú eliges qué parte va con líquido." },
  immersion: { title: "Servidores sumergidos", text: "Los servidores van dentro de un líquido especial que no conduce electricidad." },
};

export const REDUNDANCY_INFO: Record<Redundancy, { title: string; tag: string; text: string }> = {
  N: { title: "Básico", tag: "N", text: "Justo lo necesario, sin equipos de reserva. Más barato, pero una falla puede detener el sitio." },
  "N+1": {
    title: "Recomendado",
    tag: "N+1",
    text: "Un equipo extra de reserva por cada grupo. Si uno falla, otro toma su lugar. Lo más habitual.",
  },
  "2N": {
    title: "Máximo, misión crítica",
    tag: "2N",
    text: "Todo duplicado: dos sistemas completos e independientes. Para servicios que nunca pueden parar.",
  },
};

export const RISK_LABEL: Record<RiskLevel, string> = {
  critical: "Ya vas tarde",
  high: "Pedir pronto",
  medium: "Atención",
  low: "Con margen",
};

/** Leyenda del semáforo, en palabras. */
export const RISK_HELP: Record<RiskLevel, string> = {
  critical: "La fecha para pedirlo ya pasó: aunque lo pidas hoy, probablemente llegue después de la fecha de arranque.",
  high: "Hay que pedirlo en los próximos 3 meses para llegar a tiempo.",
  medium: "Hay unos meses de margen, pero conviene empezar a cotizar ya.",
  low: "Hay tiempo de sobra. Puedes cotizar con calma y comparar.",
};

export const RISK_ORDER: Record<RiskLevel, number> = { critical: 0, high: 1, medium: 2, low: 3 };

/**
 * Clases Tailwind por nivel de riesgo (semáforo), con los colores de docs/brand-guidelines.md:
 * Crítico #ef4444 (red-500), Alto #f59e0b (amber-500), Medio #38bdf8 (sky-400), Bajo #22c55e (green-500).
 * Siempre van junto a texto (RISK_LABEL), nunca solos.
 */
export const RISK_STYLE: Record<RiskLevel, { dot: string; badge: string; bar: string; text: string }> = {
  critical: {
    dot: "bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.8)]",
    badge: "bg-red-500/15 text-red-300 ring-red-500/40",
    bar: "bg-red-500",
    text: "text-red-400",
  },
  high: {
    dot: "bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.7)]",
    badge: "bg-amber-500/15 text-amber-300 ring-amber-500/40",
    bar: "bg-amber-500",
    text: "text-amber-400",
  },
  medium: {
    dot: "bg-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.6)]",
    badge: "bg-sky-400/15 text-sky-300 ring-sky-400/40",
    bar: "bg-sky-400",
    text: "text-sky-300",
  },
  low: {
    dot: "bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.6)]",
    badge: "bg-green-500/15 text-green-300 ring-green-500/40",
    bar: "bg-green-500",
    text: "text-green-400",
  },
};

export const SUPPLIER_TYPE_LABEL: Record<SupplierType, string> = {
  oem: "Fabricante (OEM)",
  refurbished: "Reacondicionado",
  rental: "Renta",
  distributor: "Distribuidor",
};

export const SUPPLIER_SOURCE_LABEL: Record<"seed" | "web", string> = {
  seed: "Catálogo curado",
  web: "Búsqueda web",
};

export const SUPPLIER_TYPE_STYLE: Record<SupplierType, string> = {
  oem: "bg-sky-500/15 text-sky-300 ring-sky-500/40",
  refurbished: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/40",
  rental: "bg-violet-500/15 text-violet-300 ring-violet-500/40",
  distributor: "bg-zinc-400/15 text-zinc-300 ring-zinc-400/40",
};

export const SUPPLIER_TYPE_HELP: Record<SupplierType, string> = {
  oem: "Fabricante original: el equipo sale nuevo de su fábrica.",
  refurbished: "Equipo usado y restaurado. Suele estar disponible mucho antes y cuesta menos.",
  rental: "Se alquila de forma temporal mientras llega el equipo definitivo.",
  distributor: "Revendedor autorizado: puede tener inventario o acceso a varios fabricantes.",
};
