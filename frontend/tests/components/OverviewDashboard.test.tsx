import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { OverviewDashboard } from "@/features/overview/components/OverviewDashboard";
import { useAuthStore } from "@/stores/auth-store";
import type { AnalyticsDashboardResponse } from "@/types/analytics";
import type { PipelineBoardResponse } from "@/types/pipeline";
import type { ActivityListResponse, ActivitySummary } from "@/types/activities";
import type { Dashboard as LostDealsDashboard } from "@/features/lost-deals/api";

const mocks = vi.hoisted(() => ({
  useAnalyticsDashboardQuery: vi.fn(),
  usePipelineBoard: vi.fn(),
  useReport: vi.fn(),
  useActivitySummaryQuery: vi.fn(),
  useActivitiesQuery: vi.fn(),
  refetchAnalytics: vi.fn(),
  refetchPipeline: vi.fn(),
  refetchOutcomes: vi.fn(),
  refetchSummary: vi.fn(),
  refetchActivities: vi.fn(),
}));

vi.mock("@/features/analytics/api", () => ({
  useAnalyticsDashboardQuery: mocks.useAnalyticsDashboardQuery,
}));

vi.mock("@/features/pipeline/api", () => ({
  usePipelineBoard: mocks.usePipelineBoard,
}));

vi.mock("@/features/lost-deals/api", () => ({
  useReport: mocks.useReport,
}));

vi.mock("@/features/communications/api", () => ({
  useActivitySummaryQuery: mocks.useActivitySummaryQuery,
  useActivitiesQuery: mocks.useActivitiesQuery,
}));

