"""Automated Follow-Up & Task Reminder Engine (Feature 6).

Handles follow-up scheduling, completion/reschedule/snooze workflows,
deadline reminder sweeps (with deduplicated notifications), and inactive-lead alerts.
"""

from __future__ import annotations

import asyncio
import logging
import os
import uuid
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload
from sqlalchemy.orm.exc import StaleDataError

from app.core.access import scope_to_user, visible_users_clause
from app.core.database import AsyncSessionLocal
from app.models.activity import Activity, ActivityDirection, ActivityType
from app.models.contact import Contact
from app.models.deal import Deal
from app.models.follow_up import FollowUpStatus, FollowUpTask, FollowUpType
from app.models.lead import Lead, LeadStatus
from app.models.mixins import utcnow
from app.models.notification import Notification
from app.models.user import User, UserRole
from app.schemas.follow_up import (
    FollowUpCompleteRequest,
    FollowUpCreate,
    FollowUpRescheduleRequest,
    FollowUpSnoozeRequest,
    FollowUpUpdate,
    FollowUpView,
    InactiveLeadRead,
)
from app.services.notification_service import create_notification, dispatch_notification

logger = logging.getLogger(__name__)

DEFAULT_TIMEZONE = "Asia/Dhaka"
DEFAULT_INACTIVITY_DAYS = 5
DEFAULT_REMINDER_WINDOW_HOURS = 24.0
DEFAULT_SWEEP_INTERVAL_SECONDS = 60.0

ACTIVE_LEAD_STATUSES = (
    LeadStatus.NEW.value,
    LeadStatus.CONTACTED.value,
    LeadStatus.QUALIFIED.value,
)
OPEN_TASK_STATUSES = (FollowUpStatus.PENDING.value, FollowUpStatus.IN_PROGRESS.value)
STALE_DETAIL = "This follow-up was changed by someone else. Reload it and try again."

FOLLOW_UP_LOAD = (
    joinedload(FollowUpTask.lead),
    joinedload(FollowUpTask.contact),
    joinedload(FollowUpTask.deal),
    joinedload(FollowUpTask.assignee),
)

_ACTIVITY_TYPE_MAP = {
    FollowUpType.CALL.value: ActivityType.CALL.value,
    FollowUpType.MEETING.value: ActivityType.MEETING.value,
    FollowUpType.EMAIL.value: ActivityType.EMAIL.value,
    FollowUpType.FOLLOW_UP.value: ActivityType.NOTE.value,
    FollowUpType.TODO.value: ActivityType.NOTE.value,
}


@dataclass(frozen=True)
class ReminderSweepResult:
    due_soon: list[Notification]
    overdue: list[Notification]
    inactive: list[Notification]

    @property
    def total_created(self) -> int:
        return len(self.due_soon) + len(self.overdue) + len(self.inactive)


def _env_float(name: str, default: float) -> float:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        value = float(raw)
    except ValueError:
        return default
    return value if value > 0 else default


def _env_int(name: str, default: int) -> int:
    raw = os.getenv(name)
    if raw is None or not raw.strip():
        return default
    try:
        value = int(raw)
    except ValueError:
        return default
    return value if value > 0 else default


def reminder_window_hours() -> float:
    return _env_float("FOLLOW_UP_REMINDER_WINDOW_HOURS", DEFAULT_REMINDER_WINDOW_HOURS)


def default_inactivity_days() -> int:
    return _env_int("FOLLOW_UP_INACTIVITY_DAYS", DEFAULT_INACTIVITY_DAYS)


def sweep_interval_seconds() -> float:
    return _env_float("FOLLOW_UP_SWEEP_INTERVAL_SECONDS", DEFAULT_SWEEP_INTERVAL_SECONDS)


