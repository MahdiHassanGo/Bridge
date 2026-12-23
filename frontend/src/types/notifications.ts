export interface NotificationActorRef {
  id: string;
  full_name: string;
  email: string;
}

export interface NotificationItem {
  id: string;
  recipient_id: string;
  type: string;
  title: string;
  body: string | null;
  link_path: string | null;
  payload: Record<string, unknown>;
  actor: NotificationActorRef | null;
  read_at: string | null;
  created_at: string;
}

export interface NotificationListResponse {
  items: NotificationItem[];
  next_cursor: string | null;
  unread_count: number;
}

export interface UnreadCountResponse {
  unread_count: number;
}

export interface MarkAllReadResponse {
  updated_count: number;
}

export interface NotificationFilters {
  unread_only?: boolean;
  type?: string;
  cursor?: string;
  limit?: number;
}
