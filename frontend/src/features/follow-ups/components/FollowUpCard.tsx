"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import {
  defaultDueInput,
  followUpPriorityLabel,
  followUpPriorityTone,
  followUpStatusLabel,
  followUpTypeLabel,
  formatFollowUpDue,
  isOpenFollowUp,
  isOverdue,
  localInputToIso,
} from "@/features/follow-ups/format";
import type { FollowUpItem } from "@/features/follow-ups/types";

interface FollowUpCardProps {
  item: FollowUpItem;
  busy?: boolean;
  onComplete: (item: FollowUpItem) => void;
  onReschedule: (item: FollowUpItem, dueAtIso: string) => void;
  onSnooze: (item: FollowUpItem) => void;
}

export function FollowUpCard({
  item,
  busy = false,
  onComplete,
  onReschedule,
  onSnooze,
}: FollowUpCardProps) {
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [newDue, setNewDue] = useState(() => defaultDueInput(1));
  const open = isOpenFollowUp(item);
  const overdue = isOverdue(item);

  function handleReschedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!newDue) return;
    onReschedule(item, localInputToIso(newDue));
    setRescheduleOpen(false);
  }

  return (
    <li
      className="flex flex-col gap-3 px-4 py-4 md:px-6"
      data-testid={`follow-up-${item.id}`}
      data-overdue={overdue ? "true" : "false"}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="break-words font-medium text-slate-900">{item.title}</h3>
            <Badge tone={overdue ? "warning" : open ? "accent" : "success"}>
              {overdue ? "Overdue" : followUpStatusLabel(item.status)}
            </Badge>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-600">
            <span className="font-medium text-slate-700">
              {followUpTypeLabel(item.type)}
            </span>
            <span>·</span>
            <span>Due {formatFollowUpDue(item.due_at)}</span>
            <span>·</span>
            <Badge tone={followUpPriorityTone(item.priority)}>
              {followUpPriorityLabel(item.priority)}
            </Badge>
          </p>
          {item.description ? (
            <p className="mt-2 break-words text-sm text-slate-700">
              {item.description}
            </p>
          ) : null}
          <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
            {item.lead ? (
              <Link
                href={`/leads/${item.lead.id}`}
                className="font-medium text-blue-700 hover:underline"
              >
                {item.lead.title}
              </Link>
            ) : null}
            {item.deal ? (
              <span className="font-medium text-slate-700">{item.deal.title}</span>
            ) : null}
            {item.contact ? <span>{item.contact.full_name}</span> : null}
            {item.assignee ? <span>Assigned to {item.assignee.full_name}</span> : null}
          </p>
        </div>

        {open ? (
          <div className="flex shrink-0 flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="primary"
              className="h-8 px-3 text-xs"
              isLoading={busy}
              onClick={() => onComplete(item)}
            >
              Complete
            </Button>
            <Button
              type="button"
              variant="secondary"
              className="h-8 px-3 text-xs"
              disabled={busy}
              onClick={() => setRescheduleOpen((value) => !value)}
            >
              Reschedule
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-8 px-3 text-xs"
              disabled={busy}
              onClick={() => onSnooze(item)}
            >
              Snooze 1 day
            </Button>
          </div>
        ) : null}
      </div>

      {rescheduleOpen ? (
        <form
          onSubmit={handleReschedule}
          aria-label={`Reschedule ${item.title}`}
          className="flex flex-wrap items-end gap-3 rounded-lg border border-slate-200 bg-slate-50 p-3"
        >
          <div className="min-w-56 flex-1">
            <Input
              label="New due date & time"
              id={`reschedule-${item.id}`}
              type="datetime-local"
              value={newDue}
              onChange={(event) => setNewDue(event.target.value)}
              required
            />
          </div>
          <Button type="submit" className="h-10 px-3 text-xs" disabled={busy}>
            Save new time
          </Button>
          <Button
            type="button"
            variant="ghost"
            className="h-10 px-3 text-xs"
            onClick={() => setRescheduleOpen(false)}
          >
            Cancel
          </Button>
        </form>
      ) : null}
    </li>
  );
}
