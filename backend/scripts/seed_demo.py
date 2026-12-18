"""Seed local demo data for Lead & Contact Management.

Run from `backend/` after `alembic upgrade head`:

    python -m scripts.seed_demo

Creates one admin, two team heads, three sales reps and a set of invented leads.
All names, phone numbers and emails are made up. Local development only.
The password comes from SEED_PASSWORD (default `Password123!`).
Running it twice changes nothing.
"""

import asyncio
import os

from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.core.security import hash_password
from app.models.lead import LeadSource
from app.models.team import Team
from app.models.user import User, UserRole
from app.schemas.contact import ContactInput
from app.schemas.lead import LeadCreate, LeadUpdate
from app.services import lead_service

PASSWORD = os.environ.get("SEED_PASSWORD", "Password123!")

# (owner key, title, name, phone, email, company, source, min, max, status, requirements, tags)
LEADS = [
    (
        "rep1",
        "3 bed flat in Dhanmondi",
        "Rahim Uddin",
        "01712-345678",
        "rahim@example.com",
        "Uddin Traders",
        "whatsapp",
        "7000000",
        "8000000",
        "qualified",
        "South facing, lift and one parking. Wants to move in by March.",
        ["flat", "urgent"],
    ),
    (
        "rep1",
        "Office space in Banani, 2000 sft",
        "Nusrat Jahan",
        "+880 1811 223344",
        None,
        "Jahan Consulting",
        "referral",
        None,
        "150000",
        "contacted",
        "Monthly rent budget. Needs generator backup and 4 car parking.",
        ["rent", "office"],
    ),
    (
        "rep1",
        "CRM software for 15 users",
        "Tanvir Ahmed",
        "01911-556677",
        "tanvir@example.com",
        "Ahmed Logistics",
        "website",
        "200000",
        "350000",
        "new",
        "Asked for a demo next week. Compares with two other vendors.",
        ["software"],
    ),
    (
        "rep1",
        "Wedding photography package",
        "Sadia Islam",
        "০১৭৩৩৪৪৫৫৬৬",
        None,
        None,
        "facebook",
        "40000",
        "60000",
        "new",
        "Holud and reception, 2 days. Date in February.",
        ["event"],
    ),
    (
        "rep2",
        "Shop in Gulshan 1",
        "Karim Mia",
        "01555-667788",
        None,
        "Mia Fashion House",
        "walk_in",
        "12000000",
        "15000000",
        "contacted",
        "Ground floor only. Ready to pay 40 percent advance.",
        ["shop"],
    ),
    (
        "rep2",
        "Digital marketing for restaurant",
        "Farzana Haque",
        "01611-778899",
        "farzana@example.com",
        "Haque Kitchen",
        "messenger",
        "25000",
        "40000",
        "qualified",
        "Facebook and Instagram, monthly. Wants report every week.",
        ["marketing", "monthly"],
    ),
    (
        "rep2",
        "Duplex in Bashundhara",
        "Imran Hossain",
        "01312-889900",
        None,
        None,
        "phone_call",
        None,
        None,
        "unqualified",
        "Only asking prices, no budget shared.",
        [],
    ),
    (
        "rep3",
        "Bulk order, 500 office chairs",
        "Shahin Alam",
        "01412-990011",
        "shahin@example.com",
        "Alam Enterprise",
        "referral",
        "2500000",
        "3000000",
        "converted",
        "Delivery in two lots. Needs VAT challan.",
        ["bulk", "corporate"],
    ),
    (
        "rep3",
        "Solar panel for factory roof",
        "Mitu Rahman",
        "01912-001122",
        None,
        "Rahman Textiles",
        "website",
        "5000000",
        "6500000",
        "new",
        "100 kW. Wants site survey before quotation.",
        ["solar"],
    ),
    (
        "rep3",
        "Second flat for the same family",
        "Rahim Uddin",
        "01712345678",
        None,
        "Uddin Traders",
        "whatsapp",
        "6000000",
        "7500000",
        "new",
        "Brother of an existing customer, same phone number. Shown as a possible duplicate.",
        ["flat"],
    ),
]


def make_user(email: str, name: str, role: UserRole, team: Team | None = None) -> User:
    return User(
        email=email,
        full_name=name,
        hashed_password=hash_password(PASSWORD),
        role=role,
        team=team,
    )


async def seed() -> None:
    async with AsyncSessionLocal() as db:
        existing = await db.execute(select(User).where(User.email == "admin@bridge.demo"))
        if existing.scalar_one_or_none() is not None:
            print("Demo data already present. Nothing changed.")
            return

        head_dhaka = make_user("head.dhaka@bridge.demo", "Hasan Mahmud", UserRole.MANAGER)
        head_ctg = make_user("head.ctg@bridge.demo", "Laila Chowdhury", UserRole.MANAGER)
        dhaka = Team(name="Dhaka Sales", lead=head_dhaka)
        ctg = Team(name="Chattogram Sales", lead=head_ctg)
        users = {
            "admin": make_user("admin@bridge.demo", "Demo Admin", UserRole.ADMIN),
            "rep1": make_user("rep1@bridge.demo", "Arif Rahman", UserRole.SALES_REP, dhaka),
            "rep2": make_user("rep2@bridge.demo", "Mim Akter", UserRole.SALES_REP, dhaka),
            "rep3": make_user("rep3@bridge.demo", "Sohel Rana", UserRole.SALES_REP, ctg),
        }
        db.add_all([head_dhaka, head_ctg, dhaka, ctg, *users.values()])
        await db.commit()

        sources = {
            source.code: source.id
            for source in (await db.execute(select(LeadSource))).scalars().all()
        }
        for (
            owner,
            title,
            name,
            phone,
            email,
            company,
            source,
            low,
            high,
            status,
            req,
            tags,
        ) in LEADS:
            user = users[owner]
            lead = await lead_service.create_lead(
                db,
                user,
                LeadCreate(
                    title=title,
                    contact=ContactInput(
                        full_name=name, phone=phone, email=email, company_name=company
                    ),
                    source_id=sources.get(source),
                    requirements=req,
                    budget_min=low,
                    budget_max=high,
                    tags=tags,
                ),
            )
            if status != "new":
                await lead_service.update_lead(
                    db, user, lead.id, LeadUpdate(version=lead.version, status=status)
                )

        print(f"Seeded {len(users) + 2} users, 2 teams and {len(LEADS)} leads.")
        print("Sign in with any of these emails and the SEED_PASSWORD value:")
        for email in (
            "admin@bridge.demo",
            "head.dhaka@bridge.demo",
            "head.ctg@bridge.demo",
            "rep1@bridge.demo",
            "rep2@bridge.demo",
            "rep3@bridge.demo",
        ):
            print(f"  {email}")


if __name__ == "__main__":
    asyncio.run(seed())
