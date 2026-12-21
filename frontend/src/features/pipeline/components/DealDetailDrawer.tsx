"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { StorySoFar } from "@/features/summarizer/StorySoFar";
import { apiFetch } from "@/lib/api";
import { useAuthStore } from "@/stores/auth-store";
import type {
  OwnerOption,
  PipelineDealCard,
  PipelineStageColumn,
} from "@/types/pipeline";
import {
  formatMoney,
  formatShortDate,
  useDeleteDeal,
  useUpdateDeal,
} from "../api";

interface DealHistoryEntry {
  name: string;
  changed_at: string;
  seconds_in_prev_stage: number | null;
}

interface DealDetailResponse {
  id: string;
  lead_id: string | null;
  title: string;
  customer: string | null;
  company: string | null;
  owner: string | null;
  owner_id: string | null;
  team: string | null;
  source: string | null;
  amount: string | null;
  currency: string;
  stage: string;
  status: "open" | "won" | "lost";
  version: number;
  expected_close_date: string | null;
  closed_at: string | null;
  created_at: string;
  reason: string | null;
  lost_competitor: string | null;
  lost_note: string | null;
  history: DealHistoryEntry[];
}

interface DealDetailDrawerProps {
  deal: PipelineDealCard;
  stages: PipelineStageColumn[];
  owners: OwnerOption[];
  onClose: () => void;
  onMoveRequest: (deal: PipelineDealCard, targetStageId: string) => void;
}

function formatDuration(seconds: number | null): string | null {
  if (seconds === null || seconds < 60) {
    return null;
  }
  const days = Math.floor(seconds / 86400);
  if (days >= 1) {
    return `${days}d in previous stage`;
  }
  const hours = Math.floor(seconds / 3600);
  if (hours >= 1) {
    return `${hours}h in previous stage`;
  }
  return `${Math.floor(seconds / 60)}m in previous stage`;
}

