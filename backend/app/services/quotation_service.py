"""Automated Quotation & Proposal Generator (Feature 9)."""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import ROUND_HALF_UP, Decimal, InvalidOperation
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload
from sqlalchemy.orm.exc import StaleDataError

from app.core.access import scope_to_user, visibility_clause
from app.models.activity import Activity, ActivityType
from app.models.company import Company
from app.models.contact import Contact
from app.models.deal import Deal
from app.models.lead import Lead
from app.models.mixins import utcnow
from app.models.quotation import (
    DiscountType,
    DocumentSequence,
    Quotation,
    QuotationItem,
    QuotationStatus,
)
from app.models.user import User
from app.schemas.quotation import (
    QuotationCompanyRef,
    QuotationContactRef,
    QuotationCreate,
    QuotationCreatorRef,
    QuotationDealRef,
    QuotationItemInput,
    QuotationItemRead,
    QuotationLeadRef,
    QuotationRead,
    QuotationStatusUpdate,
    QuotationSummary,
    QuotationUpdate,
)
from app.services.pdf.quotation_pdf import (
    QuotationPdfData,
    QuotationPdfItem,
    render_quotation_pdf,
)

MONEY = Decimal("0.01")
ZERO = Decimal("0")
STALE_DETAIL = "This quotation was changed by someone else. Reload it and try again."

VALID_STATUS_TRANSITIONS: dict[str, set[str]] = {
    QuotationStatus.DRAFT.value: {QuotationStatus.SENT.value},
    QuotationStatus.SENT.value: {
        QuotationStatus.ACCEPTED.value,
        QuotationStatus.REJECTED.value,
    },
    QuotationStatus.ACCEPTED.value: set(),
    QuotationStatus.REJECTED.value: set(),
    QuotationStatus.EXPIRED.value: set(),
}

QUOTATION_LOAD = (
    joinedload(Quotation.items),
    joinedload(Quotation.creator),
)


@dataclass(frozen=True)
class CalculatedItem:
    position: int
    name: str
    description: str | None
    quantity: Decimal
    unit: str
    unit_price: Decimal
    discount_pct: Decimal
    tax_rate: Decimal
    line_total: Decimal


@dataclass(frozen=True)
class QuotationTotals:
    items: list[CalculatedItem]
    subtotal: Decimal
    discount_amount: Decimal
    tax_total: Decimal
    grand_total: Decimal


def _to_decimal(value: Any, field: str) -> Decimal:
    try:
        result = Decimal(str(value))
    except (InvalidOperation, ValueError, TypeError) as exc:
        raise ValueError(f"Invalid {field}.") from exc
    if not result.is_finite():
        raise ValueError(f"Invalid {field}.")
    return result


def _money(value: Decimal) -> Decimal:
    return value.quantize(MONEY, rounding=ROUND_HALF_UP)


def _get(item: Any, key: str, default: Any = None) -> Any:
    if isinstance(item, dict):
        return item.get(key, default)
    return getattr(item, key, default)


