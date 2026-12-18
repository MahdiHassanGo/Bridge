from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.team import Team
from app.models.user import User, UserRole


async def test_health_check(client: AsyncClient) -> None:
    response = await client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "connected"}


async def test_register_login_and_me_flow(client: AsyncClient) -> None:
    register_resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "Asif@example.com",
            "full_name": "Mahdi Hassan Noor Asif",
            "password": "Password123!",
        },
    )
    assert register_resp.status_code == 201
    created = register_resp.json()
    assert created["email"] == "asif@example.com"
    assert created["role"] == "sales_rep"
    assert "hashed_password" not in created

    duplicate_resp = await client.post(
        "/api/v1/auth/register",
        json={
            "email": "asif@example.com",
            "full_name": "Duplicate User",
            "password": "Password123!",
        },
    )
    assert duplicate_resp.status_code == 409

    login_resp = await client.post(
        "/api/v1/auth/login",
        json={
            "email": "asif@example.com",
            "password": "Password123!",
        },
    )
    assert login_resp.status_code == 200
    token_data = login_resp.json()
    assert token_data["token_type"] == "bearer"
    assert token_data["user"]["email"] == "asif@example.com"

    me_resp = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {token_data['access_token']}"},
    )
    assert me_resp.status_code == 200
    assert me_resp.json()["id"] == created["id"]


async def test_invalid_credentials_and_unauthenticated_me(client: AsyncClient) -> None:
    missing_auth = await client.get("/api/v1/auth/me")
    assert missing_auth.status_code == 401

    bad_token = await client.get(
        "/api/v1/auth/me",
        headers={"Authorization": "Bearer invalid.jwt.token"},
    )
    assert bad_token.status_code == 401

    wrong_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "nobody@example.com", "password": "Password123!"},
    )
    assert wrong_login.status_code == 401


async def test_rbac_users_list(client: AsyncClient, db_session: AsyncSession) -> None:
    manager = User(
        email="manager@example.com",
        full_name="Sales Manager",
        hashed_password=hash_password("Password123!"),
        role=UserRole.MANAGER,
    )
    team = Team(name="Dhaka North", lead=manager)
    sales_rep = User(
        email="rep@example.com",
        full_name="Sales Rep",
        hashed_password=hash_password("Password123!"),
        role=UserRole.SALES_REP,
        team=team,
    )
    db_session.add_all([manager, team, sales_rep])
    await db_session.commit()

    rep_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "rep@example.com", "password": "Password123!"},
    )
    rep_token = rep_login.json()["access_token"]
    forbidden = await client.get(
        "/api/v1/auth/users",
        headers={"Authorization": f"Bearer {rep_token}"},
    )
    assert forbidden.status_code == 403

    mgr_login = await client.post(
        "/api/v1/auth/login",
        json={"email": "manager@example.com", "password": "Password123!"},
    )
    mgr_token = mgr_login.json()["access_token"]
    allowed = await client.get(
        "/api/v1/auth/users",
        headers={"Authorization": f"Bearer {mgr_token}"},
    )
    assert allowed.status_code == 200
    emails = [u["email"] for u in allowed.json()]
    assert emails == ["manager@example.com", "rep@example.com"]
