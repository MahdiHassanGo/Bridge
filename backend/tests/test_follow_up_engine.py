"""Feature 6: Automated Follow-Up & Task Reminder Engine tests."""

from __future__ import annotations

from datetime import UTC, datetime, timedelta
from typing import Any
from zoneinfo import ZoneInfo

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.follow_up import (
    FollowUpPriority,
    FollowUpStatus,
    FollowUpTask,
    FollowUpType,
)
from app.models.lead import Lead
from app.models.notification import Notification
from app.models.user import User, UserRole
from app.services.follow_up_engine import (
    classify_follow_up,
    default_inactivity_days,
    local_day_bounds,
    reminder_window_hours,
)

PASSWORD = "Password123!"
FOLLOW_UPS = "/api/v1/follow-ups"
LEADS = "/api/v1/leads"
NOTIFICATIONS = "/api/v1/notifications"
ACTIVITIES = "/api/v1/activities"
DHAKA = ZoneInfo("Asia/Dhaka")


def dhaka_day_end(now: datetime) -> datetime:
    local = now.astimezone(DHAKA)
    next_local = (local + timedelta(days=1)).replace(hour=0, minute=0, second=0, microsecond=0)
    return next_local.astimezone(UTC)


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


async def create_lead(
    client: AsyncClient, headers: dict[str, str], title: str = "Flat in Dhanmondi"
) -> dict[str, Any]:
    response = await client.post(
        LEADS,
        json={
            "title": title,
            "contact": {
                "full_name": "Rahim Uddin",
                "phone": "01712-345678",
                "email": "rahim@example.com",
            },
            "requirements": "3 bed flat with parking",
            "budget_max": "8000000",
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


async def create_follow_up(
    client: AsyncClient,
    headers: dict[str, str],
    *,
    title: str = "Call Rahim",
    due_at: datetime,
    **overrides: Any,
) -> dict[str, Any]:
    payload: dict[str, Any] = {
        "type": FollowUpType.CALL.value,
        "title": title,
        "priority": FollowUpPriority.HIGH.value,
        "due_at": due_at.isoformat(),
    }
    payload.update(overrides)
    response = await client.post(FOLLOW_UPS, json=payload, headers=headers)
    assert response.status_code == 201, response.text
    return response.json()


# ---------------------------------------------------------------------------
# Pure engine tests
# ---------------------------------------------------------------------------


def test_local_day_bounds_use_user_timezone() -> None:
    user = User(timezone="Asia/Dhaka", email="u@example.com", full_name="User", hashed_password="x")
    now = datetime(2026, 12, 24, 12, 0, tzinfo=UTC)  # 18:00 in Dhaka

    start, end = local_day_bounds(user, now)

    assert start == datetime(2026, 12, 23, 18, 0, tzinfo=UTC)
    assert end == datetime(2026, 12, 24, 18, 0, tzinfo=UTC)


def test_classify_follow_up_due_states() -> None:
    now = datetime(2026, 12, 24, 10, 0, tzinfo=UTC)
    day_end = datetime(2026, 12, 24, 18, 0, tzinfo=UTC)

    def task(status: str, due_at: datetime | None) -> FollowUpTask:
        return FollowUpTask(
            type="call",
            title="Test",
            priority="normal",
            status=status,
            due_at=due_at,
            assigned_to=now,
        )

    assert (
        classify_follow_up(task("done", now - timedelta(hours=1)), now=now, day_end=day_end)
        == "completed"
    )
    assert classify_follow_up(task("pending", None), now=now, day_end=day_end) == "no_due_date"
    assert (
        classify_follow_up(task("pending", now - timedelta(minutes=5)), now=now, day_end=day_end)
        == "overdue"
    )
    assert (
        classify_follow_up(task("pending", now + timedelta(hours=4)), now=now, day_end=day_end)
        == "today"
    )
    assert (
        classify_follow_up(task("pending", day_end + timedelta(hours=1)), now=now, day_end=day_end)
        == "upcoming"
    )


def test_reminder_window_and_inactivity_defaults_are_valid(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.delenv("FOLLOW_UP_REMINDER_WINDOW_HOURS", raising=False)
    monkeypatch.delenv("FOLLOW_UP_INACTIVITY_DAYS", raising=False)
    assert reminder_window_hours() == 24.0
    assert default_inactivity_days() == 5

    monkeypatch.setenv("FOLLOW_UP_REMINDER_WINDOW_HOURS", "12")
    monkeypatch.setenv("FOLLOW_UP_INACTIVITY_DAYS", "3")
    assert reminder_window_hours() == 12.0
    assert default_inactivity_days() == 3

    monkeypatch.setenv("FOLLOW_UP_INACTIVITY_DAYS", "not-a-number")
    assert default_inactivity_days() == 5


# ---------------------------------------------------------------------------
# Integration tests
# ---------------------------------------------------------------------------


async def test_schedule_filter_and_summary(client: AsyncClient, db_session: AsyncSession) -> None:
    rep = await seed_user(db_session)
    headers = await login(client, rep)
    lead = await create_lead(client, headers)

    now = datetime.now(UTC)
    day_end = dhaka_day_end(now)
    due_today = now + (day_end - now) / 2
    due_overdue = now - timedelta(hours=1)
    due_upcoming = day_end + timedelta(hours=2)

    overdue = await create_follow_up(
        client, headers, title="Overdue call", due_at=due_overdue, lead_id=lead["id"]
    )
    today = await create_follow_up(
        client, headers, title="Today call", due_at=due_today, lead_id=lead["id"]
    )
    upcoming = await create_follow_up(
        client, headers, title="Upcoming call", due_at=due_upcoming, lead_id=lead["id"]
    )
    completed = await create_follow_up(
        client, headers, title="Completed call", due_at=due_upcoming, lead_id=lead["id"]
    )
    complete_response = await client.post(
        f"{FOLLOW_UPS}/{completed['id']}/complete",
        json={"version": completed["version"]},
        headers=headers,
    )
    assert complete_response.status_code == 200, complete_response.text
    assert complete_response.json()["status"] == "done"
    assert complete_response.json()["completed_at"] is not None

    assert overdue["lead"]["title"] == lead["title"]
    assert overdue["assignee"]["id"] == str(rep.id)
    assert overdue["remind_at"] is not None

    async def ids_for(view: str) -> list[str]:
        response = await client.get(f"{FOLLOW_UPS}?view={view}", headers=headers)
        assert response.status_code == 200, response.text
        return [item["id"] for item in response.json()["items"]]

    assert await ids_for("overdue") == [overdue["id"]]
    assert await ids_for("today") == [today["id"]]
    assert await ids_for("upcoming") == [upcoming["id"]]
    assert await ids_for("completed") == [completed["id"]]
    assert set(await ids_for("all")) == {
        overdue["id"],
        today["id"],
        upcoming["id"],
        completed["id"],
    }

    # Make the lead inactive for the summary's inactive count.
    stored_lead = await db_session.get(Lead, lead_id_from_json(lead["id"]))
    assert stored_lead is not None
    stored_lead.last_activity_at = now - timedelta(days=6)
    await db_session.commit()

    summary = await client.get(f"{FOLLOW_UPS}/summary?threshold_days=5", headers=headers)
    assert summary.status_code == 200, summary.text
    data = summary.json()
    assert data["overdue"] == 1
    assert data["due_today"] == 1
    assert data["upcoming"] == 1
    assert data["completed"] == 1
    assert data["inactive_leads"] == 1
    assert data["total_open"] == 3


def lead_id_from_json(value: str):  # type: ignore[no-untyped-def]
    import uuid

    return uuid.UUID(value)


async def test_follow_up_can_link_to_deal(client: AsyncClient, db_session: AsyncSession) -> None:
    from app.models.contact import Contact
    from app.models.deal import Deal, Pipeline, PipelineStage

    rep = await seed_user(db_session)
    headers = await login(client, rep)
    lead = await create_lead(client, headers)

    pipeline = Pipeline(name="Sales", is_default=True)
    db_session.add(pipeline)
    await db_session.flush()
    stage = PipelineStage(pipeline_id=pipeline.id, name="New Lead", position=0, stage_type="open")
    db_session.add(stage)
    await db_session.flush()
    contact = await db_session.get(Contact, lead_id_from_json(lead["contact"]["id"]))
    assert contact is not None
    deal = Deal(
        lead_id=lead_id_from_json(lead["id"]),
        contact_id=contact.id,
        pipeline_id=pipeline.id,
        stage_id=stage.id,
        owner_id=rep.id,
        team_id=rep.team_id,
        title="Dhanmondi flat deal",
        kanban_position=1000,
    )
    db_session.add(deal)
    await db_session.commit()

    follow_up = await create_follow_up(
        client,
        headers,
        title="Deal follow-up",
        due_at=datetime.now(UTC) + timedelta(hours=3),
        deal_id=str(deal.id),
    )
    assert follow_up["deal"]["title"] == "Dhanmondi flat deal"
    assert follow_up["contact_id"] == str(contact.id)


async def test_complete_creates_activity_updates_lead_and_rejects_repeat(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    rep = await seed_user(db_session)
    headers = await login(client, rep)
    lead = await create_lead(client, headers)
    due = datetime.now(UTC) + timedelta(hours=4)
    follow_up = await create_follow_up(
        client,
        headers,
        title="Demo call",
        due_at=due,
        lead_id=lead["id"],
        description="Discuss pricing",
    )

    stale = await client.post(
        f"{FOLLOW_UPS}/{follow_up['id']}/complete",
        json={"version": follow_up["version"] + 5},
        headers=headers,
    )
    assert stale.status_code == 409

    response = await client.post(
        f"{FOLLOW_UPS}/{follow_up['id']}/complete",
        json={"version": follow_up["version"], "outcome": "connected", "note": "Spoke to Rahim"},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    completed = response.json()
    assert completed["status"] == "done"
    assert completed["completed_at"] is not None
    assert completed["version"] == follow_up["version"] + 1

    activities = await client.get(f"{ACTIVITIES}?lead_id={lead['id']}", headers=headers)
    assert activities.status_code == 200, activities.text
    items = activities.json()["items"]
    assert len(items) == 1
    assert items[0]["type"] == "call"
    assert items[0]["outcome"] == "connected"
    assert items[0]["task_id"] == follow_up["id"]
    assert items[0]["body"] == "Spoke to Rahim"

    refreshed_lead = await client.get(f"{LEADS}/{lead['id']}", headers=headers)
    assert refreshed_lead.status_code == 200
    assert refreshed_lead.json()["last_activity_at"] is not None

    repeat = await client.post(
        f"{FOLLOW_UPS}/{follow_up['id']}/complete",
        json={"version": completed["version"]},
        headers=headers,
    )
    assert repeat.status_code == 409


async def test_reschedule_snooze_update_and_delete(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    rep = await seed_user(db_session)
    headers = await login(client, rep)
    now = datetime.now(UTC)
    follow_up = await create_follow_up(
        client, headers, title="Reschedule me", due_at=now + timedelta(hours=2)
    )

    new_due = now + timedelta(days=2)
    rescheduled = await client.post(
        f"{FOLLOW_UPS}/{follow_up['id']}/reschedule",
        json={"version": follow_up["version"], "due_at": new_due.isoformat()},
        headers=headers,
    )
    assert rescheduled.status_code == 200, rescheduled.text
    rescheduled_data = rescheduled.json()
    assert rescheduled_data["version"] == follow_up["version"] + 1
    assert rescheduled_data["reminded_at"] is None
    assert datetime.fromisoformat(rescheduled_data["due_at"]) == new_due

    stale = await client.post(
        f"{FOLLOW_UPS}/{follow_up['id']}/reschedule",
        json={"version": follow_up["version"], "due_at": new_due.isoformat()},
        headers=headers,
    )
    assert stale.status_code == 409

    snooze_until = now + timedelta(hours=8)
    snoozed = await client.post(
        f"{FOLLOW_UPS}/{follow_up['id']}/snooze",
        json={
            "version": rescheduled_data["version"],
            "snoozed_until": snooze_until.isoformat(),
        },
        headers=headers,
    )
    assert snoozed.status_code == 200, snoozed.text
    assert datetime.fromisoformat(snoozed.json()["due_at"]) == snooze_until
    assert datetime.fromisoformat(snoozed.json()["snoozed_until"]) == snooze_until
    assert snoozed.json()["reminded_at"] is None

    past_snooze = await client.post(
        f"{FOLLOW_UPS}/{follow_up['id']}/snooze",
        json={
            "version": snoozed.json()["version"],
            "snoozed_until": (now - timedelta(hours=1)).isoformat(),
        },
        headers=headers,
    )
    assert past_snooze.status_code == 422

    updated = await client.patch(
        f"{FOLLOW_UPS}/{follow_up['id']}",
        json={
            "version": snoozed.json()["version"],
            "title": "Updated title",
            "priority": "urgent",
        },
        headers=headers,
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["title"] == "Updated title"
    assert updated.json()["priority"] == "urgent"

    deleted = await client.delete(f"{FOLLOW_UPS}/{follow_up['id']}", headers=headers)
    assert deleted.status_code == 204
    missing = await client.get(f"{FOLLOW_UPS}/{follow_up['id']}", headers=headers)
    assert missing.status_code == 404


async def test_deadline_reminders_are_generated_once(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    rep = await seed_user(db_session)
    headers = await login(client, rep)
    now = datetime.now(UTC)
    due_soon = await create_follow_up(
        client, headers, title="Due soon", due_at=now + timedelta(hours=2)
    )
    await create_follow_up(client, headers, title="Overdue", due_at=now - timedelta(hours=2))

    first = await client.post(f"{FOLLOW_UPS}/reminders/run", headers=headers)
    assert first.status_code == 200, first.text
    first_data = first.json()
    assert first_data["due_soon_created"] == 1
    assert first_data["overdue_created"] == 1
    assert first_data["inactive_alerts_created"] == 0

    second = await client.post(f"{FOLLOW_UPS}/reminders/run", headers=headers)
    assert second.status_code == 200, second.text
    second_data = second.json()
    assert second_data["due_soon_created"] == 0
    assert second_data["overdue_created"] == 0
    assert second_data["total_created"] == 0

    notifications = await client.get(NOTIFICATIONS, headers=headers)
    assert notifications.status_code == 200, notifications.text
    items = notifications.json()["items"]
    due_notifications = [n for n in items if n["type"] == "task.due"]
    overdue_notifications = [n for n in items if n["type"] == "task.overdue"]
    assert len(due_notifications) == 1
    assert len(overdue_notifications) == 1
    assert due_notifications[0]["payload"]["follow_up_id"] == due_soon["id"]
    assert due_notifications[0]["link_path"] == "/follow-ups"

    stored = await db_session.scalar(
        select(FollowUpTask).where(FollowUpTask.id == lead_id_from_json(due_soon["id"]))
    )
    assert stored is not None and stored.reminded_at is not None
    count = len(
        list(
            (
                await db_session.scalars(
                    select(Notification).where(Notification.recipient_id == rep.id)
                )
            ).all()
        )
    )
    assert count == 2


async def test_inactive_leads_and_alerts(client: AsyncClient, db_session: AsyncSession) -> None:
    rep = await seed_user(db_session)
    headers = await login(client, rep)
    lead = await create_lead(client, headers, title="Quiet lead")
    stored_lead = await db_session.get(Lead, lead_id_from_json(lead["id"]))
    assert stored_lead is not None
    stored_lead.last_activity_at = datetime.now(UTC) - timedelta(days=6)
    await db_session.commit()

    inactive = await client.get(f"{FOLLOW_UPS}/inactive-leads?threshold_days=5", headers=headers)
    assert inactive.status_code == 200, inactive.text
    data = inactive.json()
    assert data["threshold_days"] == 5
    assert [item["id"] for item in data["items"]] == [lead["id"]]
    assert data["items"][0]["days_inactive"] >= 6

    not_yet = await client.get(f"{FOLLOW_UPS}/inactive-leads?threshold_days=7", headers=headers)
    assert not_yet.json()["items"] == []

    first = await client.post(f"{FOLLOW_UPS}/reminders/run?threshold_days=5", headers=headers)
    assert first.status_code == 200, first.text
    assert first.json()["inactive_alerts_created"] == 1

    second = await client.post(f"{FOLLOW_UPS}/reminders/run?threshold_days=5", headers=headers)
    assert second.status_code == 200
    assert second.json()["inactive_alerts_created"] == 0

    notifications = await client.get(f"{NOTIFICATIONS}?type=lead.inactive", headers=headers)
    assert notifications.status_code == 200
    items = notifications.json()["items"]
    assert len(items) == 1
    assert items[0]["payload"]["lead_id"] == lead["id"]
    assert items[0]["link_path"] == f"/leads/{lead['id']}"


async def test_role_scoping_and_validation(client: AsyncClient, db_session: AsyncSession) -> None:
    owner = make_user("owner@example.com")
    other = make_user("other@example.com")
    db_session.add_all([owner, other])
    await db_session.commit()
    owner_headers = await login(client, owner)
    other_headers = await login(client, other)
    lead = await create_lead(client, owner_headers, title="Private lead")

    follow_up = await create_follow_up(
        client,
        owner_headers,
        title="Private follow-up",
        due_at=datetime.now(UTC) + timedelta(hours=3),
        lead_id=lead["id"],
    )

    assert (
        await client.get(f"{FOLLOW_UPS}/{follow_up['id']}", headers=other_headers)
    ).status_code == 404
    assert (
        await client.post(
            f"{FOLLOW_UPS}/{follow_up['id']}/complete",
            json={"version": follow_up["version"]},
            headers=other_headers,
        )
    ).status_code == 404
    other_list = await client.get(FOLLOW_UPS, headers=other_headers)
    assert other_list.status_code == 200
    assert other_list.json()["items"] == []
    other_summary = await client.get(f"{FOLLOW_UPS}/summary", headers=other_headers)
    assert other_summary.json()["total_open"] == 0

    # A sales rep cannot assign a follow-up to another user.
    forbidden = await client.post(
        FOLLOW_UPS,
        json={
            "type": "call",
            "title": "Assign to someone else",
            "priority": "normal",
            "due_at": (datetime.now(UTC) + timedelta(hours=1)).isoformat(),
            "assigned_to": str(owner.id),
        },
        headers=other_headers,
    )
    assert forbidden.status_code == 403

    # Reminder cannot be after due date, and foreign leads are hidden.
    bad_reminder = await client.post(
        FOLLOW_UPS,
        json={
            "type": "call",
            "title": "Bad reminder",
            "priority": "normal",
            "due_at": (datetime.now(UTC) + timedelta(hours=1)).isoformat(),
            "remind_at": (datetime.now(UTC) + timedelta(hours=2)).isoformat(),
        },
        headers=other_headers,
    )
    assert bad_reminder.status_code == 422

    hidden_lead = await client.post(
        FOLLOW_UPS,
        json={
            "type": "call",
            "title": "Hidden lead",
            "priority": "normal",
            "due_at": (datetime.now(UTC) + timedelta(hours=1)).isoformat(),
            "lead_id": lead["id"],
        },
        headers=other_headers,
    )
    assert hidden_lead.status_code == 404
    assert FollowUpStatus.DONE.value == "done"
