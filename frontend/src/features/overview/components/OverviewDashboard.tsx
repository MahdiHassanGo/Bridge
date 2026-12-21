"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { useAnalyticsDashboardQuery } from "@/features/analytics/api";
import {
  useActivitiesQuery,
  useActivitySummaryQuery,
} from "@/features/communications/api";
import {
  activityTypeLabel,
  activityTypeTone,
} from "@/features/communications/format";
import {
  useReport,
  type Dashboard as LostDealsDashboard,
} from "@/features/lost-deals/api";
import { usePipelineBoard } from "@/features/pipeline/api";
import { useAuthStore } from "@/stores/auth-store";
import { BridgeMarkScene } from "@/features/overview/components/BridgeMarkScene";
import {
  CurrentPipelinePanel,
  DealOutcomesDonut,
  LeadIntakeChart,
  MiniSparkline,
  TopLeadSourcesPanel,
} from "@/features/overview/components/OverviewCharts";
import {
  OVERVIEW_PERIODS,
  activityHref,
  buildDailyIntakeSeries,
  dhakaDateRange,
  formatActivityDate,
  formatCurrencyLines,
  overviewScopeLabel,
  periodLabel,
  type OverviewPeriod,
} from "@/features/overview/format";

function KpiCard({
  label,
  value,
  meta,
  badge,
  loading,
  error,
  onRetry,
  sparkline,
}: {
  label: string;
  value: string | number;
  meta: string;
  badge?: string;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  sparkline?: React.ReactNode;
}) {
  return (
    <Card className="flex min-w-0 flex-col justify-between gap-2 p-5">
      <div className="flex items-start justify-between gap-2">
        <p className="text-xs font-medium text-slate-600">{label}</p>
        {badge ? <Badge tone="neutral">{badge}</Badge> : null}
      </div>

      {loading ? (
        <div className="space-y-2 py-1" aria-label={`Loading ${label}`}>
          <div className="h-8 w-20 animate-pulse rounded bg-slate-100" />
          <div className="h-3 w-28 animate-pulse rounded bg-slate-100" />
        </div>
      ) : error ? (
        <div role="alert" className="flex items-center justify-between gap-2 py-2 text-xs text-slate-600">
          <span>Unavailable</span>
          <button
            type="button"
            onClick={onRetry}
            className="font-medium text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Retry
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-end justify-between gap-3">
            <p className="text-3xl font-semibold tracking-tight text-ink tabular-nums">
              {value}
            </p>
            {sparkline}
          </div>
          <p className="text-xs text-slate-500 tabular-nums">{meta}</p>
        </>
      )}
    </Card>
  );
}

