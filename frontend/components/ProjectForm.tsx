"use client";

import { useState, type ReactNode } from "react";
import {
  COUNTRIES,
  defaultTarget,
  MAX_MW,
  MONTHS,
  monthsUntil,
  parseMw,
  regionsFor,
  sizeInfo,
  SLIDER_MAX_MW,
  validateForm,
  type FormState,
} from "@/lib/form";
import { COOLING_HELP, COOLING_LABEL, REDUNDANCY_INFO } from "@/lib/labels";
import type { AnalyzeRequest, CoolingType, Redundancy, Scenario } from "@/lib/types";
import { CheckIcon, Help, Panel, Spinner, Toggle } from "./ui";

export type InputMode = "form" | "text";

const COOLINGS: CoolingType[] = ["air", "liquid", "hybrid", "immersion"];
const REDUNDANCIES: Redundancy[] = ["N", "N+1", "2N"];
const SIZE_PRESETS = [5, 20, 50, 100, 200];

const inputCls =
  "w-full rounded-lg border bg-black/40 px-4 py-3 text-[17px] text-zinc-100 placeholder:text-zinc-600 focus:border-amber-400/70 focus:outline-none focus:ring-2 focus:ring-amber-400/25 disabled:opacity-60";
const okBorder = "border-white/15";
const errBorder = "border-red-500/70";