def calculate_quotation(
    items: Sequence[QuotationItemInput | dict[str, Any] | Any],
    discount_type: DiscountType | str | None,
    discount_value: Decimal | int | str | None,
) -> QuotationTotals:
    """Calculate line totals, subtotal, overall discount, tax and grand total.

    Formula per line:
      gross = quantity * unit_price
      discount = gross * discount_pct / 100
      net = gross - discount
      tax = net * tax_rate / 100
      line_total = net + tax
    Quotation totals:
      subtotal = sum(net)
      overall discount = subtotal * discount_value / 100 (percent) or discount_value (amount)
      tax_total = sum(tax)
      grand_total = subtotal - overall discount + tax_total
    """
    if not items:
        raise ValueError("At least one line item is required.")

    normalized_type: str | None = None
    if isinstance(discount_type, DiscountType):
        normalized_type = discount_type.value
    elif discount_type is not None:
        normalized_type = str(discount_type).lower()
    if normalized_type is not None and normalized_type not in {
        DiscountType.PERCENT.value,
        DiscountType.AMOUNT.value,
    }:
        raise ValueError("Discount type must be percent or amount.")

    overall_value = _to_decimal(discount_value if discount_value is not None else ZERO, "discount")
    if overall_value < 0:
        raise ValueError("Discount cannot be negative.")
    if overall_value > 0 and normalized_type is None:
        raise ValueError("Choose a discount type (percent or amount).")
    if normalized_type == DiscountType.PERCENT.value and overall_value > Decimal("100"):
        raise ValueError("Percent discount cannot exceed 100.")

    calculated: list[CalculatedItem] = []
    subtotal = ZERO
    tax_total = ZERO

    for index, item in enumerate(items, start=1):
        name = str(_get(item, "name", "")).strip()
        if not name:
            raise ValueError("Line item name is required.")
        quantity = _to_decimal(_get(item, "quantity"), "quantity")
        unit_price = _to_decimal(_get(item, "unit_price"), "unit_price")
        discount_pct = _to_decimal(_get(item, "discount_pct", ZERO) or ZERO, "discount_pct")
        tax_rate = _to_decimal(_get(item, "tax_rate", ZERO) or ZERO, "tax_rate")
        unit = str(_get(item, "unit", "unit") or "unit").strip() or "unit"
        description = _get(item, "description")
        if description is not None:
            description = str(description).strip() or None

        if quantity <= 0:
            raise ValueError("Quantity must be greater than zero.")
        if unit_price < 0:
            raise ValueError("Unit price cannot be negative.")
        if discount_pct < 0 or discount_pct > Decimal("100"):
            raise ValueError("Item discount must be between 0 and 100 percent.")
        if tax_rate < 0 or tax_rate > Decimal("100"):
            raise ValueError("Tax rate must be between 0 and 100 percent.")

        gross = quantity * unit_price
        item_discount = gross * discount_pct / Decimal("100")
        net = gross - item_discount
        item_tax = net * tax_rate / Decimal("100")
        line_total = _money(net + item_tax)

        subtotal += net
        tax_total += item_tax
        calculated.append(
            CalculatedItem(
                position=index,
                name=name,
                description=description,
                quantity=quantity,
                unit=unit,
                unit_price=_money(unit_price),
                discount_pct=discount_pct,
                tax_rate=tax_rate,
                line_total=line_total,
            )
        )

    subtotal = _money(subtotal)
    tax_total = _money(tax_total)
    if normalized_type == DiscountType.PERCENT.value:
        discount_amount = _money(subtotal * overall_value / Decimal("100"))
    elif normalized_type == DiscountType.AMOUNT.value:
        if overall_value > subtotal:
            raise ValueError("Discount cannot exceed subtotal.")
        discount_amount = _money(overall_value)
    else:
        discount_amount = ZERO
    grand_total = _money(subtotal - discount_amount + tax_total)
    if grand_total < 0:
        grand_total = ZERO

    return QuotationTotals(
        items=calculated,
        subtotal=subtotal,
        discount_amount=discount_amount,
        tax_total=tax_total,
        grand_total=grand_total,
    )


def _calculate_or_422(
    items: Sequence[Any], discount_type: Any, discount_value: Any
) -> QuotationTotals:
    try:
        return calculate_quotation(items, discount_type, discount_value)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc


def _check_version(quotation: Quotation, version: int) -> None:
    if quotation.version != version:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=STALE_DETAIL)


async def _commit_versioned(db: AsyncSession) -> None:
    try:
        await db.commit()
    except StaleDataError as exc:
        await db.rollback()
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=STALE_DETAIL) from exc


def _visible_quotation_stmt(user: User):
    stmt = select(Quotation).join(Deal, Deal.id == Quotation.deal_id).options(*QUOTATION_LOAD)
    clause = visibility_clause(Deal, user)
    if clause is not None:
        stmt = stmt.where(clause)
    return stmt


def _visible_filter_clause(user: User):
    return visibility_clause(Deal, user)


async def get_quotation(db: AsyncSession, user: User, quotation_id: uuid.UUID) -> Quotation:
    stmt = (
        _visible_quotation_stmt(user)
        .where(Quotation.id == quotation_id)
        .execution_options(populate_existing=True)
    )
    quotation = (await db.execute(stmt)).unique().scalar_one_or_none()
    if quotation is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Quotation not found.")
    return quotation


async def _next_quote_number(db: AsyncSession, year: int) -> str:
    await db.execute(
        pg_insert(DocumentSequence)
        .values(doc_type="quotation", year=year, last_value=0)
        .on_conflict_do_nothing(index_elements=["doc_type", "year"])
    )
    sequence = (
        await db.execute(
            select(DocumentSequence)
            .where(
                DocumentSequence.doc_type == "quotation",
                DocumentSequence.year == year,
            )
            .with_for_update()
        )
    ).scalar_one()
    sequence.last_value += 1
    await db.flush()
    return f"QT-{year}-{sequence.last_value:04d}"


