"""Leads sent by visitors from the public landing page."""

from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.contact import Contact
from app.models.lead import Lead, LeadSource
from app.models.mixins import utcnow
from app.schemas.public_lead import PublicLeadCreate
from app.services.contact_service import build_contact
from app.services.normalizers import normalize_email, normalize_phone
from app.services.pipeline_service import ensure_deal_for_lead

WEBSITE_SOURCE_CODE = "website"
LANDING_PAGE_TAG = "landing-page"
REPEAT_WINDOW = timedelta(minutes=10)


async def _is_repeat(db: AsyncSession, payload: PublicLeadCreate) -> bool:
    """True when the same visitor just sent the same message, for example by a double click."""
    phone = normalize_phone(payload.phone) if payload.phone else None
    email = normalize_email(payload.email) if payload.email else None
    stmt = (
        select(Lead.id)
        .join(Contact, Contact.id == Lead.contact_id)
        .where(
            Lead.created_at > utcnow() - REPEAT_WINDOW,
            Lead.tags.contains([LANDING_PAGE_TAG]),
            Lead.requirements.is_not_distinct_from(payload.message),
            Contact.primary_phone_e164.is_not_distinct_from(phone),
            Contact.primary_email.is_not_distinct_from(email),
        )
        .limit(1)
    )
    return await db.scalar(stmt) is not None


async def receive_lead(db: AsyncSession, payload: PublicLeadCreate) -> None:
    """Save the enquiry as a new, unassigned lead. Only admins see it until one assigns it."""
    if payload.website.strip() or await _is_repeat(db, payload):
        return

    source_id = await db.scalar(
        select(LeadSource.id).where(
            LeadSource.code == WEBSITE_SOURCE_CODE, LeadSource.is_active.is_(True)
        )
    )
    contact = await build_contact(db, payload.to_contact(), owner=None)
    lead = Lead(
        title=f"Website enquiry: {payload.company_name or payload.full_name}"[:200],
        contact_id=contact.id,
        company_id=contact.company_id,
        source_id=source_id,
        requirements=payload.message,
        tags=[LANDING_PAGE_TAG],
    )
    db.add(lead)
    await db.flush()
    await ensure_deal_for_lead(db, lead, created_by=None)
    await db.commit()
