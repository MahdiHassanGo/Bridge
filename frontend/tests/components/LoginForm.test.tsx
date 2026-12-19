import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { LoginForm } from "@/features/auth/components/LoginForm";
import { useAuthStore } from "@/stores/auth-store";

const pushMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({
    push: pushMock,
    replace: vi.fn(),
  }),
}));

function renderWithQuery(ui: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>{ui}</QueryClientProvider>,
  );
}

describe("LoginForm", () => {
  beforeEach(() => {
    pushMock.mockReset();
    useAuthStore.setState({ token: null, user: null, hasHydrated: true });
    vi.restoreAllMocks();
  });

  it("submits credentials, saves token, and navigates to overview", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          access_token: "token-abc",
          token_type: "bearer",
          user: {
            id: "u1",
            email: "rep@example.com",
            full_name: "Sales Rep",
            role: "sales_rep",
            is_active: true,
            team_id: null,
            created_at: "2026-12-17T00:00:00Z",
          },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );

    renderWithQuery(<LoginForm />);
    await user.type(screen.getByLabelText("Work email"), "rep@example.com");
    await user.type(screen.getByLabelText("Password"), "Password123!");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    await waitFor(() => {
      expect(pushMock).toHaveBeenCalledWith("/overview");
    });
    expect(useAuthStore.getState().token).toBe("token-abc");
  });

  it("shows API error banner on invalid credentials", async () => {
    const user = userEvent.setup();
    vi.spyOn(globalThis, "fetch").mockResolvedValueOnce(
      new Response(JSON.stringify({ detail: "Invalid email or password." }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      }),
    );

    renderWithQuery(<LoginForm />);
    await user.type(screen.getByLabelText("Work email"), "rep@example.com");
    await user.type(screen.getByLabelText("Password"), "wrong");
    await user.click(screen.getByRole("button", { name: "Sign in" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Invalid email or password.",
    );
  });
});
