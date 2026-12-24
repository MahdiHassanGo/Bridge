"use client";

import { useState, type FormEvent } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import {
  useCreateFollowUpMutation,
  useFollowUpDealOptionsQuery,
  useFollowUpLeadOptionsQuery,
} from "@/features/follow-ups/api";
import {
  FOLLOW_UP_PRIORITIES,
  FOLLOW_UP_TYPES,
  defaultDueInput,
  localInputToIso,
} from "@/features/follow-ups/format";
import { SelectField, TextareaField } from "@/features/leads/components/fields";
import { Input } from "@/components/ui/Input";
import { ApiError } from "@/lib/api";
import { toast } from "@/stores/toast-store";
import type {
  FollowUpPriority,
  FollowUpType,
} from "@/features/follow-ups/types";

export interface FollowUpPrefill {
  lead_id?: string | null;
  lead_label?: string | null;
  deal_id?: string | null;
  title?: string;
  type?: FollowUpType;
  priority?: FollowUpPriority;
}

interface FollowUpFormModalProps {
  open: boolean;
  onClose: () => void;
  initial?: FollowUpPrefill | null;
}

export function FollowUpFormModal({
  open,
  onClose,
  initial,
}: FollowUpFormModalProps) {
  const createMutation = useCreateFollowUpMutation();
  const leadsQuery = useFollowUpLeadOptionsQuery(open);
  const dealsQuery = useFollowUpDealOptionsQuery(open);

  const [type, setType] = useState<FollowUpType>(initial?.type ?? "call");
  const [title, setTitle] = useState(initial?.title ?? "");
  const [priority, setPriority] = useState<FollowUpPriority>(
    initial?.priority ?? "normal",
  );
  const [dueAt, setDueAt] = useState(() => defaultDueInput(1));
  const [leadId, setLeadId] = useState(initial?.lead_id ?? "");
  const [dealId, setDealId] = useState(initial?.deal_id ?? "");
  const [description, setDescription] = useState("");
  const [formError, setFormError] = useState<string | null>(null);

  if (!open) return null;

  const leadOptions = leadsQuery.data?.items ?? [];
  const selectedLeadMissing =
    leadId !== "" && !leadOptions.some((lead) => lead.id === leadId);
  const displayLeadOptions = selectedLeadMissing
    ? [
        ...leadOptions,
        {
          id: leadId,
          title: initial?.lead_label ?? "Selected lead",
        },
      ]
    : leadOptions;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (title.trim().length < 2) {
      setFormError("Please enter a follow-up title.");
      return;
    }
    if (!dueAt) {
      setFormError("Please choose a due date and time.");
      return;
    }
    try {
      await createMutation.mutateAsync({
        type,
        title: title.trim(),
        description: description.trim() || null,
        priority,
        due_at: localInputToIso(dueAt),
        lead_id: leadId || null,
        deal_id: dealId || null,
      });
      toast.success("Follow-up scheduled.");
      onClose();
    } catch (error) {
      if (error instanceof ApiError) setFormError(error.detail);
      else setFormError("Could not schedule this follow-up. Please try again.");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-900/40"
        onClick={createMutation.isPending ? undefined : onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="follow-up-form-title"
        className="relative max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2
              id="follow-up-form-title"
              className="text-base font-semibold text-slate-900"
            >
              Schedule follow-up
            </h2>
            <p className="text-sm text-slate-600">
              Set a due date and reminder for a lead or deal.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close schedule follow-up"
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-4 w-4" strokeWidth={1.75} />
          </button>
        </div>

        {formError ? (
          <div
            role="alert"
            className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {formError}
          </div>
        ) : null}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" aria-label="Schedule follow-up">
          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Follow-up type"
              name="type"
              value={type}
              onChange={(event) => setType(event.target.value as FollowUpType)}
            >
              {FOLLOW_UP_TYPES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Priority"
              name="priority"
              value={priority}
              onChange={(event) =>
                setPriority(event.target.value as FollowUpPriority)
              }
            >
              {FOLLOW_UP_PRIORITIES.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </SelectField>
          </div>

          <Input
            label="Title"
            name="title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            maxLength={255}
            placeholder="Call about the Dhanmondi flat"
            required
          />

          <div className="grid gap-4 sm:grid-cols-2">
            <SelectField
              label="Lead (optional)"
              name="lead_id"
              value={leadId}
              onChange={(event) => setLeadId(event.target.value)}
            >
              <option value="">No lead</option>
              {displayLeadOptions.map((lead) => (
                <option key={lead.id} value={lead.id}>
                  {lead.title}
                </option>
              ))}
            </SelectField>
            <SelectField
              label="Deal (optional)"
              name="deal_id"
              value={dealId}
              onChange={(event) => setDealId(event.target.value)}
            >
              <option value="">No deal</option>
              {(dealsQuery.data?.items ?? []).map((deal) => (
                <option key={deal.id} value={deal.id}>
                  {deal.title}
                </option>
              ))}
            </SelectField>
          </div>

          <Input
            label="Due date & time"
            id="follow-up-due-at"
            name="due_at"
            type="datetime-local"
            value={dueAt}
            onChange={(event) => setDueAt(event.target.value)}
            required
          />

          <TextareaField
            label="Notes"
            name="description"
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            maxLength={5000}
            placeholder="Anything to remember before the follow-up"
          />

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={createMutation.isPending}
            >
              Cancel
            </Button>
            <Button type="submit" isLoading={createMutation.isPending}>
              {createMutation.isPending ? "Scheduling..." : "Schedule follow-up"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
