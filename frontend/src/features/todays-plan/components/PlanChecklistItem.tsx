"use client";

import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  ArrowUpRight,
  CalendarClock,
  Check,
  ChevronDown,
  Clock,
  Copy,
  EyeOff,
  Mail,
  MessageCircle,
  MessageSquareText,
  Phone,
  RotateCcw,
  Sparkles,
  ThumbsDown,
  ThumbsUp,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import {
  OVERVIEW_EASE,
  OVERVIEW_SPRING,
} from "@/features/overview/components/OverviewMotion";
import { toast } from "@/stores/toast-store";
import type {
  DailyPlanItem,
  PlanActionType,
  PlanItemStatus,
} from "@/types/todays-plan";

const ACTION_META: Record<
  PlanActionType,
  { label: string; icon: typeof Phone; toneClass: string }
> = {
  call: {
    label: "Call",
    icon: Phone,
    toneClass: "border-blue-200 bg-blue-50 text-blue-700",
  },
  whatsapp: {
    label: "WhatsApp",
    icon: MessageCircle,
    toneClass: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  email: {
    label: "Email",
    icon: Mail,
    toneClass: "border-indigo-200 bg-indigo-50 text-indigo-700",
  },
  meeting: {
    label: "Meeting",
    icon: Users,
    toneClass: "border-violet-200 bg-violet-50 text-violet-700",
  },
  follow_up: {
    label: "Follow-up",
    icon: Sparkles,
    toneClass: "border-amber-200 bg-amber-50 text-amber-800",
  },
  review: {
    label: "Review",
    icon: MessageSquareText,
    toneClass: "border-slate-200 bg-slate-100 text-slate-700",
  },
};

function priorityBadge(band: DailyPlanItem["priority_band"]) {
  if (band === "urgent") return { label: "Urgent", tone: "warning" as const };
  if (band === "high") return { label: "High", tone: "accent" as const };
  return { label: "Normal", tone: "neutral" as const };
}

function formatAmount(amount: string | null, currency: string | null) {
  if (!amount) return null;
  const num = Number(amount);
  if (!Number.isFinite(num) || num <= 0) return null;
  const code = currency || "BDT";
  if (num >= 10_000_000) return `${code} ${(num / 10_000_000).toFixed(2)} cr`;
  if (num >= 100_000) return `${code} ${(num / 100_000).toFixed(2)} lakh`;
  return `${code} ${num.toLocaleString()}`;
}

function buildSnoozeIso(option: "later" | "tomorrow" | "monday"): string {
  const now = new Date();
  if (option === "later") {
    return new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();
  }
  const next = new Date(now);
  if (option === "tomorrow") {
    next.setDate(next.getDate() + 1);
  } else {
    const day = next.getDay();
    const diff = day === 1 ? 7 : (8 - day) % 7;
    next.setDate(next.getDate() + diff);
  }
  next.setHours(9, 0, 0, 0);
  return next.toISOString();
}

function whatsappHref(phone: string | null | undefined, message: string | null) {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  const text = message ? `?text=${encodeURIComponent(message)}` : "";
  return `https://wa.me/${digits}${text}`;
}

function mailtoHref(
  email: string | null | undefined,
  subject: string,
  body: string | null,
) {
  if (!email) return null;
  const params = new URLSearchParams({ subject });
  if (body) params.set("body", body);
  return `mailto:${email}?${params.toString()}`;
}

export function PlanChecklistItem({
  item,
  index = 0,
  feedbackPending = false,
  onStatusChange,
  onFeedback,
}: {
  item: DailyPlanItem;
  index?: number;
  feedbackPending?: boolean;
  onStatusChange: (
    item: DailyPlanItem,
    status: PlanItemStatus,
    snoozedUntil?: string | null,
  ) => void;
  onFeedback: (itemId: string, feedback: -1 | 1 | null) => void;
}) {
  const [draftOpen, setDraftOpen] = useState(false);
  const [snoozeOpen, setSnoozeOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const meta = ACTION_META[item.action_type];
  const ActionIcon = meta.icon;
  const pBadge = priorityBadge(item.priority_band);
  const isDone = item.status === "done";
  const isInactive = item.status === "snoozed" || item.status === "dismissed";
  const amountLabel = formatAmount(item.amount, item.currency);

  const waUrl = whatsappHref(item.contact?.phone_e164, item.drafted_message);
  const mailUrl = mailtoHref(
    item.contact?.email,
    item.entity_label,
    item.drafted_message,
  );
  const telUrl = item.contact?.phone_e164
    ? `tel:${item.contact.phone_e164}`
    : null;

  async function handleCopy() {
    if (!item.drafted_message) return;
    try {
      await navigator.clipboard.writeText(item.drafted_message);
      setCopied(true);
      toast.success("Draft copied to clipboard.");
      setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("Unable to copy message.");
    }
  }

  return (
    <motion.li
      layout
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, y: -8 }}
      transition={{ duration: 0.28, delay: Math.min(index * 0.03, 0.24), ease: OVERVIEW_EASE }}
      className={`group relative rounded-2xl border bg-white transition-[border-color,box-shadow,background-color] duration-200 ${
        isDone
          ? "border-slate-200/70 bg-slate-50/70"
          : isInactive
            ? "border-slate-200/70 bg-slate-50/50"
            : "border-slate-200/90 shadow-[0_1px_2px_rgba(36,22,21,0.04)] hover:border-slate-300 hover:shadow-[0_10px_28px_-16px_rgba(36,22,21,0.16)]"
      }`}
    >
      <div className="flex items-start gap-3.5 p-4 sm:p-5">
        {/* Tactile checklist toggle */}
        <motion.button
          type="button"
          role="checkbox"
          aria-checked={isDone}
          aria-label={isDone ? `Mark "${item.title}" pending` : `Mark "${item.title}" done`}
          whileTap={{ scale: 0.9 }}
          onClick={() => onStatusChange(item, isDone ? "pending" : "done")}
          className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
            isDone
              ? "border-emerald-600 bg-emerald-600 text-white"
              : "border-slate-300 bg-white text-transparent hover:border-blue-600"
          }`}
        >
          <motion.span
            initial={false}
            animate={{ scale: isDone ? 1 : 0.4, opacity: isDone ? 1 : 0 }}
            transition={OVERVIEW_SPRING}
          >
            <Check className="h-3.5 w-3.5" strokeWidth={2.75} />
          </motion.span>
        </motion.button>

        {/* Action icon pill */}
        <span
          className={`mt-0.5 hidden h-9 w-9 shrink-0 items-center justify-center rounded-xl border sm:flex ${meta.toneClass} ${
            isDone || isInactive ? "opacity-55" : ""
          }`}
          aria-hidden="true"
        >
          <ActionIcon className="h-4 w-4" strokeWidth={1.85} />
        </span>

        {/* Main content */}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5">
            <h3
              className={`text-sm font-semibold tracking-tight sm:text-[15px] ${
                isDone || isInactive
                  ? "text-slate-500 line-through decoration-slate-300"
                  : "text-ink"
              }`}
            >
              {item.title}
            </h3>
            {!isDone && !isInactive ? (
              <Badge tone={pBadge.tone}>{pBadge.label}</Badge>
            ) : null}
            {item.status === "snoozed" && item.snoozed_until ? (
              <Badge tone="neutral">
                Snoozed until{" "}
                {new Date(item.snoozed_until).toLocaleString(undefined, {
                  month: "short",
                  day: "numeric",
                  hour: "numeric",
                  minute: "2-digit",
                })}
              </Badge>
            ) : null}
            {item.status === "dismissed" ? (
              <Badge tone="neutral">Dismissed</Badge>
            ) : null}
          </div>

          <p className="mt-1 text-xs leading-relaxed text-slate-600 sm:text-[13px]">
            {item.rationale}
          </p>

          {/* Grounded meta chips */}
          <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <Link
              href={item.link_path}
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 font-medium text-slate-700 transition-colors hover:border-blue-200 hover:bg-blue-50 hover:text-blue-700"
            >
              <span className="max-w-[180px] truncate">{item.entity_label}</span>
              <ArrowUpRight className="h-3 w-3 shrink-0" strokeWidth={1.8} />
            </Link>

            {item.estimated_minutes ? (
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Clock className="h-3.5 w-3.5 text-slate-400" strokeWidth={1.75} />
                ~{item.estimated_minutes} min
              </span>
            ) : null}

            {amountLabel ? (
              <span className="rounded-md bg-slate-100 px-2 py-0.5 font-medium text-slate-600 tabular-nums">
                {amountLabel}
              </span>
            ) : null}

            {item.score_band ? (
              <span className="capitalize text-slate-500">
                {item.score_band} lead
                {item.score !== null ? ` · ${item.score}` : ""}
              </span>
            ) : null}
          </div>

          {/* Expandable draft + quick outreach row */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            {item.drafted_message ? (
              <button
                type="button"
                onClick={() => setDraftOpen((open) => !open)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:border-slate-300 hover:bg-slate-50"
              >
                <Sparkles className="h-3.5 w-3.5 text-blue-700" strokeWidth={1.75} />
                <span>{draftOpen ? "Hide draft" : "Draft message"}</span>
                <ChevronDown
                  className={`h-3.5 w-3.5 text-slate-400 transition-transform duration-200 ${
                    draftOpen ? "rotate-180" : ""
                  }`}
                />
              </button>
            ) : null}

            {waUrl ? (
              <a
                href={waUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-medium text-emerald-800 transition-colors hover:bg-emerald-100"
              >
                <MessageCircle className="h-3.5 w-3.5" strokeWidth={1.8} />
                WhatsApp
              </a>
            ) : null}

            {telUrl ? (
              <a
                href={telUrl}
                className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-blue-50 px-2.5 py-1 text-xs font-medium text-blue-700 transition-colors hover:bg-blue-100"
              >
                <Phone className="h-3.5 w-3.5" strokeWidth={1.8} />
                Call
              </a>
            ) : null}

            {mailUrl ? (
              <a
                href={mailUrl}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Mail className="h-3.5 w-3.5" strokeWidth={1.8} />
                Email
              </a>
            ) : null}

            <div className="ml-auto flex items-center gap-1">
              {isInactive ? (
                <button
                  type="button"
                  onClick={() => onStatusChange(item, "pending")}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-blue-700 hover:bg-blue-50"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Restore
                </button>
              ) : (
                <>
                  {!isDone ? (
                    <div className="relative">
                      <button
                        type="button"
                        onClick={() => setSnoozeOpen((o) => !o)}
                        className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                        title="Snooze"
                        aria-label={`Snooze "${item.title}"`}
                      >
                        <CalendarClock className="h-4 w-4" strokeWidth={1.75} />
                      </button>

                      <AnimatePresence>
                        {snoozeOpen ? (
                          <motion.div
                            initial={{ opacity: 0, y: 4, scale: 0.96 }}
                            animate={{ opacity: 1, y: 0, scale: 1 }}
                            exit={{ opacity: 0, y: 4, scale: 0.96 }}
                            transition={{ duration: 0.14 }}
                            className="absolute right-0 z-20 mt-1 w-44 rounded-xl border border-slate-200 bg-white p-1.5 shadow-lg"
                          >
                            <button
                              type="button"
                              onClick={() => {
                                setSnoozeOpen(false);
                                onStatusChange(
                                  item,
                                  "snoozed",
                                  buildSnoozeIso("later"),
                                );
                              }}
                              className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
                            >
                              Later today (+2h)
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSnoozeOpen(false);
                                onStatusChange(
                                  item,
                                  "snoozed",
                                  buildSnoozeIso("tomorrow"),
                                );
                              }}
                              className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
                            >
                              Tomorrow, 9:00 AM
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setSnoozeOpen(false);
                                onStatusChange(
                                  item,
                                  "snoozed",
                                  buildSnoozeIso("monday"),
                                );
                              }}
                              className="flex w-full items-center rounded-lg px-2.5 py-1.5 text-left text-xs text-slate-700 hover:bg-slate-100"
                            >
                              Next Monday, 9:00 AM
                            </button>
                          </motion.div>
                        ) : null}
                      </AnimatePresence>
                    </div>
                  ) : null}

                  {!isDone ? (
                    <button
                      type="button"
                      onClick={() => onStatusChange(item, "dismissed")}
                      className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
                      title="Dismiss"
                      aria-label={`Dismiss "${item.title}"`}
                    >
                      <EyeOff className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  ) : null}
                </>
              )}

              <button
                type="button"
                disabled={feedbackPending}
                onClick={() => onFeedback(item.id, item.feedback === 1 ? null : 1)}
                aria-label="Helpful suggestion"
                aria-pressed={item.feedback === 1}
                className={`rounded-lg p-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  item.feedback === 1
                    ? "bg-emerald-50 text-emerald-700"
                    : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                }`}
              >
                <ThumbsUp className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
              <button
                type="button"
                disabled={feedbackPending}
                onClick={() => onFeedback(item.id, item.feedback === -1 ? null : -1)}
                aria-label="Not helpful suggestion"
                aria-pressed={item.feedback === -1}
                className={`rounded-lg p-1.5 transition-colors disabled:cursor-not-allowed disabled:opacity-50 ${
                  item.feedback === -1
                    ? "bg-amber-50 text-amber-700"
                    : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
                }`}
              >
                <ThumbsDown className="h-3.5 w-3.5" strokeWidth={1.75} />
              </button>
            </div>
          </div>

          <AnimatePresence initial={false}>
            {draftOpen && item.drafted_message ? (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.2, ease: OVERVIEW_EASE }}
                className="overflow-hidden"
              >
                <div className="mt-3 rounded-xl border border-slate-200/90 bg-slate-50/90 p-3">
                  <div className="flex items-start justify-between gap-3">
                    <p className="whitespace-pre-wrap text-xs leading-relaxed text-slate-700">
                      {item.drafted_message}
                    </p>
                    <button
                      type="button"
                      onClick={handleCopy}
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2 py-1 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100"
                    >
                      {copied ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="h-3.5 w-3.5" />
                      )}
                      {copied ? "Copied" : "Copy"}
                    </button>
                  </div>
                </div>
              </motion.div>
            ) : null}
          </AnimatePresence>
        </div>
      </div>
    </motion.li>
  );
}
