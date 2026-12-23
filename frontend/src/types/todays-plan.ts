export type PlanStatus = "generating" | "ready" | "failed";
export type PlanEngine = "gemini" | "openrouter" | "rules";
export type PlanActionType =
  | "call"
  | "email"
  | "whatsapp"
  | "meeting"
  | "follow_up"
  | "review";
export type PlanPriorityBand = "urgent" | "high" | "medium";
export type PlanItemStatus = "pending" | "done" | "snoozed" | "dismissed";
export type PlanEntityType = "lead" | "deal" | "conversation_import";

export interface DailyPlanItemContact {
  id: string;
  full_name: string;
  phone_e164: string | null;
  email: string | null;
  preferred_language: string | null;
}

export interface DailyPlanItem {
  id: string;
  rank: number;
  priority_band: PlanPriorityBand;
  priority_score: number;
  action_type: PlanActionType;
  title: string;
  rationale: string;
  drafted_message: string | null;
  estimated_minutes: number | null;
  signal_kind: string;

  entity_type: PlanEntityType;
  entity_label: string;
  link_path: string;
  lead_id: string | null;
  deal_id: string | null;
  conversation_import_id: string | null;
  contact: DailyPlanItemContact | null;

  amount: string | null;
  currency: string | null;
  score: number | null;
  score_band: string | null;

  status: PlanItemStatus;
  snoozed_until: string | null;
  feedback: -1 | 1 | null;
  feedback_note: string | null;
  acted_at: string | null;
}

export interface DailyPlanStats {
  total: number;
  pending: number;
  done: number;
  snoozed: number;
  dismissed: number;
  urgent_pending: number;
  completion_pct: number;
  estimated_minutes_remaining: number;
}

export interface DailyPlan {
  id: string;
  plan_date: string;
  timezone: string;
  status: PlanStatus;
  engine: PlanEngine;
  fallback_reason: string | null;
  summary: string | null;
  generated_at: string;
  stats: DailyPlanStats;
  items: DailyPlanItem[];
}
