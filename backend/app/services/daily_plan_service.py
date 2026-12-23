"""Business logic for Feature 5 (AI-Powered "Today's Plan").

Strictly scoped to the signed-in employee's own records (`owner_id == user.id`,
`created_by == user.id` for pending Chat-to-Lead imports).
"""

import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Literal
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from fastapi import HTTPException, status
from sqlalchemy import desc, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.activity import Activity, ActivityDirection
from app.models.contact import Contact
from app.models.conversation_import import ConversationImport, ImportStatus
from app.models.daily_plan import (
    DailyPlan,
    DailyPlanItem,
    PlanItemStatus,
    PlanStatus,
)
from app.models.deal import Deal, PipelineStage
from app.models.lead import Lead, LeadStatus
from app.models.mixins import utcnow
from app.models.user import User
from app.schemas.daily_plan import (
    DailyPlanItemContact,
    DailyPlanItemRead,
    DailyPlanRead,
    DailyPlanStats,
    PlanItemFeedbackRequest,
    PlanItemUpdateRequest,
)
from app.services.ai.daily_planner import (
    ActionType,
    PlanCandidate,
    adjust_score_for_feedback,
    generate_plan_copy,
    priority_band_for_score,
)

DEFAULT_MAX_PLAN_ITEMS = 20
DEFAULT_TIMEZONE = "Asia/Dhaka"
ACTIVE_LEAD_STATUSES = (
    LeadStatus.NEW.value,
    LeadStatus.CONTACTED.value,
    LeadStatus.QUALIFIED.value,
)


@dataclass
class ScoredCandidate:
    candidate: PlanCandidate
    lead_id: uuid.UUID | None = None
    deal_id: uuid.UUID | None = None
    conversation_import_id: uuid.UUID | None = None


def resolve_user_timezone(timezone_name: str | None) -> tuple[ZoneInfo, str]:
    candidate = (timezone_name or DEFAULT_TIMEZONE).strip() or DEFAULT_TIMEZONE
    try:
        return ZoneInfo(candidate), candidate
    except ZoneInfoNotFoundError:
        return ZoneInfo(DEFAULT_TIMEZONE), DEFAULT_TIMEZONE


def user_today(user: User, now: datetime | None = None) -> tuple[date, str]:
    tz, label = resolve_user_timezone(user.timezone)
    current = now or utcnow()
    return current.astimezone(tz).date(), label


def _format_bdt_short(amount: Decimal | None, currency: str = "BDT") -> str | None:
    if amount is None:
        return None
    val = float(amount)
    if val >= 10_000_000:
        return f"{currency} {val / 10_000_000:.2f} cr"
    if val >= 100_000:
        return f"{currency} {val / 100_000:.2f} lakh"
    if val >= 1_000:
        return f"{currency} {val:,.0f}"
    return f"{currency} {val:.0f}"


def _value_bonus(amount: Decimal | None) -> int:
    if amount is None:
        return 0
    val = float(amount)
    if val >= 2_500_000:
        return 10
    if val >= 1_000_000:
        return 7
    if val >= 300_000:
        return 4
    if val >= 50_000:
        return 2
    return 0


def _preferred_action_for_contact(
    contact: Contact | None, *, fallback: ActionType = "call"
) -> ActionType:
    if contact is None:
        return fallback
    if contact.primary_phone_e164:
        return fallback if fallback in {"call", "whatsapp"} else "whatsapp"
    if contact.primary_email:
        return "email"
    return "follow_up"


def _lang_for_contact(contact: Contact | None) -> Literal["en", "bn", "banglish"]:
    raw = (contact.preferred_language if contact else None) or "en"
    if raw in ("bn", "banglish", "en"):
        return raw
    return "en"


def _days_since(dt: datetime | None, now: datetime) -> int | None:
    if dt is None:
        return None
    aware = dt if dt.tzinfo is not None else dt.replace(tzinfo=UTC)
    return max(0, (now - aware).days)


async def _load_feedback_weights(db: AsyncSession, user: User, now: datetime) -> dict[str, int]:
    """Sum recent thumbs-up/down signals per action_type for modest ranking nudges."""
    cutoff = now - timedelta(days=90)
    stmt = (
        select(DailyPlanItem.action_type, func.coalesce(func.sum(DailyPlanItem.feedback), 0))
        .join(DailyPlan, DailyPlan.id == DailyPlanItem.plan_id)
        .where(
            DailyPlan.user_id == user.id,
            DailyPlanItem.feedback.is_not(None),
            DailyPlan.generated_at >= cutoff,
        )
        .group_by(DailyPlanItem.action_type)
    )
    rows = (await db.execute(stmt)).all()
    return {action_type: int(net) for action_type, net in rows}


