"""Public landing page enquiries, against real PostgreSQL."""

from collections.abc import Iterator

import pytest
from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.v1.endpoints import public_leads
from app.core.security import hash_password
from app.models.contact import Contact
from app.models.lead import Lead, LeadSource
from app.models.team import Team
from app.models.user import User, UserRole

URL = "/api/v1/public/leads"
PASSWORD = "Password123!"


@pytest.fixture(autouse=True)
def fresh_limits() -> Iterator[None]:
    public_leads.per_visitor_limit.reset()
    public_leads.overall_limit.reset()
    yield
    public_leads.per_visitor_limit.reset()
    public_leads.overall_limit.reset()


def body(**overrides) -> dict:  # type: ignore[no-untyped-def]
    return {
        "full_name": " Nadia Islam ",
        "phone": "০১৭১২-৩৪৫৬৭৮",
        "email": "Nadia@Example.com",
        "company_name": "Islam Traders",
        "message": "We have 12 reps.",
        "website": "",
        **overrides,
    }


async def login(client: AsyncClient, user: User) -> dict[str, str]:
    response = await client.post(
        "/api/v1/auth/login", json={"email": user.email, "password": PASSWORD}
    )
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


async def lead_count(db: AsyncSession) -> int:
    return await db.scalar(select(func.count()).select_from(Lead)) or 0


async def test_enquiry_becomes_an_unassigned_lead_that_an_admin_can_assign(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    def user(email: str, role: UserRole, **kwargs) -> User:  # type: ignore[no-untyped-def]
        return User(
            email=email,
            full_name=email.split("@")[0],
            hashed_password=hash_password(PASSWORD),
            role=role,
            **kwargs,
        )

    admin = user("admin@example.com", UserRole.ADMIN)
    head = user("head@example.com", UserRole.MANAGER)
    team = Team(name="Team A", lead=head)
    rep = user("rep@example.com", UserRole.SALES_REP, team=team)
    db_session.add_all([admin, head, team, rep, LeadSource(code="website", label="Website")])
    await db_session.commit()

    response = await client.post(URL, json=body())
    assert response.status_code == 201, response.text
    assert response.json() == {"status": "received"}

    for hidden_from in (head, rep):
        listed = await client.get("/api/v1/leads", headers=await login(client, hidden_from))
        assert listed.json()["items"] == []

    admin_headers = await login(client, admin)
    [lead] = (await client.get("/api/v1/leads", headers=admin_headers)).json()["items"]
    assert lead["title"] == "Website enquiry: Islam Traders"
    assert lead["status"] == "new"
    assert lead["source"]["code"] == "website"
    assert lead["tags"] == ["landing-page"]
    assert lead["requirements"] == "We have 12 reps."
    assert lead["owner"] is None and lead["team_id"] is None
    assert lead["company"]["name"] == "Islam Traders"
    assert lead["contact"]["full_name"] == "Nadia Islam"
    assert lead["contact"]["primary_phone_e164"] == "+8801712345678"
    assert lead["contact"]["primary_email"] == "nadia@example.com"

    assigned = await client.post(
        f"/api/v1/leads/{lead['id']}/assign",
        json={"owner_id": str(rep.id), "version": lead["version"]},
        headers=admin_headers,
    )
    assert assigned.status_code == 200, assigned.text
    mine = await client.get("/api/v1/leads", headers=await login(client, rep))
    assert [item["id"] for item in mine.json()["items"]] == [lead["id"]]


async def test_caller_cannot_set_internal_fields(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    response = await client.post(
        URL, json=body(status="converted", tags=["vip"], source_id=99, owner_id="x", score=100)
    )
    assert response.status_code == 201, response.text
    lead = (await db_session.execute(select(Lead))).scalar_one()
    assert (lead.status, lead.tags, lead.source_id, lead.owner_id, lead.score) == (
        "new",
        ["landing-page"],
        None,
        None,
        None,
    )


async def test_honeypot_and_repeat_answer_the_same_but_save_nothing(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    bot = await client.post(URL, json=body(website="http://spam.example"))
    assert (bot.status_code, bot.json()) == (201, {"status": "received"})
    assert await lead_count(db_session) == 0

    first = await client.post(URL, json=body())
    repeat = await client.post(URL, json=body(phone="+8801712345678"))
    assert (repeat.status_code, repeat.json()) == (first.status_code, first.json())
    assert await lead_count(db_session) == 1

    await client.post(URL, json=body(message="One more question."))
    assert await lead_count(db_session) == 2


@pytest.mark.parametrize(
    "overrides",
    [
        {"phone": None, "email": " "},
        {"phone": "0123"},
        {"email": "not-an-email"},
        {"full_name": " \x00 "},
        {"full_name": "a" * 161},
        {"message": "a" * 2001},
    ],
)
async def test_invalid_enquiries_are_rejected(
    client: AsyncClient, db_session: AsyncSession, overrides: dict
) -> None:
    assert (await client.post(URL, json=body(**overrides))).status_code == 422
    assert await db_session.scalar(select(func.count()).select_from(Contact)) == 0


async def test_nul_characters_are_removed_and_one_contact_detail_is_enough(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    response = await client.post(
        URL, json=body(email=None, company_name=None, message="Hi\x00 there")
    )
    assert response.status_code == 201, response.text
    lead = (await db_session.execute(select(Lead))).scalar_one()
    assert (lead.title, lead.requirements) == ("Website enquiry: Nadia Islam", "Hi there")


async def test_sixth_valid_request_is_limited_but_mistakes_do_not_count(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    for _ in range(6):
        assert (await client.post(URL, json=body(phone="0123"))).status_code == 422
    for number in range(5):
        response = await client.post(URL, json=body(message=f"Message {number}"))
        assert response.status_code == 201
    limited = await client.post(URL, json=body(message="Message 5"))
    assert limited.status_code == 429
    assert int(limited.headers["Retry-After"]) > 0
    assert await lead_count(db_session) == 5
