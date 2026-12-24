export type QuotationStatus = "draft" | "sent" | "accepted" | "rejected" | "expired";
export type DiscountType = "percent" | "amount";

export interface QuotationItem {
  id: string;
  position: number;
  name: string;
  description: string | null;
  quantity: string;
  unit: string;
  unit_price: string;
  discount_pct: string;
  tax_rate: string;
  line_total: string;
}

export interface QuotationLeadRef {
  id: string;
  title: string;
  status: string;
}

export interface QuotationContactRef {
  id: string;
  full_name: string;
  primary_email: string | null;
  primary_phone_e164: string | null;
}

export interface QuotationCompanyRef {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  website: string | null;
}

export interface QuotationDealRef {
  id: string;
  title: string;
  status: string;
  amount: string | null;
  currency: string;
  lead_id: string | null;
  contact_id: string;
  company_id: string | null;
  lead: QuotationLeadRef | null;
  contact: QuotationContactRef | null;
  company: QuotationCompanyRef | null;
}

export interface QuotationCreatorRef {
  id: string;
  full_name: string;
  email: string;
}

export interface Quotation {
  id: string;
  deal_id: string;
  quote_number: string;
  revision: number;
  status: QuotationStatus;
  currency: string;
  subtotal: string;
  discount_type: DiscountType | null;
  discount_value: string;
  tax_total: string;
  grand_total: string;
  valid_until: string | null;
  terms: string | null;
  sent_at: string | null;
  responded_at: string | null;
  version: number;
  created_by: string | null;
  created_at: string;
  updated_at: string;
  items: QuotationItem[];
  deal: QuotationDealRef | null;
  creator: QuotationCreatorRef | null;
}

export interface QuotationListResponse {
  items: Quotation[];
  total: number;
}

export interface QuotationSummary {
  total: number;
  draft: number;
  sent: number;
  accepted: number;
  rejected: number;
  accepted_value: string;
  total_value: string;
  currency: string;
}

export interface QuotationItemInput {
  name: string;
  description?: string | null;
  quantity: string;
  unit: string;
  unit_price: string;
  discount_pct: string;
  tax_rate: string;
}

export interface QuotationCreatePayload {
  deal_id: string;
  currency?: string;
  discount_type: DiscountType | null;
  discount_value: string;
  valid_until: string | null;
  terms: string | null;
  items: QuotationItemInput[];
}

export interface QuotationUpdatePayload {
  version: number;
  discount_type: DiscountType | null;
  discount_value: string;
  valid_until: string | null;
  terms: string | null;
  items: QuotationItemInput[];
}

export interface QuotationStatusPayload {
  version: number;
  status: QuotationStatus;
}

export interface DealOption {
  id: string;
  title: string;
  customer?: string | null;
  amount?: string | null;
  currency?: string;
  status?: string;
}
