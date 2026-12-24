"use client";

import Link from "next/link";
import { useState } from "react";
import { RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ApiError } from "@/lib/api";
import { formatBudget } from "@/features/leads/format";
import {
  useLeadRankingsQuery,
  useRecalculateAllLeadScoresMutation,
} from "@/features/lead-scoring/api";
import { LeadScoreBadge } from "@/features/lead-scoring/components/LeadScoreBadge";
import { LeadScoreBreakdown } from "@/features/lead-scoring/components/LeadScoreBreakdown";
import type {
  LeadScoreBand,
  RankedLead,
  ScoreBreakdown,
} from "@/features/lead-scoring/types";

type BandFilter = LeadScoreBand | "all";

const FILTERS: Array<{ value: BandFilter; label: string }> = [
  { value: "all", label: "All priorities" },
  { value: "hot", label: "Hot" },
  { value: "warm", label: "Warm" },
  { value: "cold", label: "Cold" },
];

const BAND_HEADINGS: Record<LeadScoreBand, string> = {
  hot: "Hot leads",
  warm: "Warm leads",
  cold: "Cold leads",
};

function breakdownOf(item: RankedLead): ScoreBreakdown | null {
  const value = item.lead.score_breakdown as ScoreBreakdown | null | undefined;
  return value ?? null;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError) return error.detail;
  return "Unable to load prioritized leads. Please try again.";
}

function LeadRankingRow({ item }: { item: RankedLead }) {
  const breakdown = breakdownOf(item);
  return (
    <li className="flex flex-col gap-2 px-4 py-3 md:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-3">
          <span className="mt-0.5 w-7 shrink-0 text-center text-xs font-semibold tabular-nums text-slate-500">
            #{item.rank}
          </span>
          <div className="min-w-0">
            <Link
              href={`/leads/${item.lead.id}`}
              className="break-words font-medium text-slate-900 hover:text-blue-700 hover:underline"
            >
              {item.lead.title}
            </Link>
            <p className="mt-0.5 break-words text-xs text-slate-600">
              {item.lead.contact.full_name}
              {item.lead.company ? ` · ${item.lead.company.name}` : ""}
            </p>
            <p className="mt-0.5 text-xs text-slate-500">
              {formatBudget(item.lead)}
              {item.lead.owner ? ` · ${item.lead.owner.full_name}` : ""}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <LeadScoreBadge score={item.score} band={item.score_band} />
          <LeadScoreBreakdown breakdown={breakdown} />
        </div>
      </div>
    </li>
  );
}

/**
 * Prioritized leads view (Hot -> Warm -> Cold) backed by TanStack Query.
 * Supports band filtering and an explicit server-side recalculation action.
 */
export function PrioritizedLeads() {
  const [filter, setFilter] = useState<BandFilter>("all");
  const rankingsQuery = useLeadRankingsQuery(filter);
  const recalcMutation = useRecalculateAllLeadScoresMutation();
  const items = rankingsQuery.data?.items ?? [];

  const grouped = items.reduce<Record<LeadScoreBand, RankedLead[]>>(
    (acc, item) => {
      const band = item.score_band;
      if (band === "hot" || band === "warm" || band === "cold") {
        acc[band].push(item);
      }
      return acc;
    },
    { hot: [], warm: [], cold: [] },
  );
  const unscored = items.filter((item) => item.score_band === null);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-slate-900">
            Prioritized leads
          </h2>
          <p className="text-sm text-slate-600">
            Ranked Hot → Warm → Cold using budget, requirements, urgency and engagement.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          onClick={() => recalcMutation.mutate()}
          isLoading={recalcMutation.isPending}
          className="whitespace-nowrap"
        >
          <RefreshCw className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          {recalcMutation.isPending ? "Recalculating..." : "Recalculate scores"}
        </Button>
      </div>

      {recalcMutation.isError ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorMessage(recalcMutation.error)}
        </p>
      ) : null}

      <div
        role="group"
        aria-label="Filter prioritized leads by tier"
        className="flex flex-wrap gap-2"
      >
        {FILTERS.map((option) => {
          const active = filter === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(option.value)}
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
        {rankingsQuery.data ? (
          <span className="self-center text-xs text-slate-500">
            {rankingsQuery.data.total}{" "}
            {rankingsQuery.data.total === 1 ? "lead" : "leads"}
          </span>
        ) : null}
      </div>

      <Card className="overflow-hidden !p-0">
        {rankingsQuery.isLoading ? (
          <p className="px-4 py-10 text-center text-sm text-slate-500" role="status">
            Loading prioritized leads...
          </p>
        ) : rankingsQuery.isError ? (
          <p role="alert" className="px-4 py-10 text-center text-sm text-red-700">
            {errorMessage(rankingsQuery.error)}
          </p>
        ) : items.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-slate-600">
            No leads match this priority filter.
          </p>
        ) : (
          <div className="flex flex-col">
            {(["hot", "warm", "cold"] as LeadScoreBand[]).map((band) => {
              const bandItems = grouped[band];
              if (bandItems.length === 0) return null;
              return (
                <section key={band} aria-label={BAND_HEADINGS[band]}>
                  <h3 className="border-y border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-600 md:px-6">
                    {BAND_HEADINGS[band]} ({bandItems.length})
                  </h3>
                  <ul className="divide-y divide-slate-200">
                    {bandItems.map((item) => (
                      <LeadRankingRow key={item.lead.id} item={item} />
                    ))}
                  </ul>
                </section>
              );
            })}
            {unscored.length > 0 ? (
              <section aria-label="Unscored leads">
                <h3 className="border-y border-slate-200 bg-slate-50 px-4 py-2 text-xs font-semibold uppercase tracking-wide text-slate-600 md:px-6">
                  Unscored ({unscored.length})
                </h3>
                <ul className="divide-y divide-slate-200">
                  {unscored.map((item) => (
                    <LeadRankingRow key={item.lead.id} item={item} />
                  ))}
                </ul>
              </section>
            ) : null}
          </div>
        )}
      </Card>
    </div>
  );
}
