import type { ActivityDirection, ActivityType } from "@/types/activities";

export const ACTIVITY_TYPES: Array<{ value: ActivityType; label: string }> = [
  { value: "call", label: "Call" },
  { value: "meeting", label: "Meeting" },
  { value: "email", label: "Email" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "messenger", label: "Messenger" },
  { value: "sms", label: "SMS" },
  { value: "note", label: "Internal note" },
];

export const ACTIVITY_DIRECTIONS: Array<{
  value: ActivityDirection;
  label: string;
}> = [
  { value: "outbound", label: "Outbound" },
  { value: "inbound", label: "Inbound" },
];

export const ACTIVITY_OUTCOMES: Array<{ value: string; label: string }> = [
  { value: "connected", label: "Connected" },
  { value: "interested", label: "Interested" },
  { value: "follow_up_needed", label: "Follow-up needed" },
  { value: "no_answer", label: "No answer" },
  { value: "left_voicemail", label: "Left voicemail" },
  { value: "completed", label: "Completed" },
];

const TYPE_LABELS: Record<ActivityType, string> = {
  call: "Call",
  meeting: "Meeting",
  email: "Email",
  sms: "SMS",
  whatsapp: "WhatsApp",
  messenger: "Messenger",
  note: "Internal note",
  system: "System",
};

const OUTCOME_LABELS: Record<string, string> = {
  connected: "Connected",
  interested: "Interested",
  follow_up_needed: "Follow-up needed",
  no_answer: "No answer",
  left_voicemail: "Left voicemail",
  completed: "Completed",
};

export function activityTypeLabel(type: ActivityType): string {
  return TYPE_LABELS[type] ?? type;
}

export function activityTypeTone(
  type: ActivityType,
): "neutral" | "accent" | "success" | "warning" {
  switch (type) {
    case "call":
    case "meeting":
      return "accent";
    case "whatsapp":
    case "messenger":
      return "success";
    case "note":
      return "warning";
    default:
      return "neutral";
  }
}

export function outcomeLabel(outcome: string | null): string | null {
  if (!outcome) return null;
  return OUTCOME_LABELS[outcome] ?? outcome.replace(/_/g, " ");
}

export function formatDuration(seconds: number | null): string | null {
  if (seconds === null || seconds < 0) return null;
  if (seconds < 60) return `${seconds}s`;
  const mins = Math.floor(seconds / 60);
  const rem = seconds % 60;
  return rem > 0 ? `${mins}m ${rem}s` : `${mins}m`;
}

export function formatOccurredAt(iso: string): string {
  return new Date(iso).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function toLocalDateTimeInput(date: Date = new Date()): string {
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 16);
}
