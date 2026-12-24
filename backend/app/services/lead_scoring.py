"""Smart Lead Scoring & Prioritization (Feature 3).

Deterministic rules-based scoring (0-100) using the lead's budget, requirement clarity,
buying intent / urgency, and engagement activities linked to the lead.

Bands:
- hot:  score >= 75
- warm: 40 <= score < 75
- cold: score < 40
"""

from __future__ import annotations

import re
import uuid
from collections import defaultdict
from collections.abc import Sequence
from dataclasses import dataclass
from datetime import UTC, datetime
from decimal import Decimal, InvalidOperation
from typing import Any

from fastapi import HTTPException, status
from sqlalchemy import case, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import joinedload

from app.core.access import scope_to_user
from app.models.activity import Activity, ActivityType
from app.models.lead import Lead, LeadStatus
from app.models.mixins import utcnow
from app.models.user import User

MODEL_VERSION = "rules-v1"

HOT_THRESHOLD = 75
WARM_THRESHOLD = 40

MAX_BUDGET_POINTS = 30
MAX_REQUIREMENTS_POINTS = 25
MAX_URGENCY_POINTS = 20
MAX_ENGAGEMENT_POINTS = 25

# BDT tiers use lakh/crore scale (1 lakh = 100,000; 1 crore = 10,000,000).
_BDT_BUDGET_TIERS: tuple[tuple[Decimal, int], ...] = (
    (Decimal("5000000"), 30),  # 50 lakh+
    (Decimal("2000000"), 24),  # 20 lakh+
    (Decimal("1000000"), 18),  # 10 lakh+
    (Decimal("500000"), 12),  # 5 lakh+
    (Decimal("100000"), 6),  # 1 lakh+
    (Decimal("0"), 3),
)
_OTHER_BUDGET_TIERS: tuple[tuple[Decimal, int], ...] = (
    (Decimal("5000"), 30),
    (Decimal("2000"), 24),
    (Decimal("1000"), 18),
    (Decimal("500"), 12),
    (Decimal("100"), 6),
    (Decimal("0"), 3),
)

_REQUIREMENT_SIGNAL_GROUPS: tuple[re.Pattern[str], ...] = (
    re.compile(
        r"\b(?:bed|bedroom|bath|bathroom|floor|sqft|square|katha|bigha|ton|kg|pcs|"
        r"quantity|qty|units?|size|model|brand|color|colour)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:location|area|locality|address|parking|lift|elevator|road|block|sector|"
        r"plot|flat|apartment|office|shop|warehouse|factory|building|site)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:budget|delivery|handover|deadline|installation|warranty|support|"
        r"maintenance|emi|loan|payment|discount|price|quote|quotation|timeline)\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"ফ্ল্যাট|বাসা|বেড|রুম|তলা|কাঠা|বর্গ|লোকেশন|এলাকা|পার্কিং|লিফট|বাজেট|"
        r"ডেলিভারি|হস্তান্তর|প্রয়োজন|অফিস|দোকান|প্লট|সাইজ|রং|পরিমাণ|ওয়ারেন্টি"
    ),
)
_HIGH_URGENCY = re.compile(
    r"\b(?:urgent|urgently|asap|immediately|immediate|right away|today|tonight|tomorrow|"
    r"now|this week|ready to (?:buy|book|sign|move|pay|start|confirm)|book now|confirm now|"
    r"site visit|demo|purchase order)\b|দ্রুত|জরুরি|আজ|এখনই|এই সপ্তাহে|কাল|বুক|"
    r"কিনতে চাই|কিনব|ভিজিট|কোটেশন",
    re.IGNORECASE,
)
_TIMELINE = re.compile(
    r"\b(?:within|by|before|next|this|end of)\s+(?:\d+\s*)?"
    r"(?:day|days|week|weeks|month|months|year|monday|tuesday|wednesday|thursday|friday|"
    r"saturday|sunday|january|february|march|april|may|june|july|august|september|"
    r"october|november|december|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec)\b"
    r"|\b\d+\s*(?:day|days|week|weeks|month|months)\b|আগামী|পরবর্তী|মধ্যে|তারিখ",
    re.IGNORECASE,
)
_MEDIUM_URGENCY = re.compile(
    r"\b(?:soon|interested|looking for|planning|need|want|inquiry|enquiry|quote|quotation|"
    r"proposal|visit|call me|contact me|follow up|discuss)\b|"
    r"আগ্রহী|প্রয়োজন|চাই|পরিকল্পনা|সপ্তাহে|মাসে|যোগাযোগ",
    re.IGNORECASE,
)
_URGENCY_TAGS = {"urgent", "hot", "vip", "priority", "asap"}

