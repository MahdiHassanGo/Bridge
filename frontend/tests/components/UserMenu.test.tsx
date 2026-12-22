import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { Topbar } from "@/components/layout/Topbar";
import { UserMenu, initialsOf } from "@/components/layout/UserMenu";
import { LandingPage } from "@/features/landing/components/LandingPage";
import { useAuthStore } from "@/stores/auth-store";
import type { User } from "@/types/auth";

const replaceMock = vi.fn();

vi.mock("next/navigation", () => ({
  usePathname: () => "/overview",
  useRouter: () => ({ push: vi.fn(), replace: replaceMock }),
}));

vi.mock("@/lib/socket", () => ({
  getNotificationSocket: () => ({
    connected: false,
    on: vi.fn(),
    off: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
  }),
  disconnectNotificationSocket: vi.fn(),
}));

function renderTopbar() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <Topbar />
    </QueryClientProvider>,
  );
}

const REP: User = {
  id: "u1",
  email: "nusrat@example.com",
  full_name: "Nusrat Jahan",
  role: "sales_rep",
  is_active: true,
  team_id: null,
  created_at: "2026-12-17T00:00:00Z",
};

function signIn(user: User = REP) {
  useAuthStore.setState({ token: "token-abc", user, hasHydrated: true });
}

const avatar = () => screen.getByRole("button", { name: /^Account menu for/ });
const findAvatar = () =>
  screen.queryByRole("button", { name: /^Account menu for/ });

