import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemoRequestForm } from "@/features/landing/components/DemoRequestForm";
import { LandingPage } from "@/features/landing/components/LandingPage";
import { Toaster } from "@/components/ui/Toaster";
import { useAuthStore } from "@/stores/auth-store";
import { toast, useToastStore } from "@/stores/toast-store";

const fetchMock = vi.fn();

// jsdom has no IntersectionObserver. The page's scroll effects need one as soon as their code has
// loaded, which happens during the tests that wait for a click. This one never reports anything.
class QuietObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.IntersectionObserver ??=
  QuietObserver as unknown as typeof IntersectionObserver;

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
  vi.unstubAllGlobals();
  useAuthStore.setState({ token: null });
  useToastStore.getState().clear();
});

function json(body: unknown, status: number) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

const button = () => screen.getByRole("button", { name: /demo|sending/i });

/** The form with the toasts that the page shows for it. */
function renderForm() {
  return render(
    <>
      <Toaster />
      <DemoRequestForm />
    </>,
  );
}

async function fillAndSend() {
  const user = userEvent.setup();
  await user.type(screen.getByLabelText("Your name"), " Nusrat Jahan");
  await user.type(screen.getByLabelText("Phone"), "০১৭১২-৩৪৫৬৭৮");
  await user.type(screen.getByLabelText(/^Company/), "Jahan Consulting");
  await user.type(screen.getByLabelText(/^What would you/), "Lead tracking");
  await user.click(button());
}

function expectNotSentAndValuesKept() {
  const message = screen.getByRole("alert");
  expect(message).toHaveTextContent(/^Your request was not sent\./);
  expect(message).toHaveTextContent(/Your details are still in the form\.$/);
  expect(screen.queryByText(/we received your request/i)).toBeNull();
  expect(screen.getByLabelText("Your name")).toHaveValue(" Nusrat Jahan");
  expect(screen.getByLabelText("Phone")).toHaveValue("০১৭১২-৩৪৫৬৭৮");
  expect(screen.getByLabelText(/^Company/)).toHaveValue("Jahan Consulting");
  expect(screen.getByLabelText(/^What would you/)).toHaveValue("Lead tracking");
  expect(button()).toBeEnabled();
}

