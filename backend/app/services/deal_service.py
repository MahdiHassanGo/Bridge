from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm.exc import StaleDataError

from app.core.access import scope_to_user
from app.models import Deal, DealStageHistory, Lead, LostReason, Pipeline, PipelineStage, User
from app.models.mixins import utcnow
from app.schemas.deal import CreateDeal, EditLoss


async def commit(db: AsyncSession):
    try:
        await db.commit()
    except StaleDataError as exc:
        await db.rollback()
        raise HTTPException(409, "Deal changed. Refresh and try again.") from exc
    except IntegrityError as exc:
        await db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(409, "Deal or reason already exists.") from exc
        raise


async def create(db: AsyncSession, user: User, data: CreateDeal):
    lead = await db.scalar(
        scope_to_user(select(Lead).where(Lead.id == data.lead_id).with_for_update(), Lead, user)
    )
    if not lead:
        raise HTTPException(404, "Lead unavailable.")
    if lead.version != data.lead_version or lead.status == "unqualified":
        raise HTTPException(409, "Lead changed or is unqualified.")
    position = {"new": 0, "contacted": 1, "qualified": 2, "converted": 2}[lead.status]
    stage = await db.scalar(
        select(PipelineStage)
        .join(Pipeline)
        .where(
            Pipeline.is_default,
            PipelineStage.position == position,
            PipelineStage.stage_type == "open",
            ~PipelineStage.is_archived,
        )
    )
    if not stage:
        raise HTTPException(409, "Default pipeline stage unavailable.")
    now = utcnow()
    deal = Deal(
        **data.model_dump(exclude={"lead_version"}),
        contact_id=lead.contact_id,
        company_id=lead.company_id,
        owner_id=lead.owner_id,
        team_id=lead.team_id,
        pipeline_id=stage.pipeline_id,
        stage_id=stage.id,
        created_by=user.id,
        created_at=now,
        stage_entered_at=now,
        kanban_position=now.timestamp(),
    )
    db.add(deal)
    try:
        await db.flush()
    except IntegrityError as exc:
        await db.rollback()
        if getattr(exc.orig, "sqlstate", None) == "23505":
            raise HTTPException(409, "A deal already exists for this lead.") from exc
        raise
    db.add(
        DealStageHistory(deal_id=deal.id, to_stage_id=stage.id, changed_by=user.id, changed_at=now)
    )
    lead.status = "converted"
    lead.converted_at = lead.converted_at or now
    await commit(db)
    return deal.id


async def save_loss(db: AsyncSession, user: User, deal_id: UUID, data: EditLoss, *, closing: bool):
    deal = await db.scalar(scope_to_user(select(Deal).where(Deal.id == deal_id), Deal, user))
    if not deal:
        raise HTTPException(404, "Deal unavailable.")
    if deal.version != data.version or deal.status != ("open" if closing else "lost"):
        raise HTTPException(409, "Deal changed. Refresh before continuing.")
    if data.lost_reason_id and data.lost_reason_id != deal.lost_reason_id:
        reason = await db.scalar(
            select(LostReason)
            .where(LostReason.id == data.lost_reason_id, LostReason.is_active)
            .with_for_update(read=True)
        )
        if not reason:
            raise HTTPException(422, "Select an active reason.")
    if closing:
        stage = await db.scalar(
            select(PipelineStage)
            .join(Pipeline)
            .where(
                PipelineStage.pipeline_id == deal.pipeline_id,
                PipelineStage.stage_type == "lost",
                ~PipelineStage.is_archived,
            )
            .order_by(PipelineStage.position)
        )
        if not stage:
            raise HTTPException(409, "Lost stage unavailable.")
        now = utcnow()
        db.add(
            DealStageHistory(
                deal_id=deal.id,
                from_stage_id=deal.stage_id,
                to_stage_id=stage.id,
                changed_by=user.id,
                changed_at=now,
                seconds_in_prev_stage=max(0, int((now - deal.stage_entered_at).total_seconds())),
            )
        )
        deal.stage_id = stage.id
        deal.stage_entered_at = deal.closed_at = now
        deal.status = "lost"
    for key, value in data.model_dump(exclude_unset=True, exclude={"version"}).items():
        setattr(deal, key, value)
    await commit(db)
