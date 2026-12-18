import uuid
from typing import TYPE_CHECKING

from sqlalchemy import ForeignKey, Index, String, Text, text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base
from app.models.mixins import SoftDeleteMixin, TimestampMixin, UUIDPrimaryKeyMixin

if TYPE_CHECKING:
    from app.models.user import User


class Team(UUIDPrimaryKeyMixin, TimestampMixin, SoftDeleteMixin, Base):
    """A sales team. Its head (`lead_id`, a manager) sees all records scoped to this team.

    A user belongs to at most one team (`users.team_id`); a manager may lead several teams.
    """

    __tablename__ = "teams"
    __table_args__ = (
        Index(
            "uq_teams_name_active",
            "name",
            unique=True,
            postgresql_where=text("deleted_at IS NULL"),
        ),
    )

    name: Mapped[str] = mapped_column(String(100), nullable=False)
    description: Mapped[str | None] = mapped_column(Text)
    # use_alter: users.team_id -> teams and teams.lead_id -> users form a cycle.
    lead_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL", use_alter=True), index=True
    )

    lead: Mapped["User | None"] = relationship(
        back_populates="led_teams",
        foreign_keys=[lead_id],
        post_update=True,
        lazy="raise",
    )
    members: Mapped[list["User"]] = relationship(
        back_populates="team", foreign_keys="User.team_id", lazy="raise"
    )
