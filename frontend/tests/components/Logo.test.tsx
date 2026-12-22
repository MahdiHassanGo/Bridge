import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AuthLayout from "@/app/(auth)/layout";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { Button } from "@/components/ui/Button";
import { Logo } from "@/components/ui/Logo";
import { LandingPage } from "@/features/landing/components/LandingPage";
import { useUiStore } from "@/stores/ui-store";

vi.mock("next/navigation", () => ({
  usePathname: () => "/overview",
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

const logos = () => screen.getAllByRole("link", { name: "Bridge home" });

function expectTheSharedLogo(link: HTMLElement) {
  expect(link).toHaveAttribute("href", "/");
  expect(link).toHaveTextContent(/^Bridge$/);
  expect(link.querySelectorAll("svg path")).toHaveLength(2);
}

describe("Logo", () => {
  beforeEach(() => {
    useUiStore.setState({ sidebarOpen: false });
  });

  it("shows the name once and opens the landing page", () => {
    render(<Logo />);
    expectTheSharedLogo(screen.getByRole("link", { name: "Bridge home" }));
  });

  it("is in the landing page header and footer", () => {
    render(<LandingPage />);
    expectTheSharedLogo(
      within(screen.getByRole("banner")).getByRole("link", {
        name: "Bridge home",
      }),
    );
    expectTheSharedLogo(
      within(screen.getByRole("contentinfo")).getByRole("link", {
        name: "Bridge home",
      }),
    );
  });

  it("is above the sign-in and register forms", () => {
    render(
      <AuthLayout>
        <p>form</p>
      </AuthLayout>,
    );
    expect(logos()).toHaveLength(1);
    expectTheSharedLogo(logos()[0]);
    expect(screen.queryByText("Bridge CRM")).toBeNull();
  });

  it("is in the CRM sidebar and closes the phone menu when used", async () => {
    useUiStore.setState({ sidebarOpen: true });
    render(<Sidebar />);
    expectTheSharedLogo(logos()[0]);
    expect(screen.queryByText("Bridge CRM")).toBeNull();
    // Stop jsdom from trying to load the next page.
    logos()[0].addEventListener("click", (event) => event.preventDefault());
    await userEvent.click(logos()[0]);
    expect(useUiStore.getState().sidebarOpen).toBe(false);
  });

  it("is in the CRM top bar for small screens", () => {
    const client = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    render(
      <QueryClientProvider client={client}>
        <Topbar />
      </QueryClientProvider>,
    );
    expectTheSharedLogo(logos()[0]);
  });
});

describe("Button", () => {
  it("uses one plain grey look when disabled, in the filled variants", () => {
    render(
      <>
        <Button disabled>Save</Button>
        <Button variant="danger" disabled>
          Delete
        </Button>
      </>,
    );
    for (const name of ["Save", "Delete"]) {
      const button = screen.getByRole("button", { name });
      expect(button).toBeDisabled();
      expect(button.className).toContain("disabled:bg-slate-200");
      expect(button.className).toContain("disabled:text-slate-500");
      // The gold of the landing page call to action is never the disabled colour.
      expect(button.className).not.toContain("disabled:bg-blue-400");
    }
  });
});
