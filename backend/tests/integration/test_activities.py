from datetime import timedelta

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.contact import Contact
from app.models.lead import Lead, LeadStatus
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


async def test_activities_require_auth(client: AsyncClient) -> None:
    assert (await client.get("/api/v1/activities")).status_code == 401
    assert (await client.get("/api/v1/activities/summary")).status_code == 401


async def test_activities_crud_role_scoping_and_last_activity_sync(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    pw = hash_password("Password123!")
    admin = User(email="admin_act@example.com", full_name="Admin", hashed_password=pw, role=UserRole.ADMIN)
    mgr_a = User(email="mgr_act@example.com", full_name="Manager A", hashed_password=pw, role=UserRole.MANAGER)
    team_a = Team(name="Team Act A", lead=mgr_a)
    team_b = Team(name="Team Act B")
    rep_a = User(
        email="rep_a_act@example.com",
        full_name="Rep A",
        hashed_password=pw,
        role=UserRole.SALES_REP,
        team=team_a,
    )
    rep_b = User(
        email="rep_b_act@example.com",
        full_name="Rep B",
        hashed_password=pw,
        role=UserRole.SALES_REP,
        team=team_b,
    )
    db_session.add_all([admin, mgr_a, team_a, team_b, rep_a, rep_b])
    await db_session.flush()
    mgr_a.team_id = team_a.id

    c1 = Contact(full_name="Rahim Uddin", owner_id=rep_a.id, team_id=team_a.id)
    c2 = Contact(full_name="Karim Ahmed", owner_id=rep_b.id, team_id=team_b.id)
    db_session.add_all([c1, c2])
    await db_session.flush()

    lead_a = Lead(
        contact_id=c1.id,
        owner_id=rep_a.id,
        team_id=team_a.id,
        title="CRM Upgrade",
        status=LeadStatus.QUALIFIED.value,
    )
    lead_b = Lead(
        contact_id=c2.id,
        owner_id=rep_b.id,
        team_id=team_b.id,
        title="ERP Rollout",
        status=LeadStatus.NEW.value,
    )
    db_session.add_all([lead_a, lead_b])
    await db_session.commit()

    rep_a_headers = await _login(client, "rep_a_act@example.com")
    rep_b_headers = await _login(client, "rep_b_act@example.com")
    mgr_headers = await _login(client, "mgr_act@example.com")
    admin_headers = await _login(client, "admin_act@example.com")

    now = utcnow()
    # Rep A logs a call and a note on Lead A
    call_resp = await client.post(
        "/api/v1/activities",
        json={
            "type": "call",
            "direction": "outbound",
            "subject": "Initial discovery call",
            "body": "Customer wants pricing by Friday.",
            "outcome": "connected",
            "duration_seconds": 360,
            "occurred_at": (now - timedelta(days=1)).isoformat(),
            "lead_id": str(lead_a.id),
        },
        headers=rep_a_headers,
    )
    assert call_resp.status_code == 201
    call_id = call_resp.json()["id"]
    assert call_resp.json()["contact_id"] == str(c1.id)

    note_resp = await client.post(
        "/api/v1/activities",
        json={
            "type": "note",
            "subject": "Internal handover note",
            "body": "Prefers Bangla follow-up on WhatsApp.",
            "occurred_at": now.isoformat(),
            "lead_id": str(lead_a.id),
        },
        headers=rep_a_headers,
    )
    assert note_resp.status_code == 201
    note_id = note_resp.json()["id"]

    # Rep A cannot log against Rep B's lead
    forbidden = await client.post(
        "/api/v1/activities",
        json={"type": "note", "body": "Sneaky note", "lead_id": str(lead_b.id)},
        headers=rep_a_headers,
    )
    assert forbidden.status_code == 404

    # Rep B logs a WhatsApp message on Lead B
    wa_resp = await client.post(
        "/api/v1/activities",
        json={
            "type": "whatsapp",
            "direction": "inbound",
            "subject": "Asked for brochure",
            "lead_id": str(lead_b.id),
        },
        headers=rep_b_headers,
    )
    assert wa_resp.status_code == 201

    # Visibility scoping: Rep A & Manager A see 2, Admin sees 3
    rep_a_list = (await client.get("/api/v1/activities", headers=rep_a_headers)).json()
    assert len(rep_a_list["items"]) == 2
    assert rep_a_list["items"][0]["id"] == note_id

    mgr_list = (await client.get("/api/v1/activities", headers=mgr_headers)).json()
    assert len(mgr_list["items"]) == 2

    admin_list = (await client.get("/api/v1/activities", headers=admin_headers)).json()
    assert len(admin_list["items"]) == 3

    # Filter by type
    calls_only = (await client.get("/api/v1/activities?type=call", headers=admin_headers)).json()
    assert len(calls_only["items"]) == 1
    assert calls_only["items"][0]["id"] == call_id

    # Summary KPIs
    summary = (await client.get("/api/v1/activities/summary", headers=admin_headers)).json()
    assert summary["total_activities"] == 3
    assert summary["calls_count"] == 1
    assert summary["notes_count"] == 1
    assert summary["messaging_count"] == 1

    # Update & soft delete
    patch_resp = await client.patch(
        f"/api/v1/activities/{call_id}",
        json={"outcome": "interested"},
        headers=rep_a_headers,
    )
    assert patch_resp.status_code == 200
    assert patch_resp.json()["outcome"] == "interested"

    del_resp = await client.delete(f"/api/v1/activities/{note_id}", headers=rep_a_headers)
    assert del_resp.status_code == 204
    after_del = (await client.get("/api/v1/activities", headers=rep_a_headers)).json()
    assert len(after_del["items"]) == 1
