import uuid

from fastapi import HTTPException, status
from sqlalchemy import or_, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload
from sqlalchemy.orm.exc import StaleDataError

from app.core.access import scope_to_user, visible_users_clause
from app.models.company import Company
from app.models.contact import Contact
from app.models.lead import Lead, LeadSource, LeadStatus
from app.models.mixins import utcnow
from app.models.user import User, UserRole
from app.schemas.lead import LeadAssign, LeadCreate, LeadUpdate
from app.services.contact_service import build_contact, escape_like
from app.services.notification_service import create_notification, dispatch_notification
from app.services.pagination import decode_cursor, encode_cursor
from app.services.pipeline_service import ensure_deal_for_lead, sync_deal_from_lead

LEAD_LOAD = (
    joinedload(Lead.contact),
    joinedload(Lead.company),
    joinedload(Lead.source),
    joinedload(Lead.owner),
)
STALE_DETAIL = "This lead was changed by someone else. Reload it and try again."


async def list_sources(db: AsyncSession) -> list[LeadSource]:
    result = await db.execute(
        select(LeadSource).where(LeadSource.is_active.is_(True)).order_by(LeadSource.label.asc())
    )
    return list(result.scalars().all())


async def _require_source(db: AsyncSession, source_id: int | None) -> None:
    if source_id is None:
        return
    source = await db.get(LeadSource, source_id)
    if source is None or not source.is_active:
        raise HTTPException(status_code=422, detail="Unknown lead source.")


async def resolve_owner(db: AsyncSession, current_user: User, owner_id: uuid.UUID | None) -> User:
    """Return the user a lead may be assigned to.

    A sales rep can only keep leads for themselves. A manager can assign inside the teams they
    lead. An admin can assign to any active user.
    """
    if owner_id is None or owner_id == current_user.id:
        return current_user
    if current_user.role == UserRole.SALES_REP:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a manager or admin can assign a lead to someone else.",
        )
    stmt = select(User).where(User.id == owner_id, User.is_active.is_(True))
    clause = visible_users_clause(current_user)
    if clause is not None:
        stmt = stmt.where(clause)
    owner = (await db.execute(stmt)).scalar_one_or_none()
    if owner is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Assignee not found.")
    return owner


async def get_lead(db: AsyncSession, user: User, lead_id: uuid.UUID) -> Lead:
    stmt = (
        scope_to_user(select(Lead), Lead, user)
        .where(Lead.id == lead_id)
        .options(*LEAD_LOAD)
        .execution_options(populate_existing=True)
    )
    lead = (await db.execute(stmt)).unique().scalar_one_or_none()
    if lead is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lead not found.")
    return lead


async def create_lead(db: AsyncSession, user: User, payload: LeadCreate) -> Lead:
    owner = await resolve_owner(db, user, payload.owner_id)
    await _require_source(db, payload.source_id)

    if payload.contact is not None:
        contact = await build_contact(db, payload.contact, owner)
    else:
        result = await db.execute(
            scope_to_user(select(Contact), Contact, user).where(Contact.id == payload.contact_id)
        )
        contact = result.scalar_one_or_none()
        if contact is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contact not found.")

    lead = Lead(
        title=payload.title,
        contact_id=contact.id,
        company_id=contact.company_id,
        source_id=payload.source_id,
        requirements=payload.requirements,
        budget_min=payload.budget_min,
        budget_max=payload.budget_max,
        currency=payload.currency,
        tags=payload.tags,
        owner_id=owner.id,
        team_id=owner.team_id,
        created_by=user.id,
    )
    db.add(lead)
    await db.flush()
    await ensure_deal_for_lead(db, lead, created_by=user.id)
    notification = None
    if owner.id != user.id:
        notification = await create_notification(
            db,
            recipient_id=owner.id,
            actor_id=user.id,
            type="lead.assigned",
            title=f"New lead assigned: {lead.title}",
            body=f"{user.full_name} assigned this lead to you.",
            link_path=f"/leads/{lead.id}",
            payload={"lead_id": str(lead.id)},
        )
    await db.commit()
    await dispatch_notification(db, notification)
    return await get_lead(db, user, lead.id)


