import uuid
from datetime import date, datetime, time
from decimal import Decimal
from typing import Literal, Self

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator

from app.schemas.contact import ContactInput, DuplicateMatch, PreferredLanguage
from app.schemas.lead import LeadCreate
from app.services.ai.lead_extraction import Engine, FallbackReason, Language, Urgency

MAX_CHAT_LENGTH = 10_000  # same limit as an activity body

Channel = Literal["whatsapp", "messenger", "sms", "other"]


class CaptureRequest(BaseModel):
    text: str = Field(max_length=MAX_CHAT_LENGTH)
    channel: Channel = "whatsapp"

    @field_validator("text")
    @classmethod
    def require_text(cls, value: str) -> str:
        # PostgreSQL text cannot hold a NUL character.
        cleaned = value.replace("\x00", "").strip()
        if not cleaned:
            raise ValueError("Paste a conversation first.")
        return cleaned


class CaptureFields(BaseModel):
    """Values found in the chat. None means the chat does not say it."""

    name: str | None = None
    phone: str | None = None
    email: str | None = None
    requirement: str | None = None
    budget_min: Decimal | None = None
    budget_max: Decimal | None = None
    budget_text: str | None = None
    urgency: Urgency | None = None
    follow_up_date: date | None = None
    follow_up_time: time | None = None
    follow_up_note: str | None = None
    language: Language | None = None


class CaptureSettings(BaseModel):
    """`gemini` means a pasted chat is sent to Google."""

    engine: Engine


class CaptureLeadRef(BaseModel):
    id: uuid.UUID
    title: str
    status: str


class CaptureDuplicate(DuplicateMatch):
    """A contact with the same phone or email. `leads` only holds leads the caller may open."""

    leads: list[CaptureLeadRef] = Field(default_factory=list)


class CaptureRead(BaseModel):
    id: uuid.UUID
    status: Literal["pending", "confirmed", "discarded", "failed"]
    channel: Channel
    raw_text: str | None
    suggested_title: str
    fields: CaptureFields
    confidence: dict[str, float]
    low_confidence: list[str]
    notes: dict[str, str]
    engine: Engine
    fallback_reason: FallbackReason | None = None
    # False when no field could be read and the form starts empty for manual entry.
    extraction_ok: bool
    duplicates: list[CaptureDuplicate]
    # Set when this exact chat was already saved to a lead the caller may open.
    already_saved_to: CaptureLeadRef | None = None
    confirmed_lead: CaptureLeadRef | None = None
    confirmed_action: Literal["created", "attached"] | None = None
    created_at: datetime


class CaptureConfirm(BaseModel):
    """The reviewed values. `attach` adds the chat to `lead_id` and changes nothing else there."""

    action: Literal["create", "attach"]
    lead_id: uuid.UUID | None = None
    contact_id: uuid.UUID | None = None

    title: str | None = Field(default=None, max_length=200)
    name: str | None = Field(default=None, max_length=160)
    phone: str | None = Field(default=None, max_length=32)
    email: EmailStr | None = None
    requirement: str | None = Field(default=None, max_length=5000)
    budget_min: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    budget_max: Decimal | None = Field(default=None, ge=0, max_digits=14, decimal_places=2)
    urgency: Urgency | None = None
    follow_up_date: date | None = None
    follow_up_time: time | None = None
    follow_up_note: str | None = Field(default=None, max_length=255)
    language: PreferredLanguage | None = None

    @field_validator(
        "title", "name", "phone", "email", "requirement", "follow_up_note", mode="before"
    )
    @classmethod
    def blank_to_none(cls, value: object) -> object:
        return None if isinstance(value, str) and not value.strip() else value

    @model_validator(mode="after")
    def check_action(self) -> Self:
        if self.action == "attach":
            if self.lead_id is None:
                raise ValueError("Choose the lead to add this chat to.")
            return self
        if self.follow_up_time is not None and self.follow_up_date is None:
            raise ValueError("Choose a follow-up date for this time.")
        if self.contact_id is None and self.phone is None and self.email is None:
            raise ValueError("Add a phone number or an email before saving.")
        self.to_lead()  # the same rules as the manual lead form
        return self

    def to_lead(self) -> LeadCreate:
        contact = None
        if self.contact_id is None:
            contact = ContactInput(
                full_name=self.name or "",
                phone=self.phone,
                email=self.email,
                preferred_language=self.language,
            )
        return LeadCreate(
            title=self.title or "",
            contact_id=self.contact_id,
            contact=contact,
            requirements=self.requirement,
            budget_min=self.budget_min,
            budget_max=self.budget_max,
        )


class CaptureResult(BaseModel):
    import_id: uuid.UUID
    lead: CaptureLeadRef
    action: Literal["created", "attached"]
    # True when an earlier request already saved this chat, for example after a double click.
    already_confirmed: bool = False
