import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LeadScoreBadge } from "@/features/lead-scoring/components/LeadScoreBadge";
import { LeadScoreBreakdown } from "@/features/lead-scoring/components/LeadScoreBreakdown";
import { PrioritizedLeads } from "@/features/lead-scoring/components/PrioritizedLeads";
import type {
  LeadRankingResponse,
  ScoreBreakdown,
} from "@/features/lead-scoring/types";
import type { Lead } from "@/types/leads";

function makeLead(id: string, title: string, overrides: Partial<Lead> = {}): Lead {
  return {
    id,
    title,
    status: "new",
    requirements: null,
    budget_min: null,
    budget_max: null,
    currency: "BDT",
    tags: [],
    score: null,
    score_band: null,
    version: 1,
    contact: {
      id: `contact-${id}`,
      full_name: "Rahim Uddin",
      job_title: null,
      preferred_language: null,
      primary_email: null,
      primary_phone_e164: "+8801712345678",
    },
    company: null,
    source: null,
    owner: { id: "u1", full_name: "Sales Rep" },
    team_id: null,
    last_activity_at: null,
    converted_at: null,
    created_at: "2026-12-18T10:00:00Z",
    updated_at: "2026-12-18T10:00:00Z",
    ...overrides,
  };
}

const BREAKDOWN: ScoreBreakdown = {
  model_version: "rules-v1",
  total: 88,
  band: "hot",
  summary: "Hot lead (88/100): Budget 30/30, Requirements clarity 25/25, Interest & urgency 20/20, Engagement 13/25.",
  factors: [
    {
      key: "budget",
      label: "Budget",
      points: 30,
      max_points: 30,
      reason: "Strong, explicit budget: BDT 80.00 lakh.",
    },
    {
      key: "requirements_clarity",
      label: "Requirements clarity",
      points: 25,
      max_points: 25,
      reason: "Very detailed requirements (210 chars) with numbers, 3 requirement area(s).",
    },
    {
      key: "urgency_interest",
      label: "Interest & urgency",
      points: 20,
      max_points: 20,
      reason: "High urgency (ready to buy, urgently); timeline mentioned.",
    },
    {
      key: "engagement",
      label: "Engagement",
      points: 13,
      max_points: 25,
      reason: "1 interaction logged; last interaction within the last 7 days.",
    },
  ],
};

const HOT_LEAD = makeLead("lead-hot", "Hot Dhanmondi flat", {
  score: 88,
  score_band: "hot",
  score_breakdown: BREAKDOWN,
});

const WARM_LEAD = makeLead("lead-warm", "Warm Mirpur flat", {
  score: 52,
  score_band: "warm",
});

const COLD_LEAD = makeLead("lead-cold", "Cold Uttara plot", {
  score: 12,
  score_band: "cold",
});

const RANKINGS: LeadRankingResponse = {
  items: [
    {
      rank: 1,
      score: 88,
      score_band: "hot",
      scored_at: "2026-12-24T10:00:00Z",
      lead: HOT_LEAD,
    },
    {
      rank: 2,
      score: 52,
      score_band: "warm",
      scored_at: "2026-12-24T10:00:00Z",
      lead: WARM_LEAD,
    },
    {
      rank: 3,
      score: 12,
      score_band: "cold",
      scored_at: "2026-12-24T10:00:00Z",
      lead: COLD_LEAD,
    },
  ],
  total: 3,
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(<QueryClientProvider client={client}>{ui}</QueryClientProvider>);
}

beforeEach(() => {
  vi.restoreAllMocks();
});

describe("LeadScoreBadge", () => {
  it("renders the score and category for each tier with distinct styling", () => {
    const { rerender } = render(<LeadScoreBadge score={88} band="hot" />);
    let badge = screen.getByTestId("lead-score-badge");
    expect(badge).toHaveTextContent("Hot");
    expect(badge).toHaveTextContent("88");
    expect(badge).toHaveAttribute("data-band", "hot");
    expect(badge).toHaveAttribute("aria-label", "Lead score 88, Hot");
    expect(badge.className).toContain("orange");

    rerender(<LeadScoreBadge score={52} band="warm" />);
    badge = screen.getByTestId("lead-score-badge");
    expect(badge).toHaveTextContent("Warm");
    expect(badge).toHaveTextContent("52");
    expect(badge.className).toContain("amber");

    rerender(<LeadScoreBadge score={12} band="cold" />);
    badge = screen.getByTestId("lead-score-badge");
    expect(badge).toHaveTextContent("Cold");
    expect(badge).toHaveTextContent("12");
    expect(badge.className).toContain("sky");
  });

  it("handles unscored leads safely", () => {
    render(<LeadScoreBadge score={null} band={null} />);
    const badge = screen.getByTestId("lead-score-badge");
    expect(badge).toHaveTextContent("Unscored");
    expect(badge).toHaveAttribute("data-band", "unscored");
  });
});

