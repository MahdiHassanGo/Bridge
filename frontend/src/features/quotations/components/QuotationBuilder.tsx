"use client";

import { useState, type FormEvent } from "react";
import { Plus, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ApiError } from "@/lib/api";
import {
  useCreateQuotationMutation,
  useQuotationDealOptionsQuery,
  useUpdateQuotationMutation,
} from "@/features/quotations/api";
import {
  calculateLine,
  calculateQuotationTotals,
  defaultValidUntil,
  formatMoney,
  quotationToDraftItems,
} from "@/features/quotations/format";
import { SelectField, TextareaField } from "@/features/leads/components/fields";
import { toast } from "@/stores/toast-store";
import type {
  DiscountType,
  Quotation,
  QuotationItemInput,
} from "@/features/quotations/types";

let lineSequence = 0;

interface DraftLine extends QuotationItemInput {
  key: string;
}

function newDraftLine(): DraftLine {
  lineSequence += 1;
  return {
    key: `line-${lineSequence}`,
    name: "",
    description: "",
    quantity: "1",
    unit: "unit",
    unit_price: "0",
    discount_pct: "0",
    tax_rate: "0",
  };
}

function initialLines(quotation: Quotation | null | undefined): DraftLine[] {
  if (!quotation || quotation.items.length === 0) return [newDraftLine()];
  return quotationToDraftItems(quotation.items).map((item) => ({
    key: `line-${++lineSequence}`,
    ...item,
  }));
}

interface QuotationBuilderProps {
  mode: "create" | "edit";
  quotation?: Quotation | null;
  onClose: () => void;
  onSaved: (quotation: Quotation) => void;
}