// jsdom has no ResizeObserver (required by Recharts ResponsiveContainer).
vi.stubGlobal(
  "ResizeObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

const ANALYTICS: AnalyticsDashboardResponse = {
  period: "30d",
  generated_at: "2026-12-21T06:00:00Z",
  pipeline_ready: true,
  kpis: {
    total_leads: 42,
    new_leads: 14,
    contacted_leads: 12,
    qualified_leads: 9,
    unqualified_leads: 2,
    converted_leads: 5,
    hot_leads: 8,
    active_contacts: 38,
    conversion_rate: 11.9,
    pipeline_budget_bdt: "950000",
  },
  by_status: [],
  by_score_band: [],
  by_source: [
    {
      source_id: 1,
      source_label: "WhatsApp",
      total_leads: 18,
      converted_leads: 3,
      conversion_rate: 16.7,
      budget_bdt: "400000",
    },
    {
      source_id: 2,
      source_label: "Facebook",
      total_leads: 12,
      converted_leads: 1,
      conversion_rate: 8.3,
      budget_bdt: "300000",
    },
  ],
  by_rep: [],
  by_team: [],
  trend: [
    { day: "2026-12-19", leads_created: 4, leads_converted: 1 },
    { day: "2026-12-20", leads_created: 7, leads_converted: 2 },
  ],
};

const PIPELINE: PipelineBoardResponse = {
  pipeline: { id: "p1", name: "Default", is_default: true },
  owners: [],
  summary: {
    total_open_deals: 12,
    total_open_value_by_currency: { BDT: "650000", USD: "4500" },
    weighted_pipeline_value_by_currency: {},
    rotting_count: 2,
    won_count: 10,
    lost_count: 8,
  },
  stages: [
    {
      id: "s2",
      name: "Proposal",
      position: 2,
      stage_type: "open",
      win_probability: 60,
      rotting_days: 7,
      color: null,
      deal_count: 4,
      total_amount_by_currency: { USD: "4500" },
      weighted_amount_by_currency: {},
      deals: [],
      has_more: false,
      next_offset: null,
    },
    {
      id: "s1",
      name: "Qualified",
      position: 1,
      stage_type: "open",
      win_probability: 20,
      rotting_days: 7,
      color: null,
      deal_count: 8,
      total_amount_by_currency: { BDT: "650000" },
      weighted_amount_by_currency: {},
      deals: [],
      has_more: false,
      next_offset: null,
    },
  ],
};

const OUTCOMES: LostDealsDashboard = {
  summary: {
    count: 6,
    lost: 6,
    won: 9,
    rate: 40,
    amounts: { BDT: 300000 },
    averages: { BDT: 50000 },
    days: 12,
    top: ["Price"],
    teams: ["Dhaka Sales"],
    customers: 6,
    missing: 0,
    incomplete: 0,
  },
  previous: {
    count: 5,
    lost: 5,
    won: 5,
    rate: 50,
    amounts: { BDT: 250000 },
    averages: { BDT: 50000 },
    days: 14,
    top: ["Timing"],
    teams: ["Dhaka Sales"],
    customers: 5,
    missing: 0,
    incomplete: 0,
  },
  groups: {},
  unit: "day",
  trend: [],
  insights: [],
};

const SUMMARY: ActivitySummary = {
  total_activities: 245,
  last_7_days: 62,
  calls_count: 80,
  meetings_count: 25,
  emails_count: 40,
  messaging_count: 75,
  notes_count: 25,
  by_type: [],
};

const ACTIVITIES: ActivityListResponse = {
  next_cursor: null,
  items: [
    {
      id: "act-1",
      type: "call",
      direction: "outbound",
      subject: "Follow-up on annual retainer",
      body: null,
      outcome: "connected",
      duration_seconds: 180,
      occurred_at: "2026-12-21T09:30:00Z",
      contact_id: "c1",
      lead_id: "lead-1",
      deal_id: null,
      task_id: null,
      conversation_import_id: null,
      metadata: {},
      author: null,
      lead: { id: "lead-1", title: "Padma Foods", status: "qualified" },
      contact: null,
      created_at: "2026-12-21T09:30:00Z",
      updated_at: "2026-12-21T09:30:00Z",
    },
    {
      id: "act-2",
      type: "email",
      direction: "inbound",
      subject: "General inquiry",
      body: null,
      outcome: null,
      duration_seconds: null,
      occurred_at: "2026-12-20T08:00:00Z",
      contact_id: null,
      lead_id: null,
      deal_id: null,
      task_id: null,
      conversation_import_id: null,
      metadata: {},
      author: null,
      lead: null,
      contact: null,
      created_at: "2026-12-20T08:00:00Z",
      updated_at: "2026-12-20T08:00:00Z",
    },
  ],
};

function stubSuccess() {
  mocks.useAnalyticsDashboardQuery.mockReturnValue({
    data: ANALYTICS,
    isLoading: false,
    isError: false,
    refetch: mocks.refetchAnalytics,
  });
  mocks.usePipelineBoard.mockReturnValue({
    data: PIPELINE,
    isLoading: false,
    isError: false,
    refetch: mocks.refetchPipeline,
  });
  mocks.useReport.mockReturnValue({
    data: OUTCOMES,
    isLoading: false,
    isError: false,
    refetch: mocks.refetchOutcomes,
  });
  mocks.useActivitySummaryQuery.mockReturnValue({
    data: SUMMARY,
    isLoading: false,
    isError: false,
    refetch: mocks.refetchSummary,
  });
  mocks.useActivitiesQuery.mockReturnValue({
    data: ACTIVITIES,
    isLoading: false,
    isError: false,
    refetch: mocks.refetchActivities,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  useAuthStore.setState({
    token: "tok",
    user: {
      id: "u1",
      email: "admin@bridge.demo",
      full_name: "Demo Admin",
      role: "admin",
      is_active: true,
      team_id: null,
      created_at: "2026-12-01T00:00:00Z",
    },
    hasHydrated: true,
  });
  stubSuccess();
});

describe("OverviewDashboard", () => {
  it("renders sales metrics without developer integration clutter", () => {
    render(<OverviewDashboard />);

    expect(screen.getByRole("heading", { name: "Overview" })).toBeVisible();
    expect(screen.getByText("All teams")).toBeVisible();
    expect(screen.getByRole("button", { name: "30 days" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("link", { name: /View pipeline/i })).toHaveAttribute(
      "href",
      "/pipeline",
    );

    // Developer clutter removed
    expect(screen.queryByText("Module integration map")).toBeNull();
    expect(screen.queryByText("feature/sales-pipeline")).toBeNull();
    expect(screen.queryByText("Backend & database")).toBeNull();
    expect(screen.queryByText("Signed-in user")).toBeNull();

    // Honest KPI values
    const metrics = screen.getByRole("region", { name: "Key metrics" });
    expect(within(metrics).getByText("42")).toBeVisible();
    expect(within(metrics).getByText("12")).toBeVisible();
    expect(within(metrics).getByText("11.9%")).toBeVisible();
    expect(within(metrics).getByText("245")).toBeVisible();
    expect(within(metrics).getByText("All-time")).toBeVisible();
    expect(within(metrics).getByText("Snapshot")).toBeVisible();

    // Deal outcomes shows closed count + pp delta
    expect(screen.getByText("15")).toBeVisible();
    expect(screen.getByText(/\+10\.0 pp vs prior 30 days/)).toBeVisible();

    // Pipeline ordered by position with separate currencies
    const stageList = screen.getByRole("list", {
      name: "Open deals by pipeline stage",
    });
    const stageItems = within(stageList).getAllByRole("listitem");
    expect(stageItems[0]).toHaveTextContent("Qualified");
    expect(stageItems[0]).toHaveTextContent("৳650,000");
    expect(stageItems[1]).toHaveTextContent("Proposal");
    expect(stageItems[1]).toHaveTextContent("USD 4,500");

    // Top lead sources ranked with conversion rates
    const sourceList = screen.getByRole("list", { name: "Top lead sources" });
    expect(within(sourceList).getAllByRole("listitem")[0]).toHaveTextContent(
      "WhatsApp",
    );
    expect(within(sourceList).getAllByRole("listitem")[0]).toHaveTextContent(
      "16.7% conv.",
    );

    // Recent interactions link to lead when present, else /communications
    expect(
      screen.getByRole("link", { name: /Follow-up on annual retainer/i }),
    ).toHaveAttribute("href", "/leads/lead-1");
    expect(
      screen.getByRole("link", { name: /General inquiry/i }),
    ).toHaveAttribute("href", "/communications");
  });

  it("updates API periods and switches logged interactions to last 7 days", async () => {
    render(<OverviewDashboard />);
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "7 days" }));

    expect(mocks.useAnalyticsDashboardQuery).toHaveBeenLastCalledWith({
      period: "7d",
      source_id: "",
    });
    const metrics = screen.getByRole("region", { name: "Key metrics" });
    expect(within(metrics).getByText("62")).toBeVisible();
    expect(within(metrics).getByText("7 days")).toBeVisible();

    await user.click(screen.getByRole("button", { name: "90 days" }));
    expect(mocks.useAnalyticsDashboardQuery).toHaveBeenLastCalledWith({
      period: "90d",
      source_id: "",
    });
    expect(within(metrics).getByText("All-time")).toBeVisible();
  });

  it("shows honest loading, empty, and retry states", async () => {
    mocks.useAnalyticsDashboardQuery.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
      refetch: mocks.refetchAnalytics,
    });
    mocks.usePipelineBoard.mockReturnValue({
      data: { ...PIPELINE, stages: [], summary: { ...PIPELINE.summary, total_open_deals: 0 } },
      isLoading: false,
      isError: false,
      refetch: mocks.refetchPipeline,
    });
    mocks.useReport.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      refetch: mocks.refetchOutcomes,
    });
    mocks.useActivitiesQuery.mockReturnValue({
      data: { items: [], next_cursor: null },
      isLoading: false,
      isError: false,
      refetch: mocks.refetchActivities,
    });

    render(<OverviewDashboard />);
    expect(screen.getByLabelText("Loading lead intake chart")).toBeVisible();
    expect(screen.getByText("No open deals in the pipeline yet.")).toBeVisible();
    expect(screen.getByText("No interactions logged yet.")).toBeVisible();

    await userEvent.click(screen.getByRole("button", { name: "Retry" }));
    expect(mocks.refetchOutcomes).toHaveBeenCalledTimes(1);
  });
});