def _as_aware(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value.astimezone(UTC)


def _resolve_tz(timezone_name: str | None) -> ZoneInfo:
    candidate = (timezone_name or DEFAULT_TIMEZONE).strip() or DEFAULT_TIMEZONE
    try:
        return ZoneInfo(candidate)
    except ZoneInfoNotFoundError:
        return ZoneInfo(DEFAULT_TIMEZONE)


def local_day_bounds(user: User, now: datetime) -> tuple[datetime, datetime]:
    """Return UTC start/end boundaries for the user's local calendar day."""
    tz = _resolve_tz(user.timezone)
    local_now = _as_aware(now).astimezone(tz)
    start_local = local_now.replace(hour=0, minute=0, second=0, microsecond=0)
    start_utc = start_local.astimezone(UTC)
    return start_utc, start_utc + timedelta(days=1)


def classify_follow_up(task: FollowUpTask, *, now: datetime, day_end: datetime) -> str:
    """Return completed / overdue / today / upcoming / no_due_date for a task."""
    if task.status == FollowUpStatus.DONE.value:
        return "completed"
    if task.due_at is None:
        return "no_due_date"
    due = _as_aware(task.due_at)
    current = _as_aware(now)
    if due < current:
        return "overdue"
    if due < _as_aware(day_end):
        return "today"
    return "upcoming"


def _default_remind_at(due_at: datetime) -> datetime:
    return _as_aware(due_at) - timedelta(hours=reminder_window_hours())


def _check_version(task: FollowUpTask, version: int) -> None:
    if task.version != version:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=STALE_DETAIL)


async def _commit_versioned(db: AsyncSession) -> None:
    try:
        await db.commit()
    except StaleDataError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=STALE_DETAIL) from exc


async def _resolve_assignee(
    db: AsyncSession, current_user: User, assigned_to: uuid.UUID | None
) -> User:
    if assigned_to is None or assigned_to == current_user.id:
        return current_user
    if current_user.role == UserRole.SALES_REP:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a manager or admin can assign a follow-up to someone else.",
        )
    stmt = select(User).where(User.id == assigned_to, User.is_active.is_(True))
    clause = visible_users_clause(current_user)
    if clause is not None:
        stmt = stmt.where(clause)
    assignee = (await db.execute(stmt)).scalar_one_or_none()
    if assignee is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignee not found.")
    return assignee


async def _resolve_links(
    db: AsyncSession,
    user: User,
    *,
    lead_id: uuid.UUID | None,
    deal_id: uuid.UUID | None,
    contact_id: uuid.UUID | None,
) -> tuple[uuid.UUID | None, uuid.UUID | None, uuid.UUID | None]:
    resolved_lead_id, resolved_deal_id, resolved_contact_id = lead_id, deal_id, contact_id

    if lead_id is not None:
        lead = (
            await db.execute(scope_to_user(select(Lead), Lead, user).where(Lead.id == lead_id))
        ).scalar_one_or_none()
        if lead is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lead not found.")
        if resolved_contact_id is None:
            resolved_contact_id = lead.contact_id

    if deal_id is not None:
        deal = (
            await db.execute(scope_to_user(select(Deal), Deal, user).where(Deal.id == deal_id))
        ).scalar_one_or_none()
        if deal is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deal not found.")
        if resolved_lead_id is None and deal.lead_id is not None:
            resolved_lead_id = deal.lead_id
        if resolved_contact_id is None:
            resolved_contact_id = deal.contact_id

    if contact_id is not None:
        contact = (
            await db.execute(
                scope_to_user(select(Contact), Contact, user).where(Contact.id == contact_id)
            )
        ).scalar_one_or_none()
        if contact is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contact not found.")
        resolved_contact_id = contact.id

    return resolved_lead_id, resolved_deal_id, resolved_contact_id


