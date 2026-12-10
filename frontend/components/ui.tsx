import type { ReactNode } from "react";
import { RISK_LABEL, RISK_STYLE } from "@/lib/labels";
import type { RiskItem, RiskLevel } from "@/lib/types";

export type RiskFilter = "all" | RiskLevel;
const FILTER_LEVELS: RiskLevel[] = ["critical", "high", "medium", "low"];

export function RiskFilterBar({
  items,
  value,
  onChange,
}: {
  items: RiskItem[];
  value: RiskFilter;
  onChange: (next: RiskFilter) => void;
}) {
  const counts: Record<RiskLevel, number> = { critical: 0, high: 0, medium: 0, low: 0 };
  items.forEach((i) => counts[i.risk]++);

  return (
    <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar por nivel de riesgo">
      <button
        type="button"
        onClick={() => onChange("all")}
        aria-pressed={value === "all"}
        className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-[border-color,background-color,color,transform] duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 motion-reduce:transition-none ${
          value === "all"
            ? "border-amber-400/70 bg-amber-400/15 text-amber-200"
            : "border-white/10 bg-white/[0.02] text-zinc-300 hover:border-white/25 hover:text-zinc-100"
        }`}
      >
        <span>Todos</span>
        <span className="font-mono text-[11px] tabular-nums text-zinc-400">{items.length}</span>
      </button>
      {FILTER_LEVELS.map((lvl) => {
        const active = value === lvl;
        const st = RISK_STYLE[lvl];
        return (
          <button
            key={lvl}
            type="button"
            onClick={() => onChange(active ? "all" : lvl)}
            aria-pressed={active}
            className={`inline-flex min-h-[34px] items-center gap-1.5 rounded-md border px-2.5 py-1 text-xs font-medium transition-[border-color,background-color,color,transform] duration-150 ease-out active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 motion-reduce:transition-none ${
              active
                ? `border-current bg-white/[0.08] ${st.text}`
                : "border-white/10 bg-white/[0.02] text-zinc-300 hover:border-white/25 hover:text-zinc-100"
            }`}
          >
            <RiskIcon level={lvl} className={`h-3.5 w-3.5 shrink-0 ${st.text}`} />
            <span>{RISK_LABEL[lvl]}</span>
            <span className="font-mono text-[11px] tabular-nums text-zinc-400">{counts[lvl]}</span>
          </button>
        );
      })}
    </div>
  );
}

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
  subtitle?: string;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="animate-fade-up scroll-mt-20">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-3 border-b border-white/[0.08] pb-2">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          {index && <span className="font-mono text-xs font-semibold tabular-nums text-amber-400/90">{index}</span>}
          <h2 className="text-lg font-semibold tracking-tight text-zinc-100">{title}</h2>
          {subtitle && <span className="text-sm text-zinc-400">{subtitle}</span>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

export function Panel({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`rounded-lg border border-white/[0.08] bg-[#11141a]/90 backdrop-blur-sm ${className}`}>
      {children}
    </div>
  );
}

export function Badge({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center gap-1 whitespace-nowrap rounded px-1.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ring-1 ring-inset ${className}`}
    >
      {children}
    </span>
  );
}

export function Spinner({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-amber-400/30 border-t-amber-400 motion-reduce:animate-none ${className}`}
      aria-hidden="true"
    />
  );
}

export function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={`h-4 w-4 shrink-0 text-zinc-400 transition-transform duration-150 ease-out motion-reduce:transition-none ${
        open ? "rotate-90" : ""
      }`}
      fill="currentColor"
      aria-hidden="true"
    >
      <path d="M7.2 4.2a.75.75 0 0 1 1.06 0l5.25 5.25a.75.75 0 0 1 0 1.06L8.26 15.8a.75.75 0 1 1-1.06-1.06L11.94 10 7.2 5.26a.75.75 0 0 1 0-1.06Z" />
    </svg>
  );
}

/** Icono semántico por nivel de riesgo para nunca depender solo del color. */
export function RiskIcon({ level, className = "h-3.5 w-3.5 shrink-0" }: { level: RiskLevel; className?: string }) {
  if (level === "critical") {
    return (
      <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M8.5 2.6a1.7 1.7 0 0 1 3 0l6.3 11.4A1.7 1.7 0 0 1 16.3 16.5H3.7A1.7 1.7 0 0 1 2.2 14L8.5 2.6ZM10 6.5a.75.75 0 0 1 .75.75v3.5a.75.75 0 0 1-1.5 0v-3.5A.75.75 0 0 1 10 6.5Zm0 7.5a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
          clipRule="evenodd"
        />
      </svg>
    );
  }
  if (level === "high") {
    return (
      <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm-.75-11.25a.75.75 0 0 1 1.5 0v4.5a.75.75 0 0 1-1.5 0v-4.5Zm.75 7.75a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z"
          clipRule="evenodd"
        />
      </svg>
    );
  }
  if (level === "medium") {
    return (
      <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true">
        <path
          fillRule="evenodd"
          d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm-3-8a.75.75 0 0 1 .75-.75h4.5a.75.75 0 0 1 0 1.5h-4.5A.75.75 0 0 1 7 10Z"
          clipRule="evenodd"
        />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 20 20" fill="currentColor" className={className} aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M10 18a8 8 0 1 0 0-16 8 8 0 0 0 0 16Zm3.7-9.3a.75.75 0 0 0-1.06-1.06L9 11.28 7.36 9.64a.75.75 0 0 0-1.06 1.06l2.17 2.17a.75.75 0 0 0 1.06 0l4.17-4.17Z"
        clipRule="evenodd"
      />
    </svg>
  );
}
