import type {
  DiscountType,
  QuotationItem,
  QuotationItemInput,
  QuotationStatus,
} from "@/features/quotations/types";

export const QUOTATION_STATUSES: Array<{ value: QuotationStatus; label: string }> = [
  { value: "draft", label: "Draft" },
  { value: "sent", label: "Sent" },
  { value: "accepted", label: "Accepted" },
  { value: "rejected", label: "Rejected" },
];

const STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  sent: "Sent",
  accepted: "Accepted",
  rejected: "Rejected",
  expired: "Expired",
};

export function quotationStatusLabel(value: string): string {
  return STATUS_LABELS[value] ?? value;
}

export function quotationStatusTone(
  value: string,
): "neutral" | "accent" | "success" | "warning" {
  if (value === "accepted") return "success";
  if (value === "rejected") return "warning";
  if (value === "sent") return "accent";
  return "neutral";
}

export function roundMoney(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function amount(value: string | number | null | undefined): number {
  const parsed = Number(value ?? 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

export interface LineMath {
  gross: number;
  discount: number;
  net: number;
  tax: number;
  lineTotal: number;
}

export function calculateLine(
  item: Pick<
    QuotationItemInput,
    "quantity" | "unit_price" | "discount_pct" | "tax_rate"
  >,
): LineMath {
  const gross = amount(item.quantity) * amount(item.unit_price);
  const discount = gross * (amount(item.discount_pct) / 100);
  const net = gross - discount;
  const tax = net * (amount(item.tax_rate) / 100);
  return {
    gross: roundMoney(gross),
    discount: roundMoney(discount),
    net: roundMoney(net),
    tax: roundMoney(tax),
    lineTotal: roundMoney(net + tax),
  };
}

export interface QuotationMath {
  subtotal: number;
  discountAmount: number;
  taxTotal: number;
  grandTotal: number;
}

export function calculateQuotationTotals(
  items: Array<
    Pick<QuotationItemInput, "quantity" | "unit_price" | "discount_pct" | "tax_rate">
  >,
  discountType: DiscountType | "" | null,
  discountValue: string | number | null | undefined,
): QuotationMath {
  let subtotalRaw = 0;
  let taxRaw = 0;
  for (const item of items) {
    const gross = amount(item.quantity) * amount(item.unit_price);
    const discount = gross * (amount(item.discount_pct) / 100);
    const net = gross - discount;
    subtotalRaw += net;
    taxRaw += net * (amount(item.tax_rate) / 100);
  }
  const subtotal = roundMoney(subtotalRaw);
  const taxTotal = roundMoney(taxRaw);
  const value = amount(discountValue);
  let discountAmount = 0;
  if (discountType === "percent") {
    discountAmount = roundMoney(subtotal * (Math.min(100, Math.max(0, value)) / 100));
  } else if (discountType === "amount") {
    discountAmount = roundMoney(Math.min(subtotal, Math.max(0, value)));
  }
  const grandTotal = roundMoney(Math.max(0, subtotal - discountAmount + taxTotal));
  return { subtotal, discountAmount, taxTotal, grandTotal };
}

export function formatMoney(
  value: string | number | null | undefined,
  currency = "BDT",
): string {
  const num = amount(value);
  return `${currency} ${num.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatQuotationDate(value: string | null | undefined): string {
  if (!value) return "Not set";
  const datePart = value.length === 10 ? `${value}T00:00:00` : value;
  return new Date(datePart).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function quotationToDraftItems(items: QuotationItem[]): QuotationItemInput[] {
  return items.map((item) => ({
    name: item.name,
    description: item.description ?? "",
    quantity: String(item.quantity),
    unit: item.unit,
    unit_price: String(item.unit_price),
    discount_pct: String(item.discount_pct),
    tax_rate: String(item.tax_rate),
  }));
}

export function defaultValidUntil(daysFromNow = 14): string {
  const date = new Date();
  date.setDate(date.getDate() + daysFromNow);
  const offsetMs = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offsetMs).toISOString().slice(0, 10);
}
