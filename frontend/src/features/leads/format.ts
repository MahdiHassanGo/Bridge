import type { Lead, LeadStatus } from "@/types/leads";

type BadgeTone = "neutral" | "accent" | "success" | "warning";

export const LEAD_STATUSES: Array<{ value: LeadStatus; label: string }> = [
  { value: "new", label: "New" },
  { value: "contacted", label: "Contacted" },
  { value: "qualified", label: "Qualified" },
  { value: "unqualified", label: "Unqualified" },
  { value: "converted", label: "Converted" },
];

const STATUS_TONES: Record<LeadStatus, BadgeTone> = {
  new: "accent",
  contacted: "neutral",
  qualified: "success",
  unqualified: "warning",
  converted: "success",
};

export function statusLabel(status: LeadStatus): string {
  return LEAD_STATUSES.find((item) => item.value === status)?.label ?? status;
}

export function statusTone(status: LeadStatus): BadgeTone {
  return STATUS_TONES[status];
}

/** Format an amount with South Asian digit grouping: 8000000 becomes 80,00,000. */
export function formatAmount(value: string | null): string | null {
  if (value === null || value === "") {
    return null;
  }
  const amount = Number(value);
  if (!Number.isFinite(amount)) {
    return null;
  }
  return new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(
    amount,
  );
}

export function formatBudget(
  lead: Pick<Lead, "budget_min" | "budget_max" | "currency">,
): string {
  const min = formatAmount(lead.budget_min);
  const max = formatAmount(lead.budget_max);
  if (min && max) {
    return min === max
      ? `${lead.currency} ${max}`
      : `${lead.currency} ${min} to ${max}`;
  }
  if (max) {
    return `Up to ${lead.currency} ${max}`;
  }
  if (min) {
    return `From ${lead.currency} ${min}`;
  }
  return "Not set";
}

/** Format an API timestamp as a short date: 18 Dec 2026. */
export function formatDate(value: string): string {
  return new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** First letters of the first and last word: "Rahim Uddin" becomes "RU". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/);
  const picked = words.length > 1 ? [words[0], words[words.length - 1]] : words;
  return picked.map((word) => Array.from(word)[0] ?? "").join("").toUpperCase();
}

/** True when the text has enough digits to be worth a duplicate lookup. */
export function looksLikePhone(value: string): boolean {
  return value.replace(/[^\d০-৯]/g, "").length >= 10;
}

export function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
}

/** Empty or blank form text becomes null so the API stores no value. */
export function blankToNull(value: string): string | null {
  const trimmed = value.trim();
  return trimmed === "" ? null : trimmed;
}
