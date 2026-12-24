import uuid
from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Index, String, Text, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import SoftDeleteMixin, TimestampMixin, UUIDPrimaryKeyMixin, VersionMixin

if TYPE_CHECKING:
    from app.models.contact import Contact
    from app.models.deal import Deal
    from app.models.lead import Lead
    from app.models.user import User


class FollowUpType(StrEnum):
    CALL = "call"
    MEETING = "meeting"
    EMAIL = "email"
    FOLLOW_UP = "follow_up"
    TODO = "todo"


class FollowUpPriority(StrEnum):
    LOW = "low"
    NORMAL = "normal"
    HIGH = "high"
    URGENT = "urgent"


class FollowUpStatus(StrEnum):
    PENDING = "pending"
    IN_PROGRESS = "in_progress"
    DONE = "done"
    CANCELLED = "cancelled"


class FollowUpSource(StrEnum):
    MANUAL = "manual"
    AUTOMATION = "automation"
    AI_PLAN = "ai_plan"
    CHAT_TO_LEAD = "chat_to_lead"


class FollowUpTask(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, VersionMixin, Base):
    """Scheduled follow-up / task with deadline reminders (Feature 6).

    Mapped to the `tasks` table from docs/DATABASE_DESIGN.md so existing
    Activity.task_id and DailyPlanItem.task_id placeholders can link to it.
    """

    __tablename__ = "tasks"
    __table_args__ = (
        CheckConstraint(
            "type IN ('call','meeting','email','follow_up','todo')",
            name="type",
        ),
        CheckConstraint(
            "priority IN ('low','normal','high','urgent')",
            name="priority",
        ),
        CheckConstraint(
            "status IN ('pending','in_progress','done','cancelled')",
            name="status",
        ),
        CheckConstraint(
            "source IN ('manual','automation','ai_plan','chat_to_lead')",
            name="source",
        ),
        Index(
            "ix_tasks_my_open",
            "assigned_to",
            "due_at",
            postgresql_where=text("status IN ('pending','in_progress') AND deleted_at IS NULL"),
        ),
        Index(
            "ix_tasks_team_open",
            "team_id",
            "due_at",
            postgresql_where=text("status IN ('pending','in_progress') AND deleted_at IS NULL"),
        ),
        Index(
            "ix_tasks_reminders",
            "remind_at",
            postgresql_where=text(
                "reminded_at IS NULL AND status = 'pending' AND deleted_at IS NULL"
            ),
        ),
        Index(
            "ix_tasks_lead",
            "lead_id",
            postgresql_where=text("lead_id IS NOT NULL"),
        ),
        Index(
            "ix_tasks_deal",
            "deal_id",
            postgresql_where=text("deal_id IS NOT NULL"),
        ),
    )

    type: Mapped[str] = mapped_column(
        String(16),
        default=FollowUpType.FOLLOW_UP.value,
        server_default=FollowUpType.FOLLOW_UP.value,
        nullable=False,
    )
    title: Mapped[str] = mapped_column(String(255), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    priority: Mapped[str] = mapped_column(
        String(8),
        default=FollowUpPriority.NORMAL.value,
        server_default=FollowUpPriority.NORMAL.value,
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(12),
        default=FollowUpStatus.PENDING.value,
        server_default=FollowUpStatus.PENDING.value,
        nullable=False,
    )
    due_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    remind_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    reminded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    snoozed_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    recurrence_rule: Mapped[str | None] = mapped_column(String(255))
    parent_task_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("tasks.id", ondelete="SET NULL")
    )
    source: Mapped[str] = mapped_column(
        String(16),
        default=FollowUpSource.MANUAL.value,
        server_default=FollowUpSource.MANUAL.value,
        nullable=False,
    )
    assigned_to: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    team_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("teams.id", ondelete="SET NULL"))
    contact_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("contacts.id", ondelete="CASCADE")
    )
    lead_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("leads.id", ondelete="CASCADE"))
    deal_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("deals.id", ondelete="CASCADE"))
    completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )

    lead: Mapped["Lead | None"] = relationship(lazy="raise")
    contact: Mapped["Contact | None"] = relationship(lazy="raise")
    deal: Mapped["Deal | None"] = relationship(lazy="raise")
    assignee: Mapped["User"] = relationship(foreign_keys=[assigned_to], lazy="raise")
