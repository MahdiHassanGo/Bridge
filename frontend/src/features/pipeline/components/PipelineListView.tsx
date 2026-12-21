"use client";

import { AlertTriangle, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import type {
  BoardSort,
  DealStatusFilter,
  PipelineDealCard,
  PipelineStageColumn,
} from "@/types/pipeline";
import {
  formatMoney,
  formatShortDate,
  usePipelineDealsList,
} from "../api";

interface PipelineListViewProps {
  status: DealStatusFilter;
  onStatusChange: (status: DealStatusFilter) => void;
  stages: PipelineStageColumn[];
  q: string;
  ownerId: string;
  rottingOnly: boolean;
  sort: BoardSort;
  onOpenDeal: (deal: PipelineDealCard) => void;
}

const STATUS_TABS: Array<{ value: DealStatusFilter; label: string }> = [
  { value: "open", label: "Active" },
  { value: "won", label: "Won" },
  { value: "lost", label: "Lost" },
  { value: "all", label: "All" },
];

export function PipelineListView({
  status,
  onStatusChange,
  stages,
  q,
  ownerId,
  rottingOnly,
  sort,
  onOpenDeal,
}: PipelineListViewProps) {
  const listQuery = usePipelineDealsList({
    status,
    q,
    owner_id: ownerId || undefined,
    rotting_only: rottingOnly,
    sort,
    limit: 25,
  });

  const stageColorMap = new Map(stages.map((s) => [s.id, s.color || "#64748B"]));
  const items = listQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const total = listQuery.data?.pages[0]?.total ?? 0;

  return (
    <Card className="overflow-hidden !p-0">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
        <div
          role="tablist"
          aria-label="Deal status"
          className="inline-flex rounded-lg bg-slate-100 p-0.5"
        >
          {STATUS_TABS.map((tab) => {
            const active = status === tab.value;
            return (
              <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => onStatusChange(tab.value)}
                className={`rounded-md px-3 py-1 text-xs font-medium transition-colors ${
                  active
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <p className="text-xs text-slate-500 tabular-nums">
          {listQuery.isPending
            ? "Loading…"
            : `Showing ${items.length} of ${total} deal${total === 1 ? "" : "s"}`}
        </p>
      </div>

      {listQuery.isPending ? (
        <div className="flex items-center justify-center gap-2 py-14 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading deals…
        </div>
      ) : listQuery.isError ? (
        <div className="p-8 text-center">
          <p role="alert" className="text-sm text-red-700">
            {listQuery.error.message || "Could not load deals."}
          </p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => listQuery.refetch()}
            className="mt-3"
          >
            Retry
          </Button>
        </div>
      ) : items.length === 0 ? (
        <div className="py-14 text-center text-sm text-slate-500">
          No deals match the current filters.
        </div>
      ) : (
        <>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/70 text-xs font-medium text-slate-500">
                  <th className="px-4 py-2.5">Deal</th>
                  <th className="px-4 py-2.5">Stage</th>
                  <th className="px-4 py-2.5 text-right">Value</th>
                  <th className="px-4 py-2.5">Owner</th>
                  <th className="px-4 py-2.5">
                    {status === "lost" || status === "won"
                      ? "Closed"
                      : "Expected close"}
                  </th>
                  <th className="px-4 py-2.5">
                    {status === "lost" ? "Reason" : "Age"}
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((deal) => (
                  <tr
                    key={deal.id}
                    onClick={() => onOpenDeal(deal)}
                    className="cursor-pointer transition-colors hover:bg-slate-100"
                  >
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{deal.title}</p>
                      <p className="text-xs text-slate-500">
                        {[deal.customer, deal.company].filter(Boolean).join(" · ") ||
                          "—"}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-2.5 py-0.5 text-xs font-medium text-slate-700">
                        <span
                          className="h-2 w-2 rounded-full"
                          style={{
                            backgroundColor:
                              stageColorMap.get(deal.stage_id) ?? "#64748B",
                          }}
                        />
                        {deal.stage}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-slate-900">
                      {formatMoney(deal.amount, deal.currency)}
                    </td>
                    <td className="px-4 py-3 text-xs text-slate-700">
                      {deal.owner ?? "Unassigned"}
                    </td>
                    <td className="px-4 py-3 text-xs tabular-nums text-slate-600">
                      {deal.status === "open"
                        ? formatShortDate(deal.expected_close_date)
                        : formatShortDate(deal.closed_at)}
                    </td>
                    <td className="px-4 py-3 text-xs">
                      {deal.status === "lost" ? (
                        <span className="text-rose-700">
                          {deal.reason ?? "—"}
                        </span>
                      ) : deal.is_rotting ? (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-50 px-1.5 py-0.5 font-medium text-amber-800 ring-1 ring-amber-200">
                          <AlertTriangle className="h-3 w-3" />
                          {deal.days_in_stage}d stale
                        </span>
                      ) : (
                        <span className="tabular-nums text-slate-500">
                          {deal.days_in_stage === 0
                            ? "Today"
                            : `${deal.days_in_stage}d`}
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {listQuery.hasNextPage ? (
            <div className="border-t border-slate-200 p-3 text-center">
              <Button
                type="button"
                variant="secondary"
                isLoading={listQuery.isFetchingNextPage}
                onClick={() => listQuery.fetchNextPage()}
              >
                Load more deals
              </Button>
            </div>
          ) : null}
        </>
      )}
    </Card>
  );
}
