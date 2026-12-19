import uuid

from fastapi import HTTPException, status
from sqlalchemy import func, or_, select, tuple_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.core.access import scope_to_user, visibility_clause
from app.models.company import Company
from app.models.contact import Contact, ContactIdentifier, IdentifierKind
from app.models.lead import Lead
from app.models.user import User
from app.schemas.contact import ContactInput, ContactUpdate, DuplicateMatch
from app.services.normalizers import normalize_email, normalize_phone
from app.services.pagination import decode_cursor, encode_cursor

CONTACT_LOAD = (joinedload(Contact.company), joinedload(Contact.owner))


def escape_like(term: str) -> str:
    """Escape LIKE wildcards so user input is matched literally."""
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


async def find_or_create_company(db: AsyncSession, name: str, owner: User | None) -> Company:
    """Reuse a company with the same name (case-insensitive), or create it."""
    cleaned = " ".join(name.split())
    result = await db.execute(
        select(Company).where(func.lower(Company.name) == cleaned.lower()).limit(1)
    )
    company = result.scalar_one_or_none()
    if company is None:
        company = Company(name=cleaned, owner_id=owner.id if owner else None)
        db.add(company)
        await db.flush()
    return company


def _identifier(kind: IdentifierKind, raw: str, normalized: str) -> ContactIdentifier:
    return ContactIdentifier(
        kind=kind.value, value_raw=raw, value_normalized=normalized, is_primary=True
    )


async def build_contact(db: AsyncSession, payload: ContactInput, owner: User | None) -> Contact:
    """Create a contact with its primary identifiers. Flushes; the caller commits.

    `owner` is None for enquiries from the public landing page, which start unassigned.
    """
    identifiers: list[ContactIdentifier] = []
    phone_e164 = email = None
    if payload.phone:
        phone_e164 = normalize_phone(payload.phone)
        identifiers.append(_identifier(IdentifierKind.PHONE, payload.phone, phone_e164))
    if payload.email:
        email = normalize_email(payload.email)
        identifiers.append(_identifier(IdentifierKind.EMAIL, payload.email, email))

    company = None
    if payload.company_name:
        company = await find_or_create_company(db, payload.company_name, owner)

    contact = Contact(
        full_name=payload.full_name,
        job_title=payload.job_title,
        preferred_language=payload.preferred_language,
        primary_phone_e164=phone_e164,
        primary_email=email,
        company_id=company.id if company else None,
        owner_id=owner.id if owner else None,
        team_id=owner.team_id if owner else None,
        identifiers=identifiers,
    )
    db.add(contact)
    await db.flush()
    return contact


async def get_contact(db: AsyncSession, user: User, contact_id: uuid.UUID) -> Contact:
    stmt = (
        scope_to_user(select(Contact), Contact, user)
        .where(Contact.id == contact_id)
        .options(*CONTACT_LOAD)
        .execution_options(populate_existing=True)
    )
    contact = (await db.execute(stmt)).unique().scalar_one_or_none()
    if contact is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Contact not found.")
    return contact


async def create_contact(db: AsyncSession, user: User, payload: ContactInput) -> Contact:
    contact = await build_contact(db, payload, user)
    await db.commit()
    return await get_contact(db, user, contact.id)


async def list_contacts(
    db: AsyncSession, user: User, *, q: str | None, cursor: str | None, limit: int
) -> tuple[list[Contact], str | None]:
    stmt = scope_to_user(select(Contact), Contact, user).options(*CONTACT_LOAD)
    if q and q.strip():
        pattern = f"%{escape_like(q.strip())}%"
        stmt = stmt.where(
            or_(
                Contact.full_name.ilike(pattern, escape="\\"),
                Contact.primary_phone_e164.ilike(pattern, escape="\\"),
                Contact.primary_email.ilike(pattern, escape="\\"),
                Contact.company.has(Company.name.ilike(pattern, escape="\\")),
            )
        )
    if cursor:
        stmt = stmt.where(tuple_(Contact.created_at, Contact.id) < tuple_(*decode_cursor(cursor)))
    stmt = stmt.order_by(Contact.created_at.desc(), Contact.id.desc()).limit(limit + 1)

    rows = list((await db.execute(stmt)).unique().scalars().all())
    next_cursor = None
    if len(rows) > limit:
        rows = rows[:limit]
        next_cursor = encode_cursor(rows[-1].created_at, rows[-1].id)
    return rows, next_cursor


