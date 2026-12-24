"""Feature 3: Smart Lead Scoring & Prioritization tests."""

from __future__ import annotations

import uuid
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from typing import Any

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.activity import Activity, ActivityType
from app.models.lead import Lead
from app.models.user import User, UserRole
from app.services.lead_scoring import (
    HOT_THRESHOLD,
    WARM_THRESHOLD,
    apply_lead_score,
    classify_band,
    compute_lead_score,
)

NOW = datetime(2026, 12, 24, 12, 0, tzinfo=UTC)
PASSWORD = "Password123!"
LEADS = "/api/v1/leads"
ACTIVITIES = "/api/v1/activities"
SCORING = "/api/v1/lead-scoring"


def make_lead(**overrides: Any) -> Lead:
    values: dict[str, Any] = {
        "title": "Flat in Dhanmondi",
        "status": "new",
        "currency": "BDT",
        "tags": [],
        "requirements": None,
        "budget_min": None,
        "budget_max": None,
    }
    values.update(overrides)
    return Lead(**values)


def make_activity(
    activity_type: str = ActivityType.CALL.value,
    *,
    days_ago: float = 0,
    deleted: bool = False,
) -> Activity:
    return Activity(
        type=activity_type,
        occurred_at=NOW - timedelta(days=days_ago),
        deleted_at=NOW if deleted else None,
    )


def factor_points(result: Any) -> dict[str, int]:
    return {factor["key"]: factor["points"] for factor in result.breakdown["factors"]}


# ---------------------------------------------------------------------------
# Pure scoring engine tests
# ---------------------------------------------------------------------------


def test_empty_lead_scores_zero_and_cold() -> None:
    result = compute_lead_score(make_lead(), (), now=NOW)

    assert result.score == 0
    assert result.band == "cold"
    assert factor_points(result) == {
        "budget": 0,
        "requirements_clarity": 0,
        "urgency_interest": 0,
        "engagement": 0,
    }
    assert result.breakdown["total"] == 0
    assert result.breakdown["band"] == "cold"
    assert result.breakdown["model_version"] == "rules-v1"
    assert len(result.breakdown["factors"]) == 4
    assert all(factor["reason"] for factor in result.breakdown["factors"])


@pytest.mark.parametrize(
    ("score", "band"),
    [
        (0, "cold"),
        (39, "cold"),
        (40, "warm"),
        (74, "warm"),
        (75, "hot"),
        (100, "hot"),
    ],
)
def test_band_thresholds(score: int, band: str) -> None:
    assert classify_band(score) == band


def test_band_constants_match_requirements() -> None:
    assert HOT_THRESHOLD == 75
    assert WARM_THRESHOLD == 40


def test_detailed_hot_lead_reaches_high_score_with_full_breakdown() -> None:
    lead = make_lead(
        budget_min=Decimal("7000000.00"),
        budget_max=Decimal("8000000.00"),
        requirements=(
            "Need a 3 bedroom south-facing flat in Dhanmondi with parking, lift and "
            "handover within 7 days. Ready to buy urgently, please arrange a site visit "
            "and send the quotation today. Budget is 80 lakh, payment through bank loan."
        ),
        tags=["urgent", "vip"],
    )
    activities = [
        make_activity(ActivityType.MEETING.value, days_ago=1),
        make_activity(ActivityType.CALL.value, days_ago=2),
        make_activity(ActivityType.EMAIL.value, days_ago=3),
        make_activity(ActivityType.CALL.value, days_ago=4),
        make_activity(ActivityType.CALL.value, days_ago=5),
    ]

    result = compute_lead_score(lead, activities, now=NOW)

    assert result.score >= HOT_THRESHOLD
    assert result.band == "hot"
    points = factor_points(result)
    assert points["budget"] == 30
    assert points["requirements_clarity"] == 25
    assert points["urgency_interest"] == 20
    assert points["engagement"] == 25
    assert result.breakdown["total"] == result.score == 100
    assert result.breakdown["summary"].startswith("Hot lead (100/100)")


def test_warm_lead_sits_between_cold_and_hot() -> None:
    lead = make_lead(
        budget_max=Decimal("2000000.00"),
        requirements="Looking for a 3 bed flat in Dhanmondi with parking",
    )
    result = compute_lead_score(lead, (), now=NOW)

    assert WARM_THRESHOLD <= result.score < HOT_THRESHOLD
    assert result.band == "warm"
    assert factor_points(result)["budget"] == 24
    assert factor_points(result)["requirements_clarity"] > 0
    assert factor_points(result)["urgency_interest"] > 0


