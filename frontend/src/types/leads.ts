import type { ScoreBreakdown } from "@/features/lead-scoring/types";

export type LeadStatus =
  | "new"
  | "contacted"
  | "qualified"
  | "unqualified"
  | "converted";

export type PreferredLanguage = "bn" | "en" | "banglish";

export interface UserBrief {
  id: string;
  full_name: string;
}

export interface CompanyBrief {
  id: string;
  name: string;
}

export interface LeadSource {
  id: number;
  code: string;
  label: string;
}

export interface ContactBrief {
  id: string;
  full_name: string;
  job_title: string | null;
  preferred_language: PreferredLanguage | null;
  primary_email: string | null;
  primary_phone_e164: string | null;
}

export interface Lead {
  id: string;
  title: string;
  status: LeadStatus;
  requirements: string | null;
  budget_min: string | null;
  budget_max: string | null;
  currency: string;
  tags: string[];
  score: number | null;
  score_band: "hot" | "warm" | "cold" | null;
  score_breakdown?: ScoreBreakdown | null;
  scored_at?: string | null;
  version: number;
  contact: ContactBrief;
  company: CompanyBrief | null;
  source: LeadSource | null;
  owner: UserBrief | null;
  team_id: string | null;
  last_activity_at: string | null;
  converted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeadListResponse {
  items: Lead[];
  next_cursor: string | null;
}

export interface ContactInput {
  full_name: string;
  phone?: string | null;
  email?: string | null;
  job_title?: string | null;
  preferred_language?: PreferredLanguage | null;
  company_name?: string | null;
}

export interface LeadCreateRequest {
  title: string;
  contact?: ContactInput;
  contact_id?: string;
  source_id?: number | null;
  requirements?: string | null;
  budget_min?: string | null;
  budget_max?: string | null;
  tags?: string[];
  owner_id?: string | null;
}

export interface LeadUpdateRequest {
  version: number;
  title?: string;
  status?: LeadStatus;
  source_id?: number | null;
  requirements?: string | null;
  budget_min?: string | null;
  budget_max?: string | null;
  tags?: string[];
}

export interface LeadFilters {
  q: string;
  status: LeadStatus | "";
  /** Empty text means no filter. */
  source_id: string;
  owner_id: string;
}

export interface DuplicateMatch {
  contact_id: string;
  full_name: string;
  company_name: string | null;
  owner_name: string | null;
  matched_on: Array<"phone" | "email">;
  can_view: boolean;
}
