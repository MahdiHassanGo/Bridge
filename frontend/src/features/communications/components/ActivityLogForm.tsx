"use client";

import { useQuery } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { useCreateActivityMutation } from "@/features/communications/api";
import {
  ACTIVITY_DIRECTIONS,
  ACTIVITY_OUTCOMES,
  ACTIVITY_TYPES,
  toLocalDateTimeInput,
} from "@/features/communications/format";
import { SelectField, TextareaField } from "@/features/leads/components/fields";
import { apiFetch, ApiError } from "@/lib/api";
import { toast } from "@/stores/toast-store";
import type { ActivityDirection, ActivityType } from "@/types/activities";
import type { LeadListResponse } from "@/types/leads";

interface ActivityLogFormProps {
  leadId?: string;
  contactId?: string;
  onSuccess?: () => void;
}

function errorText(error: unknown): string {
  if (error instanceof ApiError) return error.detail;
  return "Could not save interaction. Please try again.";
}

export function ActivityLogForm({
  leadId,
  contactId,
  onSuccess,
}: ActivityLogFormProps) {
  const createMutation = useCreateActivityMutation();
  const leadsQuery = useQuery({
    queryKey: ["leads", "options"],
    queryFn: () => apiFetch<LeadListResponse>("/api/v1/leads?limit=50"),
    enabled: !leadId && !contactId,
  });

  const [selectedLeadId, setSelectedLeadId] = useState(leadId ?? "");
  const [type, setType] = useState<ActivityType>("call");
  const [direction, setDirection] = useState<ActivityDirection | "">("outbound");
  const [outcome, setOutcome] = useState("");
  const [durationMinutes, setDurationMinutes] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [occurredAt, setOccurredAt] = useState(() => toLocalDateTimeInput());

  const showDirection = type !== "note" && type !== "system";
  const showDuration = type === "call" || type === "meeting";

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const targetLeadId = leadId ?? (selectedLeadId || null);
    if (!targetLeadId && !contactId) {
      toast.error("Please select a lead for this interaction.");
      return;
    }

    const parsedMins =
      durationMinutes.trim() !== "" ? Number(durationMinutes) : null;
    const durationSeconds =
      parsedMins !== null && Number.isFinite(parsedMins) && parsedMins >= 0
        ? Math.round(parsedMins * 60)
        : null;

    try {
      await createMutation.mutateAsync({
        type,
        direction: showDirection && direction ? direction : null,
        subject: subject.trim() || null,
        body: body.trim() || null,
        outcome: outcome || null,
        duration_seconds: showDuration ? durationSeconds : null,
        occurred_at: occurredAt ? new Date(occurredAt).toISOString() : null,
        lead_id: targetLeadId,
        contact_id: contactId ?? null,
      });
      setSubject("");
      setBody("");
      setOutcome("");
      setDurationMinutes("");
      setOccurredAt(toLocalDateTimeInput());
      toast.success("Interaction logged.");
      onSuccess?.();
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-4"
      aria-label="Log interaction"
    >
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {!leadId && !contactId ? (
          <SelectField
            label="Lead"
            name="lead_id"
            value={selectedLeadId}
            onChange={(event) => setSelectedLeadId(event.target.value)}
            required
          >
            <option value="" disabled>
              Select a lead
            </option>
            {(leadsQuery.data?.items ?? []).map((lead) => (
              <option key={lead.id} value={lead.id}>
                {lead.title} — {lead.contact.full_name}
              </option>
            ))}
          </SelectField>
        ) : null}

        <SelectField
          label="Channel"
          name="type"
          value={type}
          onChange={(event) => setType(event.target.value as ActivityType)}
        >
          {ACTIVITY_TYPES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </SelectField>

        {showDirection ? (
          <SelectField
            label="Direction"
            name="direction"
            value={direction}
            onChange={(event) =>
              setDirection(event.target.value as ActivityDirection | "")
            }
          >
            <option value="">Not specified</option>
            {ACTIVITY_DIRECTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </SelectField>
        ) : null}

        <SelectField
          label="Outcome"
          name="outcome"
          value={outcome}
          onChange={(event) => setOutcome(event.target.value)}
        >
          <option value="">No outcome</option>
          {ACTIVITY_OUTCOMES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </SelectField>

        <Input
          label="Occurred at"
          name="occurred_at"
          type="datetime-local"
          value={occurredAt}
          onChange={(event) => setOccurredAt(event.target.value)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className={showDuration ? "sm:col-span-2" : "sm:col-span-3"}>
          <Input
            label="Subject"
            name="subject"
            placeholder="e.g. Pricing follow-up call"
            value={subject}
            onChange={(event) => setSubject(event.target.value)}
            maxLength={255}
          />
        </div>
        {showDuration ? (
          <Input
            label="Duration (minutes)"
            name="duration_minutes"
            type="number"
            min={0}
            step="0.5"
            placeholder="e.g. 10"
            value={durationMinutes}
            onChange={(event) => setDurationMinutes(event.target.value)}
          />
        ) : null}
      </div>

      <TextareaField
        label="Notes / summary"
        name="body"
        placeholder="Key requirements, objections, next steps, or internal note..."
        value={body}
        onChange={(event) => setBody(event.target.value)}
        maxLength={10000}
      />

      <div className="flex justify-end">
        <Button type="submit" isLoading={createMutation.isPending}>
          {createMutation.isPending ? "Saving..." : "Log interaction"}
        </Button>
      </div>
    </form>
  );
}
