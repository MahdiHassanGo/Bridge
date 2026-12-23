import uuid
from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.models.activity import ActivityDirection, ActivityType


class ActivityAuthorRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    email: str


class ActivityLeadRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    status: str


class ActivityContactRef(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    primary_phone_e164: str | None = None
    primary_email: str | None = None


class ActivityCreate(BaseModel):
    type: ActivityType
    direction: ActivityDirection | None = None
    subject: str | None = Field(default=None, max_length=255)
    body: str | None = Field(default=None, max_length=10000)
    outcome: str | None = Field(default=None, max_length=32)
    duration_seconds: int | None = Field(default=None, ge=0, le=86400)
    occurred_at: datetime | None = None
    contact_id: uuid.UUID | None = None
    lead_id: uuid.UUID | None = None
    deal_id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None
    metadata: dict[str, Any] = Field(default_factory=dict)

    @model_validator(mode="after")
    def require_parent_record(self) -> "ActivityCreate":
        if self.contact_id is None and self.lead_id is None and self.deal_id is None:
            raise ValueError("At least one of lead_id, contact_id, or deal_id is required.")
        return self


class ActivityUpdate(BaseModel):
    type: ActivityType | None = None
    direction: ActivityDirection | None = None
    subject: str | None = Field(default=None, max_length=255)
    body: str | None = Field(default=None, max_length=10000)
    outcome: str | None = Field(default=None, max_length=32)
    duration_seconds: int | None = Field(default=None, ge=0, le=86400)
    occurred_at: datetime | None = None
    metadata: dict[str, Any] | None = None


class ActivityRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, populate_by_name=True)

    id: uuid.UUID
    type: ActivityType
    direction: ActivityDirection | None = None
    subject: str | None = None
    body: str | None = None
    outcome: str | None = None
    duration_seconds: int | None = None
    occurred_at: datetime
    contact_id: uuid.UUID | None = None
    lead_id: uuid.UUID | None = None
    deal_id: uuid.UUID | None = None
    task_id: uuid.UUID | None = None
    conversation_import_id: uuid.UUID | None = None
    metadata: dict[str, Any] = Field(default_factory=dict, alias="extra_metadata")
    author: ActivityAuthorRef | None = None
    lead: ActivityLeadRef | None = None
    contact: ActivityContactRef | None = None
    created_at: datetime
    updated_at: datetime


class ActivityListResponse(BaseModel):
    items: list[ActivityRead]
    next_cursor: str | None = None


class ActivityTypeCount(BaseModel):
    type: ActivityType
    count: int


class ActivitySummaryResponse(BaseModel):
    total_activities: int
    last_7_days: int
    calls_count: int
    meetings_count: int
    emails_count: int
    messaging_count: int
    notes_count: int
    by_type: list[ActivityTypeCount]
