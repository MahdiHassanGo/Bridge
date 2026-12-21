"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Search, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import type {
  EligibleLeadOption,
  PipelineStageColumn,
} from "@/types/pipeline";
import { formatMoney, useCreatePipelineDeal, useEligibleLeads } from "../api";

interface NewDealModalProps {
  openStages: PipelineStageColumn[];
  initialStageId?: string | null;
  onClose: () => void;
}

export function NewDealModal({
  openStages,
  initialStageId = null,
  onClose,
}: NewDealModalProps) {
  const [search, setSearch] = useState("");
  const [selectedLead, setSelectedLead] = useState<EligibleLeadOption | null>(
    null,
  );
  const [title, setTitle] = useState("");
  const [amount, setAmount] = useState("");
  const [currency, setCurrency] = useState("BDT");
  const [expectedCloseDate, setExpectedCloseDate] = useState("");
  const [stageId, setStageId] = useState(initialStageId ?? "");

  const leadsQuery = useEligibleLeads(search, !selectedLead);
  const createDeal = useCreatePipelineDeal(onClose);

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !createDeal.isPending) {
        onClose();
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => document.removeEventListener("keydown", handleKey);
  }, [createDeal.isPending, onClose]);

  const pickLead = (lead: EligibleLeadOption) => {
    setSelectedLead(lead);
    setTitle(lead.title);
    setCurrency(lead.currency || "BDT");
    setAmount(lead.budget_max ?? lead.budget_min ?? "");
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-900/40"
        onClick={createDeal.isPending ? undefined : onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-label="New deal"
        className="relative max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-slate-900">New deal</h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded-md p-1 text-slate-500 hover:bg-slate-100"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {!selectedLead ? (
          <div className="space-y-3">
            <label className="block text-sm font-medium text-slate-700">
              Select an eligible lead
              <div className="relative mt-1">
                <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search by lead title, contact, or company"
                  className="block w-full rounded-lg border border-field bg-white py-2 pr-3 pl-9 text-sm font-normal text-slate-900 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
                />
              </div>
            </label>

            {leadsQuery.isPending ? (
              <p className="py-6 text-center text-sm text-slate-500">
                Loading eligible leads…
              </p>
            ) : leadsQuery.isError ? (
              <p role="alert" className="text-sm text-red-700">
                {leadsQuery.error.message}
              </p>
            ) : leadsQuery.data.length === 0 ? (
              <div className="rounded-lg border border-dashed border-slate-300 p-6 text-center text-sm text-slate-600">
                <p>No eligible leads without a deal found.</p>
                <Link
                  href="/leads"
                  className="mt-2 inline-block font-medium text-blue-700 hover:underline"
                >
                  Go to Leads & Contacts
                </Link>
              </div>
            ) : (
              <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-lg border border-slate-200">
                {leadsQuery.data.map((lead) => (
                  <li key={lead.id}>
                    <button
                      type="button"
                      onClick={() => pickLead(lead)}
                      className="block w-full px-3.5 py-2.5 text-left transition-colors hover:bg-slate-100"
                    >
                      <p className="text-sm font-medium text-slate-900">
                        {lead.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {[
                          lead.contact_name,
                          lead.company_name,
                          lead.budget_max
                            ? formatMoney(lead.budget_max, lead.currency)
                            : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              createDeal.mutate({
                lead_id: selectedLead.id,
                lead_version: selectedLead.version,
                title: title.trim(),
                amount: amount.trim() || null,
                currency: currency.trim().toUpperCase(),
                expected_close_date: expectedCloseDate || null,
                stage_id: stageId || null,
              });
            }}
          >
            <div className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 p-3 text-sm">
              <div className="min-w-0">
                <p className="truncate font-medium text-slate-900">
                  {selectedLead.contact_name}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {[
                    selectedLead.company_name,
                    selectedLead.owner_name ?? "Unassigned",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                onClick={() => setSelectedLead(null)}
                className="h-8 shrink-0 px-2.5 text-xs"
              >
                Change
              </Button>
            </div>

            <label className="block text-sm font-medium text-slate-700">
              Deal title *
              <input
                type="text"
                required
                maxLength={200}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-field bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>

            {openStages.length > 0 ? (
              <label className="block text-sm font-medium text-slate-700">
                Stage
                <select
                  value={stageId}
                  onChange={(e) => setStageId(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-field bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-blue-600 focus:outline-none"
                >
                  <option value="">Auto (match lead status)</option>
                  {openStages.map((stage) => (
                    <option key={stage.id} value={stage.id}>
                      {stage.name}
                    </option>
                  ))}
                </select>
              </label>
            ) : null}

            <div className="grid grid-cols-3 gap-3">
              <label className="col-span-2 block text-sm font-medium text-slate-700">
                Amount
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  className="mt-1 block w-full rounded-lg border border-field bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>
              <label className="block text-sm font-medium text-slate-700">
                Currency
                <input
                  type="text"
                  required
                  maxLength={3}
                  pattern="[A-Z]{3}"
                  value={currency}
                  onChange={(e) => setCurrency(e.target.value.toUpperCase())}
                  className="mt-1 block w-full rounded-lg border border-field bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-blue-600 focus:outline-none"
                />
              </label>
            </div>

            <label className="block text-sm font-medium text-slate-700">
              Expected close date
              <input
                type="date"
                value={expectedCloseDate}
                onChange={(e) => setExpectedCloseDate(e.target.value)}
                className="mt-1 block w-full rounded-lg border border-field bg-white px-3 py-2 text-sm font-normal text-slate-900 focus:border-blue-600 focus:outline-none"
              />
            </label>

            {createDeal.isError ? (
              <p role="alert" className="text-xs text-red-700">
                {createDeal.error.message}
              </p>
            ) : null}

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="secondary"
                onClick={onClose}
                disabled={createDeal.isPending}
              >
                Cancel
              </Button>
              <Button type="submit" isLoading={createDeal.isPending}>
                Create deal
              </Button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
