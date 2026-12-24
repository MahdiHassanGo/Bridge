import uuid
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.core.deps import CurrentUser, DbSession
from app.models.follow_up import FollowUpTask
from app.schemas.follow_up import (
    FollowUpCompleteRequest,
    FollowUpCreate,
    FollowUpListResponse,
    FollowUpRead,
    FollowUpRescheduleRequest,
    FollowUpSnoozeRequest,
    FollowUpSummary,
    FollowUpUpdate,
    FollowUpView,
    InactiveLeadListResponse,
    ReminderRunResponse,
)
from app.services import follow_up_engine
from app.services.notification_service import dispatch_notification

router = APIRouter(prefix="/follow-ups", tags=["Follow-ups"])


def _read(task: FollowUpTask) -> FollowUpRead:
    return FollowUpRead.model_validate(task)


@router.get(
    "",
    response_model=FollowUpListResponse,
    summary="List follow-ups scoped to the caller, optionally filtered by due window",
)
async def read_follow_ups(
    current_user: CurrentUser,
    db: DbSession,
    view: FollowUpView = FollowUpView.ALL,
) -> FollowUpListResponse:
    tasks = await follow_up_engine.list_follow_ups(db, current_user, view=view)
    return FollowUpListResponse(
        items=[_read(task) for task in tasks],
        total=len(tasks),
        view=view,
    )


@router.get(
    "/summary",
    response_model=FollowUpSummary,
    summary="Counts for overdue, due today, upcoming, completed and inactive leads",
)
async def read_follow_up_summary(
    current_user: CurrentUser,
    db: DbSession,
    threshold_days: Annotated[int | None, Query(ge=1, le=60)] = None,
) -> FollowUpSummary:
    summary = await follow_up_engine.get_summary(db, current_user, threshold_days=threshold_days)
    return FollowUpSummary(**summary)


@router.get(
    "/inactive-leads",
    response_model=InactiveLeadListResponse,
    summary="Active-stage leads with no recent activity",
)
async def read_inactive_leads(
    current_user: CurrentUser,
    db: DbSession,
    threshold_days: Annotated[int | None, Query(ge=1, le=60)] = None,
) -> InactiveLeadListResponse:
    days = threshold_days or follow_up_engine.default_inactivity_days()
    leads = await follow_up_engine.find_inactive_leads(db, current_user, threshold_days=days)
    return InactiveLeadListResponse(items=leads, total=len(leads), threshold_days=days)


@router.post(
    "/reminders/run",
    response_model=ReminderRunResponse,
    summary="Run deadline reminders and inactive-lead alerts immediately",
)
async def run_follow_up_reminders(
    current_user: CurrentUser,
    db: DbSession,
    threshold_days: Annotated[int | None, Query(ge=1, le=60)] = None,
) -> ReminderRunResponse:
    result = await follow_up_engine.run_reminder_sweep(db, threshold_days=threshold_days)
    await db.commit()
    for notification in result.due_soon + result.overdue + result.inactive:
        await dispatch_notification(db, notification)
    return ReminderRunResponse(
        due_soon_created=len(result.due_soon),
        overdue_created=len(result.overdue),
        inactive_alerts_created=len(result.inactive),
        total_created=result.total_created,
    )


@router.post(
    "",
    response_model=FollowUpRead,
    status_code=status.HTTP_201_CREATED,
    summary="Schedule a follow-up call, meeting, email or task",
)
async def create_follow_up(
    payload: FollowUpCreate, current_user: CurrentUser, db: DbSession
) -> FollowUpRead:
    task = await follow_up_engine.create_follow_up(db, current_user, payload)
    return _read(task)


@router.get(
    "/{follow_up_id}",
    response_model=FollowUpRead,
    summary="Get one follow-up",
)
async def read_follow_up(
    follow_up_id: uuid.UUID, current_user: CurrentUser, db: DbSession
) -> FollowUpRead:
    task = await follow_up_engine.get_follow_up(db, current_user, follow_up_id)
    return _read(task)


@router.patch(
    "/{follow_up_id}",
    response_model=FollowUpRead,
    summary="Update a follow-up. Returns 409 when the version is stale",
)
async def update_follow_up(
    follow_up_id: uuid.UUID,
    payload: FollowUpUpdate,
    current_user: CurrentUser,
    db: DbSession,
) -> FollowUpRead:
    task = await follow_up_engine.update_follow_up(db, current_user, follow_up_id, payload)
    return _read(task)


@router.delete(
    "/{follow_up_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Soft delete a follow-up",
)
async def delete_follow_up(
    follow_up_id: uuid.UUID, current_user: CurrentUser, db: DbSession
) -> None:
    await follow_up_engine.delete_follow_up(db, current_user, follow_up_id)


@router.post(
    "/{follow_up_id}/complete",
    response_model=FollowUpRead,
    summary="Mark a follow-up done and log the interaction in communication history",
)
async def complete_follow_up(
    follow_up_id: uuid.UUID,
    payload: FollowUpCompleteRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> FollowUpRead:
    task = await follow_up_engine.complete_follow_up(db, current_user, follow_up_id, payload)
    return _read(task)


@router.post(
    "/{follow_up_id}/reschedule",
    response_model=FollowUpRead,
    summary="Move a follow-up to a new due time and reset its reminder",
)
async def reschedule_follow_up(
    follow_up_id: uuid.UUID,
    payload: FollowUpRescheduleRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> FollowUpRead:
    task = await follow_up_engine.reschedule_follow_up(db, current_user, follow_up_id, payload)
    return _read(task)


@router.post(
    "/{follow_up_id}/snooze",
    response_model=FollowUpRead,
    summary="Snooze a follow-up until a later time",
)
async def snooze_follow_up(
    follow_up_id: uuid.UUID,
    payload: FollowUpSnoozeRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> FollowUpRead:
    task = await follow_up_engine.snooze_follow_up(db, current_user, follow_up_id, payload)
    return _read(task)