_ACTIVITY_WEIGHTS: dict[str, int] = {
    ActivityType.CALL.value: 3,
    ActivityType.MEETING.value: 4,
    ActivityType.EMAIL.value: 2,
    ActivityType.WHATSAPP.value: 1,
    ActivityType.SMS.value: 1,
    ActivityType.MESSENGER.value: 1,
    ActivityType.NOTE.value: 1,
    ActivityType.SYSTEM.value: 0,
}

RANKING_LOAD = (
    joinedload(Lead.contact),
    joinedload(Lead.company),
    joinedload(Lead.source),
    joinedload(Lead.owner),
)


@dataclass(frozen=True)
class ScoreFactor:
    key: str
    label: str
    points: int
    max_points: int
    reason: str

    def as_dict(self) -> dict[str, Any]:
        return {
            "key": self.key,
            "label": self.label,
            "points": self.points,
            "max_points": self.max_points,
            "reason": self.reason,
        }


@dataclass(frozen=True)
class ScoreResult:
    score: int
    band: str
    breakdown: dict[str, Any]


def _to_decimal(value: Any) -> Decimal | None:
    if value is None:
        return None
    try:
        amount = Decimal(str(value))
    except (InvalidOperation, ValueError):
        return None
    return amount if amount.is_finite() else None


def _format_bdt(amount: Decimal) -> str:
    if amount >= Decimal("10000000"):
        return f"BDT {amount / Decimal('10000000'):.2f} crore"
    if amount >= Decimal("100000"):
        return f"BDT {amount / Decimal('100000'):.2f} lakh"
    return f"BDT {amount:,.0f}"


def _score_budget(lead: Lead) -> ScoreFactor:
    budgets = [
        value
        for value in (_to_decimal(lead.budget_min), _to_decimal(lead.budget_max))
        if value is not None
    ]
    budget = max(budgets) if budgets else None
    if budget is None or budget <= 0:
        return ScoreFactor(
            key="budget",
            label="Budget",
            points=0,
            max_points=MAX_BUDGET_POINTS,
            reason="No budget provided.",
        )

    currency = (getattr(lead, "currency", None) or "BDT").upper()
    tiers = _BDT_BUDGET_TIERS if currency == "BDT" else _OTHER_BUDGET_TIERS
    points = 0
    for threshold, tier_points in tiers:
        if budget >= threshold:
            points = tier_points
            break
    points = min(points, MAX_BUDGET_POINTS)

    if currency == "BDT":
        amount_text = _format_bdt(budget)
    else:
        amount_text = f"{currency} {budget:,.2f}"
    if points >= 24:
        verdict = "Strong, explicit budget"
    elif points >= 12:
        verdict = "Moderate budget"
    else:
        verdict = "Low or limited budget"
    return ScoreFactor(
        key="budget",
        label="Budget",
        points=points,
        max_points=MAX_BUDGET_POINTS,
        reason=f"{verdict}: {amount_text}.",
    )


def _score_requirements(lead: Lead) -> ScoreFactor:
    text = (lead.requirements or "").strip()
    if not text:
        return ScoreFactor(
            key="requirements_clarity",
            label="Requirements clarity",
            points=0,
            max_points=MAX_REQUIREMENTS_POINTS,
            reason="No requirements provided.",
        )

    words = text.split()
    length = len(text)
    if length < 25 or len(words) <= 3:
        base = 3
        detail = "Vague requirements"
    elif length < 80:
        base = 9
        detail = "Brief requirements"
    elif length < 140:
        base = 14
        detail = "Detailed requirements"
    else:
        base = 18
        detail = "Very detailed requirements"

    has_number = bool(re.search(r"\d", text))
    signal_groups = sum(1 for pattern in _REQUIREMENT_SIGNAL_GROUPS if pattern.search(text))
    bonus = min(7, signal_groups * 2 + (3 if has_number else 0))
    points = min(MAX_REQUIREMENTS_POINTS, base + bonus)

    concrete = []
    if has_number:
        concrete.append("numbers")
    if signal_groups:
        concrete.append(f"{signal_groups} requirement area(s)")
    suffix = f" with {', '.join(concrete)}" if concrete else " and no concrete detail"
    return ScoreFactor(
        key="requirements_clarity",
        label="Requirements clarity",
        points=points,
        max_points=MAX_REQUIREMENTS_POINTS,
        reason=f"{detail} ({length} chars){suffix}.",
    )