describe("LeadScoreBreakdown", () => {
  it("opens a popover listing every factor and reason", async () => {
    const user = userEvent.setup();
    render(<LeadScoreBreakdown breakdown={BREAKDOWN} />);

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Why this score?" }));

    const dialog = screen.getByRole("dialog", { name: "Lead score breakdown" });
    expect(within(dialog).getByText("Hot lead · 88/100")).toBeInTheDocument();
    for (const factor of BREAKDOWN.factors) {
      expect(within(dialog).getByText(factor.label)).toBeInTheDocument();
      expect(within(dialog).getByText(factor.reason)).toBeInTheDocument();
      expect(
        within(dialog).getByText(`${factor.points}/${factor.max_points}`),
      ).toBeInTheDocument();
    }
    expect(within(dialog).getByRole("progressbar", { name: "Budget score" })).toHaveAttribute(
      "aria-valuenow",
      "30",
    );

    await user.click(screen.getByRole("button", { name: "Hide score reasons" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("renders an inline card with defaultOpen and handles missing breakdowns", () => {
    const { rerender } = render(
      <LeadScoreBreakdown breakdown={BREAKDOWN} defaultOpen />,
    );
    expect(screen.getByTestId("lead-score-breakdown")).toHaveTextContent(
      "Requirements clarity",
    );
    expect(screen.queryByRole("button", { name: "Why this score?" })).not.toBeInTheDocument();

    rerender(<LeadScoreBreakdown breakdown={null} defaultOpen />);
    expect(screen.getByText(/Score breakdown is not available yet/)).toBeInTheDocument();
  });
});

describe("PrioritizedLeads", () => {
  it("shows Hot, Warm and Cold sections in priority order", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(json(RANKINGS));
    renderWithQuery(<PrioritizedLeads />);

    const hotSection = await screen.findByRole("region", { name: "Hot leads" });
    const warmSection = screen.getByRole("region", { name: "Warm leads" });
    const coldSection = screen.getByRole("region", { name: "Cold leads" });

    expect(within(hotSection).getByText("Hot Dhanmondi flat")).toBeInTheDocument();
    expect(within(hotSection).getByText("#1")).toBeInTheDocument();
    expect(within(hotSection).getByTestId("lead-score-badge")).toHaveTextContent("Hot");
    expect(within(warmSection).getByText("Warm Mirpur flat")).toBeInTheDocument();
    expect(within(coldSection).getByText("Cold Uttara plot")).toBeInTheDocument();
  });

  it("filters by tier using the rankings API and recalculates scores", async () => {
    const user = userEvent.setup();
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.includes("/api/v1/lead-scoring/rankings?band=hot")) {
        return json({ items: [RANKINGS.items[0]], total: 1 });
      }
      if (url.includes("/api/v1/lead-scoring/rankings")) {
        return json(RANKINGS);
      }
      if (url.endsWith("/api/v1/lead-scoring/recalculate")) {
        return json({ ...RANKINGS, recalculated: 3 });
      }
      return json({ detail: `Unexpected call: ${url}` }, 500);
    });

    renderWithQuery(<PrioritizedLeads />);
    await screen.findByText("Hot Dhanmondi flat");

    await user.click(screen.getByRole("button", { name: "Hot" }));
    await waitFor(() =>
      expect(
        calls.some((call) => call.url.endsWith("/api/v1/lead-scoring/rankings?band=hot")),
      ).toBe(true),
    );
    await waitFor(() =>
      expect(screen.queryByText("Warm Mirpur flat")).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Hot Dhanmondi flat")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Recalculate scores/ }));
    await waitFor(() =>
      expect(
        calls.some(
          (call) =>
            call.url.endsWith("/api/v1/lead-scoring/recalculate") &&
            call.init?.method === "POST",
        ),
      ).toBe(true),
    );
  });

  it("shows a friendly error when rankings fail to load", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue(
      json({ detail: "Rankings unavailable" }, 500),
    );
    renderWithQuery(<PrioritizedLeads />);

    expect(await screen.findByRole("alert")).toHaveTextContent("Rankings unavailable");
  });
});
