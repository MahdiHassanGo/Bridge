from datetime import datetime
from typing import Literal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import joinedload

from app.core.access import scope_to_user
from app.core.deps import CurrentUser, DbSession
from app.core.rate_limit import RateLimiter
from app.models.activity import Activity
from app.models.deal import Deal
from app.models.lead import Lead
from app.models.mixins import utcnow
from app.services.ai.interaction_summary import InteractionSummary, SummarySource, summarize

router = APIRouter(prefix="/story-so-far", tags=["Story So Far"])
limiter = RateLimiter(limit=10, window_seconds=60)
MAX_ACTIVITIES = 20
MAX_BODY = 1600


class StorySoFar(BaseModel):
    story: InteractionSummary | None = None
    source: SummarySource | None = None
    activities_used: int = 0
    limited: bool = False
    channels: list[str] = Field(default_factory=list)
    earliest_activity_at: datetime | None = None
    latest_activity_at: datetime | None = None
    generated_at: datetime | None = None
    fallback_reason: str | None = None


@router.post("/{parent}/{record_id}", response_model=StorySoFar)
async def read_story(
    parent: Literal["leads", "deals"],
    record_id: UUID,
    db: DbSession,
    user: CurrentUser,
    response: Response,
) -> StorySoFar:
    response.headers["Cache-Control"] = "no-store"
    model = Lead if parent == "leads" else Deal
    record = await db.scalar(
        scope_to_user(select(model), model, user).where(
            model.id == record_id, model.deleted_at.is_(None)
        )
    )
    if record is None:
        raise HTTPException(404, "Lead or deal not found.")
    limiter.hit(str(user.id))

    if isinstance(record, Lead):
        activity_scope = Activity.lead_id == record_id
    else:
        visible_linked_lead = scope_to_user(select(Lead.id), Lead, user).where(
            Lead.id == record.lead_id, Lead.deleted_at.is_(None)
        )
        linked_lead = and_(
            Activity.lead_id.in_(visible_linked_lead),
            or_(Activity.deal_id.is_(None), Activity.deal_id == record_id),
        )
        deal_only = and_(
            Activity.deal_id == record_id,
            Activity.lead_id.is_(None),
            or_(Activity.contact_id.is_(None), Activity.contact_id == record.contact_id),
        )
        activity_scope = or_(deal_only, linked_lead)

    rows = (
        await db.scalars(
            select(Activity)
            .options(joinedload(Activity.author))
            .where(activity_scope, Activity.deleted_at.is_(None))
            .order_by(Activity.occurred_at.desc(), Activity.id.desc())
            .limit(MAX_ACTIVITIES + 1)
        )
    ).unique().all()
    limited = len(rows) > MAX_ACTIVITIES
    selected = rows[:MAX_ACTIVITIES]
    entries = []
    channels: list[str] = []
    for activity in selected:
        body = activity.body or ""
        limited |= len(body) > MAX_BODY
        if activity.type not in channels:
            channels.append(activity.type)
        entries.append(
            {
                "date": activity.occurred_at.isoformat(),
                "type": activity.type,
                "direction": activity.direction or "",
                "by": activity.author.full_name if activity.author else "",
                "subject": activity.subject or "",
                "body": body[:MAX_BODY],
                "outcome": activity.outcome or "",
            }
        )
    if not entries:
        return StorySoFar()
    latest_at = selected[0].occurred_at
    earliest_at = selected[-1].occurred_at
    await db.rollback()  # Release the connection before waiting on external AI APIs.
    story, source, fallback_reason = await summarize(entries)
    return StorySoFar(
        story=story,
        source=source,
        activities_used=len(entries),
        limited=limited,
        channels=channels,
        earliest_activity_at=earliest_at,
        latest_activity_at=latest_at,
        generated_at=utcnow(),
        fallback_reason=fallback_reason,
    )