async def _collect_latest_activities(
    db: AsyncSession,
    *,
    lead_ids: list[uuid.UUID],
    deal_ids: list[uuid.UUID],
) -> tuple[dict[uuid.UUID, Activity], dict[uuid.UUID, Activity]]:
    """Return latest activity per lead and per deal."""
    latest_by_lead: dict[uuid.UUID, Activity] = {}
    if lead_ids:
        lead_stmt = (
            select(Activity)
            .where(Activity.lead_id.in_(lead_ids))
            .order_by(Activity.lead_id, desc(Activity.occurred_at))
        )
        for act in (await db.execute(lead_stmt)).scalars().all():
            if act.lead_id and act.lead_id not in latest_by_lead:
                latest_by_lead[act.lead_id] = act

    latest_by_deal: dict[uuid.UUID, Activity] = {}
    if deal_ids:
        deal_stmt = (
            select(Activity)
            .where(Activity.deal_id.in_(deal_ids))
            .order_by(Activity.deal_id, desc(Activity.occurred_at))
        )
        for act in (await db.execute(deal_stmt)).scalars().all():
            if act.deal_id and act.deal_id not in latest_by_deal:
                latest_by_deal[act.deal_id] = act

    return latest_by_lead, latest_by_deal


async def collect_candidates(
    db: AsyncSession,
    user: User,
    *,
    plan_date: date,
    now: datetime,
    exclude_lead_ids: set[uuid.UUID] | None = None,
    exclude_deal_ids: set[uuid.UUID] | None = None,
    exclude_import_ids: set[uuid.UUID] | None = None,
    limit: int = DEFAULT_MAX_PLAN_ITEMS,
) -> list[ScoredCandidate]:
    """Deterministically gather, score, deduplicate, and rank actionable items for `user`."""
    ex_leads = exclude_lead_ids or set()
    ex_deals = exclude_deal_ids or set()
    ex_imports = exclude_import_ids or set()

    feedback_weights = await _load_feedback_weights(db, user, now)

    # 1. Open deals owned by this employee.
    deal_stmt = (
        select(Deal, PipelineStage, Contact)
        .join(PipelineStage, PipelineStage.id == Deal.stage_id)
        .join(Contact, Contact.id == Deal.contact_id)
        .where(Deal.owner_id == user.id, Deal.status == "open")
    )
    deal_rows = (await db.execute(deal_stmt)).all()
    deal_ids = [deal.id for deal, _, _ in deal_rows if deal.id not in ex_deals]

    # 2. Active (non-converted, non-unqualified) leads owned by this employee.
    lead_stmt = (
        select(Lead, Contact)
        .join(Contact, Contact.id == Lead.contact_id)
        .where(Lead.owner_id == user.id, Lead.status.in_(ACTIVE_LEAD_STATUSES))
    )
    lead_rows = (await db.execute(lead_stmt)).all()
    lead_ids = [lead.id for lead, _ in lead_rows if lead.id not in ex_leads]

    # 3. Pending Chat-to-Lead imports owned by this employee.
    import_stmt = (
        select(ConversationImport)
        .where(
            ConversationImport.created_by == user.id,
            ConversationImport.status == ImportStatus.PENDING.value,
        )
        .order_by(desc(ConversationImport.created_at))
        .limit(10)
    )
    import_rows = [
        row for row in (await db.execute(import_stmt)).scalars().all() if row.id not in ex_imports
    ]

    latest_by_lead, latest_by_deal = await _collect_latest_activities(
        db, lead_ids=lead_ids, deal_ids=deal_ids
    )

    scored: list[ScoredCandidate] = []
    seen_deal_lead_ids: set[uuid.UUID] = set()
    seq = 0

    def next_cid() -> str:
        nonlocal seq
        seq += 1
        return f"c{seq}"

    # Score Deals
    for deal, stage, contact in deal_rows:
        if deal.id in ex_deals:
            continue
        if deal.lead_id:
            seen_deal_lead_ids.add(deal.lead_id)

        last_act = latest_by_deal.get(deal.id)
        days_in_stage = _days_since(deal.stage_entered_at, now) or 0
        days_idle = (
            _days_since(last_act.occurred_at if last_act else deal.stage_entered_at, now) or 0
        )
        days_until_close = (
            (deal.expected_close_date - plan_date).days if deal.expected_close_date else None
        )
        amount_label = _format_bdt_short(deal.amount, deal.currency)

        signal_kind: str | None = None
        base_score = 0
        default_action: ActionType = _preferred_action_for_contact(contact, fallback="follow_up")
        facts_parts: list[str] = [f"Deal in '{stage.name}'"]
        if amount_label:
            facts_parts.append(f"worth {amount_label}")

        if (
            last_act
            and last_act.direction == ActivityDirection.INBOUND.value
            and (_days_since(last_act.occurred_at, now) or 0) <= 14
        ):
            signal_kind = "inbound_reply"
            base_score = 90
            default_action = _preferred_action_for_contact(contact, fallback="whatsapp")
            facts_parts.append(f"awaiting your reply to last {last_act.type} ({days_idle}d ago)")
        elif stage.rotting_days is not None and days_in_stage >= stage.rotting_days:
            signal_kind = "rotting_deal"
            base_score = 85 + min(8, days_in_stage - stage.rotting_days)
            default_action = _preferred_action_for_contact(contact, fallback="call")
            facts_parts.append(f"stalled for {days_in_stage} days (limit {stage.rotting_days}d)")
        elif days_until_close is not None and days_until_close <= 7:
            signal_kind = "closing_soon"
            base_score = 82 + (6 if days_until_close <= 0 else max(0, 5 - days_until_close))
            default_action = _preferred_action_for_contact(contact, fallback="follow_up")
            if days_until_close < 0:
                facts_parts.append(f"expected close date passed {abs(days_until_close)}d ago")
            elif days_until_close == 0:
                facts_parts.append("expected to close today")
            else:
                facts_parts.append(f"expected to close in {days_until_close}d")
        elif days_idle >= 3:
            signal_kind = "warm_followup"
            base_score = 60 + min(8, days_idle - 3)
            default_action = _preferred_action_for_contact(contact, fallback="follow_up")
            facts_parts.append(f"no activity in {days_idle} days")

        if signal_kind is None:
            continue

        raw_score = min(100, base_score + _value_bonus(deal.amount))
        final_score = adjust_score_for_feedback(raw_score, feedback_weights.get(default_action, 0))
        scored.append(
            ScoredCandidate(
                candidate=PlanCandidate(
                    candidate_id=next_cid(),
                    signal_kind=signal_kind,
                    priority_score=final_score,
                    priority_band=priority_band_for_score(final_score),
                    default_action=default_action,
                    entity_type="deal",
                    entity_label=deal.title,
                    contact_name=contact.full_name,
                    preferred_language=_lang_for_contact(contact),
                    has_phone=bool(contact.primary_phone_e164),
                    has_email=bool(contact.primary_email),
                    stage_name=stage.name,
                    days_idle=days_idle,
                    days_until_close=days_until_close,
                    amount_label=amount_label,
                    last_activity_type=last_act.type if last_act else None,
                    last_outcome=last_act.outcome if last_act else None,
                    facts=", ".join(facts_parts) + ".",
                ),
                deal_id=deal.id,
            )
        )

    # Score Leads (skip leads already covered by an open deal candidate)
    for lead, contact in lead_rows:
        if lead.id in ex_leads or lead.id in seen_deal_lead_ids:
            continue

        last_act = latest_by_lead.get(lead.id)
        last_touch = last_act.occurred_at if last_act else lead.last_activity_at
        days_idle = _days_since(last_touch or lead.created_at, now) or 0
        amount_label = _format_bdt_short(lead.budget_max or lead.budget_min, lead.currency)

        signal_kind = None
        base_score = 0
        default_action = _preferred_action_for_contact(contact, fallback="call")
        facts_parts = [f"Lead '{lead.title}'"]
        if lead.score_band:
            score_suffix = f" ({lead.score}/100)" if lead.score is not None else ""
            facts_parts.append(f"rated {lead.score_band}{score_suffix}")
        if amount_label:
            facts_parts.append(f"budget ~{amount_label}")

        if (
            last_act
            and last_act.direction == ActivityDirection.INBOUND.value
            and (_days_since(last_act.occurred_at, now) or 0) <= 14
        ):
            signal_kind = "inbound_reply"
            base_score = 90
            default_action = _preferred_action_for_contact(contact, fallback="whatsapp")
            facts_parts.append(f"inbound {last_act.type} awaiting reply ({days_idle}d ago)")
        elif lead.score_band == "hot" and (last_touch is None or days_idle >= 2):
            signal_kind = "hot_inactive"
            base_score = 80 + min(8, days_idle)
            default_action = _preferred_action_for_contact(contact, fallback="call")
            facts_parts.append(
                "not contacted yet" if last_touch is None else f"no contact in {days_idle} days"
            )
        elif lead.status == LeadStatus.NEW.value and last_touch is None:
            signal_kind = "new_lead"
            base_score = 72 + min(6, days_idle)
            default_action = _preferred_action_for_contact(contact, fallback="whatsapp")
            facts_parts.append(
                "new lead created today"
                if days_idle == 0
                else f"waiting {days_idle}d for first touch"
            )
        elif lead.score_band == "warm" and (last_touch is None or days_idle >= 4):
            signal_kind = "warm_followup"
            base_score = 58 + min(8, days_idle - 4 if days_idle >= 4 else 0)
            default_action = _preferred_action_for_contact(contact, fallback="whatsapp")
            facts_parts.append(
                "no contact yet" if last_touch is None else f"no follow-up in {days_idle} days"
            )
        elif days_idle >= 7:
            signal_kind = "cold_checkin"
            base_score = 40 + min(6, days_idle - 7)
            default_action = _preferred_action_for_contact(contact, fallback="email")
            facts_parts.append(f"quiet for {days_idle} days")

        if signal_kind is None:
            continue

        raw_score = min(100, base_score + _value_bonus(lead.budget_max or lead.budget_min))
        final_score = adjust_score_for_feedback(raw_score, feedback_weights.get(default_action, 0))
        scored.append(
            ScoredCandidate(
                candidate=PlanCandidate(
                    candidate_id=next_cid(),
                    signal_kind=signal_kind,
                    priority_score=final_score,
                    priority_band=priority_band_for_score(final_score),
                    default_action=default_action,
                    entity_type="lead",
                    entity_label=lead.title,
                    contact_name=contact.full_name,
                    preferred_language=_lang_for_contact(contact),
                    has_phone=bool(contact.primary_phone_e164),
                    has_email=bool(contact.primary_email),
                    score_band=lead.score_band,
                    score=lead.score,
                    days_idle=days_idle,
                    amount_label=amount_label,
                    last_activity_type=last_act.type if last_act else None,
                    last_outcome=last_act.outcome if last_act else None,
                    facts=", ".join(facts_parts) + ".",
                ),
                lead_id=lead.id,
            )
        )

    # Score Pending Chat-to-Lead Imports
    for imp in import_rows:
        days_waiting = _days_since(imp.created_at, now) or 0
        normalized = imp.normalized_fields or {}
        label = str(
            normalized.get("name")
            or normalized.get("contact_name")
            or f"{imp.channel.title()} chat"
        )[:120]
        raw_score = min(100, 68 + min(8, days_waiting))
        final_score = adjust_score_for_feedback(raw_score, feedback_weights.get("review", 0))
        wait_text = "captured today" if days_waiting == 0 else f"waiting {days_waiting}d for review"
        scored.append(
            ScoredCandidate(
                candidate=PlanCandidate(
                    candidate_id=next_cid(),
                    signal_kind="pending_import",
                    priority_score=final_score,
                    priority_band=priority_band_for_score(final_score),
                    default_action="review",
                    entity_type="conversation_import",
                    entity_label=label,
                    contact_name=None,
                    preferred_language="en",
                    days_idle=days_waiting,
                    facts=f"Unreviewed {imp.channel.title()} chat import ({wait_text}).",
                ),
                conversation_import_id=imp.id,
            )
        )

    scored.sort(
        key=lambda item: (-item.candidate.priority_score, item.candidate.entity_label.lower())
    )
    return scored[:limit]


