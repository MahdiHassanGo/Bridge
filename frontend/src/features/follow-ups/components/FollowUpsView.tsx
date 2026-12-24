"use client";

import { useState } from "react";
import { BellRing, CalendarClock, CheckCircle2, Plus, RefreshCw, Timer } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ApiError } from "@/lib/api";
import {
  useCompleteFollowUpMutation,
  useFollowUpSummaryQuery,
  useFollowUpsQuery,
  useRescheduleFollowUpMutation,
  useRunFollowUpRemindersMutation,
  useSnoozeFollowUpMutation,
} from "@/features/follow-ups/api";
import { FollowUpCard } from "@/features/follow-ups/components/FollowUpCard";
import {
  FollowUpFormModal,
  type FollowUpPrefill,
} from "@/features/follow-ups/components/FollowUpFormModal";
import { InactiveLeadsPanel } from "@/features/follow-ups/components/InactiveLeadsPanel";
import type {
  FollowUpItem,
  FollowUpView,
  InactiveLead,
} from "@/features/follow-ups/types";
import { toast } from "@/stores/toast-store";

const VIEWS: Array<{ value: FollowUpView; label: string }> = [
  { value: "all", label: "All" },
  { value: "today", label: "Today" },
  { value: "upcoming", label: "Upcoming" },
  { value: "overdue", label: "Overdue" },
  { value: "completed", label: "Completed" },
];

function errorDetail(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.detail;
  return fallback;
}

