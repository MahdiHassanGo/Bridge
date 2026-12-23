import { useMutation, useQuery } from "@tanstack/react-query";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";
import type {
  AuthResponse,
  LoginRequest,
  RegisterRequest,
  User,
} from "@/types/auth";

export function useLoginMutation() {
  const setAuth = useAuthStore((state) => state.setAuth);

  return useMutation({
    mutationFn: (payload: LoginRequest) =>
      apiFetch<AuthResponse>("/api/v1/auth/login", {
        method: "POST",
        body: payload,
        skipAuth: true,
      }),
    onSuccess: (data) => {
      setAuth(data.access_token, data.user);
    },
  });
}

export function useRegisterMutation() {
  return useMutation({
    mutationFn: (payload: RegisterRequest) =>
      apiFetch<User>("/api/v1/auth/register", {
        method: "POST",
        body: payload,
        skipAuth: true,
      }),
  });
}

export function useCurrentUserQuery(enabled: boolean) {
  return useQuery({
    queryKey: ["auth", "me"],
    queryFn: () => apiFetch<User>("/api/v1/auth/me"),
    enabled,
    retry: false,
  });
}
