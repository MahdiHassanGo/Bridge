"use client";

import Link from "next/link";
import { useState } from "react";
import {
  Mail,
  MessageCircle,
  Phone,
  StickyNote,
  Trash2,
  Users,
  Clock,
  ArrowDownLeft,
  ArrowUpRight,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  useActivitiesQuery,
  useDeleteActivityMutation,
} from "@/features/communications/api";
import {
  ACTIVITY_TYPES,
  activityTypeLabel,
  activityTypeTone,
  formatDuration,
  formatOccurredAt,
  outcomeLabel,
} from "@/features/communications/format";
import { ApiError } from "@/lib/api";
import { toast } from "@/stores/toast-store";
import type { Activity, ActivityType } from "@/types/activities";

interface CommunicationTimelineProps {
  leadId?: string;
  contactId?: string;
  typeFilter?: ActivityType | "";
  directionFilter?: "inbound" | "outbound" | "";
  searchQuery?: string;
  showParentLinks?: boolean;
  onTypeFilterChange?: (value: ActivityType | "") => void;
}

function TypeIcon({ type }: { type: ActivityType }) {
  const cls = "h-4 w-4 text-slate-600";
  switch (type) {
    case "call":
      return <Phone className={cls} strokeWidth={1.75} />;
    case "meeting":
      return <Users className={cls} strokeWidth={1.75} />;
    case "email":
      return <Mail className={cls} strokeWidth={1.75} />;
    case "whatsapp":
    case "messenger":
    case "sms":
      return <MessageCircle className={cls} strokeWidth={1.75} />;
    case "note":
      return <StickyNote className={cls} strokeWidth={1.75} />;
    default:
      return <Clock className={cls} strokeWidth={1.75} />;
  }
}

export function CommunicationTimeline({
  leadId,
  contactId,
  typeFilter = "",
  directionFilter = "",
  searchQuery = "",
  showParentLinks = true,
  onTypeFilterChange,
}: CommunicationTimelineProps) {
  const [cursor, setCursor] = useState<string | undefined>(undefined);
  const [pendingDelete, setPendingDelete] = useState<Activity | null>(null);
  const deleteMutation = useDeleteActivityMutation();

  const query = useActivitiesQuery({
    lead_id: leadId,
    contact_id: contactId,
    type: typeFilter,
    direction: directionFilter,
    q: searchQuery,
    cursor,
    limit: 20,
  });

  async function handleConfirmDelete() {
    if (!pendingDelete) return;
    try {
      await deleteMutation.mutateAsync(pendingDelete.id);
      toast.success("Interaction removed.");
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.detail
          : "Could not delete interaction.",
      );
    } finally {
      setPendingDelete(null);
    }
  }

  const items = query.data?.items ?? [];

  return (
    <div className="flex flex-col gap-4">
      {onTypeFilterChange ? (
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setCursor(undefined);
              onTypeFilterChange("");
            }}
            className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
              typeFilter === ""
                ? "border-blue-700 bg-blue-50 text-blue-700"
                : "border-field bg-white text-slate-600 hover:bg-slate-100"
            }`}
          >
            All
          </button>
          {ACTIVITY_TYPES.map((item) => (
            <button
              key={item.value}
              type="button"
              onClick={() => {
                setCursor(undefined);
                onTypeFilterChange(item.value);
              }}
              className={`rounded-md border px-2.5 py-1 text-xs font-medium transition-colors ${
                typeFilter === item.value
                  ? "border-blue-700 bg-blue-50 text-blue-700"
                  : "border-field bg-white text-slate-600 hover:bg-slate-100"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      ) : null}

      {query.isLoading ? (
        <p className="py-8 text-center text-sm text-slate-500">
          Loading timeline...
        </p>
      ) : query.isError ? (
        <p role="alert" className="py-8 text-center text-sm text-red-700">
          Could not load communication history right now. Please try again.
        </p>
      ) : items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-slate-200 py-10 text-center text-sm text-slate-500">
          No interactions recorded yet.
        </div>
      ) : (
        <ol className="divide-y divide-slate-100">
          {items.map((activity) => {
            const duration = formatDuration(activity.duration_seconds);
            const outcome = outcomeLabel(activity.outcome);

            return (
              <li
                key={activity.id}
                className="flex items-start gap-3.5 py-4 first:pt-1 last:pb-1"
              >
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-slate-50">
                  <TypeIcon type={activity.type} />
                </span>

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={activityTypeTone(activity.type)}>
                      {activityTypeLabel(activity.type)}
                    </Badge>
                    {activity.direction ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-500">
                        {activity.direction === "inbound" ? (
                          <ArrowDownLeft className="h-3.5 w-3.5" strokeWidth={1.75} />
                        ) : (
                          <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={1.75} />
                        )}
                        {activity.direction === "inbound" ? "Inbound" : "Outbound"}
                      </span>
                    ) : null}
                    {outcome ? (
                      <Badge tone="neutral">{outcome}</Badge>
                    ) : null}
                    {duration ? (
                      <span className="font-mono text-xs tabular-nums text-slate-500">
                        {duration}
                      </span>
                    ) : null}
                  </div>

                  <p className="mt-1.5 text-sm font-medium text-slate-900">
                    {activity.subject || `${activityTypeLabel(activity.type)} logged`}
                  </p>

                  {activity.body ? (
                    <p className="mt-1 whitespace-pre-wrap text-sm text-slate-600">
                      {activity.body}
                    </p>
                  ) : null}

                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                    <span className="font-mono tabular-nums">
                      {formatOccurredAt(activity.occurred_at)}
                    </span>
                    {activity.author ? (
                      <span>by {activity.author.full_name}</span>
                    ) : null}
                    {showParentLinks && activity.lead ? (
                      <Link
                        href={`/leads/${activity.lead.id}`}
                        className="font-medium text-blue-700 hover:underline"
                      >
                        {activity.lead.title}
                      </Link>
                    ) : null}
                    {showParentLinks && activity.contact ? (
                      <span>{activity.contact.full_name}</span>
                    ) : null}
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setPendingDelete(activity)}
                  className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-red-50 hover:text-red-700"
                  aria-label="Delete interaction"
                >
                  <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                </button>
              </li>
            );
          })}
        </ol>
      )}

      {query.data?.next_cursor || cursor ? (
        <div className="flex items-center justify-end gap-2 border-t border-slate-200 pt-3">
          {cursor ? (
            <Button
              variant="secondary"
              onClick={() => setCursor(undefined)}
              className="h-8 px-3 text-xs"
            >
              Back to latest
            </Button>
          ) : null}
          {query.data?.next_cursor ? (
            <Button
              variant="secondary"
              onClick={() => setCursor(query.data?.next_cursor ?? undefined)}
              className="h-8 px-3 text-xs"
            >
              Load older
            </Button>
          ) : null}
        </div>
      ) : null}

      <ConfirmDialog
        open={pendingDelete !== null}
        title="Delete interaction?"
        description="This entry will be removed from the communication timeline."
        confirmLabel={deleteMutation.isPending ? "Deleting..." : "Yes, delete"}
        tone="danger"
        isLoading={deleteMutation.isPending}
        onConfirm={() => void handleConfirmDelete()}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
