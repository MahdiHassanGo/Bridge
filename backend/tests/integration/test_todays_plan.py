from datetime import UTC, datetime, timedelta
from decimal import Decimal
from unittest.mock import patch

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.activity import Activity, ActivityDirection, ActivityType
from app.models.contact import Contact
from app.models.conversation_import import ConversationImport, ImportStatus
from app.models.lead import Lead, LeadStatus
from app.models.user import User, UserRole


async def _login(client: AsyncClient, email: str) -> dict[str, str]:
    resp = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": "Password123!"},
    )
    assert resp.status_code == 200
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


async def test_todays_plan_requires_auth(client: AsyncClient) -> None:
    assert (await client.get("/api/v1/todays-plan")).status_code == 401
    assert (await client.post("/api/v1/todays-plan/regenerate")).status_code == 401


async def test_todays_plan_lifecycle_isolation_and_preserve_acted(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    pw = hash_password("Password123!")
    alice = User(
        email="alice_plan@example.com",
        full_name="Alice Rep",
        hashed_password=pw,
        role=UserRole.SALES_REP,
        timezone="Asia/Dhaka",
    )
    bob = User(
        email="bob_plan@example.com",
        full_name="Bob Rep",
        hashed_password=pw,
        role=UserRole.SALES_REP,
        timezone="Asia/Dhaka",
    )
    db_session.add_all([alice, bob])
    await db_session.flush()

    now = datetime.now(UTC)

    c_alice_hot = Contact(
        full_name="Rahim Hot",
        primary_phone_e164="+8801711000001",
        preferred_language="banglish",
        owner_id=alice.id,
    )
    c_alice_in = Contact(
        full_name="Karim Inbound",
        primary_phone_e164="+8801711000002",
        preferred_language="en",
        owner_id=alice.id,
    )
    c_bob = Contact(
        full_name="Bob Only",
        primary_phone_e164="+8801711000099",
        owner_id=bob.id,
    )
    db_session.add_all([c_alice_hot, c_alice_in, c_bob])
    await db_session.flush()

    lead_hot = Lead(
        contact_id=c_alice_hot.id,
        owner_id=alice.id,
        title="Gulshan Villa",
        status=LeadStatus.CONTACTED.value,
        score=88,
        score_band="hot",
        budget_max=Decimal("3000000"),
        last_activity_at=now - timedelta(days=5),
    )
    lead_in = Lead(
        contact_id=c_alice_in.id,
        owner_id=alice.id,
        title="Banani Suite",
        status=LeadStatus.QUALIFIED.value,
        score=76,
        score_band="warm",
        last_activity_at=now - timedelta(hours=3),
    )
    lead_bob = Lead(
        contact_id=c_bob.id,
        owner_id=bob.id,
        title="Secret Bob Lead",
        status=LeadStatus.NEW.value,
        score=95,
        score_band="hot",
    )
    db_session.add_all([lead_hot, lead_in, lead_bob])
    await db_session.flush()

    db_session.add(
        Activity(
            type=ActivityType.WHATSAPP.value,
            direction=ActivityDirection.INBOUND.value,
            subject="Price inquiry",
            body="Can you share final quote?",
            occurred_at=now - timedelta(hours=3),
            contact_id=c_alice_in.id,
            lead_id=lead_in.id,
            created_by=alice.id,
        )
    )
    db_session.add(
        ConversationImport(
            channel="whatsapp",
            raw_text="hi i need a flat",
            raw_text_sha256="a" * 64,
            status=ImportStatus.PENDING.value,
            normalized_fields={"name": "Pending Sarah"},
            created_by=alice.id,
        )
    )
    await db_session.commit()

    alice_headers = await _login(client, "alice_plan@example.com")
    bob_headers = await _login(client, "bob_plan@example.com")

    with (
        patch("app.services.ai.daily_planner.gemini_enabled", return_value=False),
        patch("app.services.ai.daily_planner.openrouter_enabled", return_value=False),
    ):
        resp = await client.get("/api/v1/todays-plan", headers=alice_headers)
        assert resp.status_code == 200
        plan = resp.json()
        assert plan["engine"] == "rules"
        assert plan["stats"]["total"] == 3
        labels = [item["entity_label"] for item in plan["items"]]
        assert "Banani Suite" in labels
        assert "Gulshan Villa" in labels
        assert "Pending Sarah" in labels
        assert "Secret Bob Lead" not in labels
        # Inbound reply should be ranked ahead of pending import.
        assert plan["items"][0]["signal_kind"] == "inbound_reply"

        first_item_id = plan["items"][0]["id"]
        second_item_id = plan["items"][1]["id"]

        # Bob cannot touch Alice's item.
        bob_patch = await client.patch(
            f"/api/v1/todays-plan/items/{first_item_id}",
            json={"status": "done"},
            headers=bob_headers,
        )
        assert bob_patch.status_code == 404

        # Alice checks off item 1.
        done_resp = await client.patch(
            f"/api/v1/todays-plan/items/{first_item_id}",
            json={"status": "done"},
            headers=alice_headers,
        )
        assert done_resp.status_code == 200
        done_plan = done_resp.json()
        assert done_plan["stats"]["done"] == 1
        assert done_plan["stats"]["pending"] == 2

        # Alice snoozes item 2 in the past -> next GET auto-unsnoozes it.
        past_snooze = (now - timedelta(minutes=5)).isoformat()
        snooze_resp = await client.patch(
            f"/api/v1/todays-plan/items/{second_item_id}",
            json={"status": "snoozed", "snoozed_until": past_snooze},
            headers=alice_headers,
        )
        assert snooze_resp.status_code == 200
        assert snooze_resp.json()["stats"]["snoozed"] == 1

        re_get = await client.get("/api/v1/todays-plan", headers=alice_headers)
        assert re_get.status_code == 200
        assert re_get.json()["stats"]["snoozed"] == 0
        assert re_get.json()["stats"]["pending"] == 2

        # Alice submits feedback on item 1.
        fb_resp = await client.post(
            f"/api/v1/todays-plan/items/{first_item_id}/feedback",
            json={"feedback": 1, "feedback_note": "Very timely"},
            headers=alice_headers,
        )
        assert fb_resp.status_code == 200
        updated_item = next(i for i in fb_resp.json()["items"] if i["id"] == first_item_id)
        assert updated_item["feedback"] == 1
        assert updated_item["feedback_note"] == "Very timely"

        # Regenerate with preserve_acted=True keeps the done item.
        regen = await client.post(
            "/api/v1/todays-plan/regenerate",
            json={"preserve_acted": True},
            headers=alice_headers,
        )
        assert regen.status_code == 200
        assert regen.json()["stats"]["done"] == 1
        assert regen.json()["stats"]["total"] == 3
