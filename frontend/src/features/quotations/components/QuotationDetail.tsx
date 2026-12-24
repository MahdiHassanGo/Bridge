"use client";

import { Download, FileText, Pencil } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  formatMoney,
  formatQuotationDate,
  quotationStatusLabel,
  quotationStatusTone,
} from "@/features/quotations/format";
import type { Quotation, QuotationStatus } from "@/features/quotations/types";

interface QuotationDetailProps {
  quotation: Quotation;
  statusBusy?: boolean;
  downloading?: boolean;
  onEdit: (quotation: Quotation) => void;
  onStatusChange: (status: QuotationStatus) => void;
  onDownload: (quotation: Quotation) => void;
}

export function QuotationDetail({
  quotation,
  statusBusy = false,
  downloading = false,
  onEdit,
  onStatusChange,
  onDownload,
}: QuotationDetailProps) {
  const deal = quotation.deal;
  const contact = deal?.contact ?? null;
  const company = deal?.company ?? null;
  const customerName = company?.name ?? contact?.full_name ?? "Customer";

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-semibold tracking-tight text-slate-900">
              {quotation.quote_number}
            </h2>
            <Badge tone={quotationStatusTone(quotation.status)}>
              {quotationStatusLabel(quotation.status)}
            </Badge>
          </div>
          <p className="mt-1 text-sm text-slate-600">
            {deal?.title ?? "Deal"} · {customerName}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            Valid until {formatQuotationDate(quotation.valid_until)}
            {quotation.sent_at
              ? ` · Sent ${formatQuotationDate(quotation.sent_at)}`
              : ""}
            {quotation.responded_at
              ? ` · Responded ${formatQuotationDate(quotation.responded_at)}`
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {quotation.status === "draft" ? (
            <Button
              type="button"
              variant="secondary"
              className="h-9 px-3 text-xs"
              disabled={statusBusy}
              onClick={() => onEdit(quotation)}
            >
              <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
              Edit draft
            </Button>
          ) : null}
          {quotation.status === "draft" ? (
            <Button
              type="button"
              className="h-9 px-3 text-xs"
              isLoading={statusBusy}
              onClick={() => onStatusChange("sent")}
            >
              Mark Sent
            </Button>
          ) : null}
          {quotation.status === "sent" ? (
            <>
              <Button
                type="button"
                className="h-9 px-3 text-xs"
                isLoading={statusBusy}
                onClick={() => onStatusChange("accepted")}
              >
                Accept
              </Button>
              <Button
                type="button"
                variant="danger"
                className="h-9 px-3 text-xs"
                disabled={statusBusy}
                onClick={() => onStatusChange("rejected")}
              >
                Reject
              </Button>
            </>
          ) : null}
          <Button
            type="button"
            variant="secondary"
            className="h-9 px-3 text-xs"
            isLoading={downloading}
            onClick={() => onDownload(quotation)}
          >
            <Download className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            {downloading ? "Downloading..." : "Download PDF"}
          </Button>
        </div>
      </div>

      <div className="grid gap-3 rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm sm:grid-cols-2">
        <div>
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Prepared for
          </p>
          <p className="mt-1 font-medium text-slate-900">{customerName}</p>
          {contact ? (
            <p className="text-xs text-slate-600">
              {contact.full_name}
              {contact.primary_phone_e164 ? ` · ${contact.primary_phone_e164}` : ""}
              {contact.primary_email ? ` · ${contact.primary_email}` : ""}
            </p>
          ) : null}
          {company?.address || company?.city ? (
            <p className="text-xs text-slate-600">
              {[company.address, company.city].filter(Boolean).join(", ")}
            </p>
          ) : null}
        </div>
        <div className="sm:text-right">
          <p className="text-xs font-medium uppercase tracking-wide text-slate-500">
            Grand total
          </p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-slate-900">
            {formatMoney(quotation.grand_total, quotation.currency)}
          </p>
          <p className="text-xs text-slate-500">
            Revision {quotation.revision}
            {quotation.creator ? ` · by ${quotation.creator.full_name}` : ""}
          </p>
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead className="bg-slate-50 text-xs text-slate-600">
            <tr className="border-b border-slate-200">
              <th scope="col" className="px-3 py-2">Item</th>
              <th scope="col" className="px-3 py-2 text-right">Qty</th>
              <th scope="col" className="px-3 py-2 text-right">Unit price</th>
              <th scope="col" className="px-3 py-2 text-right">Disc %</th>
              <th scope="col" className="px-3 py-2 text-right">Tax %</th>
              <th scope="col" className="px-3 py-2 text-right">Line total</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {quotation.items.map((item) => (
              <tr key={item.id}>
                <td className="px-3 py-2">
                  <p className="font-medium text-slate-900">{item.name}</p>
                  {item.description ? (
                    <p className="text-xs text-slate-500">{item.description}</p>
                  ) : null}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {item.quantity} {item.unit}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">
                  {formatMoney(item.unit_price, quotation.currency)}
                </td>
                <td className="px-3 py-2 text-right tabular-nums">{item.discount_pct}%</td>
                <td className="px-3 py-2 text-right tabular-nums">{item.tax_rate}%</td>
                <td className="px-3 py-2 text-right font-medium tabular-nums">
                  {formatMoney(item.line_total, quotation.currency)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="flex flex-col gap-1 rounded-lg border border-slate-200 p-4 text-sm sm:ml-auto sm:w-80">
        <div className="flex justify-between">
          <span className="text-slate-600">Subtotal</span>
          <span className="tabular-nums">
            {formatMoney(quotation.subtotal, quotation.currency)}
          </span>
        </div>
        {Number(quotation.discount_value) > 0 && quotation.discount_type ? (
          <div className="flex justify-between">
            <span className="text-slate-600">
              Discount
              {quotation.discount_type === "percent"
                ? ` (${quotation.discount_value}%)`
                : ""}
            </span>
            <span className="tabular-nums">
              {quotation.discount_type === "percent"
                ? `- ${formatMoney(
                    (Number(quotation.subtotal) * Number(quotation.discount_value)) / 100,
                    quotation.currency,
                  )}`
                : `- ${formatMoney(quotation.discount_value, quotation.currency)}`}
            </span>
          </div>
        ) : null}
        <div className="flex justify-between">
          <span className="text-slate-600">Tax / VAT</span>
          <span className="tabular-nums">
            {formatMoney(quotation.tax_total, quotation.currency)}
          </span>
        </div>
        <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
          <span>Grand total</span>
          <span className="tabular-nums">
            {formatMoney(quotation.grand_total, quotation.currency)}
          </span>
        </div>
      </div>

      {quotation.terms ? (
        <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-sm">
          <p className="flex items-center gap-2 text-xs font-medium uppercase tracking-wide text-slate-500">
            <FileText className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Terms & notes
          </p>
          <p className="mt-2 whitespace-pre-wrap text-slate-700">{quotation.terms}</p>
        </div>
      ) : null}
    </Card>
  );
}
