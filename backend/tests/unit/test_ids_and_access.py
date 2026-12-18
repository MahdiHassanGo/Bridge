import uuid

from sqlalchemy import Uuid, select
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column

from app.core.access import scope_to_user
from app.core.ids import uuid7
from app.models.user import User, UserRole


def test_uuid7_version_variant_and_ordering() -> None:
    ids = [uuid7() for _ in range(200)]
    assert all(value.version == 7 for value in ids)
    assert all(value.variant == uuid.RFC_4122 for value in ids)
    # The 48-bit millisecond prefix must never go backwards.
    prefixes = [value.int >> 80 for value in ids]
    assert prefixes == sorted(prefixes)
    assert len(set(ids)) == len(ids)


class _ScratchBase(DeclarativeBase):
    pass


class _Record(_ScratchBase):
    """Stand-in for a team-scoped business table (leads, deals, ...)."""

    __tablename__ = "records"
    id: Mapped[uuid.UUID] = mapped_column(Uuid, primary_key=True)
    owner_id: Mapped[uuid.UUID] = mapped_column(Uuid)
    team_id: Mapped[uuid.UUID] = mapped_column(Uuid)


def _sql(user: User) -> str:
    stmt = scope_to_user(select(_Record), _Record, user)
    return str(stmt.compile(dialect=postgresql.dialect()))


def test_scope_to_user_per_role() -> None:
    uid = uuid7()
    admin_sql = _sql(User(id=uid, role=UserRole.ADMIN))
    manager_sql = _sql(User(id=uid, role=UserRole.MANAGER))
    rep_sql = _sql(User(id=uid, role=UserRole.SALES_REP))

    assert "WHERE" not in admin_sql
    assert "records.owner_id = " in manager_sql
    assert "records.team_id IN (SELECT teams.id" in manager_sql
    assert "teams.lead_id = " in manager_sql
    assert "records.owner_id = " in rep_sql
    assert "team_id" not in rep_sql.split("WHERE")[1]
