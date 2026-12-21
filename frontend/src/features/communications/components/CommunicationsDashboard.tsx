"use client";

import { useState } from "react";
import { Plus, X } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useActivitySummaryQuery } from "@/features/communications/api";
import { ActivityLogForm } from "@/features/communications/components/ActivityLogForm";
import { CommunicationTimeline } from "@/features/communications/components/CommunicationTimeline";
import {
  ACTIVITY_DIRECTIONS,
  ACTIVITY_TYPES,
  activityTypeLabel,
} from "@/features/communications/format";
import { useAuthStore } from "@/stores/auth-store";
import type { ActivityDirection, ActivityType } from "@/types/activities";

const SCOPE_LABELS: Record<string, string> = {
  admin: "All teams",
  manager: "Teams you lead",
  sales_rep: "Yours only",
};

function BarList({
  items,
  total,
}: {
  items: Array<{ key: string; label: string; count: number }>;
  total: number;
}) {
  return (
    <ul className="flex flex-col gap-3">
      {items.map((item) => {
        const pct = total > 0 ? Math.round((item.count / total) * 100) : 0;
        return (
          <li key={item.key} className="flex flex-col gap-1">
            <div className="flex items-center justify-between text-sm">
              <span className="text-slate-700">{item.label}</span>
              <span className="font-mono text-xs tabular-nums text-slate-600">
                {item.count} ({pct}%)
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-slate-700"
                style={{ width: `${pct}%` }}
              />
            </div>
          </li>
        );
      })}
    </ul>
  );
}

export function CommunicationsDashboard() {
  const user = useAuthStore((state) => state.user);
  const [typeFilter, setTypeFilter] = useState<ActivityType | "">("");
  const [directionFilter, setDirectionFilter] = useState<
    ActivityDirection | ""
  >("");
  const [searchQuery, setSearchQuery] = useState("");
  const [showLogForm, setShowLogForm] = useState(false);

  const summaryQuery = useActivitySummaryQuery();
  const summary = summaryQuery.data;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Communication history
            </h1>
            {user ? (
              <Badge tone="neutral">
                {SCOPE_LABELS[user.role] ?? user.role}
              </Badge>
            ) : null}
          </div>
          <p className="text-sm text-slate-600">
            Centralized timeline of calls, meetings, emails, messages, and notes
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Channel
            <select
              aria-label="Channel"
              value={typeFilter}
              onChange={(event) =>
                setTypeFilter(event.target.value as ActivityType | "")
              }
              className="h-9 rounded-lg border border-field bg-white px-3 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700"
            >
              <option value="">All channels</option>
              {ACTIVITY_TYPES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Direction
            <select
              aria-label="Direction"
              value={directionFilter}
              onChange={(event) =>
                setDirectionFilter(
                  event.target.value as ActivityDirection | "",
                )
              }
              className="h-9 rounded-lg border border-field bg-white px-3 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700"
            >
              <option value="">All directions</option>
              {ACTIVITY_DIRECTIONS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-col gap-1">
            <span className="text-xs font-medium text-transparent select-none">
              Action
            </span>
            <Button
              type="button"
              onClick={() => setShowLogForm((prev) => !prev)}
              className="h-9 px-3.5 text-sm"
            >
              {showLogForm ? (
                <>
                  <X className="h-4 w-4" strokeWidth={1.75} />
                  <span>Close</span>
                </>
              ) : (
                <>
                  <Plus className="h-4 w-4" strokeWidth={1.75} />
                  <span>Log interaction</span>
                </>
              )}
            </Button>
          </div>
        </div>
      </div>

      {showLogForm ? (
        <Card>
          <h2 className="mb-4 text-base font-medium text-slate-900">
            Log new interaction
          </h2>
          <ActivityLogForm onSuccess={() => setShowLogForm(false)} />
        </Card>
      ) : null}

      {summary ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Card>
            <p className="text-xs font-medium text-slate-500">
              Total interactions
            </p>
            <p className="mt-2 text-3xl font-medium tabular-nums text-slate-900">
              {summary.total_activities}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {summary.last_7_days} in last 7 days
            </p>
          </Card>

          <Card>
            <p className="text-xs font-medium text-slate-500">Calls</p>
            <p className="mt-2 text-3xl font-medium tabular-nums text-blue-700">
              {summary.calls_count}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Inbound & outbound logged
            </p>
          </Card>

          <Card>
            <p className="text-xs font-medium text-slate-500">
              Meetings & emails
            </p>
            <p className="mt-2 text-3xl font-medium tabular-nums text-slate-900">
              {summary.meetings_count + summary.emails_count}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {summary.meetings_count} meetings · {summary.emails_count} emails
            </p>
          </Card>

          <Card>
            <p className="text-xs font-medium text-slate-500">
              Messages & notes
            </p>
            <p className="mt-2 text-3xl font-medium tabular-nums text-slate-900">
              {summary.messaging_count + summary.notes_count}
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {summary.messaging_count} messages · {summary.notes_count} notes
            </p>
          </Card>
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="text-base font-medium text-slate-900">
                Activity timeline
              </h2>
              <p className="text-xs text-slate-500">
                Most recent interactions first
              </p>
            </div>
            <input
              type="search"
              aria-label="Search communications"
              placeholder="Search subject, notes, lead..."
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              className="h-9 w-full rounded-lg border border-field bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700 sm:w-64"
            />
          </div>
          <CommunicationTimeline
            typeFilter={typeFilter}
            directionFilter={directionFilter}
            searchQuery={searchQuery}
            onTypeFilterChange={setTypeFilter}
          />
        </Card>

        <Card>
          <h2 className="mb-4 text-base font-medium text-slate-900">
            Channel breakdown
          </h2>
          {summaryQuery.isLoading ? (
            <p className="text-sm text-slate-500">Loading breakdown...</p>
          ) : summary ? (
            <BarList
              total={summary.total_activities}
              items={summary.by_type
                .filter((item) => item.type !== "system" || item.count > 0)
                .map((item) => ({
                  key: item.type,
                  label: activityTypeLabel(item.type),
                  count: item.count,
                }))}
            />
          ) : (
            <p className="text-sm text-slate-500">No data available</p>
          )}
        </Card>
      </div>
    </div>
  );
}
