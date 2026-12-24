"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type {
  LeadRankingResponse,
  LeadScoreBand,
  LeadScoreRead,
} from "@/features/lead-scoring/types";

export const leadScoringKeys = {
  all: ["lead-scoring"] as const,
  rankings: (band: LeadScoreBand | "all") =>
    [...leadScoringKeys.all, "rankings", band] as const,
  detail: (leadId: string) => [...leadScoringKeys.all, "detail", leadId] as const,
};

export function useLeadRankingsQuery(band: LeadScoreBand | "all" = "all") {
  const query = band === "all" ? "" : `?band=${encodeURIComponent(band)}`;
  return useQuery({
    queryKey: leadScoringKeys.rankings(band),
    queryFn: () =>
      apiFetch<LeadRankingResponse>(`/api/v1/lead-scoring/rankings${query}`),
    retry: false,
  });
}

export function useLeadScoreQuery(leadId: string, enabled = true) {
  return useQuery({
    queryKey: leadScoringKeys.detail(leadId),
    queryFn: () => apiFetch<LeadScoreRead>(`/api/v1/lead-scoring/${leadId}`),
    enabled: enabled && leadId !== "",
    retry: false,
  });
}

export function useRecalculateLeadScoreMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (leadId: string) =>
      apiFetch<LeadScoreRead>(`/api/v1/lead-scoring/${leadId}/recalculate`, {
        method: "POST",
      }),
    onSuccess: (result) => {
      queryClient.setQueryData(leadScoringKeys.detail(result.lead_id), result);
      void queryClient.invalidateQueries({ queryKey: leadScoringKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["leads"] });
    },
  });
}

export function useRecalculateAllLeadScoresMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiFetch<LeadRankingResponse>("/api/v1/lead-scoring/recalculate", {
        method: "POST",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: leadScoringKeys.all });
      void queryClient.invalidateQueries({ queryKey: ["leads"] });
    },
  });
}
