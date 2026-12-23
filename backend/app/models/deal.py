import uuid
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Numeric,
    SmallInteger,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.core.database import Base
from app.models.mixins import SoftDeleteMixin, TimestampMixin, UUIDPrimaryKeyMixin, VersionMixin


class Pipeline(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    __tablename__ = "pipelines"
    __table_args__ = (
        Index(
            "uq_pipelines_single_default",
            "is_default",
            unique=True,
            postgresql_where=text("is_default AND deleted_at IS NULL"),
        ),
    )
    name: Mapped[str] = mapped_column(String(100))
    is_default: Mapped[bool] = mapped_column(server_default=text("false"))


class PipelineStage(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "pipeline_stages"
    __table_args__ = (
        UniqueConstraint("pipeline_id", "position", deferrable=True, initially="DEFERRED"),
        CheckConstraint("stage_type IN ('open','won','lost')", name="type"),
        CheckConstraint("win_probability BETWEEN 0 AND 100", name="probability"),
    )
    pipeline_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("pipelines.id", ondelete="CASCADE"))
    name: Mapped[str] = mapped_column(String(80))
    position: Mapped[int] = mapped_column(SmallInteger)
    stage_type: Mapped[str] = mapped_column(String(8), server_default="open")
    win_probability: Mapped[int | None] = mapped_column(SmallInteger)
    rotting_days: Mapped[int | None] = mapped_column(SmallInteger)
    color: Mapped[str | None] = mapped_column(String(9))
    is_archived: Mapped[bool] = mapped_column(server_default=text("false"))


class LostReason(Base):
    __tablename__ = "lost_reasons"
    id: Mapped[int] = mapped_column(SmallInteger, Identity(always=True), primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True)
    label: Mapped[str] = mapped_column(String(80))
    is_active: Mapped[bool] = mapped_column(server_default=text("true"))


class Deal(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, VersionMixin, Base):
    __tablename__ = "deals"
    __table_args__ = (
        CheckConstraint("status IN ('open','won','lost')", name="status"),
        CheckConstraint("amount >= 0", name="amount"),
        CheckConstraint("closed_at IS NULL OR closed_at >= created_at", name="chronology"),
        CheckConstraint("(status = 'open') = (closed_at IS NULL)", name="closed"),
        CheckConstraint("status <> 'lost' OR lost_reason_id IS NOT NULL", name="reason"),
        CheckConstraint(
            "status = 'lost' OR (lost_reason_id IS NULL AND lost_competitor IS NULL "
            "AND lost_note IS NULL)",
            name="metadata",
        ),
        Index(
            "uq_deals_lead",
            "lead_id",
            unique=True,
            postgresql_where=text("lead_id IS NOT NULL AND deleted_at IS NULL"),
        ),
        Index(
            "ix_deals_board",
            "pipeline_id",
            "stage_id",
            "kanban_position",
            postgresql_where=text("deleted_at IS NULL AND status='open'"),
        ),
        Index(
            "ix_deals_owner_status",
            "owner_id",
            "status",
            postgresql_where=text("deleted_at IS NULL"),
        ),
        Index(
            "ix_deals_team_status",
            "team_id",
            "status",
            "closed_at",
            postgresql_where=text("deleted_at IS NULL"),
        ),
        Index(
            "ix_deals_closed", "closed_at", "status", postgresql_where=text("closed_at IS NOT NULL")
        ),
        Index(
            "ix_deals_lost_reason",
            "lost_reason_id",
            "closed_at",
            postgresql_where=text("status='lost'"),
        ),
        Index("ix_deals_contact", "contact_id"),
    )
    lead_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("leads.id", ondelete="SET NULL"))
    contact_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("contacts.id", ondelete="RESTRICT"))
    company_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("companies.id", ondelete="SET NULL")
    )
    pipeline_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("pipelines.id", ondelete="RESTRICT"))
    stage_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("pipeline_stages.id", ondelete="RESTRICT")
    )
    owner_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    team_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("teams.id", ondelete="SET NULL"))
    title: Mapped[str] = mapped_column(String(200))
    amount: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    currency: Mapped[str] = mapped_column(String(3), server_default="BDT")
    expected_close_date: Mapped[date | None]
    status: Mapped[str] = mapped_column(String(8), server_default="open")
    kanban_position: Mapped[float]
    stage_entered_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now()
    )
    closed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    lost_reason_id: Mapped[int | None] = mapped_column(ForeignKey("lost_reasons.id"))
    lost_competitor: Mapped[str | None] = mapped_column(String(120))
    lost_note: Mapped[str | None]
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )


class DealStageHistory(UUIDPrimaryKeyMixin, Base):
    __tablename__ = "deal_stage_history"
    __table_args__ = (
        Index("ix_dsh_deal", "deal_id", "changed_at"),
        Index("ix_dsh_to_stage", "to_stage_id", "changed_at"),
    )
    deal_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("deals.id", ondelete="CASCADE"))
    from_stage_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("pipeline_stages.id"))
    to_stage_id: Mapped[uuid.UUID] = mapped_column(ForeignKey("pipeline_stages.id"))
    changed_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )
    seconds_in_prev_stage: Mapped[int | None]
    changed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