def test_vague_low_budget_lead_is_cold() -> None:
    lead = make_lead(requirements="need a flat", tags=[])
    result = compute_lead_score(lead, (), now=NOW)

    assert result.score < WARM_THRESHOLD
    assert result.band == "cold"
    assert factor_points(result)["budget"] == 0
    assert factor_points(result)["requirements_clarity"] <= 5


def test_bdt_budget_tiers_use_lakh_and_crore_scale() -> None:
    no_budget = compute_lead_score(make_lead(), (), now=NOW)
    one_lakh = compute_lead_score(make_lead(budget_min=Decimal("100000")), (), now=NOW)
    ten_lakh = compute_lead_score(make_lead(budget_max=Decimal("1000000")), (), now=NOW)
    fifty_lakh = compute_lead_score(make_lead(budget_max=Decimal("5000000")), (), now=NOW)
    one_crore = compute_lead_score(make_lead(budget_max=Decimal("10000000")), (), now=NOW)

    assert factor_points(no_budget)["budget"] == 0
    assert factor_points(one_lakh)["budget"] == 6
    assert factor_points(ten_lakh)["budget"] == 18
    assert factor_points(fifty_lakh)["budget"] == 30
    assert factor_points(one_crore)["budget"] == 30
    # Higher budget strictly increases score when all other factors are equal.
    assert (
        factor_points(no_budget)["budget"]
        < factor_points(one_lakh)["budget"]
        < factor_points(ten_lakh)["budget"]
        < factor_points(fifty_lakh)["budget"]
    )
    budget_factor = next(f for f in one_crore.breakdown["factors"] if f["key"] == "budget")
    assert "crore" in budget_factor["reason"]


def test_budget_uses_higher_of_min_and_max() -> None:
    lead = make_lead(budget_min=Decimal("100000"), budget_max=Decimal("5000000"))
    result = compute_lead_score(lead, (), now=NOW)

    assert factor_points(result)["budget"] == 30


def test_requirements_clarity_increases_with_detail() -> None:
    empty = compute_lead_score(make_lead(requirements=None), (), now=NOW)
    vague = compute_lead_score(make_lead(requirements="Need a house"), (), now=NOW)
    detailed = compute_lead_score(
        make_lead(
            requirements=(
                "Looking for a 4 bedroom duplex in Bashundhara R/A, 2400 sqft, north "
                "facing, with parking for two cars, rooftop garden and handover by March. "
                "Budget 2.5 crore, bank loan needed. Please share full quotation and site plan."
            )
        ),
        (),
        now=NOW,
    )

    empty_points = factor_points(empty)["requirements_clarity"]
    vague_points = factor_points(vague)["requirements_clarity"]
    detailed_points = factor_points(detailed)["requirements_clarity"]
    assert empty_points == 0
    assert 0 < vague_points < detailed_points
    assert detailed_points == 25


def test_urgency_detects_timelines_buying_intent_and_bangla_keywords() -> None:
    neutral = compute_lead_score(
        make_lead(requirements="Some information about the product"), (), now=NOW
    )
    urgent = compute_lead_score(
        make_lead(
            requirements="Need this urgently, ready to buy within 7 days",
            tags=["urgent"],
        ),
        (),
        now=NOW,
    )
    bangla = compute_lead_score(
        make_lead(requirements="আমি দ্রুত একটি ফ্ল্যাট কিনতে চাই, আজ ভিজিট করতে চাই"),
        (),
        now=NOW,
    )

    neutral_points = factor_points(neutral)["urgency_interest"]
    urgent_points = factor_points(urgent)["urgency_interest"]
    bangla_points = factor_points(bangla)["urgency_interest"]
    assert neutral_points <= 4
    assert urgent_points > neutral_points
    assert urgent_points == 20
    assert bangla_points >= 8


def test_engagement_counts_activity_types_and_recency() -> None:
    lead = make_lead()
    no_activity = compute_lead_score(lead, (), now=NOW)
    one_old_call = compute_lead_score(lead, [make_activity("call", days_ago=100)], now=NOW)
    one_recent_call = compute_lead_score(lead, [make_activity("call", days_ago=1)], now=NOW)
    busy_recent = compute_lead_score(
        lead,
        [
            make_activity("meeting", days_ago=0),
            make_activity("call", days_ago=1),
            make_activity("call", days_ago=2),
            make_activity("email", days_ago=3),
            make_activity("meeting", days_ago=4),
        ],
        now=NOW,
    )

    assert factor_points(no_activity)["engagement"] == 0
    assert (
        factor_points(no_activity)["engagement"]
        < factor_points(one_old_call)["engagement"]
        < factor_points(one_recent_call)["engagement"]
        < factor_points(busy_recent)["engagement"]
    )
    assert factor_points(busy_recent)["engagement"] == 25


