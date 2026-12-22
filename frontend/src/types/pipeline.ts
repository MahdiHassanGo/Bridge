export type StageType = "open" | "won" | "lost";
export type BoardSort = "position" | "amount_desc" | "close_date_asc" | "rotting_first";
export type DealStatusFilter = "open" | "won" | "lost" | "all";

export interface PipelineInfo {
  id: string;
  name: string;
  is_default: boolean;
}

export interface OwnerOption {
  id: string;
  full_name: string;
}

export interface PipelineDealCard {
  id: string;
  lead_id: string | null;
  contact_id: string;
  title: string;
  customer: string | null;
  company: string | null;
  owner_id: string | null;
  owner: string | null;
  team_id: string | null;
  team: string | null;
  amount: string | null;
  currency: string;
  expected_close_date: string | null;
  status: StageType;
  stage_id: string;
  stage: string;
  kanban_position: number;
  stage_entered_at: string;
  closed_at: string | null;
  created_at: string;
  version: number;
  days_in_stage: number;
  is_rotting: boolean;
  lost_reason_id: number | null;
  reason: string | null;
  lost_competitor: string | null;
  lost_note: string | null;
}

export interface PipelineStageColumn {
  id: string;
  name: string;
  position: number;
  stage_type: StageType;
  win_probability: number | null;
  rotting_days: number | null;
  color: string | null;
  deal_count: number;
  total_amount_by_currency: Record<string, string>;
  weighted_amount_by_currency: Record<string, string>;
  deals: PipelineDealCard[];
  has_more: boolean;
  next_offset: number | null;
}

export interface PipelineBoardSummary {
  total_open_deals: number;
  total_open_value_by_currency: Record<string, string>;
  weighted_pipeline_value_by_currency: Record<string, string>;
  rotting_count: number;
  won_count: number;
  lost_count: number;
}

export interface PipelineBoardResponse {
  pipeline: PipelineInfo;
  stages: PipelineStageColumn[];
  summary: PipelineBoardSummary;
  owners: OwnerOption[];
}

export interface StageDealsPage {
  stage_id: string;
  items: PipelineDealCard[];
  total: number;
  has_more: boolean;
  next_offset: number | null;
}

export interface PipelineDealsListResponse {
  items: PipelineDealCard[];
  total: number;
  has_more: boolean;
  next_offset: number | null;
}

export interface EligibleLeadOption {
  id: string;
  version: number;
  title: string;
  status: string;
  contact_name: string;
  company_name: string | null;
  owner_name: string | null;
  budget_min: string | null;
  budget_max: string | null;
  currency: string;
}

export interface MoveDealPayload {
  dealId: string;
  version: number;
  stage_id: string;
  kanban_position?: number | null;
  lost_reason_id?: number | null;
  lost_competitor?: string | null;
  lost_note?: string | null;
}

export interface UpdateDealPayload {
  dealId: string;
  version: number;
  title?: string;
  amount?: string | null;
  currency?: string;
  expected_close_date?: string | null;
  owner_id?: string | null;
}

export interface CreatePipelineDealPayload {
  lead_id: string;
  lead_version: number;
  title: string;
  amount: string | null;
  currency: string;
  expected_close_date: string | null;
  stage_id?: string | null;
}
