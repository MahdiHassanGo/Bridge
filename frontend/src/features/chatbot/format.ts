import type { ChatMessage } from "@/features/chatbot/types";

const DAY = 24 * 60 * 60 * 1000;
const TIME = new Intl.DateTimeFormat(undefined, {
  hour: "numeric",
  minute: "2-digit",
});
const DATE = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
});

const FULL_DATE = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  year: "numeric",
});

export type ChatGroup = "Today" | "Yesterday" | "Last 7 days" | "Older";
export const CHAT_GROUPS: ChatGroup[] = [
  "Today",
  "Yesterday",
  "Last 7 days",
  "Older",
];

function startOfDay(value: Date): number {
  return new Date(
    value.getFullYear(),
    value.getMonth(),
    value.getDate(),
  ).getTime();
}

/** Which heading a chat goes under in the list, by the user's own calendar day. */
export function chatGroup(iso: string, now: Date = new Date()): ChatGroup {
  const days = Math.round(
    (startOfDay(now) - startOfDay(new Date(iso))) / DAY,
  );
  if (days <= 0) return "Today";
  if (days === 1) return "Yesterday";
  return days <= 7 ? "Last 7 days" : "Older";
}

/** "2:36 PM" for today, "18 Dec" for any other day. */
export function shortWhen(iso: string, now: Date = new Date()): string {
  const when = new Date(iso);
  return startOfDay(when) === startOfDay(now)
    ? TIME.format(when)
    : DATE.format(when);
}

export function clockTime(iso: string): string {
  return TIME.format(new Date(iso));
}

export function sameDay(first: string, second: string): boolean {
  return startOfDay(new Date(first)) === startOfDay(new Date(second));
}

/** The line over the messages of one day: "Today", "Yesterday" or "18 Dec 2026". */
export function dayLabel(iso: string, now: Date = new Date()): string {
  const when = new Date(iso);
  const days = Math.round((startOfDay(now) - startOfDay(when)) / DAY);
  if (days <= 0) return "Today";
  return days === 1 ? "Yesterday" : FULL_DATE.format(when);
}

/** What the copy button takes: the answer, then the records and filters it stands on. */
export function copyText(
  message: Pick<ChatMessage, "content" | "records" | "filters">,
): string {
  const parts = [message.content.trim()];
  if (message.records.length > 0) {
    const lines = message.records.map(
      (record, index) =>
        `${index + 1}. ${record.label}${record.detail ? ` (${record.detail})` : ""}`,
    );
    parts.push(["Records used:", ...lines].join("\n"));
  }
  if (message.filters.length > 0)
    parts.push(`Based on: ${message.filters.join(", ")}`);
  return parts.join("\n\n");
}
