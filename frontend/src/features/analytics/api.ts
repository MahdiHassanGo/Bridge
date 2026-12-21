import { useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type {
  AnalyticsDashboardResponse,
  AnalyticsFilters,
} from "@/types/analytics";

export function useAnalyticsDashboardQuery(filters: AnalyticsFilters) {
  const search = new URLSearchParams({ period: filters.period });
  if (filters.source_id) {
    search.set("source_id", filters.source_id);
  }

  return useQuery({
    queryKey: ["analytics", "dashboard", filters],
    queryFn: () =>
      apiFetch<AnalyticsDashboardResponse>(
        `/api/v1/analytics/dashboard?${search.toString()}`,
      ),
  });
}
