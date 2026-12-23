"""Chat-to-Lead: read a pasted chat, hold it for review, and save it once the user confirms."""

import hashlib
import re
import uuid
from datetime import date
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import Select, select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.exc import StaleDataError

from app.core.access import scope_to_user
from app.models.activity import Activity, ActivityDirection, ActivityType
from app.models.contact import Contact
from app.models.conversation_import import ConversationImport, ImportStatus
from app.models.lead import Lead, LeadSource
from app.models.mixins import utcnow
from app.models.user import User
from app.schemas.capture import (
    CaptureConfirm,
    CaptureDuplicate,
    CaptureFields,
    CaptureLeadRef,
    CaptureRead,
    CaptureRequest,
    CaptureResult,
)
from app.services.ai.lead_extraction import LeadExtraction, read_chat
from app.services.capture_fields import LOW_CONFIDENCE, normalize_extraction
from app.services.contact_service import build_contact, find_duplicates
from app.services.lead_service import STALE_DETAIL
from app.services.normalizers import today_in_dhaka
from app.services.pipeline_service import ensure_deal_for_lead

CAPTURE_TAG = "chat-to-lead"
EXTRACTION_FAILED = "The chat could not be read automatically."
DELETED_TEXT = "The chat text was deleted."
CHANNEL_LABELS = {"whatsapp": "WhatsApp", "messenger": "Messenger", "sms": "SMS", "other": "Other"}
# The activity and lead source tables have no "other" chat or SMS entry respectively.
ACTIVITY_TYPES = {"other": ActivityType.NOTE.value}
SOURCE_CODES = {"sms": "other"}

_FILLER = re.compile(
    r"\b(?:vai|bhai|bhaiya|vaia|apu|sir|hi|hello|hey|salam|please|plz|ami|amar|i am|i'm|"
    r"looking for|we|i|an?|ekta|lagbe|chai|dorkar|khujchi|khujtesi|need|want)\b|ভাই|আপু",
    re.IGNORECASE,
)


def _lead_ref(lead: Lead) -> CaptureLeadRef:
    return CaptureLeadRef(id=lead.id, title=lead.title, status=lead.status)


def suggest_title(requirement: str | None, channel: str) -> str:
    """A short starting title from the customer's own words. The user can change it."""
    first = re.split(r"[.,?!।\n]\s", requirement or "", maxsplit=1)[0]
    title = " ".join(_FILLER.sub(" ", first).split()).strip(" ,.-")
    if len(title) < 4:
        return f"{CHANNEL_LABELS[channel]} enquiry" if channel != "other" else "Chat enquiry"
    if len(title) > 80:
        title = title[:80].rsplit(" ", 1)[0]
    return title[0].upper() + title[1:]


async def list_duplicates(
    db: AsyncSession, user: User, *, phone: str | None, email: str | None
) -> list[CaptureDuplicate]:
    """Contacts with this phone or email. Only leads the caller may already open are listed."""
    matches = await find_duplicates(db, user, phone=phone, email=email)
    if not matches:
        return []
    stmt = (
        scope_to_user(select(Lead), Lead, user)
        .where(Lead.contact_id.in_([match.contact_id for match in matches]))
        .order_by(Lead.created_at.desc())
        .limit(50)
    )
    leads: dict[uuid.UUID, list[CaptureLeadRef]] = {}
    for lead in (await db.execute(stmt)).scalars():
        leads.setdefault(lead.contact_id, []).append(_lead_ref(lead))
    return [
        CaptureDuplicate(**match.model_dump(), leads=leads.get(match.contact_id, []))
        for match in matches
    ]


async def _visible_lead(
    db: AsyncSession, user: User, lead_id: uuid.UUID | None, *, lock: bool = False
) -> Lead | None:
    if lead_id is None:
        return None
    stmt = scope_to_user(select(Lead), Lead, user).where(Lead.id == lead_id)
    if lock:
        stmt = stmt.with_for_update().execution_options(populate_existing=True)
    return (await db.execute(stmt)).scalar_one_or_none()


