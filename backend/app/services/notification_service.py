import uuid
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import func, select, tuple_, update
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.models.mixins import utcnow
from app.models.notification import Notification
from app.models.user import User
from app.realtime.sio import emit_notification
from app.schemas.notification import NotificationRead
from app.services.pagination import decode_cursor, encode_cursor


async def create_notification(
    db: AsyncSession,
    *,
    recipient_id: uuid.UUID,
    type: str,
    title: str,
    body: str | None = None,
    link_path: str | None = None,
    payload: dict[str, Any] | None = None,
    actor_id: uuid.UUID | None = None,
    dedupe_key: str | None = None,
) -> Notification | None:
    """Persist a notification inside the caller's transaction.

    Returns the created Notification, or None if suppressed by `dedupe_key`.
    Call `dispatch_notification` AFTER `db.commit()` to emit over Socket.IO.
    """
    if dedupe_key is not None:
        stmt = (
            pg_insert(Notification)
            .values(
                recipient_id=recipient_id,
                type=type,
                title=title[:200],
                body=body,
                link_path=link_path,
                payload=payload or {},
                actor_id=actor_id,
                dedupe_key=dedupe_key[:120],
            )
            .on_conflict_do_nothing(
                index_elements=["recipient_id", "dedupe_key"],
                index_where=Notification.dedupe_key.is_not(None),
            )
            .returning(Notification.id)
        )
        new_id = (await db.execute(stmt)).scalar_one_or_none()
        if new_id is None:
            return None
        return await db.get(Notification, new_id, options=[joinedload(Notification.actor)])

    notification = Notification(
        recipient_id=recipient_id,
        type=type,
        title=title[:200],
        body=body,
        link_path=link_path,
        payload=payload or {},
        actor_id=actor_id,
    )
    db.add(notification)
    await db.flush()
    return notification


async def dispatch_notification(db: AsyncSession, notification: Notification | None) -> None:
    """Emit a committed notification over Socket.IO. Must be called AFTER `db.commit()`."""
    if notification is None:
        return
    stmt = (
        select(Notification)
        .where(Notification.id == notification.id)
        .options(joinedload(Notification.actor))
    )
    loaded = (await db.execute(stmt)).unique().scalar_one_or_none()
    if loaded is None:
        return
    serialized = NotificationRead.model_validate(loaded).model_dump(mode="json")
    await emit_notification(loaded.recipient_id, serialized)


async def get_unread_count(db: AsyncSession, user: User) -> int:
    stmt = select(func.count()).select_from(Notification).where(
        Notification.recipient_id == user.id,
        Notification.read_at.is_(None),
    )
    return int((await db.execute(stmt)).scalar_one())


async def list_notifications(
    db: AsyncSession,
    user: User,
    *,
    unread_only: bool = False,
    notification_type: str | None = None,
    cursor: str | None = None,
    limit: int = 20,
) -> tuple[list[Notification], str | None, int]:
    stmt = (
        select(Notification)
        .where(Notification.recipient_id == user.id)
        .options(joinedload(Notification.actor))
    )
    if unread_only:
        stmt = stmt.where(Notification.read_at.is_(None))
    if notification_type:
        stmt = stmt.where(Notification.type == notification_type)
    if cursor:
        cursor_dt, cursor_id = decode_cursor(cursor)
        stmt = stmt.where(
            tuple_(Notification.created_at, Notification.id) < tuple_(cursor_dt, cursor_id)
        )
    stmt = stmt.order_by(Notification.created_at.desc(), Notification.id.desc()).limit(limit + 1)

    rows = list((await db.execute(stmt)).unique().scalars().all())
    next_cursor = None
    if len(rows) > limit:
        rows = rows[:limit]
        next_cursor = encode_cursor(rows[-1].created_at, rows[-1].id)

    unread_count = await get_unread_count(db, user)
    return rows, next_cursor, unread_count


async def mark_as_read(db: AsyncSession, user: User, notification_id: uuid.UUID) -> Notification:
    stmt = (
        select(Notification)
        .where(Notification.id == notification_id, Notification.recipient_id == user.id)
        .options(joinedload(Notification.actor))
    )
    notification = (await db.execute(stmt)).unique().scalar_one_or_none()
    if notification is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    if notification.read_at is None:
        notification.read_at = utcnow()
        await db.commit()
        refreshed = (
            await db.execute(
                select(Notification)
                .where(Notification.id == notification_id, Notification.recipient_id == user.id)
                .options(joinedload(Notification.actor))
            )
        ).unique().scalar_one_or_none()
        if refreshed is not None:
            return refreshed
    return notification


async def mark_all_as_read(db: AsyncSession, user: User) -> int:
    stmt = (
        update(Notification)
        .where(Notification.recipient_id == user.id, Notification.read_at.is_(None))
        .values(read_at=utcnow())
    )
    result = await db.execute(stmt)
    await db.commit()
    return int(result.rowcount or 0)


async def delete_notification(db: AsyncSession, user: User, notification_id: uuid.UUID) -> None:
    notification = (
        await db.execute(
            select(Notification).where(
                Notification.id == notification_id,
                Notification.recipient_id == user.id,
            )
        )
    ).scalar_one_or_none()
    if notification is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notification not found.")
    await db.delete(notification)
    await db.commit()