async def get_follow_up(db: AsyncSession, user: User, follow_up_id: uuid.UUID) -> FollowUpTask:
    stmt = (
        scope_to_user(select(FollowUpTask), FollowUpTask, user, owner_column="assigned_to")
        .where(FollowUpTask.id == follow_up_id)
        .options(*FOLLOW_UP_LOAD)
        .execution_options(populate_existing=True)
    )
    task = (await db.execute(stmt)).unique().scalar_one_or_none()
    if task is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Follow-up not found.")
    return task


async def create_follow_up(db: AsyncSession, user: User, payload: FollowUpCreate) -> FollowUpTask:
    assignee = await _resolve_assignee(db, user, payload.assigned_to)
    lead_id, deal_id, contact_id = await _resolve_links(
        db,
        user,
        lead_id=payload.lead_id,
        deal_id=payload.deal_id,
        contact_id=payload.contact_id,
    )
    due_at = _as_aware(payload.due_at)
    remind_at = _as_aware(payload.remind_at) if payload.remind_at else _default_remind_at(due_at)
    if remind_at > due_at:
        raise HTTPException(
            status_code=422,
            detail="Reminder cannot be after the due date.",
        )

    task = FollowUpTask(
        type=payload.type.value,
        title=payload.title,
        description=payload.description.strip() if payload.description else None,
        priority=payload.priority.value,
        status=FollowUpStatus.PENDING.value,
        due_at=due_at,
        remind_at=remind_at,
        source=payload.source.value,
        assigned_to=assignee.id,
        team_id=assignee.team_id,
        contact_id=contact_id,
        lead_id=lead_id,
        deal_id=deal_id,
        created_by=user.id,
    )
    db.add(task)
    await db.flush()
    await db.commit()
    return await get_follow_up(db, user, task.id)


async def update_follow_up(
    db: AsyncSession,
    user: User,
    follow_up_id: uuid.UUID,
    payload: FollowUpUpdate,
) -> FollowUpTask:
    task = await get_follow_up(db, user, follow_up_id)
    _check_version(task, payload.version)
    sent = payload.model_fields_set - {"version"}

    if "type" in sent and payload.type is not None:
        task.type = payload.type.value
    if "title" in sent and payload.title is not None:
        task.title = payload.title
    if "description" in sent:
        task.description = payload.description.strip() if payload.description else None
    if "priority" in sent and payload.priority is not None:
        task.priority = payload.priority.value

    if any(field in sent for field in ("lead_id", "deal_id", "contact_id")):
        desired_lead = payload.lead_id if "lead_id" in sent else task.lead_id
        desired_deal = payload.deal_id if "deal_id" in sent else task.deal_id
        desired_contact = payload.contact_id if "contact_id" in sent else task.contact_id
        lead_id, deal_id, contact_id = await _resolve_links(
            db,
            user,
            lead_id=desired_lead,
            deal_id=desired_deal,
            contact_id=desired_contact,
        )
        task.lead_id = lead_id
        task.deal_id = deal_id
        task.contact_id = contact_id

    due_changed = False
    if "due_at" in sent:
        if payload.due_at is None:
            raise HTTPException(
                status_code=422,
                detail="Due date is required.",
            )
        new_due = _as_aware(payload.due_at)
        task.due_at = new_due
        due_changed = True
    if "remind_at" in sent:
        if payload.remind_at is not None:
            new_remind = _as_aware(payload.remind_at)
            if task.due_at is not None and new_remind > _as_aware(task.due_at):
                raise HTTPException(
                    status_code=422,
                    detail="Reminder cannot be after the due date.",
                )
            task.remind_at = new_remind
        else:
            task.remind_at = _default_remind_at(task.due_at) if task.due_at else None
    elif due_changed and task.due_at is not None:
        task.remind_at = _default_remind_at(task.due_at)

    if due_changed or "remind_at" in sent:
        task.reminded_at = None

    await _commit_versioned(db)
    return await get_follow_up(db, user, follow_up_id)


async def delete_follow_up(db: AsyncSession, user: User, follow_up_id: uuid.UUID) -> None:
    task = await get_follow_up(db, user, follow_up_id)
    task.soft_delete()
    await _commit_versioned(db)


