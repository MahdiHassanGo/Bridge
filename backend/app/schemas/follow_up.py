import uuid
from datetime import datetime
from decimal import Decimal
from enum import StrEnum

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.follow_up import (
    FollowUpPriority,
    FollowUpSource,
    FollowUpStatus,
    FollowUpType,
)


class FollowUpView(StrEnum):
    ALL = "all"
    TODAY = "today"
    UPCOMING = "upcoming"
    OVERDUE = "overdue"
    COMPLETED = "completed"


class FollowUpLeadRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    status: str


class FollowUpContactRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    primary_phone_e164: str | None = None
    primary_email: str | None = None


class FollowUpDealRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    status: str


class FollowUpAssigneeRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: str


class FollowUpRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    type: FollowUpType
    title: str
    description: str | None = None
    priority: FollowUpPriority
    status: FollowUpStatus
    due_at: datetime | None = None
    remind_at: datetime | None = None
    reminded_at: datetime | None = None
    snoozed_until: datetime | None = None
    source: FollowUpSource
    lead_id: uuid.UUID | None = None
    deal_id: uuid.UUID | None = None
    contact_id: uuid.UUID | None = None
    assigned_to: uuid.UUID
    team_id: uuid.UUID | None = None
    completed_at: datetime | None = None
    version: int
    created_at: datetime
    updated_at: datetime
    lead: FollowUpLeadRef | None = None
    contact: FollowUpContactRef | None = None
    deal: FollowUpDealRef | None = None
    assignee: FollowUpAssigneeRef | None = None


class FollowUpCreate(BaseModel):
    type: FollowUpType = FollowUpType.FOLLOW_UP
    title: str = Field(min_length=2, max_length=255)
    description: str | None = Field(default=None, max_length=5000)
    priority: FollowUpPriority = FollowUpPriority.NORMAL
    due_at: datetime
    remind_at: datetime | None = None
    lead_id: uuid.UUID | None = None
    deal_id: uuid.UUID | None = None
    contact_id: uuid.UUID | None = None
    assigned_to: uuid.UUID | None = None
    source: FollowUpSource = FollowUpSource.MANUAL

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 2:
            raise ValueError("Title must have at least 2 characters.")
        return stripped

    @model_validator(mode="after")
    def check_reminder(self) -> "FollowUpCreate":
        if self.remind_at is not None and self.due_at is not None and self.remind_at > self.due_at:
            raise ValueError("Reminder cannot be after the due date.")
        return self


class FollowUpUpdate(BaseModel):
    version: int = Field(ge=1)
    type: FollowUpType | None = None
    title: str | None = Field(default=None, min_length=2, max_length=255)
    description: str | None = Field(default=None, max_length=5000)
    priority: FollowUpPriority | None = None
    due_at: datetime | None = None
    remind_at: datetime | None = None
    lead_id: uuid.UUID | None = None
    deal_id: uuid.UUID | None = None
    contact_id: uuid.UUID | None = None

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str | None) -> str | None:
        if value is None:
            return None
        stripped = value.strip()
        if len(stripped) < 2:
            raise ValueError("Title must have at least 2 characters.")
        return stripped


class FollowUpCompleteRequest(BaseModel):
    version: int = Field(ge=1)
    outcome: str | None = Field(default=None, max_length=32)
    note: str | None = Field(default=None, max_length=5000)


class FollowUpRescheduleRequest(BaseModel):
    version: int = Field(ge=1)
    due_at: datetime
    remind_at: datetime | None = None

    @model_validator(mode="after")
    def check_reminder(self) -> "FollowUpRescheduleRequest":
        if self.remind_at is not None and self.remind_at > self.due_at:
            raise ValueError("Reminder cannot be after the due date.")
        return self


class FollowUpSnoozeRequest(BaseModel):
    version: int = Field(ge=1)
    snoozed_until: datetime


class FollowUpListResponse(BaseModel):
    items: list[FollowUpRead]
    total: int = Field(ge=0)
    view: FollowUpView


class FollowUpSummary(BaseModel):
    overdue: int = Field(ge=0)
    due_today: int = Field(ge=0)
    upcoming: int = Field(ge=0)
    completed: int = Field(ge=0)
    inactive_leads: int = Field(ge=0)
    total_open: int = Field(ge=0)


class InactiveLeadRead(BaseModel):
    id: uuid.UUID
    title: str
    status: str
    contact_name: str
    owner_id: uuid.UUID | None = None
    owner_name: str | None = None
    last_activity_at: datetime | None = None
    days_inactive: int = Field(ge=0)
    score: int | None = None
    score_band: str | None = None
    budget_min: Decimal | None = None
    budget_max: Decimal | None = None
    currency: str = "BDT"


class InactiveLeadListResponse(BaseModel):
    items: list[InactiveLeadRead]
    total: int = Field(ge=0)
    threshold_days: int = Field(ge=1)


class ReminderRunResponse(BaseModel):
    due_soon_created: int = Field(ge=0)
    overdue_created: int = Field(ge=0)
    inactive_alerts_created: int = Field(ge=0)
    total_created: int = Field(ge=0)
