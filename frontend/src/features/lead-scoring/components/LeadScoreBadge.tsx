import type { LeadScoreBand } from "@/features/lead-scoring/types";

const BAND_STYLES: Record<LeadScoreBand, string> = {
  hot: "border-orange-200 bg-orange-50 text-orange-800",
  warm: "border-amber-200 bg-amber-50 text-amber-800",
  cold: "border-sky-200 bg-sky-50 text-sky-800",
};

const BAND_DOTS: Record<LeadScoreBand, string> = {
  hot: "bg-red-500",
  warm: "bg-amber-500",
  cold: "bg-sky-500",
};

const BAND_LABELS: Record<LeadScoreBand, string> = {
  hot: "Hot",
  warm: "Warm",
  cold: "Cold",
};

function normalizeBand(value: string | null | undefined): LeadScoreBand | null {
  if (!value) return null;
  const lowered = value.toLowerCase();
  return lowered === "hot" || lowered === "warm" || lowered === "cold"
    ? lowered
    : null;
}

export interface LeadScoreBadgeProps {
  score: number | null | undefined;
  band: string | null | undefined;
  className?: string;
}

/**
 * Compact score chip: Hot (red/orange), Warm (amber/yellow), Cold (blue/slate).
 * Renders a muted "Unscored" chip when a lead has no score yet.
 */
export function LeadScoreBadge({ score, band, className = "" }: LeadScoreBadgeProps) {
  const normalized = normalizeBand(band);
  if (normalized === null || score === null || score === undefined) {
    return (
      <span
        data-testid="lead-score-badge"
        data-band="unscored"
        className={`inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-xs font-medium text-slate-500 ${className}`}
      >
        Unscored
      </span>
    );
  }

  const label = BAND_LABELS[normalized];
  return (
    <span
      data-testid="lead-score-badge"
      data-band={normalized}
      aria-label={`Lead score ${score}, ${label}`}
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-medium ${BAND_STYLES[normalized]} ${className}`}
    >
      <span
        aria-hidden="true"
        className={`h-1.5 w-1.5 rounded-full ${BAND_DOTS[normalized]}`}
      />
      <span>{label}</span>
      <span className="tabular-nums">{score}</span>
    </span>
  );
}
