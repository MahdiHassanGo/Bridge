import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PipelineBoard } from "@/features/pipeline/components/PipelineBoard";
import { useAuthStore } from "@/stores/auth-store";
import type { User } from "@/types/auth";
import type { PipelineBoardResponse } from "@/types/pipeline";

const deal1 = {
  id: "deal-1",
  lead_id: "lead-1",
  contact_id: "c-1",
  title: "Gulshan Apartment",
  customer: "Farhan Ahmed",
  company: "Apex Properties",
  owner_id: "u-1",
  owner: "Amina Rahman",
  team_id: "t-1",
  team: "Dhaka Sales",
  amount: "100000.00",
  currency: "BDT",
  expected_close_date: "2026-12-30",
  status: "open" as const,
  stage_id: "stage-new",
  stage: "New Lead",
  kanban_position: 1000,
  stage_entered_at: "2026-12-01T00:00:00Z",
  closed_at: null,
  created_at: "2026-12-01T00:00:00Z",
  version: 1,
  days_in_stage: 12,
  is_rotting: true,
  lost_reason_id: null,
  reason: null,
  lost_competitor: null,
  lost_note: null,
};

const mockBoard: PipelineBoardResponse = {
  pipeline: { id: "pipe-1", name: "Bangladesh Sales", is_default: true },
  owners: [
    { id: "u-1", full_name: "Amina Rahman" },
    { id: "u-2", full_name: "Tariq Islam" },
  ],
  summary: {
    total_open_deals: 3,
    total_open_value_by_currency: { BDT: "200000.00" },
    weighted_pipeline_value_by_currency: { BDT: "75000.00" },
    rotting_count: 1,
    won_count: 2,
    lost_count: 1,
  },
  stages: [
    {
      id: "stage-new",
      name: "New Lead",
      position: 0,
      stage_type: "open",
      win_probability: 5,
      rotting_days: 7,
      color: "#64748B",
      deal_count: 2,
      total_amount_by_currency: { BDT: "150000.00" },
      weighted_amount_by_currency: { BDT: "7500.00" },
      deals: [deal1],
      has_more: true,
      next_offset: 1,
    },
    {
      id: "stage-qualified",
      name: "Qualified",
      position: 2,
      stage_type: "open",
      win_probability: 35,
      rotting_days: 14,
      color: "#0D9488",
      deal_count: 1,
      total_amount_by_currency: { BDT: "50000.00" },
      weighted_amount_by_currency: { BDT: "17500.00" },
      deals: [
        {
          ...deal1,
          id: "deal-2",
          title: "ERP Retainer",
          customer: "Nusrat Jahan",
          company: "Delta Tech",
          amount: "50000.00",
          stage_id: "stage-qualified",
          stage: "Qualified",
          is_rotting: false,
          days_in_stage: 1,
          version: 2,
        },
      ],
      has_more: false,
      next_offset: null,
    },
    {
      id: "stage-won",
      name: "Won",
      position: 5,
      stage_type: "won",
      win_probability: 100,
      rotting_days: null,
      color: "#15803D",
      deal_count: 2,
      total_amount_by_currency: {},
      weighted_amount_by_currency: {},
      deals: [],
      has_more: false,
      next_offset: null,
    },
    {
      id: "stage-lost",
      name: "Lost",
      position: 6,
      stage_type: "lost",
      win_probability: 0,
      rotting_days: null,
      color: "#BE123C",
      deal_count: 1,
      total_amount_by_currency: {},
      weighted_amount_by_currency: {},
      deals: [],
      has_more: false,
      next_offset: null,
    },
  ],
};

function renderBoard() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <PipelineBoard />
    </QueryClientProvider>,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  useAuthStore.getState().logout();
});