export function ProjectForm({
  form,
  onFormChange,
  mode,
  onModeChange,
  text,
  onTextChange,
  textLength,
  maxChars,
  scenarios,
  scenarioError,
  selectedScenario,
  onSelectScenario,
  onAnalyze,
  onCancel,
  running,
  today,
  demoPace,
  onDemoPaceChange,
  showPaceToggle,
}: {
  form: FormState;
  onFormChange: (f: FormState) => void;
  mode: InputMode;
  onModeChange: (m: InputMode) => void;
  text: string;
  onTextChange: (t: string) => void;
  textLength: number;
  maxChars: number;
  scenarios: Scenario[];
  scenarioError: string | null;
  selectedScenario: string | null;
  onSelectScenario: (s: Scenario) => void;
  onAnalyze: (req: AnalyzeRequest) => void;
  onCancel: () => void;
  running: boolean;
  today: number | null;
  demoPace: boolean;
  onDemoPaceChange: (v: boolean) => void;
  showPaceToggle: boolean;
}) {
  const [submitted, setSubmitted] = useState(false);
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const { errors, warning, spec } = validateForm(form, today);
  const show = (k: keyof typeof errors) => (submitted || touched[k] ? errors[k] : undefined);
  const set = (patch: Partial<FormState>) => onFormChange({ ...form, ...patch });
  const touch = (k: string) => setTouched((t) => (t[k] ? t : { ...t, [k]: true }));

  const tooLong = textLength > maxChars;
  const textOk = textLength > 0 && !tooLong;
  const errorCount = Object.keys(errors).length;

  const submit = () => {
    if (running) return;
    if (mode === "text") {
      if (textOk) onAnalyze({ text: text.trim() });
      else setSubmitted(true);
      return;
    }
    if (spec) onAnalyze({ spec });
    else setSubmitted(true);
  };

  return (
    <Panel className="overflow-hidden">
      {/* Encabezado + pestañas */}
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 px-7 pt-6">
        <div className="pb-4">
          <h1 className="text-[28px] font-semibold tracking-tight text-zinc-50">Cuéntanos de tu proyecto</h1>
          <Help className="mt-1">
            Responde 5 preguntas sencillas. En menos de un minuto verás qué equipos pedir, cuándo y a quién.
          </Help>
        </div>
        <div role="tablist" aria-label="Forma de describir el proyecto" className="flex gap-1">
          <TabButton active={mode === "form"} onClick={() => onModeChange("form")} disabled={running}>
            Formulario guiado
          </TabButton>
          <TabButton active={mode === "text"} onClick={() => onModeChange("text")} disabled={running}>
            Describir con texto <span className="ml-1 text-xs text-zinc-500">(avanzado)</span>
          </TabButton>
        </div>
      </div>

      <div className="space-y-7 px-7 py-6">
        {/* Ejemplos */}
        <div>
          <div className="mb-2.5 text-[15px] text-zinc-400">
            <span className="font-semibold text-zinc-200">¿Quieres ver cómo funciona?</span> Elige un ejemplo y se
            rellenará todo por ti:
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            {scenarios.map((s) => {
              const active = selectedScenario === s.id;
              return (
                <button
                  key={s.id}
                  type="button"
                  disabled={running}
                  onClick={() => onSelectScenario(s)}
                  className={`flex items-center gap-3 rounded-lg border px-4 py-3 text-left text-[15px] leading-snug transition disabled:cursor-not-allowed disabled:opacity-50 ${
                    active
                      ? "border-amber-400/80 bg-amber-400/15 text-amber-100"
                      : "border-white/10 bg-white/[0.03] text-zinc-200 hover:border-amber-400/50 hover:bg-white/[0.05]"
                  }`}
                >
                  <span
                    className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full border ${
                      active ? "border-amber-400 bg-amber-400 text-zinc-950" : "border-white/20 text-zinc-500"
                    }`}
                  >
                    {active ? <CheckIcon /> : <span className="text-xs">Ej.</span>}
                  </span>
                  {s.label}
                </button>
              );
            })}
            {scenarios.length === 0 && !scenarioError && (
              <span className="text-[15px] text-zinc-500">Cargando ejemplos…</span>
            )}
            {scenarioError && (
              <span className="col-span-3 text-[15px] text-red-300">
                Los ejemplos no están disponibles por ahora. Puedes llenar el formulario igualmente.
              </span>
            )}
          </div>
        </div>

        {mode === "form" ? (
          <fieldset disabled={running} className="space-y-6">
            {/* Nombre */}
            <div className="grid items-center gap-4 md:grid-cols-[260px_1fr] md:gap-6">
              <label htmlFor="f-name" className="text-lg font-semibold text-zinc-100">
                Nombre del proyecto <span className="text-sm font-normal text-zinc-500">(opcional)</span>
              </label>
              <input
                id="f-name"
                value={form.name}
                maxLength={120}
                onChange={(e) => set({ name: e.target.value })}
                placeholder="Ej.: Campus Norte"
                className={`${inputCls} ${okBorder}`}
              />
            </div>

            <div className="grid gap-5 md:grid-cols-2">
              <SizeField form={form} set={set} error={show("mw")} onBlur={() => touch("mw")} />
              <LocationField form={form} set={set} error={show("region")} onBlur={() => touch("region")} />
            </div>

            <CoolingField form={form} set={set} />

            <div className="grid gap-5 md:grid-cols-2">
              <DateField form={form} set={set} today={today} error={show("date")} warning={warning} />
              <RedundancyField form={form} set={set} />
            </div>
          </fieldset>
        ) : (
          <div>
            <label htmlFor="project-text" className="mb-1 block text-lg font-semibold text-zinc-100">
              Describe tu proyecto con tus palabras
            </label>
            <Help className="mb-3">
              Incluye el tamaño en MW, la ciudad, el tipo de enfriamiento y la fecha en que quieres operar. Si falta
              algo, lo supondremos y te lo diremos.
            </Help>
            <textarea
              id="project-text"
              value={text}
              onChange={(e) => onTextChange(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) submit();
              }}
              rows={4}
              disabled={running}
              placeholder="Ej.: 100 MW en Dallas, Texas, enfriamiento líquido, queremos operar en el último trimestre de 2027, con respaldo N+1"
              aria-invalid={tooLong}
              className={`${inputCls} resize-none leading-relaxed ${tooLong || (submitted && !textOk) ? errBorder : okBorder}`}
            />
            <div className="mt-1.5 flex justify-between text-sm">
              <span className="text-red-300">
                {submitted && textLength === 0 && "Escribe una descripción o elige un ejemplo."}
                {tooLong && "El texto es demasiado largo; resúmelo un poco."}
              </span>
              <span className={`font-mono ${tooLong ? "text-red-400" : "text-zinc-600"}`}>
                {textLength.toLocaleString("es-MX")} / {maxChars.toLocaleString("es-MX")}
              </span>
            </div>
          </div>
        )}
      </div>

      {/* Barra de acción */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-t border-white/10 bg-black/25 px-7 py-5">
        <div className="min-w-0">
          {showPaceToggle && (
            <Toggle
              checked={demoPace}
              onChange={onDemoPaceChange}
              disabled={running}
              label="Ritmo de presentación"
              hint={demoPace ? "Más pausado (~20 s) para explicarlo en pantalla" : "A máxima velocidad"}
            />
          )}
        </div>
        <div className="flex items-center gap-4">
          {mode === "form" && submitted && errorCount > 0 && !running && (
            <span className="text-[15px] text-red-300">
              Revisa {errorCount === 1 ? "el campo marcado" : `los ${errorCount} campos marcados`} en rojo.
            </span>
          )}
          {running ? (
            <button
              type="button"
              onClick={onCancel}
              className="inline-flex items-center gap-3 rounded-xl border border-white/20 px-7 py-4 text-lg font-semibold text-zinc-100 hover:bg-white/5"
            >
              <Spinner /> Analizando… Cancelar
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              className="inline-flex items-center gap-3 rounded-xl bg-amber-400 px-9 py-4 text-lg font-bold text-zinc-950 shadow-[0_0_32px_rgba(245,165,36,0.3)] transition hover:bg-amber-300 focus:outline-none focus:ring-4 focus:ring-amber-400/40"
            >
              Analizar mi proyecto
              <svg viewBox="0 0 20 20" fill="currentColor" className="h-5 w-5" aria-hidden>
                <path d="M3 10a.75.75 0 0 1 .75-.75h10.64l-4.2-4.2a.75.75 0 1 1 1.06-1.06l5.48 5.48a.75.75 0 0 1 0 1.06l-5.48 5.48a.75.75 0 1 1-1.06-1.06l4.2-4.2H3.75A.75.75 0 0 1 3 10Z" />
              </svg>
            </button>
          )}
        </div>
      </div>
    </Panel>
  );
}

// ---------------------------------------------------------------------------
// Piezas
// ---------------------------------------------------------------------------

function TabButton({
  active,
  onClick,
  disabled,
  children,
}: {
  active: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      disabled={disabled}
      onClick={onClick}
      className={`-mb-px rounded-t-lg border-x border-t px-5 py-2.5 text-[15px] font-semibold transition disabled:cursor-not-allowed ${
        active
          ? "border-white/10 bg-zinc-900 text-amber-300 shadow-[inset_0_2px_0_#f5a524]"
          : "border-transparent text-zinc-400 hover:text-zinc-200"
      }`}
    >
      {children}
    </button>
  );
}

function Field({
  n,
  title,
  help,
  error,
  children,
  className = "",
}: {
  n: number;
  title: string;
  help: ReactNode;
  error?: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border p-5 ${error ? "border-red-500/50 bg-red-500/[0.04]" : "border-white/10 bg-black/20"} ${className}`}
    >
      <div className="mb-1 flex items-center gap-3">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-amber-400/15 font-mono text-sm font-bold text-amber-300 ring-1 ring-amber-400/40">
          {n}
        </span>
        <h3 className="text-lg font-semibold text-zinc-100">{title}</h3>
      </div>
      <Help className="mb-4 pl-10">{help}</Help>
      {children}
      {error && (
        <p role="alert" className="mt-3 flex items-center gap-2 text-[15px] font-medium text-red-300">
          <span aria-hidden>●</span> {error}
        </p>
      )}
    </div>
  );
}

type SetForm = (patch: Partial<FormState>) => void;

function SizeField({
  form,
  set,
  error,
  onBlur,
}: {
  form: FormState;
  set: SetForm;
  error?: string;
  onBlur: () => void;
}) {
  const mw = parseMw(form.mw);
  const valid = mw !== null && mw > 0 && mw <= MAX_MW;
  const info = valid ? sizeInfo(mw) : null;
  return (
    <Field
      n={1}
      title="¿De qué tamaño es?"
      help={
        <>
          En <b className="text-zinc-300">MW de carga IT</b>: la electricidad que consumen solo los servidores. El
          edificio completo (enfriamiento, luces) usa alrededor de un 30% más.
        </>
      }
      error={error}
    >
      <div className="flex items-center gap-4">
        <input
          type="range"
          min={1}
          max={SLIDER_MAX_MW}
          step={1}
          value={valid ? Math.min(mw, SLIDER_MAX_MW) : 1}
          onChange={(e) => set({ mw: e.target.value })}
          aria-label="Tamaño en MW (deslizador)"
          className="h-2 flex-1 cursor-pointer accent-amber-400"
        />
        <div className="relative w-36 shrink-0">
          <input
            type="number"
            inputMode="decimal"
            min={0.1}
            max={MAX_MW}
            step="any"
            value={form.mw}
            onChange={(e) => set({ mw: e.target.value })}
            onBlur={onBlur}
            aria-label="Tamaño en MW"
            aria-invalid={!!error}
            className={`${inputCls} pr-14 text-right font-mono text-xl font-semibold ${error ? errBorder : okBorder}`}
          />
          <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-[15px] text-zinc-500">
            MW
          </span>
        </div>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {SIZE_PRESETS.map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => set({ mw: String(p) })}
            className={`rounded-full border px-3 py-1 text-sm transition ${
              mw === p ? "border-amber-400/70 bg-amber-400/15 text-amber-200" : "border-white/10 text-zinc-400 hover:text-zinc-100"
            }`}
          >
            {p} MW
          </button>
        ))}
      </div>
      {info && (
        <div className="mt-4 rounded-lg border border-amber-400/20 bg-amber-400/[0.05] px-4 py-3">
          <div className="flex items-baseline gap-2">
            <span className="shrink-0 whitespace-nowrap text-lg font-semibold text-amber-200">{info.label}</span>
            <span className="text-[15px] text-zinc-400">· {info.detail}</span>
          </div>
          <div className="mt-0.5 text-[15px] text-zinc-300">
            Consume tanta electricidad como <b className="text-zinc-50">≈ {info.homes.toLocaleString("es-MX")} hogares</b>.
          </div>
        </div>
      )}
    </Field>
  );
}

