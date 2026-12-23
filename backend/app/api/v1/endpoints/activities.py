import uuid
from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.core.deps import CurrentUser, DbSession
from app.models.activity import ActivityDirection, ActivityType
from app.schemas.activity import (
    ActivityCreate,
    ActivityListResponse,
    ActivityRead,
    ActivitySummaryResponse,
    ActivityUpdate,
)
from app.services import activity_service

router = APIRouter(prefix="/activities", tags=["Communications"])


@router.get(
    "/summary",
    response_model=ActivitySummaryResponse,
    summary="Communication volume summary scoped by caller role",
)
async def read_activity_summary(
    current_user: CurrentUser,
    db: DbSession,
    lead_id: uuid.UUID | None = None,
    contact_id: uuid.UUID | None = None,
) -> ActivitySummaryResponse:
    return await activity_service.get_activity_summary(
        db, current_user, lead_id=lead_id, contact_id=contact_id
    )


@router.post(
    "",
    response_model=ActivityRead,
    status_code=status.HTTP_201_CREATED,
    summary="Log a call, meeting, email, message, or internal note",
)
async def create_activity(
    payload: ActivityCreate, current_user: CurrentUser, db: DbSession
) -> ActivityRead:
    activity = await activity_service.create_activity(db, current_user, payload)
    return ActivityRead.model_validate(activity)


@router.get(
    "",
    response_model=ActivityListResponse,
    summary="List communication timeline entries scoped by caller role",
)
async def read_activities(
    current_user: CurrentUser,
    db: DbSession,
    lead_id: uuid.UUID | None = None,
    contact_id: uuid.UUID | None = None,
    deal_id: uuid.UUID | None = None,
    activity_type: Annotated[ActivityType | None, Query(alias="type")] = None,
    direction: ActivityDirection | None = None,
    q: Annotated[str | None, Query(max_length=100, description="Search text")] = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
    cursor: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> ActivityListResponse:
    items, next_cursor = await activity_service.list_activities(
        db,
        current_user,
        lead_id=lead_id,
        contact_id=contact_id,
        deal_id=deal_id,
        activity_type=activity_type,
        direction=direction,
        q=q,
        date_from=date_from,
        date_to=date_to,
        cursor=cursor,
        limit=limit,
    )
    return ActivityListResponse(
        items=[ActivityRead.model_validate(item) for item in items],
        next_cursor=next_cursor,
    )


@router.get(
    "/{activity_id}",
    response_model=ActivityRead,
    summary="Get one communication activity",
)
async def read_activity(
    activity_id: uuid.UUID, current_user: CurrentUser, db: DbSession
) -> ActivityRead:
    activity = await activity_service.get_activity(db, current_user, activity_id)
    return ActivityRead.model_validate(activity)


@router.patch(
    "/{activity_id}",
    response_model=ActivityRead,
    summary="Update a communication activity",
)
async def update_activity(
    activity_id: uuid.UUID, payload: ActivityUpdate, current_user: CurrentUser, db: DbSession
) -> ActivityRead:
    activity = await activity_service.update_activity(db, current_user, activity_id, payload)
    return ActivityRead.model_validate(activity)


@router.delete(
    "/{activity_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Soft delete a communication activity",
)
async def delete_activity(
    activity_id: uuid.UUID, current_user: CurrentUser, db: DbSession
) -> None:
    await activity_service.delete_activity(db, current_user, activity_id)
