// Utilidades de fecha. Las fechas ISO "YYYY-MM-DD" se tratan en UTC para evitar corrimientos por zona horaria.

export const DAY_MS = 86_400_000;

export function parseISODate(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return Date.UTC(y, (m ?? 1) - 1, d ?? 1);
}

export function todayUTC(): number {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

const fmt = new Intl.DateTimeFormat("es-MX", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const fmtMonth = new Intl.DateTimeFormat("es-MX", { month: "short", year: "numeric", timeZone: "UTC" });

export function formatDate(iso: string): string {
  return fmt.format(parseISODate(iso)).replace(".", "");
}

export function formatMonth(ms: number): string {
  return fmtMonth.format(ms).replace(".", "");
}

/** Semanas (redondeadas) entre dos timestamps: positivo si `b` es posterior a `a`. */
export function weeksBetween(a: number, b: number): number {
  return Math.round((b - a) / (7 * DAY_MS));
}
