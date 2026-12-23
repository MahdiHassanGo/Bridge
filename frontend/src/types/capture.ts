import type { DuplicateMatch, PreferredLanguage } from "@/types/leads";

export type CaptureChannel = "whatsapp" | "messenger" | "sms" | "other";
export type CaptureEngine = "rules" | "gemini";
export type Urgency = "high" | "normal" | "low";

export interface CaptureFields {
  name: string | null;
  phone: string | null;
  email: string | null;
  requirement: string | null;
  budget_min: string | null;
  budget_max: string | null;
  budget_text: string | null;
  urgency: Urgency | null;
  follow_up_date: string | null;
  follow_up_time: string | null;
  follow_up_note: string | null;
  language: PreferredLanguage | "mixed" | null;
}

/** Keys used by `confidence`, `low_confidence` and `notes`. */
export type CaptureFieldKey =
  | "name"
  | "phone"
  | "email"
  | "requirement"
  | "budget"
  | "urgency"
  | "follow_up"
  | "language";

export interface CaptureLeadRef {
  id: string;
  title: string;
  status: string;
}

export interface CaptureDuplicate extends DuplicateMatch {
  /** Only leads the signed-in user may open. */
  leads: CaptureLeadRef[];
}

export interface Capture {
  id: string;
  status: "pending" | "confirmed" | "discarded" | "failed";
  channel: CaptureChannel;
  raw_text: string | null;
  suggested_title: string;
  fields: CaptureFields;
  confidence: Partial<Record<CaptureFieldKey, number>>;
  low_confidence: CaptureFieldKey[];
  notes: Partial<Record<CaptureFieldKey, string>>;
  engine: CaptureEngine;
  fallback_reason: "quota" | "unavailable" | "invalid_answer" | null;
  extraction_ok: boolean;
  duplicates: CaptureDuplicate[];
  already_saved_to: CaptureLeadRef | null;
  confirmed_lead: CaptureLeadRef | null;
  confirmed_action: "created" | "attached" | null;
  created_at: string;
}

export interface CaptureConfirmRequest {
  action: "create" | "attach";
  lead_id?: string;
  contact_id?: string;
  title: string | null;
  name: string | null;
  phone: string | null;
  email: string | null;
  requirement: string | null;
  budget_min: string | null;
  budget_max: string | null;
  urgency: Urgency | null;
  follow_up_date: string | null;
  follow_up_time: string | null;
  follow_up_note: string | null;
  language: PreferredLanguage | null;
}

export interface CaptureResult {
  import_id: string;
  lead: CaptureLeadRef;
  action: "created" | "attached";
  already_confirmed: boolean;
}