async def complete_follow_up(
    db: AsyncSession,
    user: User,
    follow_up_id: uuid.UUID,
    payload: FollowUpCompleteRequest,
) -> FollowUpTask:
    task = await get_follow_up(db, user, follow_up_id)
    _check_version(task, payload.version)
    if task.status == FollowUpStatus.DONE.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This follow-up is already completed.",
        )
    if task.status == FollowUpStatus.CANCELLED.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This follow-up was cancelled.",
        )

    now = utcnow()
    task.status = FollowUpStatus.DONE.value
    task.completed_at = now
    task.snoozed_until = None

    if task.lead_id is not None or task.deal_id is not None or task.contact_id is not None:
        activity = Activity(
            type=_ACTIVITY_TYPE_MAP.get(task.type, ActivityType.NOTE.value),
            direction=ActivityDirection.OUTBOUND.value,
            subject=task.title[:255],
            body=(payload.note.strip() if payload.note else task.description),
            outcome=(payload.outcome or "completed")[:32],
            occurred_at=now,
            contact_id=task.contact_id,
            lead_id=task.lead_id,
            deal_id=task.deal_id,
            task_id=task.id,
            extra_metadata={
                "source": "follow_up",
                "follow_up_id": str(task.id),
                "follow_up_type": task.type,
            },
            created_by=user.id,
        )
        db.add(activity)

        if task.lead_id is not None:
            lead = await db.get(Lead, task.lead_id)
            if lead is not None:
                previous = (
                    _as_aware(lead.last_activity_at) if lead.last_activity_at is not None else None
                )
                if previous is None or now > previous:
                    lead.last_activity_at = now

    await _commit_versioned(db)
    return await get_follow_up(db, user, follow_up_id)


async def reschedule_follow_up(
    db: AsyncSession,
    user: User,
    follow_up_id: uuid.UUID,
    payload: FollowUpRescheduleRequest,
) -> FollowUpTask:
    task = await get_follow_up(db, user, follow_up_id)
    _check_version(task, payload.version)
    if task.status in (FollowUpStatus.DONE.value, FollowUpStatus.CANCELLED.value):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only open follow-ups can be rescheduled.",
        )

    due_at = _as_aware(payload.due_at)
    remind_at = _as_aware(payload.remind_at) if payload.remind_at else _default_remind_at(due_at)
    if remind_at > due_at:
        raise HTTPException(
            status_code=422,
            detail="Reminder cannot be after the due date.",
        )

    task.due_at = due_at
    task.remind_at = remind_at
    task.reminded_at = None
    task.snoozed_until = None

    await _commit_versioned(db)
    return await get_follow_up(db, user, follow_up_id)


async def snooze_follow_up(
    db: AsyncSession,
    user: User,
    follow_up_id: uuid.UUID,
    payload: FollowUpSnoozeRequest,
) -> FollowUpTask:
    task = await get_follow_up(db, user, follow_up_id)
    _check_version(task, payload.version)
    if task.status in (FollowUpStatus.DONE.value, FollowUpStatus.CANCELLED.value):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only open follow-ups can be snoozed.",
        )

    now = utcnow()
    snoozed_until = _as_aware(payload.snoozed_until)
    if snoozed_until <= now:
        raise HTTPException(
            status_code=422,
            detail="Snooze time must be in the future.",
        )
    task.due_at = snoozed_until
    task.snoozed_until = snoozed_until
    task.remind_at = _default_remind_at(snoozed_until)
    task.reminded_at = None
    task.status = FollowUpStatus.PENDING.value

    await _commit_versioned(db)
    return await get_follow_up(db, user, follow_up_id)


