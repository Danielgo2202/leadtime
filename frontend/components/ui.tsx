import type { ReactNode } from "react";
import { RISK_LABEL, RISK_STYLE } from "@/lib/labels";
import type { RiskLevel } from "@/lib/types";

export function Section({
  id,
  index,
  title,
  subtitle,
  right,
  children,
}: {
  id?: string;
  index?: string;
  title: string;
  subtitle?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="animate-fade-up scroll-mt-24">
      <div className="mb-4 flex flex-wrap items-end justify-between gap-x-4 gap-y-2 border-b border-white/10 pb-3">
        <div className="min-w-0">
          <div className="flex items-baseline gap-3">
            {index && <span className="font-mono text-sm font-semibold text-amber-400/80">{index}</span>}
            <h2 className="text-2xl font-semibold tracking-tight text-zinc-50">{title}</h2>
          </div>
          {subtitle && <p className="mt-1 text-base text-zinc-400">{subtitle}</p>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

export function Panel({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`rounded-xl border border-white/10 bg-zinc-900/70 backdrop-blur-sm ${className}`}>{children}</div>
  );
}

export function Badge({
  className = "",
  title,
  children,
}: {
  className?: string;
  title?: string;
  children: ReactNode;
}) {
  return (
    <span
      title={title}
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-semibold ring-1 ring-inset ${className}`}
    >
      {children}
    </span>
  );
}

/** Texto de ayuda gris bajo un campo o título. */
export function Help({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <p className={`text-[15px] leading-relaxed text-zinc-400 ${className}`}>{children}</p>;
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-block h-4 w-4 animate-spin rounded-full border-2 border-amber-400/30 border-t-amber-400 ${className}`}
      aria-hidden
    />
  );
}

export function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={`h-5 w-5 shrink-0 text-zinc-400 transition-transform ${open ? "rotate-90" : ""}`}
      fill="currentColor"
      aria-hidden
    >
      <path d="M7.2 4.2a.75.75 0 0 1 1.06 0l5.25 5.25a.75.75 0 0 1 0 1.06L8.26 15.8a.75.75 0 1 1-1.06-1.06L11.94 10 7.2 5.26a.75.75 0 0 1 0-1.06Z" />
    </svg>
  );
}

export function CheckIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden>
      <path
        fillRule="evenodd"
        d="M16.7 5.3a1 1 0 0 1 0 1.4l-7.5 7.5a1 1 0 0 1-1.4 0L3.3 9.7a1 1 0 1 1 1.4-1.4l3.8 3.8 6.8-6.8a1 1 0 0 1 1.4 0Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

