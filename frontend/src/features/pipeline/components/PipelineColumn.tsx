"use client";

import { useDroppable } from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { Loader2 } from "lucide-react";
import type { PipelineDealCard, PipelineStageColumn } from "@/types/pipeline";
import { formatCurrencyMap } from "../api";
import { DealCard } from "./DealCard";

interface PipelineColumnProps {
  stage: PipelineStageColumn;
  deals: PipelineDealCard[];
  allStages: PipelineStageColumn[];
  hasMore: boolean;
  isLoadingMore: boolean;
  onLoadMore: (stageId: string) => void;
  onOpenDeal: (dealId: string) => void;
  onMoveRequest: (deal: PipelineDealCard, targetStageId: string) => void;
}

export function PipelineColumn({
  stage,
  deals,
  allStages,
  hasMore,
  isLoadingMore,
  onLoadMore,
  onOpenDeal,
  onMoveRequest,
}: PipelineColumnProps) {
  const { setNodeRef, isOver } = useDroppable({
    id: stage.id,
    data: { type: "stage", stage },
  });

  const accentColor = stage.color || "#64748B";
  const stageTotal = formatCurrencyMap(stage.total_amount_by_currency);
  const remaining = Math.max(0, stage.deal_count - deals.length);

  return (
    <section
      ref={setNodeRef}
      data-testid={`pipeline-column-${stage.id}`}
      aria-label={`${stage.name} stage`}
      className={`flex max-h-full min-h-0 min-w-[215px] flex-1 flex-col overflow-hidden rounded-xl border transition-all duration-200 ${
        isOver
          ? "border-blue-300/90 bg-blue-50/50"
          : "border-slate-200/80 bg-slate-100/80"
      }`}
    >
      {/* Separated column header */}
      <div className="shrink-0 border-b border-slate-200/75 bg-white/95 px-3 py-2.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-2">
            <span
              aria-hidden="true"
              className="h-2.5 w-2.5 shrink-0 rounded-full"
              style={{
                backgroundColor: accentColor,
                boxShadow: `0 0 0 3px color-mix(in srgb, ${accentColor} 18%, transparent)`,
              }}
            />
            <h2 className="truncate text-[13px] font-semibold tracking-tight text-slate-800">
              {stage.name}
            </h2>
          </div>
          <span className="inline-flex items-center justify-center rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium tabular-nums text-slate-600">
            {stage.deal_count}
          </span>
        </div>
        <div className="mt-1 flex items-center justify-between pl-[18px]">
          <span className="text-xs font-semibold tabular-nums text-slate-700">
            {stageTotal}
          </span>
          {stage.win_probability !== null ? (
            <span className="text-[11px] tabular-nums text-slate-400">
              {stage.win_probability}%
            </span>
          ) : null}
        </div>
      </div>

      {/* Scrollable Card List */}
      <SortableContext
        items={deals.map((deal) => deal.id)}
        strategy={verticalListSortingStrategy}
      >
        <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
          {deals.length === 0 ? (
            <div className="flex min-h-[82px] items-center justify-center px-3 text-center">
              <p className="text-xs font-medium text-slate-400">No deals</p>
            </div>
          ) : (
            <>
              {deals.map((deal) => (
                <DealCard
                  key={deal.id}
                  deal={deal}
                  stages={allStages}
                  onOpen={onOpenDeal}
                  onMoveRequest={onMoveRequest}
                />
              ))}

              {hasMore ? (
                <button
                  type="button"
                  disabled={isLoadingMore}
                  onClick={() => onLoadMore(stage.id)}
                  className="mt-1 flex w-full items-center justify-center gap-1.5 rounded-xl py-2 text-xs font-medium text-slate-500 transition-colors hover:bg-white/80 hover:text-slate-900 disabled:opacity-60"
                >
                  {isLoadingMore ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      Loading…
                    </>
                  ) : (
                    <span>
                      Load more{remaining > 0 ? ` (${remaining} remaining)` : ""}
                    </span>
                  )}
                </button>
              ) : null}
            </>
          )}
        </div>
      </SortableContext>
    </section>
  );
}
