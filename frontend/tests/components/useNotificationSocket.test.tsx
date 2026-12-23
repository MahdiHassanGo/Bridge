import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { useNotificationSocket } from "@/features/notifications/useNotificationSocket";
import { useAuthStore } from "@/stores/auth-store";
import { useToastStore } from "@/stores/toast-store";

type Handler = (...args: unknown[]) => void;

const handlers = new Map<string, Set<Handler>>();
const mockSocket = {
  connected: false,
  auth: {} as Record<string, unknown>,
  on: vi.fn((event: string, fn: Handler) => {
    if (!handlers.has(event)) handlers.set(event, new Set());
    handlers.get(event)!.add(fn);
  }),
  off: vi.fn((event: string, fn: Handler) => {
    handlers.get(event)?.delete(fn);
  }),
  connect: vi.fn(() => {
    mockSocket.connected = true;
    handlers.get("connect")?.forEach((fn) => fn());
  }),
  disconnect: vi.fn(() => {
    mockSocket.connected = false;
  }),
};

function emit(event: string, payload?: unknown) {
  handlers.get(event)?.forEach((fn) => fn(payload));
}

vi.mock("@/lib/socket", () => ({
  getNotificationSocket: (token: string) => {
    mockSocket.auth = { token };
    return mockSocket;
  },
  disconnectNotificationSocket: () => mockSocket.disconnect(),
}));

function Consumer() {
  useNotificationSocket();
  return null;
}

describe("useNotificationSocket singleton subscription", () => {
  beforeEach(() => {
    handlers.clear();
    mockSocket.connected = false;
    mockSocket.on.mockClear();
    mockSocket.off.mockClear();
    mockSocket.connect.mockClear();
    mockSocket.disconnect.mockClear();
    useToastStore.getState().clear();
    useAuthStore.setState({
      token: "token-user-a",
      hasHydrated: true,
      user: null,
    });
  });

  it("fires only one toast and increments unread once when mounted in two components", () => {
    const client = new QueryClient();
    client.setQueryData(["notifications", "unread-count"], { unread_count: 1 });

    const view = render(
      <QueryClientProvider client={client}>
        <Consumer />
        <Consumer />
      </QueryClientProvider>,
    );

    act(() => {
      emit("notification:new", {
        id: "n-1",
        title: "New lead assigned: Dhaka Tower",
      });
    });

    expect(handlers.get("notification:new")?.size).toBe(1);
    expect(useToastStore.getState().toasts).toHaveLength(1);
    expect(client.getQueryData(["notifications", "unread-count"])).toEqual({
      unread_count: 2,
    });

    view.unmount();
    expect(mockSocket.disconnect).toHaveBeenCalledTimes(1);
  });

  it("reconnects and clears cached notifications when switching accounts directly", () => {
    const client = new QueryClient();
    client.setQueryData(["notifications", "unread-count"], { unread_count: 5 });

    render(
      <QueryClientProvider client={client}>
        <Consumer />
      </QueryClientProvider>,
    );

    expect(mockSocket.auth).toEqual({ token: "token-user-a" });
    mockSocket.connect.mockClear();
    mockSocket.disconnect.mockClear();

    act(() => {
      useAuthStore.setState({ token: "token-user-b" });
    });

    expect(mockSocket.disconnect).toHaveBeenCalledTimes(1);
    expect(mockSocket.connect).toHaveBeenCalledTimes(1);
    expect(mockSocket.auth).toEqual({ token: "token-user-b" });
    expect(
      client.getQueryData(["notifications", "unread-count"]),
    ).toBeUndefined();
  });
});
