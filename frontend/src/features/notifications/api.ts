import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import type {
  MarkAllReadResponse,
  NotificationFilters,
  NotificationItem,
  NotificationListResponse,
  UnreadCountResponse,
} from "@/types/notifications";

export const notificationKeys = {
  all: ["notifications"] as const,
  list: (filters: NotificationFilters) =>
    ["notifications", "list", filters] as const,
  unreadCount: ["notifications", "unread-count"] as const,
};

function toQuery(filters: NotificationFilters): string {
  const params = new URLSearchParams();
  if (filters.unread_only) params.set("unread_only", "true");
  if (filters.type) params.set("type", filters.type);
  if (filters.cursor) params.set("cursor", filters.cursor);
  if (filters.limit) params.set("limit", String(filters.limit));
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function useNotificationsQuery(
  filters: NotificationFilters = {},
  enabled = true,
) {
  return useQuery({
    queryKey: notificationKeys.list(filters),
    queryFn: () =>
      apiFetch<NotificationListResponse>(
        `/api/v1/notifications${toQuery(filters)}`,
      ),
    enabled,
  });
}

export function useUnreadCountQuery(enabled = true) {
  return useQuery({
    queryKey: notificationKeys.unreadCount,
    queryFn: () =>
      apiFetch<UnreadCountResponse>("/api/v1/notifications/unread-count"),
    enabled,
  });
}

export function useMarkReadMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<NotificationItem>(`/api/v1/notifications/${id}/read`, {
        method: "POST",
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });
}

export function useMarkAllReadMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiFetch<MarkAllReadResponse>("/api/v1/notifications/read-all", {
        method: "POST",
      }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });
}

export function useDeleteNotificationMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`/api/v1/notifications/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      void client.invalidateQueries({ queryKey: notificationKeys.all });
    },
  });
}