def _score_urgency(lead: Lead) -> ScoreFactor:
    text = " ".join(
        part
        for part in (lead.requirements or "", " ".join(getattr(lead, "tags", None) or []))
        if part
    )
    if not text.strip():
        return ScoreFactor(
            key="urgency_interest",
            label="Interest & urgency",
            points=0,
            max_points=MAX_URGENCY_POINTS,
            reason="No urgency or buying-intent signals.",
        )

    high_hits = {match.lower() for match in _HIGH_URGENCY.findall(text)}
    medium_hits = {match.lower() for match in _MEDIUM_URGENCY.findall(text)}
    timeline_hit = bool(_TIMELINE.search(text))
    tags = {str(tag).lower() for tag in (getattr(lead, "tags", None) or [])}
    tag_hits = sorted(tags & _URGENCY_TAGS)

    points = 0
    signals: list[str] = []
    if len(high_hits) >= 2:
        points += 12
        signals.append(f"high urgency ({', '.join(sorted(high_hits)[:3])})")
    elif high_hits:
        points += 8
        signals.append(f"urgent language ({next(iter(high_hits))})")
    if timeline_hit:
        points += 6
        signals.append("timeline mentioned")
    if len(medium_hits) >= 2:
        points += 6
        signals.append(f"buying intent ({', '.join(sorted(medium_hits)[:3])})")
    elif medium_hits:
        points += 4
        signals.append(f"buying intent ({next(iter(medium_hits))})")
    if tag_hits:
        points += 4
        signals.append(f"priority tag ({', '.join(tag_hits)})")

    points = min(MAX_URGENCY_POINTS, points)
    reason = "; ".join(signals) if signals else "No urgency or buying-intent signals."
    if reason:
        reason = reason[0].upper() + reason[1:] + "."
    return ScoreFactor(
        key="urgency_interest",
        label="Interest & urgency",
        points=points,
        max_points=MAX_URGENCY_POINTS,
        reason=reason,
    )


def _as_aware(value: datetime) -> datetime:
    return value if value.tzinfo is not None else value.replace(tzinfo=UTC)


def _score_engagement(activities: Sequence[Any], now: datetime) -> ScoreFactor:
    active = [
        activity
        for activity in activities
        if getattr(activity, "deleted_at", None) is None
        and getattr(activity, "occurred_at", None) is not None
    ]
    if not active:
        return ScoreFactor(
            key="engagement",
            label="Engagement",
            points=0,
            max_points=MAX_ENGAGEMENT_POINTS,
            reason="No interactions logged yet.",
        )

    activity_points = 0
    for activity in active:
        raw_type = getattr(activity, "type", "")
        activity_type = getattr(raw_type, "value", raw_type)
        activity_points += _ACTIVITY_WEIGHTS.get(str(activity_type), 1)
    count_points = min(15, activity_points)

    latest = max(_as_aware(activity.occurred_at) for activity in active)
    age_days = max(0.0, (now - latest).total_seconds() / 86_400)
    if age_days <= 7:
        recency_points = 10
        recency_text = "within the last 7 days"
    elif age_days <= 14:
        recency_points = 7
        recency_text = "within the last 14 days"
    elif age_days <= 30:
        recency_points = 5
        recency_text = "within the last 30 days"
    elif age_days <= 60:
        recency_points = 3
        recency_text = "within the last 60 days"
    else:
        recency_points = 1
        recency_text = "over 60 days ago"

    points = min(MAX_ENGAGEMENT_POINTS, count_points + recency_points)
    plural = "interaction" if len(active) == 1 else "interactions"
    return ScoreFactor(
        key="engagement",
        label="Engagement",
        points=points,
        max_points=MAX_ENGAGEMENT_POINTS,
        reason=f"{len(active)} {plural} logged; last interaction {recency_text}.",
    )


def classify_band(score: int) -> str:
    if score >= HOT_THRESHOLD:
        return "hot"
    if score >= WARM_THRESHOLD:
        return "warm"
    return "cold"


def compute_lead_score(
    lead: Lead, activities: Sequence[Any] = (), *, now: datetime | None = None
) -> ScoreResult:
    """Compute a 0-100 lead score and full factor breakdown without touching the database."""
    timestamp = _as_aware(now) if now is not None else utcnow()
    factors = [
        _score_budget(lead),
        _score_requirements(lead),
        _score_urgency(lead),
        _score_engagement(activities, timestamp),
    ]
    score = max(0, min(100, sum(factor.points for factor in factors)))
    band = classify_band(score)
    summary = (
        f"{band.capitalize()} lead ({score}/100): "
        + ", ".join(f"{factor.label} {factor.points}/{factor.max_points}" for factor in factors)
        + "."
    )
    breakdown = {
        "model_version": MODEL_VERSION,
        "total": score,
        "band": band,
        "summary": summary,
        "factors": [factor.as_dict() for factor in factors],
    }
    return ScoreResult(score=score, band=band, breakdown=breakdown)


