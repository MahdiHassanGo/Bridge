import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AnalyticsDashboard } from "@/features/analytics/components/AnalyticsDashboard";
import { useAuthStore } from "@/stores/auth-store";

const SAMPLE_DASHBOARD = {
  period: "90d",
  generated_at: "2026-12-19T09:00:00Z",
  pipeline_ready: false,
  kpis: {
    total_leads: 10,
    new_leads: 3,
    contacted_leads: 2,
    qualified_leads: 3,
    unqualified_leads: 0,
    converted_leads: 2,
    hot_leads: 4,
    active_contacts: 8,
    conversion_rate: 20.0,
    pipeline_budget_bdt: "8000000.00",
  },
  by_status: [
    { status: "new", count: 3 },
    { status: "contacted", count: 2 },
    { status: "qualified", count: 3 },
    { status: "unqualified", count: 0 },
    { status: "converted", count: 2 },
  ],
  by_score_band: [
    { band: "hot", count: 4 },
    { band: "warm", count: 3 },
    { band: "cold", count: 0 },
    { band: "unscored", count: 3 },
  ],
  by_source: [
    {
      source_id: 1,
      source_label: "WhatsApp",
      total_leads: 6,
      converted_leads: 2,
      conversion_rate: 33.3,
      budget_bdt: "5000000.00",
    },
  ],
  by_rep: [
    {
      user_id: "u1",
      full_name: "Nafis Karim",
      team_name: "Dhaka North Sales",
      total_leads: 10,
      qualified_leads: 3,
      converted_leads: 2,
      conversion_rate: 20.0,
      budget_bdt: "8000000.00",
    },
  ],
  by_team: [
    {
      team_id: "t1",
      team_name: "Dhaka North Sales",
      total_leads: 10,
      converted_leads: 2,
      conversion_rate: 20.0,
      budget_bdt: "8000000.00",
    },
  ],
  trend: [
    { day: "2026-12-18", leads_created: 4, leads_converted: 1 },
    { day: "2026-12-19", leads_created: 6, leads_converted: 1 },
  ],
};

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

describe("AnalyticsDashboard", () => {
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

  it("renders KPIs, breakdowns, and refetches when period changes", async () => {
    const fetchMock = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(async (input) => {
        const url = String(input);
        if (url.includes("/api/v1/leads/sources")) {
          return new Response(
            JSON.stringify([
              { id: 1, code: "whatsapp", label: "WhatsApp", is_active: true },
            ]),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }
        return new Response(JSON.stringify(SAMPLE_DASHBOARD), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      });

    renderWithQuery(<AnalyticsDashboard />);

    expect(screen.getByText("All teams")).toBeInTheDocument();
    expect((await screen.findAllByText("BDT 80,00,000")).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("WhatsApp").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText("Monthly leads by source")).toBeInTheDocument();
    const user = userEvent.setup();
    await user.click(screen.getByRole("tab", { name: "Detailed Reports" }));
    expect(screen.getByText("Nafis Karim")).toBeInTheDocument();
    expect(screen.getByText(/Deal and closed revenue metrics are not included/i)).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Period"), "7d");

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledWith(
        expect.stringContaining("/api/v1/analytics/dashboard?period=7d"),
        expect.anything(),
      );
    });
  });
});
