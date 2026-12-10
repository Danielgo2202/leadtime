// Estado y reglas del formulario guiado → SpecInput (contrato del backend).
import type { CoolingType, Redundancy, SpecInput } from "./types";

export const MAX_MW = 2000;
export const SLIDER_MAX_MW = 500;

export const COUNTRIES: { code: string; name: string }[] = [
  { code: "US", name: "Estados Unidos" },
  { code: "MX", name: "México" },
  { code: "CA", name: "Canadá" },
  { code: "BR", name: "Brasil" },
  { code: "CL", name: "Chile" },
  { code: "CO", name: "Colombia" },
  { code: "AR", name: "Argentina" },
  { code: "PE", name: "Perú" },
  { code: "PA", name: "Panamá" },
  { code: "CR", name: "Costa Rica" },
  { code: "UY", name: "Uruguay" },
  { code: "ES", name: "España" },
  { code: "PT", name: "Portugal" },
  { code: "GB", name: "Reino Unido" },
  { code: "IE", name: "Irlanda" },
  { code: "DE", name: "Alemania" },
  { code: "NL", name: "Países Bajos" },
];

export const US_STATES = [
  "Alabama", "Alaska", "Arizona", "Arkansas", "California", "Colorado", "Connecticut", "Delaware",
  "District of Columbia", "Florida", "Georgia", "Hawaii", "Idaho", "Illinois", "Indiana", "Iowa", "Kansas",
  "Kentucky", "Louisiana", "Maine", "Maryland", "Massachusetts", "Michigan", "Minnesota", "Mississippi",
  "Missouri", "Montana", "Nebraska", "Nevada", "New Hampshire", "New Jersey", "New Mexico", "New York",
  "North Carolina", "North Dakota", "Ohio", "Oklahoma", "Oregon", "Pennsylvania", "Rhode Island",
  "South Carolina", "South Dakota", "Tennessee", "Texas", "Utah", "Vermont", "Virginia", "Washington",
  "West Virginia", "Wisconsin", "Wyoming",
];

export const MX_STATES = [
  "Aguascalientes", "Baja California", "Baja California Sur", "Campeche", "Chiapas", "Chihuahua",
  "Ciudad de México", "Coahuila", "Colima", "Durango", "Estado de México", "Guanajuato", "Guerrero",
  "Hidalgo", "Jalisco", "Michoacán", "Morelos", "Nayarit", "Nuevo León", "Oaxaca", "Puebla", "Querétaro",
  "Quintana Roo", "San Luis Potosí", "Sinaloa", "Sonora", "Tabasco", "Tamaulipas", "Tlaxcala", "Veracruz",
  "Yucatán", "Zacatecas",
];

/** Lista de estados si el país tiene select dependiente; null = texto libre. */
export function regionsFor(country: string): string[] | null {
  if (country === "US") return US_STATES;
  if (country === "MX") return MX_STATES;
  return null;
}

export function countryName(code: string): string {
  return COUNTRIES.find((c) => c.code === code)?.name ?? code;
}

export const MONTHS = [
  "Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio",
  "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre",
];

export interface FormState {
  name: string;
  /** Texto del input numérico (se valida al convertir). */
  mw: string;
  country: string;
  /** Estado (US/MX, del select) o región libre (otros países). */
  region: string;
  city: string;
  cooling: CoolingType;
  /** 0..100, solo se envía con enfriamiento híbrido. */
  liquidPct: number;
  /** null = aún sin elegir (se usa el default calculado con la fecha del cliente). */
  year: number | null;
  month: number | null; // 1..12
  redundancy: Redundancy;
}

export const INITIAL_FORM: FormState = {
  name: "",
  mw: "50",
  country: "US",
  region: "",
  city: "",
  cooling: "air",
  liquidPct: 50,
  year: null,
  month: null,
  redundancy: "N+1",
};

/** Fecha objetivo por defecto: dentro de 24 meses (día 1). */
export function defaultTarget(todayMs: number): { year: number; month: number } {
  const d = new Date(todayMs);
  const total = d.getUTCFullYear() * 12 + d.getUTCMonth() + 24;
  return { year: Math.floor(total / 12), month: (total % 12) + 1 };
}

/** Meses completos entre hoy y el día 1 del mes objetivo (negativo si ya pasó). */
export function monthsUntil(todayMs: number, year: number, month: number): number {
  const d = new Date(todayMs);
  return year * 12 + (month - 1) - (d.getUTCFullYear() * 12 + d.getUTCMonth());
}

const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .trim();

