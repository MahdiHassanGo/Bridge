import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Toaster } from "@/components/ui/Toaster";
import { LeadCreateForm } from "@/features/leads/components/LeadCreateForm";
import { LeadDetail } from "@/features/leads/components/LeadDetail";
import { LeadsBoard } from "@/features/leads/components/LeadsBoard";
import { useAuthStore } from "@/stores/auth-store";
import { useToastStore } from "@/stores/toast-store";
import type { User } from "@/types/auth";
import type { Lead } from "@/types/leads";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: pushMock, replace: vi.fn() }),
}));

const LEAD: Lead = {
  id: "lead-1",
  title: "3 bed flat in Dhanmondi",
  status: "new",
  requirements: null,
  budget_min: "7000000.00",
  budget_max: "8000000.00",
  currency: "BDT",
  tags: [],
  score: null,
  score_band: null,
  version: 1,
  contact: {
    id: "contact-1",
    full_name: "Rahim Uddin",
    job_title: null,
    preferred_language: null,
    primary_email: null,
    primary_phone_e164: "+8801712345678",
  },
  company: null,
  source: { id: 1, code: "whatsapp", label: "WhatsApp" },
  owner: { id: "u1", full_name: "Sales Rep" },
  team_id: null,
  last_activity_at: null,
  converted_at: null,
  created_at: "2026-12-18T10:00:00Z",
  updated_at: "2026-12-18T10:00:00Z",
};

const MANAGER: User = {
  id: "m1",
  email: "head@example.com",
  full_name: "Team Head",
  role: "manager",
  is_active: true,
  team_id: null,
  created_at: "2026-12-17T00:00:00Z",
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

type Route = (url: string, init?: RequestInit) => Response | undefined;

/** Route fetch calls by URL so the order in which queries fire does not matter. */
function mockApi(route: Route) {
  const calls: Array<{ url: string; init?: RequestInit }> = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    calls.push({ url, init });
    const routed = route(url, init);
    if (routed) return routed;
    if (url.includes("/api/v1/activities") || url.includes("/api/v1/deals?lead_id=")) {
      return json({ items: [], next_cursor: null });
    }
    return json({ detail: `Unexpected call: ${url}` }, 500);
  });
  return calls;
}

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  // The Toaster lives in the dashboard layout in the app, so tests mount it next to the screen.
  return render(
    <QueryClientProvider client={client}>
      {ui}
      <Toaster />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  pushMock.mockReset();
  vi.restoreAllMocks();
  useToastStore.getState().clear();
  useAuthStore.setState({ token: "token-abc", user: null, hasHydrated: true });
});

