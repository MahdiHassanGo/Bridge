"use client";

import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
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

export function useNotificationSocket() {
  const token = useAuthStore((state) => state.token);
  const queryClient = useQueryClient();
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    if (!token) {
      disconnectNotificationSocket();
      setConnected(false);
      return;
    }

    const socket = getNotificationSocket(token);

    function handleConnect() {
      setConnected(true);
    }

    function handleDisconnect() {
      setConnected(false);
    }

    function handleNewNotification(item: NotificationItem) {
      queryClient.setQueryData<UnreadCountResponse>(
        notificationKeys.unreadCount,
        (prev) => ({ unread_count: (prev?.unread_count ?? 0) + 1 }),
      );
      void queryClient.invalidateQueries({ queryKey: notificationKeys.all });
      toast.info(item.title);
    }

    socket.on("connect", handleConnect);
    socket.on("disconnect", handleDisconnect);
    socket.on("notification:new", handleNewNotification);

    if (!socket.connected) {
      socket.connect();
    } else {
      setConnected(true);
    }

    return () => {
      socket.off("connect", handleConnect);
      socket.off("disconnect", handleDisconnect);
      socket.off("notification:new", handleNewNotification);
    };
  }, [token, queryClient]);

  return { connected };
}
