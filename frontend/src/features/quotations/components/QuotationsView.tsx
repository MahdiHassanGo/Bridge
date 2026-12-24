"use client";

import { useEffect, useMemo, useState } from "react";
import { FilePlus2, FileSpreadsheet } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ApiError } from "@/lib/api";
import {
  downloadQuotationPdf,
  useQuotationDetailQuery,
  useQuotationSummaryQuery,
  useQuotationsQuery,
  useUpdateQuotationStatusMutation,
} from "@/features/quotations/api";
import { QuotationBuilder } from "@/features/quotations/components/QuotationBuilder";
import { QuotationDetail } from "@/features/quotations/components/QuotationDetail";
import {
  formatMoney,
  formatQuotationDate,
  quotationStatusLabel,
  quotationStatusTone,
} from "@/features/quotations/format";
import type {
  Quotation,
  QuotationStatus,
} from "@/features/quotations/types";
import { toast } from "@/stores/toast-store";

type Filter = QuotationStatus | "all";

const FILTERS: Array<{ value: Filter; label: string }> = [
  { value: "all", label: "All" },
  { value: "draft", label: "Draft" },
  { value: "sent", label: "Sent" },
  { value: "accepted", label: "Accepted" },
  { value: "rejected", label: "Rejected" },
];

function errorDetail(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.detail;
  return fallback;
}

function StatCard({
  label,
  value,
  hint,
  testId,
}: {
  label: string;
  value: string | number;
  hint: string;
  testId: string;
}) {
  return (
    <Card className="!p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
        {label}
      </p>
      <p
        className="mt-1 break-words text-xl font-semibold tabular-nums text-slate-900"
        data-testid={testId}
      >
        {value}
      </p>
      <p className="mt-1 text-xs text-slate-500">{hint}</p>
    </Card>
  );
}

