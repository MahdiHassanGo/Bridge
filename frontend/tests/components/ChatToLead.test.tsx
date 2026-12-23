import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Toaster } from "@/components/ui/Toaster";
import { ChatToLead } from "@/features/chat-to-lead/components/ChatToLead";
import { useToastStore } from "@/stores/toast-store";
import type { Capture } from "@/types/capture";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const CAPTURE: Capture = {
  id: "imp-1",
  status: "pending",
  channel: "whatsapp",
  raw_text: "vai 3 bed er flat lagbe, 01700-000001",
  suggested_title: "3 bed er flat",
  fields: {
    name: null,
    phone: "+8801700000001",
    email: null,
    requirement: "3 bed er flat lagbe",
    budget_min: null,
    budget_max: "8000000",
    budget_text: "budget 80 lakh",
    urgency: "high",
    follow_up_date: "2026-12-25",
    follow_up_time: null,
    follow_up_note: "sukrobar bikale",
    language: "banglish",
  },
  confidence: { phone: 0.98, budget: 0.6 },
  low_confidence: ["budget"],
  notes: {},
  engine: "rules",
  fallback_reason: null,
  extraction_ok: true,
  duplicates: [],
  already_saved_to: null,
  confirmed_lead: null,
  confirmed_action: null,
  created_at: "2026-12-20T10:00:00Z",
};
const DUPLICATE = {
  contact_id: "c1",
  full_name: "Rahim Test",
  company_name: null,
  owner_name: "Sales Rep",
  matched_on: ["phone" as const],
  can_view: true,
  leads: [{ id: "lead-9", title: "Old flat enquiry", status: "new" }],
};
const RESULT = {
  import_id: "imp-1",
  lead: { id: "lead-1", title: "3 bed er flat", status: "new" },
  action: "created",
  already_confirmed: false,
};

function json(body: unknown, status = 200) {
  return new Response(body === null ? null : JSON.stringify(body), { status });
}

interface Call {
  url: string;
  method: string;
  body: Record<string, unknown> | null;
}

function setup(
  route: (call: Call) => Response | Promise<Response> | undefined = () => undefined,
  { search = "import=imp-1", capture = CAPTURE, engine = "rules" } = {},
) {
  nav.search = search;
  const calls: Call[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const call: Call = {
      url: String(input).replace(/^.*\/leads\/capture/, ""),
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : null,
    };
    calls.push(call);
    const routed = await route(call);
    if (routed) return routed;
    if (call.url === "/settings") return json({ engine });
    if (call.url.includes("/duplicates")) return json([]);
    if (call.url === "/imp-1") return json(capture);
    if (call.url === "/extract") return json(capture, 201);
    if (call.url === "/imp-1/confirm") return json(RESULT);
    return json(null, 204);
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <ChatToLead />
      <Toaster />
    </QueryClientProvider>,
  );
  return { calls, user: userEvent.setup() };
}

beforeEach(() => {
  vi.restoreAllMocks();
  nav.replace.mockReset();
  useToastStore.getState().clear();
});

