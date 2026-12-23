import math
from datetime import date, datetime
from decimal import Decimal
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

BoardSort = Literal["position", "amount_desc", "close_date_asc", "rotting_first"]
DealStatusFilter = Literal["open", "won", "lost", "all"]


class PipelinePayload(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class CreatePipelineDealRequest(PipelinePayload):
    lead_id: UUID
    lead_version: int = Field(ge=1)
    title: str = Field(min_length=1, max_length=200)
    amount: Decimal | None = Field(None, ge=0, max_digits=14, decimal_places=2)
    currency: str = Field("BDT", pattern=r"^[A-Z]{3}$")
    expected_close_date: date | None = None
    stage_id: UUID | None = None


class MoveDealRequest(PipelinePayload):
    version: int = Field(ge=1)
    stage_id: UUID
    kanban_position: float | None = None
    lost_reason_id: int | None = Field(None, gt=0, le=32767)
    lost_competitor: str | None = Field(None, max_length=120)
    lost_note: str | None = Field(None, max_length=2000)

    @field_validator("kanban_position")
    @classmethod
    def check_finite(cls, value: float | None) -> float | None:
        if value is not None and not math.isfinite(value):
            raise ValueError("Position must be a finite number.")
        return value

    @field_validator("lost_competitor", "lost_note")
    @classmethod
    def clean_optional_text(cls, value: str | None) -> str | None:
        return value or None


class UpdateDealRequest(PipelinePayload):
    version: int = Field(ge=1)
    title: str | None = Field(None, min_length=1, max_length=200)
    amount: Decimal | None = Field(None, ge=0, max_digits=14, decimal_places=2)
    currency: str | None = Field(None, pattern=r"^[A-Z]{3}$")
    expected_close_date: date | None = None
    owner_id: UUID | None = None

    @model_validator(mode="after")
    def check_patch(self) -> "UpdateDealRequest":
        changed = self.model_fields_set - {"version"}
        if not changed:
            raise ValueError("Provide at least one field to update.")
        if "title" in changed and self.title is None:
            raise ValueError("Title cannot be empty.")
        if "currency" in changed and self.currency is None:
            raise ValueError("Currency cannot be empty.")
        return self


class PipelineInfo(BaseModel):
    id: UUID
    name: str
    is_default: bool


class OwnerOption(BaseModel):
    id: UUID
    full_name: str


class PipelineDealCard(BaseModel):
    id: UUID
    lead_id: UUID | None
    contact_id: UUID
    title: str
    customer: str | None
    company: str | None
    owner_id: UUID | None
    owner: str | None
    team_id: UUID | None
    team: str | None
    amount: Decimal | None
    currency: str
    expected_close_date: date | None
    status: Literal["open", "won", "lost"]
    stage_id: UUID
    stage: str
    kanban_position: float
    stage_entered_at: datetime
    closed_at: datetime | None
    created_at: datetime
    version: int
    days_in_stage: int
    is_rotting: bool
    lost_reason_id: int | None
    reason: str | None
    lost_competitor: str | None
    lost_note: str | None


class PipelineStageColumn(BaseModel):
    id: UUID
    name: str
    position: int
    stage_type: Literal["open", "won", "lost"]
    win_probability: int | None
    rotting_days: int | None
    color: str | None
    deal_count: int
    total_amount_by_currency: dict[str, Decimal]
    weighted_amount_by_currency: dict[str, Decimal]
    deals: list[PipelineDealCard]
    has_more: bool = False
    next_offset: int | None = None


class PipelineBoardSummary(BaseModel):
    total_open_deals: int
    total_open_value_by_currency: dict[str, Decimal]
    weighted_pipeline_value_by_currency: dict[str, Decimal]
    rotting_count: int
    won_count: int
    lost_count: int


class PipelineBoardResponse(BaseModel):
    pipeline: PipelineInfo
    stages: list[PipelineStageColumn]
    summary: PipelineBoardSummary
    owners: list[OwnerOption]


class StageDealsPage(BaseModel):
    stage_id: UUID
    items: list[PipelineDealCard]
    total: int
    has_more: bool
    next_offset: int | None


class PipelineDealsListResponse(BaseModel):
    items: list[PipelineDealCard]
    total: int
    has_more: bool
    next_offset: int | None


class EligibleLeadOption(BaseModel):
    id: UUID
    version: int
    title: str
    status: str
    contact_name: str
    company_name: str | None
    owner_name: str | None
    budget_min: Decimal | None
    budget_max: Decimal | None
    currency: str
