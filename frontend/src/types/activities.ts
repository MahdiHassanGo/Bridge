export type ActivityType =
  | "call"
  | "meeting"
  | "email"
  | "sms"
  | "whatsapp"
  | "messenger"
  | "note"
  | "system";

export type ActivityDirection = "inbound" | "outbound";

export interface ActivityAuthorRef {
  id: string;
  full_name: string;
  email: string;
}

export interface ActivityLeadRef {
  id: string;
  title: string;
  status: string;
}

export interface ActivityContactRef {
  id: string;
  full_name: string;
  primary_phone_e164: string | null;
  primary_email: string | null;
}

export interface Activity {
  id: string;
  type: ActivityType;
  direction: ActivityDirection | null;
  subject: string | null;
  body: string | null;
  outcome: string | null;
  duration_seconds: number | null;
  occurred_at: string;
  contact_id: string | null;
  lead_id: string | null;
  deal_id: string | null;
  task_id: string | null;
  conversation_import_id: string | null;
  metadata: Record<string, unknown>;
  author: ActivityAuthorRef | null;
  lead: ActivityLeadRef | null;
  contact: ActivityContactRef | null;
  created_at: string;
  updated_at: string;
}

export interface ActivityListResponse {
  items: Activity[];
  next_cursor: string | null;
}

export interface ActivityCreateInput {
  type: ActivityType;
  direction?: ActivityDirection | null;
  subject?: string | null;
  body?: string | null;
  outcome?: string | null;
  duration_seconds?: number | null;
  occurred_at?: string | null;
  lead_id?: string | null;
  contact_id?: string | null;
  deal_id?: string | null;
  metadata?: Record<string, unknown>;
}

export interface ActivityUpdateInput {
  type?: ActivityType;
  direction?: ActivityDirection | null;
  subject?: string | null;
  body?: string | null;
  outcome?: string | null;
  duration_seconds?: number | null;
  occurred_at?: string | null;
  metadata?: Record<string, unknown>;
}

export interface ActivityFilters {
  lead_id?: string;
  contact_id?: string;
  deal_id?: string;
  type?: ActivityType | "";
  direction?: ActivityDirection | "";
  q?: string;
  cursor?: string;
  limit?: number;
}

export interface ActivityTypeCount {
  type: ActivityType;
  count: number;
}

export interface ActivitySummary {
  total_activities: number;
  last_7_days: number;
  calls_count: number;
  meetings_count: number;
  emails_count: number;
  messaging_count: number;
  notes_count: number;
  by_type: ActivityTypeCount[];
}
