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
  subtitle?: ReactNode;
  right?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section id={id} className="animate-fade-up scroll-mt-24">
      <div className="mb-4 flex items-end justify-between gap-4 border-b border-white/10 pb-3">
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