def _own_import(user: User, import_id: uuid.UUID) -> Select[tuple[ConversationImport]]:
    """Only the person who pasted a chat may review it."""
    return (
        select(ConversationImport)
        .where(ConversationImport.id == import_id, ConversationImport.created_by == user.id)
        .execution_options(populate_existing=True)
    )


async def _get_import(
    db: AsyncSession, stmt: Select[tuple[ConversationImport]]
) -> ConversationImport:
    record = (await db.execute(stmt)).scalar_one_or_none()
    if record is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat not found.")
    return record


async def _already_saved_to(
    db: AsyncSession, user: User, record: ConversationImport
) -> Lead | None:
    stmt = (
        scope_to_user(select(Lead), Lead, user)
        .join(ConversationImport, ConversationImport.confirmed_lead_id == Lead.id)
        .where(
            ConversationImport.raw_text_sha256 == record.raw_text_sha256,
            ConversationImport.status == ImportStatus.CONFIRMED.value,
            ConversationImport.id != record.id,
        )
        .order_by(ConversationImport.confirmed_at.desc())
        .limit(1)
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def _read(db: AsyncSession, user: User, record: ConversationImport) -> CaptureRead:
    values = record.normalized_fields or {}
    fields = CaptureFields.model_validate(values)
    confidence = record.field_confidence or {}
    is_pending = record.status == ImportStatus.PENDING.value
    lead = await _visible_lead(db, user, record.confirmed_lead_id)
    saved_to = await _already_saved_to(db, user, record) if is_pending else None
    return CaptureRead(
        id=record.id,
        status=record.status,
        channel=record.channel,
        raw_text=record.raw_text,
        suggested_title=suggest_title(fields.requirement, record.channel),
        fields=fields,
        confidence=confidence,
        low_confidence=sorted(key for key, score in confidence.items() if score < LOW_CONFIDENCE),
        notes=values.get("notes", {}),
        engine=record.extraction_engine,
        fallback_reason=record.fallback_reason,
        extraction_ok=record.error_message is None,
        duplicates=(
            await list_duplicates(db, user, phone=fields.phone, email=fields.email)
            if is_pending
            else []
        ),
        already_saved_to=_lead_ref(saved_to) if saved_to else None,
        confirmed_lead=_lead_ref(lead) if lead else None,
        confirmed_action=record.confirmed_action,
        created_at=record.created_at,
    )


async def extract(db: AsyncSession, user: User, payload: CaptureRequest) -> CaptureRead:
    today = today_in_dhaka()
    # Gemini can take seconds. Give the database connection back while waiting.
    await db.commit()
    reading = await read_chat(payload.text, today=today, own_name=user.full_name)
    digest = hashlib.sha256(payload.text.encode()).hexdigest()
    # Pasting the same chat again continues the open review instead of piling up copies.
    record = (
        await db.execute(
            select(ConversationImport)
            .where(
                ConversationImport.created_by == user.id,
                ConversationImport.raw_text_sha256 == digest,
                ConversationImport.status == ImportStatus.PENDING.value,
            )
            .order_by(ConversationImport.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()
    if record is None:
        record = ConversationImport(
            raw_text=payload.text, raw_text_sha256=digest, created_by=user.id
        )
        db.add(record)
    record.channel = payload.channel

    record.extraction_engine = reading.engine
    record.fallback_reason = reading.fallback_reason
    record.error_message = EXTRACTION_FAILED if reading.extraction is None else None
    extraction = reading.extraction or LeadExtraction()
    found = normalize_extraction(extraction, today)
    record.detected_language = found.fields.language
    record.extracted_fields = extraction.model_dump(mode="json")
    record.normalized_fields = {**found.fields.model_dump(mode="json"), "notes": found.notes}
    record.field_confidence = found.confidence
    matches = await find_duplicates(db, user, phone=found.fields.phone, email=found.fields.email)
    record.duplicate_candidates = [
        {"contact_id": str(match.contact_id), "match_on": match.matched_on} for match in matches
    ]
    await db.commit()
    return await _read(db, user, record)


async def get_capture(db: AsyncSession, user: User, import_id: uuid.UUID) -> CaptureRead:
    return await _read(db, user, await _get_import(db, _own_import(user, import_id)))


async def get_duplicates(
    db: AsyncSession, user: User, import_id: uuid.UUID, *, phone: str | None, email: str | None
) -> list[CaptureDuplicate]:
    await _get_import(db, _own_import(user, import_id))
    return await list_duplicates(db, user, phone=phone, email=email)


def _format_amount(value: str) -> str:
    """South Asian grouping, like the rest of the app: 8000000 becomes 80,00,000."""
    whole, _, cents = value.partition(".")
    head, tail = whole[:-3], whole[-3:]
    groups = [head[max(0, end - 2) : end] for end in range(len(head), 0, -2)][::-1]
    text = ",".join([*groups, tail]) if head else tail
    return f"{text}.{cents}" if cents.strip("0") else text


def _summary(reviewed: dict[str, Any]) -> str:
    """The reviewed details as plain lines for the customer's history."""
    lines = []
    if requirement := reviewed.get("requirement"):
        lines.append(f"Requirement: {requirement}")
    low, high = reviewed.get("budget_min"), reviewed.get("budget_max")
    if low and high:
        lines.append(f"Budget: BDT {_format_amount(low)} to {_format_amount(high)}")
    elif high:
        lines.append(f"Budget: up to BDT {_format_amount(high)}")
    elif low:
        lines.append(f"Budget: from BDT {_format_amount(low)}")
    if urgency := reviewed.get("urgency"):
        lines.append(f"Urgency: {urgency.capitalize()}")
    if day := reviewed.get("follow_up_date"):
        text = date.fromisoformat(day).strftime("%a, %d %b %Y")
        if at := reviewed.get("follow_up_time"):
            text += f" at {at[:5]}"
        lines.append(f"Next follow-up: {text}")
    if note := reviewed.get("follow_up_note"):
        lines.append(f"Follow-up note: {note}")
    return "\n".join(lines)


def _activity_body(reviewed: dict[str, Any], chat: str | None) -> str:
    chat_part = f"Conversation:\n{chat}" if chat else DELETED_TEXT
    return "\n\n".join(part for part in (_summary(reviewed), chat_part) if part)


async def _new_lead(
    db: AsyncSession, user: User, record: ConversationImport, payload: CaptureConfirm
) -> Lead:
    values = payload.to_lead()
    if values.contact is not None:
        contact = await build_contact(db, values.contact, user)
    else:
        stmt = scope_to_user(select(Contact), Contact, user).where(Contact.id == values.contact_id)
        contact = (await db.execute(stmt)).scalar_one_or_none()
        if contact is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contact not found.")
    source_id = await db.scalar(
        select(LeadSource.id).where(
            LeadSource.code == SOURCE_CODES.get(record.channel, record.channel),
            LeadSource.is_active.is_(True),
        )
    )
    lead = Lead(
        title=values.title,
        contact_id=contact.id,
        company_id=contact.company_id,
        source_id=source_id,
        requirements=values.requirements,
        budget_min=values.budget_min,
        budget_max=values.budget_max,
        tags=[CAPTURE_TAG],
        owner_id=user.id,
        team_id=user.team_id,
        created_by=user.id,
        conversation_import_id=record.id,
    )
    db.add(lead)
    await db.flush()
    await ensure_deal_for_lead(db, lead, created_by=user.id)
    return lead


async def confirm(
    db: AsyncSession, user: User, import_id: uuid.UUID, payload: CaptureConfirm
) -> CaptureResult:
    """Save the reviewed chat in one transaction.

    The import row is locked, so of two requests for the same chat the second one waits and then
    gets the lead that the first one saved.
    """
    record = await _get_import(db, _own_import(user, import_id).with_for_update())
    if record.status == ImportStatus.CONFIRMED.value:
        lead = await _visible_lead(db, user, record.confirmed_lead_id)
        if lead is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This chat was already saved, but you can no longer open its lead.",
            )
        return CaptureResult(
            import_id=record.id,
            lead=_lead_ref(lead),
            action=record.confirmed_action,
            already_confirmed=True,
        )
    if record.status != ImportStatus.PENDING.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This chat was discarded. Paste it again to save it.",
        )

    if payload.action == "create":
        lead = await _new_lead(db, user, record, payload)
        action = "created"
    else:
        existing = await _visible_lead(db, user, payload.lead_id, lock=True)
        if existing is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lead not found.")
        lead, action = existing, "attached"

    now = utcnow()
    reviewed = payload.model_dump(mode="json", exclude={"action", "lead_id", "contact_id"})
    channel_type = ACTIVITY_TYPES.get(record.channel, record.channel)
    db.add(
        Activity(
            type=channel_type,
            direction=ActivityDirection.INBOUND.value,
            subject=f"Chat-to-Lead: {CHANNEL_LABELS[record.channel]} conversation",
            body=_activity_body(reviewed, record.raw_text),
            occurred_at=now,
            lead_id=lead.id,
            contact_id=lead.contact_id,
            conversation_import_id=record.id,
            extra_metadata={
                "source": "chat_to_lead",
                "urgency": reviewed["urgency"],
                "follow_up_date": reviewed["follow_up_date"],
                "follow_up_time": reviewed["follow_up_time"],
                "follow_up_note": reviewed["follow_up_note"],
            },
            created_by=user.id,
        )
    )
    lead.last_activity_at = now
    record.reviewed_fields = reviewed
    record.status = ImportStatus.CONFIRMED.value
    record.confirmed_lead_id = lead.id
    record.confirmed_action = action
    record.confirmed_by = user.id
    record.confirmed_at = now
    result = CaptureResult(import_id=record.id, lead=_lead_ref(lead), action=action)
    try:
        await db.commit()
    except StaleDataError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=STALE_DETAIL) from exc
    return result


def _clear_chat(record: ConversationImport) -> None:
    record.raw_text = None
    record.extracted_fields = None
    record.normalized_fields = None
    record.field_confidence = None
    record.duplicate_candidates = []


async def discard(db: AsyncSession, user: User, import_id: uuid.UUID) -> None:
    """Drop a chat without saving a lead. Its text and everything read from it are removed."""
    record = await _get_import(db, _own_import(user, import_id).with_for_update())
    if record.status == ImportStatus.CONFIRMED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="This chat is already saved to a lead."
        )
    record.status = ImportStatus.DISCARDED.value
    _clear_chat(record)
    await db.commit()


async def delete_chat_text(db: AsyncSession, user: User, import_id: uuid.UUID) -> None:
    """Remove the chat text of a saved import, here and in the history. The lead stays.

    Allowed for the person who pasted it and for anyone who may open the lead.
    """
    record = await _get_import(
        db,
        select(ConversationImport)
        .where(ConversationImport.id == import_id)
        .with_for_update()
        .execution_options(populate_existing=True),
    )
    if record.created_by != user.id and not await _visible_lead(db, user, record.confirmed_lead_id):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Chat not found.")
    if record.status != ImportStatus.CONFIRMED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This chat is not saved to a lead yet. Discard it instead.",
        )
    _clear_chat(record)
    # An UPDATE also reaches history entries that were soft deleted.
    await db.execute(
        update(Activity)
        .where(Activity.conversation_import_id == record.id)
        .values(body=_activity_body(record.reviewed_fields or {}, None))
        .execution_options(synchronize_session=False)
    )
    await db.commit()