def test_engagement_ignores_soft_deleted_activities() -> None:
    lead = make_lead()
    result = compute_lead_score(lead, [make_activity("meeting", days_ago=1, deleted=True)], now=NOW)

    assert factor_points(result)["engagement"] == 0


def test_apply_lead_score_writes_score_fields() -> None:
    lead = make_lead(
        budget_max=Decimal("8000000"),
        requirements="3 bed flat with parking in Dhanmondi, handover within 7 days urgently",
        tags=["urgent"],
    )

    result = apply_lead_score(lead, [make_activity("call", days_ago=1)], now=NOW)

    assert lead.score == result.score
    assert lead.score_band == result.band
    assert lead.score_breakdown == result.breakdown
    assert lead.scored_at == NOW


# ---------------------------------------------------------------------------
# API / integration tests (use real PostgreSQL via conftest fixtures)
# ---------------------------------------------------------------------------


def make_user(email: str = "rep@example.com", role: UserRole = UserRole.SALES_REP) -> User:
    return User(
        email=email,
        full_name="Sales Rep",
        hashed_password=hash_password(PASSWORD),
        role=role,
    )


async def seed_user(db: AsyncSession, email: str = "rep@example.com") -> User:
    user = make_user(email)
    db.add(user)
    await db.commit()
    return user


async def login(client: AsyncClient, user: User) -> dict[str, str]:
    response = await client.post(
        "/api/v1/auth/login", json={"email": user.email, "password": PASSWORD}
    )
    assert response.status_code == 200, response.text
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def lead_payload(**overrides: Any) -> dict[str, Any]:
    body: dict[str, Any] = {
        "title": "3 bed flat in Dhanmondi",
        "contact": {
            "full_name": "Rahim Uddin",
            "phone": "01712-345678",
            "email": "rahim@example.com",
        },
        "requirements": None,
        "budget_min": None,
        "budget_max": None,
        "tags": [],
    }
    body.update(overrides)
    return body


