import type { DemoRequest } from "@/features/landing/validation";
import { blankToNull } from "@/features/leads/format";
import { ApiError, apiFetch } from "@/lib/api";

/**
 * Send a demo request to the public lead endpoint.
 * Resolves only when the API confirms it received the request, and throws in every other case.
 */
export async function submitDemoRequest(request: DemoRequest): Promise<void> {
  const result = await apiFetch<{ status?: string } | null>(
    "/api/v1/public/leads",
    {
      method: "POST",
      // This page is public, so a token left over from an earlier sign-in must not be sent.
      skipAuth: true,
      body: {
        full_name: request.fullName.trim(),
        phone: blankToNull(request.phone),
        email: blankToNull(request.email),
        company_name: blankToNull(request.companyName),
        message: blankToNull(request.message),
        website: request.website,
      },
    },
  );
  if (result?.status !== "received") {
    throw new Error("The API did not confirm the demo request.");
  }
}

/** A message for the visitor. It never shows raw server or network errors. */
export function describeSubmitError(error: unknown): string {
  if (error instanceof ApiError && error.status === 429) {
    return "There have been several requests from your network. Please wait a few minutes, then try again.";
  }
  if (error instanceof ApiError && error.status === 422) {
    const reason = error.detail.replace(/^Value error, /, "");
    return `Please check your details and try again. ${reason}`;
  }
  return "Something went wrong on our side or with the connection. Please try again in a moment.";
}
