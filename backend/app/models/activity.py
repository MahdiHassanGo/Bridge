import uuid
from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import SoftDeleteMixin, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.contact import Contact
    from app.models.lead import Lead
    from app.models.user import User


class ActivityType(StrEnum):
    CALL = "call"
    MEETING = "meeting"
    EMAIL = "email"
    SMS = "sms"
    WHATSAPP = "whatsapp"
    MESSENGER = "messenger"
    NOTE = "note"
    SYSTEM = "system"


class ActivityDirection(StrEnum):
    INBOUND = "inbound"
    OUTBOUND = "outbound"


class Activity(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    """Unified customer communication timeline entry (Feature 7)."""

    __tablename__ = "activities"
    __table_args__ = (
        CheckConstraint(
            "type IN ('call','meeting','email','sms','whatsapp','messenger','note','system')",
            name="type",
        ),
        CheckConstraint(
            "direction IS NULL OR direction IN ('inbound','outbound')",
            name="direction",
        ),
        CheckConstraint(
            "duration_seconds IS NULL OR duration_seconds >= 0",
            name="duration_non_negative",
        ),
        CheckConstraint(
            "num_nonnulls(contact_id, lead_id, deal_id) >= 1",
            name="has_parent",
        ),
        Index(
            "ix_activities_lead",
            "lead_id",
            text("occurred_at DESC"),
            postgresql_where=text("lead_id IS NOT NULL AND deleted_at IS NULL"),
        ),
        Index(
            "ix_activities_deal",
            "deal_id",
            text("occurred_at DESC"),
            postgresql_where=text("deal_id IS NOT NULL AND deleted_at IS NULL"),
        ),
        Index(
            "ix_activities_contact",
            "contact_id",
            text("occurred_at DESC"),
            postgresql_where=text("contact_id IS NOT NULL AND deleted_at IS NULL"),
        ),
        Index(
            "ix_activities_user",
            "created_by",
            text("occurred_at DESC"),
        ),
        Index(
            "brin_activities_occurred",
            "occurred_at",
            postgresql_using="brin",
        ),
    )

    type: Mapped[str] = mapped_column(String(16), nullable=False)
    direction: Mapped[str | None] = mapped_column(String(8))
    subject: Mapped[str | None] = mapped_column(String(255))
    body: Mapped[str | None] = mapped_column(Text)
    outcome: Mapped[str | None] = mapped_column(String(32))
    duration_seconds: Mapped[int | None] = mapped_column(Integer)
    occurred_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)

    contact_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("contacts.id", ondelete="CASCADE")
    )
    lead_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("leads.id", ondelete="CASCADE"))
    # The FK to tasks is added by its own migration.
    deal_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("deals.id", ondelete="CASCADE"))
    task_id: Mapped[uuid.UUID | None] = mapped_column()
    conversation_import_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("conversation_imports.id", ondelete="SET NULL")
    )

    # Column is named `metadata` in Postgres; Python attribute avoids SQLAlchemy Base.metadata.
    extra_metadata: Mapped[dict[str, Any]] = mapped_column(
        "metadata",
        JSONB,
        default=dict,
        server_default=text("'{}'::jsonb"),
        nullable=False,
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )

    contact: Mapped["Contact | None"] = relationship(lazy="raise")
    lead: Mapped["Lead | None"] = relationship(lazy="raise")
    author: Mapped["User | None"] = relationship(foreign_keys=[created_by], lazy="raise")
