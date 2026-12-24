"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { API_BASE_URL, ApiError, apiFetch } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";
import type {
  DealOption,
  Quotation,
  QuotationCreatePayload,
  QuotationListResponse,
  QuotationStatus,
  QuotationStatusPayload,
  QuotationSummary,
  QuotationUpdatePayload,
} from "@/features/quotations/types";

export const quotationKeys = {
  all: ["quotations"] as const,
  list: (status: QuotationStatus | "all") =>
    [...quotationKeys.all, "list", status] as const,
  summary: ["quotations", "summary"] as const,
  detail: (id: string) => [...quotationKeys.all, "detail", id] as const,
  deals: ["quotations", "deal-options"] as const,
};

export function useQuotationsQuery(status: QuotationStatus | "all" = "all") {
  const query = status === "all" ? "" : `?status=${encodeURIComponent(status)}`;
  return useQuery({
    queryKey: quotationKeys.list(status),
    queryFn: () =>
      apiFetch<QuotationListResponse>(`/api/v1/quotations${query}`),
    retry: false,
  });
}

export function useQuotationSummaryQuery() {
  return useQuery({
    queryKey: quotationKeys.summary,
    queryFn: () => apiFetch<QuotationSummary>("/api/v1/quotations/summary"),
    retry: false,
  });
}

export function useQuotationDetailQuery(id: string, enabled = true) {
  return useQuery({
    queryKey: quotationKeys.detail(id),
    queryFn: () => apiFetch<Quotation>(`/api/v1/quotations/${id}`),
    enabled: enabled && id !== "",
    retry: false,
  });
}

export function useQuotationDealOptionsQuery(enabled = true) {
  return useQuery({
    queryKey: quotationKeys.deals,
    queryFn: () => apiFetch<{ items: DealOption[] }>("/api/v1/deals"),
    enabled,
    retry: false,
  });
}

function invalidateQuotations(queryClient: ReturnType<typeof useQueryClient>) {
  void queryClient.invalidateQueries({ queryKey: quotationKeys.all });
}

export function useCreateQuotationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: QuotationCreatePayload) =>
      apiFetch<Quotation>("/api/v1/quotations", {
        method: "POST",
        body: payload,
      }),
    onSuccess: (created) => {
      queryClient.setQueryData(quotationKeys.detail(created.id), created);
      invalidateQuotations(queryClient);
    },
  });
}

export function useUpdateQuotationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; payload: QuotationUpdatePayload }) =>
      apiFetch<Quotation>(`/api/v1/quotations/${vars.id}`, {
        method: "PATCH",
        body: vars.payload,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(quotationKeys.detail(updated.id), updated);
      invalidateQuotations(queryClient);
    },
  });
}

export function useUpdateQuotationStatusMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (vars: { id: string; payload: QuotationStatusPayload }) =>
      apiFetch<Quotation>(`/api/v1/quotations/${vars.id}/status`, {
        method: "POST",
        body: vars.payload,
      }),
    onSuccess: (updated) => {
      queryClient.setQueryData(quotationKeys.detail(updated.id), updated);
      invalidateQuotations(queryClient);
      void queryClient.invalidateQueries({ queryKey: ["activities"] });
    },
  });
}

export function useDeleteQuotationMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`/api/v1/quotations/${id}`, { method: "DELETE" }),
    onSuccess: () => invalidateQuotations(queryClient),
  });
}

export async function downloadQuotationPdf(
  quotation: Pick<Quotation, "id" | "quote_number">,
): Promise<void> {
  const token = useAuthStore.getState().token;
  const headers = new Headers();
  if (token) headers.set("Authorization", `Bearer ${token}`);
  const response = await fetch(
    `${API_BASE_URL}/api/v1/quotations/${quotation.id}/pdf`,
    { headers },
  );
  if (!response.ok) {
    let detail = `Download failed (${response.status})`;
    try {
      const payload = (await response.json()) as { detail?: string };
      if (payload.detail) detail = payload.detail;
    } catch {
      // Keep fallback error text.
    }
    throw new ApiError(response.status, detail);
  }
  const blob = await response.blob();
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${quotation.quote_number}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
