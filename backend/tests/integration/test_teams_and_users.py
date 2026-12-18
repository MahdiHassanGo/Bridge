from httpx import AsyncClient
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.team import Team
from app.models.user import User, UserRole

PASSWORD = "Password123!"


def make_user(email: str, role: UserRole = UserRole.SALES_REP, **kwargs) -> User:  # type: ignore[no-untyped-def]
    return User(
        email=email,
        full_name=email.split("@")[0].title(),
        hashed_password=hash_password(PASSWORD),
        role=role,
        **kwargs,
    )


async def login(client: AsyncClient, email: str) -> dict[str, str]:
    response = await client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


async def test_team_head_sees_only_own_teams(client: AsyncClient, db_session: AsyncSession) -> None:
    admin = make_user("admin@example.com", UserRole.ADMIN)
    head_a = make_user("head.a@example.com", UserRole.MANAGER)
    head_b = make_user("head.b@example.com", UserRole.MANAGER)
    team_a = Team(name="Team A", lead=head_a)
    head_a.team = team_a  # verify manager-in-own-team cycle with post_update=True
    team_a2 = Team(name="Team A2", lead=head_a)  # one head can lead several teams
    team_b = Team(name="Team B", lead=head_b)
    rep_a = make_user("rep.a@example.com", team=team_a)
    rep_a2 = make_user("rep.a2@example.com", team=team_a2)
    rep_b = make_user("rep.b@example.com", team=team_b)
    db_session.add_all([admin, head_a, head_b, team_a, team_a2, team_b, rep_a, rep_a2, rep_b])
    await db_session.commit()

    head_a_view = await client.get("/api/v1/auth/users", headers=await login(client, head_a.email))
    assert sorted(u["email"] for u in head_a_view.json()) == [
        "head.a@example.com",
        "rep.a2@example.com",
        "rep.a@example.com",
    ]

    admin_view = await client.get("/api/v1/auth/users", headers=await login(client, admin.email))
    assert len(admin_view.json()) == 6

    rep_view = await client.get("/api/v1/auth/users", headers=await login(client, rep_b.email))
    assert rep_view.status_code == 403


async def test_soft_deleted_users_are_hidden_and_email_is_reusable(
    db_session: AsyncSession,
) -> None:
    user = make_user("gone@example.com")
    db_session.add(user)
    await db_session.commit()

    user.soft_delete()
    await db_session.commit()

    visible = await db_session.execute(select(User).where(User.email == "gone@example.com"))
    assert visible.scalar_one_or_none() is None

    including_deleted = await db_session.execute(
        select(User).where(User.email == "gone@example.com").execution_options(include_deleted=True)
    )
    assert including_deleted.scalar_one().id == user.id

    # Partial unique index: the email can be registered again after soft delete.
    db_session.add(make_user("gone@example.com"))
    await db_session.commit()


async def test_email_uniqueness_is_case_insensitive(db_session: AsyncSession) -> None:
    db_session.add(make_user("case@example.com"))
    await db_session.commit()

    db_session.add(make_user("CASE@Example.com"))
    try:
        await db_session.commit()
        raise AssertionError("Expected unique violation for case-insensitive email")
    except IntegrityError:
        await db_session.rollback()


async def test_role_check_constraint_and_db_defaults(db_session: AsyncSession) -> None:
    await db_session.execute(
        text(
            "INSERT INTO users (email, full_name, hashed_password) "
            "VALUES ('raw@example.com', 'Raw Insert', 'x')"
        )
    )
    row = (
        await db_session.execute(
            text("SELECT id, role, timezone, created_at FROM users WHERE email = 'raw@example.com'")
        )
    ).one()
    assert row.id.version == 7
    assert row.role == "sales_rep"
    assert row.timezone == "Asia/Dhaka"
    assert row.created_at is not None

    try:
        await db_session.execute(
            text(
                "INSERT INTO users (email, full_name, hashed_password, role) "
                "VALUES ('bad@example.com', 'Bad Role', 'x', 'SUPERUSER')"
            )
        )
        raise AssertionError("Expected role CHECK constraint violation")
    except IntegrityError:
        await db_session.rollback()