/** Interruptor accesible (role="switch"). */
export function Toggle({
  checked,
  onChange,
  label,
  hint,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label: string;
  hint?: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      title={hint}
      className="group inline-flex items-center gap-3 text-left disabled:cursor-not-allowed disabled:opacity-50"
    >
      <span
        className={`relative h-6 w-11 shrink-0 rounded-full border transition ${
          checked ? "border-amber-400 bg-amber-400/80" : "border-white/20 bg-zinc-800"
        }`}
      >
        <span
          className={`absolute top-0.5 h-[18px] w-[18px] rounded-full bg-zinc-50 shadow transition-all ${
            checked ? "left-[22px]" : "left-0.5"
          }`}
        />
      </span>
      <span>
        <span className="block text-[15px] font-medium text-zinc-200">{label}</span>
        {hint && <span className="block text-sm text-zinc-500">{hint}</span>}
      </span>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Filtro por nivel de riesgo (compartido por la tabla y el calendario)
// ---------------------------------------------------------------------------
export const RISK_LEVELS: RiskLevel[] = ["critical", "high", "medium", "low"];

/** Conjunto vacío = todos los niveles visibles. */
export function RiskFilter({
  counts,
  selected,
  onChange,
}: {
  counts: Record<RiskLevel, number>;
  selected: Set<RiskLevel>;
  onChange: (next: Set<RiskLevel>) => void;
}) {
  const total = RISK_LEVELS.reduce((n, l) => n + counts[l], 0);
  const toggle = (lvl: RiskLevel) => {
    const next = new Set(selected);
    if (next.has(lvl)) next.delete(lvl);
    else next.add(lvl);
    onChange(next.size === RISK_LEVELS.length ? new Set() : next);
  };
  const chip =
    "inline-flex min-h-9 items-center gap-2 rounded-full border px-3.5 py-1.5 text-sm font-medium transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <div role="group" aria-label="Mostrar solo estos niveles del semáforo" className="flex flex-wrap items-center gap-2">
      <span className="mr-1 text-sm text-zinc-400">Mostrar:</span>
      <button
        type="button"
        aria-pressed={selected.size === 0}
        onClick={() => onChange(new Set())}
        className={`${chip} ${
          selected.size === 0 ? "border-amber-400/70 bg-amber-400/15 text-amber-200" : "border-white/15 text-zinc-300 hover:border-white/30"
        }`}
      >
        Todos <span className="font-mono text-xs opacity-80">{total}</span>
      </button>
      {RISK_LEVELS.map((lvl) => {
        const on = selected.has(lvl);
        return (
          <button
            key={lvl}
            type="button"
            aria-pressed={on}
            disabled={counts[lvl] === 0 && !on}
            onClick={() => toggle(lvl)}
            className={`${chip} ${on ? `border-white/30 bg-white/[0.06] ${RISK_STYLE[lvl].text}` : "border-white/15 text-zinc-300 hover:border-white/30"}`}
          >
            <span className={`h-2.5 w-2.5 rounded-full ${RISK_STYLE[lvl].bar}`} aria-hidden />
            {RISK_LABEL[lvl]} <span className="font-mono text-xs opacity-80">{counts[lvl]}</span>
          </button>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Iconos (SVG 20×20, currentColor)
// ---------------------------------------------------------------------------
export function ShieldCheckIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden>
      <path
        fillRule="evenodd"
        d="M9.66 1.58a.75.75 0 0 1 .68 0l6.25 3.13c.25.12.41.38.41.66v3.38c0 4.1-2.6 7.47-6.78 9.65a.5.5 0 0 1-.44 0C5.6 16.22 3 12.85 3 8.75V5.37c0-.28.16-.54.41-.66l6.25-3.13Zm3.62 6.1a.75.75 0 0 0-1.06-1.06L9 9.84 7.78 8.62a.75.75 0 0 0-1.06 1.06l1.75 1.75a.75.75 0 0 0 1.06 0l3.75-3.75Z"
        clipRule="evenodd"
      />
    </svg>
  );
}

export function CopyIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden>
      <path d="M7 3.5A1.5 1.5 0 0 1 8.5 2h6A1.5 1.5 0 0 1 16 3.5v9a1.5 1.5 0 0 1-1.5 1.5h-6A1.5 1.5 0 0 1 7 12.5v-9Z" />
      <path d="M4 6.5A1.5 1.5 0 0 1 5.5 5H6v7.5A2.5 2.5 0 0 0 8.5 15H13v.5a1.5 1.5 0 0 1-1.5 1.5h-6A1.5 1.5 0 0 1 4 15.5v-9Z" />
    </svg>
  );
}

export function DownloadIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden>
      <path d="M10.75 2.75a.75.75 0 0 0-1.5 0v8.69L6.28 8.47a.75.75 0 0 0-1.06 1.06l4.25 4.25a.75.75 0 0 0 1.06 0l4.25-4.25a.75.75 0 1 0-1.06-1.06l-2.97 2.97V2.75Z" />
      <path d="M3.5 12.75a.75.75 0 0 0-1.5 0v2.5A2.75 2.75 0 0 0 4.75 18h10.5A2.75 2.75 0 0 0 18 15.25v-2.5a.75.75 0 0 0-1.5 0v2.5c0 .69-.56 1.25-1.25 1.25H4.75c-.69 0-1.25-.56-1.25-1.25v-2.5Z" />
    </svg>
  );
}
