"use client";

import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Card } from "@/components/ui/Card";
import { useAnalyticsDashboardQuery } from "@/features/analytics/api";
import { useLeadSourcesQuery } from "@/features/leads/api";
import { formatAmount, statusLabel } from "@/features/leads/format";
import { useAuthStore } from "@/stores/auth-store";
import type { AnalyticsPeriod, DailyTrendPoint } from "@/types/analytics";
import type { LeadStatus } from "@/types/leads";

const PERIODS: Array<{ value: AnalyticsPeriod; label: string }> = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
  { value: "365d", label: "1 year" },
  { value: "all", label: "All time" },
];

const BAND_LABELS: Record<string, string> = {
  hot: "Hot",
  warm: "Warm",
  cold: "Cold",
  unscored: "Unscored",
};

const SCOPE_LABELS: Record<string, string> = {
  admin: "All teams",
  manager: "Teams you lead",
  sales_rep: "Your leads",
};

function formatBdt(value: string): string {
  return `BDT ${formatAmount(value) ?? "0"}`;
}

function TrendChart({ points }: { points: DailyTrendPoint[] }) {
  if (points.length === 0) {
    return (
      <div className="flex h-48 items-center justify-center text-sm text-slate-500">
        No lead activity recorded in this period
      </div>
    );
  }

  const maxCount = Math.max(...points.map((p) => p.leads_created), 1);
  const firstDay = points[0]?.day ?? "";
  const lastDay = points[points.length - 1]?.day ?? "";

  return (
    <div className="flex flex-col gap-3">
      <div
        className="flex h-48 items-end gap-1 border-b border-slate-200 pt-4"
        role="img"
        aria-label={`Lead creation trend from ${firstDay} to ${lastDay}`}
      >
        {points.map((point) => {
          const heightPct = Math.max(
            (point.leads_created / maxCount) * 100,
            point.leads_created > 0 ? 6 : 0,
          );
          return (
            <div
              key={point.day}
              title={`${point.day}: ${point.leads_created} created, ${point.leads_converted} converted`}
              className="group flex h-full flex-1 flex-col justify-end"
            >
              <div
                className="w-full rounded-t bg-blue-700/85 transition-colors group-hover:bg-blue-800"
                style={{ height: `${heightPct}%` }}
              />
            </div>
          );
        })}
      </div>
      <div className="flex items-center justify-between font-mono text-xs text-slate-500">
        <span>{firstDay}</span>
        <span>Peak {maxCount} leads/day</span>
        <span>{lastDay}</span>
      </div>
    </div>
  );
}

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

