export type AssistantEngine = "rules" | "gemini";
export type FallbackReason = "quota" | "unavailable" | "invalid_answer";

export interface CitedRecord {
  type: "lead" | "deal" | "contact";
  id: string;
  label: string;
  detail: string;
  lead_id: string | null;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  records: CitedRecord[];
  filters: string[];
  engine: AssistantEngine | null;
  fallback_reason: FallbackReason | null;
  /** The answer asks which of several customers is meant. A number picks from `records`. */
  asks_which: boolean;
  /** One-click questions to ask next. */
  suggestions: string[];
  created_at: string;
}

export interface ChatSession {
  id: string;
  title: string;
  updated_at: string;
}

export interface ChatSessionDetail extends ChatSession {
  messages: ChatMessage[];
}

export interface AskResponse {
  session: ChatSession;
  question: ChatMessage;
  answer: ChatMessage;
}
