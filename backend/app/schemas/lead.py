import uuid
from datetime import datetime
from decimal import Decimal
from typing import Any, Self

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from app.models.lead import LeadStatus
from app.schemas.contact import CompanyBrief, ContactBrief, ContactInput, UserBrief

MAX_TAGS = 20


def _clean_tags(tags: list[str]) -> list[str]:
    cleaned: list[str] = []
    for tag in tags:
        value = tag.strip().lower()
        if value and value not in cleaned:
            cleaned.append(value[:40])
    if len(cleaned) > MAX_TAGS:
        raise ValueError(f"A lead can have at most {MAX_TAGS} tags.")
    return cleaned


def _check_budget(budget_min: Decimal | None, budget_max: Decimal | None) -> None:
    if budget_min is not None and budget_max is not None and budget_max < budget_min:
        raise ValueError("Maximum budget cannot be lower than minimum budget.")


class LeadSourceRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    label: str


class LeadCreate(BaseModel):
    """Create a lead for an existing contact (`contact_id`) or a new one (`contact`)."""

    title: str = Field(min_length=2, max_length=200)
    contact_id: uuid.UUID | None = None
    contact: ContactInput | None = None
    source_id: int | None = None
    requirements: str | None = Field(default=None, max_length=5000)
    budget_min: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    budget_max: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    currency: str = Field(default="BDT", pattern=r"^[A-Z]{3}$")
    tags: list[str] = Field(default_factory=list)
    owner_id: uuid.UUID | None = None

    _tags = field_validator("tags")(_clean_tags)

    @field_validator("title")
    @classmethod
    def strip_title(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 2:
            raise ValueError("Title must have at least 2 characters.")
        return stripped

    @model_validator(mode="after")
    def check_contact_and_budget(self) -> Self:
        if (self.contact_id is None) == (self.contact is None):
            raise ValueError("Send exactly one of contact_id or contact.")
        _check_budget(self.budget_min, self.budget_max)
        return self


class LeadUpdate(BaseModel):
    """Partial update with optimistic locking: `version` must be the version the client loaded."""

    version: int = Field(ge=1)
    title: str | None = Field(default=None, min_length=2, max_length=200)
    status: LeadStatus | None = None
    source_id: int | None = None
    requirements: str | None = Field(default=None, max_length=5000)
    budget_min: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    budget_max: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    currency: str | None = Field(default=None, pattern=r"^[A-Z]{3}$")
    tags: list[str] | None = None

    @field_validator("tags")
    @classmethod
    def clean_tags(cls, value: list[str] | None) -> list[str] | None:
        return None if value is None else _clean_tags(value)


class LeadAssign(BaseModel):
    owner_id: uuid.UUID
    version: int = Field(ge=1)


class LeadRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    title: str
    status: LeadStatus
    requirements: str | None = None
    budget_min: Decimal | None = None
    budget_max: Decimal | None = None
    currency: str
    tags: list[str]
    score: int | None = None
    score_band: str | None = None
    score_breakdown: dict[str, Any] | None = None
    scored_at: datetime | None = None
    version: int
    contact: ContactBrief
    company: CompanyBrief | None = None
    source: LeadSourceRead | None = None
    owner: UserBrief | None = None
    team_id: uuid.UUID | None = None
    last_activity_at: datetime | None = None
    converted_at: datetime | None = None
    created_at: datetime
    updated_at: datetime


class LeadListResponse(BaseModel):
    items: list[LeadRead]
    next_cursor: str | None = None
