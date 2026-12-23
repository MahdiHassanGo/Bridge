import {
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { ApiError, apiFetch } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";
import { toast } from "@/stores/toast-store";
import type {
  BoardSort,
  CreatePipelineDealPayload,
  DealStatusFilter,
  EligibleLeadOption,
  MoveDealPayload,
  PipelineBoardResponse,
  PipelineDealCard,
  PipelineDealsListResponse,
  PipelineStageColumn,
  StageDealsPage,
  UpdateDealPayload,
} from "@/types/pipeline";

export interface BoardFilters {
  q?: string;
  owner_id?: string;
  rotting_only?: boolean;
  sort?: BoardSort;
  per_stage_limit?: number;
}

export interface DealsListFilters {
  status: DealStatusFilter;
  q?: string;
  owner_id?: string;
  stage_id?: string;
  rotting_only?: boolean;
  sort?: BoardSort;
  limit?: number;
}

export function computeKanbanPosition(
  orderedPositions: number[],
  targetIndex: number,
): number {
  if (orderedPositions.length === 0) {
    return 1000;
  }
  if (targetIndex <= 0) {
    return orderedPositions[0] - 1000;
  }
  if (targetIndex >= orderedPositions.length) {
    return orderedPositions[orderedPositions.length - 1] + 1000;
  }
  return (orderedPositions[targetIndex - 1] + orderedPositions[targetIndex]) / 2;
}

export function formatMoney(
  value: string | number | null | undefined,
  currency = "BDT",
): string {
  if (value === null || value === undefined || value === "") {
    return "No value";
  }
  const num = Number(value);
  if (Number.isNaN(num)) {
    return "No value";
  }
  const prefix = currency === "BDT" ? "৳" : `${currency} `;
  return `${prefix}${num.toLocaleString("en-US", {
    maximumFractionDigits: 2,
  })}`;
}

export function formatCurrencyMap(
  amounts: Record<string, string | number> | undefined,
): string {
  if (!amounts) {
    return "৳0";
  }
  const entries = Object.entries(amounts).filter(([, val]) => Number(val) > 0);
  if (entries.length === 0) {
    return "৳0";
  }
  return entries
    .map(([currency, value]) => formatMoney(value, currency))
    .join(" · ");
}

export function formatShortDate(value: string | null | undefined): string {
  if (!value) {
    return "—";
  }
  return new Date(value).toLocaleDateString("en-GB", {
    timeZone: "Asia/Dhaka",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function getInitials(name: string | null | undefined): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

function adjustCurrencyMap(
  map: Record<string, string>,
  currency: string,
  delta: number,
): Record<string, string> {
  const next = { ...map };
  const current = Number(next[currency] ?? 0);
  const updated = Math.max(0, current + delta);
  if (updated <= 0.0001) {
    delete next[currency];
  } else {
    next[currency] = updated.toFixed(2);
  }
  return next;
}

function applyOptimisticMove(
  board: PipelineBoardResponse,
  payload: MoveDealPayload,
): PipelineBoardResponse {
  let movingDeal: PipelineDealCard | undefined;
  let sourceStage: PipelineStageColumn | undefined;
  const targetStage = board.stages.find((s) => s.id === payload.stage_id);
  if (!targetStage) {
    return board;
  }

  for (const stage of board.stages) {
    const found = stage.deals.find((d) => d.id === payload.dealId);
    if (found) {
      movingDeal = found;
      sourceStage = stage;
      break;
    }
  }
  if (!movingDeal || !sourceStage) {
    return board;
  }

  const amount = movingDeal.amount !== null ? Number(movingDeal.amount) : 0;
  const srcProb = (sourceStage.win_probability ?? 0) / 100;
  const dstProb = (targetStage.win_probability ?? 0) / 100;
  const changedStage = sourceStage.id !== targetStage.id;

  const nextDeal: PipelineDealCard = {
    ...movingDeal,
    stage_id: targetStage.id,
    stage: targetStage.name,
    status: targetStage.stage_type,
    kanban_position:
      payload.kanban_position ?? movingDeal.kanban_position + 1000,
    is_rotting:
      targetStage.stage_type === "open" && !changedStage
        ? movingDeal.is_rotting
        : false,
    days_in_stage: changedStage ? 0 : movingDeal.days_in_stage,
    closed_at:
      targetStage.stage_type === "open"
        ? null
        : (movingDeal.closed_at ?? new Date().toISOString()),
  };

  const nextStages = board.stages.map((stage) => {
    const without = stage.deals.filter((d) => d.id !== payload.dealId);
    if (stage.id === sourceStage.id && changedStage) {
      return {
        ...stage,
        deals: without,
        deal_count: Math.max(0, stage.deal_count - 1),
        total_amount_by_currency:
          amount > 0
            ? adjustCurrencyMap(
                stage.total_amount_by_currency,
                movingDeal.currency,
                -amount,
              )
            : stage.total_amount_by_currency,
        weighted_amount_by_currency:
          amount > 0
            ? adjustCurrencyMap(
                stage.weighted_amount_by_currency,
                movingDeal.currency,
                -(amount * srcProb),
              )
            : stage.weighted_amount_by_currency,
      };
    }
    if (stage.id === targetStage.id) {
      const nextDeals =
        targetStage.stage_type === "open" ? [...without, nextDeal] : without;
      if (targetStage.stage_type === "open") {
        nextDeals.sort((a, b) => a.kanban_position - b.kanban_position);
      }
      return {
        ...stage,
        deals: nextDeals,
        deal_count: changedStage ? stage.deal_count + 1 : stage.deal_count,
        total_amount_by_currency:
          changedStage && amount > 0
            ? adjustCurrencyMap(
                stage.total_amount_by_currency,
                movingDeal.currency,
                amount,
              )
            : stage.total_amount_by_currency,
        weighted_amount_by_currency:
          changedStage && amount > 0
            ? adjustCurrencyMap(
                stage.weighted_amount_by_currency,
                movingDeal.currency,
                amount * dstProb,
              )
            : stage.weighted_amount_by_currency,
      };
    }
    return stage;
  });

  // Update summary deltas without losing SQL counts from paginated stages
  let openDeals = board.summary.total_open_deals;
  let wonCount = board.summary.won_count;
  let lostCount = board.summary.lost_count;
  let rottingCount = board.summary.rotting_count;
  let openValue = board.summary.total_open_value_by_currency;
  let weightedValue = board.summary.weighted_pipeline_value_by_currency;

  if (changedStage) {
    if (sourceStage.stage_type === "open") {
      openDeals = Math.max(0, openDeals - 1);
      if (movingDeal.is_rotting) rottingCount = Math.max(0, rottingCount - 1);
      if (amount > 0) {
        openValue = adjustCurrencyMap(openValue, movingDeal.currency, -amount);
        weightedValue = adjustCurrencyMap(
          weightedValue,
          movingDeal.currency,
          -(amount * srcProb),
        );
      }
    } else if (sourceStage.stage_type === "won") {
      wonCount = Math.max(0, wonCount - 1);
    } else if (sourceStage.stage_type === "lost") {
      lostCount = Math.max(0, lostCount - 1);
    }

    if (targetStage.stage_type === "open") {
      openDeals += 1;
      if (amount > 0) {
        openValue = adjustCurrencyMap(openValue, movingDeal.currency, amount);
        weightedValue = adjustCurrencyMap(
          weightedValue,
          movingDeal.currency,
          amount * dstProb,
        );
      }
    } else if (targetStage.stage_type === "won") {
      wonCount += 1;
    } else if (targetStage.stage_type === "lost") {
      lostCount += 1;
    }
  }

  return {
    ...board,
    stages: nextStages,
    summary: {
      total_open_deals: openDeals,
      total_open_value_by_currency: openValue,
      weighted_pipeline_value_by_currency: weightedValue,
      rotting_count: rottingCount,
      won_count: wonCount,
      lost_count: lostCount,
    },
  };
}

export function buildBoardQueryParams(filters: BoardFilters): string {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  if (filters.owner_id) params.set("owner_id", filters.owner_id);
  if (filters.rotting_only) params.set("rotting_only", "true");
  if (filters.sort && filters.sort !== "position") params.set("sort", filters.sort);
  params.set("per_stage_limit", String(filters.per_stage_limit ?? 25));
  params.set("include_closed", "false");
  return params.toString();
}

export function usePipelineBoard(filters: BoardFilters) {
  const userId = useAuthStore((s) => s.user?.id);
  const qs = buildBoardQueryParams(filters);

  return useQuery({
    queryKey: ["pipeline", userId, "board", qs],
    enabled: Boolean(userId),
    queryFn: () => apiFetch<PipelineBoardResponse>(`/api/v1/pipeline/board?${qs}`),
  });
}

export async function fetchStageDealsPage(
  stageId: string,
  filters: BoardFilters,
  offset: number,
  limit = 25,
): Promise<StageDealsPage> {
  const params = new URLSearchParams();
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  if (filters.owner_id) params.set("owner_id", filters.owner_id);
  if (filters.rotting_only) params.set("rotting_only", "true");
  if (filters.sort && filters.sort !== "position") params.set("sort", filters.sort);
  params.set("offset", String(offset));
  params.set("limit", String(limit));
  return apiFetch<StageDealsPage>(
    `/api/v1/pipeline/stages/${stageId}/deals?${params.toString()}`,
  );
}

export function usePipelineDealsList(filters: DealsListFilters) {
  const userId = useAuthStore((s) => s.user?.id);
  const limit = filters.limit ?? 25;

  const baseParams = new URLSearchParams();
  baseParams.set("status", filters.status);
  if (filters.q?.trim()) baseParams.set("q", filters.q.trim());
  if (filters.owner_id) baseParams.set("owner_id", filters.owner_id);
  if (filters.stage_id) baseParams.set("stage_id", filters.stage_id);
  if (filters.rotting_only) baseParams.set("rotting_only", "true");
  if (filters.sort && filters.sort !== "position") {
    baseParams.set("sort", filters.sort);
  }
  baseParams.set("limit", String(limit));
  const qs = baseParams.toString();

  return useInfiniteQuery({
    queryKey: ["pipeline", userId, "list", qs],
    enabled: Boolean(userId),
    initialPageParam: 0,
    getNextPageParam: (lastPage: PipelineDealsListResponse) =>
      lastPage.has_more ? lastPage.next_offset : undefined,
    queryFn: ({ pageParam }) =>
      apiFetch<PipelineDealsListResponse>(
        `/api/v1/pipeline/deals?${qs}&offset=${pageParam}`,
      ),
  });
}

export function useEligibleLeads(q: string, enabled: boolean) {
  const userId = useAuthStore((s) => s.user?.id);
  const params = new URLSearchParams();
  if (q.trim()) {
    params.set("q", q.trim());
  }
  const qs = params.toString();

  return useQuery({
    queryKey: ["pipeline", userId, "eligible-leads", qs],
    enabled: Boolean(userId) && enabled,
    queryFn: () =>
      apiFetch<EligibleLeadOption[]>(
        `/api/v1/pipeline/eligible-leads${qs ? `?${qs}` : ""}`,
      ),
  });
}

export function useMoveDeal() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ dealId, ...body }: MoveDealPayload) =>
      apiFetch<PipelineDealCard>(`/api/v1/pipeline/deals/${dealId}/move`, {
        method: "PATCH",
        body,
      }),
    onMutate: async (payload) => {
      const cancelPromise = queryClient.cancelQueries({
        queryKey: ["pipeline"],
      });
      const previous = queryClient.getQueriesData<PipelineBoardResponse>({
        queryKey: ["pipeline"],
      });

      const updatedKeys: Array<[QueryKey, PipelineBoardResponse | undefined]> =
        [];
      for (const [key, data] of previous) {
        if (!Array.isArray(key) || key[2] !== "board" || !data) {
          continue;
        }
        updatedKeys.push([key, data]);
        queryClient.setQueryData<PipelineBoardResponse>(
          key,
          applyOptimisticMove(data, payload),
        );
      }

      await cancelPromise;
      return { snapshots: updatedKeys };
    },
    onError: (error, _payload, context) => {
      if (context?.snapshots) {
        for (const [key, data] of context.snapshots) {
          queryClient.setQueryData(key, data);
        }
      }
      if (error instanceof ApiError && error.status === 409) {
        toast.error("This deal was updated elsewhere. Refreshing the board.");
      } else {
        toast.error(error.message || "Could not move deal.");
      }
    },
    onSettled: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["pipeline"] }),
        queryClient.invalidateQueries({ queryKey: ["lost-deals"] }),
        queryClient.invalidateQueries({ queryKey: ["leads"] }),
      ]);
    },
  });
}

