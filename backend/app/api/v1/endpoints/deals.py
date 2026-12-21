from datetime import datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy import select

from app.core.deps import CurrentUser, DbSession, require_roles
from app.models import LostReason, User, UserRole
from app.schemas.deal import CreateDeal, EditLoss, MarkLost, NewReason, ReportFilters, UpdateReason
from app.services import deal_service, lost_reports

router = APIRouter(tags=["Deals"])
Admin = Annotated[User, Depends(require_roles(UserRole.ADMIN))]
Filters = Annotated[ReportFilters, Query()]


@router.post("/deals", status_code=201)
async def create(data: CreateDeal, db: DbSession, user: CurrentUser):
    key = await deal_service.create(db, user, data)
    return await lost_reports.detail(db, user, key)


@router.get("/deals")
async def deals(
    db: DbSession,
    user: CurrentUser,
    lead_id: UUID | None = None,
    q: Annotated[str, Query(max_length=200)] = "",
    cursor: str | None = None,
):
    return await lost_reports.page(
        db, user, ReportFilters(q=q, cursor=cursor), open_only=True, lead_id=lead_id
    )


@router.get("/deals/{deal_id}")
async def detail(deal_id: UUID, db: DbSession, user: CurrentUser):
    return await lost_reports.detail(db, user, deal_id)


@router.post("/deals/{deal_id}/mark-lost")
async def mark_lost(deal_id: UUID, data: MarkLost, db: DbSession, user: CurrentUser):
    await deal_service.save_loss(db, user, deal_id, data, closing=True)
    return await lost_reports.detail(db, user, deal_id)


@router.patch("/deals/{deal_id}/loss")
async def correct(deal_id: UUID, data: EditLoss, db: DbSession, user: CurrentUser):
    await deal_service.save_loss(db, user, deal_id, data, closing=False)
    return await lost_reports.detail(db, user, deal_id)


@router.get("/lost-deals")
async def losses(db: DbSession, user: CurrentUser, filters: Filters):
    return await lost_reports.page(db, user, filters)


@router.get("/lost-deals/dashboard")
async def dashboard(db: DbSession, user: CurrentUser, filters: Filters):
    return await lost_reports.aggregate(db, user, filters)


@router.get("/lost-deals/filters")
async def options(db: DbSession, user: CurrentUser):
    return await lost_reports.options(db, user)


@router.get("/lost-deals/export")
async def export(db: DbSession, user: CurrentUser, filters: Filters):
    day = datetime.now(lost_reports.DHAKA).date()
    return StreamingResponse(
        lost_reports.export_csv(db, user, filters),
        media_type="text/csv",
        headers={"Content-Disposition": f'attachment; filename="bridge-lost-deals-{day}.csv"'},
    )


@router.get("/lost-deals/reasons")
async def reasons(db: DbSession, user: CurrentUser):
    return list(await db.scalars(select(LostReason).order_by(LostReason.id)))


@router.post("/lost-deals/reasons", status_code=201)
async def add_reason(data: NewReason, db: DbSession, user: Admin):
    reason = LostReason(**data.model_dump())
    db.add(reason)
    await deal_service.commit(db)
    return reason


@router.patch("/lost-deals/reasons/{reason_id}")
async def change_reason(reason_id: int, data: UpdateReason, db: DbSession, user: Admin):
    reason = await db.get(LostReason, reason_id)
    if not reason:
        raise HTTPException(404, "Reason unavailable.")
    for key, value in data.model_dump(exclude_none=True).items():
        setattr(reason, key, value)
    await deal_service.commit(db)
    return reason
