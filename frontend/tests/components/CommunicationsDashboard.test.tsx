import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { CommunicationsDashboard } from "@/features/communications/components/CommunicationsDashboard";
import { useAuthStore } from "@/stores/auth-store";

const SAMPLE_SUMMARY = {
  total_activities: 4,
  last_7_days: 3,
  calls_count: 2,
  meetings_count: 1,
  emails_count: 0,
  messaging_count: 1,
  notes_count: 0,
  by_type: [
    { type: "call", count: 2 },
    { type: "meeting", count: 1 },
    { type: "email", count: 0 },
    { type: "whatsapp", count: 1 },
    { type: "messenger", count: 0 },
    { type: "sms", count: 0 },
    { type: "note", count: 0 },
    { type: "system", count: 0 },
  ],
};

const SAMPLE_LIST = {
  items: [
    {
      id: "act-1",
      type: "call",
      direction: "outbound",
      subject: "Pricing follow-up call",
      body: "Discussed annual plan discount.",
      outcome: "interested",
      duration_seconds: 300,
      occurred_at: "2026-12-19T10:00:00Z",
      contact_id: "c-1",
      lead_id: "l-1",
      deal_id: null,
      task_id: null,
      conversation_import_id: null,
      metadata: {},
      author: { id: "u-1", full_name: "Nafis Karim", email: "nafis@example.com" },
      lead: { id: "l-1", title: "Enterprise CRM Deal", status: "qualified" },
      contact: {
        id: "c-1",
        full_name: "Rahim Uddin",
        primary_phone_e164: "+8801711111111",
        primary_email: "rahim@example.com",
      },
      created_at: "2026-12-19T10:00:00Z",
      updated_at: "2026-12-19T10:00:00Z",
    },
  ],
  next_cursor: null,
};

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

describe("CommunicationsDashboard", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      token: "tok",
      hasHydrated: true,
      user: {
        id: "admin-1",
        email: "admin@example.com",
        full_name: "Demo Admin",
        role: "admin",
        team_id: null,
        is_active: true,
        created_at: "2026-12-19T00:00:00Z",
      },
    });
  });

  it("renders KPIs, timeline entries, and refetches when channel filter changes", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes("/api/v1/activities/summary")) {
          return new Response(JSON.stringify(SAMPLE_SUMMARY), {
            status: 200,
            headers: { "Content-Type": "application/json" },
          });
        }
        return new Response(JSON.stringify(SAMPLE_LIST), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      });

    renderWithQuery(<CommunicationsDashboard />);

    expect(screen.getByText("All teams")).toBeInTheDocument();
    expect(await screen.findByText("Pricing follow-up call")).toBeInTheDocument();
    expect(screen.getByText("Discussed annual plan discount.")).toBeInTheDocument();
    expect(screen.getByText("3 in last 7 days")).toBeInTheDocument();
    expect(screen.getByText("Enterprise CRM Deal")).toBeInTheDocument();
    expect(screen.getByText("5m")).toBeInTheDocument();

    const user = userEvent.setup();
    await user.selectOptions(screen.getByLabelText("Channel"), "call");

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/v1/activities?type=call"),
        expect.anything(),
      );
    });
  });
});
