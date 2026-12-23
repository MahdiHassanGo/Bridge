import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { it, expect, vi, afterEach } from "vitest";
import { LossForm } from "@/features/lost-deals/DealForms";
import { reportQuery } from "@/features/lost-deals/Dashboard";
import type { Deal } from "@/features/lost-deals/api";
import { useAuthStore } from "@/stores/auth-store";
import type { User } from "@/types/auth";

afterEach(() => {
  vi.restoreAllMocks();
  useAuthStore.getState().logout();
});
it("preserves multiple reasons and drops stale date restrictions for all time", () => {
  expect(
    reportQuery(
      "reason=pricing&reason=timing&tab=Overview&period=All+time&start=2026-01-01",
    ),
  ).toBe("reason=pricing&reason=timing");
});
it("requires a reason, allows a withheld name and sends the version and Bangla note", async () => {
  const user = userEvent.setup();
  useAuthStore.setState({ user: { id: "rep" } as User });
  HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = vi.fn();
  const close = vi.fn();
  let sent;
  vi.spyOn(globalThis, "fetch").mockImplementation(async (_, init) => {
    if (init?.method === "POST") {
      sent = JSON.parse(String(init.body));
      return Response.json({});
    }
    return Response.json([
      { id: 2, label: "Competitor", code: "competitor", is_active: true },
    ]);
  });
  const deal = {
    id: "one",
    title: "Demo",
    status: "open",
    version: 4,
    amount: null,
  } as Deal;
  render(
    <QueryClientProvider client={new QueryClient()}>
      <LossForm deal={deal} close={close} />
    </QueryClientProvider>,
  );
  const button = screen.getByText("Confirm loss");
  expect(button).toBeDisabled();
  await user.selectOptions(
    screen.getByLabelText(/Loss reason/),
    await screen.findByRole("option", { name: "Competitor", hidden: true }),
  );
  await user.type(screen.getByLabelText(/Notes/), "ক্রয় স্থগিত");
  await user.click(button);
  await waitFor(() => expect(close).toHaveBeenCalled());
  expect(sent).toEqual({
    lost_reason_id: 2,
    version: 4,
    lost_competitor: null,
    lost_note: "ক্রয় স্থগিত",
  });
});
