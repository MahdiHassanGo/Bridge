import uuid
from datetime import date, datetime
from enum import StrEnum
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import UUIDPrimaryKeyMixin, utcnow

if TYPE_CHECKING:
    from app.models.conversation_import import ConversationImport
    from app.models.deal import Deal
    from app.models.lead import Lead
    from app.models.user import User


class PlanStatus(StrEnum):
    GENERATING = "generating"
    READY = "ready"
    FAILED = "failed"


class PlanEngine(StrEnum):
    GEMINI = "gemini"
    OPENROUTER = "openrouter"
    RULES = "rules"


class PlanActionType(StrEnum):
    CALL = "call"
    EMAIL = "email"
    WHATSAPP = "whatsapp"
    MEETING = "meeting"
    FOLLOW_UP = "follow_up"
    REVIEW = "review"


class PlanPriorityBand(StrEnum):
    URGENT = "urgent"
    HIGH = "high"
    MEDIUM = "medium"


class PlanItemStatus(StrEnum):
    PENDING = "pending"
    DONE = "done"
    SNOOZED = "snoozed"
    DISMISSED = "dismissed"


class DailyPlan(UUIDPrimaryKeyMixin, Base):
    """Personalized daily action plan for one employee and one local date (Feature 5)."""

    __tablename__ = "daily_plans"
    __table_args__ = (
        UniqueConstraint("user_id", "plan_date", name="uq_daily_plans_user_date"),
        CheckConstraint("status IN ('generating','ready','failed')", name="status"),
        CheckConstraint("engine IN ('gemini','openrouter','rules')", name="engine"),
    )

    user_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    plan_date: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(
        String(12),
        default=PlanStatus.READY.value,
        server_default=PlanStatus.READY.value,
        nullable=False,
    )
    engine: Mapped[str] = mapped_column(
        String(16),
        default=PlanEngine.RULES.value,
        server_default=PlanEngine.RULES.value,
        nullable=False,
    )
    fallback_reason: Mapped[str | None] = mapped_column(String(40))
    summary: Mapped[str | None] = mapped_column(String(400))
    generated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=utcnow,
        server_default=func.now(),
        nullable=False,
    )

    user: Mapped["User"] = relationship(lazy="raise")
    items: Mapped[list["DailyPlanItem"]] = relationship(
        back_populates="plan",
        cascade="all, delete-orphan",
        order_by="DailyPlanItem.rank",
        lazy="raise",
    )


class DailyPlanItem(UUIDPrimaryKeyMixin, Base):
    """Single prioritized checklist item inside a DailyPlan."""

    __tablename__ = "daily_plan_items"
    __table_args__ = (
        UniqueConstraint("plan_id", "rank", name="uq_daily_plan_items_plan_rank"),
        CheckConstraint("priority_band IN ('urgent','high','medium')", name="priority_band"),
        CheckConstraint("priority_score BETWEEN 0 AND 100", name="priority_score"),
        CheckConstraint(
            "action_type IN ('call','email','whatsapp','meeting','follow_up','review')",
            name="action_type",
        ),
        CheckConstraint(
            "status IN ('pending','done','snoozed','dismissed')",
            name="status",
        ),
        CheckConstraint("feedback IS NULL OR feedback IN (-1, 1)", name="feedback"),
        CheckConstraint(
            "estimated_minutes IS NULL OR estimated_minutes BETWEEN 1 AND 240",
            name="estimated_minutes",
        ),
        Index("ix_plan_items_plan_status", "plan_id", "status", "rank"),
        Index(
            "ix_plan_items_feedback",
            "action_type",
            "feedback",
            postgresql_where=text("feedback IS NOT NULL"),
        ),
        Index("ix_plan_items_lead", "lead_id", postgresql_where=text("lead_id IS NOT NULL")),
        Index("ix_plan_items_deal", "deal_id", postgresql_where=text("deal_id IS NOT NULL")),
    )

    plan_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("daily_plans.id", ondelete="CASCADE"), nullable=False
    )
    rank: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    priority_band: Mapped[str] = mapped_column(String(8), nullable=False)
    priority_score: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    action_type: Mapped[str] = mapped_column(String(16), nullable=False)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    rationale: Mapped[str] = mapped_column(Text, nullable=False)
    drafted_message: Mapped[str | None] = mapped_column(Text)
    estimated_minutes: Mapped[int | None] = mapped_column(SmallInteger)
    signal_kind: Mapped[str] = mapped_column(String(32), nullable=False)

    lead_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("leads.id", ondelete="CASCADE"))
    deal_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("deals.id", ondelete="CASCADE"))
    conversation_import_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("conversation_imports.id", ondelete="CASCADE")
    )
    # FK to tasks will be added when Feature 6 (Follow-Up Engine) lands.
    task_id: Mapped[uuid.UUID | None] = mapped_column()

    status: Mapped[str] = mapped_column(
        String(12),
        default=PlanItemStatus.PENDING.value,
        server_default=PlanItemStatus.PENDING.value,
        nullable=False,
    )
    snoozed_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    feedback: Mapped[int | None] = mapped_column(SmallInteger)
    feedback_note: Mapped[str | None] = mapped_column(Text)
    acted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    plan: Mapped["DailyPlan"] = relationship(back_populates="items", lazy="raise")
    lead: Mapped["Lead | None"] = relationship(lazy="raise")
    deal: Mapped["Deal | None"] = relationship(lazy="raise")
    conversation_import: Mapped["ConversationImport | None"] = relationship(lazy="raise")