function LocationField({
  form,
  set,
  error,
  onBlur,
}: {
  form: FormState;
  set: SetForm;
  error?: string;
  onBlur: () => void;
}) {
  const regions = regionsFor(form.country);
  return (
    <Field
      n={2}
      title="¿Dónde estará?"
      help="La ubicación cambia qué proveedores pueden llegar y cuánto tardan los envíos."
      error={error}
    >
      <div className="space-y-3">
        <div>
          <label htmlFor="f-country" className="mb-1 block text-sm font-medium text-zinc-400">
            País
          </label>
          <select
            id="f-country"
            value={form.country}
            onChange={(e) => set({ country: e.target.value, region: "" })}
            className={`${inputCls} ${okBorder}`}
          >
            {COUNTRIES.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="f-region" className="mb-1 block text-sm font-medium text-zinc-400">
              {regions ? "Estado" : "Región o provincia"}
            </label>
            {regions ? (
              <select
                id="f-region"
                value={form.region}
                onChange={(e) => set({ region: e.target.value })}
                onBlur={onBlur}
                aria-invalid={!!error}
                className={`${inputCls} ${error ? errBorder : okBorder}`}
              >
                <option value="">Elige un estado…</option>
                {regions.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            ) : (
              <input
                id="f-region"
                value={form.region}
                maxLength={80}
                onChange={(e) => set({ region: e.target.value })}
                onBlur={onBlur}
                placeholder="Ej.: Santiago"
                aria-invalid={!!error}
                className={`${inputCls} ${error ? errBorder : okBorder}`}
              />
            )}
          </div>
          <div>
            <label htmlFor="f-city" className="mb-1 block text-sm font-medium text-zinc-400">
              Ciudad <span className="text-zinc-600">(opcional)</span>
            </label>
            <input
              id="f-city"
              value={form.city}
              maxLength={80}
              onChange={(e) => set({ city: e.target.value })}
              placeholder="Ej.: Dallas"
              className={`${inputCls} ${okBorder}`}
            />
          </div>
        </div>
      </div>
    </Field>
  );
}

function CoolingField({ form, set }: { form: FormState; set: SetForm }) {
  return (
    <Field
      n={3}
      title="¿Cómo se enfriarán los servidores?"
      help="Los servidores generan mucho calor. El método de enfriamiento decide qué equipos de clima necesitas."
    >
      <div role="radiogroup" aria-label="Tipo de enfriamiento" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {COOLINGS.map((c) => {
          const active = form.cooling === c;
          return (
            <button
              key={c}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => set({ cooling: c })}
              className={`relative flex flex-col items-start rounded-xl border p-4 text-left transition ${
                active
                  ? "border-amber-400 bg-amber-400/[0.10] shadow-[0_0_0_1px_#f5a524]"
                  : "border-white/10 bg-white/[0.02] hover:border-white/25"
              }`}
            >
              {active && (
                <span className="absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full bg-amber-400 text-zinc-950">
                  <CheckIcon />
                </span>
              )}
              <CoolingIcon type={c} active={active} />
              <span className="mt-3 text-lg font-semibold text-zinc-50">{COOLING_LABEL[c]}</span>
              <span className={`text-[15px] font-medium ${active ? "text-amber-200" : "text-zinc-300"}`}>
                {COOLING_HELP[c].title}
              </span>
              <span className="mt-1 text-sm leading-relaxed text-zinc-400">{COOLING_HELP[c].text}</span>
            </button>
          );
        })}
      </div>
      {form.cooling === "hybrid" && (
        <div className="mt-4 flex items-center gap-4 rounded-lg border border-white/10 bg-black/30 px-4 py-3">
          <label htmlFor="f-liquid" className="shrink-0 text-[15px] text-zinc-300">
            ¿Qué parte va con líquido?
          </label>
          <input
            id="f-liquid"
            type="range"
            min={10}
            max={90}
            step={5}
            value={form.liquidPct}
            onChange={(e) => set({ liquidPct: Number(e.target.value) })}
            className="h-2 flex-1 cursor-pointer accent-amber-400"
          />
          <span className="w-44 shrink-0 text-right text-[15px] text-zinc-200">
            <b className="font-mono text-amber-300">{form.liquidPct}%</b> líquido · {100 - form.liquidPct}% aire
          </span>
        </div>
      )}
    </Field>
  );
}

function DateField({
  form,
  set,
  today,
  error,
  warning,
}: {
  form: FormState;
  set: SetForm;
  today: number | null;
  error?: string;
  warning?: string;
}) {
  const dflt = today !== null ? defaultTarget(today) : null;
  const year = form.year ?? dflt?.year ?? null;
  const month = form.month ?? dflt?.month ?? null;
  const firstYear = today !== null ? new Date(today).getUTCFullYear() : null;
  const years = firstYear !== null ? Array.from({ length: 8 }, (_, i) => firstYear + i) : [];
  if (year !== null && !years.includes(year)) years.push(year);
  const left = today !== null && year !== null && month !== null ? monthsUntil(today, year, month) : null;

  return (
    <Field
      n={4}
      title="¿Cuándo quieres empezar a operar?"
      help={
        <>
          La <b className="text-zinc-300">energización</b> es el día en que el sitio recibe electricidad y puede
          encender servidores. Todo debe estar instalado antes.
        </>
      }
      error={error}
    >
      <div className="grid grid-cols-[1fr_130px] gap-3">
        <div>
          <label htmlFor="f-month" className="mb-1 block text-sm font-medium text-zinc-400">
            Mes
          </label>
          <select
            id="f-month"
            value={month ?? ""}
            onChange={(e) => set({ month: Number(e.target.value), year })}
            disabled={today === null}
            className={`${inputCls} ${error ? errBorder : okBorder}`}
          >
            {month === null && <option value="">—</option>}
            {MONTHS.map((m, i) => (
              <option key={m} value={i + 1}>
                {m}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="f-year" className="mb-1 block text-sm font-medium text-zinc-400">
            Año
          </label>
          <select
            id="f-year"
            value={year ?? ""}
            onChange={(e) => set({ year: Number(e.target.value), month })}
            disabled={today === null}
            className={`${inputCls} ${error ? errBorder : okBorder}`}
          >
            {year === null && <option value="">—</option>}
            {years.map((y) => (
              <option key={y} value={y}>
                {y}
              </option>
            ))}
          </select>
        </div>
      </div>
      {left !== null && left >= 1 && (
        <div className="mt-4 flex items-baseline gap-2">
          <span className="font-mono text-4xl font-bold text-amber-300">{left}</span>
          <span className="text-lg text-zinc-300">{left === 1 ? "mes" : "meses"} desde hoy</span>
          {left >= 12 && <span className="text-[15px] text-zinc-500">(≈ {(left / 12).toFixed(1).replace(".0", "")} años)</span>}
        </div>
      )}
      {warning && !error && (
        <p className="mt-3 rounded-lg border border-orange-500/40 bg-orange-500/10 px-3 py-2 text-[15px] text-orange-200">
          {warning}
        </p>
      )}
    </Field>
  );
}

function RedundancyField({ form, set }: { form: FormState; set: SetForm }) {
  return (
    <Field
      n={5}
      title="¿Cuánto respaldo necesitas?"
      help="La redundancia son equipos de reserva para que una falla no apague el data center."
    >
      <div role="radiogroup" aria-label="Nivel de respaldo" className="space-y-2.5">
        {REDUNDANCIES.map((r) => {
          const info = REDUNDANCY_INFO[r];
          const active = form.redundancy === r;
          return (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => set({ redundancy: r })}
              className={`flex w-full items-start gap-3 rounded-lg border px-4 py-3 text-left transition ${
                active ? "border-amber-400 bg-amber-400/[0.10]" : "border-white/10 bg-white/[0.02] hover:border-white/25"
              }`}
            >
              <span
                className={`mt-1 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border-2 ${
                  active ? "border-amber-400" : "border-zinc-600"
                }`}
              >
                {active && <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />}
              </span>
              <span className="min-w-0">
                <span className="flex items-baseline gap-2">
                  <span className="text-[17px] font-semibold text-zinc-50">{info.title}</span>
                  <span className="rounded bg-white/10 px-1.5 font-mono text-xs text-zinc-300">{info.tag}</span>
                </span>
                <span className="mt-0.5 block text-sm leading-relaxed text-zinc-400">{info.text}</span>
              </span>
            </button>
          );
        })}
      </div>
    </Field>
  );
}

function CoolingIcon({ type, active }: { type: CoolingType; active: boolean }) {
  const cls = `h-9 w-9 ${active ? "text-amber-300" : "text-zinc-400"}`;
  const common = { fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };
  if (type === "air")
    return (
      <svg viewBox="0 0 24 24" className={cls} aria-hidden {...common}>
        <path d="M3 8h11a3 3 0 1 0-3-3" />
        <path d="M3 12h15a3 3 0 1 1-3 3" />
        <path d="M3 16h7" />
      </svg>
    );
  if (type === "liquid")
    return (
      <svg viewBox="0 0 24 24" className={cls} aria-hidden {...common}>
        <path d="M12 3c3.5 4.3 6 7.6 6 10.5a6 6 0 0 1-12 0C6 10.6 8.5 7.3 12 3Z" />
        <path d="M9.5 14.5a2.5 2.5 0 0 0 2.5 2.5" />
      </svg>
    );
  if (type === "hybrid")
    return (
      <svg viewBox="0 0 24 24" className={cls} aria-hidden {...common}>
        <path d="M8 4c2.3 2.9 4 5 4 7a4 4 0 0 1-8 0c0-2 1.7-4.1 4-7Z" />
        <path d="M14 9h4.5a2 2 0 1 0-2-2" />
        <path d="M14 13h6a2 2 0 1 1-2 2" />
        <path d="M14 17h3" />
      </svg>
    );
  return (
    <svg viewBox="0 0 24 24" className={cls} aria-hidden {...common}>
      <rect x="4" y="5" width="16" height="15" rx="2" />
      <path d="M4 10c2 1.2 4 1.2 6 0s4-1.2 6 0 3 .8 4 .4" />
      <path d="M9 13v4M12 13v4M15 13v4" />
    </svg>
  );
}
