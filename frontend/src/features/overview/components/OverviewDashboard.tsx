"use client";

import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { motion, MotionConfig } from "motion/react";
import {
  Activity,
  ArrowRight,
  Briefcase,
  TrendingUp,
  Users,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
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
  LearnMoreLink,
  OVERVIEW_EASE,
  OVERVIEW_SPRING,
  PopNumber,
  ShimmerBlock,
  StateText,
  TiltSpotlightCard,
} from "@/features/overview/components/OverviewMotion";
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
  icon,
  iconToneClass,
  loading,
  error,
  onRetry,
  sparkline,
  delay = 0,
}: {
  label: string;
  value: string | number;
  meta: string;
  badge?: string;
  icon: ReactNode;
  iconToneClass: string;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  sparkline?: ReactNode;
  delay?: number;
}) {
  return (
    <TiltSpotlightCard delay={delay} className="min-w-0 p-5">
      <div className="flex h-full flex-col justify-between gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${iconToneClass}`}
              aria-hidden="true"
            >
              {icon}
            </span>
            <p className="text-xs font-medium leading-tight text-slate-600">
              {label}
            </p>
          </div>
          {badge ? (
            <StateText textKey={badge} className="shrink-0 whitespace-nowrap">
              <Badge tone="neutral">{badge}</Badge>
            </StateText>
          ) : null}
        </div>

        {loading ? (
          <div className="space-y-2 py-1" aria-label={`Loading ${label}`}>
            <ShimmerBlock className="h-8 w-24" />
            <ShimmerBlock className="h-3.5 w-32" />
          </div>
        ) : error ? (
          <div
            role="alert"
            className="flex items-center justify-between gap-2 py-2 text-xs text-slate-600"
          >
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
              <PopNumber
                value={value}
                className="text-3xl font-semibold tracking-tight text-ink tabular-nums"
              />
              {sparkline}
            </div>
            <p className="text-xs text-slate-500 tabular-nums">
              <StateText textKey={meta}>{meta}</StateText>
            </p>
          </>
        )}
      </div>
    </TiltSpotlightCard>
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
    <MotionConfig reducedMotion="user">
      <div className="flex flex-col gap-6">
        <motion.header
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.42, ease: OVERVIEW_EASE }}
          className="relative flex flex-col justify-between gap-4 overflow-hidden rounded-2xl border border-slate-200/90 bg-gradient-to-br from-white via-white to-[color-mix(in_srgb,var(--bridge-cream)_28%,white)] px-6 py-4 shadow-[0_1px_2px_rgba(36,22,21,0.04)] lg:flex-row lg:items-center"
        >
          <div className="flex min-w-0 items-center gap-4 xl:gap-6">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2.5 overflow-hidden">
                <motion.h1
                  initial={{ opacity: 0, y: 16 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.44, ease: OVERVIEW_EASE }}
                  className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]"
                >
                  Overview
                </motion.h1>
                <Badge tone="neutral">{overviewScopeLabel(user?.role)}</Badge>
              </div>
              <motion.p
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{
                  duration: 0.42,
                  delay: 0.08,
                  ease: OVERVIEW_EASE,
                }}
                className="mt-1 max-w-xs text-sm text-slate-600 xl:max-w-sm"
              >
                Sales intake, deal outcomes, and active pipeline snapshot
              </motion.p>
            </div>
            <BridgeMarkScene />
          </div>

          <div className="flex shrink-0 flex-wrap items-center gap-2.5 sm:flex-nowrap">
            <div
              role="group"
              aria-label="Date range"
              className="relative inline-flex rounded-xl border border-slate-200 bg-slate-50/80 p-1"
            >
              {OVERVIEW_PERIODS.map((item) => {
                const selected = item.value === period;
                return (
                  <motion.button
                    key={item.value}
                    type="button"
                    whileTap={{ scale: 0.96 }}
                    aria-pressed={selected}
                    onClick={() => setPeriod(item.value)}
                    className={`relative z-10 h-8 rounded-lg px-3.5 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                      selected
                        ? "text-white"
                        : "text-slate-700 hover:text-ink"
                    }`}
                  >
                    {selected ? (
                      <motion.span
                        layoutId="overview-period-pill"
                        transition={OVERVIEW_SPRING}
                        className="absolute inset-0 -z-10 rounded-lg bg-blue-700 shadow-sm"
                      />
                    ) : null}
                    {item.label}
                  </motion.button>
                );
              })}
            </div>

            <motion.div whileTap={{ scale: 0.97 }}>
              <Link
                href="/pipeline"
                className="group/cta inline-flex h-10 shrink-0 items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 text-xs font-medium text-ink shadow-[0_1px_2px_rgba(36,22,21,0.05)] transition-[border-color,background-color,box-shadow] duration-200 hover:border-slate-300 hover:bg-slate-50 hover:shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <span>View pipeline</span>
                <ArrowRight
                  className="h-3.5 w-3.5 transition-transform duration-200 ease-out group-hover/cta:translate-x-0.5"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </Link>
            </motion.div>
          </div>
        </motion.header>

        <section
          aria-label="Key metrics"
          className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4"
        >
          <KpiCard
            delay={0.04}
            label="New leads"
            icon={<Users className="h-4 w-4" strokeWidth={1.75} />}
            iconToneClass="border-red-200/80 bg-red-50 text-red-700"
            value={analyticsQuery.data?.kpis.total_leads ?? 0}
            meta={`${analyticsQuery.data?.kpis.new_leads ?? 0} still new · ${label}`}
            loading={analyticsQuery.isLoading}
            error={analyticsQuery.isError}
            onRetry={() => void analyticsQuery.refetch()}
            sparkline={<MiniSparkline data={intakeSeries} />}
          />

          <KpiCard
            delay={0.08}
            label="Open deals"
            badge="Snapshot"
            icon={<Briefcase className="h-4 w-4" strokeWidth={1.75} />}
            iconToneClass="border-amber-200/90 bg-amber-50 text-amber-800"
            value={pipelineQuery.data?.summary.total_open_deals ?? 0}
            meta={openDealsMeta}
            loading={pipelineQuery.isLoading}
            error={pipelineQuery.isError}
            onRetry={() => void pipelineQuery.refetch()}
          />

          <KpiCard
            delay={0.12}
            label="Lead conversion rate"
            icon={<TrendingUp className="h-4 w-4" strokeWidth={1.75} />}
            iconToneClass="border-emerald-200 bg-emerald-50 text-emerald-700"
            value={`${analyticsQuery.data?.kpis.conversion_rate ?? 0}%`}
            meta={`${analyticsQuery.data?.kpis.converted_leads ?? 0} of ${analyticsQuery.data?.kpis.total_leads ?? 0} created in ${label}`}
            loading={analyticsQuery.isLoading}
            error={analyticsQuery.isError}
            onRetry={() => void analyticsQuery.refetch()}
          />

          <KpiCard
            delay={0.16}
            label="Logged interactions"
            badge={interactionBadge}
            icon={<Activity className="h-4 w-4" strokeWidth={1.75} />}
            iconToneClass="border-slate-200 bg-slate-100 text-slate-700"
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

          <TiltSpotlightCard tilt={false} delay={0.34} className="min-w-0 p-6">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-base font-semibold tracking-tight text-ink">
                  Recent interactions
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  Latest 5 visible activities
                </p>
              </div>
              <LearnMoreLink href="/communications">All</LearnMoreLink>
            </div>

            {recentActivitiesQuery.isLoading ? (
              <div
                className="space-y-3"
                aria-label="Loading recent interactions"
              >
                {[1, 2, 3, 4, 5].map((n) => (
                  <ShimmerBlock key={n} className="h-12 w-full" />
                ))}
              </div>
            ) : recentActivitiesQuery.isError ? (
              <div
                role="alert"
                className="flex h-44 flex-col items-center justify-center gap-3 text-sm text-slate-600"
              >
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
              <ul
                className="divide-y divide-slate-100"
                aria-label="Recent interactions"
              >
                {recentActivitiesQuery.data?.items
                  .slice(0, 5)
                  .map((item, idx) => {
                    const title =
                      item.subject?.trim() ||
                      item.lead?.title ||
                      item.contact?.full_name ||
                      activityTypeLabel(item.type);
                    const relatedName =
                      item.lead?.title ?? item.contact?.full_name ?? null;

                    return (
                      <motion.li
                        key={item.id}
                        initial={{ opacity: 0, x: -6 }}
                        animate={{ opacity: 1, x: 0 }}
                        transition={{
                          duration: 0.32,
                          delay: 0.36 + idx * 0.045,
                          ease: OVERVIEW_EASE,
                        }}
                        className="py-2.5 first:pt-0 last:pb-0"
                      >
                        <Link
                          href={activityHref(item)}
                          className="group -m-1.5 block rounded-xl p-1.5 transition-[background-color,transform] duration-150 hover:translate-x-0.5 hover:bg-slate-50/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <Badge tone={activityTypeTone(item.type)}>
                              {activityTypeLabel(item.type)}
                            </Badge>
                            <time
                              dateTime={item.occurred_at}
                              className="shrink-0 whitespace-nowrap font-mono text-[11px] tabular-nums text-slate-500"
                            >
                              {formatActivityDate(item.occurred_at)}
                            </time>
                          </div>
                          <p className="mt-1.5 truncate text-sm font-medium text-slate-800 transition-colors group-hover:text-blue-700">
                            {title}
                          </p>
                          {relatedName && relatedName !== title ? (
                            <p className="truncate text-xs text-slate-500">
                              {relatedName}
                            </p>
                          ) : null}
                        </Link>
                      </motion.li>
                    );
                  })}
              </ul>
            )}
          </TiltSpotlightCard>
        </section>
      </div>
    </MotionConfig>
  );
}