def _replace_items(quotation: Quotation, totals: QuotationTotals) -> None:
    quotation.items.clear()
    for item in totals.items:
        quotation.items.append(
            QuotationItem(
                position=item.position,
                name=item.name,
                description=item.description,
                quantity=item.quantity,
                unit=item.unit,
                unit_price=item.unit_price,
                discount_pct=item.discount_pct,
                tax_rate=item.tax_rate,
                line_total=item.line_total,
            )
        )


def _existing_item_dicts(quotation: Quotation) -> list[dict[str, Any]]:
    return [
        {
            "name": item.name,
            "description": item.description,
            "quantity": item.quantity,
            "unit": item.unit,
            "unit_price": item.unit_price,
            "discount_pct": item.discount_pct,
            "tax_rate": item.tax_rate,
        }
        for item in quotation.items
    ]


async def create_quotation(db: AsyncSession, user: User, payload: QuotationCreate) -> Quotation:
    deal = (
        await db.execute(scope_to_user(select(Deal), Deal, user).where(Deal.id == payload.deal_id))
    ).scalar_one_or_none()
    if deal is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Deal not found.")

    totals = _calculate_or_422(payload.items, payload.discount_type, payload.discount_value)
    now = utcnow()
    quote_number = await _next_quote_number(db, now.year)
    terms = payload.terms.strip() if payload.terms and payload.terms.strip() else None
    quotation = Quotation(
        deal_id=deal.id,
        quote_number=quote_number,
        revision=1,
        status=QuotationStatus.DRAFT.value,
        currency=payload.currency,
        subtotal=totals.subtotal,
        discount_type=(payload.discount_type.value if payload.discount_type is not None else None),
        discount_value=payload.discount_value,
        tax_total=totals.tax_total,
        grand_total=totals.grand_total,
        valid_until=payload.valid_until,
        terms=terms,
        created_by=user.id,
    )
    _replace_items(quotation, totals)
    db.add(quotation)
    await db.flush()
    await db.commit()
    return await get_quotation(db, user, quotation.id)


async def update_quotation(
    db: AsyncSession,
    user: User,
    quotation_id: uuid.UUID,
    payload: QuotationUpdate,
) -> Quotation:
    quotation = await get_quotation(db, user, quotation_id)
    _check_version(quotation, payload.version)
    if quotation.status != QuotationStatus.DRAFT.value:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only draft quotations can be edited.",
        )
    sent = payload.model_fields_set - {"version"}

    current_discount_type = (
        DiscountType(quotation.discount_type) if quotation.discount_type else None
    )
    discount_type = payload.discount_type if "discount_type" in sent else current_discount_type
    discount_value = (
        payload.discount_value if "discount_value" in sent else quotation.discount_value
    )
    if discount_value is None:
        discount_value = ZERO

    if "items" in sent and payload.items is not None:
        raw_items: Sequence[Any] = payload.items
    else:
        raw_items = _existing_item_dicts(quotation)

    totals = _calculate_or_422(raw_items, discount_type, discount_value)

    if "valid_until" in sent:
        quotation.valid_until = payload.valid_until
    if "terms" in sent:
        quotation.terms = payload.terms.strip() if payload.terms and payload.terms.strip() else None
    quotation.subtotal = totals.subtotal
    quotation.discount_type = discount_type.value if discount_type is not None else None
    quotation.discount_value = discount_value
    quotation.tax_total = totals.tax_total
    quotation.grand_total = totals.grand_total
    if "items" in sent and payload.items is not None:
        quotation.items.clear()
        await db.flush()
        _replace_items(quotation, totals)

    await _commit_versioned(db)
    return await get_quotation(db, user, quotation_id)


async def delete_quotation(db: AsyncSession, user: User, quotation_id: uuid.UUID) -> None:
    quotation = await get_quotation(db, user, quotation_id)
    quotation.soft_delete()
    await _commit_versioned(db)


async def _log_status_activity(
    db: AsyncSession,
    quotation: Quotation,
    new_status: QuotationStatus,
    user: User,
    now: datetime,
) -> None:
    deal = await db.get(Deal, quotation.deal_id)
    if deal is None:
        return
    activity = Activity(
        type=ActivityType.NOTE.value,
        direction="outbound",
        subject=f"Quotation {quotation.quote_number} {new_status.value}"[:255],
        body=(
            f"Quotation {quotation.quote_number} for {deal.title} was marked "
            f"{new_status.value}. Total {quotation.currency} "
            f"{quotation.grand_total:,.2f}."
        ),
        outcome=new_status.value[:32],
        occurred_at=now,
        contact_id=deal.contact_id,
        lead_id=deal.lead_id,
        deal_id=deal.id,
        extra_metadata={
            "quotation_id": str(quotation.id),
            "quote_number": quotation.quote_number,
            "status": new_status.value,
        },
        created_by=user.id,
    )
    db.add(activity)
    if deal.lead_id is not None:
        lead = await db.get(Lead, deal.lead_id)
        if lead is not None:
            previous = lead.last_activity_at
            if previous is None or previous.tzinfo is None or now > previous:
                lead.last_activity_at = now