describe("PipelineBoard (Redesigned UX & Scalability)", () => {
  it("renders active open columns without Won/Lost clutter and shows inline KPIs", async () => {
    useAuthStore.setState({ user: { id: "u-1", role: "admin" } as User });
    vi.spyOn(globalThis, "fetch").mockResolvedValue(Response.json(mockBoard));

    renderBoard();

    expect(await screen.findByText("Sales Pipeline")).toBeInTheDocument();
    expect(await screen.findByText("Gulshan Apartment")).toBeInTheDocument();
    expect(screen.getByText("ERP Retainer")).toBeInTheDocument();
    expect(screen.getByText("৳200,000")).toBeInTheDocument();
    expect(screen.getByText("৳75,000")).toBeInTheDocument();
    // Won/Lost stages are NOT rendered as columns on the active board
    expect(screen.queryByRole("region", { name: "Won stage" })).not.toBeInTheDocument();
    expect(screen.queryByRole("region", { name: "Lost stage" })).not.toBeInTheDocument();
  });

  it("moves a deal to an open stage via the contextual action menu", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ user: { id: "u-1", role: "admin" } as User });
    let moveBody: unknown;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      if (String(url).includes("/move") && init?.method === "PATCH") {
        moveBody = JSON.parse(String(init.body));
        return Response.json({
          ...deal1,
          stage_id: "stage-qualified",
          stage: "Qualified",
          version: 2,
        });
      }
      return Response.json(mockBoard);
    });

    renderBoard();
    await screen.findByText("Gulshan Apartment");
    await user.click(
      screen.getByRole("button", { name: "Actions for Gulshan Apartment" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Qualified" }));

    await waitFor(() =>
      expect(moveBody).toEqual({
        version: 1,
        stage_id: "stage-qualified",
        kanban_position: null,
      }),
    );
  });

  it("opens LossReasonModal when clicking Mark Lost from the card menu", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ user: { id: "u-1", role: "admin" } as User });
    let moveBody: unknown;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      const target = String(url);
      if (target.includes("/lost-deals/reasons")) {
        return Response.json([
          { id: 1, code: "pricing", label: "Pricing Too High", is_active: true },
        ]);
      }
      if (target.includes("/move") && init?.method === "PATCH") {
        moveBody = JSON.parse(String(init.body));
        return Response.json({
          ...deal1,
          stage_id: "stage-lost",
          stage: "Lost",
          status: "lost",
          version: 2,
        });
      }
      return Response.json(mockBoard);
    });

    renderBoard();
    await screen.findByText("Gulshan Apartment");
    await user.click(
      screen.getByRole("button", { name: "Actions for Gulshan Apartment" }),
    );
    await user.click(screen.getByRole("menuitem", { name: "Mark Lost" }));

    expect(
      await screen.findByRole("dialog", { name: "Mark deal as lost" }),
    ).toBeInTheDocument();
    await user.selectOptions(
      screen.getByLabelText(/Loss reason/i),
      await screen.findByRole("option", { name: "Pricing Too High" }),
    );
    await user.click(screen.getByRole("button", { name: "Confirm loss" }));

    await waitFor(() =>
      expect(moveBody).toEqual({
        version: 1,
        stage_id: "stage-lost",
        kanban_position: null,
        lost_reason_id: 1,
        lost_competitor: null,
        lost_note: null,
      }),
    );
  });

  it("loads more deals in a paginated column and supports Board <-> List view toggle", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ user: { id: "u-1", role: "admin" } as User });
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      const target = String(url);
      if (target.includes("/stages/stage-new/deals")) {
        return Response.json({
          stage_id: "stage-new",
          total: 2,
          has_more: false,
          next_offset: null,
          items: [
            { ...deal1, id: "deal-3", title: "Uttara Duplex", is_rotting: false },
          ],
        });
      }
      if (target.includes("/pipeline/deals?")) {
        return Response.json({
          total: 1,
          has_more: false,
          next_offset: null,
          items: [
            { ...deal1, id: "deal-won", title: "Won Tower Deal", status: "won", stage: "Won", stage_id: "stage-won" },
          ],
        });
      }
      return Response.json(mockBoard);
    });

    renderBoard();
    await screen.findByText("Gulshan Apartment");

    await user.click(screen.getByRole("button", { name: /Load more/i }));
    expect(await screen.findByText("Uttara Duplex")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "List" }));
    expect(await screen.findByRole("tablist", { name: "Deal status" })).toBeInTheDocument();
    expect(await screen.findByText("Won Tower Deal")).toBeInTheDocument();
  });

  it("opens New Deal modal and creates a deal in the chosen stage", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ user: { id: "u-1", role: "admin" } as User });
    let createdBody: unknown;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url, init) => {
      const target = String(url);
      if (target.includes("/eligible-leads")) {
        return Response.json([
          {
            id: "lead-99",
            version: 3,
            title: "Banani Office Fitout",
            status: "qualified",
            contact_name: "Kamal Uddin",
            company_name: "Skyline Ltd",
            owner_name: "Amina Rahman",
            budget_min: "200000.00",
            budget_max: "350000.00",
            currency: "BDT",
          },
        ]);
      }
      if (target.endsWith("/api/v1/pipeline/deals") && init?.method === "POST") {
        createdBody = JSON.parse(String(init.body));
        return Response.json({ ...deal1, id: "deal-new" }, { status: 201 });
      }
      return Response.json(mockBoard);
    });

    renderBoard();
    await screen.findByText("Gulshan Apartment");
    await user.click(screen.getByRole("button", { name: /New Deal/i }));
    await user.click(
      await screen.findByRole("button", { name: /Banani Office Fitout/i }),
    );
    await user.selectOptions(
      screen.getByLabelText("Stage"),
      "stage-qualified",
    );
    await user.click(screen.getByRole("button", { name: "Create deal" }));

    await waitFor(() =>
      expect(createdBody).toEqual({
        lead_id: "lead-99",
        lead_version: 3,
        title: "Banani Office Fitout",
        amount: "350000.00",
        currency: "BDT",
        expected_close_date: null,
        stage_id: "stage-qualified",
      }),
    );
  });
});
