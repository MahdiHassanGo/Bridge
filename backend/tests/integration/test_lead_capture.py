"""Feature 13: Chat-to-Lead endpoints, against real PostgreSQL."""

import asyncio
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.models.activity import Activity
from app.models.contact import Contact, ContactIdentifier
from app.models.conversation_import import ConversationImport
from app.models.lead import Lead
from app.schemas.capture import MAX_CHAT_LENGTH, CaptureConfirm
from app.services import capture_service
from app.services.ai import lead_extraction
from tests.integration.test_leads import LEADS, create_lead, login, seed_org

CAPTURE = f"{LEADS}/capture"
CHAT = (
    "vai 3 bed er flat ta koto? budget 80 lakh er moddhe hole valo hoy. "
    "sukrobar bikale dekhte ashbo. amar number 01712-345678"
)


async def extract(
    client: AsyncClient, headers: dict[str, str], text: str = CHAT, **body: Any
) -> Any:
    response = await client.post(f"{CAPTURE}/extract", json={"text": text, **body}, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


def review(**overrides: Any) -> dict[str, Any]:
    return {
        "action": "create",
        "title": "3 bed flat",
        "name": "Rafi Test",
        "phone": "+8801712345678",
        "requirement": "3 bed er flat",
        "budget_max": "8000000",
        "urgency": "high",
        "follow_up_date": "2026-12-25",
        "follow_up_note": "sukrobar bikale",
        "language": "banglish",
        **overrides,
    }


async def count(db: AsyncSession, model: Any) -> int:
    return await db.scalar(select(func.count()).select_from(model)) or 0


async def test_extract_returns_fields_and_saves_nothing_to_leads(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    found = await extract(client, headers)

    assert found["status"] == "pending"
    assert found["fields"]["phone"] == "+8801712345678"
    assert found["fields"]["budget_max"] == "8000000"
    assert found["fields"]["name"] is None
    assert found["extraction_ok"] is True
    assert found["duplicates"] == [] and found["already_saved_to"] is None
    assert await count(db_session, Lead) == 0
    assert await count(db_session, Contact) == 0
    assert await count(db_session, Activity) == 0

    reopened = await client.get(f"{CAPTURE}/{found['id']}", headers=headers)
    assert reopened.json() == found


@pytest.mark.parametrize("text", ["", "   \n\t ", "\x00"])
async def test_empty_text_is_refused(
    client: AsyncClient, db_session: AsyncSession, text: str
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    response = await client.post(f"{CAPTURE}/extract", json={"text": text}, headers=headers)
    assert response.status_code == 422
    assert "Paste a conversation first." in response.json()["detail"][0]["msg"]
    assert await count(db_session, ConversationImport) == 0


async def test_length_limit(client: AsyncClient, db_session: AsyncSession) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    await extract(client, headers, ("flat lagbe " * 1000)[:MAX_CHAT_LENGTH])
    response = await client.post(
        f"{CAPTURE}/extract", json={"text": "a" * (MAX_CHAT_LENGTH + 1)}, headers=headers
    )
    assert response.status_code == 422


async def test_sign_in_is_required(client: AsyncClient, db_session: AsyncSession) -> None:
    anything = "00000000-0000-7000-8000-000000000000"
    for method, path in (
        ("POST", "extract"),
        ("GET", anything),
        ("GET", f"{anything}/duplicates"),
        ("POST", f"{anything}/confirm"),
        ("POST", f"{anything}/discard"),
        ("DELETE", f"{anything}/text"),
    ):
        response = await client.request(method, f"{CAPTURE}/{path}")
        assert response.status_code == 401, path


async def test_confirm_creates_lead_contact_and_history(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    found = await extract(client, headers)
    response = await client.post(f"{CAPTURE}/{found['id']}/confirm", json=review(), headers=headers)
    assert response.status_code == 200, response.text
    result = response.json()
    assert result["action"] == "created" and result["already_confirmed"] is False

    lead = (await client.get(f"{LEADS}/{result['lead']['id']}", headers=headers)).json()
    assert lead["title"] == "3 bed flat"
    assert lead["contact"]["full_name"] == "Rafi Test"
    assert lead["contact"]["primary_phone_e164"] == "+8801712345678"
    assert lead["contact"]["preferred_language"] == "banglish"
    assert lead["budget_max"] == "8000000.00"
    assert lead["source"]["code"] == "whatsapp"
    assert lead["tags"] == ["chat-to-lead"]
    assert lead["owner"]["id"] == str(users["rep_a"].id)
    assert lead["team_id"] == str(users["rep_a"].team_id)
    assert lead["last_activity_at"] is not None
    assert lead["score"] is None  # Feature 3 fills this

    history = await client.get(
        "/api/v1/activities", params={"lead_id": lead["id"]}, headers=headers
    )
    (entry,) = history.json()["items"]
    assert entry["type"] == "whatsapp" and entry["direction"] == "inbound"
    assert entry["conversation_import_id"] == found["id"]
    assert CHAT in entry["body"]
    assert "Next follow-up: Fri, 25 Dec 2026" in entry["body"]
    assert entry["extra_metadata"]["follow_up_date"] == "2026-12-25"
    assert entry["extra_metadata"]["urgency"] == "high"

    record = await db_session.get(ConversationImport, found["id"])
    assert record is not None
    assert record.status == "confirmed" and record.confirmed_action == "created"
    assert record.reviewed_fields["name"] == "Rafi Test"  # type: ignore[index]


async def test_second_confirm_returns_the_same_lead(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    found = await extract(client, headers)
    url = f"{CAPTURE}/{found['id']}/confirm"
    first = (await client.post(url, json=review(), headers=headers)).json()
    second = (await client.post(url, json=review(title="Another title"), headers=headers)).json()
    assert second["lead"] == first["lead"]
    assert second["already_confirmed"] is True
    assert await count(db_session, Lead) == 1
    assert await count(db_session, Activity) == 1


async def test_two_confirms_at_the_same_time_save_one_lead(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    found = await extract(client, headers)
    sessions = async_sessionmaker(bind=db_session.bind, expire_on_commit=False, autoflush=False)

    async def confirm_once() -> Any:
        async with sessions() as session:
            return await capture_service.confirm(
                session, users["rep_a"], found["id"], CaptureConfirm(**review())
            )

    results = await asyncio.gather(*(confirm_once() for _ in range(4)))
    assert len({result.lead.id for result in results}) == 1
    assert sorted(result.already_confirmed for result in results) == [False, True, True, True]
    assert await count(db_session, Lead) == 1
    assert await count(db_session, Contact) == 1
    assert await count(db_session, Activity) == 1


async def test_a_failure_during_confirm_saves_nothing(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    found = await extract(client, headers)
    sessions = async_sessionmaker(bind=db_session.bind, expire_on_commit=False, autoflush=False)

    def broken(*args: Any) -> str:
        raise RuntimeError("history entry could not be written")

    with monkeypatch.context() as patch:
        patch.setattr(capture_service, "_activity_body", broken)
        with pytest.raises(RuntimeError):
            async with sessions() as session:
                await capture_service.confirm(
                    session, users["rep_a"], found["id"], CaptureConfirm(**review())
                )
    assert await count(db_session, Lead) == 0
    assert await count(db_session, Contact) == 0
    response = await client.post(f"{CAPTURE}/{found['id']}/confirm", json=review(), headers=headers)
    assert response.status_code == 200


@pytest.mark.parametrize(
    ("change", "message"),
    [
        ({"phone": None, "email": " "}, "Add a phone number or an email"),
        ({"phone": "01712"}, "Not a valid Bangladeshi mobile number"),
        ({"name": ""}, "at least 2 characters"),
        ({"title": ""}, "at least 2 characters"),
        ({"email": "not-an-email"}, "valid email"),
        ({"budget_min": "900", "budget_max": "100"}, "Maximum budget"),
        ({"budget_max": "-5"}, "greater than or equal to 0"),
        ({"follow_up_date": None, "follow_up_time": "10:00"}, "Choose a follow-up date"),
        ({"action": "attach"}, "Choose the lead"),
    ],
)
async def test_invalid_review_is_refused(
    client: AsyncClient, db_session: AsyncSession, change: dict[str, Any], message: str
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    found = await extract(client, headers)
    response = await client.post(
        f"{CAPTURE}/{found['id']}/confirm", json=review(**change), headers=headers
    )
    assert response.status_code == 422
    assert message in response.json()["detail"][0]["msg"]
    assert await count(db_session, Lead) == 0


async def test_attach_adds_history_and_keeps_the_lead_as_it_was(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    existing = await create_lead(client, headers)
    found = await extract(client, headers)

    (duplicate,) = found["duplicates"]
    assert duplicate["can_view"] is True and duplicate["matched_on"] == ["phone"]
    assert [lead["id"] for lead in duplicate["leads"]] == [existing["id"]]

    response = await client.post(
        f"{CAPTURE}/{found['id']}/confirm",
        json=review(action="attach", lead_id=existing["id"], budget_max="100"),
        headers=headers,
    )
    assert response.json()["action"] == "attached"
    lead = (await client.get(f"{LEADS}/{existing['id']}", headers=headers)).json()
    for key in ("title", "budget_min", "budget_max", "requirements", "tags", "contact"):
        assert lead[key] == existing[key]
    assert lead["last_activity_at"] is not None
    assert await count(db_session, Lead) == 1
    assert await count(db_session, Activity) == 1


async def test_new_lead_for_an_existing_contact(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    existing = await create_lead(client, headers)
    found = await extract(client, headers)
    response = await client.post(
        f"{CAPTURE}/{found['id']}/confirm",
        json=review(contact_id=existing["contact"]["id"]),
        headers=headers,
    )
    assert response.status_code == 200, response.text
    assert response.json()["lead"]["id"] != existing["id"]
    assert await count(db_session, Contact) == 1
    assert await count(db_session, ContactIdentifier) == 2


async def test_another_reps_customer_shows_no_lead_details(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    other = await create_lead(client, await login(client, users["rep_b"]))
    headers = await login(client, users["rep_a"])
    found = await extract(client, headers)

    (duplicate,) = found["duplicates"]
    assert duplicate["can_view"] is False
    assert duplicate["leads"] == []
    assert other["title"] not in str(found)

    url = f"{CAPTURE}/{found['id']}/confirm"
    attach = await client.post(
        url, json=review(action="attach", lead_id=other["id"]), headers=headers
    )
    reuse = await client.post(url, json=review(contact_id=other["contact"]["id"]), headers=headers)
    assert attach.status_code == 404 and reuse.status_code == 404
    assert await count(db_session, Activity) == 0

    # A manager of the other team may open that lead, so it is listed for them.
    head = await login(client, users["head_b"])
    assert [lead["id"] for lead in (await extract(client, head))["duplicates"][0]["leads"]] == [
        other["id"]
    ]


async def test_only_the_person_who_pasted_it_can_use_a_chat(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    found = await extract(client, await login(client, users["rep_a"]))
    for name in ("rep_b", "head_a", "admin"):
        headers = await login(client, users[name])
        url = f"{CAPTURE}/{found['id']}"
        assert (await client.get(url, headers=headers)).status_code == 404
        assert (await client.get(f"{url}/duplicates", headers=headers)).status_code == 404
        assert (
            await client.post(f"{url}/confirm", json=review(), headers=headers)
        ).status_code == 404
        assert (await client.post(f"{url}/discard", headers=headers)).status_code == 404
        assert (await client.delete(f"{url}/text", headers=headers)).status_code in (404, 409)
    assert await count(db_session, Lead) == 0


async def test_duplicates_for_a_corrected_phone(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    existing = await create_lead(client, headers)
    found = await extract(client, headers, "flat lagbe")
    url = f"{CAPTURE}/{found['id']}/duplicates"
    matches = (await client.get(url, params={"phone": "০১৭১২৩৪৫৬৭৮"}, headers=headers)).json()
    assert matches[0]["leads"][0]["id"] == existing["id"]
    assert (await client.get(url, params={"phone": "12"}, headers=headers)).status_code == 422


async def test_discard_removes_the_text_and_blocks_confirm(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    found = await extract(client, headers)
    url = f"{CAPTURE}/{found['id']}"
    assert (await client.post(f"{url}/discard", headers=headers)).status_code == 204
    assert (await client.post(f"{url}/discard", headers=headers)).status_code == 204

    record = await db_session.get(ConversationImport, found["id"])
    await db_session.refresh(record)
    assert record is not None and record.status == "discarded"
    assert record.raw_text is None and record.extracted_fields is None
    assert record.normalized_fields is None and record.duplicate_candidates == []

    confirm = await client.post(f"{url}/confirm", json=review(), headers=headers)
    assert confirm.status_code == 409
    assert await count(db_session, Lead) == 0


async def test_chat_text_can_be_deleted_after_saving(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    found = await extract(client, headers)
    url = f"{CAPTURE}/{found['id']}"
    assert (await client.delete(f"{url}/text", headers=headers)).status_code == 409  # not saved yet
    saved = (await client.post(f"{url}/confirm", json=review(), headers=headers)).json()
    assert (await client.post(f"{url}/discard", headers=headers)).status_code == 409

    # Someone else in the company may not delete it. The team head can open the lead, so may.
    stranger = await login(client, users["rep_b"])
    assert (await client.delete(f"{url}/text", headers=stranger)).status_code == 404
    head = await login(client, users["head_a"])
    assert (await client.delete(f"{url}/text", headers=head)).status_code == 204

    entry = (
        await client.get(
            "/api/v1/activities", params={"lead_id": saved["lead"]["id"]}, headers=headers
        )
    ).json()["items"][0]
    assert "01712-345678" not in entry["body"]
    assert "The chat text was deleted." in entry["body"]
    assert "Next follow-up: Fri, 25 Dec 2026" in entry["body"]
    reopened = (await client.get(url, headers=headers)).json()
    assert reopened["raw_text"] is None
    assert reopened["confirmed_lead"]["id"] == saved["lead"]["id"]


async def test_same_chat_again(client: AsyncClient, db_session: AsyncSession) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    first = await extract(client, headers)
    again = await extract(client, headers, channel="messenger")
    assert again["id"] == first["id"] and again["channel"] == "messenger"

    saved = (
        await client.post(f"{CAPTURE}/{first['id']}/confirm", json=review(), headers=headers)
    ).json()
    third = await extract(client, headers)
    assert third["id"] != first["id"]
    assert third["already_saved_to"]["id"] == saved["lead"]["id"]

    # A rep who may not open that lead is not told about it.
    other = await extract(client, await login(client, users["rep_b"]))
    assert other["already_saved_to"] is None


async def test_an_extractor_failure_opens_an_empty_form(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    class Broken:
        async def extract(self, *args: Any, **kwargs: Any) -> Any:
            raise TimeoutError

    monkeypatch.setattr(lead_extraction, "get_lead_extractor", Broken)
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    found = await extract(client, headers)
    assert found["extraction_ok"] is False
    assert all(value is None for value in found["fields"].values())
    response = await client.post(f"{CAPTURE}/{found['id']}/confirm", json=review(), headers=headers)
    assert response.status_code == 200


@pytest.mark.parametrize(
    ("channel", "activity", "source"),
    [("messenger", "messenger", "messenger"), ("sms", "sms", "other"), ("other", "note", "other")],
)
async def test_channel_sets_source_and_history_type(
    client: AsyncClient, db_session: AsyncSession, channel: str, activity: str, source: str
) -> None:
    from app.models.lead import LeadSource

    users = await seed_org(db_session)
    db_session.add_all(
        [LeadSource(code="messenger", label="Messenger"), LeadSource(code="other", label="Other")]
    )
    await db_session.commit()
    headers = await login(client, users["rep_a"])
    found = await extract(client, headers, channel=channel)
    saved = (
        await client.post(f"{CAPTURE}/{found['id']}/confirm", json=review(), headers=headers)
    ).json()
    lead = (await client.get(f"{LEADS}/{saved['lead']['id']}", headers=headers)).json()
    assert lead["source"]["code"] == source
    entry = await db_session.scalar(select(Activity))
    assert entry is not None and entry.type == activity


async def test_the_engine_is_reported(
    client: AsyncClient, db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    settings = f"{CAPTURE}/settings"
    assert (await client.get(settings)).status_code == 401
    assert (await client.get(settings, headers=headers)).json() == {"engine": "rules"}
    found = await extract(client, headers)
    assert (found["engine"], found["fallback_reason"]) == ("rules", None)

    class OutOfQuota:
        async def extract(self, *args: Any, **kwargs: Any) -> Any:
            raise lead_extraction.ExtractorUnavailable("quota")

    class Works:
        async def extract(self, *args: Any, **kwargs: Any) -> Any:
            return {"name": {"text": "Rafi Test", "confidence": 0.9}}

    monkeypatch.setattr(lead_extraction, "gemini_enabled", lambda: True)
    for fake, engine, reason in ((OutOfQuota, "rules", "quota"), (Works, "gemini", None)):
        monkeypatch.setattr(lead_extraction, "get_gemini_extractor", fake)
        found = await extract(client, headers)
        assert (found["engine"], found["fallback_reason"]) == (engine, reason)
        reopened = (await client.get(f"{CAPTURE}/{found['id']}", headers=headers)).json()
        assert (reopened["engine"], reopened["fallback_reason"]) == (engine, reason)