async def _unsnooze_expired_items(db: AsyncSession, plan: DailyPlan, now: datetime) -> bool:
    stmt = select(DailyPlanItem).where(
        DailyPlanItem.plan_id == plan.id,
        DailyPlanItem.status == PlanItemStatus.SNOOZED.value,
        DailyPlanItem.snoozed_until.is_not(None),
        DailyPlanItem.snoozed_until <= now,
    )
    expired = (await db.execute(stmt)).scalars().all()
    if not expired:
        return False
    for item in expired:
        item.status = PlanItemStatus.PENDING.value
        item.snoozed_until = None
    await db.flush()
    return True


async def _build_plan_read(
    db: AsyncSession,
    plan: DailyPlan,
    *,
    timezone_label: str,
) -> DailyPlanRead:
    items_stmt = (
        select(DailyPlanItem).where(DailyPlanItem.plan_id == plan.id).order_by(DailyPlanItem.rank)
    )
    items = list((await db.execute(items_stmt)).scalars().all())

    lead_ids = [i.lead_id for i in items if i.lead_id]
    deal_ids = [i.deal_id for i in items if i.deal_id]
    import_ids = [i.conversation_import_id for i in items if i.conversation_import_id]

    leads_map: dict[uuid.UUID, tuple[Lead, Contact]] = {}
    if lead_ids:
        rows = (
            await db.execute(
                select(Lead, Contact)
                .join(Contact, Contact.id == Lead.contact_id)
                .where(Lead.id.in_(lead_ids))
            )
        ).all()
        leads_map = {lead.id: (lead, contact) for lead, contact in rows}

    deals_map: dict[uuid.UUID, tuple[Deal, Contact]] = {}
    if deal_ids:
        rows = (
            await db.execute(
                select(Deal, Contact)
                .join(Contact, Contact.id == Deal.contact_id)
                .where(Deal.id.in_(deal_ids))
            )
        ).all()
        deals_map = {deal.id: (deal, contact) for deal, contact in rows}

    imports_map: dict[uuid.UUID, ConversationImport] = {}
    if import_ids:
        rows = (
            (
                await db.execute(
                    select(ConversationImport).where(ConversationImport.id.in_(import_ids))
                )
            )
            .scalars()
            .all()
        )
        imports_map = {row.id: row for row in rows}

    read_items: list[DailyPlanItemRead] = []
    pending = done = snoozed = dismissed = urgent_pending = est_minutes = 0

    for item in items:
        contact_read: DailyPlanItemContact | None = None
        entity_type: Literal["lead", "deal", "conversation_import"] = "lead"
        entity_label = item.title
        link_path = "/todays-plan"
        amount: Decimal | None = None
        currency: str | None = None
        score: int | None = None
        score_band: str | None = None

        if item.deal_id and item.deal_id in deals_map:
            deal, contact = deals_map[item.deal_id]
            entity_type = "deal"
            entity_label = deal.title
            link_path = "/pipeline"
            amount = deal.amount
            currency = deal.currency
            contact_read = DailyPlanItemContact(
                id=contact.id,
                full_name=contact.full_name,
                phone_e164=contact.primary_phone_e164,
                email=contact.primary_email,
                preferred_language=contact.preferred_language,
            )
        elif item.lead_id and item.lead_id in leads_map:
            lead, contact = leads_map[item.lead_id]
            entity_type = "lead"
            entity_label = lead.title
            link_path = f"/leads/{lead.id}"
            amount = lead.budget_max or lead.budget_min
            currency = lead.currency
            score = lead.score
            score_band = lead.score_band
            contact_read = DailyPlanItemContact(
                id=contact.id,
                full_name=contact.full_name,
                phone_e164=contact.primary_phone_e164,
                email=contact.primary_email,
                preferred_language=contact.preferred_language,
            )
        elif item.conversation_import_id and item.conversation_import_id in imports_map:
            imp = imports_map[item.conversation_import_id]
            entity_type = "conversation_import"
            normalized = imp.normalized_fields or {}
            entity_label = str(
                normalized.get("name")
                or normalized.get("contact_name")
                or f"{imp.channel.title()} chat import"
            )
            link_path = "/leads/capture"

        if item.status == PlanItemStatus.PENDING.value:
            pending += 1
            if item.priority_band == "urgent":
                urgent_pending += 1
            est_minutes += item.estimated_minutes or 5
        elif item.status == PlanItemStatus.DONE.value:
            done += 1
        elif item.status == PlanItemStatus.SNOOZED.value:
            snoozed += 1
        elif item.status == PlanItemStatus.DISMISSED.value:
            dismissed += 1

        read_items.append(
            DailyPlanItemRead(
                id=item.id,
                rank=item.rank,
                priority_band=item.priority_band,  # type: ignore[arg-type]
                priority_score=item.priority_score,
                action_type=item.action_type,  # type: ignore[arg-type]
                title=item.title,
                rationale=item.rationale,
                drafted_message=item.drafted_message,
                estimated_minutes=item.estimated_minutes,
                signal_kind=item.signal_kind,
                entity_type=entity_type,
                entity_label=entity_label,
                link_path=link_path,
                lead_id=item.lead_id,
                deal_id=item.deal_id,
                conversation_import_id=item.conversation_import_id,
                contact=contact_read,
                amount=amount,
                currency=currency,
                score=score,
                score_band=score_band,
                status=item.status,  # type: ignore[arg-type]
                snoozed_until=item.snoozed_until,
                feedback=item.feedback,
                feedback_note=item.feedback_note,
                acted_at=item.acted_at,
            )
        )

    active_total = pending + done
    completion_pct = round((done / active_total) * 100) if active_total > 0 else 0

    return DailyPlanRead(
        id=plan.id,
        plan_date=plan.plan_date,
        timezone=timezone_label,
        status=plan.status,  # type: ignore[arg-type]
        engine=plan.engine,  # type: ignore[arg-type]
        fallback_reason=plan.fallback_reason,
        summary=plan.summary,
        generated_at=plan.generated_at,
        stats=DailyPlanStats(
            total=len(items),
            pending=pending,
            done=done,
            snoozed=snoozed,
            dismissed=dismissed,
            urgent_pending=urgent_pending,
            completion_pct=completion_pct,
            estimated_minutes_remaining=est_minutes,
        ),
        items=read_items,
    )


