from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.notification import Notification
from app.models.user import User, UserRole
from app.services.notification_service import create_notification


async def _login(client: AsyncClient, email: str) -> dict[str, str]:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "Password123!"},
    )
    assert resp.status_code == 200
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


async def test_notifications_require_auth(client: AsyncClient) -> None:
    assert (await client.get("/api/v1/notifications")).status_code == 401
    assert (await client.get("/api/v1/notifications/unread-count")).status_code == 401


async def test_notifications_lifecycle_and_privacy(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    pw = hash_password("Password123!")
    alice = User(
        email="alice_notif@example.com",
        full_name="Alice",
        hashed_password=pw,
        role=UserRole.SALES_REP,
    )
    bob = User(
        email="bob_notif@example.com",
        full_name="Bob",
        hashed_password=pw,
        role=UserRole.SALES_REP,
    )
    db_session.add_all([alice, bob])
    await db_session.flush()

    n1 = await create_notification(
        db_session,
        recipient_id=alice.id,
        actor_id=bob.id,
        type="lead.assigned",
        title="Lead assigned: Alpha",
        body="Bob assigned Alpha to you.",
        link_path="/leads/1",
        dedupe_key="lead.assigned:alpha",
    )
    assert isinstance(n1, Notification)

    # Duplicate dedupe_key is silently ignored.
    dup = await create_notification(
        db_session,
        recipient_id=alice.id,
        actor_id=bob.id,
        type="lead.assigned",
        title="Lead assigned: Alpha",
        dedupe_key="lead.assigned:alpha",
    )
    assert dup is None

    await create_notification(
        db_session,
        recipient_id=alice.id,
        type="task.due",
        title="Call due in 15 minutes",
        link_path="/follow-ups",
    )
    await create_notification(
        db_session,
        recipient_id=bob.id,
        type="deal.stage_changed",
        title="Deal moved to Negotiation",
    )
    await db_session.commit()

    alice_headers = await _login(client, "alice_notif@example.com")
    bob_headers = await _login(client, "bob_notif@example.com")

    # Alice sees only her 2 notifications.
    list_resp = await client.get("/api/v1/notifications", headers=alice_headers)
    assert list_resp.status_code == 200
    data = list_resp.json()
    assert len(data["items"]) == 2
    assert data["unread_count"] == 2

    # Unread count endpoint matches.
    count_resp = await client.get("/api/v1/notifications/unread-count", headers=alice_headers)
    assert count_resp.status_code == 200
    assert count_resp.json()["unread_count"] == 2

    # Bob cannot read-mark Alice's notification.
    alice_notif_id = data["items"][0]["id"]
    forbidden = await client.post(
        f"/api/v1/notifications/{alice_notif_id}/read", headers=bob_headers
    )
    assert forbidden.status_code == 404

    # Alice marks one read.
    read_one = await client.post(
        f"/api/v1/notifications/{alice_notif_id}/read", headers=alice_headers
    )
    assert read_one.status_code == 200
    assert read_one.json()["read_at"] is not None

    # unread_only returns only 1.
    unread_list = (
        await client.get("/api/v1/notifications?unread_only=true", headers=alice_headers)
    ).json()
    assert len(unread_list["items"]) == 1
    assert unread_list["unread_count"] == 1

    # Mark all read clears remaining.
    read_all = await client.post("/api/v1/notifications/read-all", headers=alice_headers)
    assert read_all.status_code == 200
    assert read_all.json()["updated_count"] == 1

    # Delete removes the notification.
    del_resp = await client.delete(
        f"/api/v1/notifications/{alice_notif_id}", headers=alice_headers
    )
    assert del_resp.status_code == 204
    final_list = (await client.get("/api/v1/notifications", headers=alice_headers)).json()
    assert len(final_list["items"]) == 1


async def test_mark_read_preserves_actor_and_triggers_on_lead_and_deal(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    from app.models.lead import LeadSource
    from app.models.team import Team

    pw = hash_password("Password123!")
    admin = User(
        email="admin_trig@example.com",
        full_name="Admin User",
        hashed_password=pw,
        role=UserRole.ADMIN,
    )
    team = Team(name="Sales Team")
    rep = User(
        email="rep_trig@example.com",
        full_name="Rep User",
        hashed_password=pw,
        role=UserRole.SALES_REP,
        team=team,
    )
    source = LeadSource(code="website", label="Website", is_active=True)
    db_session.add_all([admin, team, rep, source])
    await db_session.commit()

    admin_headers = await _login(client, "admin_trig@example.com")
    rep_headers = await _login(client, "rep_trig@example.com")

    # Creating a lead assigned to rep generates a lead.assigned notification with actor.
    create_resp = await client.post(
        "/api/v1/leads",
        headers=admin_headers,
        json={
            "title": "Alpha Deal",
            "owner_id": str(rep.id),
            "source_id": source.id,
            "contact": {"full_name": "Rahim", "phone": "01711112233"},
        },
    )
    assert create_resp.status_code == 201, create_resp.text
    lead = create_resp.json()

    # Updating a lead (PATCH) must succeed without NameError.
    patch_resp = await client.patch(
        f"/api/v1/leads/{lead['id']}",
        headers=admin_headers,
        json={"version": lead["version"], "title": "Alpha Deal Updated"},
    )
    assert patch_resp.status_code == 200, patch_resp.text

    # Marking a notification with a non-null actor as read returns serialized actor details.
    rep_notifs = (await client.get("/api/v1/notifications", headers=rep_headers)).json()
    assert len(rep_notifs["items"]) == 1
    lead_notif = rep_notifs["items"][0]
    assert lead_notif["type"] == "lead.assigned"
    assert lead_notif["actor"]["full_name"] == "Admin User"

    marked = await client.post(
        f"/api/v1/notifications/{lead_notif['id']}/read", headers=rep_headers
    )
    assert marked.status_code == 200, marked.text
    assert marked.json()["read_at"] is not None
    assert marked.json()["actor"]["full_name"] == "Admin User"


async def test_socketio_polling_has_single_cors_header(client: AsyncClient) -> None:
    resp = await client.get(
        "/socket.io/?EIO=4&transport=polling",
        headers={"Origin": "http://localhost:3000"},
    )
    assert resp.status_code == 200
    assert resp.headers.get_list("access-control-allow-origin") == ["http://localhost:3000"]
    assert resp.headers.get_list("access-control-allow-credentials") == ["true"]
