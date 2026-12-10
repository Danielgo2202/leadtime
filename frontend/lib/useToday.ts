import { useSyncExternalStore } from "react";
import { todayUTC } from "./dates";

let cached: number | null = null;
const subscribe = () => () => {};
const getSnapshot = () => (cached ??= todayUTC());
const getServerSnapshot = () => null;

/**
 * Fecha de hoy (UTC, medianoche) solo en el cliente; `null` durante el prerender/hidratación.
 * Evita desajustes de hidratación en textos como "faltan N meses".
 */
export function useToday(): number | null {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
