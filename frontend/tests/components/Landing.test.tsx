import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DemoRequestForm } from "@/features/landing/components/DemoRequestForm";
import { LandingPage } from "@/features/landing/components/LandingPage";
import { Toaster } from "@/components/ui/Toaster";
import { useAuthStore } from "@/stores/auth-store";
import { toast, useToastStore } from "@/stores/toast-store";

const fetchMock = vi.fn();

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

  it("lists ten features, with a working link in the header", () => {
    const { container } = render(<LandingPage />);
    const header = screen.getByRole("navigation", { name: "Page sections" });
    expect(
      within(header).getByRole("link", { name: "Features" }),
    ).toHaveAttribute("href", "#features");
    expect(
      within(header)
        .getAllByRole("link")
        .map((link) => link.textContent),
    ).toEqual(["Features", "Product", "How it works"]);

    const section = container.querySelector<HTMLElement>("#features")!;
    const titles = within(section)
      .getAllByRole("heading", { level: 4 })
      .map((heading) => heading.textContent);
    expect(titles).toEqual([
      "Chat-to-Lead",
      "Catch duplicates early",
      "Assign an owner",
      "Search every inquiry",
      "Keep the full conversation",
      "Follow-up reminders",
      "Control who sees what",
      "Compare lead sources",
      "Visual sales pipeline",
      "Quotations",
    ]);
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
      ["Product", "#product"],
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
      "Leads and contacts, communication history, sales analytics, and access by role.",
    );
    expect(answer).not.toHaveTextContent(
      /chat-to-lead|pipeline|reminder|quotation/i,
    );
  });
});
