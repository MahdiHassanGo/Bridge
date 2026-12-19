import uuid
from typing import Annotated

from fastapi import APIRouter, Query, status

from app.core.deps import CurrentUser, DbSession
from app.models.lead import LeadStatus
from app.schemas.lead import (
    LeadAssign,
    LeadCreate,
    LeadListResponse,
    LeadRead,
    LeadSourceRead,
    LeadUpdate,
)
from app.services import lead_service

router = APIRouter(prefix="/leads", tags=["Leads"])


@router.get(
    "/sources",
    response_model=list[LeadSourceRead],
    summary="List active lead sources for dropdowns",
)
async def read_lead_sources(current_user: CurrentUser, db: DbSession) -> list[LeadSourceRead]:
    sources = await lead_service.list_sources(db)
    return [LeadSourceRead.model_validate(source) for source in sources]


@router.post(
    "",
    response_model=LeadRead,
    status_code=status.HTTP_201_CREATED,
    summary="Create a lead for a new or an existing contact",
)
async def create_lead(payload: LeadCreate, current_user: CurrentUser, db: DbSession) -> LeadRead:
    lead = await lead_service.create_lead(db, current_user, payload)
    return LeadRead.model_validate(lead)


@router.get(
    "",
    response_model=LeadListResponse,
    summary="List leads the caller may see: own for a rep, led teams for a manager, all for admin",
)
async def read_leads(
    current_user: CurrentUser,
    db: DbSession,
    q: Annotated[str | None, Query(max_length=100, description="Search text")] = None,
    lead_status: Annotated[LeadStatus | None, Query(alias="status")] = None,
    source_id: int | None = None,
    owner_id: uuid.UUID | None = None,
    cursor: str | None = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> LeadListResponse:
    leads, next_cursor = await lead_service.list_leads(
        db,
        current_user,
        q=q,
        status_filter=lead_status,
        source_id=source_id,
        owner_id=owner_id,
        cursor=cursor,
        limit=limit,
    )
    return LeadListResponse(
        items=[LeadRead.model_validate(lead) for lead in leads], next_cursor=next_cursor
    )


@router.get("/{lead_id}", response_model=LeadRead, summary="Get one lead")
async def read_lead(lead_id: uuid.UUID, current_user: CurrentUser, db: DbSession) -> LeadRead:
    lead = await lead_service.get_lead(db, current_user, lead_id)
    return LeadRead.model_validate(lead)


@router.patch(
    "/{lead_id}",
    response_model=LeadRead,
    summary="Update a lead. Returns 409 when the version is stale",
)
async def update_lead(
    lead_id: uuid.UUID, payload: LeadUpdate, current_user: CurrentUser, db: DbSession
) -> LeadRead:
    lead = await lead_service.update_lead(db, current_user, lead_id, payload)
    return LeadRead.model_validate(lead)


@router.post(
    "/{lead_id}/assign",
    response_model=LeadRead,
    summary="Assign a lead to a sales representative (manager or admin)",
)
async def assign_lead(
    lead_id: uuid.UUID, payload: LeadAssign, current_user: CurrentUser, db: DbSession
) -> LeadRead:
    lead = await lead_service.assign_lead(db, current_user, lead_id, payload)
    return LeadRead.model_validate(lead)


@router.delete("/{lead_id}", status_code=status.HTTP_204_NO_CONTENT, summary="Soft delete a lead")
async def delete_lead(lead_id: uuid.UUID, current_user: CurrentUser, db: DbSession) -> None:
    await lead_service.delete_lead(db, current_user, lead_id)