/** Convierte el `form` de un escenario (SpecInput) en el estado del formulario. */
export function formFromSpec(spec: SpecInput): FormState {
  const country = (spec.country || "US").toUpperCase();
  const regions = regionsFor(country);
  const parts = spec.location
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
  let region = "";
  let cityParts = parts;
  if (regions) {
    const idx = parts.findIndex((p) => regions.some((r) => norm(r) === norm(p)));
    if (idx >= 0) {
      region = regions.find((r) => norm(r) === norm(parts[idx]))!;
      cityParts = parts.filter((_, i) => i !== idx);
    }
  } else if (parts.length > 0) {
    region = parts[parts.length - 1];
    cityParts = parts.slice(0, -1);
  }
  // Quita el nombre del país si viene en la ubicación ("Querétaro, México").
  const cname = norm(countryName(country));
  const city = cityParts.filter((p) => norm(p) !== cname && norm(p) !== norm(country)).join(", ");
  const [y, m] = spec.target_energization.split("-").map(Number);
  return {
    name: spec.name ?? "",
    mw: String(spec.it_load_mw),
    country,
    region,
    city,
    cooling: spec.cooling,
    liquidPct: spec.liquid_fraction != null ? Math.round(spec.liquid_fraction * 100) : 50,
    year: Number.isFinite(y) ? y : null,
    month: Number.isFinite(m) ? m : null,
    redundancy: spec.redundancy ?? "N+1",
  };
}

export type FieldErrors = Partial<Record<"mw" | "region" | "date", string>>;

export function parseMw(mw: string): number | null {
  const n = Number(mw.replace(",", "."));
  return Number.isFinite(n) ? n : null;
}

/** Valida y convierte. `todayMs` null = aún no hidratado (no se valida la fecha). */
export function validateForm(
  f: FormState,
  todayMs: number | null,
): { errors: FieldErrors; warning?: string; spec?: SpecInput } {
  const errors: FieldErrors = {};
  const mw = parseMw(f.mw);
  if (f.mw.trim() === "" || mw === null) errors.mw = "Escribe un número de MW (por ejemplo, 50).";
  else if (mw <= 0) errors.mw = "El tamaño tiene que ser mayor que 0 MW.";
  else if (mw > MAX_MW) errors.mw = `El máximo que podemos analizar es ${MAX_MW.toLocaleString("es-MX")} MW.`;

  if (!f.region.trim())
    errors.region = regionsFor(f.country) ? "Elige el estado donde estará el proyecto." : "Escribe la región o ciudad.";

  const dflt = todayMs !== null ? defaultTarget(todayMs) : null;
  const year = f.year ?? dflt?.year ?? null;
  const month = f.month ?? dflt?.month ?? null;
  let warning: string | undefined;
  if (year === null || month === null) errors.date = "Elige el mes y el año.";
  else if (todayMs !== null) {
    const left = monthsUntil(todayMs, year, month);
    if (left < 1) errors.date = "La fecha tiene que ser al menos el mes que viene.";
    else if (left < 12)
      warning = `Faltan solo ${left} ${left === 1 ? "mes" : "meses"}: es muy probable que varios equipos ya no lleguen a tiempo. El análisis te dirá cuáles.`;
  }

  if (Object.keys(errors).length > 0 || mw === null || year === null || month === null) return { errors, warning };

  const location = [f.city.trim(), f.region.trim()].filter(Boolean).join(", ");
  const spec: SpecInput = {
    name: f.name.trim() || null,
    it_load_mw: mw,
    location,
    country: f.country,
    cooling: f.cooling,
    target_energization: `${year}-${String(month).padStart(2, "0")}-01`,
    redundancy: f.redundancy,
    liquid_fraction: f.cooling === "hybrid" ? f.liquidPct / 100 : null,
  };
  return { errors, warning, spec };
}

/** Equivalencias entendibles para el tamaño. PUE 1.3 y ~800 hogares por MW (consumo promedio). */
export function sizeInfo(mw: number): { label: string; detail: string; homes: number } {
  const raw = mw * 1.3 * 800;
  const mag = Math.pow(10, Math.max(0, Math.floor(Math.log10(Math.max(raw, 1))) - 1));
  const homes = Math.round(raw / mag) * mag; // 2 cifras significativas
  if (mw < 5) return { label: "Pequeño", detail: "Una sala de servidores grande o un sitio local.", homes };
  if (mw < 30) return { label: "Mediano", detail: "Un data center empresarial o de nube regional.", homes };
  if (mw < 100) return { label: "Grande", detail: "Un data center que alquila espacio a varias empresas, o de nube a gran escala.", homes };
  return { label: "Gigante", detail: "Un campus enorme, típico de nube o entrenamiento de IA.", homes };
}
