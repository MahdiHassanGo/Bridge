import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Toaster } from "@/components/ui/Toaster";
import { Assistant } from "@/features/chatbot/components/Assistant";
import type { AskResponse, ChatMessage } from "@/features/chatbot/types";
import { useAuthStore } from "@/stores/auth-store";
import { useToastStore } from "@/stores/toast-store";

const nav = vi.hoisted(() => ({ search: "", replace: vi.fn() }));

vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace: nav.replace, push: vi.fn() }),
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const SESSION = {
  id: "s1",
  title: "How many leads do I have?",
  updated_at: "2026-12-20T06:00:00Z",
};
const QUESTION: ChatMessage = {
  id: "m1",
  role: "user",
  content: "How many leads do I have?",
  records: [],
  filters: [],
  engine: null,
  fallback_reason: null,
  asks_which: false,
  suggestions: [],
  created_at: "2026-12-20T06:00:00Z",
};
const ANSWER: ChatMessage = {
  id: "m2",
  role: "assistant",
  content: "5 leads found.\n- Rahim Uddin\n- <img src=x onerror=alert(1)>",
  records: [
    {
      type: "lead",
      id: "lead-1",
      label: "3 bed flat in Dhanmondi",
      detail: "Rahim Uddin · Qualified",
      lead_id: "lead-1",
    },
    {
      type: "deal",
      id: "deal-7",
      label: "Warehouse racks deal",
      detail: "Lost",
      lead_id: null,
    },
  ],
  filters: ["Owner: you", "Created: All time"],
  engine: "gemini",
  fallback_reason: null,
  asks_which: false,
  suggestions: [],
  created_at: "2026-12-20T06:00:01Z",
};
const RESULT: AskResponse = {
  session: SESSION,
  question: QUESTION,
  answer: ANSWER,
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
  route: (call: Call) => Response | undefined = () => undefined,
  { search = "", engine = "rules", role = "sales_rep" } = {},
) {
  nav.search = search;
  useAuthStore.setState({
    token: "t",
    user: {
      id: "u1",
      email: "rep@example.com",
      full_name: "Rep",
      role,
    } as never,
  });
  const calls: Call[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const call: Call = {
      url: String(input).replace(/^.*\/assistant/, ""),
      method: init?.method ?? "GET",
      body: init?.body ? JSON.parse(String(init.body)) : null,
    };
    calls.push(call);
    const routed = route(call);
    if (routed) return routed;
    if (call.url === "/settings") return json({ engine });
    if (call.url === "/sessions") return json([]);
    if (call.url === "/messages") return json(RESULT, 201);
    if (call.url === "/sessions/s1" && call.method === "GET")
      return json({ ...SESSION, messages: [QUESTION, ANSWER] });
    return json(null, 204);
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <Assistant />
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

describe("asking", () => {
  it("refuses an empty question without calling the server", async () => {
    const { calls, user } = setup();
    await screen.findByRole("list", { name: "Example questions" });
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(screen.getByText("Type a question first.")).toBeInTheDocument();
    expect(screen.getByLabelText("Your question")).toHaveFocus();
    expect(calls.some((call) => call.url === "/messages")).toBe(false);
  });

  it("refuses a question over the limit", async () => {
    const { calls, user } = setup();
    await user.click(screen.getByLabelText("Your question"));
    await user.paste("a".repeat(501));
    await user.click(screen.getByRole("button", { name: "Ask" }));
    expect(
      screen.getByText("Keep the question under 500 characters."),
    ).toBeInTheDocument();
    expect(calls.some((call) => call.url === "/messages")).toBe(false);
  });

  it("sends with Enter, opens the new chat and shows the answer", async () => {
    const { calls, user } = setup();
    await user.type(
      screen.getByLabelText("Your question"),
      "How many leads do I have?{Enter}",
    );
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith("/assistant?chat=s1"),
    );
    expect(calls.find((call) => call.url === "/messages")?.body).toEqual({
      question: "How many leads do I have?",
    });
    expect(screen.getByLabelText("Your question")).toHaveValue("");
  });

  it("keeps a new line with Shift+Enter", async () => {
    const { calls, user } = setup();
    await user.type(
      screen.getByLabelText("Your question"),
      "line one{Shift>}{Enter}{/Shift}two",
    );
    expect(screen.getByLabelText("Your question")).toHaveValue("line one\ntwo");
    expect(calls.some((call) => call.url === "/messages")).toBe(false);
  });

  it("asks an example question with one click", async () => {
    const { calls, user } = setup();
    await user.click(
      await screen.findByRole("button", { name: "How many leads do I have?" }),
    );
    await waitFor(() =>
      expect(calls.some((call) => call.url === "/messages")).toBe(true),
    );
  });

  it("shows examples for managers too", async () => {
    setup(undefined, { role: "manager" });
    expect(
      await screen.findByRole("button", {
        name: "Compare the performance of my sales reps",
      }),
    ).toBeInTheDocument();
  });

  it("keeps a refused question in the chat, to send again or to change", async () => {
    let refuse = true;
    const { calls, user } = setup((call) =>
      call.url === "/messages" && refuse
        ? json({ detail: "Too many requests." }, 429)
        : undefined,
    );
    const input = screen.getByLabelText("Your question");
    await user.type(input, "amar lead?{Enter}");

    const log = await screen.findByRole("log", { name: "Conversation" });
    expect(
      await within(log).findByText(/Not sent\. You asked many questions/),
    ).toBeInTheDocument();
    expect(within(log).getByText("amar lead?")).toBeInTheDocument();
    expect(input).toHaveValue("");

    await user.click(within(log).getByRole("button", { name: "Edit question" }));
    expect(input).toHaveValue("amar lead?");
    expect(input).toHaveFocus();
    expect(screen.queryByText(/Not sent\./)).toBeNull();

    await user.type(input, "{Enter}");
    await screen.findByText(/Not sent\./);
    refuse = false;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await waitFor(() =>
      expect(nav.replace).toHaveBeenCalledWith("/assistant?chat=s1"),
    );
    expect(screen.queryByText(/Not sent\./)).toBeNull();
    expect(
      calls
        .filter((call) => call.url === "/messages")
        .map((call) => call.body?.question),
    ).toEqual(["amar lead?", "amar lead?", "amar lead?"]);
  });

  it("adds a follow-up to the open chat", async () => {
    const { calls, user } = setup(
      (call) =>
        call.url === "/messages"
          ? json(
              {
                session: SESSION,
                question: { ...QUESTION, id: "m3", content: "tar phone?" },
                answer: {
                  ...ANSWER,
                  id: "m4",
                  content: "Rahim Uddin\n- Phone: +8801700100001",
                },
              },
              201,
            )
          : undefined,
      { search: "chat=s1" },
    );
    await screen.findByText("5 leads found.");
    await user.type(
      screen.getByLabelText("Your question"),
      "tar phone?{Enter}",
    );
    await waitFor(() =>
      expect(calls.find((call) => call.url === "/messages")?.body).toEqual({
        question: "tar phone?",
        session_id: "s1",
      }),
    );
    expect(
      await screen.findByText("Phone: +8801700100001"),
    ).toBeInTheDocument();
    expect(screen.getByText("5 leads found.")).toBeInTheDocument();
    expect(nav.replace).not.toHaveBeenCalled();
  });
});

describe("answers", () => {
  it("shows text, records with links, filters and who read the question", async () => {
    setup(undefined, { search: "chat=s1" });
    const log = await screen.findByRole("log", { name: "Conversation" });
    expect(within(log).getByText("5 leads found.")).toBeInTheDocument();
    expect(within(log).getByText("Rahim Uddin")).toBeInTheDocument();
    // CRM text is shown as text, never run as HTML.
    expect(
      within(log).getByText("<img src=x onerror=alert(1)>"),
    ).toBeInTheDocument();
    expect(log.querySelector("img")).toBeNull();
    const link = within(log).getByRole("link", {
      name: /3 bed flat in Dhanmondi/,
    });
    expect(link).toHaveAttribute("href", "/leads/lead-1");
    expect(
      within(log).getByText("Warehouse racks deal").closest("a"),
    ).toBeNull();
    const filters = within(log).getByRole("list", { name: "Filters used" });
    expect(
      within(filters)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(["Owner: you", "Created: All time"]);
    // Records are numbered, so "the second one" can be asked for.
    const records = within(log).getAllByRole("list")[1];
    expect(
      within(records)
        .getAllByRole("listitem")
        .map((item) => item.textContent?.slice(0, 1)),
    ).toEqual(["1", "2"]);
    // Which engine read the question is the server's business, not the reader's.
    expect(within(log).queryByText(/understood by/)).toBeNull();
  });

  it("shows a record's status, stage and amount in columns", async () => {
    setup(
      (call) =>
        call.url === "/sessions/s1"
          ? json({
              ...SESSION,
              messages: [
                QUESTION,
                {
                  ...ANSWER,
                  records: [
                    {
                      ...ANSWER.records[0],
                      detail: "Rahim Uddin · Qualified · BDT 80,00,000",
                      customer: "Rahim Uddin",
                      owner: null,
                      status: "qualified",
                      stage: null,
                      amount: "BDT 80,00,000",
                    },
                    {
                      ...ANSWER.records[1],
                      detail: "Karim Mia · Proposal Sent · BDT 5,00,000 · Sohel Rana",
                      customer: "Karim Mia",
                      owner: "Sohel Rana",
                      status: null,
                      stage: "Proposal Sent",
                      amount: "BDT 5,00,000",
                    },
                  ],
                },
              ],
            })
          : undefined,
      { search: "chat=s1" },
    );
    const log = await screen.findByRole("log", { name: "Conversation" });
    const rows = within(within(log).getAllByRole("list")[1]).getAllByRole(
      "listitem",
    );
    // The lead: its status as the badge the Leads page uses, its budget apart.
    expect(within(rows[0]).getByText("Qualified")).toHaveClass(
      "bg-emerald-50",
    );
    expect(within(rows[0]).getByText("BDT 80,00,000")).toBeInTheDocument();
    expect(within(rows[0]).getByText("Lead · Rahim Uddin")).toBeInTheDocument();
    // The deal: its stage, its amount, and who owns it.
    expect(within(rows[1]).getByText("Proposal Sent")).toBeInTheDocument();
    expect(within(rows[1]).getByText("BDT 5,00,000")).toBeInTheDocument();
    expect(
      within(rows[1]).getByText("Deal · Karim Mia · Sohel Rana"),
    ).toBeInTheDocument();
    // The one line that held all of it is not shown a second time.
    expect(within(log).queryByText(/Rahim Uddin · Qualified/)).toBeNull();
  });

  it("keeps the one-line detail for an answer saved before the columns", async () => {
    setup(undefined, { search: "chat=s1" });
    const log = await screen.findByRole("log", { name: "Conversation" });
    expect(
      within(log).getByText("Rahim Uddin · Qualified"),
    ).toBeInTheDocument();
    expect(within(log).getByText("Lost")).toBeInTheDocument();
  });

  it("answers the same way when the rules stood in for Gemini", async () => {
    setup(
      (call) =>
        call.url === "/sessions/s1"
          ? json({
              ...SESSION,
              messages: [
                QUESTION,
                { ...ANSWER, engine: "rules", fallback_reason: "quota" },
              ],
            })
          : undefined,
      { search: "chat=s1", engine: "gemini" },
    );
    const log = await screen.findByRole("log", { name: "Conversation" });
    expect(within(log).getByText("5 leads found.")).toBeInTheDocument();
    expect(within(log).queryByText(/Gemini|rules/)).toBeNull();
  });

  it("explains a chat that cannot be opened", async () => {
    const { user } = setup(
      (call) =>
        call.url === "/sessions/s1"
          ? json({ detail: "Chat not found." }, 404)
          : undefined,
      { search: "chat=s1" },
    );
    expect(
      await screen.findByText(/belongs to someone else/),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start a new chat" }));
    expect(nav.replace).toHaveBeenCalledWith("/assistant");
  });
});

describe("next steps", () => {
  const WHICH = {
    ...ANSWER,
    id: "m2",
    content: "2 customers match. Which one do you mean?",
    asks_which: true,
  };
  const DONE = {
    ...ANSWER,
    id: "m4",
    content: "Rahim Uddin",
    suggestions: ["What is this customer's budget?"],
  };

  it("picks a customer with one click, on the latest answer only", async () => {
    const { calls, user } = setup(
      (call) =>
        call.url === "/sessions/s1"
          ? json({ ...SESSION, messages: [QUESTION, WHICH] })
          : undefined,
      { search: "chat=s1" },
    );
    await user.click(
      await screen.findByRole("button", {
        name: "Choose number 2: Warehouse racks deal",
      }),
    );
    await waitFor(() =>
      expect(calls.find((call) => call.url === "/messages")?.body).toEqual({
        question: "2",
        session_id: "s1",
      }),
    );
  });

  it("offers next questions under the latest answer only", async () => {
    const older = { ...DONE, id: "m2", suggestions: ["Old question?"] };
    const { calls, user } = setup(
      (call) =>
        call.url === "/sessions/s1"
          ? json({
              ...SESSION,
              messages: [QUESTION, older, { ...QUESTION, id: "m3" }, DONE],
            })
          : undefined,
      { search: "chat=s1" },
    );
    const next = await screen.findByRole("list", { name: "Ask next" });
    expect(screen.queryByText("Old question?")).toBeNull();
    expect(screen.queryByRole("button", { name: /^Choose number/ })).toBeNull();
    await user.click(
      within(next).getByRole("button", {
        name: "What is this customer's budget?",
      }),
    );
    await waitFor(() =>
      expect(
        calls.find((call) => call.url === "/messages")?.body?.question,
      ).toBe("What is this customer's budget?"),
    );
  });

  it("shows a way back down after scrolling up in a long chat", async () => {
    const { user } = setup(undefined, { search: "chat=s1" });
    const log = await screen.findByRole("log", { name: "Conversation" });
    const box = log.parentElement?.parentElement as HTMLElement;
    const scrollTo = vi.fn();
    Object.defineProperties(box, {
      scrollHeight: { value: 2000 },
      clientHeight: { value: 500 },
      scrollTop: { value: 100, writable: true },
      scrollTo: { value: scrollTo },
    });
    expect(
      screen.queryByRole("button", { name: "Go to the latest message" }),
    ).toBeNull();
    fireEvent.scroll(box);
    await user.click(
      screen.getByRole("button", { name: "Go to the latest message" }),
    );
    expect(scrollTo).toHaveBeenCalledWith(
      expect.objectContaining({ top: 2000 }),
    );
    expect(
      screen.queryByRole("button", { name: "Go to the latest message" }),
    ).toBeNull();
  });

  it("says in one line that Google Gemini processes the questions", async () => {
    setup(undefined, { engine: "gemini" });
    const note = await screen.findByText(
      "Questions are processed by Google Gemini.",
    );
    expect(screen.getByLabelText("Your question")).toHaveAttribute(
      "aria-describedby",
      expect.stringContaining(note.id),
    );
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
  });

  it("shows no note when nothing leaves the Bridge server", async () => {
    setup();
    await screen.findByRole("list", { name: "Example questions" });
    expect(screen.queryByText(/Gemini/)).toBeNull();
  });

  it("keeps the page free of instructions and disclaimers", async () => {
    setup();
    await screen.findByRole("list", { name: "Example questions" });
    for (const text of [
      /Enter to send/,
      /Only you can see/,
      /Never changes/,
      /real customer details/,
      /free plan/,
    ])
      expect(screen.queryByText(text)).toBeNull();
  });
});

describe("working in a chat", () => {
  it("asks the same question again from the answer", async () => {
    const { calls, user } = setup(undefined, { search: "chat=s1" });
    const log = await screen.findByRole("log", { name: "Conversation" });
    await user.click(
      within(log).getByRole("button", { name: "Ask this question again" }),
    );
    await waitFor(() =>
      expect(calls.find((call) => call.url === "/messages")?.body).toEqual({
        question: QUESTION.content,
        session_id: "s1",
      }),
    );
  });

  it("copies the answer with the records and filters it used", async () => {
    const { user } = setup(undefined, { search: "chat=s1" });
    const writeText = vi
      .spyOn(navigator.clipboard, "writeText")
      .mockResolvedValue();
    await user.click(await screen.findByRole("button", { name: "Copy answer" }));
    expect(writeText).toHaveBeenCalledWith(
      [
        ANSWER.content,
        "Records used:\n1. 3 bed flat in Dhanmondi (Rahim Uddin · Qualified)\n2. Warehouse racks deal (Lost)",
        "Based on: Owner: you, Created: All time",
      ].join("\n\n"),
    );
    expect(
      screen.getByRole("button", { name: "Answer copied" }),
    ).toBeInTheDocument();
  });

  it("puts a line with the day over the messages of each day", async () => {
    setup(
      (call) =>
        call.url === "/sessions/s1"
          ? json({
              ...SESSION,
              // Fixed days in the past, so the lines never read "Today" or "Yesterday".
              messages: [
                { ...QUESTION, created_at: "2026-11-10T06:00:00Z" },
                { ...ANSWER, created_at: "2026-11-10T06:00:01Z" },
                { ...QUESTION, id: "m3", created_at: "2026-11-11T06:00:00Z" },
                { ...ANSWER, id: "m4", created_at: "2026-11-11T06:00:01Z" },
              ],
            })
          : undefined,
      { search: "chat=s1" },
    );
    const log = await screen.findByRole("log", { name: "Conversation" });
    const year = (await within(log).findAllByText(/2026$/)).map(
      (line) => line.textContent,
    );
    expect(year).toHaveLength(2);
    expect(year[0]).toContain("10");
    expect(year[1]).toContain("11");
    // One name for the assistant, in the header and on every answer.
    expect(within(log).getAllByText("CRM Assistant")).toHaveLength(2);
    expect(screen.queryByText("Bridge Assistant")).toBeNull();
  });

  it("jumps to the question box with the slash key, but not while typing elsewhere", async () => {
    const { user } = setup(
      (call) => (call.url === "/sessions" ? json([SESSION]) : undefined),
      { search: "chat=s1" },
    );
    const input = screen.getByLabelText("Your question");
    const search = await screen.findByLabelText("Search chats");
    expect(input).not.toHaveFocus();

    await user.click(search);
    await user.keyboard("a/b");
    expect(search).toHaveValue("a/b");

    await user.click(await screen.findByText("5 leads found."));
    await user.keyboard("/");
    expect(input).toHaveFocus();
    expect(input).toHaveValue("");
  });

  it("starts in the question box when a mouse is in use", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((query: string) => ({ matches: query === "(pointer: fine)" })),
    );
    setup();
    expect(screen.getByLabelText("Your question")).toHaveFocus();
    vi.unstubAllGlobals();
  });
});

describe("chat list", () => {
  it("finds a chat by words in its title", async () => {
    const now = new Date().toISOString();
    const { user } = setup((call) =>
      call.url === "/sessions"
        ? json([
            { id: "a", title: "Which leads need a call?", updated_at: now },
            { id: "b", title: "Lost deals this month", updated_at: now },
          ])
        : undefined,
    );
    const list = await screen.findByRole("navigation", {
      name: "Recent chats",
    });
    const search = await screen.findByLabelText("Search chats");
    await user.type(search, "LOST");
    expect(
      within(list)
        .getAllByRole("button", { name: /^(?!Delete)/ })
        .map((button) => button.textContent),
    ).toEqual([expect.stringContaining("Lost deals this month")]);

    await user.clear(search);
    await user.type(search, "quotation");
    expect(
      within(list).getByText("No chat title has “quotation”."),
    ).toBeInTheDocument();
  });

  it("shows no search box before the first chat", async () => {
    setup();
    await screen.findByText("Your questions will be listed here.");
    expect(screen.queryByLabelText("Search chats")).toBeNull();
  });

  it("groups chats by day and greets the user by first name", async () => {
    const day = 24 * 60 * 60 * 1000;
    const at = (daysAgo: number) =>
      new Date(Date.now() - daysAgo * day).toISOString();
    setup((call) =>
      call.url === "/sessions"
        ? json([
            { id: "a", title: "today chat", updated_at: at(0) },
            { id: "b", title: "old chat", updated_at: at(30) },
          ])
        : undefined,
    );
    const list = await screen.findByRole("navigation", {
      name: "Recent chats",
    });
    await within(list).findByRole("button", { name: "today chat" });
    expect(
      within(list)
        .getAllByRole("heading")
        .map((heading) => heading.textContent),
    ).toEqual(["Today", "Older"]);
    expect(
      screen.getByRole("heading", {
        name: "Hi Rep, what would you like to know?",
      }),
    ).toBeInTheDocument();
  });


  it("opens and deletes a chat after asking", async () => {
    const { calls, user } = setup(
      (call) => (call.url === "/sessions" ? json([SESSION]) : undefined),
      { search: "chat=s1" },
    );
    const list = await screen.findByRole("navigation", {
      name: "Recent chats",
    });
    await user.click(
      await within(list).findByRole("button", { name: SESSION.title }),
    );
    expect(nav.replace).toHaveBeenCalledWith("/assistant?chat=s1");

    await user.click(
      within(list).getByRole("button", {
        name: `Delete chat: ${SESSION.title}`,
      }),
    );
    const dialog = screen.getByRole("alertdialog", {
      name: "Delete this chat?",
    });
    expect(
      within(dialog).getByRole("button", { name: "Cancel" }),
    ).toHaveFocus();
    await user.click(
      within(dialog).getByRole("button", { name: "Delete chat" }),
    );
    await waitFor(() =>
      expect(
        calls.some(
          (call) => call.url === "/sessions/s1" && call.method === "DELETE",
        ),
      ).toBe(true),
    );
    expect(await screen.findByText("Chat deleted.")).toBeInTheDocument();
    expect(nav.replace).toHaveBeenLastCalledWith("/assistant");
  });
});
