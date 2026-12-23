import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { TodaysPlanView } from "@/features/todays-plan/components/TodaysPlanView";
import { useAuthStore } from "@/stores/auth-store";
import type { DailyPlan, DailyPlanItem } from "@/types/todays-plan";

const mockApiFetch = vi.fn();
vi.mock("@/lib/api", () => ({
  apiFetch: (...args: unknown[]) => mockApiFetch(...args),
}));

function makeItem(idx: number, overrides: Partial<DailyPlanItem> = {}): DailyPlanItem {
  return {
    id: `item-${idx}`,
    rank: idx,
    priority_band: idx <= 2 ? "urgent" : idx <= 6 ? "high" : "medium",
    priority_score: Math.max(40, 95 - idx * 3),
    action_type: idx === 1 ? "whatsapp" : idx === 2 ? "call" : idx === 3 ? "review" : "follow_up",
    title: `Action item ${idx}`,
    rationale: `Grounded reason for item ${idx}.`,
    drafted_message: idx === 3 ? null : `Hi there, checking in on item ${idx}.`,
    estimated_minutes: 10,
    signal_kind: idx === 1 ? "inbound_reply" : "hot_inactive",
    entity_type: idx === 3 ? "conversation_import" : "lead",
    entity_label: `Entity ${idx}`,
    link_path: idx === 3 ? "/leads/capture" : `/leads/lead-${idx}`,
    lead_id: idx === 3 ? null : `lead-${idx}`,
    deal_id: null,
    conversation_import_id: idx === 3 ? "imp-3" : null,
    contact:
      idx === 3
        ? null
        : {
            id: `contact-${idx}`,
            full_name: `Contact ${idx}`,
            phone_e164: "+8801711000001",
            email: "test@example.com",
            preferred_language: "en",
          },
    amount: "500000",
    currency: "BDT",
    score: 85,
    score_band: "hot",
    status: "pending",
    snoozed_until: null,
    feedback: null,
    feedback_note: null,
    acted_at: null,
    ...overrides,
  };
}

function makePlan(items: DailyPlanItem[]): DailyPlan {
  const pending = items.filter((i) => i.status === "pending").length;
  const done = items.filter((i) => i.status === "done").length;
  return {
    id: "plan-1",
    plan_date: "2026-12-23",
    timezone: "Asia/Dhaka",
    status: "ready",
    engine: "gemini",
    fallback_reason: null,
    summary: "Today's focus: 2 urgent priorities.",
    generated_at: "2026-12-23T09:00:00Z",
    stats: {
      total: items.length,
      pending,
      done,
      snoozed: 0,
      dismissed: 0,
      urgent_pending: items.filter((i) => i.status === "pending" && i.priority_band === "urgent").length,
      completion_pct: pending + done > 0 ? Math.round((done / (pending + done)) * 100) : 0,
      estimated_minutes_remaining: pending * 10,
    },
    items,
  };
}

function renderView() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <TodaysPlanView />
    </QueryClientProvider>,
  );
}

