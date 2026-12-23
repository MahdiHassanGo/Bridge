import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  AskResponse,
  AssistantEngine,
  ChatSession,
  ChatSessionDetail,
} from "@/features/chatbot/types";

const PATH = "/api/v1/assistant";
const SESSIONS_KEY = ["assistant", "sessions"] as const;
const sessionKey = (id: string) => ["assistant", "session", id] as const;

export function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    return error.status === 429
      ? "You asked many questions in a short time. Please wait a minute."
      : error.detail.replace(/^Value error, /, "");
  }
  return "Unable to reach the server. Please try again.";
}

export function useAssistantSettingsQuery() {
  return useQuery({
    queryKey: ["assistant", "settings"],
    queryFn: () => apiFetch<{ engine: AssistantEngine }>(`${PATH}/settings`),
    retry: false,
  });
}

export function useSessionsQuery() {
  return useQuery({
    queryKey: SESSIONS_KEY,
    queryFn: () => apiFetch<ChatSession[]>(`${PATH}/sessions`),
  });
}

export function useSessionQuery(id: string | null) {
  return useQuery({
    queryKey: sessionKey(id ?? ""),
    queryFn: () => apiFetch<ChatSessionDetail>(`${PATH}/sessions/${id}`),
    enabled: id !== null,
    retry: false,
    staleTime: Infinity,
  });
}

export function useAskMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (payload: { question: string; session_id: string | null }) =>
      apiFetch<AskResponse>(`${PATH}/messages`, {
        method: "POST",
        body: payload.session_id ? payload : { question: payload.question },
      }),
    onSuccess: (result) => {
      client.setQueryData<ChatSessionDetail>(
        sessionKey(result.session.id),
        (current) => ({
          ...result.session,
          messages: [
            ...(current?.messages ?? []).filter(
              (item) =>
                ![result.question.id, result.answer.id].includes(item.id),
            ),
            result.question,
            result.answer,
          ],
        }),
      );
      void client.invalidateQueries({ queryKey: SESSIONS_KEY });
    },
  });
}

export function useDeleteSessionMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (id: string) =>
      apiFetch<void>(`${PATH}/sessions/${id}`, { method: "DELETE" }),
    onSuccess: (_, id) => {
      client.removeQueries({ queryKey: sessionKey(id) });
      void client.invalidateQueries({ queryKey: SESSIONS_KEY });
    },
  });
}
