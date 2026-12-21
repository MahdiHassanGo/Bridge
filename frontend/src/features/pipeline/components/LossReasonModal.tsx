"use client";

import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";
import type { PipelineDealCard } from "@/types/pipeline";
import { formatMoney, useMoveDeal } from "../api";

interface LossReason {
  id: number;
  code: string;
  label: string;
  is_active: boolean;
}

interface LossReasonModalProps {
  deal: PipelineDealCard;
  targetStageId: string;
  targetPosition?: number | null;
  onClose: () => void;
}

export function LossReasonModal({
  deal,
  targetStageId,
  targetPosition = null,
  onClose,
}: LossReasonModalProps) {
  const userId = useAuthStore((s) => s.user?.id);
  const [reasonId, setReasonId] = useState(
    deal.lost_reason_id ? String(deal.lost_reason_id) : "",
  );
  const [competitor, setCompetitor] = useState(deal.lost_competitor ?? "");
  const [note, setNote] = useState(deal.lost_note ?? "");

  const reasonsQuery = useQuery({
    queryKey: ["lost-deals", userId, "reasons"],
    enabled: Boolean(userId),
    queryFn: () => apiFetch<LossReason[]>("/api/v1/lost-deals/reasons"),
  });

  const moveDeal = useMoveDeal();

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !moveDeal.isPending) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [moveDeal.isPending, onClose]);

  const activeReasons =
    reasonsQuery.data?.filter(
      (r) => r.is_active || r.id === deal.lost_reason_id,
    ) ?? [];
  const selectedReason = activeReasons.find((r) => String(r.id) === reasonId);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-900/40"
        onClick={moveDeal.isPending ? undefined : onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Mark deal as lost"
        className="relative w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">
            Mark deal as lost
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mb-4 rounded-lg bg-slate-50 p-3 text-sm">
          <p className="font-semibold text-slate-900">{deal.title}</p>
          <p className="text-xs text-slate-600">
            {[deal.customer, formatMoney(deal.amount, deal.currency)]
              .filter(Boolean)
              .join(" · ")}
          </p>
        </div>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!reasonId) return;
            moveDeal.mutate(
              {
                dealId: deal.id,
                version: deal.version,
                stage_id: targetStageId,
                kanban_position: targetPosition,
                lost_reason_id: Number(reasonId),
                lost_competitor: competitor.trim() || null,
                lost_note: note.trim() || null,
              },
              { onSuccess: onClose },
            );
          }}
        >
          <label className="block text-sm font-medium text-slate-700">
            Loss reason *
            <select
              required
              value={reasonId}
              onChange={(e) => setReasonId(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-field bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-blue-600 focus:outline-none"
            >
              <option value="">Select a reason</option>
              {activeReasons.map((reason) => (
                <option key={reason.id} value={reason.id}>
                  {reason.label}
                </option>
              ))}
            </select>
          </label>

          {reasonsQuery.isError ? (
            <p role="alert" className="text-xs text-red-700">
              Could not load loss reasons. Please try again.
            </p>
          ) : null}

          <label className="block text-sm font-medium text-slate-700">
            Competitor
            <input
              type="text"
              maxLength={120}
              value={competitor}
              onChange={(e) => setCompetitor(e.target.value)}
              placeholder={
                selectedReason?.code === "competitor"
                  ? "Optional if buyer withheld name"
                  : "Optional"
              }
              className="mt-1 block w-full rounded-lg border border-field bg-white px-3 py-2 text-sm font-normal text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </label>

          <label className="block text-sm font-medium text-slate-700">
            Notes
            <textarea
              rows={3}
              maxLength={2000}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Context for why this deal was lost..."
              className="mt-1 block w-full rounded-lg border border-field bg-white px-3 py-2 text-sm font-normal text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
          </label>

          {moveDeal.isError ? (
            <p role="alert" className="text-xs text-red-700">
              {moveDeal.error.message}
            </p>
          ) : null}

          <div className="flex justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              onClick={onClose}
              disabled={moveDeal.isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              variant="danger"
              disabled={!reasonId}
              isLoading={moveDeal.isPending}
            >
              Confirm loss
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