describe("TodaysPlanView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.setState({
      token: "tok",
      user: {
        id: "u1",
        email: "alice@example.com",
        full_name: "Alice Rahman",
        role: "sales_rep",
        is_active: true,
        team_id: null,
        created_at: "2026-12-01T00:00:00Z",
      },
    });
  });

  it("renders top 10 items by default and expands via See all", async () => {
    const items = Array.from({ length: 12 }, (_, i) => makeItem(i + 1));
    mockApiFetch.mockResolvedValueOnce(makePlan(items));

    renderView();

    expect(await screen.findByText("Action item 1")).toBeInTheDocument();
    expect(screen.getByText("Action item 10")).toBeInTheDocument();
    expect(screen.queryByText("Action item 11")).not.toBeInTheDocument();
    expect(screen.queryByText("Gemini AI")).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /See all \(2 more\)/i }));

    expect(await screen.findByText("Action item 11")).toBeInTheDocument();
    expect(screen.getByText("Action item 12")).toBeInTheDocument();
  });

  it("expands drafted message and exposes WhatsApp/Call/Email links", async () => {
    mockApiFetch.mockResolvedValueOnce(makePlan([makeItem(1)]));

    renderView();

    expect(await screen.findByText("Action item 1")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Draft message/i }));

    expect(
      await screen.findByText("Hi there, checking in on item 1."),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /WhatsApp/i })).toHaveAttribute(
      "href",
      expect.stringContaining("https://wa.me/8801711000001"),
    );
    expect(screen.getByRole("link", { name: /Call/i })).toHaveAttribute(
      "href",
      "tel:+8801711000001",
    );
  });

  it("checks off an outreach item optimistically and offers Log activity prompt", async () => {
    const item = makeItem(1);
    const updatedPlan = makePlan([{ ...item, status: "done" }]);

    mockApiFetch.mockImplementation((path: string, opts?: { method?: string }) => {
      if (path === "/api/v1/todays-plan") return Promise.resolve(makePlan([item]));
      if (path === "/api/v1/todays-plan/items/item-1" && opts?.method === "PATCH") {
        return Promise.resolve(updatedPlan);
      }
      if (path === "/api/v1/activities" && opts?.method === "POST") {
        return Promise.resolve({ id: "act-1" });
      }
      return Promise.resolve({});
    });

    renderView();

    const checkbox = await screen.findByRole("checkbox", {
      name: /Mark "Action item 1" done/i,
    });
    fireEvent.click(checkbox);

    await waitFor(() => {
      expect(mockApiFetch).toHaveBeenCalledWith(
        "/api/v1/todays-plan/items/item-1",
        expect.objectContaining({ method: "PATCH" }),
      );
    });

    const logBtn = await screen.findByRole("button", { name: "Log activity" });
    expect(screen.getByRole("button", { name: "Undo" })).toBeInTheDocument();
    fireEvent.click(logBtn);

    await waitFor(() => {
      expect(mockApiFetch).toHaveBeenCalledWith(
        "/api/v1/activities",
        expect.objectContaining({ method: "POST" }),
      );
    });
  });

  it("allows undoing a completed item from the floating toast", async () => {
    const item = makeItem(3);
    const donePlan = makePlan([{ ...item, status: "done" }]);
    const pendingPlan = makePlan([item]);

    mockApiFetch.mockImplementation(
      (path: string, opts?: { method?: string; body?: { status?: string } }) => {
        if (path === "/api/v1/todays-plan") return Promise.resolve(pendingPlan);
        if (path === "/api/v1/todays-plan/items/item-3" && opts?.method === "PATCH") {
          return Promise.resolve(
            opts.body?.status === "done" ? donePlan : pendingPlan,
          );
        }
        return Promise.resolve({});
      },
    );

    renderView();

    fireEvent.click(
      await screen.findByRole("checkbox", { name: /Mark "Action item 3" done/i }),
    );
    const undoBtn = await screen.findByRole("button", { name: "Undo" });
    fireEvent.click(undoBtn);

    await waitFor(() => {
      expect(mockApiFetch).toHaveBeenCalledWith(
        "/api/v1/todays-plan/items/item-3",
        expect.objectContaining({
          method: "PATCH",
          body: expect.objectContaining({ status: "pending" }),
        }),
      );
    });
  });

  it("filters items using chip buttons", async () => {
    const items = [makeItem(1), makeItem(3)];
    mockApiFetch.mockResolvedValueOnce(makePlan(items));

    renderView();

    expect(await screen.findByText("Action item 1")).toBeInTheDocument();
    expect(screen.getByText("Action item 3")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Reviews" }));

    expect(screen.queryByText("Action item 1")).not.toBeInTheDocument();
    expect(screen.getByText("Action item 3")).toBeInTheDocument();
  });

  it("toggles feedback off to null and ignores rapid repeat clicks", async () => {
    const item = makeItem(1, { feedback: 1 });
    let resolveFeedback!: (value: DailyPlan) => void;
    const pendingPromise = new Promise<DailyPlan>((resolve) => {
      resolveFeedback = resolve;
    });

    mockApiFetch.mockImplementation((path: string, opts?: { method?: string }) => {
      if (path === "/api/v1/todays-plan") return Promise.resolve(makePlan([item]));
      if (
        path === "/api/v1/todays-plan/items/item-1/feedback" &&
        opts?.method === "POST"
      ) {
        return pendingPromise;
      }
      return Promise.resolve({});
    });

    renderView();

    const upBtn = await screen.findByRole("button", {
      name: "Helpful suggestion",
    });
    expect(upBtn).toHaveAttribute("aria-pressed", "true");

    fireEvent.click(upBtn);
    fireEvent.click(upBtn);

    await waitFor(() => {
      expect(mockApiFetch).toHaveBeenCalledWith(
        "/api/v1/todays-plan/items/item-1/feedback",
        expect.objectContaining({
          method: "POST",
          body: { feedback: null, feedback_note: null },
        }),
      );
    });

    const feedbackCalls = mockApiFetch.mock.calls.filter(
      (call) => call[0] === "/api/v1/todays-plan/items/item-1/feedback",
    );
    expect(feedbackCalls).toHaveLength(1);
    expect(upBtn).toBeDisabled();

    resolveFeedback(makePlan([{ ...item, feedback: null }]));
    await waitFor(() => {
      expect(upBtn).not.toBeDisabled();
      expect(upBtn).toHaveAttribute("aria-pressed", "false");
    });
  });
});
