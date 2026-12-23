"use client";

import Link from "next/link";
import { useState } from "react";
import { Bell, Check, CheckCheck, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  useDeleteNotificationMutation,
  useMarkAllReadMutation,
  useMarkReadMutation,
  useNotificationsQuery,
} from "@/features/notifications/api";
import {
  NOTIFICATION_TYPES,
  formatRelativeTime,
  notificationTypeLabel,
  notificationTypeTone,
  safeLinkPath,
} from "@/features/notifications/format";
import { useNotificationSocket } from "@/features/notifications/useNotificationSocket";
import { toast } from "@/stores/toast-store";

export function NotificationsCenter() {
  const { connected } = useNotificationSocket();
  const [unreadOnly, setUnreadOnly] = useState(false);
  const [typeFilter, setTypeFilter] = useState("");
  const [cursor, setCursor] = useState<string | undefined>(undefined);

  const listQuery = useNotificationsQuery({
    unread_only: unreadOnly,
    type: typeFilter || undefined,
    cursor,
    limit: 20,
  });
  const markRead = useMarkReadMutation();
  const markAllRead = useMarkAllReadMutation();
  const deleteMutation = useDeleteNotificationMutation();

  const items = listQuery.data?.items ?? [];
  const unreadCount = listQuery.data?.unread_count ?? 0;
  const readCount = items.filter((item) => item.read_at !== null).length;

  async function handleMarkAll() {
    try {
      const res = await markAllRead.mutateAsync();
      toast.success(
        res.updated_count > 0
          ? `Marked ${res.updated_count} notifications as read.`
          : "All notifications are already read.",
      );
    } catch {
      toast.error("Could not mark notifications as read.");
    }
  }

  async function handleDelete(id: string) {
    try {
      await deleteMutation.mutateAsync(id);
      toast.success("Notification removed.");
    } catch {
      toast.error("Could not delete notification.");
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
        <div className="flex flex-col gap-1">
          <div className="flex items-center gap-2.5">
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
              Notifications
            </h1>
            <Badge tone={connected ? "success" : "neutral"}>
              {connected ? "Live" : "Offline"}
            </Badge>
          </div>
          <p className="text-sm text-slate-600">
            Real-time assignments, deal updates, and task alerts via Socket.IO
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Status
            <select
              aria-label="Status"
              value={unreadOnly ? "unread" : "all"}
              onChange={(event) => {
                setCursor(undefined);
                setUnreadOnly(event.target.value === "unread");
              }}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700"
            >
              <option value="all">All</option>
              <option value="unread">Unread only</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-xs font-medium text-slate-600">
            Type
            <select
              aria-label="Type"
              value={typeFilter}
              onChange={(event) => {
                setCursor(undefined);
                setTypeFilter(event.target.value);
              }}
              className="h-9 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700"
            >
              <option value="">All types</option>
              {NOTIFICATION_TYPES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </label>

          <div className="flex flex-col gap-1">
            <span className="select-none text-xs font-medium text-transparent">
              Action
            </span>
            <Button
              type="button"
              variant="secondary"
              disabled={unreadCount === 0}
              isLoading={markAllRead.isPending}
              onClick={() => void handleMarkAll()}
              className="h-9 px-3.5 text-sm"
            >
              <CheckCheck className="h-4 w-4" strokeWidth={1.75} />
              <span>Mark all read</span>
            </Button>
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Card>
          <p className="text-xs font-medium text-slate-500">Unread</p>
          <p className="mt-2 text-3xl font-medium tabular-nums text-blue-700">
            {unreadCount}
          </p>
          <p className="mt-1 text-xs text-slate-500">Waiting for review</p>
        </Card>

        <Card>
          <p className="text-xs font-medium text-slate-500">Loaded items</p>
          <p className="mt-2 text-3xl font-medium tabular-nums text-slate-900">
            {items.length}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {readCount} read in view
          </p>
        </Card>

        <Card>
          <p className="text-xs font-medium text-slate-500">Delivery</p>
          <p className="mt-2 text-xl font-medium text-slate-900">
            {connected ? "Connected" : "Reconnecting"}
          </p>
          <p className="mt-1 text-xs text-slate-500">Socket.IO live stream</p>
        </Card>

        <Card>
          <p className="text-xs font-medium text-slate-500">Persistence</p>
          <p className="mt-2 text-xl font-medium text-slate-900">PostgreSQL</p>
          <p className="mt-1 text-xs text-slate-500">
            Saved while you are offline
          </p>
        </Card>
      </div>

      <Card>
        <div className="mb-4">
          <h2 className="text-base font-medium text-slate-900">Inbox</h2>
          <p className="text-xs text-slate-500">Newest notifications first</p>
        </div>

        {listQuery.isLoading ? (
          <p className="py-10 text-center text-sm text-slate-500">
            Loading notifications...
          </p>
        ) : listQuery.isError ? (
          <p role="alert" className="py-10 text-center text-sm text-red-700">
            Could not load notifications right now. Please try again.
          </p>
        ) : items.length === 0 ? (
          <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-slate-200 py-12 text-center">
            <Bell className="h-5 w-5 text-slate-400" strokeWidth={1.75} />
            <p className="text-sm text-slate-500">
              {unreadOnly
                ? "No unread notifications."
                : "No notifications yet."}
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((item) => {
              const isUnread = item.read_at === null;
              const href = safeLinkPath(item.link_path);
              const handleMarkOne = () => {
                markRead.mutate(item.id, {
                  onError: () =>
                    toast.error("Could not mark notification as read."),
                });
              };
              return (
                <li
                  key={item.id}
                  className={`flex items-start justify-between gap-4 rounded-lg px-2 py-4 transition-colors ${
                    isUnread ? "bg-blue-50/35" : "bg-white"
                  }`}
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      {isUnread ? (
                        <span
                          className="h-2 w-2 rounded-full bg-blue-700"
                          aria-label="Unread"
                        />
                      ) : null}
                      <Badge tone={notificationTypeTone(item.type)}>
                        {notificationTypeLabel(item.type)}
                      </Badge>
                      <span className="font-mono text-xs tabular-nums text-slate-500">
                        {formatRelativeTime(item.created_at)}
                      </span>
                    </div>

                    <p className="mt-1.5 text-sm font-medium text-slate-900">
                      {href ? (
                        <Link
                          href={href}
                          onClick={() => {
                            if (isUnread) handleMarkOne();
                          }}
                          className="hover:text-blue-700 hover:underline"
                        >
                          {item.title}
                        </Link>
                      ) : (
                        item.title
                      )}
                    </p>

                    {item.body ? (
                      <p className="mt-1 text-sm text-slate-600">{item.body}</p>
                    ) : null}

                    {item.actor ? (
                      <p className="mt-1.5 text-xs text-slate-500">
                        Triggered by {item.actor.full_name}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 items-center gap-1">
                    {isUnread ? (
                      <button
                        type="button"
                        onClick={handleMarkOne}
                        className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-blue-700"
                        aria-label="Mark as read"
                      >
                        <Check className="h-4 w-4" strokeWidth={1.75} />
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => void handleDelete(item.id)}
                      className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-red-600"
                      aria-label="Delete notification"
                    >
                      <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}

        {listQuery.data?.next_cursor || cursor ? (
          <div className="mt-4 flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
            {cursor ? (
              <Button
                variant="secondary"
                onClick={() => setCursor(undefined)}
                className="h-8 px-3 text-xs"
              >
                Back to latest
              </Button>
            ) : null}
            {listQuery.data?.next_cursor ? (
              <Button
                variant="secondary"
                onClick={() => setCursor(listQuery.data?.next_cursor ?? undefined)}
                className="h-8 px-3 text-xs"
              >
                Load older
              </Button>
            ) : null}
          </div>
        ) : null}
      </Card>
    </div>
  );
}
