import uuid
from datetime import datetime
from decimal import Decimal
from enum import StrEnum
from typing import TYPE_CHECKING, Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Identity,
    Index,
    Numeric,
    SmallInteger,
    String,
    Text,
    text,
)
from sqlalchemy.dialects.postgresql import ARRAY, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import SoftDeleteMixin, TimestampMixin, UUIDPrimaryKeyMixin, VersionMixin

if TYPE_CHECKING:
    from app.models.company import Company
    from app.models.contact import Contact
    from app.models.user import User


class LeadStatus(StrEnum):
    NEW = "new"
    CONTACTED = "contacted"
    QUALIFIED = "qualified"
    UNQUALIFIED = "unqualified"
    CONVERTED = "converted"


class LeadSource(Base):
    """Admin-editable lookup of where leads come from (WhatsApp, referral, walk-in ...)."""

    __tablename__ = "lead_sources"

    id: Mapped[int] = mapped_column(SmallInteger, Identity(always=True), primary_key=True)
    code: Mapped[str] = mapped_column(String(40), nullable=False, unique=True)
    label: Mapped[str] = mapped_column(String(80), nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=text("true"), nullable=False
    )


class Lead(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, VersionMixin, Base):
    """A sales opportunity for one contact, assigned to one sales representative."""

    __tablename__ = "leads"
    __table_args__ = (
        CheckConstraint(
            "status IN ('new','contacted','qualified','unqualified','converted')", name="status"
        ),
        CheckConstraint("score BETWEEN 0 AND 100", name="score_range"),
        CheckConstraint("score_band IN ('hot','warm','cold')", name="score_band"),
        CheckConstraint(
            "budget_max IS NULL OR budget_min IS NULL OR budget_max >= budget_min",
            name="budget_range",
        ),
        Index(
            "ix_leads_owner_status",
            "owner_id",
            "status",
            text("created_at DESC"),
            postgresql_where=text("deleted_at IS NULL"),
        ),
        Index(
            "ix_leads_team_status",
            "team_id",
            "status",
            text("created_at DESC"),
            postgresql_where=text("deleted_at IS NULL"),
        ),
        Index(
            "ix_leads_priority",
            "score_band",
            text("score DESC"),
            postgresql_where=text("deleted_at IS NULL AND status <> 'converted'"),
        ),
        Index(
            "ix_leads_inactive",
            "last_activity_at",
            postgresql_where=text(
                "deleted_at IS NULL AND status IN ('new','contacted','qualified')"
            ),
        ),
        Index("ix_leads_contact", "contact_id"),
        Index("ix_leads_company", "company_id"),
        Index("ix_leads_source", "source_id", "created_at"),
        Index("ix_leads_tags", "tags", postgresql_using="gin"),
    )

    contact_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("contacts.id", ondelete="RESTRICT"), nullable=False
    )
    company_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("companies.id", ondelete="SET NULL")
    )
    source_id: Mapped[int | None] = mapped_column(SmallInteger, ForeignKey("lead_sources.id"))
    owner_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("users.id", ondelete="SET NULL"))
    # Copied from the owner's team at assignment, so team heads can be scoped with one column.
    team_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("teams.id", ondelete="SET NULL"))
    title: Mapped[str] = mapped_column(String(200), nullable=False)
    status: Mapped[str] = mapped_column(
        String(32), default=LeadStatus.NEW.value, server_default="new", nullable=False
    )
    requirements: Mapped[str | None] = mapped_column(Text)
    budget_min: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    budget_max: Mapped[Decimal | None] = mapped_column(Numeric(14, 2))
    currency: Mapped[str] = mapped_column(
        String(3), default="BDT", server_default="BDT", nullable=False
    )
    tags: Mapped[list[str]] = mapped_column(
        ARRAY(Text), default=list, server_default=text("'{}'"), nullable=False
    )
    custom_data: Mapped[dict[str, Any]] = mapped_column(
        JSONB, default=dict, server_default=text("'{}'::jsonb"), nullable=False
    )
    # Feature 3 (Lead Scoring) writes these; history lives in lead_score_history.
    score: Mapped[int | None] = mapped_column(SmallInteger)
    score_band: Mapped[str | None] = mapped_column(String(8))
    score_breakdown: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    scored_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Feature 6 (Follow-Up Engine) reads this for inactive-lead scans.
    last_activity_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    converted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    # Feature 13 (Chat-to-Lead): the chat this lead was made from.
    conversation_import_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("conversation_imports.id", ondelete="SET NULL")
    )
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )

    contact: Mapped["Contact"] = relationship(lazy="raise")
    company: Mapped["Company | None"] = relationship(lazy="raise")
    source: Mapped["LeadSource | None"] = relationship(lazy="raise")
    owner: Mapped["User | None"] = relationship(foreign_keys=[owner_id], lazy="raise")