function SummaryCard({
  label,
  value,
  hint,
  tone,
  icon,
}: {
  label: string;
  value: number | null;
  hint: string;
  tone: string;
  icon: React.ReactNode;
}) {
  return (
    <Card className="flex items-start justify-between gap-3 !p-4">
      <div>
        <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
          {label}
        </p>
        <p
          className="mt-1 text-2xl font-semibold tabular-nums text-slate-900"
          data-testid={`summary-${label.toLowerCase().replace(/\s+/g, "-")}`}
        >
          {value === null ? "—" : value}
        </p>
        <p className="mt-1 text-xs text-slate-500">{hint}</p>
      </div>
      <span
        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-lg ${tone}`}
        aria-hidden="true"
      >
        {icon}
      </span>
    </Card>
  );
}

export function FollowUpsView() {
  const [view, setView] = useState<FollowUpView>("all");
  const [thresholdDays, setThresholdDays] = useState(5);
  const [modal, setModal] = useState<{
    key: number;
    initial: FollowUpPrefill | null;
  } | null>(null);

  const summaryQuery = useFollowUpSummaryQuery(thresholdDays);
  const followUpsQuery = useFollowUpsQuery(view);
  const completeMutation = useCompleteFollowUpMutation();
  const rescheduleMutation = useRescheduleFollowUpMutation();
  const snoozeMutation = useSnoozeFollowUpMutation();
  const remindersMutation = useRunFollowUpRemindersMutation();

  const summary = summaryQuery.data;
  const items = followUpsQuery.data?.items ?? [];

  function openNewFollowUp() {
    setModal((prev) => ({ key: (prev?.key ?? 0) + 1, initial: null }));
  }

  function scheduleForLead(lead: InactiveLead) {
    setModal((prev) => ({
      key: (prev?.key ?? 0) + 1,
      initial: {
        lead_id: lead.id,
        lead_label: lead.title,
        title: `Follow up with ${lead.title}`,
        type: "call",
        priority: "high",
      },
    }));
  }

  function handleComplete(item: FollowUpItem) {
    completeMutation.mutate(
      { id: item.id, version: item.version },
      {
        onSuccess: () => toast.success("Follow-up completed."),
        onError: (error) =>
          toast.error(errorDetail(error, "Could not complete the follow-up.")),
      },
    );
  }

  function handleReschedule(item: FollowUpItem, dueAtIso: string) {
    rescheduleMutation.mutate(
      { id: item.id, version: item.version, due_at: dueAtIso },
      {
        onSuccess: () => toast.success("Follow-up rescheduled."),
        onError: (error) =>
          toast.error(errorDetail(error, "Could not reschedule the follow-up.")),
      },
    );
  }

  function handleSnooze(item: FollowUpItem) {
    const snoozedUntil = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    snoozeMutation.mutate(
      { id: item.id, version: item.version, snoozed_until: snoozedUntil },
      {
        onSuccess: () => toast.info("Follow-up snoozed for 1 day."),
        onError: (error) =>
          toast.error(errorDetail(error, "Could not snooze the follow-up.")),
      },
    );
  }

  function handleRunReminders() {
    remindersMutation.mutate(thresholdDays, {
      onSuccess: (result) => {
        toast.success(
          result.total_created === 1
            ? "Created 1 reminder."
            : `Created ${result.total_created} reminders.`,
        );
      },
      onError: (error) =>
        toast.error(errorDetail(error, "Could not run reminders.")),
    });
  }

  const busy =
    completeMutation.isPending ||
    rescheduleMutation.isPending ||
    snoozeMutation.isPending;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Follow-Ups & Reminders
          </h1>
          <p className="text-sm text-slate-600">
            Schedule calls, meetings and emails, keep track of deadlines, and
            re-engage inactive leads.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant="secondary"
            onClick={handleRunReminders}
            isLoading={remindersMutation.isPending}
            className="whitespace-nowrap"
          >
            <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            {remindersMutation.isPending ? "Checking..." : "Run reminders"}
          </Button>
          <Button type="button" onClick={openNewFollowUp} className="whitespace-nowrap">
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            New follow-up
          </Button>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <SummaryCard
          label="Overdue"
          value={summary ? summary.overdue : null}
          hint="Past due and still open"
          tone="bg-red-50 text-red-600"
          icon={<Timer className="h-5 w-5" strokeWidth={1.75} />}
        />
        <SummaryCard
          label="Due Today"
          value={summary ? summary.due_today : null}
          hint="Still ahead today"
          tone="bg-amber-50 text-amber-600"
          icon={<CalendarClock className="h-5 w-5" strokeWidth={1.75} />}
        />
        <SummaryCard
          label="Upcoming"
          value={summary ? summary.upcoming : null}
          hint="Scheduled for later"
          tone="bg-blue-50 text-blue-700"
          icon={<BellRing className="h-5 w-5" strokeWidth={1.75} />}
        />
        <SummaryCard
          label="Inactive Leads"
          value={summary ? summary.inactive_leads : null}
          hint={`No activity for ${thresholdDays}+ days`}
          tone="bg-slate-100 text-slate-700"
          icon={<CheckCircle2 className="h-5 w-5" strokeWidth={1.75} />}
        />
      </div>

      {summaryQuery.isError ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorDetail(summaryQuery.error, "Summary counts could not be loaded.")}
        </p>
      ) : null}

      <div
        role="group"
        aria-label="Filter follow-ups"
        className="flex flex-wrap gap-2"
      >
        {VIEWS.map((option) => {
          const active = view === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => setView(option.value)}
              className={`h-8 rounded-full border px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                active
                  ? "border-blue-700 bg-blue-700 font-medium text-white"
                  : "border-field bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <Card className="overflow-hidden !p-0">
        {followUpsQuery.isLoading ? (
          <p role="status" className="px-4 py-10 text-center text-sm text-slate-500">
            Loading follow-ups...
          </p>
        ) : followUpsQuery.isError ? (
          <p role="alert" className="px-4 py-10 text-center text-sm text-red-700">
            {errorDetail(
              followUpsQuery.error,
              "Follow-ups could not be loaded. Please try again.",
            )}
          </p>
        ) : items.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-slate-600">
            No follow-ups in this view. Schedule one with New follow-up.
          </p>
        ) : (
          <ul className="divide-y divide-slate-200">
            {items.map((item) => (
              <FollowUpCard
                key={item.id}
                item={item}
                busy={busy}
                onComplete={handleComplete}
                onReschedule={handleReschedule}
                onSnooze={handleSnooze}
              />
            ))}
          </ul>
        )}
      </Card>

      <InactiveLeadsPanel
        thresholdDays={thresholdDays}
        onThresholdChange={setThresholdDays}
        onSchedule={scheduleForLead}
      />

      {modal ? (
        <FollowUpFormModal
          key={modal.key}
          open
          initial={modal.initial}
          onClose={() => setModal(null)}
        />
      ) : null}
    </div>
  );
}
