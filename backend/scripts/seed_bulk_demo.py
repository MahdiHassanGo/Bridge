"""Seed ~700 deterministic, realistic Bangladesh CRM rows for local dev & demos.

Run from `backend/` after `alembic upgrade head`:

    python -m scripts.seed_bulk_demo

Inserts (when not already seeded):
- 4 teams
- 12 users (1 admin, 4 team heads, 7 sales reps)
- 80 companies
- 150 contacts (including ~10 intentional duplicate phone numbers for review testing)
- 230 contact_identifiers (150 primary phones + 80 primary emails)
- 225 leads (mixed statuses, BDT budgets, tags, score bands, converted timestamps)
Total: 701 rows. All names, phone numbers, and emails are invented. Local development only.
Password comes from SEED_PASSWORD (default `Password123!`).
"""

import asyncio
import os
import random
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select

from app.core.database import AsyncSessionLocal
from app.core.security import hash_password
from app.models.company import Company
from app.models.contact import Contact, ContactIdentifier, IdentifierKind
from app.models.lead import Lead, LeadSource, LeadStatus
from app.models.team import Team
from app.models.user import User, UserRole
from app.services.normalizers.phone import normalize_email, normalize_phone

MARKER_EMAIL = "bulk.admin@bridge.demo"
PASSWORD = os.environ.get("SEED_PASSWORD", "Password123!")

FIRST_NAMES = (
    "Arif",
    "Nusrat",
    "Rahim",
    "Mim",
    "Hasan",
    "Laila",
    "Sohel",
    "Farhana",
    "Tanvir",
    "Sadia",
    "Kamrul",
    "Tasnim",
    "Imran",
    "Nabila",
    "Shakib",
    "Rina",
    "Mahmud",
    "Jannat",
    "Faisal",
    "Maliha",
    "Rakib",
    "Sumaiya",
    "Nayeem",
    "Tania",
    "Ashraf",
    "Samira",
    "Mehedi",
    "Priya",
    "Zahin",
    "Anika",
)
LAST_NAMES = (
    "Rahman",
    "Jahan",
    "Uddin",
    "Akter",
    "Mahmud",
    "Chowdhury",
    "Rana",
    "Islam",
    "Ahmed",
    "Hossain",
    "Karim",
    "Sultana",
    "Khan",
    "Siddiqui",
    "Bhuiyan",
    "Talukder",
    "Sarker",
    "Miah",
    "Noor",
    "Alam",
)
COMPANY_PREFIXES = (
    "Padma",
    "Meghna",
    "Jamuna",
    "Bengal",
    "Dhaka",
    "Apex",
    "Summit",
    "Green",
    "Delta",
    "Pacific",
    "Metro",
    "Horizon",
    "Beacon",
    "Vertex",
    "Crown",
    "Prime",
    "Orion",
    "Nova",
    "Capital",
    "Eastern",
)
COMPANY_SUFFIXES = (
    "Properties",
    "Builders",
    "Technologies",
    "Traders",
    "Trading Co",
    "Logistics",
    "Holdings",
    "Digital",
    "Exports",
    "Interiors",
    "Solutions",
    "Consulting",
)
INDUSTRIES = (
    "Real Estate",
    "E-commerce",
    "Software & IT",
    "Manufacturing",
    "Digital Agency",
    "Logistics",
    "Healthcare",
    "Education",
    "Retail",
    "Hospitality",
)
CITIES = ("Dhaka", "Chattogram", "Sylhet", "Rajshahi", "Khulna", "Gazipur", "Narayanganj")
AREAS = (
    "Dhanmondi",
    "Gulshan",
    "Banani",
    "Uttara",
    "Mirpur",
    "Bashundhara",
    "Agrabad",
    "Nasirabad",
    "Zindabazar",
    "Motijheel",
    "Badda",
    "Mohakhali",
)
JOB_TITLES = (
    "Managing Director",
    "Owner",
    "Head of Operations",
    "Procurement Manager",
    "Marketing Lead",
    "CTO",
    "Business Owner",
    "Admin Officer",
)
PHONE_PREFIXES = ("013", "014", "015", "016", "017", "018", "019")
LEAD_TEMPLATES = (
    (
        "3 bed flat in {area}",
        "South facing, lift and parking. Budget in BDT.",
        6_500_000,
        9_500_000,
        ["flat", "residential"],
    ),
    (
        "Office space in {area}, 2000 sft",
        "Generator backup, 24/7 security, corporate lease.",
        120_000,
        260_000,
        ["office", "rent"],
    ),
    (
        "CRM & sales dashboard setup",
        "Team of 12 reps, Bangla + English support needed.",
        180_000,
        450_000,
        ["software", "b2b"],
    ),
    (
        "E-commerce website & POS sync",
        "bkash/Nagad integration and courier tracking.",
        85_000,
        220_000,
        ["ecommerce", "web"],
    ),
    (
        "Duplex plot near {area}",
        "vai {area} er dike 5 katha plot ase? ready registration hole valo.",
        12_000_000,
        25_000_000,
        ["plot", "high-value"],
    ),
    (
        "Monthly digital marketing retainer",
        "Meta + Google ads management for seasonal campaign.",
        45_000,
        120_000,
        ["agency", "retainer"],
    ),
    (
        "Warehouse rental in {area}",
        "Needs truck access and loading bay, 5000 sft.",
        200_000,
        400_000,
        ["warehouse", "logistics"],
    ),
    (
        "Corporate training & onboarding",
        "2-day workshop for 25 sales executives.",
        60_000,
        140_000,
        ["training", "corporate"],
    ),
    (
        "Showroom interior renovation",
        "Full fit-out within 6 weeks before launch.",
        450_000,
        1_100_000,
        ["interior", "urgent"],
    ),
    (
        "Bulk hardware supply order",
        "Laptops and networking gear for new branch.",
        350_000,
        900_000,
        ["hardware", "bulk"],
    ),
)
STATUS_WEIGHTS = (
    (LeadStatus.NEW.value, 30),
    (LeadStatus.CONTACTED.value, 28),
    (LeadStatus.QUALIFIED.value, 22),
    (LeadStatus.UNQUALIFIED.value, 10),
    (LeadStatus.CONVERTED.value, 10),
)


