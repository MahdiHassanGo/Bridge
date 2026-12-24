"use client";

import { useId, useState } from "react";
import type { ScoreBreakdown } from "@/features/lead-scoring/types";

function formatBand(band: string): string {
  return band.charAt(0).toUpperCase() + band.slice(1);
}

function FactorRows({ breakdown }: { breakdown: ScoreBreakdown }) {
  return (
    <ul className="flex flex-col gap-3">
      {breakdown.factors.map((factor) => {
        const percent =
          factor.max_points > 0
            ? Math.max(0, Math.min(100, Math.round((factor.points / factor.max_points) * 100)))
            : 0;
        return (
          <li key={factor.key} className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-3 text-sm">
              <span className="font-medium text-slate-800">{factor.label}</span>
              <span className="shrink-0 tabular-nums text-slate-600">
                {factor.points}/{factor.max_points}
              </span>
            </div>
            <div
              className="h-1.5 overflow-hidden rounded-full bg-slate-100"
              role="progressbar"
              aria-label={`${factor.label} score`}
              aria-valuemin={0}
              aria-valuemax={factor.max_points}
              aria-valuenow={factor.points}
            >
              <div
                className="h-full rounded-full bg-blue-600"
                style={{ width: `${percent}%` }}
              />
            </div>
            <p className="text-xs text-slate-600">{factor.reason}</p>
          </li>
        );
      })}
    </ul>
  );
}

export interface LeadScoreBreakdownProps {
  breakdown: ScoreBreakdown | null | undefined;
  /** Render the card open instead of behind a "Why this score?" button. */
  defaultOpen?: boolean;
  className?: string;
}

/**
 * Score explanation card: a popover trigger by default, or an always-visible card with
 * `defaultOpen`. Lists every scoring factor, its points and a human-readable reason.
 */
export function LeadScoreBreakdown({
  breakdown,
  defaultOpen = false,
  className = "",
}: LeadScoreBreakdownProps) {
  const [open, setOpen] = useState(defaultOpen);
  const panelId = useId();

  if (!breakdown) {
    return (
      <p className={`text-xs text-slate-500 ${className}`}>
        Score breakdown is not available yet. Recalculate the score to see details.
      </p>
    );
  }

  const factors = (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-slate-900">
            {formatBand(breakdown.band)} lead · {breakdown.total}/100
          </p>
          <p className="text-xs text-slate-500">Model {breakdown.model_version}</p>
        </div>
      </div>
      <FactorRows breakdown={breakdown} />
    </div>
  );

  if (defaultOpen) {
    return (
      <div data-testid="lead-score-breakdown" className={className}>
        {factors}
      </div>
    );
  }

  return (
    <div className={`relative inline-block ${className}`}>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
        className="rounded text-xs font-medium text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
      >
        {open ? "Hide score reasons" : "Why this score?"}
      </button>
      {open ? (
        <div
          id={panelId}
          role="dialog"
          aria-label="Lead score breakdown"
          className="absolute right-0 z-20 mt-2 w-72 rounded-xl border border-slate-200 bg-white p-4 shadow-lg"
        >
          {factors}
        </div>
      ) : null}
    </div>
  );
}
