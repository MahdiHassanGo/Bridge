import uuid
from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator

from app.services.normalizers import InvalidPhoneError, normalize_phone

PreferredLanguage = Literal["bn", "en", "banglish"]


def _blank_to_none(value: object) -> object:
    if isinstance(value, str) and not value.strip():
        return None
    return value


def _validate_phone(value: str | None) -> str | None:
    if value is None:
        return None
    try:
        normalize_phone(value)
    except InvalidPhoneError as exc:
        raise ValueError(str(exc)) from exc
    return value.strip()


class ContactInput(BaseModel):
    """Contact details typed by a sales rep. The phone is kept as typed and normalized on save."""

    full_name: str = Field(min_length=2, max_length=160)
    phone: str | None = Field(default=None, max_length=32)
    email: EmailStr | None = None
    job_title: str | None = Field(default=None, max_length=120)
    preferred_language: PreferredLanguage | None = None
    company_name: str | None = Field(default=None, max_length=200)

    _blank = field_validator("phone", "email", "job_title", "company_name", mode="before")(
        _blank_to_none
    )
    _phone = field_validator("phone")(_validate_phone)

    @field_validator("full_name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        stripped = value.strip()
        if len(stripped) < 2:
            raise ValueError("Full name must have at least 2 characters.")
        return stripped


class ContactUpdate(BaseModel):
    """Partial update. Only the fields that are sent are changed."""

    full_name: str | None = Field(default=None, min_length=2, max_length=160)
    phone: str | None = Field(default=None, max_length=32)
    email: EmailStr | None = None
    job_title: str | None = Field(default=None, max_length=120)
    preferred_language: PreferredLanguage | None = None
    company_name: str | None = Field(default=None, max_length=200)

    _blank = field_validator("phone", "email", "job_title", "company_name", mode="before")(
        _blank_to_none
    )
    _phone = field_validator("phone")(_validate_phone)


class CompanyBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    name: str


class UserBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str


class ContactBrief(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    full_name: str
    job_title: str | None = None
    preferred_language: str | None = None
    primary_email: str | None = None
    primary_phone_e164: str | None = None


class ContactRead(ContactBrief):
    company: CompanyBrief | None = None
    owner: UserBrief | None = None
    team_id: uuid.UUID | None = None
    created_at: datetime
    updated_at: datetime


class ContactListResponse(BaseModel):
    items: list[ContactRead]
    next_cursor: str | None = None


class DuplicateMatch(BaseModel):
    """A contact that already uses the same phone or email. Shown for review, never blocking."""

    contact_id: uuid.UUID
    full_name: str
    company_name: str | None = None
    owner_name: str | None = None
    matched_on: list[Literal["phone", "email"]]
    can_view: bool
