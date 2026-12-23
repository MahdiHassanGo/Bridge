"""Seed deterministic, realistic notifications for local development and demos.

Run from `backend/` after `alembic upgrade head` (and after seeding users/leads):

    python -m scripts.seed_notifications_demo

Idempotent via `dedupe_key` (`seed.notif:...`): running it twice inserts 0 duplicates.
Covers all 5 notification types (`lead.assigned`, `deal.stage_changed`, `task.due`,
`task.overdue`, `lead.inactive`) with a mix of read and unread items, real actor references,
and links to real leads/routes in the database.
"""

import asyncio
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert

from app.core.database import AsyncSessionLocal
from app.models.lead import Lead
from app.models.mixins import utcnow
from app.models.notification import Notification
from app.models.user import User, UserRole

ADMIN_TEMPLATES = (
    (
        "lead.assigned",
        "New lead assigned: {lead}",
        "{actor} assigned this lead to your queue.",
        "lead",
        3,
        False,
    ),
    (
        "deal.stage_changed",
        "Deal moved to Negotiation: {lead}",
        "{actor} advanced the deal stage from Proposal.",
        "/pipeline",
        18,
        False,
    ),
    (
        "task.due",
        "Follow-up call due in 30 minutes",
        "Confirm budget range and decision timeline for {lead}.",
        "lead",
        42,
        False,
    ),
    (
        "task.overdue",
        "Overdue follow-up: Send quotation",
        "Quotation promised yesterday for {lead} is still pending.",
        "lead",
        95,
        False,
    ),
    (
        "lead.inactive",
        "Inactive lead alert: No activity in 7 days",
        "{lead} has had no logged call, email, or message this week.",
        "lead",
        160,
        False,
    ),
    (
        "lead.assigned",
        "Lead reassigned from team queue: {lead}",
        "{actor} transferred ownership for executive review.",
        "lead",
        240,
        False,
    ),
    (
        "deal.stage_changed",
        "Deal moved to Proposal: {lead}",
        "{actor} shared pricing tiers with the customer.",
        "/pipeline",
        320,
        False,
    ),
    (
        "task.due",
        "Demo walkthrough scheduled today",
        "Prepare Bangla & English walkthrough notes for {lead}.",
        "/communications",
        410,
        True,
    ),
    (
        "lead.assigned",
        "New website enquiry captured: {lead}",
        "Submitted from the public landing page demo form.",
        "lead",
        600,
        True,
    ),
    (
        "task.overdue",
        "Contract review overdue",
        "Follow up with legal and procurement contacts for {lead}.",
        "lead",
        840,
        True,
    ),
    (
        "deal.stage_changed",
        "Deal closed lost: Competitor pricing",
        "Review loss notes and competitor details for {lead}.",
        "/lost-deals",
        1120,
        True,
    ),
    (
        "lead.inactive",
        "Cold lead check-in suggested",
        "Consider sending a brief WhatsApp follow-up on {lead}.",
        "/communications",
        1440,
        True,
    ),
    (
        "lead.assigned",
        "Priority lead assigned: {lead}",
        "{actor} flagged this account as high budget.",
        "lead",
        1900,
        True,
    ),
    (
        "deal.stage_changed",
        "Deal moved to Qualified: {lead}",
        "{actor} confirmed authority and implementation timeline.",
        "/pipeline",
        2300,
        True,
    ),
    (
        "task.due",
        "Weekly pipeline hygiene check",
        "Review open deals stalled in Proposal for more than 10 days.",
        "/pipeline",
        2880,
        True,
    ),
    (
        "lead.inactive",
        "No reply after quotation sent",
        "Check in with the buyer on {lead}.",
        "lead",
        3600,
        True,
    ),
    (
        "task.overdue",
        "Missed callback logged",
        "Return the customer call for {lead} today.",
        "/communications",
        4320,
        True,
    ),
    (
        "deal.stage_changed",
        "Deal moved to Closed Won: {lead}",
        "{actor} completed handover notes and invoice prep.",
        "/overview",
        5040,
        True,
    ),
    (
        "lead.assigned",
        "Referral lead assigned: {lead}",
        "{actor} routed this referral from an existing client.",
        "lead",
        5760,
        True,
    ),
    (
        "task.due",
        "Confirm onboarding kickoff date",
        "Share kickoff agenda and team contacts for {lead}.",
        "lead",
        6480,
        True,
    ),
    (
        "lead.inactive",
        "Stale enquiry ready for archive review",
        "No response after 3 attempts on {lead}.",
        "/leads",
        7200,
        True,
    ),
    (
        "deal.stage_changed",
        "Deal moved to Contacted: {lead}",
        "{actor} completed the initial discovery call.",
        "/pipeline",
        8640,
        True,
    ),
    (
        "task.overdue",
        "Update lost deal notes",
        "Add competitor name and reason details in Lost Deals.",
        "/lost-deals",
        10080,
        True,
    ),
    (
        "lead.assigned",
        "Enterprise lead assigned: {lead}",
        "{actor} added discovery notes from WhatsApp capture.",
        "lead",
        11520,
        True,
    ),
)

