from datetime import timedelta
from decimal import Decimal

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.contact import Contact
from app.models.lead import Lead, LeadSource, LeadStatus
from app.models.mixins import utcnow
from app.models.team import Team
from app.models.user import User, UserRole


async def _login(client: AsyncClient, email: str) -> dict[str, str]:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "Password123!"},
    )
    assert resp.status_code == 200
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


async def test_analytics_requires_auth(client: AsyncClient) -> None:
    resp = await client.get("/api/v1/analytics/dashboard")
    assert resp.status_code == 401


async def test_analytics_role_scoping_and_aggregates(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    pw = hash_password("Password123!")
    admin = User(email="a@example.com", full_name="Admin", hashed_password=pw, role=UserRole.ADMIN)
    mgr_a = User(
        email="ma@example.com", full_name="Manager A", hashed_password=pw, role=UserRole.MANAGER
    )
    team_a = Team(name="Team A", lead=mgr_a)
    team_b = Team(name="Team B")
    rep_a = User(
        email="ra@example.com",
        full_name="Rep A",
        hashed_password=pw,
        role=UserRole.SALES_REP,
        team=team_a,
    )
    rep_b = User(
        email="rb@example.com",
        full_name="Rep B",
        hashed_password=pw,
        role=UserRole.SALES_REP,
        team=team_b,
    )
    source = LeadSource(code="whatsapp_test", label="WhatsApp Test")
    db_session.add_all([admin, mgr_a, team_a, team_b, rep_a, rep_b, source])
    await db_session.flush()
    mgr_a.team_id = team_a.id

    c1 = Contact(full_name="C1", owner_id=rep_a.id, team_id=team_a.id)
    c2 = Contact(full_name="C2", owner_id=rep_b.id, team_id=team_b.id)
    db_session.add_all([c1, c2])
    await db_session.flush()

    now = utcnow()
    l1 = Lead(
        contact_id=c1.id,
        source_id=source.id,
        owner_id=rep_a.id,
        team_id=team_a.id,
        title="Converted Lead",
        status=LeadStatus.CONVERTED.value,
        budget_max=Decimal("100000.00"),
        score=88,
        score_band="hot",
        created_at=now - timedelta(days=2),
    )
    l2 = Lead(
        contact_id=c1.id,
        source_id=source.id,
        owner_id=rep_a.id,
        team_id=team_a.id,
        title="Old Unqualified Lead",
        status=LeadStatus.UNQUALIFIED.value,
        budget_max=Decimal("500000.00"),
        created_at=now - timedelta(days=20),
    )
    l3 = Lead(
        contact_id=c2.id,
        source_id=source.id,
        owner_id=rep_b.id,
        team_id=team_b.id,
        title="Other Team Lead",
        status=LeadStatus.QUALIFIED.value,
        budget_min=Decimal("200000.00"),
        created_at=now - timedelta(days=1),
    )
    l_deleted = Lead(
        contact_id=c1.id,
        owner_id=rep_a.id,
        team_id=team_a.id,
        title="Deleted Lead",
        status=LeadStatus.NEW.value,
        created_at=now,
    )
    l_deleted.soft_delete()
    db_session.add_all([l1, l2, l3, l_deleted])
    await db_session.commit()

    # Admin sees all 3 active leads (deleted excluded), unqualified excluded from budget
    admin_headers = await _login(client, "a@example.com")
    resp = await client.get("/api/v1/analytics/dashboard?period=all", headers=admin_headers)
    assert resp.status_code == 200
    data = resp.json()
    assert data["pipeline_ready"] is False
    assert data["kpis"]["total_leads"] == 3
    assert data["kpis"]["converted_leads"] == 1
    assert data["kpis"]["hot_leads"] == 1
    assert data["kpis"]["active_contacts"] == 2
    assert data["kpis"]["conversion_rate"] == 33.3
    assert Decimal(data["kpis"]["pipeline_budget_bdt"]) == Decimal("300000.00")
    assert len(data["by_rep"]) == 2
    assert len(data["by_team"]) == 2
    assert data["by_source"][0]["source_label"] == "WhatsApp Test"

    # Period=7d filters out the 20-day-old lead
    resp_7d = await client.get("/api/v1/analytics/dashboard?period=7d", headers=admin_headers)
    assert resp_7d.json()["kpis"]["total_leads"] == 2

    # Manager A sees only Team A's 2 leads
    mgr_headers = await _login(client, "ma@example.com")
    mgr_data = (
        await client.get("/api/v1/analytics/dashboard?period=all", headers=mgr_headers)
    ).json()
    assert mgr_data["kpis"]["total_leads"] == 2
    assert [r["full_name"] for r in mgr_data["by_rep"]] == ["Rep A"]

    # Rep A trying to filter by Rep B's owner_id gets 0 rows (cannot bypass RBAC)
    rep_headers = await _login(client, "ra@example.com")
    bypass = (
        await client.get(
            f"/api/v1/analytics/dashboard?period=all&owner_id={rep_b.id}",
            headers=rep_headers,
        )
    ).json()
    assert bypass["kpis"]["total_leads"] == 0