async def create_lead(
    client: AsyncClient, headers: dict[str, str], **overrides: Any
) -> dict[str, Any]:
    response = await client.post(LEADS, json=lead_payload(**overrides), headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


async def log_activity(
    client: AsyncClient,
    headers: dict[str, str],
    lead_id: str,
    activity_type: str = "call",
) -> dict[str, Any]:
    response = await client.post(
        ACTIVITIES,
        json={
            "type": activity_type,
            "direction": "outbound",
            "subject": f"{activity_type} with lead",
            "occurred_at": datetime.now(UTC).isoformat(),
            "lead_id": lead_id,
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


async def test_create_lead_automatically_scores_and_returns_breakdown(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    rep = await seed_user(db_session)
    headers = await login(client, rep)

    cold = await create_lead(client, headers, title="Bare enquiry")
    assert cold["score"] == 0
    assert cold["score_band"] == "cold"
    assert cold["scored_at"] is not None
    assert cold["score_breakdown"]["band"] == "cold"
    assert {f["key"] for f in cold["score_breakdown"]["factors"]} == {
        "budget",
        "requirements_clarity",
        "urgency_interest",
        "engagement",
    }

    warm = await create_lead(
        client,
        headers,
        title="Warm flat enquiry",
        budget_max="2000000",
        requirements="Looking for a 3 bed flat in Dhanmondi with parking",
        tags=["urgent"],
    )
    assert warm["score"] > cold["score"]
    assert warm["score_band"] in {"warm", "hot"}
    assert warm["score_breakdown"]["total"] == warm["score"]


async def test_update_lead_recalculates_score(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    rep = await seed_user(db_session)
    headers = await login(client, rep)
    cold = await create_lead(client, headers, title="Initial cold enquiry")
    assert cold["score_band"] == "cold"

    response = await client.patch(
        f"{LEADS}/{cold['id']}",
        json={
            "version": cold["version"],
            "budget_max": "8000000",
            "requirements": (
                "Need a 3 bedroom flat in Dhanmondi with lift, parking and handover "
                "within 7 days. Ready to buy urgently, budget 80 lakh."
            ),
            "tags": ["urgent"],
        },
        headers=headers,
    )
    assert response.status_code == 200, response.text
    updated = response.json()

    assert updated["score"] > cold["score"]
    assert updated["score"] >= 40
    assert updated["score_band"] in {"warm", "hot"}
    assert updated["score_breakdown"]["total"] == updated["score"]
    assert updated["scored_at"] is not None


async def test_activity_create_update_delete_recalculates_score(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    rep = await seed_user(db_session)
    headers = await login(client, rep)
    lead = await create_lead(
        client,
        headers,
        title="Engagement test lead",
        budget_max="2000000",
        requirements="Interested in a 3 bed flat in Dhanmondi with parking",
    )
    base_score = lead["score"]
    assert base_score < 75

    await log_activity(client, headers, lead["id"], "call")
    after_call = (await client.get(f"{LEADS}/{lead['id']}", headers=headers)).json()
    assert after_call["score"] > base_score
    assert after_call["score_breakdown"]["factors"][3]["points"] > 0

    await log_activity(client, headers, lead["id"], "meeting")
    after_meeting = (await client.get(f"{LEADS}/{lead['id']}", headers=headers)).json()
    assert after_meeting["score"] > after_call["score"]

    activities = (await client.get(f"{ACTIVITIES}?lead_id={lead['id']}", headers=headers)).json()[
        "items"
    ]
    assert len(activities) == 2
    meeting = next(item for item in activities if item["type"] == "meeting")

    # Deleting the meeting lowers engagement points and the total score.
    delete_response = await client.delete(f"{ACTIVITIES}/{meeting['id']}", headers=headers)
    assert delete_response.status_code == 204
    after_delete = (await client.get(f"{LEADS}/{lead['id']}", headers=headers)).json()
    assert after_delete["score"] < after_meeting["score"]
    assert after_delete["score"] == after_call["score"]


async def test_rankings_prioritize_hot_then_warm_then_cold_and_filter(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    rep = await seed_user(db_session)
    headers = await login(client, rep)

    cold = await create_lead(client, headers, title="Cold lead")
    warm = await create_lead(
        client,
        headers,
        title="Warm lead",
        budget_max="2000000",
        requirements="Looking for a 3 bed flat in Dhanmondi with parking",
    )
    hot = await create_lead(
        client,
        headers,
        title="Hot lead",
        budget_max="8000000",
        requirements=(
            "Need a 3 bedroom south-facing flat in Dhanmondi with parking, lift and "
            "handover within 7 days. Ready to buy urgently, please arrange a site visit "
            "and send the quotation today. Budget is 80 lakh, payment through bank loan."
        ),
        tags=["urgent"],
    )
    await log_activity(client, headers, hot["id"], "meeting")
    await log_activity(client, headers, hot["id"], "call")

    ranking = await client.get(f"{SCORING}/rankings", headers=headers)
    assert ranking.status_code == 200, ranking.text
    payload = ranking.json()
    ids = [item["lead"]["id"] for item in payload["items"]]
    assert ids.index(hot["id"]) < ids.index(warm["id"]) < ids.index(cold["id"])
    assert [item["rank"] for item in payload["items"]] == list(range(1, len(payload["items"]) + 1))
    assert payload["items"][0]["score_band"] == "hot"
    assert payload["items"][-1]["score_band"] == "cold"

    hot_only = (await client.get(f"{SCORING}/rankings?band=hot", headers=headers)).json()
    assert hot_only["items"]
    assert all(item["score_band"] == "hot" for item in hot_only["items"])
    assert hot_only["items"][0]["lead"]["id"] == hot["id"]


async def test_score_fetch_and_recalculate_endpoints(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    rep = await seed_user(db_session)
    headers = await login(client, rep)
    lead = await create_lead(
        client,
        headers,
        title="Recalculate lead",
        budget_max="5000000",
        requirements="Ready to buy a 3 bed flat with parking, need it within 14 days",
    )

    detail = await client.get(f"{SCORING}/{lead['id']}", headers=headers)
    assert detail.status_code == 200, detail.text
    data = detail.json()
    assert data["lead_id"] == lead["id"]
    assert data["score"] == lead["score"]
    assert data["score_breakdown"]["total"] == data["score"]

    single = await client.post(f"{SCORING}/{lead['id']}/recalculate", headers=headers)
    assert single.status_code == 200, single.text
    assert single.json()["score"] == lead["score"]

    bulk = await client.post(f"{SCORING}/recalculate", headers=headers)
    assert bulk.status_code == 200, bulk.text
    assert bulk.json()["recalculated"] == 1
    assert bulk.json()["items"][0]["lead"]["id"] == lead["id"]


async def test_other_rep_cannot_fetch_or_recalculate_lead_score(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    owner = make_user("owner@example.com")
    other = make_user("other@example.com")
    db_session.add_all([owner, other])
    await db_session.commit()
    owner_headers = await login(client, owner)
    other_headers = await login(client, other)

    lead = await create_lead(client, owner_headers, title="Private lead")

    assert (await client.get(f"{SCORING}/{lead['id']}", headers=other_headers)).status_code == 404
    assert (
        await client.post(f"{SCORING}/{lead['id']}/recalculate", headers=other_headers)
    ).status_code == 404
    other_rankings = (await client.get(f"{SCORING}/rankings", headers=other_headers)).json()
    assert other_rankings["items"] == []
    assert str(uuid.UUID(lead["id"])) == lead["id"]
