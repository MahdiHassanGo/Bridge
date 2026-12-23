import type { ReactNode } from "react";

/** Class names and small pieces shared by the landing page sections. */
export const CONTAINER = "mx-auto w-full max-w-7xl px-5 sm:px-8";
export const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700";
export const FOCUS_DARK =
  "focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white";
export const HEADING =
  "text-balance text-4xl font-semibold leading-[1.08] tracking-[-0.03em] sm:text-5xl xl:text-[3.5rem]";
export const SUBHEADING =
  "text-balance text-2xl font-semibold tracking-tight sm:text-3xl";

const EYEBROW_COLORS = {
  light: "text-blue-700",
  dark: "text-blue-400",
  brand: "text-ink",
};

/** The small label above a section heading. */
export function Eyebrow({
  children,
  surface = "light",
}: {
  children: ReactNode;
  /** The background the label sits on. */
  surface?: keyof typeof EYEBROW_COLORS;
}) {
  return (
    <p
      className={`mb-5 flex items-center gap-3 font-mono text-xs font-medium uppercase tracking-[0.16em] ${EYEBROW_COLORS[surface]}`}
    >
      <span aria-hidden="true" className="h-px w-8 shrink-0 bg-current" />
      {children}
    </p>
  );
}

/** Marks an example that runs on invented data. */
export function SampleTag({ children = "Sample" }: { children?: ReactNode }) {
  return (
    <span className="inline-flex shrink-0 items-center rounded-full border border-amber-300 bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-900">
      {children}
    </span>
  );
}

/** A choice between samples, drawn as one control with a pill for the chosen one. */
export function SamplePicker({
  legend,
  name,
  options,
  surface = "light",
}: {
  legend: string;
  /** The radio group name. Each input gets the id `${name}-${option.id}`. */
  name: string;
  options: Array<{ id: string; label: string; lang?: string }>;
  surface?: "light" | "dark";
}) {
  const isDark = surface === "dark";
  const legendId = `${name}-legend`;
  return (
    <div
      role="radiogroup"
      aria-labelledby={legendId}
      className="flex flex-wrap items-center gap-x-4 gap-y-3"
    >
      <p
        id={legendId}
        className={`text-sm font-medium ${isDark ? "text-slate-200" : "text-slate-700"}`}
      >
        {legend}
      </p>
      <div
        className={`inline-grid grid-flow-col gap-1 rounded-xl p-1 ${isDark ? "bg-white/10" : "bg-slate-100"}`}
      >
        {options.map((option, index) => (
          <label
            key={option.id}
            lang={option.lang}
            className={`flex min-h-11 cursor-pointer items-center justify-center rounded-lg px-4 text-sm font-medium motion-safe:transition-colors has-checked:shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-2 ${
              isDark
                ? "text-slate-200 not-has-checked:hover:bg-white/10 not-has-checked:hover:text-white has-checked:bg-white has-checked:text-ink has-focus-visible:outline-white"
                : "text-slate-700 not-has-checked:hover:bg-white not-has-checked:hover:text-slate-900 has-checked:bg-blue-700 has-checked:text-white has-focus-visible:outline-blue-700"
            }`}
          >
            <input
              type="radio"
              id={`${name}-${option.id}`}
              name={name}
              value={option.id}
              defaultChecked={index === 0}
              className="sr-only"
            />
            {option.label}
          </label>
        ))}
      </div>
    </div>
  );
}
