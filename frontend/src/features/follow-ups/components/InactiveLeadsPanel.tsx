"use client";

import Link from "next/link";
import { AlertTriangle, CalendarClock } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ApiError } from "@/lib/api";
import { useInactiveLeadsQuery } from "@/features/follow-ups/api";
import {
  formatFollowUpDate,
  followUpStatusLabel,
} from "@/features/follow-ups/format";
import type { InactiveLead } from "@/features/follow-ups/types";

const THRESHOLDS = [3, 5, 7];

interface InactiveLeadsPanelProps {
  thresholdDays: number;
  onThresholdChange: (days: number) => void;
  onSchedule: (lead: InactiveLead) => void;
}

function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.detail;
  return "Inactive leads could not be loaded.";
}

export function InactiveLeadsPanel({
  thresholdDays,
  onThresholdChange,
  onSchedule,
}: InactiveLeadsPanelProps) {
  const query = useInactiveLeadsQuery(thresholdDays);
  const items = query.data?.items ?? [];

  return (
    <Card className="overflow-hidden !p-0">
      <div className="flex flex-col gap-3 border-b border-slate-200 p-4 md:px-6 md:py-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
              <AlertTriangle
                className="h-4 w-4 text-amber-600"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              Inactive Leads Alert
            </h2>
            <p className="text-sm text-slate-600">
              Active-stage leads with no recent interaction — schedule a follow-up
              before they go cold.
            </p>
          </div>
          <div
            role="group"
            aria-label="Inactive lead threshold"
            className="flex flex-wrap gap-2"
          >
            {THRESHOLDS.map((days) => {
              const active = thresholdDays === days;
              return (
                <button
                  key={days}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onThresholdChange(days)}
                  className={`h-8 rounded-full border px-3 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                    active
                      ? "border-blue-700 bg-blue-700 font-medium text-white"
                      : "border-field bg-white text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {days} days
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {query.isLoading ? (
        <p role="status" className="px-4 py-8 text-center text-sm text-slate-500">
          Checking inactive leads...
        </p>
      ) : query.isError ? (
        <p role="alert" className="px-4 py-8 text-center text-sm text-red-700">
          {errorText(query.error)}
        </p>
      ) : items.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-slate-600">
          No inactive leads detected for this threshold.
        </p>
      ) : (
        <ul className="divide-y divide-slate-200">
          {items.map((lead) => (
            <li
              key={lead.id}
              className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 md:px-6"
            >
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/leads/${lead.id}`}
                    className="break-words font-medium text-slate-900 hover:text-blue-700 hover:underline"
                  >
                    {lead.title}
                  </Link>
                  <span className="rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-800">
                    {lead.days_inactive} days inactive
                  </span>
                </div>
                <p className="mt-1 break-words text-xs text-slate-600">
                  {lead.contact_name}
                  {lead.owner_name ? ` · ${lead.owner_name}` : ""}
                  {" · "}
                  {followUpStatusLabel(lead.status)}
                </p>
                <p className="mt-0.5 text-xs text-slate-500">
                  Last activity: {formatFollowUpDate(lead.last_activity_at)}
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                className="h-8 shrink-0 px-3 text-xs"
                onClick={() => onSchedule(lead)}
              >
                <CalendarClock
                  className="h-3.5 w-3.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                Schedule follow-up
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
