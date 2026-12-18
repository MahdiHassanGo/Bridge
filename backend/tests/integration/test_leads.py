"""Feature 1: Lead & Contact Management, against real PostgreSQL."""

import uuid

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.contact import Contact, ContactIdentifier
from app.models.lead import Lead, LeadSource
from app.models.team import Team
from app.models.user import User, UserRole

PASSWORD = "Password123!"
LEADS = "/api/v1/leads"
CONTACTS = "/api/v1/contacts"


def make_user(email: str, role: UserRole = UserRole.SALES_REP, **kwargs) -> User:  # type: ignore[no-untyped-def]
    return User(
        email=email,
        full_name=email.split("@")[0].replace(".", " ").title(),
        hashed_password=hash_password(PASSWORD),
        role=role,
        **kwargs,
    )


async def login(client: AsyncClient, user: User) -> dict[str, str]:
    response = await client.post(
        "/api/v1/auth/login", json={"email": user.email, "password": PASSWORD}
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


async def seed_org(db: AsyncSession) -> dict[str, User]:
    """Admin, two team heads with one rep each, and one rep without a team."""
    admin = make_user("admin@example.com", UserRole.ADMIN)
    head_a = make_user("head.a@example.com", UserRole.MANAGER)
    head_b = make_user("head.b@example.com", UserRole.MANAGER)
    team_a = Team(name="Team A", lead=head_a)
    team_b = Team(name="Team B", lead=head_b)
    rep_a = make_user("rep.a@example.com", team=team_a)
    rep_b = make_user("rep.b@example.com", team=team_b)
    loner = make_user("loner@example.com")
    db.add_all([admin, head_a, head_b, team_a, team_b, rep_a, rep_b, loner])
    db.add_all([LeadSource(code="whatsapp", label="WhatsApp"), LeadSource(code="x", label="X")])
    await db.commit()
    return {
        "admin": admin,
        "head_a": head_a,
        "head_b": head_b,
        "rep_a": rep_a,
        "rep_b": rep_b,
        "loner": loner,
    }


def lead_body(title: str = "3 bed flat in Dhanmondi", **overrides) -> dict:  # type: ignore[no-untyped-def]
    body = {
        "title": title,
        "contact": {
            "full_name": "Rahim Uddin",
            "phone": "01712-345678",
            "email": "Rahim@Example.com",
            "company_name": "Uddin Traders",
        },
        "requirements": "South facing, lift, parking",
        "budget_min": "7000000.00",
        "budget_max": "8000000.00",
        "tags": ["Flat", "urgent"],
    }
    body.update(overrides)
    return body


async def create_lead(client: AsyncClient, headers: dict[str, str], **overrides) -> dict:  # type: ignore[no-untyped-def]
    response = await client.post(LEADS, json=lead_body(**overrides), headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


async def test_create_lead_with_new_contact_normalizes_and_assigns_to_creator(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    source = (
        await db_session.execute(select(LeadSource).where(LeadSource.code == "whatsapp"))
    ).scalar_one()

    lead = await create_lead(client, headers, source_id=source.id)

    assert lead["status"] == "new"
    assert lead["version"] == 1
    assert lead["currency"] == "BDT"
    assert lead["budget_max"] == "8000000.00"
    assert lead["tags"] == ["flat", "urgent"]
    assert lead["owner"]["id"] == str(users["rep_a"].id)
    assert lead["team_id"] == str(users["rep_a"].team_id)
    assert lead["source"]["code"] == "whatsapp"
    assert lead["company"]["name"] == "Uddin Traders"
    assert lead["contact"]["primary_phone_e164"] == "+8801712345678"
    assert lead["contact"]["primary_email"] == "rahim@example.com"

    identifiers = (
        (
            await db_session.execute(
                select(ContactIdentifier).where(
                    ContactIdentifier.contact_id == uuid.UUID(lead["contact"]["id"])
                )
            )
        )
        .scalars()
        .all()
    )
    assert {(i.kind, i.value_raw, i.value_normalized, i.is_primary) for i in identifiers} == {
        ("phone", "01712-345678", "+8801712345678", True),
        # EmailStr already lower-cases the domain part before the value reaches the service.
        ("email", "Rahim@example.com", "rahim@example.com", True),
    }
    stored = (
        await db_session.execute(select(Lead).where(Lead.id == uuid.UUID(lead["id"])))
    ).scalar_one()
    assert stored.created_by == users["rep_a"].id


async def test_create_lead_for_existing_contact_and_company_reuse(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    first = await create_lead(client, headers)

    response = await client.post(
        LEADS,
        json={"title": "Second flat", "contact_id": first["contact"]["id"]},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    second = response.json()
    assert second["contact"]["id"] == first["contact"]["id"]
    assert second["company"]["id"] == first["company"]["id"]

    # Same company name in a different case reuses the company row.
    third = await create_lead(
        client,
        headers,
        contact={"full_name": "Karim Mia", "phone": "01812345678", "company_name": "uddin traders"},
    )
    assert third["company"]["id"] == first["company"]["id"]

    # Another rep cannot attach a lead to a contact they cannot see.
    other = await login(client, users["rep_b"])
    hidden = await client.post(
        LEADS, json={"title": "Poach", "contact_id": first["contact"]["id"]}, headers=other
    )
    assert hidden.status_code == 404


async def test_create_lead_validation_errors(client: AsyncClient, db_session: AsyncSession) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])

    bad_phone = await client.post(
        LEADS,
        json=lead_body(contact={"full_name": "Rahim Uddin", "phone": "12345"}),
        headers=headers,
    )
    assert bad_phone.status_code == 422

    no_contact = await client.post(LEADS, json={"title": "No contact"}, headers=headers)
    assert no_contact.status_code == 422

    bad_budget = await client.post(
        LEADS, json=lead_body(budget_min="900", budget_max="100"), headers=headers
    )
    assert bad_budget.status_code == 422

    bad_source = await client.post(LEADS, json=lead_body(source_id=9999), headers=headers)
    assert bad_source.status_code == 422
    assert bad_source.json()["detail"] == "Unknown lead source."

    missing_contact = await client.post(
        LEADS, json={"title": "Ghost", "contact_id": str(uuid.uuid4())}, headers=headers
    )
    assert missing_contact.status_code == 404

    # Nothing was half-saved by the failed requests.
    assert (await db_session.execute(select(Lead))).scalars().all() == []
    assert (await db_session.execute(select(Contact))).scalars().all() == []


async def test_lead_visibility_by_role(client: AsyncClient, db_session: AsyncSession) -> None:
    users = await seed_org(db_session)
    lead_a = await create_lead(client, await login(client, users["rep_a"]), title="Lead A")
    lead_b = await create_lead(
        client,
        await login(client, users["rep_b"]),
        title="Lead B",
        contact={"full_name": "Karim Mia", "phone": "01812345678"},
    )

    async def titles(user: User) -> list[str]:
        response = await client.get(LEADS, headers=await login(client, user))
        assert response.status_code == 200, response.text
        return sorted(item["title"] for item in response.json()["items"])

    assert await titles(users["rep_a"]) == ["Lead A"]
    assert await titles(users["rep_b"]) == ["Lead B"]
    assert await titles(users["head_a"]) == ["Lead A"]
    assert await titles(users["head_b"]) == ["Lead B"]
    assert await titles(users["loner"]) == []
    assert await titles(users["admin"]) == ["Lead A", "Lead B"]

    rep_a = await login(client, users["rep_a"])
    for method, url, body in (
        ("GET", f"{LEADS}/{lead_b['id']}", None),
        ("PATCH", f"{LEADS}/{lead_b['id']}", {"version": 1, "title": "Hijacked"}),
        ("DELETE", f"{LEADS}/{lead_b['id']}", None),
        ("GET", f"{CONTACTS}/{lead_b['contact']['id']}", None),
    ):
        response = await client.request(method, url, json=body, headers=rep_a)
        assert response.status_code == 404, (method, url, response.text)

    own = await client.get(f"{LEADS}/{lead_a['id']}", headers=rep_a)
    assert own.status_code == 200


async def test_search_filters_and_keyset_pagination(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    for index in range(5):
        await create_lead(
            client,
            headers,
            title=f"Lead {index}",
            contact={
                "full_name": f"Customer {index}",
                "phone": f"0171234567{index}",
                "company_name": "Acme 100%" if index == 0 else None,
            },
        )

    seen: list[str] = []
    cursor = None
    for _ in range(3):
        params = {"limit": 2, **({"cursor": cursor} if cursor else {})}
        page = (await client.get(LEADS, params=params, headers=headers)).json()
        seen += [item["title"] for item in page["items"]]
        cursor = page["next_cursor"]
        if cursor is None:
            break
    assert seen == ["Lead 4", "Lead 3", "Lead 2", "Lead 1", "Lead 0"]
    assert cursor is None

    async def search(**params) -> list[str]:  # type: ignore[no-untyped-def]
        response = await client.get(LEADS, params=params, headers=headers)
        assert response.status_code == 200, response.text
        return sorted(item["title"] for item in response.json()["items"])

    assert await search(q="customer 3") == ["Lead 3"]
    assert await search(q="+88017123456") == [f"Lead {i}" for i in range(5)]
    assert await search(q="5672") == ["Lead 2"]
    assert await search(q="acme") == ["Lead 0"]
    assert await search(q="100%") == ["Lead 0"]
    assert await search(q="%") == ["Lead 0"]  # a literal percent sign, not a wildcard
    assert await search(q="zzz") == []

    lead_0 = (await client.get(LEADS, params={"q": "Lead 0"}, headers=headers)).json()["items"][0]
    patched = await client.patch(
        f"{LEADS}/{lead_0['id']}", json={"version": 1, "status": "qualified"}, headers=headers
    )
    assert patched.status_code == 200, patched.text
    assert await search(status="qualified") == ["Lead 0"]
    assert len(await search(status="new")) == 4
    assert (await client.get(LEADS, params={"status": "won"}, headers=headers)).status_code == 422
    assert (await client.get(LEADS, params={"cursor": "junk"}, headers=headers)).status_code == 400


async def test_update_lead_uses_optimistic_locking(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    lead = await create_lead(client, headers)
    url = f"{LEADS}/{lead['id']}"

    updated = await client.patch(
        url,
        json={"version": 1, "title": "Updated title", "tags": ["Hot"], "requirements": None},
        headers=headers,
    )
    assert updated.status_code == 200, updated.text
    body = updated.json()
    assert body["version"] == 2
    assert body["title"] == "Updated title"
    assert body["tags"] == ["hot"]
    assert body["requirements"] is None
    assert body["budget_max"] == "8000000.00"  # untouched fields are kept

    stale = await client.patch(url, json={"version": 1, "title": "Stale write"}, headers=headers)
    assert stale.status_code == 409
    assert (await client.get(url, headers=headers)).json()["title"] == "Updated title"

    bad_budget = await client.patch(url, json={"version": 2, "budget_max": "1"}, headers=headers)
    assert bad_budget.status_code == 422

    converted = await client.patch(url, json={"version": 2, "status": "converted"}, headers=headers)
    assert converted.status_code == 200, converted.text
    assert converted.json()["status"] == "converted"
    assert converted.json()["converted_at"] is not None


async def test_assignment_rules(client: AsyncClient, db_session: AsyncSession) -> None:
    users = await seed_org(db_session)
    rep_a = await login(client, users["rep_a"])
    head_a = await login(client, users["head_a"])
    admin = await login(client, users["admin"])
    lead = await create_lead(client, rep_a)
    url = f"{LEADS}/{lead['id']}/assign"

    # A rep cannot hand a lead to someone else, at create time or later.
    forbidden = await client.post(
        url, json={"owner_id": str(users["rep_b"].id), "version": 1}, headers=rep_a
    )
    assert forbidden.status_code == 403
    forbidden_create = await client.post(
        LEADS, json=lead_body(owner_id=str(users["rep_b"].id)), headers=rep_a
    )
    assert forbidden_create.status_code == 403

    # A team head cannot assign outside the teams they lead.
    outside = await client.post(
        url, json={"owner_id": str(users["rep_b"].id), "version": 1}, headers=head_a
    )
    assert outside.status_code == 404

    stale = await client.post(
        url, json={"owner_id": str(users["head_a"].id), "version": 7}, headers=head_a
    )
    assert stale.status_code == 409

    # Admin moves the lead to Team B: owner, team and the contact all follow.
    moved = await client.post(
        url, json={"owner_id": str(users["rep_b"].id), "version": 1}, headers=admin
    )
    assert moved.status_code == 200, moved.text
    assert moved.json()["owner"]["id"] == str(users["rep_b"].id)
    assert moved.json()["team_id"] == str(users["rep_b"].team_id)
    assert moved.json()["version"] == 2

    rep_b = await login(client, users["rep_b"])
    assert (await client.get(f"{LEADS}/{lead['id']}", headers=rep_b)).status_code == 200
    contact = await client.get(f"{CONTACTS}/{lead['contact']['id']}", headers=rep_b)
    assert contact.status_code == 200
    assert contact.json()["owner"]["id"] == str(users["rep_b"].id)
    assert (await client.get(f"{LEADS}/{lead['id']}", headers=rep_a)).status_code == 404
    assert (await client.get(f"{LEADS}/{lead['id']}", headers=head_a)).status_code == 404

    # A manager can create a lead directly for a rep of their team.
    for_rep = await client.post(
        LEADS,
        json=lead_body(
            title="For my rep",
            owner_id=str(users["rep_a"].id),
            contact={"full_name": "Selina Akter", "phone": "01912345678"},
        ),
        headers=head_a,
    )
    assert for_rep.status_code == 201, for_rep.text
    assert for_rep.json()["owner"]["id"] == str(users["rep_a"].id)
    assert for_rep.json()["team_id"] == str(users["rep_a"].team_id)


async def test_soft_delete_lead_and_contact_guard(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])
    lead = await create_lead(client, headers)
    contact_url = f"{CONTACTS}/{lead['contact']['id']}"

    blocked = await client.delete(contact_url, headers=headers)
    assert blocked.status_code == 409

    deleted = await client.delete(f"{LEADS}/{lead['id']}", headers=headers)
    assert deleted.status_code == 204
    assert (await client.get(f"{LEADS}/{lead['id']}", headers=headers)).status_code == 404
    assert (await client.get(LEADS, headers=headers)).json()["items"] == []

    # The row is kept for history and analytics.
    kept = await db_session.execute(
        select(Lead).where(Lead.id == uuid.UUID(lead["id"])).execution_options(include_deleted=True)
    )
    assert kept.scalar_one().deleted_at is not None

    assert (await client.delete(contact_url, headers=headers)).status_code == 204
    assert (await client.get(contact_url, headers=headers)).status_code == 404


async def test_contact_crud_and_identifier_sync(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    headers = await login(client, users["rep_a"])

    created = await client.post(
        CONTACTS,
        json={"full_name": "Selina Akter", "phone": "০১৯১২৩৪৫৬৭৮", "preferred_language": "bn"},
        headers=headers,
    )
    assert created.status_code == 201, created.text
    contact = created.json()
    assert contact["primary_phone_e164"] == "+8801912345678"
    assert contact["owner"]["id"] == str(users["rep_a"].id)
    url = f"{CONTACTS}/{contact['id']}"

    updated = await client.patch(
        url,
        json={"phone": "+8801812345678", "email": "selina@example.com", "company_name": "Akter Co"},
        headers=headers,
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["primary_phone_e164"] == "+8801812345678"
    assert updated.json()["primary_email"] == "selina@example.com"
    assert updated.json()["company"]["name"] == "Akter Co"
    assert updated.json()["full_name"] == "Selina Akter"

    cleared = await client.patch(url, json={"phone": None, "company_name": ""}, headers=headers)
    assert cleared.status_code == 200, cleared.text
    assert cleared.json()["primary_phone_e164"] is None
    assert cleared.json()["company"] is None

    identifiers = (
        (
            await db_session.execute(
                select(ContactIdentifier).where(
                    ContactIdentifier.contact_id == uuid.UUID(contact["id"])
                )
            )
        )
        .scalars()
        .all()
    )
    assert [(i.kind, i.value_normalized) for i in identifiers] == [("email", "selina@example.com")]

    listed = await client.get(CONTACTS, params={"q": "selina"}, headers=headers)
    assert [item["id"] for item in listed.json()["items"]] == [contact["id"]]
    assert (await client.patch(url, json={"phone": "123"}, headers=headers)).status_code == 422


async def test_duplicates_are_flagged_across_teams_but_never_blocked(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    rep_a = await login(client, users["rep_a"])
    rep_b = await login(client, users["rep_b"])
    lead = await create_lead(client, rep_a)

    own = await client.get(
        f"{CONTACTS}/duplicates", params={"phone": "+880 1712 345678"}, headers=rep_a
    )
    assert own.status_code == 200, own.text
    assert own.json() == [
        {
            "contact_id": lead["contact"]["id"],
            "full_name": "Rahim Uddin",
            "company_name": "Uddin Traders",
            "owner_name": "Rep A",
            "matched_on": ["phone"],
            "can_view": True,
        }
    ]

    # Another team is warned, sees who owns the customer, but cannot open the record.
    other = await client.get(
        f"{CONTACTS}/duplicates",
        params={"phone": "01712345678", "email": "RAHIM@example.com"},
        headers=rep_b,
    )
    assert other.status_code == 200, other.text
    assert len(other.json()) == 1
    assert sorted(other.json()[0]["matched_on"]) == ["email", "phone"]
    assert other.json()[0]["can_view"] is False
    assert other.json()[0]["owner_name"] == "Rep A"

    # A shared phone is allowed: the second contact is created anyway.
    shared = await client.post(
        CONTACTS, json={"full_name": "Rahim's Brother", "phone": "01712345678"}, headers=rep_b
    )
    assert shared.status_code == 201, shared.text
    both = await client.get(
        f"{CONTACTS}/duplicates", params={"phone": "01712345678"}, headers=rep_b
    )
    assert len(both.json()) == 2
    excluding = await client.get(
        f"{CONTACTS}/duplicates",
        params={"phone": "01712345678", "exclude_contact_id": shared.json()["id"]},
        headers=rep_b,
    )
    assert [m["contact_id"] for m in excluding.json()] == [lead["contact"]["id"]]

    assert (await client.get(f"{CONTACTS}/duplicates", headers=rep_a)).json() == []
    invalid = await client.get(f"{CONTACTS}/duplicates", params={"phone": "12"}, headers=rep_a)
    assert invalid.status_code == 422


async def test_lead_sources_endpoint_lists_active_sources(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    users = await seed_org(db_session)
    inactive = LeadSource(code="old", label="Old", is_active=False)
    db_session.add(inactive)
    await db_session.commit()

    response = await client.get(f"{LEADS}/sources", headers=await login(client, users["rep_a"]))
    assert response.status_code == 200, response.text
    assert [source["code"] for source in response.json()] == ["whatsapp", "x"]