def _pick_status(rng: random.Random) -> str:
    values, weights = zip(*STATUS_WEIGHTS, strict=True)
    return rng.choices(values, weights=weights, k=1)[0]


def _score_band(score: int) -> str:
    if score >= 75:
        return "hot"
    if score >= 45:
        return "warm"
    return "cold"


async def seed_bulk() -> None:
    rng = random.Random(42)
    pw_hash = hash_password(PASSWORD)
    now = datetime.now(UTC)

    async with AsyncSessionLocal() as db:
        existing = await db.execute(select(User).where(User.email == MARKER_EMAIL))
        if existing.scalar_one_or_none() is not None:
            print("Bulk demo data already present. Nothing changed.")
            return

        sources = list(
            (await db.execute(select(LeadSource).order_by(LeadSource.id))).scalars().all()
        )
        if not sources:
            raise RuntimeError("No lead_sources found. Run `alembic upgrade head` first.")

        # 1. Teams (4) + Users (12)
        team_specs = [
            (
                "Dhaka North Sales",
                "Gulshan, Banani & Uttara territory",
                "bulk.head.dn@bridge.demo",
                "Faridul Islam",
            ),
            (
                "Dhaka South Sales",
                "Dhanmondi, Motijheel & Old Dhaka",
                "bulk.head.ds@bridge.demo",
                "Sharmin Akter",
            ),
            (
                "Chattogram Enterprise",
                "Agrabad & Nasirabad accounts",
                "bulk.head.ctg@bridge.demo",
                "Mizanur Rahman",
            ),
            (
                "Sylhet Regional",
                "Regional SME & real estate inquiries",
                "bulk.head.syl@bridge.demo",
                "Tahmina Begum",
            ),
        ]
        admin = User(
            email=MARKER_EMAIL,
            full_name="Bulk Demo Admin",
            phone_e164="+8801700000001",
            hashed_password=pw_hash,
            role=UserRole.ADMIN,
        )
        teams: list[Team] = []
        heads: list[User] = []
        for idx, (tname, tdesc, hemail, hname) in enumerate(team_specs, start=2):
            head = User(
                email=hemail,
                full_name=hname,
                phone_e164=f"+88017000000{idx:02d}",
                hashed_password=pw_hash,
                role=UserRole.MANAGER,
            )
            team = Team(name=tname, description=tdesc, lead=head)
            heads.append(head)
            teams.append(team)

        rep_specs = [
            ("bulk.rep1@bridge.demo", "Nafis Karim", 0),
            ("bulk.rep2@bridge.demo", "Raisa Sultana", 0),
            ("bulk.rep3@bridge.demo", "Sajib Hossain", 1),
            ("bulk.rep4@bridge.demo", "Lamia Chowdhury", 1),
            ("bulk.rep5@bridge.demo", "Tariqul Alam", 2),
            ("bulk.rep6@bridge.demo", "Nusrat Noor", 2),
            ("bulk.rep7@bridge.demo", "Rashed Miah", 3),
        ]
        reps: list[User] = []
        for idx, (remail, rname, team_idx) in enumerate(rep_specs, start=10):
            reps.append(
                User(
                    email=remail,
                    full_name=rname,
                    phone_e164=f"+88017000000{idx:02d}",
                    hashed_password=pw_hash,
                    role=UserRole.SALES_REP,
                    team=teams[team_idx],
                )
            )

        db.add_all([admin, *heads, *teams, *reps])
        await db.flush()

        # Assign managers to their own team too for consistent team_id scoping
        for head, team in zip(heads, teams, strict=True):
            head.team_id = team.id

        # 2. Companies (80)
        companies: list[Company] = []
        for i in range(80):
            owner = rng.choice(reps)
            prefix = COMPANY_PREFIXES[i % len(COMPANY_PREFIXES)]
            suffix = COMPANY_SUFFIXES[(i // len(COMPANY_PREFIXES) + i) % len(COMPANY_SUFFIXES)]
            city = rng.choice(CITIES)
            area = rng.choice(AREAS)
            slug = f"{prefix}-{suffix}-{i + 1}".lower().replace(" ", "-").replace("&", "and")
            companies.append(
                Company(
                    name=f"{prefix} {suffix} {i + 1}" if i >= 40 else f"{prefix} {suffix}",
                    industry=rng.choice(INDUSTRIES),
                    website=f"https://{slug}.example.com",
                    address=f"House {rng.randint(1, 90)}, Road {rng.randint(1, 25)}, {area}",
                    city=city,
                    owner_id=owner.id,
                    created_at=now - timedelta(days=rng.randint(1, 180)),
                )
            )
        db.add_all(companies)
        await db.flush()

        # 3. Contacts (150) + ContactIdentifiers (230: 150 primary phones + 80 primary emails)
        contacts: list[Contact] = []
        identifiers: list[ContactIdentifier] = []
        phone_pool: list[str] = []

        for i in range(150):
            owner = rng.choice(reps)
            company = rng.choice(companies) if rng.random() < 0.8 else None
            full_name = f"{rng.choice(FIRST_NAMES)} {rng.choice(LAST_NAMES)}"
            lang = rng.choices(("en", "banglish", "bn"), weights=(45, 35, 20), k=1)[0]

            # Intentionally reuse ~10 earlier phones so duplicate warnings can be tested.
            if i >= 20 and i % 13 == 0 and phone_pool:
                raw_phone = rng.choice(phone_pool)
            else:
                prefix = rng.choice(PHONE_PREFIXES)
                raw_phone = f"{prefix}{10000000 + i * 7919 % 89999999:08d}"
                phone_pool.append(raw_phone)
            phone_e164 = normalize_phone(raw_phone)

            has_email = i < 80
            email = f"contact.{i + 1}@example.com" if has_email else None
            created_at = now - timedelta(days=rng.randint(1, 150), hours=rng.randint(0, 23))

            contact = Contact(
                company_id=company.id if company else None,
                full_name=full_name,
                job_title=rng.choice(JOB_TITLES) if company else None,
                preferred_language=lang,
                primary_email=email,
                primary_phone_e164=phone_e164,
                owner_id=owner.id,
                team_id=owner.team_id,
                created_at=created_at,
                updated_at=created_at,
            )
            contacts.append(contact)
            db.add(contact)
            await db.flush()

            identifiers.append(
                ContactIdentifier(
                    contact_id=contact.id,
                    kind=IdentifierKind.PHONE.value,
                    value_raw=raw_phone,
                    value_normalized=phone_e164,
                    is_primary=True,
                    created_at=created_at,
                )
            )
            if email is not None:
                identifiers.append(
                    ContactIdentifier(
                        contact_id=contact.id,
                        kind=IdentifierKind.EMAIL.value,
                        value_raw=email,
                        value_normalized=normalize_email(email),
                        is_primary=True,
                        created_at=created_at,
                    )
                )
        db.add_all(identifiers)

        # 4. Leads (225)
        leads: list[Lead] = []
        for i in range(225):
            contact = contacts[i] if i < len(contacts) else rng.choice(contacts)
            owner = rng.choice(reps)
            area = rng.choice(AREAS)
            title_tpl, req_tpl, bmin, bmax, tags = rng.choice(LEAD_TEMPLATES)
            status = _pick_status(rng)
            created_at = now - timedelta(days=rng.randint(0, 120), minutes=rng.randint(0, 1400))
            last_activity = (
                created_at + timedelta(hours=rng.randint(1, 72))
                if status != LeadStatus.NEW.value
                else None
            )
            score = rng.randint(20, 98) if status != LeadStatus.NEW.value else None
            converted_at = (
                created_at + timedelta(days=rng.randint(2, 21))
                if status == LeadStatus.CONVERTED.value
                else None
            )
            budget_min = Decimal(bmin) * Decimal(rng.choice((1, 1, 1.25)))
            budget_max = Decimal(bmax) * Decimal(rng.choice((1, 1.2, 1.5)))
            if budget_max < budget_min:
                budget_max = budget_min + Decimal(50_000)

            leads.append(
                Lead(
                    contact_id=contact.id,
                    company_id=contact.company_id,
                    source_id=rng.choice(sources).id,
                    owner_id=owner.id,
                    team_id=owner.team_id,
                    title=title_tpl.format(area=area),
                    status=status,
                    requirements=req_tpl.format(area=area),
                    budget_min=budget_min.quantize(Decimal("0.01")),
                    budget_max=budget_max.quantize(Decimal("0.01")),
                    currency="BDT",
                    tags=tags,
                    custom_data={"territory": area, "batch": "bulk_demo_v1"},
                    score=score,
                    score_band=_score_band(score) if score is not None else None,
                    scored_at=last_activity if score is not None else None,
                    last_activity_at=last_activity,
                    converted_at=converted_at,
                    created_by=rng.choice([owner.id, admin.id]),
                    created_at=created_at,
                    updated_at=last_activity or created_at,
                )
            )
        db.add_all(leads)
        await db.commit()

    total = (
        len(teams)
        + 1
        + len(heads)
        + len(reps)
        + len(companies)
        + len(contacts)
        + len(identifiers)
        + len(leads)
    )
    print("Seeded bulk demo dataset:")
    print(f"  teams:               {len(teams)}")
    print(f"  users:               {1 + len(heads) + len(reps)}")
    print(f"  companies:           {len(companies)}")
    print(f"  contacts:            {len(contacts)}")
    print(f"  contact_identifiers: {len(identifiers)}")
    print(f"  leads:               {len(leads)}")
    print(f"  TOTAL inserted:      {total} rows")
    print(f"Demo login: {MARKER_EMAIL} (password from SEED_PASSWORD, default 'Password123!')")


if __name__ == "__main__":
    asyncio.run(seed_bulk())