export function AnalyticsDashboard() {
  const user = useAuthStore((state) => state.user);
  const [period, setPeriod] = useState<AnalyticsPeriod>("90d");
  const [sourceId, setSourceId] = useState("");

  const sourcesQuery = useLeadSourcesQuery();
  const dashboardQuery = useAnalyticsDashboardQuery({
    period,
    source_id: sourceId,
  });

  const data = dashboardQuery.data;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Sales analytics
            </h1>
            {user ? (
              <Badge tone="neutral">
                {SCOPE_LABELS[user.role] ?? user.role}
              </Badge>
            ) : null}
          </div>
          <p className="text-sm text-slate-600">
            Lead conversion, source performance, and team output
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Period
            <select
              aria-label="Period"
              value={period}
              onChange={(event) =>
                setPeriod(event.target.value as AnalyticsPeriod)
              }
              className="h-9 rounded-lg border border-field bg-white px-3 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700"
            >
              {PERIODS.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Lead source
            <select
              aria-label="Lead source"
              value={sourceId}
              onChange={(event) => setSourceId(event.target.value)}
              className="h-9 rounded-lg border border-field bg-white px-3 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700"
            >
              <option value="">All sources</option>
              {(sourcesQuery.data ?? []).map((source) => (
                <option key={source.id} value={String(source.id)}>
                  {source.label}
                </option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {dashboardQuery.isLoading ? (
        <Card>
          <p className="py-12 text-center text-sm text-slate-500">
            Loading analytics...
          </p>
        </Card>
      ) : dashboardQuery.isError ? (
        <Card>
          <p role="alert" className="py-8 text-center text-sm text-red-700">
            Could not load analytics right now. Please try again.
          </p>
        </Card>
      ) : data ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <Card>
              <p className="text-xs font-medium text-slate-500">Total leads</p>
              <p className="mt-2 text-3xl font-medium tabular-nums text-slate-900">
                {data.kpis.total_leads}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {data.kpis.active_contacts} unique contacts
              </p>
            </Card>

            <Card>
              <p className="text-xs font-medium text-slate-500">
                Conversion rate
              </p>
              <p className="mt-2 text-3xl font-medium tabular-nums text-blue-700">
                {data.kpis.conversion_rate}%
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {data.kpis.converted_leads} converted ·{" "}
                {data.kpis.qualified_leads} qualified
              </p>
            </Card>

            <Card>
              <p className="text-xs font-medium text-slate-500">
                Active lead budget
              </p>
              <p className="mt-2 text-2xl font-medium tabular-nums text-slate-900">
                {formatBdt(data.kpis.pipeline_budget_bdt)}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                Excludes unqualified leads
              </p>
            </Card>

            <Card>
              <p className="text-xs font-medium text-slate-500">Hot leads</p>
              <p className="mt-2 text-3xl font-medium tabular-nums text-slate-900">
                {data.kpis.hot_leads}
              </p>
              <p className="mt-1 text-xs text-slate-500">
                {data.kpis.new_leads} new awaiting outreach
              </p>
            </Card>
          </div>

          {!data.pipeline_ready ? (
            <div className="rounded-lg border border-slate-200 bg-slate-100 px-4 py-2.5 text-xs text-slate-600">
              Showing live lead metrics. Deals, closed revenue, and stage-funnel
              metrics unlock automatically once the Sales Pipeline module
              (`feature/sales-pipeline`) merges.
            </div>
          ) : null}

          <div className="grid gap-4 lg:grid-cols-3">
            <Card className="lg:col-span-2">
              <div className="mb-4">
                <h2 className="text-base font-medium text-slate-900">
                  Daily lead intake
                </h2>
                <p className="text-xs text-slate-500">
                  Grouped by Asia/Dhaka date
                </p>
              </div>
              <TrendChart points={data.trend} />
            </Card>

            <Card>
              <h2 className="mb-4 text-base font-medium text-slate-900">
                Status breakdown
              </h2>
              <BarList
                total={data.kpis.total_leads}
                items={data.by_status.map((item) => ({
                  key: item.status,
                  label: statusLabel(item.status as LeadStatus),
                  count: item.count,
                }))}
              />
              <h3 className="mb-3 mt-6 border-t border-slate-200 pt-4 text-sm font-medium text-slate-900">
                Score bands
              </h3>
              <BarList
                total={data.kpis.total_leads}
                items={data.by_score_band.map((item) => ({
                  key: item.band,
                  label: BAND_LABELS[item.band] ?? item.band,
                  count: item.count,
                }))}
              />
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="mb-4 text-base font-medium text-slate-900">
                By lead source
              </h2>
              {data.by_source.length === 0 ? (
                <p className="text-sm text-slate-500">No data in this period</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs font-medium text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Source</th>
                        <th className="py-2 px-3 text-right">Leads</th>
                        <th className="py-2 px-3 text-right">Conv.</th>
                        <th className="py-2 pl-3 text-right">Budget</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.by_source.map((row) => (
                        <tr key={row.source_label}>
                          <td className="py-2.5 pr-3 font-medium text-slate-800">
                            {row.source_label}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                            {row.total_leads}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                            {row.conversion_rate}%
                          </td>
                          <td className="py-2.5 pl-3 text-right font-mono text-xs tabular-nums text-slate-700">
                            {formatBdt(row.budget_bdt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            <Card>
              <h2 className="mb-4 text-base font-medium text-slate-900">
                By team
              </h2>
              {data.by_team.length === 0 ? (
                <p className="text-sm text-slate-500">No data in this period</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-slate-200 text-xs font-medium text-slate-500">
                      <tr>
                        <th className="py-2 pr-3">Team</th>
                        <th className="py-2 px-3 text-right">Leads</th>
                        <th className="py-2 px-3 text-right">Conv.</th>
                        <th className="py-2 pl-3 text-right">Budget</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {data.by_team.map((row) => (
                        <tr key={row.team_id ?? "unassigned"}>
                          <td className="py-2.5 pr-3 font-medium text-slate-800">
                            {row.team_name}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                            {row.total_leads}
                          </td>
                          <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                            {row.conversion_rate}%
                          </td>
                          <td className="py-2.5 pl-3 text-right font-mono text-xs tabular-nums text-slate-700">
                            {formatBdt(row.budget_bdt)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          </div>

          <Card>
            <h2 className="mb-4 text-base font-medium text-slate-900">
              Sales representative performance
            </h2>
            {data.by_rep.length === 0 ? (
              <p className="text-sm text-slate-500">No data in this period</p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="border-b border-slate-200 text-xs font-medium text-slate-500">
                    <tr>
                      <th className="py-2 pr-3">Representative</th>
                      <th className="py-2 px-3">Team</th>
                      <th className="py-2 px-3 text-right">Leads</th>
                      <th className="py-2 px-3 text-right">Qualified</th>
                      <th className="py-2 px-3 text-right">Converted</th>
                      <th className="py-2 px-3 text-right">Conv. rate</th>
                      <th className="py-2 pl-3 text-right">Budget</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {data.by_rep.map((row) => (
                      <tr key={row.user_id}>
                        <td className="py-2.5 pr-3 font-medium text-slate-800">
                          {row.full_name}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {row.team_name ?? "—"}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                          {row.total_leads}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                          {row.qualified_leads}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                          {row.converted_leads}
                        </td>
                        <td className="py-2.5 px-3 text-right tabular-nums text-slate-700">
                          {row.conversion_rate}%
                        </td>
                        <td className="py-2.5 pl-3 text-right font-mono text-xs tabular-nums text-slate-700">
                          {formatBdt(row.budget_bdt)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      ) : null}
    </div>
  );
}
