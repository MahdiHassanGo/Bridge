import uuid
from datetime import datetime, timedelta

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.core.access import scope_to_user, visibility_clause
from app.models.activity import Activity, ActivityDirection, ActivityType
from app.models.contact import Contact
from app.models.lead import Lead
from app.models.mixins import utcnow
from app.models.user import User
from app.schemas.activity import (
    ActivityCreate,
    ActivitySummaryResponse,
    ActivityTypeCount,
    ActivityUpdate,
)
from app.services.contact_service import escape_like
from app.services.lead_scoring import recalculate_lead_score
from app.services.pagination import decode_cursor, encode_cursor

ACTIVITY_LOAD = (
    joinedload(Activity.author),
    joinedload(Activity.lead),
    joinedload(Activity.contact),
)


def _activity_visibility_stmt(user: User):
    """Scope activities to records whose linked lead or contact the caller can access."""
    stmt = select(Activity)
    lead_clause = visibility_clause(Lead, user)
    contact_clause = visibility_clause(Contact, user)
    if lead_clause is None and contact_clause is None:
        return stmt

    checks = []
    if lead_clause is not None:
        checks.append(Activity.lead_id.in_(select(Lead.id).where(lead_clause)))
    if contact_clause is not None:
        checks.append(Activity.contact_id.in_(select(Contact.id).where(contact_clause)))
    # Also let users always see entries they personally logged (e.g. deal-only before pipeline).
    checks.append(Activity.created_by == user.id)
    return stmt.where(or_(*checks))


async def _recompute_lead_last_activity(db: AsyncSession, lead_id: uuid.UUID) -> None:
    max_occurred = (
        await db.execute(
            select(func.max(Activity.occurred_at)).where(Activity.lead_id == lead_id)
        )
    ).scalar_one_or_none()
    lead = await db.get(Lead, lead_id)
    if lead is not None:
        lead.last_activity_at = max_occurred


async def get_activity(db: AsyncSession, user: User, activity_id: uuid.UUID) -> Activity:
    stmt = (
        _activity_visibility_stmt(user)
        .where(Activity.id == activity_id)
        .options(*ACTIVITY_LOAD)
        .execution_options(populate_existing=True)
    )
    activity = (await db.execute(stmt)).unique().scalar_one_or_none()
    if activity is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Activity not found.")
    return activity


async def create_activity(db: AsyncSession, user: User, payload: ActivityCreate) -> Activity:
    contact_id = payload.contact_id
    lead: Lead | None = None

    if payload.lead_id is not None:
        lead_stmt = scope_to_user(select(Lead), Lead, user).where(Lead.id == payload.lead_id)
        lead = (await db.execute(lead_stmt)).scalar_one_or_none()
        if lead is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lead not found.")
        if contact_id is None:
            contact_id = lead.contact_id

    if contact_id is not None and (lead is None or contact_id != lead.contact_id):
        contact_stmt = scope_to_user(select(Contact), Contact, user).where(
            Contact.id == contact_id
        )
        contact = (await db.execute(contact_stmt)).scalar_one_or_none()
        if contact is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contact not found.")

    occurred_at = payload.occurred_at or utcnow()
    activity = Activity(
        type=payload.type.value,
        direction=payload.direction.value if payload.direction else None,
        subject=payload.subject.strip() if payload.subject else None,
        body=payload.body.strip() if payload.body else None,
        outcome=payload.outcome.strip() if payload.outcome else None,
        duration_seconds=payload.duration_seconds,
        occurred_at=occurred_at,
        contact_id=contact_id,
        lead_id=payload.lead_id,
        deal_id=payload.deal_id,
        task_id=payload.task_id,
        extra_metadata=payload.metadata,
        created_by=user.id,
    )
    db.add(activity)

    # Keep leads.last_activity_at updated for Feature 6 inactive-lead scans.
    if lead is not None:
        if lead.last_activity_at is None or occurred_at > lead.last_activity_at:
            lead.last_activity_at = occurred_at
        await db.flush()
        await recalculate_lead_score(db, lead, trigger="activity")

    await db.commit()
    return await get_activity(db, user, activity.id)


