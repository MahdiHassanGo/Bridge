"""Row-level visibility rules (team scoping).

| Role      | Sees                                                            |
|-----------|-----------------------------------------------------------------|
| admin     | everything                                                      |
| manager   | rows whose team_id is a team they lead, plus rows they own     |
| sales_rep | only rows they own                                              |

Business tables that need scoping must have `owner_id` and `team_id` columns
(`team_id` is copied from the owner's team when the record is assigned).

Example:
    stmt = scope_to_user(select(Lead), Lead, current_user)
"""

from typing import Any

from sqlalchemy import ColumnElement, Select, or_, select

from app.models.team import Team
from app.models.user import User, UserRole


def led_team_ids_subquery(user: User) -> Select[Any]:
    """Subquery of team ids the user is head of."""
    return select(Team.id).where(Team.lead_id == user.id)


def visibility_clause(
    model: Any, user: User, owner_column: str = "owner_id"
) -> ColumnElement[bool] | None:
    """Return the WHERE clause restricting `model` rows to what `user` may see (None = no limit)."""
    owner_col = getattr(model, owner_column)
    if user.role == UserRole.ADMIN:
        return None
    if user.role == UserRole.MANAGER:
        return or_(owner_col == user.id, model.team_id.in_(led_team_ids_subquery(user)))
    return owner_col == user.id


def scope_to_user[SelectT: Select[Any]](
    stmt: SelectT, model: Any, user: User, owner_column: str = "owner_id"
) -> SelectT:
    """Apply team/ownership visibility to a SELECT over `model`."""
    clause = visibility_clause(model, user, owner_column)
    return stmt if clause is None else stmt.where(clause)


def visible_users_clause(user: User) -> ColumnElement[bool] | None:
    """Which user accounts `user` may list (e.g. for assignment dropdowns, KPIs)."""
    if user.role == UserRole.ADMIN:
        return None
    if user.role == UserRole.MANAGER:
        return or_(User.id == user.id, User.team_id.in_(led_team_ids_subquery(user)))
    return User.id == user.id
