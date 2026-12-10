import type { ReactNode } from "react";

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
      <div className="mb-3 flex items-end justify-between gap-4 border-b border-white/10 pb-2">
        <div className="flex items-baseline gap-3">
          {index && <span className="font-mono text-xs font-semibold text-amber-400/80">{index}</span>}
          <h2 className="text-lg font-semibold tracking-tight text-zinc-100">{title}</h2>
          {subtitle && <span className="text-sm text-zinc-500">{subtitle}</span>}
        </div>
        {right}
      </div>
      {children}
    </section>
  );
}

export function Panel({ className = "", children }: { className?: string; children: ReactNode }) {
  return (
    <div className={`rounded-lg border border-white/10 bg-zinc-900/60 backdrop-blur-sm ${className}`}>{children}</div>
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
      className={`inline-block h-3.5 w-3.5 animate-spin rounded-full border-2 border-amber-400/30 border-t-amber-400 ${className}`}
      aria-hidden
    />
  );
}

export function Chevron({ open }: { open: boolean }) {
  return (
    <svg
      viewBox="0 0 20 20"
      className={`h-4 w-4 shrink-0 text-zinc-500 transition-transform ${open ? "rotate-90" : ""}`}
      fill="currentColor"
      aria-hidden
    >
      <path d="M7.2 4.2a.75.75 0 0 1 1.06 0l5.25 5.25a.75.75 0 0 1 0 1.06L8.26 15.8a.75.75 0 1 1-1.06-1.06L11.94 10 7.2 5.26a.75.75 0 0 1 0-1.06Z" />
    </svg>
  );
}