async def _populate_plan(
    db: AsyncSession,
    plan: DailyPlan,
    user: User,
    *,
    max_items: int,
    preserve_acted: bool,
    now: datetime,
) -> None:
    existing_items = list(
        (
            await db.execute(
                select(DailyPlanItem)
                .where(DailyPlanItem.plan_id == plan.id)
                .order_by(DailyPlanItem.rank)
            )
        )
        .scalars()
        .all()
    )

    kept_items: list[DailyPlanItem] = []
    if preserve_acted:
        for item in existing_items:
            if item.status != PlanItemStatus.PENDING.value:
                kept_items.append(item)
            else:
                await db.delete(item)
    else:
        for item in existing_items:
            await db.delete(item)

    await db.flush()

    ex_leads = {i.lead_id for i in kept_items if i.lead_id}
    ex_deals = {i.deal_id for i in kept_items if i.deal_id}
    ex_imports = {i.conversation_import_id for i in kept_items if i.conversation_import_id}

    remaining_slots = max(0, max_items - len(kept_items))
    candidates = (
        await collect_candidates(
            db,
            user,
            plan_date=plan.plan_date,
            now=now,
            exclude_lead_ids=ex_leads,
            exclude_deal_ids=ex_deals,
            exclude_import_ids=ex_imports,
            limit=remaining_slots,
        )
        if remaining_slots > 0
        else []
    )

    ai_response, engine, fallback_reason = await generate_plan_copy(
        [item.candidate for item in candidates]
    )

    plan.status = PlanStatus.READY.value
    plan.engine = engine
    plan.fallback_reason = fallback_reason
    plan.summary = ai_response.summary
    plan.generated_at = now

    # Re-index kept items starting at 1 so unique (plan_id, rank) stays clean.
    # Shift temporarily first to avoid collisions.
    for idx, item in enumerate(kept_items, start=1001):
        item.rank = idx
    await db.flush()

    rank = 1
    for item in kept_items:
        item.rank = rank
        rank += 1

    suggestion_by_cid = {s.candidate_id: s for s in ai_response.items}
    for scored_item in candidates:
        cand = scored_item.candidate
        sugg = suggestion_by_cid[cand.candidate_id]
        db.add(
            DailyPlanItem(
                plan_id=plan.id,
                rank=rank,
                priority_band=cand.priority_band,
                priority_score=cand.priority_score,
                action_type=sugg.action_type,
                title=sugg.title,
                rationale=sugg.rationale,
                drafted_message=sugg.drafted_message,
                estimated_minutes=sugg.estimated_minutes,
                signal_kind=cand.signal_kind,
                lead_id=scored_item.lead_id,
                deal_id=scored_item.deal_id,
                conversation_import_id=scored_item.conversation_import_id,
                status=PlanItemStatus.PENDING.value,
            )
        )
        rank += 1

    await db.flush()


