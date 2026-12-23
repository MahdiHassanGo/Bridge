"""Turn the words an extractor found into CRM values, in plain Python."""

from dataclasses import dataclass
from datetime import date

from pydantic import EmailStr, TypeAdapter, ValidationError

from app.schemas.capture import CaptureFields
from app.services.ai.lead_extraction import LeadExtraction
from app.services.normalizers import (
    InvalidPhoneError,
    normalize_email,
    normalize_phone,
    parse_budget,
    parse_follow_up,
)

LOW_CONFIDENCE = 0.7
_EMAIL = TypeAdapter(EmailStr)


@dataclass(frozen=True)
class NormalizedCapture:
    fields: CaptureFields
    confidence: dict[str, float]
    notes: dict[str, str]


def normalize_extraction(extraction: LeadExtraction, today: date) -> NormalizedCapture:
    """Confidence is kept only for fields that have a value. `notes` explains what to check."""
    fields = CaptureFields()
    confidence: dict[str, float] = {}
    notes: dict[str, str] = {}

    if name := (extraction.name.text or "").strip():
        fields.name = name[:160]
        confidence["name"] = extraction.name.confidence

    if extraction.phone.text:
        try:
            fields.phone = normalize_phone(extraction.phone.text)
            confidence["phone"] = extraction.phone.confidence
        except InvalidPhoneError:
            notes["phone"] = f'"{extraction.phone.text}" is not a complete phone number.'

    if extraction.email.text:
        try:
            fields.email = normalize_email(_EMAIL.validate_python(extraction.email.text))
            confidence["email"] = extraction.email.confidence
        except ValidationError:
            notes["email"] = f'"{extraction.email.text}" is not a valid email address.'

    if requirement := (extraction.requirement.text or "").strip():
        fields.requirement = requirement
        confidence["requirement"] = extraction.requirement.confidence

    if extraction.budget.text and (budget := parse_budget(extraction.budget.text)):
        fields.budget_min, fields.budget_max = budget.minimum, budget.maximum
        fields.budget_text = extraction.budget.text
        confidence["budget"] = extraction.budget.confidence

    if extraction.follow_up.text:
        said_on = extraction.follow_up.said_on or today
        if follow_up := parse_follow_up(extraction.follow_up.text, said_on):
            fields.follow_up_date, fields.follow_up_time = follow_up.on, follow_up.at
            fields.follow_up_note = extraction.follow_up.text[:255]
            confidence["follow_up"] = extraction.follow_up.confidence
            if follow_up.on < today:
                notes["follow_up"] = "This day has already passed."
            elif follow_up.ambiguous:
                notes["follow_up"] = "The chat could mean this week or next week."
        else:
            notes["follow_up"] = f'The chat says "{extraction.follow_up.text[:80]}". Choose a date.'

    if extraction.urgency.value:
        fields.urgency = extraction.urgency.value
        confidence["urgency"] = extraction.urgency.confidence
    if extraction.language.value:
        fields.language = extraction.language.value
        confidence["language"] = extraction.language.confidence
    return NormalizedCapture(fields, confidence, notes)
