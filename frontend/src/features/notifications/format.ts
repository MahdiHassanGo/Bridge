export const NOTIFICATION_TYPES: Array<{ value: string; label: string }> = [
  { value: "lead.assigned", label: "Lead assigned" },
  { value: "deal.stage_changed", label: "Deal stage" },
  { value: "task.due", label: "Task due" },
  { value: "task.overdue", label: "Task overdue" },
  { value: "lead.inactive", label: "Inactive lead" },
];

const TYPE_LABELS: Record<string, string> = {
  "lead.assigned": "Lead assigned",
  "deal.stage_changed": "Deal stage",
  "task.due": "Task due",
  "task.overdue": "Task overdue",
  "lead.inactive": "Inactive lead",
};

export function notificationTypeLabel(type: string): string {
  return TYPE_LABELS[type] ?? type.replace(/[._]/g, " ");
}

export function notificationTypeTone(
  type: string,
): "neutral" | "accent" | "success" | "warning" {
  switch (type) {
    case "lead.assigned":
      return "accent";
    case "deal.stage_changed":
      return "success";
    case "task.overdue":
    case "lead.inactive":
      return "warning";
    default:
      return "neutral";
  }
}

export function safeLinkPath(path: string | null | undefined): string | null {
  if (!path || !path.startsWith("/") || path.startsWith("//")) return null;
  return path;
}

export function formatRelativeTime(iso: string, nowMs = Date.now()): string {
  const diffSec = Math.max(
    0,
    Math.floor((nowMs - new Date(iso).getTime()) / 1000),
  );
  if (diffSec < 60) return "Just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return new Date(iso).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}