async def get_or_create_todays_plan(
    db: AsyncSession,
    user: User,
    *,
    plan_date: date | None = None,
) -> DailyPlanRead:
    now = utcnow()
    today_local, tz_label = user_today(user, now)
    target_date = plan_date or today_local

    stmt = select(DailyPlan).where(DailyPlan.user_id == user.id, DailyPlan.plan_date == target_date)
    plan = (await db.execute(stmt)).scalar_one_or_none()

    if plan is not None:
        changed = await _unsnooze_expired_items(db, plan, now)
        if changed:
            await db.commit()
        return await _build_plan_read(db, plan, timezone_label=tz_label)

    if target_date != today_local:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No plan found for {target_date.isoformat()}.",
        )

    plan = DailyPlan(user_id=user.id, plan_date=target_date, status=PlanStatus.GENERATING.value)
    db.add(plan)
    await db.flush()
    await _populate_plan(
        db,
        plan,
        user,
        max_items=DEFAULT_MAX_PLAN_ITEMS,
        preserve_acted=False,
        now=now,
    )
    await db.commit()
    return await _build_plan_read(db, plan, timezone_label=tz_label)


async def regenerate_todays_plan(
    db: AsyncSession,
    user: User,
    *,
    max_items: int = DEFAULT_MAX_PLAN_ITEMS,
    preserve_acted: bool = True,
) -> DailyPlanRead:
    now = utcnow()
    today_local, tz_label = user_today(user, now)

    stmt = select(DailyPlan).where(DailyPlan.user_id == user.id, DailyPlan.plan_date == today_local)
    plan = (await db.execute(stmt)).scalar_one_or_none()
    if plan is None:
        plan = DailyPlan(user_id=user.id, plan_date=today_local, status=PlanStatus.GENERATING.value)
        db.add(plan)
        await db.flush()
        preserve_acted = False
    else:
        await _unsnooze_expired_items(db, plan, now)

    await _populate_plan(
        db,
        plan,
        user,
        max_items=max_items,
        preserve_acted=preserve_acted,
        now=now,
    )
    await db.commit()
    return await _build_plan_read(db, plan, timezone_label=tz_label)