async def update_quotation_status(
    db: AsyncSession,
    user: User,
    quotation_id: uuid.UUID,
    payload: QuotationStatusUpdate,
) -> Quotation:
    quotation = await get_quotation(db, user, quotation_id)
    _check_version(quotation, payload.version)
    current = quotation.status
    target = payload.status.value
    if target not in VALID_STATUS_TRANSITIONS.get(current, set()):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Cannot move quotation from {current} to {target}.",
        )
    now = utcnow()
    quotation.status = target
    if payload.status == QuotationStatus.SENT:
        quotation.sent_at = quotation.sent_at or now
    elif payload.status in (QuotationStatus.ACCEPTED, QuotationStatus.REJECTED):
        quotation.responded_at = now
    await _log_status_activity(db, quotation, payload.status, user, now)
    await _commit_versioned(db)
    return await get_quotation(db, user, quotation_id)


async def list_quotations(
    db: AsyncSession,
    user: User,
    *,
    status_filter: QuotationStatus | None = None,
    deal_id: uuid.UUID | None = None,
) -> list[Quotation]:
    stmt = _visible_quotation_stmt(user)
    if status_filter is not None:
        stmt = stmt.where(Quotation.status == status_filter.value)
    if deal_id is not None:
        stmt = stmt.where(Quotation.deal_id == deal_id)
    stmt = stmt.order_by(Quotation.created_at.desc(), Quotation.id.desc())
    return list((await db.execute(stmt)).unique().scalars().all())


async def _count_quotations(db: AsyncSession, user: User, *conditions: Any) -> int:
    stmt = (
        select(func.count())
        .select_from(Quotation)
        .join(Deal, Deal.id == Quotation.deal_id)
        .where(*conditions)
    )
    clause = _visible_filter_clause(user)
    if clause is not None:
        stmt = stmt.where(clause)
    return int((await db.execute(stmt)).scalar_one())


async def _sum_quotations(db: AsyncSession, user: User, *conditions: Any) -> Decimal:
    stmt = (
        select(func.coalesce(func.sum(Quotation.grand_total), 0))
        .select_from(Quotation)
        .join(Deal, Deal.id == Quotation.deal_id)
        .where(*conditions)
    )
    clause = _visible_filter_clause(user)
    if clause is not None:
        stmt = stmt.where(clause)
    value = (await db.execute(stmt)).scalar_one()
    return _money(Decimal(str(value or 0)))


async def get_summary(db: AsyncSession, user: User) -> QuotationSummary:
    total = await _count_quotations(db, user)
    draft = await _count_quotations(db, user, Quotation.status == QuotationStatus.DRAFT.value)
    sent = await _count_quotations(db, user, Quotation.status == QuotationStatus.SENT.value)
    accepted = await _count_quotations(db, user, Quotation.status == QuotationStatus.ACCEPTED.value)
    rejected = await _count_quotations(db, user, Quotation.status == QuotationStatus.REJECTED.value)
    accepted_value = await _sum_quotations(
        db, user, Quotation.status == QuotationStatus.ACCEPTED.value
    )
    total_value = await _sum_quotations(db, user)
    return QuotationSummary(
        total=total,
        draft=draft,
        sent=sent,
        accepted=accepted,
        rejected=rejected,
        accepted_value=accepted_value,
        total_value=total_value,
    )


async def _load_deal_contexts(
    db: AsyncSession, quotations: Sequence[Quotation]
) -> dict[uuid.UUID, dict[str, Any]]:
    deal_ids = {quotation.deal_id for quotation in quotations}
    if not deal_ids:
        return {}
    stmt = (
        select(Deal, Lead, Contact, Company)
        .select_from(Deal)
        .outerjoin(Lead, Lead.id == Deal.lead_id)
        .outerjoin(Contact, Contact.id == Deal.contact_id)
        .outerjoin(Company, Company.id == Deal.company_id)
        .where(Deal.id.in_(deal_ids))
        .execution_options(populate_existing=True)
    )
    rows = (await db.execute(stmt)).all()
    contexts: dict[uuid.UUID, dict[str, Any]] = {}
    for deal, lead, contact, company in rows:
        contexts[deal.id] = {
            "deal": deal,
            "lead": lead,
            "contact": contact,
            "company": company,
        }
    return contexts


