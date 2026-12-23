"use client";

import { useEffect, useState } from "react";
import { useQueryClient, type QueryClient } from "@tanstack/react-query";
import { notificationKeys } from "@/features/notifications/api";
import {
  disconnectNotificationSocket,
  getNotificationSocket,
} from "@/lib/socket";
import { useAuthStore } from "@/stores/auth-store";
import { toast } from "@/stores/toast-store";
import type {
  NotificationItem,
  UnreadCountResponse,
} from "@/types/notifications";

type ConnectionListener = (connected: boolean) => void;

/**
 * Shared singleton subscription manager so mounting multiple consumers
 * (e.g. Topbar NotificationBell + /notifications page) attaches Socket.IO
 * listeners once instead of firing duplicate toasts and double-counting badges.
 */
let lastAuthenticatedToken: string | null = null;
let activeQueryClient: QueryClient | null = null;
let boundSocket: ReturnType<typeof getNotificationSocket> | null = null;
let isConnected = false;
let hasConnectedOnce = false;
const listeners = new Set<ConnectionListener>();

function notifyListeners(next: boolean) {
  isConnected = next;
  for (const listener of listeners) {
    listener(next);
  }
}

function handleConnect() {
  notifyListeners(true);
  if (hasConnectedOnce && activeQueryClient) {
    void activeQueryClient.invalidateQueries({
      queryKey: notificationKeys.all,
    });
  }
  hasConnectedOnce = true;
}

function handleDisconnect() {
  notifyListeners(false);
}

function handleConnectError() {
  notifyListeners(false);
}

function handleNewNotification(item: NotificationItem) {
  if (activeQueryClient) {
    activeQueryClient.setQueryData<UnreadCountResponse>(
      notificationKeys.unreadCount,
      (prev) => ({ unread_count: (prev?.unread_count ?? 0) + 1 }),
    );
    void activeQueryClient.invalidateQueries({
      queryKey: notificationKeys.all,
    });
  }
  toast.info(item.title);
}

function teardownSocket() {
  if (!boundSocket) {
    return;
  }
  boundSocket.off("connect", handleConnect);
  boundSocket.off("disconnect", handleDisconnect);
  boundSocket.off("connect_error", handleConnectError);
  boundSocket.off("notification:new", handleNewNotification);
  boundSocket = null;
  disconnectNotificationSocket();
  hasConnectedOnce = false;
  notifyListeners(false);
}

function syncSocket(token: string | null, queryClient: QueryClient) {
  if (!token) {
    if (lastAuthenticatedToken !== null) {
      queryClient.removeQueries({ queryKey: notificationKeys.all });
      lastAuthenticatedToken = null;
    }
    teardownSocket();
    activeQueryClient = queryClient;
    return;
  }

  // Account switched directly without signing out: disconnect the old room and drop cached rows.
  if (lastAuthenticatedToken && lastAuthenticatedToken !== token) {
    queryClient.removeQueries({ queryKey: notificationKeys.all });
    teardownSocket();
  }

  activeQueryClient = queryClient;
  lastAuthenticatedToken = token;

  const socket = getNotificationSocket(token);
  if (boundSocket !== socket) {
    if (boundSocket) {
      boundSocket.off("connect", handleConnect);
      boundSocket.off("disconnect", handleDisconnect);
      boundSocket.off("connect_error", handleConnectError);
      boundSocket.off("notification:new", handleNewNotification);
    }
    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("connect_error", handleConnectError);
    socket.on("notification:new", handleNewNotification);
    boundSocket = socket;
  }

  if (!socket.connected) {
    socket.connect();
  } else {
    notifyListeners(true);
  }
}

export function useNotificationSocket() {
  const token = useAuthStore((state) => state.token);
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(isConnected);

  useEffect(() => {
    listeners.add(setConnected);
    syncSocket(token, queryClient);
    setConnected(isConnected);

    return () => {
      listeners.delete(setConnected);
      if (listeners.size === 0) {
        teardownSocket();
      }
    };
  }, [token, queryClient]);

  return { connected };
}
