import type { Category, CoolingType, RiskLevel, SupplierType } from "./types";

export const CATEGORY_LABEL: Record<Category, string> = {
  large_power_transformer: "Transformador de potencia (AT)",
  mv_transformer: "Transformador MT/BT",
  mv_switchgear: "Switchgear de media tensión",
  lv_switchgear: "Switchgear de baja tensión",
  generator: "Generadores de respaldo",
  ups: "UPS",
  cdu: "CDU (enfriamiento líquido)",
  chiller: "Chillers",
  busway: "Busway",
};

export const CATEGORY_SHORT: Record<Category, string> = {
  large_power_transformer: "Transf. potencia",
  mv_transformer: "Transf. MT/BT",
  mv_switchgear: "Switchgear MT",
  lv_switchgear: "Switchgear BT",
  generator: "Generadores",
  ups: "UPS",
  cdu: "CDU",
  chiller: "Chillers",
  busway: "Busway",
};

export const COOLING_LABEL: Record<CoolingType, string> = {
  air: "Aire",
  liquid: "Líquido direct-to-chip",
  hybrid: "Híbrido aire/líquido",
  immersion: "Inmersión",
};

export const RISK_LABEL: Record<RiskLevel, string> = {
  critical: "Crítico",
  high: "Alto",
  medium: "Medio",
  low: "Bajo",
};

export const RISK_ORDER: Record<RiskLevel, number> = { critical: 0, high: 1, medium: 2, low: 3 };

/** Clases Tailwind por nivel de riesgo (semáforo). */
export const RISK_STYLE: Record<RiskLevel, { dot: string; badge: string; bar: string; text: string }> = {
  critical: {
    dot: "bg-red-500 shadow-[0_0_10px_rgba(239,68,68,0.8)]",
    badge: "bg-red-500/15 text-red-300 ring-red-500/40",
    bar: "bg-red-500",
    text: "text-red-400",
  },
  high: {
    dot: "bg-orange-500 shadow-[0_0_10px_rgba(249,115,22,0.7)]",
    badge: "bg-orange-500/15 text-orange-300 ring-orange-500/40",
    bar: "bg-orange-500",
    text: "text-orange-400",
  },
  medium: {
    dot: "bg-yellow-400 shadow-[0_0_10px_rgba(250,204,21,0.6)]",
    badge: "bg-yellow-400/15 text-yellow-200 ring-yellow-400/40",
    bar: "bg-yellow-400",
    text: "text-yellow-300",
  },
  low: {
    dot: "bg-green-500 shadow-[0_0_10px_rgba(34,197,94,0.6)]",
    badge: "bg-green-500/15 text-green-300 ring-green-500/40",
    bar: "bg-green-500",
    text: "text-green-400",
  },
};

export const SUPPLIER_TYPE_LABEL: Record<SupplierType, string> = {
  oem: "OEM",
  refurbished: "Reacondicionado",
  rental: "Renta",
  distributor: "Distribuidor",
};

export const SUPPLIER_TYPE_STYLE: Record<SupplierType, string> = {
  oem: "bg-sky-500/15 text-sky-300 ring-sky-500/40",
  refurbished: "bg-emerald-500/15 text-emerald-300 ring-emerald-500/40",
  rental: "bg-violet-500/15 text-violet-300 ring-violet-500/40",
  distributor: "bg-zinc-400/15 text-zinc-300 ring-zinc-400/40",
};
