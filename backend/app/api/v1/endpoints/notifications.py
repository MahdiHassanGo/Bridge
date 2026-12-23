import uuid
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.core.deps import CurrentUser, DbSession
from app.schemas.notification import (
    MarkAllReadResponse,
    NotificationListResponse,
    NotificationRead,
    UnreadCountResponse,
)
from app.services import notification_service

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get(
    "",
    response_model=NotificationListResponse,
    summary="List the caller's notifications (newest first, keyset paginated)",
)
async def read_notifications(
    current_user: CurrentUser,
    db: DbSession,
    unread_only: bool = False,
    notification_type: Annotated[str | None, Query(alias="type", max_length=40)] = None,
    cursor: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> NotificationListResponse:
    items, next_cursor, unread_count = await notification_service.list_notifications(
        db,
        current_user,
        unread_only=unread_only,
        notification_type=notification_type,
        cursor=cursor,
        limit=limit,
    )
    return NotificationListResponse(
        items=[NotificationRead.model_validate(item) for item in items],
        next_cursor=next_cursor,
        unread_count=unread_count,
    )


@router.get(
    "/unread-count",
    response_model=UnreadCountResponse,
    summary="Return the caller's unread notification count",
)
async def read_unread_count(
    current_user: CurrentUser,
    db: DbSession,
) -> UnreadCountResponse:
    count = await notification_service.get_unread_count(db, current_user)
    return UnreadCountResponse(unread_count=count)


@router.post(
    "/read-all",
    response_model=MarkAllReadResponse,
    summary="Mark all of the caller's notifications as read",
)
async def mark_all_notifications_read(
    current_user: CurrentUser,
    db: DbSession,
) -> MarkAllReadResponse:
    updated_count = await notification_service.mark_all_as_read(db, current_user)
    return MarkAllReadResponse(updated_count=updated_count)


@router.post(
    "/{notification_id}/read",
    response_model=NotificationRead,
    summary="Mark one notification as read",
)
async def mark_notification_read(
    notification_id: uuid.UUID,
    current_user: CurrentUser,
    db: DbSession,
) -> NotificationRead:
    notification = await notification_service.mark_as_read(db, current_user, notification_id)
    return NotificationRead.model_validate(notification)


@router.delete(
    "/{notification_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete one notification",
)
async def delete_notification(
    notification_id: uuid.UUID,
    current_user: CurrentUser,
    db: DbSession,
) -> None:
    await notification_service.delete_notification(db, current_user, notification_id)
