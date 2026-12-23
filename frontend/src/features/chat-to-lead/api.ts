import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError, apiFetch } from "@/lib/api";
import type {
  Capture,
  CaptureChannel,
  CaptureConfirmRequest,
  CaptureDuplicate,
  CaptureEngine,
  CaptureResult,
} from "@/types/capture";

const PATH = "/api/v1/leads/capture";
const captureKey = (id: string) => ["capture", id] as const;

export function errorText(error: unknown): string {
  return error instanceof ApiError
    ? error.detail.replace(/^Value error, /, "")
    : "Unable to reach the server. Please try again.";
}

export function useCaptureSettingsQuery() {
  return useQuery({
    queryKey: ["capture", "settings"],
    queryFn: () => apiFetch<{ engine: CaptureEngine }>(`${PATH}/settings`),
    retry: false,
  });
}

export function useCaptureQuery(id: string) {
  return useQuery({
    queryKey: captureKey(id),
    queryFn: () => apiFetch<Capture>(`${PATH}/${id}`),
    retry: false,
    // A background reload must not replace what the user is correcting.
    staleTime: Infinity,
  });
}

export function useExtractMutation() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (payload: { text: string; channel: CaptureChannel }) =>
      apiFetch<Capture>(`${PATH}/extract`, { method: "POST", body: payload }),
    onSuccess: (capture) =>
      client.setQueryData(captureKey(capture.id), capture),
  });
}

/** Duplicates for the phone and email now in the form. Starts with those found in the chat. */
export function useCaptureDuplicatesQuery(
  capture: Capture,
  phone: string,
  email: string,
) {
  const isUnchanged =
    phone === (capture.fields.phone ?? "") &&
    email === (capture.fields.email ?? "");
  const params = new URLSearchParams();
  if (phone) params.set("phone", phone);
  if (email) params.set("email", email);
  return useQuery({
    queryKey: [...captureKey(capture.id), "duplicates", phone, email],
    queryFn: () =>
      apiFetch<CaptureDuplicate[]>(
        `${PATH}/${capture.id}/duplicates?${params.toString()}`,
      ),
    initialData: isUnchanged ? capture.duplicates : undefined,
    staleTime: Infinity,
    enabled: phone !== "" || email !== "",
    retry: false,
  });
}

export function useConfirmMutation(capture: Capture) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (payload: CaptureConfirmRequest) =>
      apiFetch<CaptureResult>(`${PATH}/${capture.id}/confirm`, {
        method: "POST",
        body: payload,
      }),
    onSuccess: (result) => {
      client.setQueryData<Capture>(captureKey(capture.id), {
        ...capture,
        status: "confirmed",
        confirmed_lead: result.lead,
        confirmed_action: result.action,
      });
      void client.invalidateQueries({ queryKey: ["leads"] });
      void client.invalidateQueries({ queryKey: ["activities"] });
    },
  });
}

export function useDiscardMutation(id: string) {
  return useMutation({
    mutationFn: () =>
      apiFetch<void>(`${PATH}/${id}/discard`, { method: "POST" }),
  });
}

export function useDeleteChatTextMutation(capture: Capture) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: () =>
      apiFetch<void>(`${PATH}/${capture.id}/text`, { method: "DELETE" }),
    onSuccess: () => {
      client.setQueryData<Capture>(captureKey(capture.id), {
        ...capture,
        raw_text: null,
      });
      void client.invalidateQueries({ queryKey: ["activities"] });
    },
  });
}