async def list_leads(
    db: AsyncSession,
    user: User,
    *,
    q: str | None = None,
    status_filter: LeadStatus | None = None,
    source_id: int | None = None,
    owner_id: uuid.UUID | None = None,
    cursor: str | None = None,
    limit: int = 20,
) -> tuple[list[Lead], str | None]:
    stmt = scope_to_user(select(Lead), Lead, user).options(*LEAD_LOAD)
    if status_filter is not None:
        stmt = stmt.where(Lead.status == status_filter.value)
    if source_id is not None:
        stmt = stmt.where(Lead.source_id == source_id)
    if owner_id is not None:
        stmt = stmt.where(Lead.owner_id == owner_id)
    if q and q.strip():
        pattern = f"%{escape_like(q.strip())}%"
        stmt = stmt.where(
            or_(
                Lead.title.ilike(pattern, escape="\\"),
                Lead.contact.has(
                    or_(
                        Contact.full_name.ilike(pattern, escape="\\"),
                        Contact.primary_phone_e164.ilike(pattern, escape="\\"),
                        Contact.primary_email.ilike(pattern, escape="\\"),
                    )
                ),
                Lead.company.has(Company.name.ilike(pattern, escape="\\")),
            )
        )
    if cursor:
        stmt = stmt.where(tuple_(Lead.created_at, Lead.id) < tuple_(*decode_cursor(cursor)))
    stmt = stmt.order_by(Lead.created_at.desc(), Lead.id.desc()).limit(limit + 1)

    rows = list((await db.execute(stmt)).unique().scalars().all())
    next_cursor = None
    if len(rows) > limit:
        rows = rows[:limit]
        next_cursor = encode_cursor(rows[-1].created_at, rows[-1].id)
    return rows, next_cursor


def _check_version(lead: Lead, version: int) -> None:
    if lead.version != version:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=STALE_DETAIL)


async def _commit_versioned(db: AsyncSession) -> None:
    try:
        await db.commit()
    except StaleDataError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=STALE_DETAIL) from exc


async def update_lead(
    db: AsyncSession, user: User, lead_id: uuid.UUID, payload: LeadUpdate
) -> Lead:
    lead = await get_lead(db, user, lead_id)
    _check_version(lead, payload.version)
    sent = payload.model_fields_set - {"version"}

    # Validate everything before touching the lead, so a rejected request leaves nothing dirty.
    budget_min = payload.budget_min if "budget_min" in sent else lead.budget_min
    budget_max = payload.budget_max if "budget_max" in sent else lead.budget_max
    if budget_min is not None and budget_max is not None and budget_max < budget_min:
        raise HTTPException(
            status_code=422,
            detail="Maximum budget cannot be lower than minimum budget.",
        )
    if "source_id" in sent:
        await _require_source(db, payload.source_id)
        lead.source_id = payload.source_id

    lead.budget_min = budget_min
    lead.budget_max = budget_max
    if "title" in sent and payload.title:
        lead.title = payload.title.strip()
    if "requirements" in sent:
        lead.requirements = payload.requirements
    if "currency" in sent and payload.currency:
        lead.currency = payload.currency
    if "tags" in sent and payload.tags is not None:
        lead.tags = payload.tags
    if "status" in sent and payload.status is not None:
        lead.status = payload.status.value
        if payload.status == LeadStatus.CONVERTED and lead.converted_at is None:
            lead.converted_at = utcnow()
        elif payload.status != LeadStatus.CONVERTED and lead.converted_at is not None:
            lead.converted_at = None

    await sync_deal_from_lead(db, lead, changed_by=user.id)
    notification = None
    if new_owner.id != user.id and new_owner.id != previous_owner_id:
        notification = await create_notification(
            db,
            recipient_id=new_owner.id,
            actor_id=user.id,
            type="lead.assigned",
            title=f"Lead assigned: {lead.title}",
            body=f"{user.full_name} assigned this lead to you.",
            link_path=f"/leads/{lead.id}",
            payload={"lead_id": str(lead.id)},
        )
    await _commit_versioned(db)
    await dispatch_notification(db, notification)
    return await get_lead(db, user, lead_id)


async def assign_lead(
    db: AsyncSession, user: User, lead_id: uuid.UUID, payload: LeadAssign
) -> Lead:
    """Move a lead to another rep. The lead's team follows the new owner's team."""
    lead = await get_lead(db, user, lead_id)
    _check_version(lead, payload.version)
    new_owner = await resolve_owner(db, user, payload.owner_id)

    previous_owner_id = lead.owner_id
    lead.owner_id = new_owner.id
    lead.team_id = new_owner.team_id
    # The contact follows the lead when it belonged to the previous owner, so the new owner can
    # open and edit the person they are now responsible for.
    contact = lead.contact
    if contact.owner_id is None or contact.owner_id == previous_owner_id:
        contact.owner_id = new_owner.id
        contact.team_id = new_owner.team_id

    await sync_deal_from_lead(db, lead, changed_by=user.id)
    notification = None
    if new_owner.id != user.id and new_owner.id != previous_owner_id:
        notification = await create_notification(
            db,
            recipient_id=new_owner.id,
            actor_id=user.id,
            type="lead.assigned",
            title=f"Lead assigned: {lead.title}",
            body=f"{user.full_name} assigned this lead to you.",
            link_path=f"/leads/{lead.id}",
            payload={"lead_id": str(lead.id)},
        )
    await _commit_versioned(db)
    await dispatch_notification(db, notification)
    return await get_lead(db, user, lead_id)


async def delete_lead(db: AsyncSession, user: User, lead_id: uuid.UUID) -> None:
    lead = await get_lead(db, user, lead_id)
    lead.soft_delete()
    await sync_deal_from_lead(db, lead, changed_by=user.id)
    await _commit_versioned(db)