async def _get_owned_item(
    db: AsyncSession, user: User, item_id: uuid.UUID
) -> tuple[DailyPlanItem, DailyPlan]:
    stmt = (
        select(DailyPlanItem, DailyPlan)
        .join(DailyPlan, DailyPlan.id == DailyPlanItem.plan_id)
        .where(DailyPlanItem.id == item_id, DailyPlan.user_id == user.id)
    )
    row = (await db.execute(stmt)).one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Plan item not found.",
        )
    return row[0], row[1]


async def update_plan_item_status(
    db: AsyncSession,
    user: User,
    item_id: uuid.UUID,
    payload: PlanItemUpdateRequest,
) -> DailyPlanRead:
    item, plan = await _get_owned_item(db, user, item_id)
    now = utcnow()
    _, tz_label = user_today(user, now)

    if payload.status == PlanItemStatus.SNOOZED.value:
        if payload.snoozed_until is None:
            snoozed_until = now + timedelta(hours=2)
        else:
            snoozed_until = payload.snoozed_until
        item.status = PlanItemStatus.SNOOZED.value
        item.snoozed_until = snoozed_until
        item.acted_at = now
    elif payload.status == PlanItemStatus.PENDING.value:
        item.status = PlanItemStatus.PENDING.value
        item.snoozed_until = None
        item.acted_at = None
    else:
        item.status = payload.status
        item.snoozed_until = None
        item.acted_at = now

    await db.commit()
    return await _build_plan_read(db, plan, timezone_label=tz_label)


async def submit_plan_item_feedback(
    db: AsyncSession,
    user: User,
    item_id: uuid.UUID,
    payload: PlanItemFeedbackRequest,
) -> DailyPlanRead:
    item, plan = await _get_owned_item(db, user, item_id)
    _, tz_label = user_today(user)

    item.feedback = payload.feedback
    item.feedback_note = None if payload.feedback is None else payload.feedback_note
    await db.commit()
    return await _build_plan_read(db, plan, timezone_label=tz_label)