describe("paste step", () => {
  it("refuses an empty chat and keeps the focus on the text box", async () => {
    const { calls, user } = setup(undefined, { search: "" });
    await screen.findByText(/not\s+sent to any outside service/);
    await user.type(screen.getByLabelText("Conversation"), "   ");
    await user.click(screen.getByRole("button", { name: "Read chat" }));
    expect(screen.getByText("Paste a conversation first.")).toBeInTheDocument();
    expect(screen.getByLabelText("Conversation")).toHaveFocus();
    expect(calls.some((call) => call.url === "/extract")).toBe(false);
  });

  it("refuses a chat over the limit without cutting it", async () => {
    const { calls, user } = setup(undefined, { search: "" });
    await screen.findByText(/not\s+sent to any outside service/);
    await user.click(screen.getByLabelText("Conversation"));
    await user.paste("a".repeat(10_001));
    await user.click(screen.getByRole("button", { name: "Read chat" }));
    expect(screen.getByText(/This chat is too long/)).toBeInTheDocument();
    expect(screen.getByText("10,001 / 10,000")).toBeInTheDocument();
    expect(calls.some((call) => call.url === "/extract")).toBe(false);
  });

  it("sends the chat and opens the review", async () => {
    const { calls, user } = setup(undefined, { search: "" });
    await screen.findByText(/not\s+sent to any outside service/);
    await user.click(screen.getByRole("radio", { name: "SMS" }));
    await user.type(screen.getByLabelText("Conversation"), "flat lagbe");
    await user.click(screen.getByRole("button", { name: "Read chat" }));
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith("/leads/capture?import=imp-1"),
    );
    expect(calls.find((call) => call.url === "/extract")?.body).toEqual({
      text: "flat lagbe",
      channel: "sms",
    });
  });

  it("says that the text goes to Google when Gemini is on", async () => {
    setup(undefined, { search: "", engine: "gemini" });
    expect(await screen.findByText(/this text is sent to Google Gemini/)).toBeInTheDocument();
    expect(screen.getByText(/do not paste real customer information/)).toBeInTheDocument();
  });

  it("keeps the text when reading fails", async () => {
    const { user } = setup(
      ({ url }) => (url === "/extract" ? json({ detail: "Server problem." }, 500) : undefined),
      { search: "" },
    );
    await screen.findByText(/not\s+sent to any outside service/);
    await user.type(screen.getByLabelText("Conversation"), "flat lagbe");
    await user.click(screen.getByRole("button", { name: "Read chat" }));
    expect(await screen.findByText("Server problem.")).toBeInTheDocument();
    expect(screen.getByLabelText("Conversation")).toHaveValue("flat lagbe");
  });
});

