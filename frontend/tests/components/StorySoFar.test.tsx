import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it, vi } from "vitest";
import { StorySoFar } from "@/features/summarizer/StorySoFar";
import { apiFetch } from "@/lib/api";

vi.mock("@/lib/api", async (importOriginal) => ({
  ...await importOriginal<typeof import("@/lib/api")>(),
  apiFetch: vi.fn(),
}));

it("generates on demand, shows enriched handover fields, and refreshes", async () => {
  const fetchStory = vi.mocked(apiFetch).mockReset()
    .mockResolvedValueOnce({
      story: {
        summary: "The buyer agreed to a pilot.",
        requirements: ["Needs SSO"],
        objections: [],
        decisions: ["Agreed to a pilot"],
        open_questions: ["Location pin ta pathaben?"],
        next_steps: ["Send Google Maps pin before Friday."],
        sentiment: "positive",
      },
      source: "openrouter",
      activities_used: 2,
      limited: true,
      channels: ["whatsapp", "call"],
      earliest_activity_at: "2026-12-12T10:00:00Z",
      latest_activity_at: "2026-12-15T01:17:00Z",
      generated_at: "2026-12-21T09:00:00Z",
      fallback_reason: "gemini_HTTPStatusError",
    })
    .mockResolvedValueOnce({
      story: null,
      source: null,
      activities_used: 0,
      limited: false,
      channels: [],
    });

  render(
    <QueryClientProvider client={new QueryClient()}>
      <StorySoFar parent="deals" id="demo-deal" />
    </QueryClientProvider>,
  );
  expect(fetchStory).not.toHaveBeenCalled();

  await userEvent.click(screen.getByRole("button", { name: "Generate summary" }));
  expect(fetchStory).toHaveBeenCalledWith("/api/v1/story-so-far/deals/demo-deal", {
    method: "POST",
  });
  expect(await screen.findByText("Needs SSO")).toBeInTheDocument();
  expect(screen.getByText("OpenRouter AI")).toBeInTheDocument();
  expect(screen.getByText("Positive")).toBeInTheDocument();
  expect(screen.getByText("WhatsApp")).toBeInTheDocument();
  expect(screen.getByText("Send Google Maps pin before Friday.")).toBeInTheDocument();
  expect(screen.getByText("Location pin ta pathaben?")).toBeInTheDocument();
  expect(screen.getByText(/Some older history was omitted/)).toBeInTheDocument();
  expect(screen.getByText(/Used fallback after primary provider failed/)).toBeInTheDocument();

  await userEvent.click(screen.getByRole("button", { name: "Refresh summary" }));
  expect(await screen.findByText("No interactions to summarize yet.")).toBeInTheDocument();
  expect(screen.queryByText("Needs SSO")).toBeNull();
});