// The landing page watches for blocks scrolling into view. jsdom has no such observer.
vi.stubGlobal(
  "IntersectionObserver",
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

beforeEach(() => {
  replaceMock.mockReset();
  useAuthStore.setState({ token: null, user: null, hasHydrated: true });
});

describe("initialsOf", () => {
  it.each([
    ["Nusrat Jahan", "", "NJ"],
    ["  mahdi hassan noor asif ", "", "MA"],
    ["Rafi", "", "R"],
    ["", "nusrat@example.com", "N"],
    ["নুসরাত জাহান", "", "নজ"],
  ])("turns %j into the avatar letters", (name, email, letters) => {
    expect(initialsOf(name, email)).toBe(letters);
  });
});

describe("UserMenu", () => {
  it("shows nothing when nobody is signed in", () => {
    const { container } = render(<UserMenu />);
    expect(container).toBeEmptyDOMElement();
  });

  it("is a closed avatar button with the initials and the user's name", () => {
    signIn();
    render(<UserMenu />);
    expect(avatar()).toHaveAccessibleName("Account menu for Nusrat Jahan");
    expect(avatar()).toHaveTextContent(/^NJ$/);
    expect(avatar()).toHaveAttribute("aria-haspopup", "menu");
    expect(avatar()).toHaveAttribute("aria-expanded", "false");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(screen.queryByText("nusrat@example.com")).toBeNull();
  });

  it("opens on a click and shows the name, email and role once each", async () => {
    signIn();
    render(<UserMenu />);
    await userEvent.click(avatar());

    expect(avatar()).toHaveAttribute("aria-expanded", "true");
    const menu = screen.getByRole("menu", { name: "Account" });
    expect(avatar()).toHaveAttribute("aria-controls", menu.id);
    expect(menu).toHaveAccessibleDescription(
      "Signed in as Nusrat Jahan nusrat@example.com Sales rep",
    );
    expect(screen.getAllByText("Nusrat Jahan")).toHaveLength(1);
    expect(screen.getAllByText("nusrat@example.com")).toHaveLength(1);
    expect(screen.getAllByText("Sales rep")).toHaveLength(1);
    expect(
      within(menu)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Sign out"]);
    expect(screen.getByRole("menuitem", { name: "Sign out" })).toHaveFocus();
  });

  it.each([
    ["admin", "Admin"],
    ["manager", "Manager"],
  ] as const)("names the %s role in plain words", async (role, label) => {
    signIn({ ...REP, role });
    render(<UserMenu />);
    await userEvent.click(avatar());
    expect(screen.getByText(label)).toBeVisible();
  });

  it("uses the email when the name is empty", async () => {
    signIn({ ...REP, full_name: " " });
    render(<UserMenu />);
    expect(avatar()).toHaveAccessibleName(
      "Account menu for nusrat@example.com",
    );
    expect(avatar()).toHaveTextContent(/^N$/);
    await userEvent.click(avatar());
    expect(screen.getAllByText("nusrat@example.com")).toHaveLength(1);
  });

  it("closes on a second click, on Escape and on a click outside", async () => {
    signIn();
    render(
      <>
        <UserMenu />
        <p>Page content</p>
      </>,
    );
    const user = userEvent.setup();

    await user.click(avatar());
    await user.click(avatar());
    expect(screen.queryByRole("menu")).toBeNull();

    await user.click(avatar());
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).toBeNull();
    expect(avatar()).toHaveFocus();

    await user.click(avatar());
    await user.click(screen.getByText("Page content"));
    expect(screen.queryByRole("menu")).toBeNull();
  });

  it("stays open when the user's details inside it are clicked", async () => {
    signIn();
    render(<UserMenu />);
    const user = userEvent.setup();
    await user.click(avatar());
    await user.click(screen.getByText("nusrat@example.com"));
    expect(screen.getByRole("menu")).toBeVisible();
  });

  it("works with the keyboard: Enter, arrows, Home, End and Tab", async () => {
    signIn();
    render(
      <>
        <UserMenu dashboardLink />
        <button type="button">Next control</button>
      </>,
    );
    const user = userEvent.setup();
    const item = (name: string) => screen.getByRole("menuitem", { name });

    await user.tab();
    expect(avatar()).toHaveFocus();
    await user.keyboard("{Enter}");
    expect(item("Go to dashboard")).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(item("Sign out")).toHaveFocus();
    await user.keyboard("{ArrowDown}");
    expect(item("Go to dashboard")).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(item("Sign out")).toHaveFocus();
    await user.keyboard("{Home}");
    expect(item("Go to dashboard")).toHaveFocus();
    await user.keyboard("{End}");
    expect(item("Sign out")).toHaveFocus();

    // Tab leaves the menu, and the menu closes behind it.
    await user.tab();
    expect(screen.getByRole("button", { name: "Next control" })).toHaveFocus();
    expect(screen.queryByRole("menu")).toBeNull();

    // Arrow up on the avatar opens the menu on its last item.
    await user.tab({ shift: true });
    expect(avatar()).toHaveFocus();
    await user.keyboard("{ArrowUp}");
    expect(item("Sign out")).toHaveFocus();
    await user.keyboard("{Escape}");
    await user.keyboard("{ArrowDown}");
    expect(item("Go to dashboard")).toHaveFocus();
  });

  it("signs out: clears the session and opens the sign-in page", async () => {
    signIn();
    render(<UserMenu />);
    const user = userEvent.setup();
    await user.click(avatar());
    await user.click(screen.getByRole("menuitem", { name: "Sign out" }));

    expect(useAuthStore.getState().token).toBeNull();
    expect(useAuthStore.getState().user).toBeNull();
    expect(replaceMock).toHaveBeenCalledTimes(1);
    expect(replaceMock).toHaveBeenCalledWith("/login");
    expect(findAvatar()).toBeNull();
  });

  it("signs out with the keyboard alone", async () => {
    signIn();
    render(<UserMenu />);
    const user = userEvent.setup();
    await user.tab();
    await user.keyboard("{Enter}");
    await user.keyboard("{Enter}");
    expect(useAuthStore.getState().token).toBeNull();
    expect(replaceMock).toHaveBeenCalledWith("/login");
  });
});

describe("Topbar", () => {
  it("keeps the user's details and Sign out inside the avatar menu", async () => {
    signIn();
    renderTopbar();
    const bar = screen.getByRole("banner");

    // Closed: one account control, and nothing about the user written beside it.
    expect(within(bar).getAllByRole("button", { name: /account|sign out/i }))
      .toHaveLength(1);
    expect(bar).not.toHaveTextContent(/Nusrat Jahan|Sales rep|Sign out/);
    expect(
      within(bar).getAllByText("Team Lobsters workspace"),
    ).toHaveLength(1);

    await userEvent.click(avatar());
    expect(within(bar).getAllByText("Nusrat Jahan")).toHaveLength(1);
    expect(within(bar).getAllByText("Sales rep")).toHaveLength(1);
    expect(within(bar).getAllByText("Sign out")).toHaveLength(1);
    // It is already in the CRM, so there is no link to it.
    expect(
      within(bar)
        .getAllByRole("menuitem")
        .map((item) => item.textContent),
    ).toEqual(["Sign out"]);
  });

  it("signs out from the menu", async () => {
    signIn();
    renderTopbar();
    await userEvent.click(avatar());
    await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));
    expect(useAuthStore.getState().token).toBeNull();
    expect(replaceMock).toHaveBeenCalledWith("/login");
  });

  it("shows no account control when there is no user", () => {
    renderTopbar();
    expect(findAvatar()).toBeNull();
    expect(screen.queryByText("Sign out")).toBeNull();
  });
});

