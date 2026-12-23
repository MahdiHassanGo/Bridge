import { render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AuthShell } from "@/features/auth/components/AuthShell";

let pathname = "/login";

vi.mock("next/navigation", () => ({
  usePathname: () => pathname,
}));

function renderShell() {
  const view = render(
    <AuthShell>
      <form aria-label="The form">
        <h1>Form heading</h1>
      </form>
    </AuthShell>,
  );
  const art = screen.getByTestId("auth-art");
  return { ...view, art, picture: art.querySelector("img") };
}

describe("AuthShell", () => {
  beforeEach(() => {
    pathname = "/login";
  });

  it("shows the form, the logo and the sign-in picture on /login", () => {
    const { art, picture } = renderShell();

    expect(screen.getByRole("form", { name: "The form" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Bridge home" })).toHaveAttribute(
      "href",
      "/",
    );
    expect(art).toHaveAttribute("data-page", "login");
    expect(picture).toHaveAttribute("src", "/auth/login.svg");
    expect(
      screen.getByText("Your pipeline is right where you left it."),
    ).toBeInTheDocument();
  });

  it("shows the register picture and line on /register", () => {
    pathname = "/register";
    const { art, picture } = renderShell();

    expect(art).toHaveAttribute("data-page", "register");
    expect(picture).toHaveAttribute("src", "/auth/register.svg");
    expect(
      screen.getByText("One place for every lead your team is working."),
    ).toBeInTheDocument();
    expect(
      screen.queryByText("Your pipeline is right where you left it."),
    ).not.toBeInTheDocument();
  });

  it("hides the picture from screen readers, offers a still copy and keeps one heading", () => {
    const { picture } = renderShell();

    expect(picture).toHaveAttribute("alt", "");
    expect(picture?.parentElement?.querySelector("source")).toHaveAttribute(
      "media",
      "(prefers-reduced-motion: reduce)",
    );
    expect(picture?.parentElement?.querySelector("source")).toHaveAttribute(
      "srcset",
      "/auth/login-still.svg",
    );
    expect(screen.getAllByRole("heading")).toHaveLength(1);
  });

  it("credits Storyset with a link that opens safely in a new tab", () => {
    renderShell();
    const credit = screen.getByRole("link", {
      name: "Illustrations by Storyset",
    });

    expect(credit).toHaveAttribute("href", "https://storyset.com");
    expect(credit).toHaveAttribute("target", "_blank");
    expect(credit).toHaveAttribute("rel", "noopener noreferrer");
  });
});