async def list_follow_ups(
    db: AsyncSession,
    user: User,
    *,
    view: FollowUpView = FollowUpView.ALL,
    now: datetime | None = None,
) -> list[FollowUpTask]:
    current = _as_aware(now) if now is not None else utcnow()
    _, day_end = local_day_bounds(user, current)

    stmt = (
        scope_to_user(select(FollowUpTask), FollowUpTask, user, owner_column="assigned_to")
        .options(*FOLLOW_UP_LOAD)
        .execution_options(populate_existing=True)
    )
    open_filter = FollowUpTask.status.in_(OPEN_TASK_STATUSES)

    if view == FollowUpView.COMPLETED:
        stmt = stmt.where(FollowUpTask.status == FollowUpStatus.DONE.value).order_by(
            FollowUpTask.completed_at.desc().nulls_last(),
            FollowUpTask.due_at.desc().nulls_last(),
            FollowUpTask.id.desc(),
        )
    elif view == FollowUpView.OVERDUE:
        stmt = stmt.where(
            open_filter,
            FollowUpTask.due_at.is_not(None),
            FollowUpTask.due_at < current,
        ).order_by(FollowUpTask.due_at.asc(), FollowUpTask.id.asc())
    elif view == FollowUpView.TODAY:
        stmt = stmt.where(
            open_filter,
            FollowUpTask.due_at.is_not(None),
            FollowUpTask.due_at >= current,
            FollowUpTask.due_at < day_end,
        ).order_by(FollowUpTask.due_at.asc(), FollowUpTask.id.asc())
    elif view == FollowUpView.UPCOMING:
        stmt = stmt.where(
            open_filter,
            FollowUpTask.due_at.is_not(None),
            FollowUpTask.due_at >= day_end,
        ).order_by(FollowUpTask.due_at.asc(), FollowUpTask.id.asc())
    else:
        stmt = stmt.order_by(
            FollowUpTask.due_at.asc().nulls_last(),
            FollowUpTask.created_at.desc(),
            FollowUpTask.id.desc(),
        )

    return list((await db.execute(stmt)).unique().scalars().all())


async def _count_tasks(db: AsyncSession, user: User, *conditions: Any) -> int:
    stmt = scope_to_user(
        select(func.count()).select_from(FollowUpTask),
        FollowUpTask,
        user,
        owner_column="assigned_to",
    ).where(*conditions)
    return int((await db.execute(stmt)).scalar_one())


async def get_summary(
    db: AsyncSession,
    user: User,
    *,
    threshold_days: int | None = None,
    now: datetime | None = None,
) -> dict[str, int]:
    current = _as_aware(now) if now is not None else utcnow()
    _, day_end = local_day_bounds(user, current)
    open_filter = FollowUpTask.status.in_(OPEN_TASK_STATUSES)
    due_today_filter = (FollowUpTask.due_at >= current, FollowUpTask.due_at < day_end)

    overdue = await _count_tasks(
        db,
        user,
        open_filter,
        FollowUpTask.due_at.is_not(None),
        FollowUpTask.due_at < current,
    )
    due_today = await _count_tasks(
        db, user, open_filter, FollowUpTask.due_at.is_not(None), *due_today_filter
    )
    upcoming = await _count_tasks(
        db,
        user,
        open_filter,
        FollowUpTask.due_at.is_not(None),
        FollowUpTask.due_at >= day_end,
    )
    completed = await _count_tasks(db, user, FollowUpTask.status == FollowUpStatus.DONE.value)
    total_open = await _count_tasks(db, user, open_filter)
    inactive = await find_inactive_leads(db, user, threshold_days=threshold_days, now=current)

    return {
        "overdue": overdue,
        "due_today": due_today,
        "upcoming": upcoming,
        "completed": completed,
        "inactive_leads": len(inactive),
        "total_open": total_open,
    }


