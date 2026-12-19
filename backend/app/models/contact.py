import uuid
from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING

from sqlalchemy import Boolean, CheckConstraint, DateTime, ForeignKey, Index, String, func, text
from sqlalchemy.dialects.postgresql import CITEXT
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import SoftDeleteMixin, TimestampMixin, UUIDPrimaryKeyMixin, utcnow

if TYPE_CHECKING:
    from app.models.company import Company
    from app.models.user import User


class IdentifierKind(StrEnum):
    PHONE = "phone"
    EMAIL = "email"
    WHATSAPP = "whatsapp"
    MESSENGER = "messenger"
    OTHER = "other"


class Contact(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    """A person the sales team talks to. One contact can be the subject of many leads."""

    __tablename__ = "contacts"
    __table_args__ = (
        CheckConstraint("preferred_language IN ('bn','en','banglish')", name="preferred_language"),
        Index("ix_contacts_company", "company_id"),
        Index(
            "ix_contacts_team_owner",
            "team_id",
            "owner_id",
            postgresql_where=text("deleted_at IS NULL"),
        ),
        Index(
            "ix_contacts_name_trgm",
            "full_name",
            postgresql_using="gin",
            postgresql_ops={"full_name": "gin_trgm_ops"},
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    company_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("companies.id", ondelete="SET NULL")
    )
    full_name: Mapped[str] = mapped_column(String(160), nullable=False)
    job_title: Mapped[str | None] = mapped_column(String(120))
    preferred_language: Mapped[str | None] = mapped_column(String(8))
    # Denormalized copies of the primary identifiers for fast display and search.
    primary_email: Mapped[str | None] = mapped_column(CITEXT())
    primary_phone_e164: Mapped[str | None] = mapped_column(String(20))
    owner_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), index=True
    )
    team_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("teams.id", ondelete="SET NULL"), index=True
    )

    company: Mapped["Company | None"] = relationship(lazy="raise")
    owner: Mapped["User | None"] = relationship(foreign_keys=[owner_id], lazy="raise")
    identifiers: Mapped[list["ContactIdentifier"]] = relationship(
        back_populates="contact", cascade="all, delete-orphan", lazy="raise"
    )


class ContactIdentifier(UUIDPrimaryKeyMixin, Base):
    """A phone, email or chat handle of a contact. This is the duplicate-detection backbone.

    Values are intentionally not unique: a shared family or office phone can belong to several
    contacts. Possible duplicates are shown for review and never blocked.
    """

    __tablename__ = "contact_identifiers"
    __table_args__ = (
        CheckConstraint("kind IN ('phone','email','whatsapp','messenger','other')", name="kind"),
        Index("ix_contact_identifiers_lookup", "kind", "value_normalized"),
        Index(
            "uq_contact_identifiers_primary",
            "contact_id",
            "kind",
            unique=True,
            postgresql_where=text("is_primary"),
        ),
    )

    contact_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("contacts.id", ondelete="CASCADE"), nullable=False
    )
    kind: Mapped[str] = mapped_column(String(16), nullable=False)
    value_raw: Mapped[str] = mapped_column(String(255), nullable=False)
    value_normalized: Mapped[str] = mapped_column(String(255), nullable=False)
    is_primary: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=text("false"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utcnow, server_default=func.now(), nullable=False
    )

    contact: Mapped["Contact"] = relationship(back_populates="identifiers", lazy="raise")
