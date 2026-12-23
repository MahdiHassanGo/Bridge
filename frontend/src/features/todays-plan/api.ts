"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type {
  DailyPlan,
  DailyPlanItem,
  PlanItemStatus,
} from "@/types/todays-plan";

export const todaysPlanKeys = {
  all: ["todays-plan"] as const,
  byDate: (planDate?: string) =>
    [...todaysPlanKeys.all, planDate ?? "today"] as const,
};

function recomputeStats(items: DailyPlanItem[]) {
  let pending = 0;
  let done = 0;
  let snoozed = 0;
  let dismissed = 0;
  let urgent_pending = 0;
  let estimated_minutes_remaining = 0;

  for (const item of items) {
    if (item.status === "pending") {
      pending += 1;
      if (item.priority_band === "urgent") urgent_pending += 1;
      estimated_minutes_remaining += item.estimated_minutes ?? 5;
    } else if (item.status === "done") {
      done += 1;
    } else if (item.status === "snoozed") {
      snoozed += 1;
    } else if (item.status === "dismissed") {
      dismissed += 1;
    }
  }

  const activeTotal = pending + done;
  return {
    total: items.length,
    pending,
    done,
    snoozed,
    dismissed,
    urgent_pending,
    completion_pct: activeTotal > 0 ? Math.round((done / activeTotal) * 100) : 0,
    estimated_minutes_remaining,
  };
}

export function useTodaysPlan(planDate?: string) {
  const query = planDate ? `?plan_date=${encodeURIComponent(planDate)}` : "";
  return useQuery({
    queryKey: todaysPlanKeys.byDate(planDate),
    queryFn: () => apiFetch<DailyPlan>(`/api/v1/todays-plan${query}`),
    staleTime: 60_000,
  });
}

export function useRegenerateTodaysPlan() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload?: { max_items?: number; preserve_acted?: boolean }) =>
      apiFetch<DailyPlan>("/api/v1/todays-plan/regenerate", {
        method: "POST",
        body: payload ?? { max_items: 20, preserve_acted: true },
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(todaysPlanKeys.byDate(), updated);
    },
  });
}

export function useUpdatePlanItem() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: {
      itemId: string;
      status: PlanItemStatus;
      snoozed_until?: string | null;
    }) =>
      apiFetch<DailyPlan>(`/api/v1/todays-plan/items/${vars.itemId}`, {
        method: "PATCH",
        body: {
          status: vars.status,
          snoozed_until: vars.snoozed_until ?? null,
        },
      }),
    onMutate: async (vars) => {
      const key = todaysPlanKeys.byDate();
      await queryClient.cancelQueries({ queryKey: key });
      const previous = queryClient.getQueryData<DailyPlan>(key);

      if (previous) {
        const nextItems = previous.items.map((item) =>
          item.id === vars.itemId
            ? {
                ...item,
                status: vars.status,
                snoozed_until: vars.snoozed_until ?? null,
                acted_at:
                  vars.status === "pending" ? null : new Date().toISOString(),
              }
            : item,
        );
        queryClient.setQueryData<DailyPlan>(key, {
          ...previous,
          items: nextItems,
          stats: recomputeStats(nextItems),
        });
      }

      return { previous };
    },
    onError: (_err, _vars, context) => {
      if (context?.previous) {
        queryClient.setQueryData(todaysPlanKeys.byDate(), context.previous);
      }
    },
    onSuccess: (updated) => {
      queryClient.setQueryData(todaysPlanKeys.byDate(), updated);
    },
  });
}

export function useSubmitPlanFeedback() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: {
      itemId: string;
      feedback: -1 | 1 | null;
      feedback_note?: string;
    }) =>
      apiFetch<DailyPlan>(
        `/api/v1/todays-plan/items/${vars.itemId}/feedback`,
        {
          method: "POST",
          body: {
            feedback: vars.feedback,
            feedback_note: vars.feedback_note ?? null,
          },
        },
      ),
    onSuccess: (updated) => {
      queryClient.setQueryData(todaysPlanKeys.byDate(), updated);
    },
  });
}

export function useLogQuickActivity() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (item: DailyPlanItem) => {
      const mappedType =
        item.action_type === "call" ||
        item.action_type === "email" ||
        item.action_type === "whatsapp" ||
        item.action_type === "meeting"
          ? item.action_type
          : "note";

      return apiFetch("/api/v1/activities", {
        method: "POST",
        body: {
          type: mappedType,
          direction: "outbound",
          subject: item.title.slice(0, 200),
          body: item.drafted_message ?? item.rationale,
          outcome: "completed",
          occurred_at: new Date().toISOString(),
          lead_id: item.lead_id,
          deal_id: item.deal_id,
          contact_id: item.contact?.id ?? null,
        },
      });
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["activities"] });
      queryClient.invalidateQueries({ queryKey: ["leads"] });
    },
  });
}