def _to_quotation_read(quotation: Quotation, context: dict[str, Any] | None) -> QuotationRead:
    deal_ref: QuotationDealRef | None = None
    if context is not None:
        deal: Deal = context["deal"]
        lead: Lead | None = context["lead"]
        contact: Contact | None = context["contact"]
        company: Company | None = context["company"]
        deal_ref = QuotationDealRef(
            id=deal.id,
            title=deal.title,
            status=deal.status,
            amount=deal.amount,
            currency=deal.currency,
            lead_id=deal.lead_id,
            contact_id=deal.contact_id,
            company_id=deal.company_id,
            lead=QuotationLeadRef.model_validate(lead) if lead is not None else None,
            contact=(QuotationContactRef.model_validate(contact) if contact is not None else None),
            company=(QuotationCompanyRef.model_validate(company) if company is not None else None),
        )
    return QuotationRead(
        id=quotation.id,
        deal_id=quotation.deal_id,
        quote_number=quotation.quote_number,
        revision=quotation.revision,
        status=quotation.status,
        currency=quotation.currency,
        subtotal=quotation.subtotal,
        discount_type=quotation.discount_type,
        discount_value=quotation.discount_value,
        tax_total=quotation.tax_total,
        grand_total=quotation.grand_total,
        valid_until=quotation.valid_until,
        terms=quotation.terms,
        sent_at=quotation.sent_at,
        responded_at=quotation.responded_at,
        version=quotation.version,
        created_by=quotation.created_by,
        created_at=quotation.created_at,
        updated_at=quotation.updated_at,
        items=[QuotationItemRead.model_validate(item) for item in quotation.items],
        deal=deal_ref,
        creator=(
            QuotationCreatorRef.model_validate(quotation.creator)
            if quotation.creator is not None
            else None
        ),
    )


async def quotation_reads(db: AsyncSession, quotations: Sequence[Quotation]) -> list[QuotationRead]:
    contexts = await _load_deal_contexts(db, quotations)
    return [
        _to_quotation_read(quotation, contexts.get(quotation.deal_id)) for quotation in quotations
    ]


async def quotation_read(db: AsyncSession, quotation: Quotation) -> QuotationRead:
    return (await quotation_reads(db, [quotation]))[0]


async def get_quotation_pdf(
    db: AsyncSession, user: User, quotation_id: uuid.UUID
) -> tuple[Quotation, bytes]:
    quotation = await get_quotation(db, user, quotation_id)
    contexts = await _load_deal_contexts(db, [quotation])
    context = contexts.get(quotation.deal_id)
    deal: Deal | None = context["deal"] if context else None
    lead: Lead | None = context["lead"] if context else None
    contact: Contact | None = context["contact"] if context else None
    company: Company | None = context["company"] if context else None

    discount_type = quotation.discount_type
    discount_value = quotation.discount_value
    if discount_type == DiscountType.PERCENT.value:
        discount_amount = _money(quotation.subtotal * discount_value / Decimal("100"))
    elif discount_type == DiscountType.AMOUNT.value:
        discount_amount = _money(discount_value)
    else:
        discount_amount = ZERO

    data = QuotationPdfData(
        quote_number=quotation.quote_number,
        revision=quotation.revision,
        status=quotation.status,
        currency=quotation.currency,
        issue_date=quotation.created_at.astimezone(UTC).date(),
        valid_until=quotation.valid_until,
        deal_title=deal.title if deal is not None else "Deal",
        contact_name=contact.full_name if contact is not None else None,
        contact_email=contact.primary_email if contact is not None else None,
        contact_phone=contact.primary_phone_e164 if contact is not None else None,
        company_name=company.name if company is not None else None,
        company_address=company.address if company is not None else None,
        company_city=company.city if company is not None else None,
        lead_title=lead.title if lead is not None else None,
        items=[
            QuotationPdfItem(
                position=item.position,
                name=item.name,
                description=item.description,
                quantity=item.quantity,
                unit=item.unit,
                unit_price=item.unit_price,
                discount_pct=item.discount_pct,
                tax_rate=item.tax_rate,
                line_total=item.line_total,
            )
            for item in quotation.items
        ],
        subtotal=quotation.subtotal,
        discount_type=discount_type,
        discount_value=discount_value,
        discount_amount=discount_amount,
        tax_total=quotation.tax_total,
        grand_total=quotation.grand_total,
        terms=quotation.terms,
        created_by_name=(quotation.creator.full_name if quotation.creator is not None else None),
    )
    return quotation, render_quotation_pdf(data)