async def find_inactive_leads(
    db: AsyncSession,
    user: User,
    *,
    threshold_days: int | None = None,
    now: datetime | None = None,
) -> list[InactiveLeadRead]:
    days = threshold_days or default_inactivity_days()
    current = _as_aware(now) if now is not None else utcnow()
    cutoff = current - timedelta(days=days)

    latest_activity = (
        select(
            Activity.lead_id.label("lead_id"),
            func.max(Activity.occurred_at).label("last_activity"),
        )
        .where(Activity.lead_id.is_not(None))
        .group_by(Activity.lead_id)
        .subquery()
    )
    last_touch = func.coalesce(
        Lead.last_activity_at,
        latest_activity.c.last_activity,
        Lead.created_at,
    )
    stmt = (
        scope_to_user(select(Lead, last_touch.label("last_touch")), Lead, user)
        .outerjoin(latest_activity, latest_activity.c.lead_id == Lead.id)
        .where(
            Lead.status.in_(ACTIVE_LEAD_STATUSES),
            last_touch <= cutoff,
        )
        .options(joinedload(Lead.contact), joinedload(Lead.owner))
        .order_by(last_touch.asc(), Lead.created_at.asc())
        .execution_options(populate_existing=True)
    )
    rows = (await db.execute(stmt)).unique().all()

    leads: list[InactiveLeadRead] = []
    for lead, last_touch_value in rows:
        touch = _as_aware(last_touch_value) if last_touch_value is not None else current
        days_inactive = max(0, int((current - touch).total_seconds() // 86_400))
        leads.append(
            InactiveLeadRead(
                id=lead.id,
                title=lead.title,
                status=lead.status,
                contact_name=lead.contact.full_name if lead.contact is not None else "Unknown",
                owner_id=lead.owner_id,
                owner_name=lead.owner.full_name if lead.owner is not None else None,
                last_activity_at=touch,
                days_inactive=days_inactive,
                score=lead.score,
                score_band=lead.score_band,
                budget_min=lead.budget_min,
                budget_max=lead.budget_max,
                currency=lead.currency,
            )
        )
    return leads


def _linked_label(task: FollowUpTask) -> str:
    if task.lead is not None:
        return task.lead.title
    if task.deal is not None:
        return task.deal.title
    if task.contact is not None:
        return task.contact.full_name
    return "General follow-up"


async def generate_deadline_reminders(
    db: AsyncSession, *, now: datetime | None = None
) -> tuple[list[Notification], list[Notification]]:
    current = _as_aware(now) if now is not None else utcnow()
    window = timedelta(hours=reminder_window_hours())

    stmt = (
        select(FollowUpTask)
        .where(
            FollowUpTask.status.in_(OPEN_TASK_STATUSES),
            FollowUpTask.due_at.is_not(None),
        )
        .options(*FOLLOW_UP_LOAD)
    )
    tasks = list((await db.execute(stmt)).unique().scalars().all())

    due_soon: list[Notification] = []
    overdue: list[Notification] = []

    for task in tasks:
        due_at = _as_aware(task.due_at)  # type: ignore[arg-type]
        label = _linked_label(task)
        if due_at < current:
            notification = await create_notification(
                db,
                recipient_id=task.assigned_to,
                type="task.overdue",
                title=f"Follow-up overdue: {task.title}",
                body=f"{label} — was due {due_at.astimezone(UTC).strftime('%d %b %Y %H:%M')} UTC.",
                link_path="/follow-ups",
                payload={
                    "follow_up_id": str(task.id),
                    "lead_id": str(task.lead_id) if task.lead_id else None,
                    "deal_id": str(task.deal_id) if task.deal_id else None,
                    "due_at": due_at.isoformat(),
                },
                dedupe_key=f"task.overdue:{task.id}:{due_at.isoformat()}",
            )
            if notification is not None:
                overdue.append(notification)
            if task.reminded_at is None:
                task.reminded_at = current
            continue

        if due_at > current + window or task.reminded_at is not None:
            continue
        if task.remind_at is not None and _as_aware(task.remind_at) > current:
            continue
        notification = await create_notification(
            db,
            recipient_id=task.assigned_to,
            type="task.due",
            title=f"Follow-up due soon: {task.title}",
            body=f"{label} — due {due_at.astimezone(UTC).strftime('%d %b %Y %H:%M')} UTC.",
            link_path="/follow-ups",
            payload={
                "follow_up_id": str(task.id),
                "lead_id": str(task.lead_id) if task.lead_id else None,
                "deal_id": str(task.deal_id) if task.deal_id else None,
                "due_at": due_at.isoformat(),
            },
            dedupe_key=f"task.due:{task.id}:{due_at.isoformat()}",
        )
        if notification is not None:
            due_soon.append(notification)
        task.reminded_at = current

    return due_soon, overdue


async def generate_inactive_lead_alerts(
    db: AsyncSession,
    *,
    threshold_days: int | None = None,
    now: datetime | None = None,
) -> list[Notification]:
    days = threshold_days or default_inactivity_days()
    current = _as_aware(now) if now is not None else utcnow()
    cutoff = current - timedelta(days=days)

    latest_activity = (
        select(
            Activity.lead_id.label("lead_id"),
            func.max(Activity.occurred_at).label("last_activity"),
        )
        .where(Activity.lead_id.is_not(None))
        .group_by(Activity.lead_id)
        .subquery()
    )
    last_touch = func.coalesce(
        Lead.last_activity_at,
        latest_activity.c.last_activity,
        Lead.created_at,
    )
    stmt = (
        select(Lead, Contact.full_name.label("contact_name"), last_touch.label("last_touch"))
        .join(Contact, Contact.id == Lead.contact_id)
        .outerjoin(latest_activity, latest_activity.c.lead_id == Lead.id)
        .where(
            Lead.status.in_(ACTIVE_LEAD_STATUSES),
            Lead.owner_id.is_not(None),
            last_touch <= cutoff,
        )
    )
    rows = (await db.execute(stmt)).all()

    created: list[Notification] = []
    for lead, contact_name, last_touch_value in rows:
        touch = _as_aware(last_touch_value) if last_touch_value is not None else current
        inactive_days = max(0, int((current - touch).total_seconds() // 86_400))
        dedupe_key = f"lead.inactive:{lead.id}:{days}:{touch.astimezone(UTC).date().isoformat()}"
        notification = await create_notification(
            db,
            recipient_id=lead.owner_id,
            type="lead.inactive",
            title=f"Lead inactive for {inactive_days} days: {lead.title}"[:200],
            body=f"{contact_name} has no activity for {inactive_days} days.",
            link_path=f"/leads/{lead.id}",
            payload={
                "lead_id": str(lead.id),
                "days_inactive": inactive_days,
                "threshold_days": days,
            },
            dedupe_key=dedupe_key,
        )
        if notification is not None:
            created.append(notification)
    return created


async def run_reminder_sweep(
    db: AsyncSession,
    *,
    threshold_days: int | None = None,
    now: datetime | None = None,
) -> ReminderSweepResult:
    due_soon, overdue = await generate_deadline_reminders(db, now=now)
    inactive = await generate_inactive_lead_alerts(db, threshold_days=threshold_days, now=now)
    await db.flush()
    return ReminderSweepResult(due_soon=due_soon, overdue=overdue, inactive=inactive)


async def reminder_sweep_loop(interval_seconds: float | None = None) -> None:
    """Background loop that runs the reminder sweep periodically."""
    interval = interval_seconds or sweep_interval_seconds()
    while True:
        try:
            async with AsyncSessionLocal() as db:
                result = await run_reminder_sweep(db)
                await db.commit()
                for notification in result.due_soon + result.overdue + result.inactive:
                    await dispatch_notification(db, notification)
        except asyncio.CancelledError:
            raise
        except Exception:  # pragma: no cover - defensive background worker guard
            logger.exception("Follow-up reminder sweep failed")
        await asyncio.sleep(interval)
