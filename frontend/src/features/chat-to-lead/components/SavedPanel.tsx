"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  errorText,
  useDeleteChatTextMutation,
} from "@/features/chat-to-lead/api";
import { toast } from "@/stores/toast-store";
import type { Capture } from "@/types/capture";

export function SavedPanel({
  capture,
  onRestart,
}: {
  capture: Capture;
  onRestart: () => void;
}) {
  const deleteMutation = useDeleteChatTextMutation(capture);
  const [confirming, setConfirming] = useState(false);
  const lead = capture.confirmed_lead;

  async function handleDelete() {
    try {
      await deleteMutation.mutateAsync();
      toast.success("Chat text deleted.");
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setConfirming(false);
    }
  }

  return (
    <Card className="flex max-w-3xl flex-col gap-6">
      <div className="flex items-start gap-4">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-emerald-50 text-emerald-700">
          <CheckCircle2
            className="h-5 w-5"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </span>
        <div className="min-w-0">
          <h2 className="break-words text-base font-medium text-slate-900">
            {capture.confirmed_action === "attached"
              ? "Chat added to the lead"
              : "Lead created"}
            {lead ? `: ${lead.title}` : ""}
          </h2>
          <p className="mt-1 text-sm text-slate-600">
            The chat, urgency and follow-up date are in the lead&apos;s
            communication history.
          </p>
          {lead ? null : (
            <p className="mt-1 text-sm text-slate-600">
              You can no longer open this lead.
            </p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-2 sm:pl-14">
        {lead ? (
          <Link
            href={`/leads/${lead.id}`}
            className="inline-flex h-10 items-center rounded-lg bg-blue-700 px-4 text-sm font-medium text-white hover:bg-blue-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            Open lead
          </Link>
        ) : null}
        <Button variant="secondary" onClick={onRestart}>
          Paste another chat
        </Button>
      </div>

      <div className="border-t border-slate-200 pt-5 text-sm text-slate-600">
        {capture.raw_text === null ? (
          <p>The original chat text has been deleted.</p>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p>No longer need the original chat? The lead stays.</p>
            <Button variant="secondary" onClick={() => setConfirming(true)}>
              Delete chat text
            </Button>
          </div>
        )}
      </div>

      <ConfirmDialog
        open={confirming}
        title="Delete the chat text?"
        description="The original messages are removed for good. The lead and the details you saved stay."
        confirmLabel={deleteMutation.isPending ? "Deleting..." : "Yes, delete"}
        tone="danger"
        isLoading={deleteMutation.isPending}
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirming(false)}
      />
    </Card>
  );
}