describe("review step", () => {
  it("highlights unsure fields, explains empty ones and names the engine", async () => {
    const { user } = setup();
    const budget = await screen.findByLabelText("Maximum budget (BDT)");
    expect(budget).toHaveValue(8000000);
    expect(budget).toHaveAccessibleDescription("Not sure. Please check.");
    expect(budget.className).toContain("border-amber-400");
    expect(screen.getByLabelText("Phone").className).not.toContain("border-amber-400");
    expect(screen.getByLabelText("Customer name")).toHaveAccessibleDescription(
      "Not found in the chat",
    );
    expect(screen.getByText("Friday, 25 December 2026")).toBeInTheDocument();
    expect(screen.getByText("Read by built-in rules")).toBeInTheDocument();

    await user.type(budget, "0");
    expect(budget.className).not.toContain("border-amber-400");
  });

  it("says when Gemini failed and the rules took over", async () => {
    setup(undefined, { capture: { ...CAPTURE, fallback_reason: "quota" } });
    expect(await screen.findByText(/Gemini has reached its request limit/)).toBeInTheDocument();
    expect(screen.getByText("Read by built-in rules")).toBeInTheDocument();
  });

  it("shows Gemini as the reader when it read the chat", async () => {
    setup(undefined, { capture: { ...CAPTURE, engine: "gemini" } });
    expect(await screen.findByText("Read by Gemini")).toBeInTheDocument();
  });

  it("blocks saving without a name, phone or email", async () => {
    const { calls, user } = setup();
    await user.clear(await screen.findByLabelText("Phone"));
    await user.click(screen.getByRole("button", { name: "Save as new lead" }));
    expect(screen.getByText("Enter the customer's name.")).toBeInTheDocument();
    expect(
      screen.getByText("Add a phone number or an email before saving."),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Customer name")).toHaveFocus();
    expect(calls.some((call) => call.url.endsWith("/confirm"))).toBe(false);
  });

  it("saves once on a double click and shows the saved lead", async () => {
    let release: (value: Response) => void = () => undefined;
    const { calls, user } = setup(({ url }) =>
      url.endsWith("/confirm")
        ? (new Promise<Response>((resolve) => (release = resolve)) as never)
        : undefined,
    );
    await user.type(await screen.findByLabelText("Customer name"), "Rafi Test");
    await user.dblClick(screen.getByRole("button", { name: "Save as new lead" }));
    const confirms = calls.filter((call) => call.url.endsWith("/confirm"));
    expect(confirms).toHaveLength(1);
    expect(confirms[0].body).toMatchObject({
      action: "create",
      name: "Rafi Test",
      phone: "+8801700000001",
      email: null,
      budget_max: "8000000",
      follow_up_date: "2026-12-25",
      language: "banglish",
    });
    release(json(RESULT));
    expect(await screen.findByRole("link", { name: "Open lead" })).toHaveAttribute(
      "href",
      "/leads/lead-1",
    );
  });

  it("makes the user choose when the customer already exists", async () => {
    const { calls, user } = setup(undefined, {
      capture: { ...CAPTURE, duplicates: [DUPLICATE] },
    });
    await user.click(await screen.findByRole("button", { name: "Save as new lead" }));
    expect(screen.getByText("Choose where this chat should go.")).toBeInTheDocument();

    // Adding to an existing lead needs no name.
    await user.click(screen.getByRole("radio", { name: /Add to existing lead: Old flat/ }));
    await user.click(screen.getByRole("button", { name: "Add chat to lead" }));
    await waitFor(() =>
      expect(calls.find((call) => call.url.endsWith("/confirm"))?.body).toMatchObject({
        action: "attach",
        lead_id: "lead-9",
      }),
    );
  });

  it("can open a new lead for the existing contact", async () => {
    const { calls, user } = setup(undefined, {
      capture: { ...CAPTURE, duplicates: [DUPLICATE] },
    });
    await user.click(await screen.findByRole("radio", { name: /New lead for Rahim Test/ }));
    await user.click(screen.getByRole("button", { name: "Save as new lead" }));
    await waitFor(() =>
      expect(calls.find((call) => call.url.endsWith("/confirm"))?.body).toMatchObject({
        action: "create",
        contact_id: "c1",
      }),
    );
  });

  it("offers no choice for another rep's customer", async () => {
    setup(undefined, {
      capture: { ...CAPTURE, duplicates: [{ ...DUPLICATE, can_view: false, leads: [] }] },
    });
    const box = await screen.findByRole("region", { name: "Possible duplicates" });
    expect(within(box).getByText(/You cannot open this contact/)).toBeInTheDocument();
    expect(within(box).queryByRole("radio")).not.toBeInTheDocument();
  });

  it("looks for duplicates again after the phone is corrected", async () => {
    const { calls, user } = setup(({ url }) =>
      url.includes("/duplicates") ? json([DUPLICATE]) : undefined,
    );
    const phone = await screen.findByLabelText("Phone");
    expect(calls.some((call) => call.url.includes("/duplicates"))).toBe(false);
    await user.clear(phone);
    await user.type(phone, "01800000002");
    await user.tab();
    expect(await screen.findByText(/may already be in the CRM/)).toBeInTheDocument();
    expect(calls.at(-1)?.url).toBe("/imp-1/duplicates?phone=01800000002");
  });

  it("asks before discarding", async () => {
    const { calls, user } = setup();
    await user.click(await screen.findByRole("button", { name: "Discard chat" }));
    const dialog = screen.getByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Keep reviewing" }));
    expect(calls.some((call) => call.method === "POST")).toBe(false);

    await user.click(screen.getByRole("button", { name: "Discard chat" }));
    await user.click(screen.getByRole("button", { name: "Discard" }));
    await waitFor(() => expect(nav.replace).toHaveBeenCalledWith("/leads/capture"));
    expect(calls.at(-1)?.url).toBe("/imp-1/discard");
  });

  it("explains a chat that is gone", async () => {
    setup(({ url }) =>
      url === "/imp-1" ? json({ detail: "Chat not found." }, 404) : undefined,
    );
    expect(await screen.findByText(/This chat was discarded/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Paste a chat" })).toBeInTheDocument();
  });
});

describe("saved step", () => {
  it("deletes the chat text only after a confirmation", async () => {
    const { calls, user } = setup(undefined, {
      capture: {
        ...CAPTURE,
        status: "confirmed",
        confirmed_action: "created",
        confirmed_lead: RESULT.lead,
      },
    });
    await user.click(await screen.findByRole("button", { name: "Delete chat text" }));
    expect(calls.some((call) => call.method === "DELETE")).toBe(false);
    await user.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(
      await screen.findByText("The original chat text has been deleted."),
    ).toBeInTheDocument();
    expect(calls.at(-1)).toMatchObject({ method: "DELETE", url: "/imp-1/text" });
  });
});
