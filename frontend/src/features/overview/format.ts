import type { Activity } from "@/types/activities";
import type { DailyTrendPoint } from "@/types/analytics";

export type OverviewPeriod = "7d" | "30d" | "90d";

export const OVERVIEW_PERIODS: Array<{
  value: OverviewPeriod;
  label: string;
  days: number;
}> = [
  { value: "7d", label: "7 days", days: 7 },
  { value: "30d", label: "30 days", days: 30 },
  { value: "90d", label: "90 days", days: 90 },
];

export const DHAKA_TZ = "Asia/Dhaka";

const PERIOD_DAY_MAP: Record<OverviewPeriod, number> = {
  "7d": 7,
  "30d": 30,
  "90d": 90,
};

function dhakaIsoDate(date: Date): string {
  // en-CA produces YYYY-MM-DD in the target timezone.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: DHAKA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
}

function addDaysUtc(isoDate: string, delta: number): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 1, day + delta));
  return d.toISOString().slice(0, 10);
}

/** Inclusive Asia/Dhaka date range matching backend `lost_reports.py`. */
export function dhakaDateRange(
  period: OverviewPeriod,
  now: Date = new Date(),
): { start: string; end: string; days: number } {
  const days = PERIOD_DAY_MAP[period];
  const end = dhakaIsoDate(now);
  const start = addDaysUtc(end, -(days - 1));
  return { start, end, days };
}

export interface IntakeSeriesPoint {
  day: string;
  label: string;
  leads_created: number;
}

export function formatShortDay(isoDate: string): string {
  const [year, month, day] = isoDate.split("-").map(Number);
  const d = new Date(Date.UTC(year, month - 1, day, 12));
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
  }).format(d);
}

/**
 * Expands sparse daily lead counts into a continuous calendar series.
 * Intentionally omits `leads_converted` because `/api/v1/analytics/dashboard`
 * groups converted leads by `Lead.created_at` rather than conversion event date.
 */
export function buildDailyIntakeSeries(
  trend: DailyTrendPoint[],
  start: string,
  end: string,
): IntakeSeriesPoint[] {
  const byDay = new Map<string, number>();
  for (const point of trend) {
    byDay.set(point.day, point.leads_created);
  }

  const out: IntakeSeriesPoint[] = [];
  let cursor = start;
  let guard = 0;
  while (cursor <= end && guard < 400) {
    out.push({
      day: cursor,
      label: formatShortDay(cursor),
      leads_created: byDay.get(cursor) ?? 0,
    });
    cursor = addDaysUtc(cursor, 1);
    guard += 1;
  }
  return out;
}

export function formatCurrencyAmount(
  value: string | number,
  currency: string,
): string {
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return `${currency} —`;
  }
  const formatted = num.toLocaleString("en-US", { maximumFractionDigits: 0 });
  return currency === "BDT" ? `৳${formatted}` : `${currency} ${formatted}`;
}

/** Formats amounts grouped strictly by currency; never combines across currencies. */
export function formatCurrencyLines(
  amounts: Record<string, string | number> | undefined,
): string[] {
  if (!amounts) {
    return [];
  }
  return Object.entries(amounts)
    .filter(([, val]) => Number(val) > 0)
    .sort(([a], [b]) => (a === "BDT" ? -1 : b === "BDT" ? 1 : a.localeCompare(b)))
    .map(([currency, val]) => formatCurrencyAmount(val, currency));
}

/** Formats percentage-point change (pp), distinct from relative percent change. */
export function formatPpDelta(current: number, previous: number): string {
  const diff = current - previous;
  const rounded = Math.round(diff * 10) / 10;
  if (Object.is(rounded, -0) || rounded === 0) {
    return "0.0 pp";
  }
  return `${rounded > 0 ? "+" : ""}${rounded.toFixed(1)} pp`;
}

export function overviewScopeLabel(role?: string): string {
  switch (role) {
    case "admin":
      return "All teams";
    case "manager":
      return "Teams you lead";
    case "sales_rep":
      return "Your records";
    default:
      return "Scoped workspace";
  }
}

export function periodLabel(period: OverviewPeriod): string {
  return (
    OVERVIEW_PERIODS.find((item) => item.value === period)?.label ?? "30 days"
  );
}

export function activityHref(activity: Activity): string {
  if (activity.lead_id) {
    return `/leads/${activity.lead_id}`;
  }
  return "/communications";
}

export function formatActivityDate(iso: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: DHAKA_TZ,
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  }).format(new Date(iso));
}

export function percentage(part: number, whole: number): number {
  if (whole <= 0) {
    return 0;
  }
  return Math.round((part / whole) * 1000) / 10;
}