async def _set_primary_identifier(
    db: AsyncSession,
    contact: Contact,
    kind: IdentifierKind,
    raw: str | None,
    normalized: str | None,
) -> None:
    result = await db.execute(
        select(ContactIdentifier).where(
            ContactIdentifier.contact_id == contact.id,
            ContactIdentifier.kind == kind.value,
            ContactIdentifier.is_primary.is_(True),
        )
    )
    existing = result.scalar_one_or_none()
    if raw is None or normalized is None:
        if existing is not None:
            await db.delete(existing)
        return
    if existing is None:
        identifier = _identifier(kind, raw, normalized)
        identifier.contact_id = contact.id
        db.add(identifier)
    else:
        existing.value_raw = raw
        existing.value_normalized = normalized


async def update_contact(
    db: AsyncSession, user: User, contact_id: uuid.UUID, payload: ContactUpdate
) -> Contact:
    contact = await get_contact(db, user, contact_id)
    sent = payload.model_fields_set

    if "full_name" in sent and payload.full_name:
        contact.full_name = payload.full_name.strip()
    if "job_title" in sent:
        contact.job_title = payload.job_title
    if "preferred_language" in sent:
        contact.preferred_language = payload.preferred_language
    if "phone" in sent:
        phone_e164 = normalize_phone(payload.phone) if payload.phone else None
        contact.primary_phone_e164 = phone_e164
        await _set_primary_identifier(db, contact, IdentifierKind.PHONE, payload.phone, phone_e164)
    if "email" in sent:
        email = normalize_email(payload.email) if payload.email else None
        contact.primary_email = email
        await _set_primary_identifier(db, contact, IdentifierKind.EMAIL, payload.email, email)
    if "company_name" in sent:
        if payload.company_name:
            company = await find_or_create_company(db, payload.company_name, user)
            contact.company_id = company.id
        else:
            contact.company_id = None

    await db.commit()
    return await get_contact(db, user, contact_id)


async def delete_contact(db: AsyncSession, user: User, contact_id: uuid.UUID) -> None:
    """Soft delete a contact. Refused while the contact still has leads."""
    contact = await get_contact(db, user, contact_id)
    lead_count = await db.scalar(
        select(func.count()).select_from(Lead).where(Lead.contact_id == contact.id)
    )
    if lead_count:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This contact still has leads. Delete or move the leads first.",
        )
    contact.soft_delete()
    await db.commit()


async def find_duplicates(
    db: AsyncSession,
    user: User,
    *,
    phone: str | None,
    email: str | None,
    exclude_contact_id: uuid.UUID | None = None,
) -> list[DuplicateMatch]:
    """Contacts that already use this phone or email.

    The whole workspace is searched, so two reps do not chase the same customer without knowing.
    Only the name, company and owner are returned; `can_view` says if the caller may open it.
    """
    conditions = []
    if phone:
        conditions.append(
            (
                ContactIdentifier.kind.in_(
                    [IdentifierKind.PHONE.value, IdentifierKind.WHATSAPP.value]
                )
            )
            & (ContactIdentifier.value_normalized == normalize_phone(phone))
        )
    if email:
        conditions.append(
            (ContactIdentifier.kind == IdentifierKind.EMAIL.value)
            & (ContactIdentifier.value_normalized == normalize_email(email))
        )
    if not conditions:
        return []

    visible = visibility_clause(Contact, user)
    stmt = (
        select(
            Contact.id,
            Contact.full_name,
            Company.name,
            User.full_name,
            ContactIdentifier.kind,
            (visible if visible is not None else Contact.id.is_not(None)).label("can_view"),
        )
        .join(ContactIdentifier, ContactIdentifier.contact_id == Contact.id)
        .outerjoin(Company, Company.id == Contact.company_id)
        .outerjoin(User, User.id == Contact.owner_id)
        .where(or_(*conditions))
        .order_by(Contact.created_at.desc())
        .limit(50)
    )
    if exclude_contact_id is not None:
        stmt = stmt.where(Contact.id != exclude_contact_id)

    matches: dict[uuid.UUID, DuplicateMatch] = {}
    for contact_id, full_name, company_name, owner_name, kind, can_view in await db.execute(stmt):
        matched = "email" if kind == IdentifierKind.EMAIL.value else "phone"
        match = matches.get(contact_id)
        if match is None:
            matches[contact_id] = DuplicateMatch(
                contact_id=contact_id,
                full_name=full_name,
                company_name=company_name,
                owner_name=owner_name,
                matched_on=[matched],
                can_view=bool(can_view),
            )
        elif matched not in match.matched_on:
            match.matched_on.append(matched)
    return list(matches.values())