describe("LeadCreateForm", () => {
  it("sends the typed lead and reports the created lead", async () => {
    const user = userEvent.setup();
    const onCreated = vi.fn();
    const calls = mockApi((url, init) => {
      if (url.endsWith("/api/v1/leads/sources")) {
        return json([{ id: 1, code: "whatsapp", label: "WhatsApp" }]);
      }
      if (url.includes("/contacts/duplicates")) {
        return json([]);
      }
      if (url.endsWith("/api/v1/leads") && init?.method === "POST") {
        return json(LEAD, 201);
      }
      return undefined;
    });

    renderWithQuery(<LeadCreateForm onCreated={onCreated} onCancel={vi.fn()} />);
    await user.type(screen.getByLabelText("Lead title"), " 3 bed flat in Dhanmondi ");
    await user.type(screen.getByLabelText("Customer name"), "Rahim Uddin");
    await user.type(screen.getByLabelText("Phone"), "01712-345678");
    await screen.findByRole("option", { name: "WhatsApp" });
    await user.selectOptions(screen.getByLabelText("Source"), "1");
    await user.type(screen.getByLabelText("Maximum budget (BDT)"), "8000000");
    await user.click(screen.getByRole("button", { name: "Save lead" }));

    await waitFor(() => expect(onCreated).toHaveBeenCalledWith(LEAD));
    expect(screen.getByRole("status")).toHaveTextContent("Lead created.");
    const post = calls.find((call) => call.init?.method === "POST");
    expect(JSON.parse(String(post?.init?.body))).toEqual({
      title: "3 bed flat in Dhanmondi",
      contact: {
        full_name: "Rahim Uddin",
        phone: "01712-345678",
        email: null,
        company_name: null,
      },
      source_id: 1,
      requirements: null,
      budget_min: null,
      budget_max: "8000000",
    });
    expect(new Headers(post?.init?.headers).get("Authorization")).toBe(
      "Bearer token-abc",
    );
  });

  it("warns about an existing contact without blocking the save", async () => {
    const user = userEvent.setup();
    const calls = mockApi((url) => {
      if (url.endsWith("/api/v1/leads/sources")) {
        return json([]);
      }
      if (url.includes("/contacts/duplicates")) {
        return json([
          {
            contact_id: "contact-9",
            full_name: "Rahim Uddin",
            company_name: "Uddin Traders",
            owner_name: "Rep A",
            matched_on: ["phone"],
            can_view: false,
          },
        ]);
      }
      return undefined;
    });

    renderWithQuery(<LeadCreateForm onCreated={vi.fn()} onCancel={vi.fn()} />);
    await user.type(screen.getByLabelText("Phone"), "0171");
    await user.tab();
    expect(calls.some((call) => call.url.includes("duplicates"))).toBe(false);

    await user.type(screen.getByLabelText("Phone"), "2345678");
    await user.tab();

    expect(await screen.findByRole("status")).toHaveTextContent(
      "Rahim Uddin, Uddin Traders (owner: Rep A)",
    );
    const lookup = calls.find((call) => call.url.includes("duplicates"));
    expect(lookup?.url).toContain("phone=01712345678");
    expect(screen.getByRole("button", { name: "Save lead" })).toBeEnabled();
  });

  it("stops an inverted budget locally and shows API errors", async () => {
    const user = userEvent.setup();
    const calls = mockApi((url, init) => {
      if (url.endsWith("/api/v1/leads/sources")) {
        return json([]);
      }
      if (init?.method === "POST") {
        return json({ detail: "Not a valid Bangladeshi mobile number." }, 422);
      }
      return undefined;
    });

    renderWithQuery(<LeadCreateForm onCreated={vi.fn()} onCancel={vi.fn()} />);
    await user.type(screen.getByLabelText("Lead title"), "Office space");
    await user.type(screen.getByLabelText("Customer name"), "Karim Mia");
    await user.type(screen.getByLabelText("Minimum budget (BDT)"), "900");
    await user.type(screen.getByLabelText("Maximum budget (BDT)"), "100");
    await user.click(screen.getByRole("button", { name: "Save lead" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Maximum budget cannot be lower than minimum budget.",
    );
    expect(calls.some((call) => call.init?.method === "POST")).toBe(false);

    await user.clear(screen.getByLabelText("Maximum budget (BDT)"));
    await user.click(screen.getByRole("button", { name: "Save lead" }));
    // The first error toast is still on screen, so both are listed.
    expect(
      await screen.findByText("Not a valid Bangladeshi mobile number."),
    ).toBeInTheDocument();
    expect(screen.getAllByRole("alert")).toHaveLength(2);
  });
});

describe("LeadsBoard", () => {
  it("lists leads, filters by status and loads the next page", async () => {
    const user = userEvent.setup();
    const calls = mockApi((url) => {
      if (!url.includes("/api/v1/leads?")) {
        return undefined;
      }
      if (url.includes("cursor=next-1")) {
        return json({
          items: [{ ...LEAD, id: "lead-2", title: "Shop in Gulshan" }],
          next_cursor: null,
        });
      }
      if (url.includes("status=qualified")) {
        return json({ items: [], next_cursor: null });
      }
      return json({ items: [LEAD], next_cursor: "next-1" });
    });

    renderWithQuery(<LeadsBoard />);

    const link = await screen.findByRole("link", { name: "3 bed flat in Dhanmondi" });
    expect(link).toHaveAttribute("href", "/leads/lead-1");
    expect(screen.getByText("+8801712345678")).toBeInTheDocument();
    expect(screen.getByText("BDT 70,00,000 to 80,00,000")).toBeInTheDocument();
    expect(screen.getByText("Sales Rep")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByRole("link", { name: "Shop in Gulshan" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Load more" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Qualified" }));
    expect(screen.getByRole("button", { name: "Qualified" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(await screen.findByText("No leads match these filters.")).toBeInTheDocument();
    expect(calls.at(-1)?.url).toContain("status=qualified");
    // Without a manager or admin role there is nothing to filter by owner.
    expect(screen.queryByLabelText("Owner")).not.toBeInTheDocument();
    expect(calls.some((call) => call.url.endsWith("/auth/users"))).toBe(false);
  });

  it("filters by source and owner for a manager and clears every filter", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({ token: "token-abc", hasHydrated: true, user: MANAGER });
    const calls = mockApi((url) => {
      if (url.endsWith("/api/v1/leads/sources")) {
        return json([{ id: 1, code: "whatsapp", label: "WhatsApp" }]);
      }
      if (url.endsWith("/api/v1/auth/users")) {
        return json([{ ...MANAGER, id: "u1", full_name: "Rep One", role: "sales_rep" }]);
      }
      return url.includes("/api/v1/leads?")
        ? json({ items: [LEAD], next_cursor: null })
        : undefined;
    });

    renderWithQuery(<LeadsBoard />);
    await screen.findByRole("option", { name: "WhatsApp" });
    await screen.findByRole("option", { name: "Rep One" });
    expect(screen.queryByRole("button", { name: "Clear filters" })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Source"), "1");
    await user.selectOptions(screen.getByLabelText("Owner"), "u1");
    await waitFor(() =>
      expect(
        calls.some(
          (call) => call.url.includes("source_id=1") && call.url.includes("owner_id=u1"),
        ),
      ).toBe(true),
    );

    await user.click(screen.getByRole("button", { name: "Clear filters" }));
    expect(screen.getByLabelText("Source")).toHaveValue("");
    expect(screen.getByLabelText("Owner")).toHaveValue("");
    expect(screen.getByRole("button", { name: "All" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });

  it("shows cards with status and budget on a phone", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: false,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    try {
      mockApi((url) =>
        url.includes("/api/v1/leads?")
          ? json({ items: [LEAD], next_cursor: null })
          : undefined,
      );
      const view = renderWithQuery(<LeadsBoard />);
      const card = (
        await screen.findByRole("link", { name: "3 bed flat in Dhanmondi" })
      ).closest("li");
      expect(screen.queryByRole("table")).not.toBeInTheDocument();
      expect(card).toHaveTextContent("New");
      expect(card).toHaveTextContent("BDT 70,00,000 to 80,00,000");
      view.unmount();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("asks before discarding a half typed lead", async () => {
    const user = userEvent.setup();
    mockApi((url) => {
      if (url.includes("/api/v1/leads?")) {
        return json({ items: [], next_cursor: null });
      }
      return url.endsWith("/api/v1/leads/sources") ? json([]) : undefined;
    });

    renderWithQuery(<LeadsBoard />);
    await user.click(screen.getByRole("button", { name: "New lead" }));
    expect(screen.getByLabelText("Lead title")).toHaveFocus();
    await user.keyboard("Shop");

    await user.keyboard("{Escape}");
    expect(
      screen.getByRole("alertdialog", { name: "Discard this lead?" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Keep editing" }));
    expect(screen.getByLabelText("Lead title")).toHaveValue("Shop");

    await user.click(screen.getByRole("button", { name: "Cancel" }));
    await user.click(screen.getByRole("button", { name: "Discard" }));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "New lead" })).toHaveFocus();
  });

  it("shows the empty state and opens the new lead form", async () => {
    const user = userEvent.setup();
    mockApi((url) => {
      if (url.includes("/api/v1/leads?")) {
        return json({ items: [], next_cursor: null });
      }
      if (url.endsWith("/api/v1/leads/sources")) {
        return json([]);
      }
      return undefined;
    });

    renderWithQuery(<LeadsBoard />);
    expect(
      await screen.findByText("No leads yet. Create the first one with New lead."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "New lead" }));
    expect(screen.getByRole("form", { name: "New lead" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("form", { name: "New lead" })).not.toBeInTheDocument();
  });

  it("tells the user when leads cannot be loaded", async () => {
    mockApi(() => json({ detail: "Server error" }, 500));
    renderWithQuery(<LeadsBoard />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Leads could not be loaded.",
    );
  });
});

describe("LeadDetail", () => {
  it("keeps the saved message after the lead version changes", async () => {
    const user = userEvent.setup();
    const calls = mockApi((url, init) => {
      if (url.endsWith("/api/v1/leads/lead-1") && init?.method === "PATCH") {
        return json({ ...LEAD, status: "contacted", version: 2 });
      }
      if (url.endsWith("/api/v1/leads/lead-1")) {
        return json(LEAD);
      }
      return undefined;
    });

    renderWithQuery(<LeadDetail leadId="lead-1" />);
    await screen.findByRole("heading", { name: "3 bed flat in Dhanmondi" });
    expect(screen.queryByRole("form", { name: "Assign lead" })).not.toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Status"), "contacted");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(await screen.findByRole("status")).toHaveTextContent("Changes saved.");
    await user.click(screen.getByRole("button", { name: "Dismiss message" }));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    const patch = calls.find((call) => call.init?.method === "PATCH");
    expect(JSON.parse(String(patch?.init?.body))).toMatchObject({
      version: 1,
      status: "contacted",
    });
    expect(screen.getByLabelText("Status")).toHaveValue("contacted");
  });

  it("shows the stale version message and the assignment panel for a manager", async () => {
    const user = userEvent.setup();
    useAuthStore.setState({
      token: "token-abc",
      hasHydrated: true,
      user: MANAGER,
    });
    mockApi((url, init) => {
      if (url.endsWith("/api/v1/auth/users")) {
        return json([]);
      }
      if (init?.method === "PATCH") {
        return json(
          { detail: "This lead was changed by someone else. Reload it and try again." },
          409,
        );
      }
      if (url.endsWith("/api/v1/leads/lead-1")) {
        return json(LEAD);
      }
      return undefined;
    });

    renderWithQuery(<LeadDetail leadId="lead-1" />);
    await screen.findByRole("heading", { name: "3 bed flat in Dhanmondi" });
    expect(screen.getByRole("form", { name: "Assign lead" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This lead was changed by someone else.",
    );
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("explains a lead the user cannot open", async () => {
    mockApi(() => json({ detail: "Lead not found." }, 404));
    renderWithQuery(<LeadDetail leadId="lead-9" />);
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "This lead does not exist or you do not have access to it.",
    );
  });

  it("deletes only after the user confirms", async () => {
    const user = userEvent.setup();
    const calls = mockApi((url, init) => {
      if (init?.method === "DELETE") {
        return new Response(null, { status: 204 });
      }
      if (url.endsWith("/api/v1/leads/lead-1")) {
        return json(LEAD);
      }
      return undefined;
    });
    const deletes = () => calls.filter((call) => call.init?.method === "DELETE");

    renderWithQuery(<LeadDetail leadId="lead-1" />);
    await screen.findByRole("heading", { name: "3 bed flat in Dhanmondi" });
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    // Cancel, Escape and a click outside all close the dialog without deleting.
    await user.click(screen.getByRole("button", { name: "Delete lead" }));
    const dialog = screen.getByRole("alertdialog", { name: "Are you sure?" });
    expect(dialog).toHaveTextContent('"3 bed flat in Dhanmondi" will be deleted');
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Delete lead" }));
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(deletes()).toHaveLength(0);
    expect(pushMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Delete lead" }));
    await user.click(screen.getByRole("button", { name: "Yes, delete" }));

    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/leads"));
    expect(deletes()).toHaveLength(1);
    expect(deletes()[0].url).toContain("/api/v1/leads/lead-1");
    expect(screen.getByRole("status")).toHaveTextContent("Lead deleted.");
  });

  it("removes a deleted lead from the cached list straight away", async () => {
    const user = userEvent.setup();
    let deleted = false;
    mockApi((url, init) => {
      if (init?.method === "DELETE") {
        deleted = true;
        return new Response(null, { status: 204 });
      }
      if (url.includes("/api/v1/leads?")) {
        // A slow refetch: the cache has to be right before this answer arrives.
        return json({ items: deleted ? [] : [LEAD], next_cursor: null });
      }
      if (url.endsWith("/api/v1/leads/lead-1")) {
        return json(LEAD);
      }
      return undefined;
    });
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false, staleTime: 60_000 } },
    });
    const view = render(
      <QueryClientProvider client={client}>
        <LeadsBoard />
      </QueryClientProvider>,
    );
    await screen.findByRole("link", { name: "3 bed flat in Dhanmondi" });
    view.unmount();

    render(
      <QueryClientProvider client={client}>
        <LeadDetail leadId="lead-1" />
      </QueryClientProvider>,
    );
    await user.click(await screen.findByRole("button", { name: "Delete lead" }));
    await user.click(screen.getByRole("button", { name: "Yes, delete" }));
    await waitFor(() => expect(pushMock).toHaveBeenCalledWith("/leads"));

    const cached = client.getQueriesData<{ pages: Array<{ items: Lead[] }> }>({
      queryKey: ["leads", "list"],
    });
    expect(cached).toHaveLength(1);
    expect(cached[0][1]?.pages.flatMap((page) => page.items)).toEqual([]);
  });

  it("keeps the lead and shows an error toast when the delete fails", async () => {
    const user = userEvent.setup();
    mockApi((url, init) => {
      if (init?.method === "DELETE") {
        return json({ detail: "Lead not found." }, 404);
      }
      if (url.endsWith("/api/v1/leads/lead-1")) {
        return json(LEAD);
      }
      return undefined;
    });

    renderWithQuery(<LeadDetail leadId="lead-1" />);
    await screen.findByRole("heading", { name: "3 bed flat in Dhanmondi" });
    await user.click(screen.getByRole("button", { name: "Delete lead" }));
    await user.click(screen.getByRole("button", { name: "Yes, delete" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("Lead not found.");
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
    expect(pushMock).not.toHaveBeenCalled();
  });
});