describe("LandingPage account corner", () => {
  const signInLinks = () => screen.queryAllByRole("link", { name: "Sign in" });

  it("shows Sign in and no avatar to a visitor", () => {
    render(<LandingPage />);
    const header = screen.getByRole("banner");
    expect(
      within(header).getByRole("link", { name: "Sign in" }),
    ).toHaveAttribute("href", "/login");
    expect(signInLinks()).toHaveLength(2);
    expect(findAvatar()).toBeNull();
    expect(screen.queryByRole("link", { name: "Go to dashboard" })).toBeNull();
  });

  it("shows the avatar and no Sign in to a signed-in user", async () => {
    signIn();
    render(<LandingPage />);
    const header = screen.getByRole("banner");
    expect(signInLinks()).toHaveLength(0);
    expect(within(header).getAllByRole("button")).toEqual([avatar()]);
    expect(
      within(screen.getByRole("contentinfo")).getByRole("link", {
        name: "Go to dashboard",
      }),
    ).toHaveAttribute("href", "/overview");

    await userEvent.click(avatar());
    expect(within(header).getByText("Nusrat Jahan")).toBeVisible();
    expect(within(header).getByText("nusrat@example.com")).toBeVisible();
    expect(within(header).getByText("Sales rep")).toBeVisible();
    expect(
      within(header).getByRole("menuitem", { name: "Go to dashboard" }),
    ).toHaveAttribute("href", "/overview");
    expect(
      within(header).getByRole("menuitem", { name: "Sign out" }),
    ).toBeVisible();
  });

  it("goes back to Sign in after signing out", async () => {
    signIn();
    render(<LandingPage />);
    await userEvent.click(avatar());
    await userEvent.click(screen.getByRole("menuitem", { name: "Sign out" }));

    expect(replaceMock).toHaveBeenCalledWith("/login");
    expect(findAvatar()).toBeNull();
    expect(signInLinks()).toHaveLength(2);
  });

  it("shows neither in the header until the saved session has been read", () => {
    useAuthStore.setState({ token: "token-abc", user: REP, hasHydrated: false });
    render(<LandingPage />);
    const header = screen.getByRole("banner");
    expect(within(header).queryByRole("link", { name: "Sign in" })).toBeNull();
    expect(findAvatar()).toBeNull();

    act(() => {
      useAuthStore.setState({ hasHydrated: true });
    });
    expect(avatar()).toBeVisible();
    expect(signInLinks()).toHaveLength(0);
  });

  it("treats a token without a user as signed out", () => {
    useAuthStore.setState({ token: "token-abc", user: null });
    render(<LandingPage />);
    expect(findAvatar()).toBeNull();
    expect(signInLinks()).toHaveLength(2);
  });
});