export function DealDetailDrawer({
  deal,
  stages,
  owners,
  onClose,
  onMoveRequest,
}: DealDetailDrawerProps) {
  const userId = useAuthStore((s) => s.user?.id);
  const role = useAuthStore((s) => s.user?.role);

  const [title, setTitle] = useState(deal.title);
  const [amount, setAmount] = useState(deal.amount ?? "");
  const [currency, setCurrency] = useState(deal.currency);
  const [expectedCloseDate, setExpectedCloseDate] = useState(
    deal.expected_close_date ?? "",
  );
  const [ownerId, setOwnerId] = useState(deal.owner_id ?? "");
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  useEffect(() => {
    setTitle(deal.title);
    setAmount(deal.amount ?? "");
    setCurrency(deal.currency);
    setExpectedCloseDate(deal.expected_close_date ?? "");
    setOwnerId(deal.owner_id ?? "");
  }, [deal]);

  const detailQuery = useQuery({
    queryKey: ["pipeline", userId, "detail", deal.id, deal.version],
    enabled: Boolean(userId),
    queryFn: () => apiFetch<DealDetailResponse>(`/api/v1/deals/${deal.id}`),
  });

  const updateDeal = useUpdateDeal();
  const deleteDeal = useDeleteDeal(() => {
    setConfirmDeleteOpen(false);
    onClose();
  });

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !confirmDeleteOpen) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [confirmDeleteOpen, onClose]);

  const canUnassign = role === "admin" || role === "manager";
  const detail = detailQuery.data;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div
        className="absolute inset-0 bg-slate-900/40"
        onClick={onClose}
        aria-hidden="true"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Deal details"
        className="relative flex h-dvh w-full max-w-lg flex-col bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div className="min-w-0">
            <h2 className="truncate text-lg font-semibold text-slate-900">
              {deal.title}
            </h2>
            <p className="truncate text-xs text-slate-500">
              {[deal.customer, deal.company].filter(Boolean).join(" · ") ||
                "Deal details"}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close drawer"
            onClick={onClose}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 space-y-6 overflow-y-auto px-6 py-5 text-sm">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5">
            <label className="block text-xs font-medium text-slate-600">
              Current stage
              <select
                value={deal.stage_id}
                onChange={(e) => {
                  const next = e.target.value;
                  if (next && next !== deal.stage_id) {
                    onMoveRequest(deal, next);
                  }
                }}
                className="mt-1.5 block w-full rounded-lg border border-field bg-white px-3 py-2 text-sm font-medium text-slate-900 focus:border-blue-600 focus:outline-none"
              >
                {stages.map((stage) => (
                  <option key={stage.id} value={stage.id}>
                    {stage.name}
                  </option>
                ))}
              </select>
            </label>
            <p className="mt-2 text-xs text-slate-500">
              Value: <strong className="text-slate-800">{formatMoney(deal.amount, deal.currency)}</strong>
              {" · "}
              {deal.days_in_stage === 0
                ? "Entered stage today"
                : `${deal.days_in_stage}d in stage`}
            </p>
          </div>

          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              const payload: {
                dealId: string;
                version: number;
                title?: string;
                amount?: string | null;
                currency?: string;
                expected_close_date?: string | null;
                owner_id?: string | null;
              } = {
                dealId: deal.id,
                version: deal.version,
              };
              if (title.trim() !== deal.title) {
                payload.title = title.trim();
              }
              const nextAmount = amount.trim() || null;
              if (nextAmount !== deal.amount) {
                payload.amount = nextAmount;
              }
              const nextCurrency = currency.trim().toUpperCase();
              if (nextCurrency !== deal.currency) {
                payload.currency = nextCurrency;
              }
              const nextDate = expectedCloseDate || null;
              if (nextDate !== deal.expected_close_date) {
                payload.expected_close_date = nextDate;
              }
              const nextOwner = ownerId || null;
              if (nextOwner !== deal.owner_id) {
                payload.owner_id = nextOwner;
              }
              if (Object.keys(payload).length <= 2) {
                return;
              }
              updateDeal.mutate(payload);
            }}
          >
            <h3 className="text-sm font-semibold text-slate-900">Edit deal</h3>
            <label className="block text-xs font-medium text-slate-600">
              Title
              <input
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-field bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>

            <div className="grid grid-cols-3 gap-3">
              <label className="col-span-2 block text-xs font-medium text-slate-600">
                Amount
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-field bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>
              <label className="block text-xs font-medium text-slate-600">
                Currency
                <input
                  type="text"
                  required
                  maxLength={3}
                  pattern="[A-Z]{3}"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  className="mt-1 block w-full rounded-lg border border-field bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="block text-xs font-medium text-slate-600">
                Expected close date
                <input
                  type="date"
                  value={expectedCloseDate}
                  onChange={(e) => setExpectedCloseDate(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-field bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>

              <label className="block text-xs font-medium text-slate-600">
                Owner
                <select
                  value={ownerId}
                  onChange={(e) => setOwnerId(e.target.value)}
                  disabled={owners.length === 0}
                  className="mt-1 block w-full rounded-lg border border-field bg-white px-3 py-2 text-sm text-slate-900 focus:border-blue-600 focus:outline-none disabled:bg-slate-50"
                >
                  {canUnassign ? <option value="">Unassigned</option> : null}
                  {owners.map((owner) => (
                    <option key={owner.id} value={owner.id}>
                      {owner.full_name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex justify-end">
              <Button type="submit" isLoading={updateDeal.isPending}>
                Save changes
              </Button>
            </div>
          </form>

          {deal.status === "lost" && deal.reason ? (
            <div className="rounded-lg border border-rose-200 bg-rose-50 p-3.5 text-xs text-rose-900">
              <p className="font-semibold">Loss reason: {deal.reason}</p>
              {deal.lost_competitor ? (
                <p className="mt-1">Competitor: {deal.lost_competitor}</p>
              ) : null}
              {deal.lost_note ? (
                <p className="mt-1 whitespace-pre-wrap">{deal.lost_note}</p>
              ) : null}
            </div>
          ) : null}

          <div>
            <h3 className="mb-3 text-sm font-semibold text-slate-900">
              Stage history
            </h3>
            {detailQuery.isPending ? (
              <p className="text-xs text-slate-500">Loading history…</p>
            ) : detailQuery.isError ? (
              <p className="text-xs text-red-700">Could not load history.</p>
            ) : (
              <ol className="space-y-3 border-l-2 border-blue-200 pl-4">
                {(detail?.history ?? []).map((entry, idx) => {
                  const duration = formatDuration(entry.seconds_in_prev_stage);
                  return (
                    <li key={`${entry.changed_at}-${idx}`} className="text-xs">
                      <p className="font-medium text-slate-900">
                        {entry.name}
                      </p>
                      <p className="text-slate-500">
                        {formatShortDate(entry.changed_at)}
                        {duration ? ` · ${duration}` : ""}
                      </p>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>

          <StorySoFar key={deal.id} parent="deals" id={deal.id} />

          {deal.lead_id ? (
            <div className="flex flex-wrap gap-4 border-t border-slate-100 pt-4 text-xs font-medium text-blue-700">
              <Link href={`/leads/${deal.lead_id}`} className="hover:underline">
                View linked lead
              </Link>
              <Link
                href={`/leads/${deal.lead_id}#communications`}
                className="hover:underline"
              >
                Communication history
              </Link>
            </div>
          ) : null}
        </div>

        <div className="flex items-center justify-between border-t border-slate-200 bg-slate-50 px-6 py-3">
          <Button
            type="button"
            variant="ghost"
            onClick={() => setConfirmDeleteOpen(true)}
            className="text-red-600! hover:bg-red-50! hover:text-red-700!"
          >
            <Trash2 className="h-4 w-4" />
            Delete deal
          </Button>
          <Button type="button" variant="secondary" onClick={onClose}>
            Done
          </Button>
        </div>
      </aside>

      <ConfirmDialog
        open={confirmDeleteOpen}
        title="Delete this deal?"
        description={`"${deal.title}" will be removed from the sales pipeline.`}
        confirmLabel="Delete"
        tone="danger"
        isLoading={deleteDeal.isPending}
        onConfirm={() => deleteDeal.mutate(deal.id)}
        onCancel={() => setConfirmDeleteOpen(false)}
      />
    </div>
  );
}