export function OverviewDashboard() {
  const user = useAuthStore((state) => state.user);
  const [period, setPeriod] = useState<OverviewPeriod>("30d");

  const range = useMemo(() => dhakaDateRange(period), [period]);
  const label = periodLabel(period);

  const analyticsQuery = useAnalyticsDashboardQuery({
    period,
    source_id: "",
  });

  const pipelineQuery = usePipelineBoard({
    per_stage_limit: 1,
  });

  const outcomesQuery = useReport<LostDealsDashboard>(
    `lost-deals/dashboard?start=${range.start}&end=${range.end}`,
  );

  const activitySummaryQuery = useActivitySummaryQuery();
  const recentActivitiesQuery = useActivitiesQuery({ limit: 5 });

  const intakeSeries = useMemo(
    () =>
      buildDailyIntakeSeries(
        analyticsQuery.data?.trend ?? [],
        range.start,
        range.end,
      ),
    [analyticsQuery.data?.trend, range.start, range.end],
  );

  const openValueLines = formatCurrencyLines(
    pipelineQuery.data?.summary.total_open_value_by_currency,
  );
  const openDealsMeta = (() => {
    const rotting = pipelineQuery.data?.summary.rotting_count ?? 0;
    const parts: string[] = [];
    if (openValueLines.length > 0) {
      parts.push(openValueLines.join(" · "));
    }
    if (rotting > 0) {
      parts.push(`${rotting} rotting`);
    }
    return parts.length > 0 ? parts.join(" · ") : "Across open stages";
  })();

  const interactionValue =
    period === "7d"
      ? (activitySummaryQuery.data?.last_7_days ?? 0)
      : (activitySummaryQuery.data?.total_activities ?? 0);

  const interactionBadge = period === "7d" ? "7 days" : "All-time";
  const interactionMeta =
    period === "7d"
      ? "Logged in the last 7 days"
      : `${activitySummaryQuery.data?.last_7_days ?? 0} in last 7 days · not filtered by period`;

  return (
    <div className="flex flex-col gap-6">
      <header className="flex flex-col justify-between gap-4 border-b border-slate-200 pb-5 lg:flex-row lg:items-center">
        <div className="flex min-w-0 items-center gap-6">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-2xl font-semibold tracking-tight text-ink">
                Overview
              </h1>
              <Badge tone="neutral">{overviewScopeLabel(user?.role)}</Badge>
            </div>
            <p className="mt-1 text-sm text-slate-600">
              Sales intake, deal outcomes, and active pipeline snapshot
            </p>
          </div>
          <BridgeMarkScene />
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label="Date range"
            className="inline-flex rounded-lg border border-field bg-white p-0.5"
          >
            {OVERVIEW_PERIODS.map((item) => {
              const selected = item.value === period;
              return (
                <button
                  key={item.value}
                  type="button"
                  aria-pressed={selected}
                  onClick={() => setPeriod(item.value)}
                  className={`h-8 rounded-md px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                    selected
                      ? "bg-blue-700 text-white"
                      : "text-slate-700 hover:bg-slate-100"
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </div>

          <Link href="/pipeline" className="shrink-0">
            <Button variant="secondary" className="h-9 px-3.5 text-xs">
              <span>View pipeline</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </Button>
          </Link>
        </div>
      </header>

      <section
        aria-label="Key metrics"
        className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
      >
        <KpiCard
          label="New leads"
          value={analyticsQuery.data?.kpis.total_leads ?? 0}
          meta={`${analyticsQuery.data?.kpis.new_leads ?? 0} still new · ${label}`}
          loading={analyticsQuery.isLoading}
          error={analyticsQuery.isError}
          onRetry={() => void analyticsQuery.refetch()}
          sparkline={<MiniSparkline data={intakeSeries} />}
        />

        <KpiCard
          label="Open deals"
          badge="Snapshot"
          value={pipelineQuery.data?.summary.total_open_deals ?? 0}
          meta={openDealsMeta}
          loading={pipelineQuery.isLoading}
          error={pipelineQuery.isError}
          onRetry={() => void pipelineQuery.refetch()}
        />

        <KpiCard
          label="Lead conversion rate"
          value={`${analyticsQuery.data?.kpis.conversion_rate ?? 0}%`}
          meta={`${analyticsQuery.data?.kpis.converted_leads ?? 0} of ${analyticsQuery.data?.kpis.total_leads ?? 0} created in ${label}`}
          loading={analyticsQuery.isLoading}
          error={analyticsQuery.isError}
          onRetry={() => void analyticsQuery.refetch()}
        />

        <KpiCard
          label="Logged interactions"
          badge={interactionBadge}
          value={interactionValue}
          meta={interactionMeta}
          loading={activitySummaryQuery.isLoading}
          error={activitySummaryQuery.isError}
          onRetry={() => void activitySummaryQuery.refetch()}
        />
      </section>

      <section
        aria-label="Lead intake and deal outcomes"
        className="grid grid-cols-1 gap-4 lg:grid-cols-3"
      >
        <LeadIntakeChart
          data={intakeSeries}
          periodLabel={label}
          loading={analyticsQuery.isLoading}
          error={analyticsQuery.isError}
          onRetry={() => void analyticsQuery.refetch()}
        />
        <DealOutcomesDonut
          data={outcomesQuery.data}
          periodLabel={label}
          loading={outcomesQuery.isLoading}
          error={outcomesQuery.isError}
          onRetry={() => void outcomesQuery.refetch()}
        />
      </section>

      <section
        aria-label="Pipeline, lead sources, and recent interactions"
        className="grid grid-cols-1 gap-4 lg:grid-cols-3"
      >
        <CurrentPipelinePanel
          stages={pipelineQuery.data?.stages}
          loading={pipelineQuery.isLoading}
          error={pipelineQuery.isError}
          onRetry={() => void pipelineQuery.refetch()}
        />

        <TopLeadSourcesPanel
          sources={analyticsQuery.data?.by_source}
          periodLabel={label}
          loading={analyticsQuery.isLoading}
          error={analyticsQuery.isError}
          onRetry={() => void analyticsQuery.refetch()}
        />

        <Card className="min-w-0">
          <div className="mb-4 flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-base font-medium text-ink">
                Recent interactions
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">
                Latest 5 visible activities
              </p>
            </div>
            <Link
              href="/communications"
              className="inline-flex shrink-0 items-center gap-1 rounded text-xs font-medium text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
            >
              <span>All</span>
              <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>

          {recentActivitiesQuery.isLoading ? (
            <div className="space-y-3" aria-label="Loading recent interactions">
              {[1, 2, 3, 4, 5].map((n) => (
                <div key={n} className="h-10 animate-pulse rounded bg-slate-100" />
              ))}
            </div>
          ) : recentActivitiesQuery.isError ? (
            <div role="alert" className="flex h-44 flex-col items-center justify-center gap-3 text-sm text-slate-600">
              <p>Could not load recent interactions.</p>
              <button
                type="button"
                onClick={() => void recentActivitiesQuery.refetch()}
                className="rounded-lg border border-field bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                Retry
              </button>
            </div>
          ) : (recentActivitiesQuery.data?.items.length ?? 0) === 0 ? (
            <div className="flex h-44 items-center justify-center text-sm text-slate-500">
              No interactions logged yet.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100" aria-label="Recent interactions">
              {recentActivitiesQuery.data?.items.slice(0, 5).map((item) => {
                const title =
                  item.subject?.trim() ||
                  item.lead?.title ||
                  item.contact?.full_name ||
                  activityTypeLabel(item.type);
                const relatedName = item.lead?.title ?? item.contact?.full_name ?? null;

                return (
                  <li key={item.id} className="py-2.5 first:pt-0 last:pb-0">
                    <Link
                      href={activityHref(item)}
                      className="group block rounded-md p-1 -m-1 transition-colors hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge tone={activityTypeTone(item.type)}>
                          {activityTypeLabel(item.type)}
                        </Badge>
                        <time
                          dateTime={item.occurred_at}
                          className="shrink-0 whitespace-nowrap text-xs tabular-nums text-slate-500"
                        >
                          {formatActivityDate(item.occurred_at)}
                        </time>
                      </div>
                      <p className="mt-1 truncate text-sm font-medium text-slate-800 group-hover:text-blue-700">
                        {title}
                      </p>
                      {relatedName && relatedName !== title ? (
                        <p className="truncate text-xs text-slate-500">
                          {relatedName}
                        </p>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>
      </section>
    </div>
  );
}
