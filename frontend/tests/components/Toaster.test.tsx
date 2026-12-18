import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Toaster } from "@/components/ui/Toaster";
import { toast, useToastStore } from "@/stores/toast-store";

beforeEach(() => {
  useToastStore.getState().clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Toaster", () => {
  it("shows success as status and errors as alert", () => {
    render(<Toaster />);
    act(() => {
      toast.success("Lead created.");
      toast.error("Unable to reach the server.");
    });
    expect(screen.getByRole("status")).toHaveTextContent("Lead created.");
    expect(screen.getByRole("alert")).toHaveTextContent("Unable to reach the server.");
  });

  it("removes a toast on its own, and keeps errors on screen longer", () => {
    vi.useFakeTimers();
    render(<Toaster />);
    act(() => {
      toast.success("Changes saved.");
      toast.error("Save failed.");
    });

    act(() => vi.advanceTimersByTime(3999));
    expect(screen.getByRole("status")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(1));
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
    expect(screen.getByRole("alert")).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(3000));
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("can be dismissed by hand and never stacks more than four", async () => {
    const user = userEvent.setup();
    render(<Toaster />);
    act(() => {
      for (let index = 1; index <= 6; index += 1) {
        toast.info(`Message ${index}`);
      }
    });
    expect(screen.getAllByRole("status").map((item) => item.textContent)).toEqual([
      "Message 3",
      "Message 4",
      "Message 5",
      "Message 6",
    ]);

    await user.click(screen.getAllByRole("button", { name: "Dismiss message" })[0]);
    expect(screen.queryByText("Message 3")).not.toBeInTheDocument();
    expect(screen.getAllByRole("status")).toHaveLength(3);
  });
});

describe("ConfirmDialog", () => {
  it("renders nothing while closed", () => {
    render(
      <ConfirmDialog open={false} title="Are you sure?" onConfirm={vi.fn()} onCancel={vi.fn()} />,
    );
    expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  });

  it("confirms only on the confirm button and focuses cancel first", async () => {
    const user = userEvent.setup();
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        title="Are you sure?"
        description="This quotation will be deleted."
        confirmLabel="Yes, delete"
        tone="danger"
        onConfirm={onConfirm}
        onCancel={onCancel}
      />,
    );

    const dialog = screen.getByRole("alertdialog", { name: "Are you sure?" });
    expect(dialog).toHaveAccessibleDescription("This quotation will be deleted.");
    expect(screen.getByRole("button", { name: "Cancel" })).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Yes, delete" }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
  });

  it("locks both buttons and Escape while the action is running", async () => {
    const user = userEvent.setup();
    const onCancel = vi.fn();
    render(
      <ConfirmDialog
        open
        isLoading
        title="Are you sure?"
        confirmLabel="Deleting..."
        onConfirm={vi.fn()}
        onCancel={onCancel}
      />,
    );
    expect(screen.getByRole("button", { name: "Cancel" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Deleting..." })).toBeDisabled();
    await user.keyboard("{Escape}");
    expect(onCancel).not.toHaveBeenCalled();
  });
});
