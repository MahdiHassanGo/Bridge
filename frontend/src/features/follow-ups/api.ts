"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type {
  DealOption,
  FollowUpCreatePayload,
  FollowUpItem,
  FollowUpListResponse,
  FollowUpSummary,
  FollowUpUpdatePayload,
  FollowUpView,
  InactiveLeadListResponse,
  LeadOption,
  ReminderRunResponse,
} from "@/features/follow-ups/types";

export const followUpKeys = {
  all: ["follow-ups"] as const,
  list: (view: FollowUpView) => [...followUpKeys.all, "list", view] as const,
  summary: (thresholdDays: number) =>
    [...followUpKeys.all, "summary", thresholdDays] as const,
  inactive: (thresholdDays: number) =>
    [...followUpKeys.all, "inactive-leads", thresholdDays] as const,
};

export function useFollowUpsQuery(view: FollowUpView = "all") {
  return useQuery({
    queryKey: followUpKeys.list(view),
    queryFn: () =>
      apiFetch<FollowUpListResponse>(
        `/api/v1/follow-ups?view=${encodeURIComponent(view)}`,
      ),
    retry: false,
  });
}

export function useFollowUpSummaryQuery(thresholdDays = 5) {
  return useQuery({
    queryKey: followUpKeys.summary(thresholdDays),
    queryFn: () =>
      apiFetch<FollowUpSummary>(
        `/api/v1/follow-ups/summary?threshold_days=${thresholdDays}`,
      ),
    retry: false,
  });
}

export function useInactiveLeadsQuery(thresholdDays = 5) {
  return useQuery({
    queryKey: followUpKeys.inactive(thresholdDays),
    queryFn: () =>
      apiFetch<InactiveLeadListResponse>(
        `/api/v1/follow-ups/inactive-leads?threshold_days=${thresholdDays}`,
      ),
    retry: false,
  });
}

export function useFollowUpLeadOptionsQuery(enabled = true) {
  return useQuery({
    queryKey: ["leads", "options", "follow-ups"],
    queryFn: () => apiFetch<{ items: LeadOption[] }>("/api/v1/leads?limit=50"),
    enabled,
    retry: false,
  });
}

export function useFollowUpDealOptionsQuery(enabled = true) {
  return useQuery({
    queryKey: ["deals", "options", "follow-ups"],
    queryFn: () => apiFetch<{ items: DealOption[] }>("/api/v1/deals"),
    enabled,
    retry: false,
  });
}

function invalidateFollowUps(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: followUpKeys.all });
  void queryClient.invalidateQueries({ queryKey: ["notifications"] });
}

export function useCreateFollowUpMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: FollowUpCreatePayload) =>
      apiFetch<FollowUpItem>("/api/v1/follow-ups", {
        method: "POST",
        body: payload,
      }),
    onSuccess: () => invalidateFollowUps(queryClient),
  });
}

export function useUpdateFollowUpMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; payload: FollowUpUpdatePayload }) =>
      apiFetch<FollowUpItem>(`/api/v1/follow-ups/${vars.id}`, {
        method: "PATCH",
        body: vars.payload,
      }),
    onSuccess: () => invalidateFollowUps(queryClient),
  });
}

export function useCompleteFollowUpMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; version: number; outcome?: string | null }) =>
      apiFetch<FollowUpItem>(`/api/v1/follow-ups/${vars.id}/complete`, {
        method: "POST",
        body: { version: vars.version, outcome: vars.outcome ?? null },
      }),
    onSuccess: () => {
      invalidateFollowUps(queryClient);
      void queryClient.invalidateQueries({ queryKey: ["activities"] });
      void queryClient.invalidateQueries({ queryKey: ["leads"] });
    },
  });
}

export function useRescheduleFollowUpMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; version: number; due_at: string }) =>
      apiFetch<FollowUpItem>(`/api/v1/follow-ups/${vars.id}/reschedule`, {
        method: "POST",
        body: { version: vars.version, due_at: vars.due_at },
      }),
    onSuccess: () => invalidateFollowUps(queryClient),
  });
}

export function useSnoozeFollowUpMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: {
      id: string;
      version: number;
      snoozed_until: string;
    }) =>
      apiFetch<FollowUpItem>(`/api/v1/follow-ups/${vars.id}/snooze`, {
        method: "POST",
        body: {
          version: vars.version,
          snoozed_until: vars.snoozed_until,
        },
      }),
    onSuccess: () => invalidateFollowUps(queryClient),
  });
}

export function useDeleteFollowUpMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`/api/v1/follow-ups/${id}`, { method: "DELETE" }),
    onSuccess: () => invalidateFollowUps(queryClient),
  });
}

export function useRunFollowUpRemindersMutation() {
  const queryClient = useQueryClient();
  return useMutation<ReminderRunResponse, Error, number>({
    mutationFn: (thresholdDays) =>
      apiFetch<ReminderRunResponse>(
        `/api/v1/follow-ups/reminders/run?threshold_days=${thresholdDays}`,
        { method: "POST" },
      ),
    onSuccess: () => invalidateFollowUps(queryClient),
  });
}
