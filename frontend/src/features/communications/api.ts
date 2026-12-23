import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type {
  Activity,
  ActivityCreateInput,
  ActivityFilters,
  ActivityListResponse,
  ActivitySummary,
  ActivityUpdateInput,
} from "@/types/activities";

export const activityKeys = {
  all: ["activities"] as const,
  list: (filters: ActivityFilters) => ["activities", "list", filters] as const,
  summary: (leadId?: string, contactId?: string) =>
    ["activities", "summary", { leadId: leadId ?? "", contactId: contactId ?? "" }] as const,
};

function toQuery(filters: ActivityFilters): string {
  const params = new URLSearchParams();
  if (filters.lead_id) params.set("lead_id", filters.lead_id);
  if (filters.contact_id) params.set("contact_id", filters.contact_id);
  if (filters.deal_id) params.set("deal_id", filters.deal_id);
  if (filters.type) params.set("type", filters.type);
  if (filters.direction) params.set("direction", filters.direction);
  if (filters.q?.trim()) params.set("q", filters.q.trim());
  if (filters.cursor) params.set("cursor", filters.cursor);
  if (filters.limit) params.set("limit", String(filters.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function useActivitiesQuery(filters: ActivityFilters = {}) {
  return useQuery({
    queryKey: activityKeys.list(filters),
    queryFn: () =>
      apiFetch<ActivityListResponse>(`/api/v1/activities${toQuery(filters)}`),
  });
}

export function useActivitySummaryQuery(leadId?: string, contactId?: string) {
  const params = new URLSearchParams();
  if (leadId) params.set("lead_id", leadId);
  if (contactId) params.set("contact_id", contactId);
  const qs = params.toString();

  return useQuery({
    queryKey: activityKeys.summary(leadId, contactId),
    queryFn: () =>
      apiFetch<ActivitySummary>(`/api/v1/activities/summary${qs ? `?${qs}` : ""}`),
  });
}

export function useCreateActivityMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (payload: ActivityCreateInput) =>
      apiFetch<Activity>("/api/v1/activities", {
        method: "POST",
        body: payload,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: activityKeys.all });
    },
  });
}

export function useUpdateActivityMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: string; payload: ActivityUpdateInput }) =>
      apiFetch<Activity>(`/api/v1/activities/${id}`, {
        method: "PATCH",
        body: payload,
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: activityKeys.all });
    },
  });
}

export function useDeleteActivityMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`/api/v1/activities/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: activityKeys.all });
    },
  });
}