USER_TEMPLATES = (
    (
        "lead.assigned",
        "New lead assigned: {lead}",
        "{actor} assigned this lead to you.",
        "lead",
        8,
        False,
    ),
    (
        "deal.stage_changed",
        "Deal moved to Negotiation: {lead}",
        "{actor} moved your deal to Negotiation.",
        "/pipeline",
        55,
        False,
    ),
    (
        "task.due",
        "Follow-up call due today",
        "Call the contact for {lead} to review requirements.",
        "lead",
        140,
        False,
    ),
    (
        "task.overdue",
        "Overdue task: Send revised quote",
        "Revised pricing for {lead} has not been logged yet.",
        "lead",
        420,
        True,
    ),
    (
        "lead.inactive",
        "Inactive lead: 6 days since last touch",
        "Log a quick call or message on {lead}.",
        "/communications",
        1560,
        True,
    ),
    (
        "deal.stage_changed",
        "Deal moved to Proposal: {lead}",
        "{actor} uploaded the latest proposal summary.",
        "/pipeline",
        3200,
        True,
    ),
)


async def seed() -> None:
    async with AsyncSessionLocal() as db:
        users = list(
            (
                await db.execute(
                    select(User)
                    .where(User.is_active.is_(True), User.deleted_at.is_(None))
                    .order_by(User.created_at.asc())
                )
            )
            .scalars()
            .all()
        )
        if not users:
            print("No active users found. Run seed_demo or seed_bulk_demo first.")
            return

        leads = list(
            (
                await db.execute(
                    select(Lead)
                    .where(Lead.deleted_at.is_(None))
                    .order_by(Lead.created_at.desc())
                    .limit(60)
                )
            )
            .scalars()
            .all()
        )

        def pick_actor(recipient: User, idx: int) -> User | None:
            others = [u for u in users if u.id != recipient.id]
            if not others:
                return None
            managers = [u for u in others if u.role in (UserRole.ADMIN, UserRole.MANAGER)]
            pool = managers or others
            return pool[idx % len(pool)]

        def pick_lead(recipient: User, idx: int) -> Lead | None:
            owned = [lead for lead in leads if lead.owner_id == recipient.id]
            pool = owned or leads
            return pool[idx % len(pool)] if pool else None

        now = utcnow()
        inserted = 0

        for user in users:
            templates = ADMIN_TEMPLATES if user.role == UserRole.ADMIN else USER_TEMPLATES
            for idx, (ntype, title_tpl, body_tpl, target, minutes_ago, is_read) in enumerate(
                templates
            ):
                lead = pick_lead(user, idx)
                actor = pick_actor(user, idx) if "{actor}" in body_tpl else None
                lead_title = lead.title if lead else "Dhaka Enterprise CRM"
                actor_name = actor.full_name if actor else "Bridge CRM"
                link_path = (
                    f"/leads/{lead.id}"
                    if target == "lead" and lead is not None
                    else ("/leads" if target == "lead" else target)
                )
                created_at = now - timedelta(minutes=minutes_ago)
                dedupe_key = f"seed.notif:{user.email}:{idx:02d}:{ntype}"

                stmt = (
                    pg_insert(Notification)
                    .values(
                        recipient_id=user.id,
                        actor_id=actor.id if actor else None,
                        type=ntype,
                        title=title_tpl.format(lead=lead_title)[:200],
                        body=body_tpl.format(lead=lead_title, actor=actor_name),
                        link_path=link_path,
                        payload={"lead_id": str(lead.id)} if lead else {},
                        dedupe_key=dedupe_key[:120],
                        read_at=created_at + timedelta(minutes=5) if is_read else None,
                        created_at=created_at,
                    )
                    .on_conflict_do_nothing(
                        index_elements=["recipient_id", "dedupe_key"],
                        index_where=Notification.dedupe_key.is_not(None),
                    )
                    .returning(Notification.id)
                )
                if (await db.execute(stmt)).scalar_one_or_none() is not None:
                    inserted += 1

        await db.commit()
        print(f"Seeded {inserted} new notifications across {len(users)} users.")


if __name__ == "__main__":
    asyncio.run(seed())
