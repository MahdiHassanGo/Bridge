import uuid
from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import TYPE_CHECKING

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    SmallInteger,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import SoftDeleteMixin, TimestampMixin, UUIDPrimaryKeyMixin, VersionMixin

if TYPE_CHECKING:
    from app.models.deal import Deal
    from app.models.user import User


class QuotationStatus(StrEnum):
    DRAFT = "draft"
    SENT = "sent"
    ACCEPTED = "accepted"
    REJECTED = "rejected"
    EXPIRED = "expired"


class DiscountType(StrEnum):
    PERCENT = "percent"
    AMOUNT = "amount"


class DocumentSequence(Base):
    """Gap-free document number sequence, locked with FOR UPDATE on use."""

    __tablename__ = "document_sequences"

    doc_type: Mapped[str] = mapped_column(String(20), primary_key=True)
    year: Mapped[int] = mapped_column(SmallInteger, primary_key=True)
    last_value: Mapped[int] = mapped_column(
        Integer, default=0, server_default=text("0"), nullable=False
    )


class Quotation(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, VersionMixin, Base):
    """Customer quotation / proposal attached to a deal (Feature 9)."""

    __tablename__ = "quotations"
    __table_args__ = (
        CheckConstraint(
            "status IN ('draft','sent','accepted','rejected','expired')",
            name="status",
        ),
        CheckConstraint(
            "discount_type IS NULL OR discount_type IN ('percent','amount')",
            name="discount_type",
        ),
        CheckConstraint(
            "subtotal >= 0 AND discount_value >= 0 AND tax_total >= 0 AND grand_total >= 0",
            name="totals_non_negative",
        ),
        CheckConstraint(
            "discount_type IS NOT NULL OR discount_value = 0",
            name="discount_consistent",
        ),
        UniqueConstraint("quote_number", "revision", name="quote_revision"),
        Index("ix_quotations_deal", "deal_id", text("created_at DESC")),
        Index(
            "ix_quotations_status",
            "status",
            text("created_at DESC"),
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    deal_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("deals.id", ondelete="RESTRICT"), nullable=False
    )
    quote_number: Mapped[str] = mapped_column(String(30), nullable=False)
    revision: Mapped[int] = mapped_column(
        SmallInteger, default=1, server_default=text("1"), nullable=False
    )
    status: Mapped[str] = mapped_column(
        String(12),
        default=QuotationStatus.DRAFT.value,
        server_default=QuotationStatus.DRAFT.value,
        nullable=False,
    )
    currency: Mapped[str] = mapped_column(
        String(3), default="BDT", server_default="BDT", nullable=False
    )
    subtotal: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0"), server_default=text("0"), nullable=False
    )
    discount_type: Mapped[str | None] = mapped_column(String(8))
    discount_value: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0"), server_default=text("0"), nullable=False
    )
    tax_total: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0"), server_default=text("0"), nullable=False
    )
    grand_total: Mapped[Decimal] = mapped_column(
        Numeric(14, 2), default=Decimal("0"), server_default=text("0"), nullable=False
    )
    valid_until: Mapped[date | None] = mapped_column(Date)
    terms: Mapped[str | None] = mapped_column(Text)
    sent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    responded_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    created_by: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL")
    )

    deal: Mapped["Deal"] = relationship(lazy="raise")
    items: Mapped[list["QuotationItem"]] = relationship(
        back_populates="quotation",
        cascade="all, delete-orphan",
        order_by="QuotationItem.position",
        lazy="raise",
    )
    creator: Mapped["User | None"] = relationship(foreign_keys=[created_by], lazy="raise")


class QuotationItem(UUIDPrimaryKeyMixin, Base):
    """Snapshot line item; later product price changes do not alter existing quotes."""

    __tablename__ = "quotation_items"
    __table_args__ = (
        CheckConstraint("quantity > 0", name="quantity_positive"),
        CheckConstraint("unit_price >= 0", name="unit_price_non_negative"),
        CheckConstraint("discount_pct >= 0 AND discount_pct <= 100", name="discount_pct_range"),
        CheckConstraint("tax_rate >= 0 AND tax_rate <= 100", name="tax_rate_range"),
        CheckConstraint("line_total >= 0", name="line_total_non_negative"),
        UniqueConstraint("quotation_id", "position", name="uq_quotation_items_quote_position"),
    )

    quotation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("quotations.id", ondelete="CASCADE"), nullable=False
    )
    position: Mapped[int] = mapped_column(SmallInteger, nullable=False)
    name: Mapped[str] = mapped_column(String(200), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    quantity: Mapped[Decimal] = mapped_column(Numeric(12, 3), nullable=False)
    unit: Mapped[str] = mapped_column(
        String(30), default="unit", server_default="unit", nullable=False
    )
    unit_price: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    discount_pct: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), default=Decimal("0"), server_default=text("0"), nullable=False
    )
    tax_rate: Mapped[Decimal] = mapped_column(
        Numeric(5, 2), default=Decimal("0"), server_default=text("0"), nullable=False
    )
    line_total: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)

    quotation: Mapped[Quotation] = relationship(back_populates="items", lazy="raise")
