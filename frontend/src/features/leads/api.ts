import {
  type InfiniteData,
  keepPreviousData,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type { User } from "@/types/auth";
import type {
  DuplicateMatch,
  Lead,
  LeadCreateRequest,
  LeadFilters,
  LeadListResponse,
  LeadSource,
  LeadUpdateRequest,
} from "@/types/leads";

const LEADS_PATH = "/api/v1/leads";
const PAGE_SIZE = 20;

function buildQuery(params: Record<string, string | number | null | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== null && value !== undefined && value !== "") {
      search.set(key, String(value));
    }
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export function useLeadsQuery(filters: LeadFilters) {
  return useInfiniteQuery({
    queryKey: ["leads", "list", filters],
    queryFn: ({ pageParam }) =>
      apiFetch<LeadListResponse>(
        `${LEADS_PATH}${buildQuery({
          q: filters.q.trim(),
          status: filters.status,
          source_id: filters.source_id,
          owner_id: filters.owner_id,
          cursor: pageParam,
          limit: PAGE_SIZE,
        })}`,
      ),
    initialPageParam: null as string | null,
    getNextPageParam: (lastPage) => lastPage.next_cursor,
    placeholderData: keepPreviousData,
  });
}

export function useLeadQuery(leadId: string) {
  return useQuery({
    queryKey: ["leads", "detail", leadId],
    queryFn: () => apiFetch<Lead>(`${LEADS_PATH}/${leadId}`),
    retry: false,
  });
}

export function useLeadSourcesQuery() {
  return useQuery({
    queryKey: ["leads", "sources"],
    queryFn: () => apiFetch<LeadSource[]>(`${LEADS_PATH}/sources`),
    staleTime: 5 * 60_000,
  });
}

export function useAssignableUsersQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["auth", "users"],
    queryFn: () => apiFetch<User[]>("/api/v1/auth/users"),
    enabled,
  });
}

export function useDuplicatesQuery(phone: string, email: string) {
  return useQuery({
    queryKey: ["contacts", "duplicates", phone, email],
    queryFn: () =>
      apiFetch<DuplicateMatch[]>(
        `/api/v1/contacts/duplicates${buildQuery({ phone, email })}`,
      ),
    enabled: phone !== "" || email !== "",
    retry: false,
  });
}

export function useCreateLeadMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: LeadCreateRequest) =>
      apiFetch<Lead>(LEADS_PATH, { method: "POST", body: payload }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["leads", "list"] });
      void queryClient.invalidateQueries({ queryKey: ["pipeline"] });
    },
  });
}

export function useUpdateLeadMutation(leadId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: LeadUpdateRequest) =>
      apiFetch<Lead>(`${LEADS_PATH}/${leadId}`, {
        method: "PATCH",
        body: payload,
      }),
    onSuccess: (lead) => {
      queryClient.setQueryData(["leads", "detail", leadId], lead);
      void queryClient.invalidateQueries({ queryKey: ["leads", "list"] });
      void queryClient.invalidateQueries({ queryKey: ["pipeline"] });
    },
  });
}

export function useAssignLeadMutation(leadId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: { owner_id: string; version: number }) =>
      apiFetch<Lead>(`${LEADS_PATH}/${leadId}/assign`, {
        method: "POST",
        body: payload,
      }),
    onSuccess: (lead) => {
      queryClient.setQueryData(["leads", "detail", leadId], lead);
      void queryClient.invalidateQueries({ queryKey: ["leads", "list"] });
      void queryClient.invalidateQueries({ queryKey: ["pipeline"] });
    },
  });
}

export function useDeleteLeadMutation(leadId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiFetch<void>(`${LEADS_PATH}/${leadId}`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.removeQueries({ queryKey: ["leads", "detail", leadId] });
      // Drop the lead from every cached list page now, so it never flashes back on screen
      // while the list refetches.
      queryClient.setQueriesData<InfiniteData<LeadListResponse>>(
        { queryKey: ["leads", "list"] },
        (cached) =>
          cached && {
            ...cached,
            pages: cached.pages.map((page) => ({
              ...page,
              items: page.items.filter((lead) => lead.id !== leadId),
            })),
          },
      );
      void queryClient.invalidateQueries({ queryKey: ["leads", "list"] });
      void queryClient.invalidateQueries({ queryKey: ["pipeline"] });
    },
  });
}
