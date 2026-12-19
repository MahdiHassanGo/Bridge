import { beforeEach, describe, expect, it } from "vitest";
import { useAuthStore } from "@/stores/auth-store";

describe("useAuthStore", () => {
  beforeEach(() => {
    localStorage.clear();
    useAuthStore.setState({ token: null, user: null, hasHydrated: true });
  });

  it("stores token and user on setAuth and clears them on logout", () => {
    const sampleUser = {
      id: "user-1",
      email: "asif@example.com",
      full_name: "Mahdi Hassan Noor Asif",
      role: "admin" as const,
      is_active: true,
      team_id: null,
      created_at: "2026-12-17T00:00:00Z",
    };

    useAuthStore.getState().setAuth("jwt-token-123", sampleUser);
    expect(useAuthStore.getState().token).toBe("jwt-token-123");
    expect(useAuthStore.getState().user?.email).toBe("asif@example.com");

    useAuthStore.getState().logout();
    expect(useAuthStore.getState().token).toBeNull();
    expect(useAuthStore.getState().user).toBeNull();
  });
});
