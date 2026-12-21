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
    await screen.findByText(/Nothing is sent to an outside service/);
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

  it("gives the question back when the server refuses", async () => {
    const { user } = setup((call) =>
      call.url === "/messages"
        ? json({ detail: "Too many requests." }, 429)
        : undefined,
    );
    await user.type(
      screen.getByLabelText("Your question"),
      "amar lead?{Enter}",
    );
    expect(
      await screen.findByText(/asked many questions in a short time/),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Your question")).toHaveValue("amar lead?");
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
    expect(within(log).getByText(/understood by Gemini/)).toBeInTheDocument();
  });

  it("says when the rules stood in for Gemini", async () => {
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
    expect(
      await screen.findByText(
        /understood by built-in rules, because Gemini reached its limit/,
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByText(/sent to Google Gemini to understand it/),
    ).toBeInTheDocument();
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

  it("folds the long Gemini note on a phone and opens it on request", async () => {
    const { user } = setup(undefined, { engine: "gemini" });
    const more = await screen.findByRole("button", { name: "More" });
    const full = screen.getByText(/sent to Google Gemini to understand it/);
    expect(more).toHaveAttribute("aria-expanded", "false");
    expect(full).toHaveClass("hidden", "sm:block");
    await user.click(more);
    expect(screen.getByRole("button", { name: "Less" })).toHaveAttribute(
      "aria-expanded",
      "true",
    );
    expect(full).not.toHaveClass("hidden");
  });

  it("never folds the short note of the built-in rules", async () => {
    setup();
    await screen.findByText(/Nothing is sent to an outside service/);
    expect(screen.queryByRole("button", { name: "More" })).toBeNull();
  });
});

describe("chat list", () => {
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
