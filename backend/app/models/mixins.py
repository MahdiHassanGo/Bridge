"""Reusable column mixins shared by all Bridge ORM models.

Usage:
    class Lead(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, VersionMixin, Base):
        __tablename__ = "leads"
        ...
"""

import uuid
from datetime import UTC, datetime
from typing import Any

from sqlalchemy import DateTime, Integer, Uuid, event, func, text
from sqlalchemy.orm import (
    Mapped,
    ORMExecuteState,
    Session,
    declared_attr,
    mapped_column,
    with_loader_criteria,
)

from app.core.ids import uuid7


def utcnow() -> datetime:
    return datetime.now(UTC)


class UUIDPrimaryKeyMixin:
    """UUIDv7 primary key, generated in Python (known before flush) with a DB-side fallback."""

    id: Mapped[uuid.UUID] = mapped_column(
        Uuid(as_uuid=True),
        primary_key=True,
        default=uuid7,
        sort_order=-100,
        server_default=text("uuidv7()"),
    )


class TimestampMixin:
    """`created_at` / `updated_at` in UTC.

    Python-side values keep attributes loaded after flush (no async lazy-load surprises);
    server defaults cover raw SQL and bulk inserts.
    """

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        server_default=func.now(),
        nullable=False,
        sort_order=100,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        onupdate=utcnow,
        server_default=func.now(),
        nullable=False,
        sort_order=101,
    )


class SoftDeleteMixin:
    """Soft delete via `deleted_at`.

    Soft-deleted rows are hidden from every ORM SELECT automatically. To include them, use:
        await db.execute(select(Lead).execution_options(include_deleted=True))
    Unique indexes on soft-deletable tables must be partial: `WHERE deleted_at IS NULL`.
    """

    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, sort_order=102
    )

    @property
    def is_deleted(self) -> bool:
        return self.deleted_at is not None

    def soft_delete(self) -> None:
        self.deleted_at = utcnow()

    def restore(self) -> None:
        self.deleted_at = None


class VersionMixin:
    """Optimistic locking. A stale UPDATE raises `sqlalchemy.orm.exc.StaleDataError` (map to 409).

    Use on records edited concurrently (leads, deals, quotations, tasks).
    """

    version: Mapped[int] = mapped_column(
        Integer, nullable=False, server_default=text("1"), sort_order=99
    )

    @declared_attr.directive
    def __mapper_args__(cls) -> dict[str, Any]:
        return {"version_id_col": cls.version}


@event.listens_for(Session, "do_orm_execute")
def _exclude_soft_deleted(state: ORMExecuteState) -> None:
    if (
        state.is_select
        and not state.is_column_load
        and not state.is_relationship_load
        and not state.execution_options.get("include_deleted", False)
    ):
        state.statement = state.statement.options(
            with_loader_criteria(
                SoftDeleteMixin,
                lambda cls: cls.deleted_at.is_(None),
                include_aliases=True,
            )
        )
