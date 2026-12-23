import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

PlanStatus = Literal["generating", "ready", "failed"]
PlanEngine = Literal["gemini", "openrouter", "rules"]
PlanActionType = Literal["call", "email", "whatsapp", "meeting", "follow_up", "review"]
PlanPriorityBand = Literal["urgent", "high", "medium"]
PlanItemStatus = Literal["pending", "done", "snoozed", "dismissed"]
PlanEntityType = Literal["lead", "deal", "conversation_import"]


class DailyPlanItemContact(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    phone_e164: str | None = None
    email: str | None = None
    preferred_language: str | None = None


class DailyPlanItemRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    rank: int
    priority_band: PlanPriorityBand
    priority_score: int
    action_type: PlanActionType
    title: str
    rationale: str
    drafted_message: str | None = None
    estimated_minutes: int | None = None
    signal_kind: str

    entity_type: PlanEntityType
    entity_label: str
    link_path: str
    lead_id: uuid.UUID | None = None
    deal_id: uuid.UUID | None = None
    conversation_import_id: uuid.UUID | None = None
    contact: DailyPlanItemContact | None = None

    amount: Decimal | None = None
    currency: str | None = None
    score: int | None = None
    score_band: str | None = None

    status: PlanItemStatus
    snoozed_until: datetime | None = None
    feedback: int | None = None
    feedback_note: str | None = None
    acted_at: datetime | None = None


class DailyPlanStats(BaseModel):
    total: int
    pending: int
    done: int
    snoozed: int
    dismissed: int
    urgent_pending: int
    completion_pct: int
    estimated_minutes_remaining: int


class DailyPlanRead(BaseModel):
    id: uuid.UUID
    plan_date: date
    timezone: str
    status: PlanStatus
    engine: PlanEngine
    fallback_reason: str | None = None
    summary: str | None = None
    generated_at: datetime
    stats: DailyPlanStats
    items: list[DailyPlanItemRead]


class PlanRegenerateRequest(BaseModel):
    max_items: int = Field(default=20, ge=1, le=20)
    preserve_acted: bool = True


class PlanItemUpdateRequest(BaseModel):
    status: PlanItemStatus
    snoozed_until: datetime | None = None


class PlanItemFeedbackRequest(BaseModel):
    feedback: Literal[-1, 1] | None = None
    feedback_note: str | None = Field(default=None, max_length=300)
