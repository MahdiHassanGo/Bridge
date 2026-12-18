import uuid
from datetime import datetime
from enum import StrEnum
from typing import TYPE_CHECKING, Any

from sqlalchemy import DateTime, Enum, ForeignKey, Index, String, text
from sqlalchemy.dialects.postgresql import CITEXT, JSONB
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import SoftDeleteMixin, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.team import Team


class UserRole(StrEnum):
    """Supported Bridge CRM role levels.

    - admin: sees everything
    - manager: team head; sees records of the teams they lead (teams.lead_id)
    - sales_rep: sees only records they own
    """

    ADMIN = "admin"
    MANAGER = "manager"
    SALES_REP = "sales_rep"


class User(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    """Authenticated CRM user account."""

    __tablename__ = "users"
    __table_args__ = (
        # Email is unique among non-deleted users only, so a removed account's email can be reused.
        Index(
            "uq_users_email_active",
            "email",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    email: Mapped[str] = mapped_column(CITEXT(), nullable=False)
    full_name: Mapped[str] = mapped_column(String(120), nullable=False)
    phone_e164: Mapped[str | None] = mapped_column(String(20))
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    role: Mapped[UserRole] = mapped_column(
        Enum(
            UserRole,
            name="user_role",
            native_enum=False,
            create_constraint=True,
            length=32,
            values_callable=lambda enum: [member.value for member in enum],
        ),
        default=UserRole.SALES_REP,
        server_default=UserRole.SALES_REP.value,
        nullable=False,
    )
    is_active: Mapped[bool] = mapped_column(default=True, server_default=text("true"))
    timezone: Mapped[str] = mapped_column(
        String(64), default="Asia/Dhaka", server_default="Asia/Dhaka"
    )
    preferences: Mapped[dict[str, Any]] = mapped_column(
        JSONB, default=dict, server_default=text("'{}'::jsonb")
    )
    team_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("teams.id", ondelete="SET NULL"), index=True
    )
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    team: Mapped["Team | None"] = relationship(
        back_populates="members", foreign_keys=[team_id], lazy="raise"
    )
    led_teams: Mapped[list["Team"]] = relationship(
        back_populates="lead",
        foreign_keys="Team.lead_id",
        post_update=True,
        lazy="raise",
    )
