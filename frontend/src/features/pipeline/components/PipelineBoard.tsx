"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  closestCorners,
  defaultDropAnimationSideEffects,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragMoveEvent,
  type DragOverEvent,
  type DragStartEvent,
  type DropAnimation,
} from "@dnd-kit/core";
import { arrayMove, sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import { motion } from "motion/react";
import {
  AlertTriangle,
  Kanban,
  List,
  Plus,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { toast } from "@/stores/toast-store";
import type {
  BoardSort,
  DealStatusFilter,
  PipelineDealCard,
} from "@/types/pipeline";
import {
  computeKanbanPosition,
  fetchStageDealsPage,
  formatCurrencyMap,
  useMoveDeal,
  usePipelineBoard,
} from "../api";
import { DealCard } from "./DealCard";
import { DealDetailDrawer } from "./DealDetailDrawer";
import { LossReasonModal } from "./LossReasonModal";
import { NewDealModal } from "./NewDealModal";
import { PipelineColumn } from "./PipelineColumn";
import { PipelineListView } from "./PipelineListView";
import { WonLostDropBar } from "./WonLostDropBar";

interface PendingLossMove {
  deal: PipelineDealCard;
  targetStageId: string;
  targetPosition: number | null;
}

interface ExtraStageState {
  items: PipelineDealCard[];
  hasMore: boolean;
  nextOffset: number | null;
  loading: boolean;
}

const DROP_ANIMATION: DropAnimation = {
  duration: 220,
  easing: "cubic-bezier(0.2, 0, 0, 1)",
  sideEffects: defaultDropAnimationSideEffects({
    styles: { active: { opacity: "0" } },
  }),
};

export function PipelineBoard() {
  const [viewMode, setViewMode] = useState<"board" | "list">("board");
  const [listStatus, setListStatus] = useState<DealStatusFilter>("open");

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [ownerFilter, setOwnerFilter] = useState("");
  const [rottingOnly, setRottingOnly] = useState(false);
  const [sort, setSort] = useState<BoardSort>("position");

  const [activeDealId, setActiveDealId] = useState<string | null>(null);
  const [activeDealWidth, setActiveDealWidth] = useState<number>(240);
  const [dragTilt, setDragTilt] = useState(0);
  const lastDeltaXRef = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);
  const [dragPreviewMap, setDragPreviewMap] = useState<Record<
    string,
    PipelineDealCard[]
  > | null>(null);
  const [selectedDeal, setSelectedDeal] = useState<PipelineDealCard | null>(
    null,
  );
  const [newDealStageId, setNewDealStageId] = useState<string | null | undefined>(
    undefined,
  );
  const [pendingLoss, setPendingLoss] = useState<PendingLossMove | null>(null);
  const [extraByStage, setExtraByStage] = useState<
    Record<string, ExtraStageState>
  >({});

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(searchInput), 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Reset per-column appended pages whenever query filters or sort change.
  const filterKey = `${debouncedSearch}|${ownerFilter}|${rottingOnly}|${sort}`;
  useEffect(() => {
    setExtraByStage({});
  }, [filterKey]);

  const boardFilters = useMemo(
    () => ({
      q: debouncedSearch,
      owner_id: ownerFilter || undefined,
      rotting_only: rottingOnly,
      sort,
      per_stage_limit: 25,
    }),
    [debouncedSearch, ownerFilter, rottingOnly, sort],
  );

  const boardQuery = usePipelineBoard(boardFilters);
  const moveDeal = useMoveDeal();

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    }),
  );

  const updateScrollEdges = useCallback(() => {
    const el = scrollRef.current;
    if (!el) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 4);
  }, []);

  const board = boardQuery.data;

  useEffect(() => {
    const el = scrollRef.current;
    if (!el || viewMode !== "board") return;
    updateScrollEdges();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(updateScrollEdges);
    observer.observe(el);
    return () => observer.disconnect();
  }, [board, viewMode, updateScrollEdges]);

  const openStages = useMemo(
    () => (board?.stages ?? []).filter((stage) => stage.stage_type === "open"),
    [board],
  );
  const wonStage = useMemo(
    () => (board?.stages ?? []).find((stage) => stage.stage_type === "won"),
    [board],
  );
  const lostStage = useMemo(
    () => (board?.stages ?? []).find((stage) => stage.stage_type === "lost"),
    [board],
  );

  // Merge initial board page with any appended per-column pages (deduplicating by id).
  const mergedDealsByStage = useMemo(() => {
    const map: Record<string, PipelineDealCard[]> = {};
    for (const stage of openStages) {
      const extra = extraByStage[stage.id];
      if (!extra || extra.items.length === 0) {
        map[stage.id] = stage.deals;
        continue;
      }
      const seen = new Set(stage.deals.map((d) => d.id));
      const appended = extra.items.filter((d) => !seen.has(d.id));
      map[stage.id] = [...stage.deals, ...appended];
    }
    return map;
  }, [openStages, extraByStage]);

  const displayedDealsByStage = dragPreviewMap ?? mergedDealsByStage;

  const allBoardDeals = useMemo(
    () => Object.values(mergedDealsByStage).flat(),
    [mergedDealsByStage],
  );

  const activeDeal = useMemo(
    () =>
      activeDealId
        ? (Object.values(displayedDealsByStage)
            .flat()
            .find((d) => d.id === activeDealId) ?? null)
        : null,
    [activeDealId, displayedDealsByStage],
  );

  // Keep drawer deal synced with latest board data if open
  const syncedSelectedDeal = useMemo(() => {
    if (!selectedDeal) return null;
    return (
      allBoardDeals.find((d) => d.id === selectedDeal.id) ?? selectedDeal
    );
  }, [selectedDeal, allBoardDeals]);

  const handleLoadMoreStage = useCallback(
    async (stageId: string) => {
      const stage = openStages.find((s) => s.id === stageId);
      if (!stage) return;

      const currentExtra = extraByStage[stageId];
      const offset = currentExtra?.nextOffset ?? stage.next_offset;
      if (offset === null || offset === undefined || currentExtra?.loading) {
        return;
      }

      setExtraByStage((prev) => ({
        ...prev,
        [stageId]: {
          items: prev[stageId]?.items ?? [],
          hasMore: prev[stageId]?.hasMore ?? stage.has_more,
          nextOffset: offset,
          loading: true,
        },
      }));

      try {
        const page = await fetchStageDealsPage(stageId, boardFilters, offset, 25);
        setExtraByStage((prev) => ({
          ...prev,
          [stageId]: {
            items: [...(prev[stageId]?.items ?? []), ...page.items],
            hasMore: page.has_more,
            nextOffset: page.next_offset,
            loading: false,
          },
        }));
      } catch (err) {
        setExtraByStage((prev) => ({
          ...prev,
          [stageId]: {
            items: prev[stageId]?.items ?? [],
            hasMore: prev[stageId]?.hasMore ?? stage.has_more,
            nextOffset: offset,
            loading: false,
          },
        }));
        toast.error(
          err instanceof Error ? err.message : "Could not load more deals.",
        );
      }
    },
    [openStages, extraByStage, boardFilters],
  );

  const requestMove = useCallback(
    (
      deal: PipelineDealCard,
      targetStageId: string,
      targetPosition: number | null = null,
    ) => {
      const targetStage = board?.stages.find((s) => s.id === targetStageId);
      if (!targetStage) return;

      if (targetStage.stage_type === "lost" && deal.status !== "lost") {
        setPendingLoss({ deal, targetStageId, targetPosition });
        return;
      }

      setExtraByStage((prev) => {
        let changed = false;
        const next: Record<string, ExtraStageState> = {};
        for (const [stageId, state] of Object.entries(prev)) {
          const filtered = state.items.filter((item) => item.id !== deal.id);
          if (filtered.length !== state.items.length) {
            changed = true;
            next[stageId] = { ...state, items: filtered };
          } else {
            next[stageId] = state;
          }
        }
        return changed ? next : prev;
      });

      moveDeal.mutate({
        dealId: deal.id,
        version: deal.version,
        stage_id: targetStageId,
        kanban_position: targetPosition,
      });
    },
    [board, moveDeal],
  );

  const findContainerStageId = (
    id: string,
    stageMap: Record<string, PipelineDealCard[]>,
  ): string | undefined => {
    if (stageMap[id]) return id;
    for (const [stageId, deals] of Object.entries(stageMap)) {
      if (deals.some((d) => d.id === id)) return stageId;
    }
    return undefined;
  };

  const handleDragStart = (event: DragStartEvent) => {
    lastDeltaXRef.current = 0;
    setDragTilt(0);
    const measuredWidth = event.active.rect.current.initial?.width;
    if (measuredWidth && measuredWidth > 0) {
      setActiveDealWidth(measuredWidth);
    }
    setActiveDealId(String(event.active.id));
    setDragPreviewMap(mergedDealsByStage);
  };

  const handleDragMove = (event: DragMoveEvent) => {
    const velocityX = event.delta.x - lastDeltaXRef.current;
    lastDeltaXRef.current = event.delta.x;
    const clamped = Math.max(-2, Math.min(2, velocityX * 0.16));
    setDragTilt(clamped);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over) return;

    const activeId = String(active.id);
    const overId = String(over.id);

    // Don't preview-move cards into Won/Lost drop bar zones
    if (overId === wonStage?.id || overId === lostStage?.id) {
      return;
    }

    setDragPreviewMap((prev) => {
      if (!prev) return prev;
      const activeStageId = findContainerStageId(activeId, prev);
      const overStageId = findContainerStageId(overId, prev);
      if (!activeStageId || !overStageId) return prev;

      if (activeStageId === overStageId) {
        const list = prev[activeStageId];
        const oldIdx = list.findIndex((d) => d.id === activeId);
        const newIdx = list.findIndex((d) => d.id === overId);
        if (oldIdx === -1 || newIdx === -1 || oldIdx === newIdx) {
          return prev;
        }
        return {
          ...prev,
          [activeStageId]: arrayMove(list, oldIdx, newIdx),
        };
      }

      const sourceList = prev[activeStageId];
      const destList = prev[overStageId];
      const movingItem = sourceList.find((d) => d.id === activeId);
      if (!movingItem) return prev;

      const overIdx = destList.findIndex((d) => d.id === overId);
      const insertIdx = overIdx >= 0 ? overIdx : destList.length;
      const nextDest = [...destList];
      nextDest.splice(insertIdx, 0, { ...movingItem, stage_id: overStageId });

      return {
        ...prev,
        [activeStageId]: sourceList.filter((d) => d.id !== activeId),
        [overStageId]: nextDest,
      };
    });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    const preview = dragPreviewMap;

    const resetDrag = () => {
      setActiveDealId(null);
      setDragTilt(0);
      lastDeltaXRef.current = 0;
      setDragPreviewMap(null);
    };

    if (!over || !board) {
      resetDrag();
      return;
    }

    const dealId = String(active.id);
    const overId = String(over.id);
    const originalDeal = allBoardDeals.find((d) => d.id === dealId);
    if (!originalDeal) {
      resetDrag();
      return;
    }

    // Handle drop onto floating Won / Lost bar
    if (overId === wonStage?.id || overId === lostStage?.id) {
      requestMove(originalDeal, overId, null);
      resetDrag();
      return;
    }

    const stageMap = preview ?? mergedDealsByStage;
    const targetStageId = findContainerStageId(dealId, stageMap);
    if (!targetStageId) {
      resetDrag();
      return;
    }

    const targetDeals = stageMap[targetStageId] ?? [];
    const targetIndex = targetDeals.findIndex((d) => d.id === dealId);
    if (targetIndex === -1) {
      resetDrag();
      return;
    }

    const originalIndex = (
      mergedDealsByStage[originalDeal.stage_id] ?? []
    ).findIndex((d) => d.id === dealId);
    if (
      targetStageId === originalDeal.stage_id &&
      targetIndex === originalIndex
    ) {
      resetDrag();
      return;
    }

    const siblings = targetDeals.filter((d) => d.id !== dealId);
    const nextPosition = computeKanbanPosition(
      siblings.map((d) => d.kanban_position),
      targetIndex,
    );
    requestMove(originalDeal, targetStageId, nextPosition);
    resetDrag();
  };

  const handleOpenDealById = useCallback(
    (dealId: string) => {
      const found = allBoardDeals.find((d) => d.id === dealId);
      if (found) setSelectedDeal(found);
    },
    [allBoardDeals],
  );

  const summary = board?.summary;

  return (
    <div className="flex h-[calc(100dvh-6.5rem)] flex-col gap-3 overflow-hidden lg:h-[calc(100dvh-7.5rem)]">
      {/* Compact Header + Executive KPI Strip */}
      <div className="flex shrink-0 flex-col gap-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-xl font-semibold tracking-tight text-slate-900">
            Sales Pipeline
          </h1>
          <Button
            type="button"
            onClick={() => setNewDealStageId(null)}
            className="h-9"
          >
            <Plus className="h-4 w-4" />
            New Deal
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 rounded-xl border border-slate-200/90 bg-white px-4 py-2.5 text-xs text-slate-600 shadow-2xs">
          <span>
            <strong className="font-semibold tabular-nums text-slate-900">
              {summary?.total_open_deals ?? "—"}
            </strong>{" "}
            open deals
          </span>
          <span aria-hidden="true" className="h-3.5 w-px bg-slate-200" />
          <span>
            <strong className="font-semibold tabular-nums text-slate-900">
              {summary
                ? formatCurrencyMap(summary.total_open_value_by_currency)
                : "—"}
            </strong>{" "}
            pipeline
          </span>
          <span aria-hidden="true" className="h-3.5 w-px bg-slate-200" />
          <span>
            <strong className="font-semibold tabular-nums text-blue-700">
              {summary
                ? formatCurrencyMap(summary.weighted_pipeline_value_by_currency)
                : "—"}
            </strong>{" "}
            weighted
          </span>
          {(summary?.rotting_count ?? 0) > 0 ? (
            <>
              <span aria-hidden="true" className="h-3.5 w-px bg-slate-200" />
              <span className="inline-flex items-center gap-1 font-medium text-amber-700">
                <AlertTriangle className="h-3.5 w-3.5" />
                {summary?.rotting_count} rotting
              </span>
            </>
          ) : null}
          <span aria-hidden="true" className="h-3.5 w-px bg-slate-200" />
          <button
            type="button"
            onClick={() => {
              setListStatus("won");
              setViewMode("list");
            }}
            className="hover:underline"
          >
            <strong className="font-semibold tabular-nums text-emerald-700">
              {summary?.won_count ?? 0}
            </strong>{" "}
            won
          </button>
          <span aria-hidden="true" className="h-3.5 w-px bg-slate-200" />
          <button
            type="button"
            onClick={() => {
              setListStatus("lost");
              setViewMode("list");
            }}
            className="hover:underline"
          >
            <strong className="font-semibold tabular-nums text-rose-700">
              {summary?.lost_count ?? 0}
            </strong>{" "}
            lost
          </button>
        </div>
      </div>

      {/* Slim Toolbar: View Toggle + Filters + Sort */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2">
        <div
          role="group"
          aria-label="View mode"
          className="inline-flex rounded-lg bg-slate-100 p-0.5"
        >
          <button
            type="button"
            aria-pressed={viewMode === "board"}
            onClick={() => setViewMode("board")}
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
              viewMode === "board"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <Kanban className="h-3.5 w-3.5" />
            Board
          </button>
          <button
            type="button"
            aria-pressed={viewMode === "list"}
            onClick={() => setViewMode("list")}
            className={`inline-flex h-7 items-center gap-1.5 rounded-md px-2.5 text-xs font-medium transition-colors ${
              viewMode === "list"
                ? "bg-white text-slate-900 shadow-xs"
                : "text-slate-600 hover:text-slate-900"
            }`}
          >
            <List className="h-3.5 w-3.5" />
            List
          </button>
        </div>

        <div className="relative min-w-[200px] flex-1">
          <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            aria-label="Search deals"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search deals, contacts, companies…"
            className="block h-8 w-full rounded-lg border border-field bg-white pr-3 pl-8 text-xs text-slate-900 placeholder:text-slate-400 transition-colors hover:border-slate-500 focus:border-blue-600 focus:outline-none"
          />
        </div>

        {(board?.owners.length ?? 0) > 1 ? (
          <select
            aria-label="Filter by owner"
            value={ownerFilter}
            onChange={(e) => setOwnerFilter(e.target.value)}
            className="h-8 rounded-lg border border-field bg-white px-2.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
          >
            <option value="">All owners</option>
            {board?.owners.map((owner) => (
              <option key={owner.id} value={owner.id}>
                {owner.full_name}
              </option>
            ))}
          </select>
        ) : null}

        <select
          aria-label="Sort deals"
          value={sort}
          onChange={(e) => setSort(e.target.value as BoardSort)}
          className="h-8 rounded-lg border border-field bg-white px-2.5 text-xs text-slate-700 focus:border-blue-600 focus:outline-none"
        >
          <option value="position">Manual order</option>
          <option value="amount_desc">Highest value</option>
          <option value="close_date_asc">Soonest close</option>
          <option value="rotting_first">Stalest first</option>
        </select>

        <button
          type="button"
          aria-pressed={rottingOnly}
          onClick={() => setRottingOnly((prev) => !prev)}
          className={`inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
            rottingOnly
              ? "border-amber-300 bg-amber-50 text-amber-800"
              : "border-field bg-white text-slate-700 hover:bg-slate-100"
          }`}
        >
          <AlertTriangle className="h-3.5 w-3.5" />
          Rotting only
        </button>
      </div>

      {/* Main Content */}
      {viewMode === "list" ? (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <PipelineListView
            status={listStatus}
            onStatusChange={setListStatus}
            stages={board?.stages ?? []}
            q={debouncedSearch}
            ownerId={ownerFilter}
            rottingOnly={rottingOnly}
            sort={sort}
            onOpenDeal={setSelectedDeal}
          />
        </div>
      ) : boardQuery.isPending ? (
        <div className="-mx-6 flex min-h-0 flex-1 items-start gap-3 overflow-x-auto overflow-y-hidden px-6 pb-2 lg:-mx-8 lg:px-8">
          {Array.from({ length: 5 }).map((_, idx) => (
            <div
              key={idx}
              className="h-72 min-w-[215px] flex-1 animate-pulse rounded-xl border border-slate-200/70 bg-slate-100/80"
            />
          ))}
        </div>
      ) : boardQuery.isError ? (
        <Card className="p-8 text-center">
          <p role="alert" className="text-sm text-red-700">
            {boardQuery.error.message || "Could not load the sales pipeline."}
          </p>
          <Button
            type="button"
            variant="secondary"
            onClick={() => boardQuery.refetch()}
            className="mt-4"
          >
            Retry
          </Button>
        </Card>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCorners}
          autoScroll={{ threshold: { x: 0.15, y: 0.15 }, acceleration: 12 }}
          onDragStart={handleDragStart}
          onDragMove={handleDragMove}
          onDragOver={handleDragOver}
          onDragEnd={handleDragEnd}
          onDragCancel={() => {
            setActiveDealId(null);
            setDragTilt(0);
            lastDeltaXRef.current = 0;
            setDragPreviewMap(null);
          }}
        >
          <div className="relative -mx-6 flex min-h-0 flex-1 flex-col lg:-mx-8">
            <div
              ref={scrollRef}
              onScroll={updateScrollEdges}
              className="flex min-h-0 flex-1 items-start gap-3 overflow-x-auto overflow-y-hidden px-6 pb-2 lg:px-8"
            >
              {openStages.map((stage) => {
                const extra = extraByStage[stage.id];
                const deals = displayedDealsByStage[stage.id] ?? [];
                const hasMore = extra ? extra.hasMore : stage.has_more;
                const isLoadingMore = extra?.loading ?? false;

                return (
                  <PipelineColumn
                    key={stage.id}
                    stage={stage}
                    deals={deals}
                    allStages={board?.stages ?? []}
                    hasMore={hasMore}
                    isLoadingMore={isLoadingMore}
                    onLoadMore={handleLoadMoreStage}
                    onOpenDeal={handleOpenDealById}
                    onMoveRequest={(deal, targetStageId) =>
                      requestMove(deal, targetStageId, null)
                    }
                  />
                );
              })}
            </div>

            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 left-0 w-8 bg-gradient-to-r from-slate-50 to-transparent transition-opacity duration-200 ${
                canScrollLeft ? "opacity-100" : "opacity-0"
              }`}
            />
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-slate-50 to-transparent transition-opacity duration-200 ${
                canScrollRight ? "opacity-100" : "opacity-0"
              }`}
            />
          </div>

          <WonLostDropBar
            visible={Boolean(activeDealId)}
            wonStage={wonStage}
            lostStage={lostStage}
          />

          <DragOverlay dropAnimation={DROP_ANIMATION}>
            {activeDeal ? (
              <motion.div
                initial={{ scale: 1, rotate: 0 }}
                animate={{ scale: 1.03, rotate: 3 + dragTilt }}
                transition={{
                  type: "spring",
                  stiffness: 450,
                  damping: 28,
                  mass: 0.65,
                }}
                style={{ width: activeDealWidth }}
              >
                <DealCard
                  deal={activeDeal}
                  stages={board?.stages ?? []}
                  onOpen={() => {}}
                  onMoveRequest={() => {}}
                  isOverlay
                />
              </motion.div>
            ) : null}
          </DragOverlay>
        </DndContext>
      )}

      {newDealStageId !== undefined ? (
        <NewDealModal
          openStages={openStages}
          initialStageId={newDealStageId}
          onClose={() => setNewDealStageId(undefined)}
        />
      ) : null}

      {syncedSelectedDeal && board ? (
        <DealDetailDrawer
          deal={syncedSelectedDeal}
          stages={board.stages}
          owners={board.owners}
          onClose={() => setSelectedDeal(null)}
          onMoveRequest={(deal, targetStageId) =>
            requestMove(deal, targetStageId, null)
          }
        />
      ) : null}

      {pendingLoss ? (
        <LossReasonModal
          deal={pendingLoss.deal}
          targetStageId={pendingLoss.targetStageId}
          targetPosition={pendingLoss.targetPosition}
          onClose={() => setPendingLoss(null)}
        />
      ) : null}
    </div>
  );
}