describe("DemoRequestForm", () => {
  it("shows linked errors, focuses the first one and does not submit", async () => {
    renderForm();
    await userEvent.setup().click(button());

    const name = screen.getByLabelText("Your name");
    expect(name).toHaveFocus();
    expect(name).toHaveAccessibleDescription(/enter your name/i);
    expect(screen.getByLabelText("Phone")).toHaveAccessibleDescription(
      /phone number or an email/i,
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("clears the contact error when an email is given instead", async () => {
    renderForm();
    const user = userEvent.setup();
    await user.click(button());
    await user.type(screen.getByLabelText("Email"), "nusrat@example.com");
    expect(screen.getByLabelText("Phone")).not.toHaveAttribute("aria-invalid");
  });

  it("sends the right body without a stored login token, then shows success on 201", async () => {
    useAuthStore.setState({ token: "old-token" });
    fetchMock.mockResolvedValue(json({ status: "received" }, 201));
    renderForm();
    await fillAndSend();

    const message = await screen.findByRole("status");
    expect(message).toHaveTextContent("Thank you. We received your request.");
    // The result is a toast only. Nothing is added inside the form.
    const form = screen.getByRole("form", { name: "Request a demo" });
    expect(form).not.toContainElement(message);
    expect(within(form).queryByText(/we received/i)).toBeNull();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toMatch(/\/api\/v1\/public\/leads$/);
    expect(init.method).toBe("POST");
    expect(init.headers.has("Authorization")).toBe(false);
    expect(JSON.parse(init.body)).toEqual({
      full_name: "Nusrat Jahan",
      phone: "০১৭১২-৩৪৫৬৭৮",
      email: null,
      company_name: "Jahan Consulting",
      message: "Lead tracking",
      website: "",
    });
    expect(screen.getByLabelText("Your name")).toHaveValue("");
  });

  it("disables the button and shows no success while sending", async () => {
    let finish: (response: Response) => void = () => {};
    fetchMock.mockReturnValue(
      new Promise<Response>((resolve) => {
        finish = resolve;
      }),
    );
    renderForm();
    await fillAndSend();
    expect(button()).toBeDisabled();
    expect(screen.queryByText(/we received your request/i)).toBeNull();
    finish(json({ status: "received" }, 201));
    expect(await screen.findByText(/we received your request/i)).toBeVisible();
  });

  it.each([
    [
      "422 text",
      () => json({ detail: "Phone is not valid." }, 422),
      /Phone is not valid\./,
    ],
    [
      "422 list",
      () =>
        json({ detail: [{ msg: "Value error, Phone is not valid." }] }, 422),
      /try again\. Phone is not valid\./,
    ],
    ["429", () => json({ detail: "Too many" }, 429), /wait a few minutes/],
    ["500", () => json({ detail: "Trace" }, 500), /Something went wrong/],
    ["an unexpected 200", () => json({}, 200), /Something went wrong/],
  ])("keeps the values on %s", async (_name, response, message) => {
    fetchMock.mockResolvedValue(response());
    renderForm();
    await fillAndSend();
    expect(await screen.findByText(message)).toBeVisible();
    expectNotSentAndValuesKept();
  });

  it("keeps the values on a network failure", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    renderForm();
    await fillAndSend();
    expect(await screen.findByText(/Something went wrong/)).toBeVisible();
    expectNotSentAndValuesKept();
  });

  it("hides the bot trap from people and assistive technology", () => {
    const { container } = renderForm();
    const trap = container.querySelector('input[name="website"]')!;
    expect(trap).toHaveAttribute("tabindex", "-1");
    expect(trap).toHaveAttribute("autocomplete", "off");
    expect(trap.closest('[aria-hidden="true"]')).not.toBeNull();
    expect(screen.queryByRole("textbox", { name: "Website" })).toBeNull();
  });
});

describe("LandingPage", () => {
  it("links to sign in, and every page link has a target", () => {
    const { container } = render(<LandingPage />);
    for (const link of screen.getAllByRole("link", { name: "Sign in" })) {
      expect(link).toHaveAttribute("href", "/login");
    }
    for (const link of container.querySelectorAll('a[href^="#"]')) {
      expect(
        container.querySelector(link.getAttribute("href")!),
      ).not.toBeNull();
    }
  });

  it("shows the form and one place for toasts without WebGL or animation", () => {
    render(<LandingPage />);
    expect(screen.getByRole("form", { name: "Request a demo" })).toBeVisible();
    expect(
      screen.getByRole("heading", {
        level: 1,
        name: "Give every lead an owner.",
      }),
    ).toBeVisible();
    act(() => {
      toast.success("Saved");
    });
    expect(screen.getAllByText("Saved")).toHaveLength(1);
  });

  it("lists twelve features, with a working link in the header", () => {
    const { container } = render(<LandingPage />);
    const header = screen.getByRole("navigation", { name: "Page sections" });
    expect(
      within(header).getByRole("link", { name: "Features" }),
    ).toHaveAttribute("href", "#features");
    expect(
      within(header)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Features", "AI", "Product", "How it works"]);

    const section = container.querySelector<HTMLElement>("#features")!;
    const titles = within(section)
      .getAllByRole("heading", { level: 4 })
      .map((heading) => heading.textContent);
    expect(titles).toEqual([
      "Chat-to-Lead",
      "Catch duplicates early",
      "Assign an owner",
      "Instant notifications",
      "Search every inquiry",
      "Keep the full conversation",
      "Story So Far",
      "Control who sees what",
      "Visual sales pipeline",
      "Lost deal analysis",
      "Compare lead sources",
      "CRM Assistant",
    ]);
    // Pages that are still empty in the product are not offered as features.
    expect(section).not.toHaveTextContent(/quotation|reminder|today's plan/i);
  });

  it("closes with a demo link, grouped links and the copyright", () => {
    render(<LandingPage />);
    const footer = screen.getByRole("contentinfo");
    const nav = within(footer).getByRole("navigation", { name: "Footer" });
    const links = within(nav)
      .getAllByRole("link")
      .map((link) => [link.textContent, link.getAttribute("href")]);
    expect(links).toEqual([
      ["Features", "#features"],
      ["AI", "#ai"],
      ["Product", "#product"],
      ["Pipeline", "#pipeline"],
      ["How it works", "#how-it-works"],
      ["FAQ", "#questions"],
      ["Sign in", "/login"],
    ]);
    expect(
      screen.getByRole("link", { name: "Back to top" }),
    ).toHaveAttribute("href", "#main");
    for (const link of within(footer).getAllByRole("link", {
      name: "Request a demo",
    })) {
      expect(link).toHaveAttribute("href", "#demo");
    }
    expect(footer).toHaveTextContent(
      "© 2026 Bridge. Built by Team Lobsters.",
    );
  });

  it("has no play or pause control", () => {
    render(<LandingPage />);
    expect(
      screen.queryByRole("button", { name: /play|pause|watch/i }),
    ).toBeNull();
  });

  it("has no planned label, and says plainly what can be used today", () => {
    const { container } = render(<LandingPage />);
    expect(container).not.toHaveTextContent(/planned|coming soon/i);
    const answer = screen
      .getByText("What can I use today?")
      .closest("details")!;
    expect(answer).toHaveTextContent(
      "Leads and contacts, Chat-to-Lead, the sales pipeline, communication history, notifications, lost deal analysis, sales analytics, the CRM Assistant, Story So Far and access by role.",
    );
    expect(answer).not.toHaveTextContent(/reminder|quotation/i);
  });

  it("has eleven sections, each with an id and one main heading", () => {
    const { container } = render(<LandingPage />);
    const sections = [
      ...container.querySelectorAll<HTMLElement>("main > section"),
    ];
    expect(sections.length).toBeGreaterThanOrEqual(10);
    expect(sections.length).toBeLessThanOrEqual(12);
    expect(sections.map((section) => section.id)).toEqual([
      "top",
      "features",
      "problem",
      "ai",
      "assistant",
      "product",
      "pipeline",
      "access",
      "how-it-works",
      "demo",
      "questions",
    ]);
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    for (const section of sections) {
      expect(section.querySelectorAll("h1, h2")).toHaveLength(1);
    }
  });

  it("keeps the headings in order, without skipping a level", () => {
    const { container } = render(<LandingPage />);
    let previous = 0;
    for (const heading of container.querySelectorAll("h1, h2, h3, h4, h5")) {
      const level = Number(heading.tagName.slice(1));
      expect(level, heading.textContent ?? "").toBeLessThanOrEqual(
        previous + 1,
      );
      previous = level;
    }
  });

  it("points every header link at a section in the page", () => {
    const { container } = render(<LandingPage />);
    const header = screen.getByRole("navigation", { name: "Page sections" });
    for (const link of within(header).getAllByRole("link")) {
      const target = container.querySelector(link.getAttribute("href")!);
      expect(target?.matches("main > section")).toBe(true);
    }
    // A section that names a header link names one that exists.
    const hrefs = within(header)
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"));
    for (const section of container.querySelectorAll<HTMLElement>(
      "main > section[data-nav]",
    )) {
      expect(hrefs).toContain(section.dataset.nav);
    }
  });

  it("marks the header link of the section in the middle of the screen", () => {
    type Callback = (entries: Array<Partial<IntersectionObserverEntry>>) => void;
    const watchers: Array<{ callback: Callback; rootMargin?: string }> = [];
    class FakeObserver {
      constructor(callback: Callback, options?: IntersectionObserverInit) {
        watchers.push({ callback, rootMargin: options?.rootMargin });
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    vi.stubGlobal("IntersectionObserver", FakeObserver);
    const { container } = render(<LandingPage />);
    const header = screen.getByRole("navigation", { name: "Page sections" });
    const link = (name: string) => within(header).getByRole("link", { name });
    const middle = watchers.find(
      (watcher) => watcher.rootMargin === "-50% 0px -50% 0px",
    )!;
    const reach = (id: string) =>
      act(() => {
        middle.callback([
          { isIntersecting: true, target: container.querySelector(id)! },
        ]);
      });

    expect(link("AI")).not.toHaveAttribute("aria-current");
    reach("#assistant");
    expect(link("AI")).toHaveAttribute("aria-current", "location");
    reach("#pipeline");
    expect(link("AI")).not.toHaveAttribute("aria-current");
    expect(link("Product")).toHaveAttribute("aria-current", "location");
    // The hero belongs to no link.
    reach("#top");
    expect(header.querySelector("[aria-current]")).toBeNull();
  });

  it("shows Chat-to-Lead with three sample chats and calls nothing", async () => {
    const { container } = render(<LandingPage />);
    const section = container.querySelector<HTMLElement>("#ai")!;
    expect(
      within(section).getByRole("heading", { level: 2 }),
    ).toHaveTextContent("Paste the chat. Bridge fills in the lead.");
    expect(section).toHaveTextContent(/WhatsApp, Messenger or SMS/);
    expect(section).toHaveTextContent(
      "Sample only. These chats are invented, and this page sends nothing to any AI service.",
    );

    // The hero points at this section.
    expect(
      screen.getByRole("link", {
        name: "AI reads Bangla, Banglish and English",
      }),
    ).toHaveAttribute("href", "#ai");

    const group = within(section).getByRole("radiogroup", {
      name: "Try a sample chat in",
    });
    const choices = within(group).getAllByRole("radio");
    expect(choices.map((choice) => choice.getAttribute("value"))).toEqual([
      "banglish",
      "bangla",
      "english",
    ]);
    expect(within(group).getByRole("radio", { name: "Banglish" })).toBeChecked();

    // One panel for each choice. CSS shows the panel whose radio button is checked.
    for (const choice of choices) {
      const id = choice.getAttribute("value");
      expect(choice).toHaveAttribute("id", `chat-sample-${id}`);
      const panel = section.querySelector<HTMLElement>(
        `[data-sample="${id}"]`,
      )!;
      expect(panel.className).toContain(`#chat-sample-${id}:checked`);
      expect(
        within(panel).getByRole("heading", { name: "What Bridge read" }),
      ).toBeInTheDocument();
    }
    const panel = (id: string) =>
      section.querySelector<HTMLElement>(`[data-sample="${id}"]`)!;
    expect(panel("banglish")).toHaveTextContent("+8801712345678");
    expect(panel("banglish")).toHaveTextContent("Up to 8,000,000");
    expect(panel("banglish")).toHaveTextContent("Not found in the chat");
    expect(panel("bangla")).toHaveTextContent("+8801700000102");
    expect(panel("bangla")).toHaveTextContent("50,000 to 60,000");
    expect(panel("english")).toHaveTextContent("Up to 15,000,000");

    const user = userEvent.setup();
    await user.click(within(group).getByRole("radio", { name: "English" }));
    expect(within(group).getByRole("radio", { name: "English" })).toBeChecked();
    expect(
      within(group).getByRole("radio", { name: "Banglish" }),
    ).not.toBeChecked();
    // The arrow keys move the choice, as in any group of radio buttons.
    await user.keyboard("{ArrowLeft}");
    expect(within(group).getByRole("radio", { name: "বাংলা" })).toBeChecked();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows the CRM Assistant and Story So Far as samples", async () => {
    const { container } = render(<LandingPage />);
    const section = container.querySelector<HTMLElement>("#assistant")!;
    expect(
      within(section)
        .getAllByRole("heading", { level: 3 })
        .map((heading) => heading.textContent),
    ).toEqual(["CRM Assistant", "Story So Far", "You stay in charge"]);
    expect(within(section).getAllByText("Sample")).toHaveLength(2);

    const group = within(section).getByRole("radiogroup", { name: "Ask in" });
    expect(within(group).getAllByRole("radio")).toHaveLength(3);
    expect(within(group).getByRole("radio", { name: "Banglish" })).toBeChecked();
    // The answer is in the language of the question, in the assistant's own sentences.
    const answer = (id: string) =>
      section.querySelector<HTMLElement>(`[data-sample="${id}"]`)!;
    expect(answer("banglish")).toHaveTextContent("amar koyta lead ache?");
    expect(answer("banglish")).toHaveTextContent("4 ta lead paowa geche.");
    expect(answer("bangla")).toHaveTextContent("2টি লিড পাওয়া গেছে।");
    expect(answer("english")).toHaveTextContent("2 leads found.");
    for (const id of ["banglish", "bangla", "english"]) {
      expect(answer(id).className).toContain(`#ask-sample-${id}:checked`);
      const records = within(answer(id)).getAllByRole("listitem");
      expect(answer(id)).toHaveTextContent(`Records used · ${records.length}`);
    }
    await userEvent
      .setup()
      .click(within(group).getByRole("radio", { name: "বাংলা" }));
    expect(within(group).getByRole("radio", { name: "বাংলা" })).toBeChecked();

    // Story So Far: the four lists the product fills in.
    for (const title of [
      "Requirements",
      "Objections",
      "Decisions",
      "Open questions",
    ]) {
      expect(within(section).getByText(title)).toBeInTheDocument();
    }
    expect(section).toHaveTextContent("Review before handing over.");

    expect(
      within(section)
        .getAllByRole("heading", { level: 4 })
        .map((heading) => heading.textContent),
    ).toEqual([
      "A person confirms every lead",
      "The assistant only looks things up",
      "Access rules still apply",
      "You are told when Gemini is used",
    ]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("answers the AI questions plainly", () => {
    render(<LandingPage />);
    const which = screen
      .getByText("Which AI does Bridge use?")
      .closest("details")!;
    expect(which).toHaveTextContent(/Google Gemini/);
    expect(which).toHaveTextContent(/built-in rules/);
    const outside = screen
      .getByText("Is a pasted chat sent outside Bridge?")
      .closest("details")!;
    expect(outside).toHaveTextContent(/Only when an AI service is switched on/);
    expect(outside).toHaveTextContent(/before you press Read chat/);
  });

  it("describes the pipeline with its five stages and a text for each drawing", () => {
    const { container } = render(<LandingPage />);
    const section = container.querySelector<HTMLElement>("#pipeline")!;
    for (const stage of [
      "New Lead",
      "Contacted",
      "Qualified",
      "Proposal Sent",
      "Negotiation",
    ]) {
      expect(within(section).getAllByText(stage).length).toBeGreaterThan(0);
    }
    // The drawings are hidden from assistive technology. The words beside them say the same.
    expect(
      within(section)
        .getAllByRole("heading")
        .map((heading) => heading.textContent),
    ).toEqual([
      "See where every deal stands",
      "Know why deals are lost",
      "Nobody has to ask what changed",
    ]);
    expect(section).toHaveTextContent("An example board with invented deals.");
  });

  it("invents no customers, ratings or long dashes", () => {
    const { container } = render(<LandingPage />);
    expect(container.textContent).not.toMatch(/[\u2013\u2014]/);
    expect(container).not.toHaveTextContent(
      /testimonial|trusted by|customers love|rated \d|\d+% of|\d[\d,]*\+? (users|teams|companies|customers)/i,
    );
  });
});