export function QuotationBuilder({
  mode,
  quotation,
  onClose,
  onSaved,
}: QuotationBuilderProps) {
  const createMutation = useCreateQuotationMutation();
  const updateMutation = useUpdateQuotationMutation();
  const dealsQuery = useQuotationDealOptionsQuery(mode === "create");

  const [dealId, setDealId] = useState(quotation?.deal_id ?? "");
  const [validUntil, setValidUntil] = useState(
    quotation?.valid_until ?? defaultValidUntil(),
  );
  const [terms, setTerms] = useState(quotation?.terms ?? "");
  const [discountType, setDiscountType] = useState<DiscountType | "">(
    quotation?.discount_type ?? "",
  );
  const [discountValue, setDiscountValue] = useState(
    quotation?.discount_value ?? "0",
  );
  const [items, setItems] = useState<DraftLine[]>(() => initialLines(quotation));
  const [formError, setFormError] = useState<string | null>(null);

  const totals = calculateQuotationTotals(items, discountType, discountValue);
  const isPending = createMutation.isPending || updateMutation.isPending;

  function updateLine(key: string, field: keyof QuotationItemInput, value: string) {
    setItems((prev) =>
      prev.map((item) => (item.key === key ? { ...item, [field]: value } : item)),
    );
  }

  function addLine() {
    setItems((prev) => [...prev, newDraftLine()]);
  }

  function removeLine(key: string) {
    setItems((prev) => (prev.length > 1 ? prev.filter((item) => item.key !== key) : prev));
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);
    if (mode === "create" && !dealId) {
      setFormError("Select a deal for this quotation.");
      return;
    }
    if (items.length === 0 || items.some((item) => item.name.trim().length === 0)) {
      setFormError("Every line item needs a name.");
      return;
    }
    if (items.some((item) => Number(item.quantity) <= 0)) {
      setFormError("Quantity must be greater than zero.");
      return;
    }
    if (items.some((item) => Number(item.unit_price) < 0)) {
      setFormError("Unit price cannot be negative.");
      return;
    }
    if (
      discountType === "percent" &&
      Number(discountValue) > 100
    ) {
      setFormError("Percent discount cannot exceed 100.");
      return;
    }

    const payloadItems: QuotationItemInput[] = items.map((item) => ({
      name: item.name.trim(),
      description: item.description?.trim() ? item.description.trim() : null,
      quantity: item.quantity.trim() || "0",
      unit: item.unit.trim() || "unit",
      unit_price: item.unit_price.trim() || "0",
      discount_pct: item.discount_pct.trim() || "0",
      tax_rate: item.tax_rate.trim() || "0",
    }));

    try {
      let saved: Quotation;
      if (mode === "edit" && quotation) {
        saved = await updateMutation.mutateAsync({
          id: quotation.id,
          payload: {
            version: quotation.version,
            discount_type: discountType || null,
            discount_value: discountValue.trim() || "0",
            valid_until: validUntil || null,
            terms: terms.trim() || null,
            items: payloadItems,
          },
        });
        toast.success("Quotation updated.");
      } else {
        saved = await createMutation.mutateAsync({
          deal_id: dealId,
          currency: "BDT",
          discount_type: discountType || null,
          discount_value: discountValue.trim() || "0",
          valid_until: validUntil || null,
          terms: terms.trim() || null,
          items: payloadItems,
        });
        toast.success("Quotation created.");
      }
      onSaved(saved);
      onClose();
    } catch (error) {
      if (error instanceof ApiError) setFormError(error.detail);
      else setFormError("Could not save this quotation. Please try again.");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div
        className="absolute inset-0 bg-slate-900/40"
        onClick={isPending ? undefined : onClose}
        aria-hidden="true"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="quotation-builder-title"
        className="relative max-h-[94vh] w-full max-w-5xl overflow-y-auto rounded-xl border border-slate-200 bg-white p-6 shadow-xl"
      >
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <h2
              id="quotation-builder-title"
              className="text-base font-semibold text-slate-900"
            >
              {mode === "edit" ? "Edit quotation" : "New quotation"}
            </h2>
            <p className="text-sm text-slate-600">
              Add line items, discounts and terms. Totals update automatically in BDT.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close quotation builder"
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

        <form onSubmit={handleSubmit} className="flex flex-col gap-5" aria-label="Quotation builder">
          <div className="grid gap-4 md:grid-cols-2">
            {mode === "create" ? (
              <SelectField
                label="Deal"
                name="deal_id"
                value={dealId}
                onChange={(event) => setDealId(event.target.value)}
                required
              >
                <option value="" disabled>
                  Select a deal
                </option>
                {(dealsQuery.data?.items ?? []).map((deal) => (
                  <option key={deal.id} value={deal.id}>
                    {deal.title}
                    {deal.customer ? ` — ${deal.customer}` : ""}
                  </option>
                ))}
              </SelectField>
            ) : (
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-slate-700">Deal</span>
                <p className="flex h-10 items-center rounded-lg border border-slate-200 bg-slate-50 px-3 text-sm text-slate-700">
                  {quotation?.deal?.title ?? quotation?.deal_id}
                </p>
              </div>
            )}
            <Input
              label="Valid until"
              id="quotation-valid-until"
              name="valid_until"
              type="date"
              value={validUntil}
              onChange={(event) => setValidUntil(event.target.value)}
            />
          </div>

          <div className="grid gap-4 md:grid-cols-2">
            <SelectField
              label="Discount type"
              name="discount_type"
              value={discountType}
              onChange={(event) =>
                setDiscountType(event.target.value as DiscountType | "")
              }
            >
              <option value="">No overall discount</option>
              <option value="percent">Percent (%)</option>
              <option value="amount">Fixed amount (BDT)</option>
            </SelectField>
            <Input
              label="Discount value"
              id="quotation-discount-value"
              name="discount_value"
              type="number"
              min={0}
              step="0.01"
              value={discountValue}
              onChange={(event) => setDiscountValue(event.target.value)}
              disabled={discountType === ""}
            />
          </div>

          <div className="overflow-x-auto rounded-xl border border-slate-200">
            <table className="w-full min-w-[940px] text-left text-sm">
              <thead className="bg-slate-50 text-xs text-slate-600">
                <tr className="border-b border-slate-200">
                  <th scope="col" className="px-3 py-2.5">Item</th>
                  <th scope="col" className="px-2 py-2.5">Qty</th>
                  <th scope="col" className="px-2 py-2.5">Unit</th>
                  <th scope="col" className="px-2 py-2.5">Unit price</th>
                  <th scope="col" className="px-2 py-2.5">Disc %</th>
                  <th scope="col" className="px-2 py-2.5">Tax %</th>
                  <th scope="col" className="px-2 py-2.5 text-right">Line total</th>
                  <th scope="col" className="px-2 py-2.5"><span className="sr-only">Remove</span></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {items.map((item, index) => {
                  const line = calculateLine(item);
                  return (
                    <tr key={item.key}>
                      <td className="min-w-64 px-3 py-2">
                        <label className="sr-only" htmlFor={`${item.key}-name`}>
                          Item {index + 1} name
                        </label>
                        <input
                          id={`${item.key}-name`}
                          aria-label={`Item ${index + 1} name`}
                          className="h-9 w-full rounded-lg border border-field px-2 text-sm"
                          value={item.name}
                          onChange={(event) =>
                            updateLine(item.key, "name", event.target.value)
                          }
                          placeholder="Product or service name"
                          required
                        />
                        <label className="sr-only" htmlFor={`${item.key}-description`}>
                          Item {index + 1} description
                        </label>
                        <input
                          id={`${item.key}-description`}
                          aria-label={`Item ${index + 1} description`}
                          className="mt-1.5 h-8 w-full rounded-lg border border-field px-2 text-xs"
                          value={item.description ?? ""}
                          onChange={(event) =>
                            updateLine(item.key, "description", event.target.value)
                          }
                          placeholder="Description (optional)"
                        />
                      </td>
                      <td className="px-2 py-2">
                        <label className="sr-only" htmlFor={`${item.key}-qty`}>
                          Item {index + 1} quantity
                        </label>
                        <input
                          id={`${item.key}-qty`}
                          aria-label={`Item ${index + 1} quantity`}
                          type="number"
                          min="0.001"
                          step="any"
                          className="h-9 w-20 rounded-lg border border-field px-2 text-sm"
                          value={item.quantity}
                          onChange={(event) =>
                            updateLine(item.key, "quantity", event.target.value)
                          }
                        />
                      </td>
                      <td className="px-2 py-2">
                        <label className="sr-only" htmlFor={`${item.key}-unit`}>
                          Item {index + 1} unit
                        </label>
                        <input
                          id={`${item.key}-unit`}
                          aria-label={`Item ${index + 1} unit`}
                          className="h-9 w-16 rounded-lg border border-field px-2 text-sm"
                          value={item.unit}
                          onChange={(event) =>
                            updateLine(item.key, "unit", event.target.value)
                          }
                        />
                      </td>
                      <td className="px-2 py-2">
                        <label className="sr-only" htmlFor={`${item.key}-price`}>
                          Item {index + 1} unit price
                        </label>
                        <input
                          id={`${item.key}-price`}
                          aria-label={`Item ${index + 1} unit price`}
                          type="number"
                          min="0"
                          step="0.01"
                          className="h-9 w-24 rounded-lg border border-field px-2 text-sm"
                          value={item.unit_price}
                          onChange={(event) =>
                            updateLine(item.key, "unit_price", event.target.value)
                          }
                        />
                      </td>
                      <td className="px-2 py-2">
                        <label className="sr-only" htmlFor={`${item.key}-discount`}>
                          Item {index + 1} discount percent
                        </label>
                        <input
                          id={`${item.key}-discount`}
                          aria-label={`Item ${index + 1} discount percent`}
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          className="h-9 w-16 rounded-lg border border-field px-2 text-sm"
                          value={item.discount_pct}
                          onChange={(event) =>
                            updateLine(item.key, "discount_pct", event.target.value)
                          }
                        />
                      </td>
                      <td className="px-2 py-2">
                        <label className="sr-only" htmlFor={`${item.key}-tax`}>
                          Item {index + 1} tax percent
                        </label>
                        <input
                          id={`${item.key}-tax`}
                          aria-label={`Item ${index + 1} tax percent`}
                          type="number"
                          min="0"
                          max="100"
                          step="0.01"
                          className="h-9 w-16 rounded-lg border border-field px-2 text-sm"
                          value={item.tax_rate}
                          onChange={(event) =>
                            updateLine(item.key, "tax_rate", event.target.value)
                          }
                        />
                      </td>
                      <td className="whitespace-nowrap px-2 py-2 text-right text-sm font-medium tabular-nums text-slate-900">
                        <span data-testid={`line-total-${index}`}>
                          {formatMoney(line.lineTotal)}
                        </span>
                      </td>
                      <td className="px-2 py-2">
                        <button
                          type="button"
                          aria-label={`Remove item ${index + 1}`}
                          onClick={() => removeLine(item.key)}
                          disabled={items.length <= 1}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:cursor-not-allowed disabled:opacity-40"
                        >
                          <Trash2 className="h-4 w-4" strokeWidth={1.75} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div>
            <Button type="button" variant="secondary" onClick={addLine} className="h-9 px-3 text-xs">
              <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
              Add line item
            </Button>
          </div>

          <TextareaField
            label="Terms & notes"
            name="terms"
            value={terms}
            onChange={(event) => setTerms(event.target.value)}
            maxLength={5000}
            placeholder="Payment terms, delivery timeline, warranty notes..."
          />

          <div className="flex flex-col gap-1 rounded-xl border border-slate-200 bg-slate-50 p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600">Subtotal</span>
              <span className="tabular-nums" data-testid="quotation-subtotal">
                {formatMoney(totals.subtotal)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Overall discount</span>
              <span className="tabular-nums" data-testid="quotation-discount">
                {totals.discountAmount > 0
                  ? `- ${formatMoney(totals.discountAmount)}`
                  : formatMoney(0)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600">Tax / VAT</span>
              <span className="tabular-nums" data-testid="quotation-tax">
                {formatMoney(totals.taxTotal)}
              </span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold">
              <span>Grand total</span>
              <span className="tabular-nums" data-testid="quotation-grand-total">
                {formatMoney(totals.grandTotal)}
              </span>
            </div>
          </div>

          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={onClose} disabled={isPending}>
              Cancel
            </Button>
            <Button type="submit" isLoading={isPending}>
              {isPending
                ? "Saving..."
                : mode === "edit"
                  ? "Save changes"
                  : "Create quotation"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
