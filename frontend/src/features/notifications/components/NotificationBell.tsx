"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Bell, CheckCheck } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import {
  useMarkAllReadMutation,
  useMarkReadMutation,
  useNotificationsQuery,
  useUnreadCountQuery,
} from "@/features/notifications/api";
import {
  formatRelativeTime,
  notificationTypeLabel,
  notificationTypeTone,
  safeLinkPath,
} from "@/features/notifications/format";
import { useNotificationSocket } from "@/features/notifications/useNotificationSocket";
import { useAuthStore } from "@/stores/auth-store";
import { toast } from "@/stores/toast-store";

export function NotificationBell() {
  const token = useAuthStore((state) => state.token);
  const { connected } = useNotificationSocket();
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const countQuery = useUnreadCountQuery(Boolean(token));
  const listQuery = useNotificationsQuery({ limit: 8 }, Boolean(token) && open);
  const markRead = useMarkReadMutation();
  const markAllRead = useMarkAllReadMutation();

  const unreadCount = countQuery.data?.unread_count ?? 0;
  const items = listQuery.data?.items ?? [];

  useEffect(() => {
    if (!open) return;
    function handleClickOutside(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }
    function handleEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleClickOutside);
    document.addEventListener("keydown", handleEscape);
    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      document.removeEventListener("keydown", handleEscape);
    };
  }, [open]);

  if (!token) return null;

  async function handleMarkAll() {
    try {
      await markAllRead.mutateAsync();
      toast.success("All notifications marked as read.");
    } catch {
      toast.error("Could not mark notifications as read.");
    }
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-label={
          unreadCount > 0
            ? `Notifications (${unreadCount} unread)`
            : "Notifications"
        }
        aria-expanded={open}
        aria-haspopup="menu"
        className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
      >
        <Bell className="h-4 w-4" strokeWidth={1.75} />
        {unreadCount > 0 ? (
          <span className="absolute -right-1 -top-1 flex min-w-4 items-center justify-center rounded-full bg-blue-700 px-1 text-[10px] font-semibold leading-4 text-white tabular-nums">
            {unreadCount > 99 ? "99+" : unreadCount}
          </span>
        ) : null}
        <span
          className={`sr-only`}
        >
          {connected ? "Live connected" : "Reconnecting"}
        </span>
      </button>

      {open ? (
        <div
          role="menu"
          className="absolute right-0 z-50 mt-2 w-80 max-w-[calc(100vw-2rem)] overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg sm:w-96"
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-sm font-semibold text-slate-900">
                Notifications
              </span>
              <span
                className={`h-2 w-2 rounded-full ${
                  connected ? "bg-emerald-500" : "bg-slate-300"
                }`}
                title={connected ? "Live updates active" : "Offline / connecting"}
              />
            </div>
            {unreadCount > 0 ? (
              <button
                type="button"
                onClick={() => void handleMarkAll()}
                disabled={markAllRead.isPending}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline disabled:opacity-50"
              >
                <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.75} />
                Mark all read
              </button>
            ) : null}
          </div>

          <div className="max-h-96 overflow-y-auto">
            {listQuery.isLoading ? (
              <p className="py-8 text-center text-sm text-slate-500">
                Loading notifications...
              </p>
            ) : listQuery.isError ? (
              <p className="py-8 text-center text-sm text-red-700">
                Could not load notifications.
              </p>
            ) : items.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                You are all caught up.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100">
                {items.map((item) => {
                  const isUnread = item.read_at === null;
                  const href = safeLinkPath(item.link_path);
                  const handleRead = () => {
                    if (isUnread) {
                      markRead.mutate(item.id, {
                        onError: () =>
                          toast.error("Could not mark notification as read."),
                      });
                    }
                  };
                  const content = (
                    <div
                      className={`flex flex-col gap-1 px-4 py-3 text-left transition-colors hover:bg-slate-50 ${
                        isUnread ? "bg-blue-50/40" : "bg-white"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <Badge tone={notificationTypeTone(item.type)}>
                          {notificationTypeLabel(item.type)}
                        </Badge>
                        <span className="font-mono text-[11px] tabular-nums text-slate-500">
                          {formatRelativeTime(item.created_at)}
                        </span>
                      </div>
                      <p className="text-sm font-medium text-slate-900">
                        {item.title}
                      </p>
                      {item.body ? (
                        <p className="line-clamp-2 text-xs text-slate-600">
                          {item.body}
                        </p>
                      ) : null}
                    </div>
                  );

                  return (
                    <li key={item.id} role="none">
                      {href ? (
                        <Link
                          role="menuitem"
                          href={href}
                          onClick={() => {
                            handleRead();
                            setOpen(false);
                          }}
                          className="block"
                        >
                          {content}
                        </Link>
                      ) : (
                        <button
                          role="menuitem"
                          type="button"
                          onClick={handleRead}
                          className="block w-full"
                        >
                          {content}
                        </button>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          <div className="border-t border-slate-200 bg-slate-50 px-4 py-2.5 text-center">
            <Link
              href="/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-medium text-blue-700 hover:underline"
            >
              View all notifications
            </Link>
          </div>
        </div>
      ) : null}
    </div>
  );
}
