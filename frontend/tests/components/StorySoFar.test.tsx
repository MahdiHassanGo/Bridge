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

it("generates on demand and refreshes the handover from current interactions", async () => {
  const fetchStory = vi.mocked(apiFetch).mockReset()
    .mockResolvedValueOnce({
      story: {
        summary: "The buyer agreed to a pilot.", requirements: ["Needs SSO"],
        objections: [], decisions: ["Agreed to a pilot"], open_questions: [],
      },
      source: "gemini", activities_used: 2, limited: true,
    })
    .mockResolvedValueOnce({ story: null, source: null, activities_used: 0, limited: false });
  render(
    <QueryClientProvider client={new QueryClient()}>
      <StorySoFar parent="deals" id="demo-deal" />
    </QueryClientProvider>,
  );
  expect(fetchStory).not.toHaveBeenCalled();
  await userEvent.click(screen.getByRole("button", { name: "Generate summary" }));
  expect(fetchStory).toHaveBeenCalledWith("/api/v1/story-so-far/deals/demo-deal", { method: "POST" });
  expect(await screen.findByText("Needs SSO")).toBeInTheDocument();
  expect(screen.getByText(/Some history was omitted/)).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Refresh summary" }));
  expect(await screen.findByText("No interactions to summarize yet.")).toBeInTheDocument();
  expect(screen.queryByText("Needs SSO")).toBeNull();
});
