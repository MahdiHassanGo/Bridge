from uuid import UUID

from sqlalchemy import select

from app.models.activity import Activity
from app.models.deal import Deal
from app.models.mixins import utcnow
from tests.integration.test_leads import create_lead, login, seed_org
from tests.integration.test_pipeline import _seed_pipeline


async def test_story_so_far_permissions_and_current_timeline(client, db_session):
    users = await seed_org(db_session)
    await _seed_pipeline(db_session)
    owner = await login(client, users["rep_a"])
    manager = await login(client, users["head_a"])
    outsider = await login(client, users["rep_b"])
    lead = await create_lead(client, owner, title="Story demo")
    deal = await db_session.scalar(select(Deal.id).where(Deal.lead_id == UUID(lead["id"])))
    assert deal is not None
    lead_url = f"/api/v1/story-so-far/leads/{lead['id']}"
    deal_url = f"/api/v1/story-so-far/deals/{deal}"
    assert (await client.post(lead_url)).status_code == 401
    assert (await client.post(lead_url, headers=outsider)).status_code == 404
    assert (await client.post(deal_url, headers=outsider)).status_code == 404
    assert (await client.post(lead_url, headers=owner)).json()["story"] is None

    note = await client.post(
        "/api/v1/activities",
        headers=owner,
        json={
            "type": "note",
            "lead_id": lead["id"],
            "body": (
                "Requirement: Needs SSO.\nObjection: Price is too high.\n"
                "Decision: Agreed to a pilot.\nOpen question: Who approves the budget?"
            ),
        },
    )
    assert note.status_code == 201
    db_session.add(
        Activity(
            type="note",
            deal_id=deal,
            body="Decision: Pilot starts Monday.",
            occurred_at=utcnow(),
        )
    )
    await db_session.commit()

    result = await client.post(lead_url, headers=manager)
    assert result.headers["cache-control"] == "no-store"
    assert result.json()["source"] == "rules"
    story = result.json()["story"]
    assert story["requirements"] == ["Requirement: Needs SSO."]
    assert story["objections"] == ["Objection: Price is too high."]
    assert story["decisions"] == ["Decision: Agreed to a pilot."]
    assert story["open_questions"] == ["Open question: Who approves the budget?"]
    deal_story = (await client.post(deal_url, headers=manager)).json()
    assert deal_story["activities_used"] == 2
    assert "Decision: Pilot starts Monday." in deal_story["story"]["decisions"]

    assert (
        await client.delete(f"/api/v1/activities/{note.json()['id']}", headers=owner)
    ).status_code == 204
    assert (await client.post(lead_url, headers=owner)).json()["story"] is None
