"use client";

import {
  Area,
  AreaChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { motion } from "motion/react";
import {
  LearnMoreLink,
  OVERVIEW_EASE,
  PopNumber,
  RevealBar,
  ShimmerBlock,
  StateText,
  TiltSpotlightCard,
} from "@/features/overview/components/OverviewMotion";
import {
  formatCurrencyLines,
  formatPpDelta,
  percentage,
  type IntakeSeriesPoint,
} from "@/features/overview/format";
import type { SourcePerformance } from "@/types/analytics";
import type { PipelineStageColumn } from "@/types/pipeline";
import type { Dashboard as LostDealsDashboard } from "@/features/lost-deals/api";

const SERIES_PRIMARY = "var(--bridge-primary)";
const SERIES_WON = "var(--color-emerald-600)";
const SERIES_LOST = "var(--bridge-primary)";
const GRID_STROKE = "var(--bridge-line)";
const TICK_COLOR = "#64748b";

function PanelHeader({
  title,
  subtitle,
  href,
  linkLabel,
}: {
  title: string;
  subtitle: string;
  href?: string;
  linkLabel?: string;
}) {
  return (
    <div className="mb-4 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-base font-semibold tracking-tight text-ink">
          {title}
        </h2>
        <p className="mt-0.5 text-xs text-slate-500">{subtitle}</p>
      </div>
      {href && linkLabel ? (
        <LearnMoreLink href={href}>{linkLabel}</LearnMoreLink>
      ) : null}
    </div>
  );
}

export function MiniSparkline({ data }: { data: IntakeSeriesPoint[] }) {
  if (data.length < 2) {
    return null;
  }
  const hasValues = data.some((d) => d.leads_created > 0);
  if (!hasValues) {
    return null;
  }

  return (
    <div className="h-11 w-24 shrink-0" aria-hidden="true">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={data} margin={{ top: 2, right: 0, bottom: 2, left: 0 }}>
          <defs>
            <linearGradient id="overviewLeadSpark" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor={SERIES_PRIMARY} stopOpacity={0.28} />
              <stop offset="100%" stopColor={SERIES_PRIMARY} stopOpacity={0} />
            </linearGradient>
          </defs>
          <Area
            type="monotone"
            dataKey="leads_created"
            stroke={SERIES_PRIMARY}
            strokeWidth={2}
            fill="url(#overviewLeadSpark)"
            isAnimationActive={false}
            dot={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LeadIntakeChart({
  data,
  periodLabel,
  loading,
  error,
  onRetry,
}: {
  data: IntakeSeriesPoint[];
  periodLabel: string;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  const total = data.reduce((sum, point) => sum + point.leads_created, 0);
  const peakPoint = data.reduce<IntakeSeriesPoint | null>(
    (best, point) =>
      !best || point.leads_created > best.leads_created ? point : best,
    null,
  );

  return (
    <TiltSpotlightCard
      tilt={false}
      delay={0.18}
      className="min-w-0 p-6 lg:col-span-2"
    >
      <PanelHeader
        title="Lead intake over time"
        subtitle={`Daily leads created · ${periodLabel} (Asia/Dhaka)`}
        href="/analytics"
        linkLabel="Analytics"
      />

      {loading ? (
        <div
          className="space-y-3"
          aria-label="Loading lead intake chart"
        >
          <ShimmerBlock className="h-64 w-full" />
          <div className="flex justify-between">
            <ShimmerBlock className="h-4 w-32" />
            <ShimmerBlock className="h-4 w-28" />
          </div>
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex h-64 flex-col items-center justify-center gap-3 text-sm text-slate-600"
        >
          <p>Could not load lead intake right now.</p>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg border border-field bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Retry
          </button>
        </div>
      ) : total === 0 ? (
        <div className="flex h-64 items-center justify-center text-sm text-slate-500">
          No leads created in the last {periodLabel}.
        </div>
      ) : (
        <>
          <motion.div
            initial={{ clipPath: "inset(0 100% 0 0)" }}
            animate={{ clipPath: "inset(0 0% 0 0)" }}
            transition={{ duration: 0.72, delay: 0.16, ease: OVERVIEW_EASE }}
            className="h-64 w-full"
          >
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart
                data={data}
                margin={{ top: 10, right: 12, bottom: 4, left: -16 }}
              >
                <defs>
                  <linearGradient
                    id="overviewIntakeFill"
                    x1="0"
                    y1="0"
                    x2="0"
                    y2="1"
                  >
                    <stop
                      offset="0%"
                      stopColor={SERIES_PRIMARY}
                      stopOpacity={0.26}
                    />
                    <stop
                      offset="60%"
                      stopColor={SERIES_PRIMARY}
                      stopOpacity={0.07}
                    />
                    <stop
                      offset="100%"
                      stopColor={SERIES_PRIMARY}
                      stopOpacity={0.01}
                    />
                  </linearGradient>
                </defs>
                <CartesianGrid
                  vertical={false}
                  stroke={GRID_STROKE}
                  strokeDasharray="3 4"
                />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: TICK_COLOR }}
                  tickLine={false}
                  axisLine={{ stroke: GRID_STROKE }}
                  minTickGap={24}
                />
                <YAxis
                  allowDecimals={false}
                  tick={{ fontSize: 11, fill: TICK_COLOR }}
                  tickLine={false}
                  axisLine={false}
                />
                <Tooltip
                  cursor={{
                    stroke: SERIES_PRIMARY,
                    strokeOpacity: 0.25,
                    strokeDasharray: "3 3",
                  }}
                  formatter={(value) => [String(value ?? 0), "Leads created"]}
                  labelStyle={{ fontWeight: 600, color: "#241615" }}
                  contentStyle={{
                    borderRadius: "10px",
                    borderColor: "rgba(36,22,21,0.12)",
                    backgroundColor: "rgba(255,255,255,0.96)",
                    boxShadow: "0 10px 24px -10px rgba(36,22,21,0.18)",
                    fontSize: "12px",
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="leads_created"
                  name="Leads created"
                  stroke={SERIES_PRIMARY}
                  strokeWidth={2.25}
                  fill="url(#overviewIntakeFill)"
                  activeDot={{
                    r: 5,
                    fill: SERIES_PRIMARY,
                    stroke: "#ffffff",
                    strokeWidth: 2,
                  }}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </motion.div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-3 text-xs text-slate-600 tabular-nums">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: SERIES_PRIMARY }}
                aria-hidden="true"
              />
              Total:{" "}
              <strong className="font-semibold text-ink">
                <PopNumber value={total} />
              </strong>{" "}
              leads created
            </span>
            {peakPoint ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-50 px-2.5 py-0.5 text-xs text-slate-600">
                Peak:{" "}
                <strong className="font-semibold text-ink">
                  {peakPoint.leads_created}
                </strong>{" "}
                on {peakPoint.label}
              </span>
            ) : null}
          </div>

          <details className="mt-2.5 text-xs text-slate-600">
            <summary className="cursor-pointer font-medium text-slate-600 transition-colors hover:text-ink">
              View daily lead intake table
            </summary>
            <div className="mt-2 max-h-48 overflow-auto rounded-xl border border-slate-200">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-600">
                  <tr>
                    <th className="px-3 py-2 font-medium">Date</th>
                    <th className="px-3 py-2 text-right font-medium">
                      Leads created
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.map((point) => (
                    <tr
                      key={point.day}
                      className="transition-colors hover:bg-slate-50/70"
                    >
                      <td className="px-3 py-1.5 font-mono text-slate-700">
                        {point.day}
                      </td>
                      <td className="px-3 py-1.5 text-right tabular-nums text-ink">
                        {point.leads_created}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      )}
    </TiltSpotlightCard>
  );
}

export function DealOutcomesDonut({
  data,
  periodLabel,
  loading,
  error,
  onRetry,
}: {
  data: LostDealsDashboard | undefined;
  periodLabel: string;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  const won = data?.summary.won ?? 0;
  const lost = data?.summary.lost ?? 0;
  const closed = won + lost;
  const wonPct = percentage(won, closed);
  const lostPct = percentage(lost, closed);

  const prevWon = data?.previous?.won ?? 0;
  const prevLost = data?.previous?.lost ?? 0;
  const prevClosed = prevWon + prevLost;
  const hasPrior = closed > 0 && prevClosed > 0;
  const winRate = closed > 0 ? (won / closed) * 100 : null;
  const prevWinRate = prevClosed > 0 ? (prevWon / prevClosed) * 100 : null;

  const slices = [
    { name: "Won", value: won, pct: wonPct, color: SERIES_WON },
    { name: "Lost", value: lost, pct: lostPct, color: SERIES_LOST },
  ];

  return (
    <TiltSpotlightCard
      tilt={false}
      delay={0.22}
      className="flex min-w-0 flex-col p-6"
    >
      <PanelHeader
        title="Deal outcomes"
        subtitle={`Closed in last ${periodLabel}`}
        href="/lost-deals"
        linkLabel="Lost deals"
      />

      {loading ? (
        <div
          className="flex flex-1 flex-col items-center justify-center gap-4"
          aria-label="Loading deal outcomes"
        >
          <ShimmerBlock className="h-44 w-44 rounded-full" />
          <div className="w-full space-y-2">
            <ShimmerBlock className="h-5 w-full" />
            <ShimmerBlock className="h-5 w-full" />
          </div>
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex h-56 flex-col items-center justify-center gap-3 text-sm text-slate-600"
        >
          <p>Could not load deal outcomes right now.</p>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg border border-field bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Retry
          </button>
        </div>
      ) : closed === 0 ? (
        <div className="flex h-56 items-center justify-center text-center text-sm text-slate-500">
          No deals closed in the last {periodLabel}.
        </div>
      ) : (
        <div className="flex flex-1 flex-col justify-between gap-4">
          <motion.div
            initial={{ opacity: 0, scale: 0.9, rotate: -14 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ duration: 0.6, delay: 0.2, ease: OVERVIEW_EASE }}
            className="relative mx-auto h-48 w-full max-w-[220px]"
          >
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={slices.filter((slice) => slice.value > 0)}
                  dataKey="value"
                  nameKey="name"
                  innerRadius="66%"
                  outerRadius="90%"
                  paddingAngle={won > 0 && lost > 0 ? 3 : 0}
                  cornerRadius={5}
                  stroke="none"
                  isAnimationActive={false}
                >
                  {slices
                    .filter((slice) => slice.value > 0)
                    .map((slice) => (
                      <Cell key={slice.name} fill={slice.color} />
                    ))}
                </Pie>
                <Tooltip
                  formatter={(value, name) => [
                    `${value ?? 0} deals`,
                    String(name ?? ""),
                  ]}
                  contentStyle={{
                    borderRadius: "10px",
                    borderColor: "rgba(36,22,21,0.12)",
                    backgroundColor: "rgba(255,255,255,0.96)",
                    boxShadow: "0 10px 24px -10px rgba(36,22,21,0.18)",
                    fontSize: "12px",
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
              <PopNumber
                value={closed}
                className="text-3xl font-semibold tracking-tight text-ink tabular-nums"
              />
              <span className="text-xs text-slate-500">
                {closed === 1 ? "closed deal" : "closed deals"}
              </span>
            </div>
          </motion.div>

          <div className="space-y-3 border-t border-slate-100 pt-3">
            {slices.map((slice, idx) => (
              <div key={slice.name} className="space-y-1.5">
                <div className="flex items-center justify-between text-sm tabular-nums">
                  <span className="flex items-center gap-2 text-slate-700">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: slice.color }}
                      aria-hidden="true"
                    />
                    {slice.name}
                  </span>
                  <span className="font-medium text-ink">
                    {slice.value}{" "}
                    <span className="font-normal text-slate-500">
                      ({slice.pct.toFixed(1)}%)
                    </span>
                  </span>
                </div>
                <RevealBar
                  percent={slice.pct}
                  color={slice.color}
                  delay={0.25 + idx * 0.08}
                  trackClassName="h-1.5 w-full overflow-hidden rounded-full bg-slate-100"
                />
              </div>
            ))}

            {hasPrior && winRate !== null && prevWinRate !== null ? (
              <p className="pt-1 text-xs text-slate-500 tabular-nums">
                <StateText textKey={`${periodLabel}-${winRate.toFixed(1)}`}>
                  Win rate:{" "}
                  <strong className="font-semibold text-ink">
                    {winRate.toFixed(1)}%
                  </strong>{" "}
                  ({formatPpDelta(winRate, prevWinRate)} vs prior {periodLabel})
                </StateText>
              </p>
            ) : winRate !== null ? (
              <p className="pt-1 text-xs text-slate-500 tabular-nums">
                Win rate:{" "}
                <strong className="font-semibold text-ink">
                  {winRate.toFixed(1)}%
                </strong>{" "}
                · No closed deals in prior {periodLabel}
              </p>
            ) : null}
          </div>

          <table className="sr-only">
            <caption>Deal outcomes closed in last {periodLabel}</caption>
            <thead>
              <tr>
                <th>Outcome</th>
                <th>Deals</th>
                <th>Share</th>
              </tr>
            </thead>
            <tbody>
              {slices.map((slice) => (
                <tr key={slice.name}>
                  <td>{slice.name}</td>
                  <td>{slice.value}</td>
                  <td>{slice.pct.toFixed(1)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </TiltSpotlightCard>
  );
}

export function CurrentPipelinePanel({
  stages,
  loading,
  error,
  onRetry,
}: {
  stages: PipelineStageColumn[] | undefined;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  const openStages = (stages ?? [])
    .filter((stage) => stage.stage_type === "open")
    .sort((a, b) => a.position - b.position);
  const maxCount = Math.max(...openStages.map((s) => s.deal_count), 1);
  const totalOpen = openStages.reduce((sum, s) => sum + s.deal_count, 0);

  return (
    <TiltSpotlightCard tilt={false} delay={0.26} className="min-w-0 p-6">
      <PanelHeader
        title="Current pipeline"
        subtitle="Open deals · Not date-filtered"
        href="/pipeline"
        linkLabel="Pipeline"
      />

      {loading ? (
        <div className="space-y-3" aria-label="Loading current pipeline">
          {[1, 2, 3, 4].map((n) => (
            <ShimmerBlock key={n} className="h-9 w-full" />
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex h-44 flex-col items-center justify-center gap-3 text-sm text-slate-600"
        >
          <p>Could not load pipeline stages.</p>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg border border-field bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Retry
          </button>
        </div>
      ) : openStages.length === 0 || totalOpen === 0 ? (
        <div className="flex h-44 items-center justify-center text-sm text-slate-500">
          No open deals in the pipeline yet.
        </div>
      ) : (
        <ul className="space-y-3.5" aria-label="Open deals by pipeline stage">
          {openStages.map((stage, idx) => {
            const widthPct =
              stage.deal_count > 0
                ? Math.max((stage.deal_count / maxCount) * 100, 6)
                : 0;
            const currencyLines = formatCurrencyLines(
              stage.total_amount_by_currency,
            );

            return (
              <li
                key={stage.id}
                className="-mx-2 space-y-1.5 rounded-lg px-2 py-1.5 transition-colors hover:bg-slate-50/80"
              >
                <div className="flex items-baseline justify-between gap-2 text-sm">
                  <span className="truncate font-medium text-slate-800">
                    {stage.name}
                  </span>
                  <span className="shrink-0 text-xs tabular-nums text-ink">
                    <strong className="font-semibold">
                      {stage.deal_count}
                    </strong>{" "}
                    <span className="text-slate-500">
                      {stage.deal_count === 1 ? "deal" : "deals"}
                    </span>
                  </span>
                </div>
                <RevealBar
                  percent={widthPct}
                  color={SERIES_PRIMARY}
                  delay={0.28 + idx * 0.06}
                />
                {currencyLines.length > 0 ? (
                  <p className="font-mono text-xs tabular-nums text-slate-500">
                    {currencyLines.join(" · ")}
                  </p>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </TiltSpotlightCard>
  );
}

export function TopLeadSourcesPanel({
  sources,
  periodLabel,
  loading,
  error,
  onRetry,
}: {
  sources: SourcePerformance[] | undefined;
  periodLabel: string;
  loading: boolean;
  error: boolean;
  onRetry: () => void;
}) {
  const ordered = [...(sources ?? [])].sort(
    (a, b) => b.total_leads - a.total_leads,
  );
  const visible = ordered.slice(0, 6);
  const remaining = ordered.slice(6);
  const remainingLeads = remaining.reduce(
    (sum, item) => sum + item.total_leads,
    0,
  );
  const maxLeads = Math.max(...visible.map((s) => s.total_leads), 1);

  return (
    <TiltSpotlightCard tilt={false} delay={0.3} className="min-w-0 p-6">
      <PanelHeader
        title="Top lead sources"
        subtitle={`Ranked by leads created (${periodLabel})`}
        href="/analytics"
        linkLabel="Details"
      />

      {loading ? (
        <div className="space-y-3" aria-label="Loading lead sources">
          {[1, 2, 3, 4].map((n) => (
            <ShimmerBlock key={n} className="h-9 w-full" />
          ))}
        </div>
      ) : error ? (
        <div
          role="alert"
          className="flex h-44 flex-col items-center justify-center gap-3 text-sm text-slate-600"
        >
          <p>Could not load lead sources.</p>
          <button
            type="button"
            onClick={onRetry}
            className="rounded-lg border border-field bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Retry
          </button>
        </div>
      ) : visible.length === 0 ? (
        <div className="flex h-44 items-center justify-center text-sm text-slate-500">
          No lead sources recorded in the last {periodLabel}.
        </div>
      ) : (
        <div className="space-y-3">
          <ul className="space-y-3" aria-label="Top lead sources">
            {visible.map((source, idx) => {
              const widthPct = Math.max(
                (source.total_leads / maxLeads) * 100,
                6,
              );
              const showRate = source.total_leads > 0;
              return (
                <li
                  key={source.source_id ?? source.source_label}
                  className="-mx-2 space-y-1.5 rounded-lg px-2 py-1 transition-colors hover:bg-slate-50/80"
                >
                  <div className="flex items-baseline justify-between gap-2 text-sm">
                    <span className="flex min-w-0 items-baseline gap-2">
                      <span className="shrink-0 font-mono text-[11px] tabular-nums text-slate-400">
                        {String(idx + 1).padStart(2, "0")}
                      </span>
                      <span className="truncate font-medium text-slate-800">
                        {source.source_label}
                      </span>
                    </span>
                    <span className="shrink-0 text-xs tabular-nums text-ink">
                      <strong className="font-semibold">
                        {source.total_leads}
                      </strong>
                      {showRate ? (
                        <span className="text-slate-500">
                          {" "}
                          · {source.conversion_rate}% conv.
                        </span>
                      ) : null}
                    </span>
                  </div>
                  <RevealBar
                    percent={widthPct}
                    color={
                      idx === 0
                        ? "var(--bridge-ink)"
                        : "color-mix(in srgb, var(--bridge-ink) 72%, white)"
                    }
                    delay={0.32 + idx * 0.05}
                  />
                </li>
              );
            })}
          </ul>
          {remainingLeads > 0 ? (
            <p className="border-t border-slate-100 pt-2.5 text-xs text-slate-500 tabular-nums">
              +{remaining.length}{" "}
              {remaining.length === 1 ? "more source" : "more sources"} (
              {remainingLeads} leads)
            </p>
          ) : null}
        </div>
      )}
    </TiltSpotlightCard>
  );
}