export function QuotationsView() {
  const [filter, setFilter] = useState<Filter>("all");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [builder, setBuilder] = useState<
    { key: number; mode: "create"; quotation: null } | { key: number; mode: "edit"; quotation: Quotation } | null
  >(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);

  const listQuery = useQuotationsQuery(filter);
  const summaryQuery = useQuotationSummaryQuery();
  const detailQuery = useQuotationDetailQuery(selectedId ?? "", selectedId !== null);
  const statusMutation = useUpdateQuotationStatusMutation();

  const items = useMemo(() => listQuery.data?.items ?? [], [listQuery.data]);
  const selectedFromList = items.find((item) => item.id === selectedId) ?? null;
  const selected = detailQuery.data ?? selectedFromList;

  useEffect(() => {
    if (items.length === 0) {
      if (selectedId !== null) setSelectedId(null);
      return;
    }
    if (!selectedId || !items.some((item) => item.id === selectedId)) {
      setSelectedId(items[0].id);
    }
  }, [items, selectedId]);

  const summary = summaryQuery.data;

  function openCreate() {
    setBuilder((prev) => ({ key: (prev?.key ?? 0) + 1, mode: "create", quotation: null }));
  }

  function openEdit(quotation: Quotation) {
    setBuilder((prev) => ({
      key: (prev?.key ?? 0) + 1,
      mode: "edit",
      quotation,
    }));
  }

  function handleSaved(saved: Quotation) {
    setSelectedId(saved.id);
  }

  function handleStatusChange(quotation: Quotation, status: QuotationStatus) {
    statusMutation.mutate(
      { id: quotation.id, payload: { version: quotation.version, status } },
      {
        onSuccess: () => toast.success(`Quotation marked ${quotationStatusLabel(status).toLowerCase()}.`),
        onError: (error) =>
          toast.error(errorDetail(error, "Could not update quotation status.")),
      },
    );
  }

  async function handleDownload(quotation: Quotation) {
    setDownloadingId(quotation.id);
    try {
      await downloadQuotationPdf(quotation);
    } catch (error) {
      toast.error(errorDetail(error, "Could not download the PDF."));
    } finally {
      setDownloadingId(null);
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Quotations & Proposals
          </h1>
          <p className="text-sm text-slate-600">
            Build itemized BDT quotations, track responses and download branded PDFs.
          </p>
        </div>
        <Button type="button" onClick={openCreate} className="whitespace-nowrap">
          <FilePlus2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          New quotation
        </Button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Total"
          value={summary ? summary.total : "—"}
          hint="All quotations"
          testId="quotation-stat-total"
        />
        <StatCard
          label="Draft"
          value={summary ? summary.draft : "—"}
          hint="Waiting to be sent"
          testId="quotation-stat-draft"
        />
        <StatCard
          label="Sent"
          value={summary ? summary.sent : "—"}
          hint="Awaiting customer response"
          testId="quotation-stat-sent"
        />
        <StatCard
          label="Accepted value"
          value={
            summary
              ? formatMoney(summary.accepted_value, summary.currency || "BDT")
              : "—"
          }
          hint="Won quotation value"
          testId="quotation-stat-accepted-value"
        />
      </div>

      {summaryQuery.isError ? (
        <p role="alert" className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {errorDetail(summaryQuery.error, "Quotation summary could not be loaded.")}
        </p>
      ) : null}

      <div
        role="group"
        aria-label="Filter quotations"
        className="flex flex-wrap gap-2"
      >
        {FILTERS.map((option) => {
          const active = filter === option.value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(option.value)}
              className={`h-8 rounded-full border px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                active
                  ? "border-blue-700 bg-blue-700 font-medium text-white"
                  : "border-field bg-white text-slate-700 hover:bg-slate-100"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[22rem_1fr]">
        <Card className="overflow-hidden !p-0">
          {listQuery.isLoading ? (
            <p role="status" className="px-4 py-10 text-center text-sm text-slate-500">
              Loading quotations...
            </p>
          ) : listQuery.isError ? (
            <p role="alert" className="px-4 py-10 text-center text-sm text-red-700">
              {errorDetail(
                listQuery.error,
                "Quotations could not be loaded. Please try again.",
              )}
            </p>
          ) : items.length === 0 ? (
            <div className="flex flex-col items-center gap-3 px-4 py-10 text-center">
              <FileSpreadsheet
                className="h-8 w-8 text-slate-400"
                strokeWidth={1.5}
                aria-hidden="true"
              />
              <p className="text-sm text-slate-600">
                No quotations in this view yet.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-200">
              {items.map((quotation) => {
                const active = quotation.id === selectedId;
                return (
                  <li key={quotation.id}>
                    <button
                      type="button"
                      data-testid={`quotation-row-${quotation.id}`}
                      aria-pressed={active}
                      onClick={() => setSelectedId(quotation.id)}
                      className={`flex w-full flex-col gap-1 px-4 py-3 text-left transition-colors ${
                        active ? "bg-blue-50/70" : "hover:bg-slate-50"
                      }`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="font-medium text-slate-900">
                          {quotation.quote_number}
                        </span>
                        <Badge tone={quotationStatusTone(quotation.status)}>
                          {quotationStatusLabel(quotation.status)}
                        </Badge>
                      </span>
                      <span className="break-words text-xs text-slate-600">
                        {quotation.deal?.title ?? "Deal"}
                        {quotation.deal?.company?.name
                          ? ` · ${quotation.deal.company.name}`
                          : quotation.deal?.contact?.full_name
                            ? ` · ${quotation.deal.contact.full_name}`
                            : ""}
                      </span>
                      <span className="flex items-center justify-between gap-2 text-xs text-slate-500">
                        <span>
                          {formatMoney(quotation.grand_total, quotation.currency)}
                        </span>
                        <span>Valid {formatQuotationDate(quotation.valid_until)}</span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        <div className="min-w-0">
          {selectedId && detailQuery.isLoading ? (
            <Card>
              <p role="status" className="text-sm text-slate-500">
                Loading quotation...
              </p>
            </Card>
          ) : selectedId && detailQuery.isError ? (
            <Card>
              <p role="alert" className="text-sm text-red-700">
                {errorDetail(detailQuery.error, "Quotation could not be loaded.")}
              </p>
            </Card>
          ) : selected ? (
            <QuotationDetail
              quotation={selected}
              statusBusy={statusMutation.isPending}
              downloading={downloadingId === selected.id}
              onEdit={openEdit}
              onStatusChange={(status) => handleStatusChange(selected, status)}
              onDownload={(quotation) => void handleDownload(quotation)}
            />
          ) : (
            <Card>
              <p className="text-sm text-slate-600">
                Select a quotation to view items, update its status or download the PDF.
              </p>
            </Card>
          )}
        </div>
      </div>

      {builder ? (
        <QuotationBuilder
          key={builder.key}
          mode={builder.mode}
          quotation={builder.quotation}
          onClose={() => setBuilder(null)}
          onSaved={handleSaved}
        />
      ) : null}
    </div>
  );
}
