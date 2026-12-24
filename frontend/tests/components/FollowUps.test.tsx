import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { FollowUpsView } from "@/features/follow-ups/components/FollowUpsView";
import type {
  FollowUpItem,
  FollowUpSummary,
  InactiveLead,
} from "@/features/follow-ups/types";

vi.mock("next/link", () => ({
  default: ({
    href,
    children,
    ...props
  }: {
    href: string;
    children: React.ReactNode;
  }) => (
    <a href={href} {...props}>
      {children}
    </a>
  ),
}));

const now = Date.now();
const overdueDate = new Date(now - 2 * 60 * 60 * 1000).toISOString();
const futureDate = new Date(now + 3 * 60 * 60 * 1000).toISOString();
const laterDate = new Date(now + 2 * 24 * 60 * 60 * 1000).toISOString();

function makeFollowUp(id: string, title: string, overrides: Partial<FollowUpItem> = {}): FollowUpItem {
  return {
    id,
    type: "call",
    title,
    description: "Talk about the Dhanmondi flat",
    priority: "high",
    status: "pending",
    due_at: futureDate,
    remind_at: futureDate,
    reminded_at: null,
    snoozed_until: null,
    source: "manual",
    lead_id: "lead-1",
    deal_id: null,
    contact_id: "contact-1",
    assigned_to: "u1",
    team_id: null,
    completed_at: null,
    version: 1,
    created_at: new Date(now).toISOString(),
    updated_at: new Date(now).toISOString(),
    lead: { id: "lead-1", title: "Dhanmondi flat", status: "qualified" },
    contact: {
      id: "contact-1",
      full_name: "Rahim Uddin",
      primary_phone_e164: "+8801712345678",
      primary_email: null,
    },
    deal: null,
    assignee: { id: "u1", full_name: "Sales Rep", email: "rep@example.com" },
    ...overrides,
  };
}

const OVERDUE = makeFollowUp("f-overdue", "Call Rahim", { due_at: overdueDate });
const TODAY = makeFollowUp("f-today", "Send proposal", {
  type: "email",
  priority: "urgent",
  due_at: futureDate,
});
const LATER = makeFollowUp("f-later", "Site visit", {
  type: "meeting",
  due_at: laterDate,
});

const SUMMARY: FollowUpSummary = {
  overdue: 1,
  due_today: 1,
  upcoming: 1,
  completed: 2,
  inactive_leads: 1,
  total_open: 3,
};

