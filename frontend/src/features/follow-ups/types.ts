export type FollowUpType = "call" | "meeting" | "email" | "follow_up" | "todo";
export type FollowUpPriority = "low" | "normal" | "high" | "urgent";
export type FollowUpStatus = "pending" | "in_progress" | "done" | "cancelled";
export type FollowUpSource = "manual" | "automation" | "ai_plan" | "chat_to_lead";
export type FollowUpView = "all" | "today" | "upcoming" | "overdue" | "completed";

export interface FollowUpLeadRef {
  id: string;
  title: string;
  status: string;
}

export interface FollowUpContactRef {
  id: string;
  full_name: string;
  primary_phone_e164: string | null;
  primary_email: string | null;
}

export interface FollowUpDealRef {
  id: string;
  title: string;
  status: string;
}

export interface FollowUpAssigneeRef {
  id: string;
  full_name: string;
  email: string;
}

export interface FollowUpItem {
  id: string;
  type: FollowUpType;
  title: string;
  description: string | null;
  priority: FollowUpPriority;
  status: FollowUpStatus;
  due_at: string | null;
  remind_at: string | null;
  reminded_at: string | null;
  snoozed_until: string | null;
  source: FollowUpSource;
  lead_id: string | null;
  deal_id: string | null;
  contact_id: string | null;
  assigned_to: string;
  team_id: string | null;
  completed_at: string | null;
  version: number;
  created_at: string;
  updated_at: string;
  lead: FollowUpLeadRef | null;
  contact: FollowUpContactRef | null;
  deal: FollowUpDealRef | null;
  assignee: FollowUpAssigneeRef | null;
}

export interface FollowUpListResponse {
  items: FollowUpItem[];
  total: number;
  view: FollowUpView;
}

export interface FollowUpSummary {
  overdue: number;
  due_today: number;
  upcoming: number;
  completed: number;
  inactive_leads: number;
  total_open: number;
}

export interface InactiveLead {
  id: string;
  title: string;
  status: string;
  contact_name: string;
  owner_id: string | null;
  owner_name: string | null;
  last_activity_at: string | null;
  days_inactive: number;
  score: number | null;
  score_band: string | null;
  budget_min: string | null;
  budget_max: string | null;
  currency: string;
}

export interface InactiveLeadListResponse {
  items: InactiveLead[];
  total: number;
  threshold_days: number;
}

export interface FollowUpCreatePayload {
  type: FollowUpType;
  title: string;
  description?: string | null;
  priority: FollowUpPriority;
  due_at: string;
  remind_at?: string | null;
  lead_id?: string | null;
  deal_id?: string | null;
  contact_id?: string | null;
  assigned_to?: string | null;
}

export interface FollowUpUpdatePayload {
  version: number;
  type?: FollowUpType;
  title?: string;
  description?: string | null;
  priority?: FollowUpPriority;
  due_at?: string;
  remind_at?: string | null;
  lead_id?: string | null;
  deal_id?: string | null;
  contact_id?: string | null;
}

export interface ReminderRunResponse {
  due_soon_created: number;
  overdue_created: number;
  inactive_alerts_created: number;
  total_created: number;
}

export interface LeadOption {
  id: string;
  title: string;
  contact?: { full_name: string } | null;
}

export interface DealOption {
  id: string;
  title: string;
  status?: string;
}