export function useUpdateDeal(onSuccess?: (deal: PipelineDealCard) => void) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ dealId, ...body }: UpdateDealPayload) =>
      apiFetch<PipelineDealCard>(`/api/v1/pipeline/deals/${dealId}`, {
        method: "PATCH",
        body,
      }),
    onSuccess: async (deal) => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["pipeline"] }),
        queryClient.invalidateQueries({ queryKey: ["lost-deals"] }),
      ]);
      toast.success("Deal updated.");
      onSuccess?.(deal);
    },
    onError: (error) => {
      toast.error(error.message || "Could not update deal.");
    },
  });
}

export function useDeleteDeal(onSuccess?: () => void) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dealId: string) =>
      apiFetch<void>(`/api/v1/pipeline/deals/${dealId}`, {
        method: "DELETE",
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["pipeline"] }),
        queryClient.invalidateQueries({ queryKey: ["lost-deals"] }),
      ]);
      toast.success("Deal removed.");
      onSuccess?.();
    },
    onError: (error) => {
      toast.error(error.message || "Could not delete deal.");
    },
  });
}

export function useCreatePipelineDeal(onSuccess?: () => void) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (body: CreatePipelineDealPayload) =>
      apiFetch<PipelineDealCard>("/api/v1/pipeline/deals", {
        method: "POST",
        body,
      }),
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["pipeline"] }),
        queryClient.invalidateQueries({ queryKey: ["lost-deals"] }),
        queryClient.invalidateQueries({ queryKey: ["leads"] }),
      ]);
      toast.success("Deal created.");
      onSuccess?.();
    },
    onError: (error) => {
      toast.error(error.message || "Could not create deal.");
    },
  });
}
