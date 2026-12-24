import type { FollowUpItem, FollowUpPriority, FollowUpType } from "@/features/follow-ups/types";

export const FOLLOW_UP_TYPES: Array<{ value: FollowUpType; label: string }> = [
  { value: "call", label: "Call" },
  { value: "meeting", label: "Meeting" },
  { value: "email", label: "Email" },
  { value: "follow_up", label: "Follow-up" },
  { value: "todo", label: "To-do" },
];

export const FOLLOW_UP_PRIORITIES: Array<{ value: FollowUpPriority; label: string }> = [
  { value: "low", label: "Low" },
  { value: "normal", label: "Normal" },
  { value: "high", label: "High" },
  { value: "urgent", label: "Urgent" },
];

const TYPE_LABELS: Record<string, string> = {
  call: "Call",
  meeting: "Meeting",
  email: "Email",
  follow_up: "Follow-up",
  todo: "To-do",
};

const PRIORITY_LABELS: Record<string, string> = {
  low: "Low",
  normal: "Normal",
  high: "High",
  urgent: "Urgent",
};

const STATUS_LABELS: Record<string, string> = {
  pending: "Pending",
  in_progress: "In progress",
  done: "Completed",
  cancelled: "Cancelled",
};

export function followUpTypeLabel(value: string): string {
  return TYPE_LABELS[value] ?? value;
}

export function followUpPriorityLabel(value: string): string {
  return PRIORITY_LABELS[value] ?? value;
}

export function followUpStatusLabel(value: string): string {
  return STATUS_LABELS[value] ?? value;
}

export function followUpPriorityTone(
  priority: string,
): "neutral" | "accent" | "success" | "warning" {
  if (priority === "urgent" || priority === "high") return "warning";
  if (priority === "low") return "neutral";
  return "accent";
}

export function isOpenFollowUp(item: Pick<FollowUpItem, "status">): boolean {
  return item.status === "pending" || item.status === "in_progress";
}

export function isOverdue(item: Pick<FollowUpItem, "status" | "due_at">, now = new Date()): boolean {
  if (!isOpenFollowUp(item) || !item.due_at) return false;
  return new Date(item.due_at).getTime() < now.getTime();
}

export function isDueToday(
  item: Pick<FollowUpItem, "status" | "due_at">,
  now = new Date(),
): boolean {
  if (!isOpenFollowUp(item) || !item.due_at) return false;
  const due = new Date(item.due_at);
  if (due.getTime() < now.getTime()) return false;
  return (
    due.getFullYear() === now.getFullYear() &&
    due.getMonth() === now.getMonth() &&
    due.getDate() === now.getDate()
  );
}

export function formatFollowUpDue(value: string | null): string {
  if (!value) return "No due date";
  return new Date(value).toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatFollowUpDate(value: string | null): string {
  if (!value) return "—";
  return new Date(value).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** Value for an <input type="datetime-local"> from a Date. */
export function toLocalDateTimeInput(date: Date = new Date()): string {
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}

export function defaultDueInput(hoursFromNow = 1): string {
  const date = new Date();
  date.setHours(date.getHours() + hoursFromNow, 0, 0, 0);
  return toLocalDateTimeInput(date);
}

export function localInputToIso(value: string): string {
  return new Date(value).toISOString();
}
