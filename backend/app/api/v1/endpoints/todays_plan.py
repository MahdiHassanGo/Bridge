import uuid
from datetime import date
from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.database import get_db
from app.core.deps import get_current_user
from app.models.user import User
from app.schemas.daily_plan import (
    DailyPlanRead,
    PlanItemFeedbackRequest,
    PlanItemUpdateRequest,
    PlanRegenerateRequest,
)
from app.services.daily_plan_service import (
    get_or_create_todays_plan,
    regenerate_todays_plan,
    submit_plan_item_feedback,
    update_plan_item_status,
)

router = APIRouter(prefix="/todays-plan", tags=["todays-plan"])

CurrentUser = Annotated[User, Depends(get_current_user)]
DbSession = Annotated[AsyncSession, Depends(get_db)]


@router.get("", response_model=DailyPlanRead)
async def read_todays_plan(
    current_user: CurrentUser,
    db: DbSession,
    plan_date: Annotated[date | None, Query()] = None,
) -> DailyPlanRead:
    """Return the signed-in employee's prioritized daily checklist (auto-creates for today)."""
    return await get_or_create_todays_plan(db, current_user, plan_date=plan_date)


@router.post("/regenerate", response_model=DailyPlanRead)
async def regenerate_plan(
    current_user: CurrentUser,
    db: DbSession,
    payload: PlanRegenerateRequest | None = None,
) -> DailyPlanRead:
    """Refresh today's checklist with latest CRM signals, preserving acted items by default."""
    opts = payload or PlanRegenerateRequest()
    return await regenerate_todays_plan(
        db,
        current_user,
        max_items=opts.max_items,
        preserve_acted=opts.preserve_acted,
    )


@router.patch("/items/{item_id}", response_model=DailyPlanRead)
async def update_item_status(
    item_id: uuid.UUID,
    payload: PlanItemUpdateRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> DailyPlanRead:
    """Toggle a checklist item to done, pending, snoozed, or dismissed."""
    return await update_plan_item_status(db, current_user, item_id, payload)


@router.post("/items/{item_id}/feedback", response_model=DailyPlanRead)
async def submit_item_feedback(
    item_id: uuid.UUID,
    payload: PlanItemFeedbackRequest,
    current_user: CurrentUser,
    db: DbSession,
) -> DailyPlanRead:
    """Record thumbs-up/down feedback to nudge future Today's Plan ranking."""
    return await submit_plan_item_feedback(db, current_user, item_id, payload)