const INACTIVE_LEAD: InactiveLead = {
  id: "inactive-1",
  title: "Quiet lead in Uttara",
  status: "contacted",
  contact_name: "Karim Mia",
  owner_id: "u1",
  owner_name: "Sales Rep",
  last_activity_at: overdueDate,
  days_inactive: 6,
  score: 42,
  score_band: "warm",
  budget_min: null,
  budget_max: "3000000",
  currency: "BDT",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type Call = { url: string; init?: RequestInit };

function installApiMock(calls: Call[], overrides?: {
  inactiveFor7?: InactiveLead[];
}) {
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    calls.push({ url, init });

    if (url.includes("/api/v1/follow-ups/summary")) {
      return json(SUMMARY);
    }
    if (url.includes("/api/v1/follow-ups/inactive-leads")) {
      if (url.includes("threshold_days=7")) {
        return json({
          items: overrides?.inactiveFor7 ?? [],
          total: (overrides?.inactiveFor7 ?? []).length,
          threshold_days: 7,
        });
      }
      return json({ items: [INACTIVE_LEAD], total: 1, threshold_days: 5 });
    }
    if (url.includes("/api/v1/follow-ups/reminders/run")) {
      return json({
        due_soon_created: 1,
        overdue_created: 1,
        inactive_alerts_created: 0,
        total_created: 2,
      });
    }
    if (url.includes("/api/v1/follow-ups?view=overdue")) {
      return json({ items: [OVERDUE], total: 1, view: "overdue" });
    }
    if (url.includes("/api/v1/follow-ups?view=completed")) {
      return json({ items: [], total: 0, view: "completed" });
    }
    if (url.includes("/api/v1/follow-ups?view=")) {
      return json({ items: [OVERDUE, TODAY, LATER], total: 3, view: "all" });
    }
    if (url.includes("/api/v1/follow-ups/") && url.endsWith("/complete")) {
      const item = url.includes("f-overdue") ? OVERDUE : TODAY;
      return json({ ...item, status: "done", completed_at: new Date().toISOString(), version: 2 });
    }
    if (url.includes("/api/v1/follow-ups/") && url.endsWith("/reschedule")) {
      return json({ ...OVERDUE, due_at: laterDate, version: 2 });
    }
    if (url.includes("/api/v1/follow-ups/") && url.endsWith("/snooze")) {
      return json({ ...OVERDUE, due_at: laterDate, snoozed_until: laterDate, version: 2 });
    }
    if (url.endsWith("/api/v1/follow-ups") && init?.method === "POST") {
      return json(
        makeFollowUp("f-created", "New scheduled follow-up", {
          title: "New scheduled follow-up",
        }),
        201,
      );
    }
    if (url.includes("/api/v1/leads?limit=50")) {
      return json({
        items: [{ id: "lead-1", title: "Dhanmondi flat", contact: { full_name: "Rahim Uddin" } }],
      });
    }
    if (url.endsWith("/api/v1/deals")) {
      return json({ items: [{ id: "deal-1", title: "Dhanmondi flat deal" }] });
    }
    return json({ detail: `Unexpected call: ${url}` }, 500);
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

function parseBody(call: Call | undefined): Record<string, unknown> {
  return JSON.parse(String(call?.init?.body ?? "{}")) as Record<string, unknown>;
}

describe("FollowUpsView", () => {
  it("shows summary stats, follow-ups and inactive leads", async () => {
    const calls: Call[] = [];
    installApiMock(calls);
    renderWithQuery(<FollowUpsView />);

    expect(
      await screen.findByRole("heading", { name: "Follow-Ups & Reminders" }),
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("summary-overdue")).toHaveTextContent("1"),
    );
    expect(screen.getByTestId("summary-due-today")).toHaveTextContent("1");
    expect(screen.getByTestId("summary-upcoming")).toHaveTextContent("1");
    expect(screen.getByTestId("summary-inactive-leads")).toHaveTextContent("1");

    expect(await screen.findByText("Call Rahim")).toBeInTheDocument();
    expect(screen.getByText("Send proposal")).toBeInTheDocument();
    expect(screen.getByText("Site visit")).toBeInTheDocument();

    expect(await screen.findByText("Quiet lead in Uttara")).toBeInTheDocument();
    expect(screen.getByText("6 days inactive")).toBeInTheDocument();
    expect(screen.getByText(/Karim Mia/)).toBeInTheDocument();
  });

  it("filters follow-ups by due state", async () => {
    const user = userEvent.setup();
    const calls: Call[] = [];
    installApiMock(calls);
    renderWithQuery(<FollowUpsView />);
    await screen.findByText("Call Rahim");

    await user.click(screen.getByRole("button", { name: "Overdue" }));

    await waitFor(() =>
      expect(calls.some((c) => c.url.endsWith("/api/v1/follow-ups?view=overdue"))).toBe(
        true,
      ),
    );
    await waitFor(() =>
      expect(screen.queryByText("Send proposal")).not.toBeInTheDocument(),
    );
    expect(screen.getByText("Call Rahim")).toBeInTheDocument();
  });

  it("schedules a new follow-up from the quick-schedule modal", async () => {
    const user = userEvent.setup();
    const calls: Call[] = [];
    installApiMock(calls);
    renderWithQuery(<FollowUpsView />);
    await screen.findByText("Call Rahim");

    await user.click(screen.getByRole("button", { name: /New follow-up/ }));
    const dialog = await screen.findByRole("dialog", {
      name: "Schedule follow-up",
    });
    await user.type(within(dialog).getByLabelText("Title"), "Call about parking");
    await user.selectOptions(within(dialog).getByLabelText("Follow-up type"), "meeting");
    await user.selectOptions(within(dialog).getByLabelText("Priority"), "urgent");
    await screen.findByRole("option", { name: "Dhanmondi flat" });
    await user.selectOptions(within(dialog).getByLabelText("Lead (optional)"), "lead-1");
    await user.type(within(dialog).getByLabelText("Notes"), "Bring floor plan");

    await user.click(
      within(dialog).getByRole("button", { name: "Schedule follow-up" }),
    );

    await waitFor(() =>
      expect(calls.some((c) => c.init?.method === "POST" && c.url.endsWith("/api/v1/follow-ups"))).toBe(
        true,
      ),
    );
    const post = calls.find(
      (c) => c.init?.method === "POST" && c.url.endsWith("/api/v1/follow-ups"),
    );
    const body = parseBody(post);
    expect(body).toMatchObject({
      type: "meeting",
      title: "Call about parking",
      priority: "urgent",
      description: "Bring floor plan",
      lead_id: "lead-1",
    });
    expect(typeof body.due_at).toBe("string");
    await waitFor(() =>
      expect(screen.queryByRole("dialog", { name: "Schedule follow-up" })).not.toBeInTheDocument(),
    );
  });

  it("completes, reschedules and snoozes a follow-up", async () => {
    const user = userEvent.setup();
    const calls: Call[] = [];
    installApiMock(calls);
    renderWithQuery(<FollowUpsView />);
    const card = await screen.findByTestId("follow-up-f-overdue");

    await user.click(within(card).getByRole("button", { name: "Complete" }));
    await waitFor(() =>
      expect(calls.some((c) => c.url.endsWith("/api/v1/follow-ups/f-overdue/complete"))).toBe(
        true,
      ),
    );
    const completeCall = calls.find((c) =>
      c.url.endsWith("/api/v1/follow-ups/f-overdue/complete"),
    );
    expect(completeCall?.init?.method).toBe("POST");
    expect(parseBody(completeCall)).toMatchObject({ version: 1 });

    await user.click(within(card).getByRole("button", { name: "Reschedule" }));
    const rescheduleForm = within(card).getByRole("form", {
      name: /Reschedule Call Rahim/,
    });
    await user.click(
      within(rescheduleForm).getByRole("button", { name: "Save new time" }),
    );
    await waitFor(() =>
      expect(calls.some((c) => c.url.endsWith("/api/v1/follow-ups/f-overdue/reschedule"))).toBe(
        true,
      ),
    );
    expect(parseBody(calls.find((c) => c.url.endsWith("/reschedule")))).toMatchObject({
      version: 1,
    });

    await user.click(within(card).getByRole("button", { name: "Snooze 1 day" }));
    await waitFor(() =>
      expect(calls.some((c) => c.url.endsWith("/api/v1/follow-ups/f-overdue/snooze"))).toBe(
        true,
      ),
    );
    const snoozeBody = parseBody(calls.find((c) => c.url.endsWith("/snooze")));
    expect(snoozeBody).toMatchObject({ version: 1 });
    expect(typeof snoozeBody.snoozed_until).toBe("string");
  });

  it("changes inactive threshold and schedules from an inactive lead", async () => {
    const user = userEvent.setup();
    const calls: Call[] = [];
    installApiMock(calls);
    renderWithQuery(<FollowUpsView />);
    await screen.findByText("Quiet lead in Uttara");

    await user.click(screen.getByRole("button", { name: "7 days" }));
    await waitFor(() =>
      expect(
        calls.some((c) => c.url.includes("/inactive-leads?threshold_days=7")),
      ).toBe(true),
    );
    expect(
      await screen.findByText("No inactive leads detected for this threshold."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "5 days" }));
    await screen.findByText("Quiet lead in Uttara");
    await user.click(
      screen.getByRole("button", { name: /Schedule follow-up/ }),
    );

    const dialog = await screen.findByRole("dialog", {
      name: "Schedule follow-up",
    });
    expect(within(dialog).getByLabelText("Title")).toHaveValue(
      "Follow up with Quiet lead in Uttara",
    );
    await waitFor(() =>
      expect(within(dialog).getByLabelText("Lead (optional)")).toHaveValue("inactive-1"),
    );
    await user.click(
      within(dialog).getByRole("button", { name: "Schedule follow-up" }),
    );
    await waitFor(() =>
      expect(
        calls.some(
          (c) => c.init?.method === "POST" && c.url.endsWith("/api/v1/follow-ups"),
        ),
      ).toBe(true),
    );
    const post = calls.find(
      (c) =>
        c.init?.method === "POST" &&
        c.url.endsWith("/api/v1/follow-ups") &&
        String(c.init?.body).includes("inactive-1"),
    );
    expect(parseBody(post)).toMatchObject({
      lead_id: "inactive-1",
      title: "Follow up with Quiet lead in Uttara",
      type: "call",
      priority: "high",
    });
  });

  it("runs reminders and reports the created count", async () => {
    const user = userEvent.setup();
    const calls: Call[] = [];
    installApiMock(calls);
    renderWithQuery(<FollowUpsView />);
    await screen.findByText("Call Rahim");

    await user.click(screen.getByRole("button", { name: /Run reminders/ }));
    await waitFor(() =>
      expect(
        calls.some((c) => c.url.includes("/api/v1/follow-ups/reminders/run")),
      ).toBe(true),
    );
    const call = calls.find((c) => c.url.includes("/reminders/run"));
    expect(call?.init?.method).toBe("POST");
  });

  it("shows an error state when the follow-up list fails", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url.includes("/api/v1/follow-ups/summary")) return json(SUMMARY);
      if (url.includes("/api/v1/follow-ups/inactive-leads")) {
        return json({ items: [], total: 0, threshold_days: 5 });
      }
      if (url.includes("/api/v1/follow-ups?view=")) {
        return json({ detail: "Follow-ups service unavailable" }, 500);
      }
      return json({ items: [] });
    });
    renderWithQuery(<FollowUpsView />);

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Follow-ups service unavailable",
    );
  });
});
