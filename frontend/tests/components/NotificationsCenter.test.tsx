import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationsCenter } from "@/features/notifications/components/NotificationsCenter";
import { useAuthStore } from "@/stores/auth-store";

vi.mock("@/lib/socket", () => ({
  getNotificationSocket: () => ({
    connected: true,
    on: vi.fn(),
    off: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
  }),
  disconnectNotificationSocket: vi.fn(),
}));

const SAMPLE_RESPONSE = {
  items: [
    {
      id: "n-1",
      recipient_id: "u-1",
      type: "lead.assigned",
      title: "Lead assigned: Enterprise CRM",
      body: "Manager assigned this lead to you.",
      link_path: "/leads/l-1",
      payload: { lead_id: "l-1" },
      actor: { id: "u-2", full_name: "Mahdi Hassan", email: "m@example.com" },
      read_at: null,
      created_at: "2026-12-22T10:00:00Z",
    },
  ],
  next_cursor: null,
  unread_count: 1,
};

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

describe("NotificationsCenter", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      token: "tok",
      hasHydrated: true,
      user: {
        id: "u-1",
        email: "rep@example.com",
        full_name: "Sales Rep",
        role: "sales_rep",
        team_id: null,
        is_active: true,
        created_at: "2026-12-19T00:00:00Z",
      },
    });
  });

  it("renders notifications, live badge, and refetches on unread filter", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockImplementation(
      async () =>
        new Response(JSON.stringify(SAMPLE_RESPONSE), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    );

    renderWithQuery(<NotificationsCenter />);

    expect(
      await screen.findByText("Lead assigned: Enterprise CRM"),
    ).toBeInTheDocument();
    expect(screen.getByText("Live")).toBeInTheDocument();
    expect(screen.getByText("Triggered by Mahdi Hassan")).toBeInTheDocument();

    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText("Status"), "unread");

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/v1/notifications?unread_only=true"),
        expect.anything(),
      );
    });
  });
});