def apply_lead_score(
    lead: Lead, activities: Sequence[Any] = (), *, now: datetime | None = None
) -> ScoreResult:
    """Calculate and write the score fields onto a Lead ORM instance."""
    timestamp = _as_aware(now) if now is not None else utcnow()
    result = compute_lead_score(lead, activities, now=timestamp)
    lead.score = result.score
    lead.score_band = result.band
    lead.score_breakdown = result.breakdown
    lead.scored_at = timestamp
    return result


async def _load_activities(db: AsyncSession, lead_id: uuid.UUID) -> list[Activity]:
    stmt = (
        select(Activity)
        .where(Activity.lead_id == lead_id)
        .order_by(Activity.occurred_at.desc(), Activity.id.desc())
    )
    return list((await db.execute(stmt)).scalars().all())


async def recalculate_lead_score(
    db: AsyncSession, lead: Lead, *, trigger: str = "manual", now: datetime | None = None
) -> ScoreResult:
    """Recalculate one lead from its current fields and linked activities.

    The caller owns the transaction (commit/rollback). Pending activity changes should be
    flushed before calling this helper.
    """
    activities = await _load_activities(db, lead.id)
    result = apply_lead_score(lead, activities, now=now)
    _ = trigger  # kept for future history logging; current schema stores latest breakdown on Lead
    return result


async def get_score_for_lead(db: AsyncSession, user: User, lead_id: uuid.UUID) -> Lead:
    stmt = (
        scope_to_user(select(Lead), Lead, user)
        .where(Lead.id == lead_id)
        .options(*RANKING_LOAD)
        .execution_options(populate_existing=True)
    )
    lead = (await db.execute(stmt)).unique().scalar_one_or_none()
    if lead is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Lead not found.")
    if lead.score is None or lead.score_band is None or lead.score_breakdown is None:
        await recalculate_lead_score(db, lead, trigger="manual")
        await db.commit()
        lead = await get_score_for_lead(db, user, lead_id)
    return lead


async def recalculate_single_lead(db: AsyncSession, user: User, lead_id: uuid.UUID) -> Lead:
    lead = await get_score_for_lead(db, user, lead_id)
    await recalculate_lead_score(db, lead, trigger="manual")
    await db.commit()
    return await get_score_for_lead(db, user, lead_id)


def _band_order_expression() -> Any:
    return case(
        (Lead.score_band == "hot", 0),
        (Lead.score_band == "warm", 1),
        (Lead.score_band == "cold", 2),
        else_=3,
    )


async def list_ranked_leads(
    db: AsyncSession, user: User, *, band: str | None = None, limit: int = 50
) -> list[Lead]:
    stmt = (
        scope_to_user(select(Lead), Lead, user)
        .where(Lead.status != LeadStatus.CONVERTED.value)
        .options(*RANKING_LOAD)
    )
    if band is not None:
        stmt = stmt.where(Lead.score_band == band)
    stmt = (
        stmt.order_by(
            _band_order_expression(),
            Lead.score.desc().nulls_last(),
            Lead.updated_at.desc(),
            Lead.id.desc(),
        )
        .limit(limit)
        .execution_options(populate_existing=True)
    )
    return list((await db.execute(stmt)).unique().scalars().all())


async def recalculate_visible_leads(db: AsyncSession, user: User) -> int:
    leads = list(
        (
            await db.execute(
                scope_to_user(select(Lead), Lead, user).execution_options(populate_existing=True)
            )
        )
        .scalars()
        .all()
    )
    if not leads:
        return 0

    lead_ids = [lead.id for lead in leads]
    rows = list(
        (
            await db.execute(
                select(Activity)
                .where(Activity.lead_id.in_(lead_ids))
                .order_by(Activity.occurred_at.desc(), Activity.id.desc())
            )
        )
        .scalars()
        .all()
    )
    by_lead: dict[uuid.UUID, list[Activity]] = defaultdict(list)
    for activity in rows:
        if activity.lead_id is not None:
            by_lead[activity.lead_id].append(activity)

    timestamp = utcnow()
    for lead in leads:
        apply_lead_score(lead, by_lead.get(lead.id, []), now=timestamp)
    await db.flush()
    return len(leads)