async def list_activities(
    db: AsyncSession,
    user: User,
    *,
    lead_id: uuid.UUID | None = None,
    contact_id: uuid.UUID | None = None,
    deal_id: uuid.UUID | None = None,
    activity_type: ActivityType | None = None,
    direction: ActivityDirection | None = None,
    q: str | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    cursor: str | None = None,
    limit: int = 20,
) -> tuple[list[Activity], str | None]:
    stmt = _activity_visibility_stmt(user).options(*ACTIVITY_LOAD)

    if lead_id is not None:
        stmt = stmt.where(Activity.lead_id == lead_id)
    if contact_id is not None:
        stmt = stmt.where(Activity.contact_id == contact_id)
    if deal_id is not None:
        stmt = stmt.where(Activity.deal_id == deal_id)
    if activity_type is not None:
        stmt = stmt.where(Activity.type == activity_type.value)
    if direction is not None:
        stmt = stmt.where(Activity.direction == direction.value)
    if date_from is not None:
        stmt = stmt.where(Activity.occurred_at >= date_from)
    if date_to is not None:
        stmt = stmt.where(Activity.occurred_at <= date_to)
    if q and q.strip():
        pattern = f"%{escape_like(q.strip())}%"
        stmt = stmt.where(
            or_(
                Activity.subject.ilike(pattern, escape="\\"),
                Activity.body.ilike(pattern, escape="\\"),
                Activity.outcome.ilike(pattern, escape="\\"),
                Activity.lead.has(Lead.title.ilike(pattern, escape="\\")),
                Activity.contact.has(Contact.full_name.ilike(pattern, escape="\\")),
            )
        )
    if cursor:
        cursor_dt, cursor_id = decode_cursor(cursor)
        stmt = stmt.where(tuple_(Activity.occurred_at, Activity.id) < tuple_(cursor_dt, cursor_id))

    stmt = stmt.order_by(Activity.occurred_at.desc(), Activity.id.desc()).limit(limit + 1)

    rows = list((await db.execute(stmt)).unique().scalars().all())
    next_cursor = None
    if len(rows) > limit:
        rows = rows[:limit]
        next_cursor = encode_cursor(rows[-1].occurred_at, rows[-1].id)
    return rows, next_cursor


async def get_activity_summary(
    db: AsyncSession,
    user: User,
    *,
    lead_id: uuid.UUID | None = None,
    contact_id: uuid.UUID | None = None,
) -> ActivitySummaryResponse:
    base_stmt = _activity_visibility_stmt(user)
    if lead_id is not None:
        base_stmt = base_stmt.where(Activity.lead_id == lead_id)
    if contact_id is not None:
        base_stmt = base_stmt.where(Activity.contact_id == contact_id)

    subq = base_stmt.subquery()
    seven_days_ago = utcnow() - timedelta(days=7)

    counts_stmt = select(subq.c.type, func.count()).group_by(subq.c.type)
    counts_map = {row[0]: int(row[1]) for row in (await db.execute(counts_stmt)).all()}

    recent_count = (
        await db.execute(select(func.count()).select_from(subq).where(subq.c.occurred_at >= seven_days_ago))
    ).scalar_one()

    by_type = [
        ActivityTypeCount(type=activity_type, count=counts_map.get(activity_type.value, 0))
        for activity_type in ActivityType
    ]
    total = sum(item.count for item in by_type)

    return ActivitySummaryResponse(
        total_activities=total,
        last_7_days=int(recent_count),
        calls_count=counts_map.get(ActivityType.CALL.value, 0),
        meetings_count=counts_map.get(ActivityType.MEETING.value, 0),
        emails_count=counts_map.get(ActivityType.EMAIL.value, 0),
        messaging_count=(
            counts_map.get(ActivityType.WHATSAPP.value, 0)
            + counts_map.get(ActivityType.MESSENGER.value, 0)
            + counts_map.get(ActivityType.SMS.value, 0)
        ),
        notes_count=counts_map.get(ActivityType.NOTE.value, 0),
        by_type=by_type,
    )


async def update_activity(
    db: AsyncSession, user: User, activity_id: uuid.UUID, payload: ActivityUpdate
) -> Activity:
    activity = await get_activity(db, user, activity_id)
    sent = payload.model_fields_set

    if "type" in sent and payload.type is not None:
        activity.type = payload.type.value
    if "direction" in sent:
        activity.direction = payload.direction.value if payload.direction else None
    if "subject" in sent:
        activity.subject = payload.subject.strip() if payload.subject else None
    if "body" in sent:
        activity.body = payload.body.strip() if payload.body else None
    if "outcome" in sent:
        activity.outcome = payload.outcome.strip() if payload.outcome else None
    if "duration_seconds" in sent:
        activity.duration_seconds = payload.duration_seconds
    if "occurred_at" in sent and payload.occurred_at is not None:
        activity.occurred_at = payload.occurred_at
    if "metadata" in sent and payload.metadata is not None:
        activity.extra_metadata = payload.metadata

    await db.flush()
    if "occurred_at" in sent and activity.lead_id is not None:
        await _recompute_lead_last_activity(db, activity.lead_id)
    if activity.lead_id is not None:
        lead = await db.get(Lead, activity.lead_id)
        if lead is not None:
            await recalculate_lead_score(db, lead, trigger="activity")

    await db.commit()
    return await get_activity(db, user, activity_id)


async def delete_activity(db: AsyncSession, user: User, activity_id: uuid.UUID) -> None:
    activity = await get_activity(db, user, activity_id)
    lead_id = activity.lead_id
    activity.soft_delete()
    await db.flush()
    if lead_id is not None:
        await _recompute_lead_last_activity(db, lead_id)
        lead = await db.get(Lead, lead_id)
        if lead is not None:
            await recalculate_lead_score(db, lead, trigger="activity")
    await db.commit()
