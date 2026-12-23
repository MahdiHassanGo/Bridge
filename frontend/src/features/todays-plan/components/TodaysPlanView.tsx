"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  Clock,
  Flame,
  RefreshCw,
  Sparkles,
  X,
} from "lucide-react";
import {
  LearnMoreLink,
  OVERVIEW_EASE,
  OVERVIEW_SPRING,
  PopNumber,
  RevealBar,
  ShimmerBlock,
  StateText,
  TiltSpotlightCard,
} from "@/features/overview/components/OverviewMotion";
import {
  useLogQuickActivity,
  useRegenerateTodaysPlan,
  useSubmitPlanFeedback,
  useTodaysPlan,
  useUpdatePlanItem,
} from "@/features/todays-plan/api";
import { PlanChecklistItem } from "@/features/todays-plan/components/PlanChecklistItem";
import { useAuthStore } from "@/stores/auth-store";
import { toast } from "@/stores/toast-store";
import type { DailyPlanItem, PlanItemStatus } from "@/types/todays-plan";

const DEFAULT_VISIBLE_COUNT = 10;

type FilterId = "all" | "urgent" | "call" | "whatsapp" | "follow_up" | "review";

const FILTERS: Array<{ id: FilterId; label: string }> = [
  { id: "all", label: "All" },
  { id: "urgent", label: "Urgent" },
  { id: "call", label: "Calls" },
  { id: "whatsapp", label: "WhatsApp" },
  { id: "follow_up", label: "Follow-ups" },
  { id: "review", label: "Reviews" },
];

const OUTREACH_ACTIONS = new Set(["call", "whatsapp", "email", "meeting"]);

function formatPlanDate(dateStr: string) {
  const [y, m, d] = dateStr.split("-").map(Number);
  if (!y || !m || !d) return dateStr;
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

function greetingForNow() {
  const hour = new Date().getHours();
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function matchesFilter(item: DailyPlanItem, filter: FilterId) {
  if (filter === "all") return true;
  if (filter === "urgent") return item.priority_band === "urgent";
  if (filter === "follow_up") {
    return item.action_type === "follow_up" || item.action_type === "email" || item.action_type === "meeting";
  }
  return item.action_type === filter;
}

export function TodaysPlanView() {
  const user = useAuthStore((state) => state.user);
  const planQuery = useTodaysPlan();
  const regenerate = useRegenerateTodaysPlan();
  const updateItem = useUpdatePlanItem();
  const submitFeedback = useSubmitPlanFeedback();
  const logActivity = useLogQuickActivity();

  const [filter, setFilter] = useState<FilterId>("all");
  const [showAll, setShowAll] = useState(false);
  const [completedOpen, setCompletedOpen] = useState(false);
  const [logPromptItem, setLogPromptItem] = useState<DailyPlanItem | null>(null);
  const feedbackInFlightRef = useRef(false);

  useEffect(() => {
    if (!logPromptItem) return;
    const timer = window.setTimeout(() => setLogPromptItem(null), 3000);
    return () => window.clearTimeout(timer);
  }, [logPromptItem]);

  const plan = planQuery.data;

  const { pendingFiltered, inactiveItems } = useMemo(() => {
    const items = plan?.items ?? [];
    const pending = items.filter(
      (item) => item.status === "pending" && matchesFilter(item, filter),
    );
    const inactive = items.filter((item) => item.status !== "pending");
    return { pendingFiltered: pending, inactiveItems: inactive };
  }, [plan?.items, filter]);

  const visiblePending = showAll
    ? pendingFiltered
    : pendingFiltered.slice(0, DEFAULT_VISIBLE_COUNT);
  const hiddenCount = Math.max(0, pendingFiltered.length - visiblePending.length);

  const grouped = useMemo(() => {
    return [
      {
        id: "urgent",
        title: "Must Do Now",
        subtitle: "Highest-impact items needing attention today",
        items: visiblePending.filter((i) => i.priority_band === "urgent"),
      },
      {
        id: "high",
        title: "High Priority",
        subtitle: "Keep momentum on active leads and deals",
        items: visiblePending.filter((i) => i.priority_band === "high"),
      },
      {
        id: "medium",
        title: "Follow-Up & Review",
        subtitle: "Steady check-ins and background hygiene",
        items: visiblePending.filter((i) => i.priority_band === "medium"),
      },
    ].filter((section) => section.items.length > 0);
  }, [visiblePending]);

  function handleStatusChange(
    item: DailyPlanItem,
    status: PlanItemStatus,
    snoozedUntil?: string | null,
  ) {
    updateItem.mutate(
      { itemId: item.id, status, snoozed_until: snoozedUntil },
      {
        onSuccess: () => {
          if (status === "done") {
            setLogPromptItem(item);
          } else if (status === "snoozed") {
            toast.info("Snoozed. It will return automatically when due.");
          } else if (status === "dismissed") {
            toast.info("Item dismissed for today.");
          }
        },
        onError: () => {
          toast.error("Couldn't update that checklist item. Please try again.");
        },
      },
    );
  }

  function handleFeedback(itemId: string, feedback: -1 | 1 | null) {
    if (feedbackInFlightRef.current || submitFeedback.isPending) return;
    feedbackInFlightRef.current = true;
    submitFeedback.mutate(
      { itemId, feedback },
      {
        onSettled: () => {
          feedbackInFlightRef.current = false;
        },
        onSuccess: () => {
          toast.success(
            feedback === null
              ? "Feedback removed."
              : feedback === 1
                ? "Thanks — we'll prioritize similar items."
                : "Got it — we'll tune future suggestions.",
          );
        },
        onError: () => {
          toast.error("Unable to save feedback right now.");
        },
      },
    );
  }

  function handleRegenerate() {
    regenerate.mutate(
      { max_items: 20, preserve_acted: true },
      {
        onSuccess: () => {
          toast.success("Today's Plan refreshed with your latest CRM signals.");
        },
        onError: () => {
          toast.error("Failed to refresh Today's Plan.");
        },
      },
    );
  }

  function handleUndoDone() {
    if (!logPromptItem) return;
    const item = logPromptItem;
    setLogPromptItem(null);
    updateItem.mutate(
      { itemId: item.id, status: "pending", snoozed_until: null },
      {
        onError: () => {
          toast.error("Couldn't undo that checklist item. Please try again.");
        },
      },
    );
  }

  function handleConfirmLogActivity() {
    if (!logPromptItem) return;
    const item = logPromptItem;
    setLogPromptItem(null);
    logActivity.mutate(item, {
      onSuccess: () => {
        toast.success("Activity logged to communication history.");
      },
      onError: () => {
        toast.error("Could not log activity automatically.");
      },
    });
  }

  const firstName = user?.full_name?.trim().split(/\s+/)[0] ?? "there";

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto flex w-full max-w-5xl flex-col gap-6 pb-16">
        {/* Static hero header card (no hover tilt/spotlight) */}
        <section className="rounded-2xl border border-slate-200/90 bg-white p-6 shadow-[0_1px_2px_rgba(36,22,21,0.04)] sm:p-7">
          <div className="flex flex-col gap-5">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="min-w-0 space-y-2">
                {plan ? (
                  <p className="text-xs font-medium text-slate-500">
                    {formatPlanDate(plan.plan_date)}
                  </p>
                ) : null}

                <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">
                  {greetingForNow()}, {firstName}
                </h1>

                {planQuery.isLoading ? (
                  <ShimmerBlock className="h-4 w-72 max-w-full" />
                ) : (
                  <p className="max-w-2xl text-sm leading-relaxed text-slate-600">
                    <StateText textKey={plan?.summary ?? "empty"}>
                      {plan?.summary ??
                        "Your personalized daily checklist of highest-impact CRM actions."}
                    </StateText>
                  </p>
                )}
              </div>

              <button
                type="button"
                onClick={handleRegenerate}
                disabled={regenerate.isPending || planQuery.isLoading}
                className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 shadow-xs transition-all hover:border-slate-300 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${regenerate.isPending ? "animate-spin text-blue-700" : ""}`}
                  strokeWidth={1.85}
                />
                {regenerate.isPending ? "Refreshing…" : "Regenerate"}
              </button>
            </div>

            {/* Daily progress bar */}
            {plan && plan.stats.total > 0 ? (
              <div className="space-y-2 pt-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-slate-700 tabular-nums">
                    {plan.stats.done} of {plan.stats.pending + plan.stats.done} active items completed
                  </span>
                  <span className="font-semibold text-blue-700 tabular-nums">
                    {plan.stats.completion_pct}%
                  </span>
                </div>
                <RevealBar
                  percent={plan.stats.completion_pct}
                  color="#1d4ed8"
                  trackClassName="h-2.5 w-full overflow-hidden rounded-full bg-slate-100"
                />
              </div>
            ) : null}

            {/* 4 mini KPI counters */}
            <div className="grid grid-cols-2 gap-3 pt-1 sm:grid-cols-4">
              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                  <Flame className="h-3.5 w-3.5 text-amber-600" strokeWidth={1.8} />
                  Urgent left
                </div>
                <div className="mt-1.5 text-2xl font-semibold text-ink tabular-nums">
                  {planQuery.isLoading ? (
                    <ShimmerBlock className="h-7 w-10" />
                  ) : (
                    <PopNumber value={plan?.stats.urgent_pending ?? 0} />
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" strokeWidth={1.8} />
                  Completed
                </div>
                <div className="mt-1.5 text-2xl font-semibold text-ink tabular-nums">
                  {planQuery.isLoading ? (
                    <ShimmerBlock className="h-7 w-10" />
                  ) : (
                    <PopNumber value={plan?.stats.done ?? 0} />
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                  <Sparkles className="h-3.5 w-3.5 text-blue-700" strokeWidth={1.8} />
                  Remaining
                </div>
                <div className="mt-1.5 text-2xl font-semibold text-ink tabular-nums">
                  {planQuery.isLoading ? (
                    <ShimmerBlock className="h-7 w-10" />
                  ) : (
                    <PopNumber value={plan?.stats.pending ?? 0} />
                  )}
                </div>
              </div>

              <div className="rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-medium text-slate-600">
                  <Clock className="h-3.5 w-3.5 text-slate-500" strokeWidth={1.8} />
                  Est. time
                </div>
                <div className="mt-1.5 text-2xl font-semibold text-ink tabular-nums">
                  {planQuery.isLoading ? (
                    <ShimmerBlock className="h-7 w-16" />
                  ) : (
                    <PopNumber value={`${plan?.stats.estimated_minutes_remaining ?? 0}m`} />
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Filter chips */}
        {plan && plan.items.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            {FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`relative rounded-full px-3.5 py-1.5 text-xs font-medium transition-colors ${
                    active ? "text-white" : "text-slate-600 hover:bg-slate-200/70 hover:text-slate-900"
                  }`}
                >
                  {active ? (
                    <motion.span
                      layoutId="todays-plan-filter"
                      transition={OVERVIEW_SPRING}
                      className="absolute inset-0 rounded-full bg-slate-900"
                    />
                  ) : null}
                  <span className="relative z-10">{f.label}</span>
                </button>
              );
            })}
          </div>
        ) : null}

        {/* Loading skeleton */}
        {planQuery.isLoading ? (
          <div className="flex flex-col gap-3" aria-label="Loading Today's Plan">
            {[0, 1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="rounded-2xl border border-slate-200/90 bg-white p-5"
              >
                <div className="flex items-start gap-3.5">
                  <ShimmerBlock className="h-6 w-6 rounded-full" />
                  <div className="flex-1 space-y-2">
                    <ShimmerBlock className="h-4 w-2/3" />
                    <ShimmerBlock className="h-3 w-full max-w-md" />
                    <div className="flex gap-2 pt-1">
                      <ShimmerBlock className="h-5 w-24" />
                      <ShimmerBlock className="h-5 w-16" />
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : planQuery.isError ? (
          <div
            role="alert"
            className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-slate-200 bg-white p-10 text-center"
          >
            <AlertCircle className="h-8 w-8 text-amber-600" strokeWidth={1.75} />
            <p className="text-sm font-medium text-ink">
              Couldn&apos;t load Today&apos;s Plan
            </p>
            <p className="max-w-sm text-xs text-slate-500">
              Please check that the API is running and try again.
            </p>
            <button
              type="button"
              onClick={() => planQuery.refetch()}
              className="mt-1 rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
            >
              Retry
            </button>
          </div>
        ) : pendingFiltered.length === 0 ? (
          <TiltSpotlightCard tilt={false} className="p-10 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border border-emerald-200 bg-emerald-50 text-emerald-700">
              <CheckCircle2 className="h-6 w-6" strokeWidth={1.85} />
            </div>
            <h2 className="mt-4 text-lg font-semibold text-ink">
              {plan && plan.stats.done > 0
                ? "You're all caught up for today"
                : filter !== "all"
                  ? "No items match this filter"
                  : "Nothing urgent waiting on you yet"}
            </h2>
            <p className="mx-auto mt-1.5 max-w-md text-xs leading-relaxed text-slate-500">
              {filter !== "all"
                ? "Try switching back to All to see the rest of your checklist."
                : "New leads, stalled deals, inbound replies, and pending Chat-to-Lead imports will show up here automatically."}
            </p>
            <div className="mt-5 flex flex-wrap items-center justify-center gap-4">
              {filter !== "all" ? (
                <button
                  type="button"
                  onClick={() => setFilter("all")}
                  className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800"
                >
                  Show all items
                </button>
              ) : (
                <>
                  <LearnMoreLink href="/leads/capture">Capture from chat</LearnMoreLink>
                  <LearnMoreLink href="/leads">View leads</LearnMoreLink>
                </>
              )}
            </div>
          </TiltSpotlightCard>
        ) : (
          <div className="flex flex-col gap-6">
            {grouped.map((section) => (
              <section key={section.id} className="flex flex-col gap-3">
                <div className="flex items-baseline justify-between px-1">
                  <div>
                    <h2 className="text-sm font-semibold tracking-tight text-ink">
                      {section.title}
                    </h2>
                    <p className="text-xs text-slate-500">{section.subtitle}</p>
                  </div>
                  <span className="text-xs font-medium text-slate-400 tabular-nums">
                    {section.items.length}
                  </span>
                </div>

                <ul className="flex flex-col gap-3">
                  <AnimatePresence initial={false}>
                    {section.items.map((item, idx) => (
                      <PlanChecklistItem
                        key={item.id}
                        item={item}
                        index={idx}
                        feedbackPending={
                          submitFeedback.isPending &&
                          submitFeedback.variables?.itemId === item.id
                        }
                        onStatusChange={handleStatusChange}
                        onFeedback={handleFeedback}
                      />
                    ))}
                  </AnimatePresence>
                </ul>
              </section>
            ))}

            {/* Top 10 / See all toggle */}
            {pendingFiltered.length > DEFAULT_VISIBLE_COUNT ? (
              <div className="flex justify-center pt-1">
                <button
                  type="button"
                  onClick={() => setShowAll((prev) => !prev)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 shadow-xs transition-colors hover:border-slate-300 hover:bg-slate-50"
                >
                  {showAll
                    ? "Show top 10"
                    : `See all (${hiddenCount} more)`}
                  <ChevronDown
                    className={`h-3.5 w-3.5 text-slate-400 transition-transform ${showAll ? "rotate-180" : ""}`}
                  />
                </button>
              </div>
            ) : null}
          </div>
        )}

        {/* Collapsible completed / snoozed / dismissed section */}
        {inactiveItems.length > 0 ? (
          <section className="rounded-2xl border border-slate-200/90 bg-white/70 p-4 sm:p-5">
            <button
              type="button"
              onClick={() => setCompletedOpen((open) => !open)}
              className="flex w-full items-center justify-between text-left"
            >
              <span className="text-sm font-medium text-slate-700">
                Completed, snoozed &amp; dismissed ({inactiveItems.length})
              </span>
              <ChevronDown
                className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                  completedOpen ? "rotate-180" : ""
                }`}
              />
            </button>

            <AnimatePresence initial={false}>
              {completedOpen ? (
                <motion.ul
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={{ duration: 0.22, ease: OVERVIEW_EASE }}
                  className="mt-4 flex flex-col gap-3 overflow-hidden"
                >
                  {inactiveItems.map((item, idx) => (
                    <PlanChecklistItem
                      key={item.id}
                      item={item}
                      index={idx}
                      feedbackPending={
                        submitFeedback.isPending &&
                        submitFeedback.variables?.itemId === item.id
                      }
                      onStatusChange={handleStatusChange}
                      onFeedback={handleFeedback}
                    />
                  ))}
                </motion.ul>
              ) : null}
            </AnimatePresence>
          </section>
        ) : null}

        {/* Floating 3-second Undo (and optional Log Activity) prompt on check-off */}
        <AnimatePresence>
          {logPromptItem ? (
            <motion.div
              role="status"
              initial={{ opacity: 0, y: 18, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.96 }}
              transition={OVERVIEW_SPRING}
              className="fixed bottom-5 left-1/2 z-50 flex w-[min(92vw,460px)] -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-slate-900 px-4 py-3 text-white shadow-xl"
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-semibold">
                  Marked done: {logPromptItem.entity_label}
                </p>
                {OUTREACH_ACTIONS.has(logPromptItem.action_type) &&
                (logPromptItem.lead_id || logPromptItem.deal_id) ? (
                  <p className="text-[11px] text-slate-300">
                    Log this {logPromptItem.action_type} or undo within 3 seconds.
                  </p>
                ) : (
                  <p className="text-[11px] text-slate-300">
                    Undo within 3 seconds.
                  </p>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleUndoDone}
                  disabled={updateItem.isPending}
                  className="rounded-lg border border-slate-600 px-2.5 py-1.5 text-xs font-medium text-white transition-colors hover:bg-slate-800"
                >
                  Undo
                </button>
                {OUTREACH_ACTIONS.has(logPromptItem.action_type) &&
                (logPromptItem.lead_id || logPromptItem.deal_id) ? (
                  <button
                    type="button"
                    onClick={handleConfirmLogActivity}
                    disabled={logActivity.isPending}
                    className="rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-900 transition-colors hover:bg-slate-100"
                  >
                    Log activity
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setLogPromptItem(null)}
                  aria-label="Dismiss prompt"
                  className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
