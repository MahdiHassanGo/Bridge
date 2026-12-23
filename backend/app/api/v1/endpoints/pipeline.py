from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response, status

from app.core.deps import CurrentUser, DbSession
from app.schemas.pipeline import (
    BoardSort,
    CreatePipelineDealRequest,
    DealStatusFilter,
    EligibleLeadOption,
    MoveDealRequest,
    PipelineBoardResponse,
    PipelineDealCard,
    PipelineDealsListResponse,
    StageDealsPage,
    UpdateDealRequest,
)
from app.services import pipeline_service

router = APIRouter(prefix="/pipeline", tags=["Pipeline"])


@router.get("/board", response_model=PipelineBoardResponse)
async def board(
    db: DbSession,
    user: CurrentUser,
    pipeline_id: UUID | None = None,
    q: Annotated[str, Query(max_length=200)] = "",
    owner_id: UUID | None = None,
    rotting_only: bool = False,
    include_closed: bool = False,
    sort: BoardSort = "position",
    per_stage_limit: Annotated[int, Query(ge=1, le=50)] = 25,
) -> PipelineBoardResponse:
    return await pipeline_service.get_board(
        db,
        user,
        pipeline_id=pipeline_id,
        q=q,
        owner_id=owner_id,
        rotting_only=rotting_only,
        include_closed=include_closed,
        sort=sort,
        per_stage_limit=per_stage_limit,
    )


@router.get("/stages/{stage_id}/deals", response_model=StageDealsPage)
async def stage_deals(
    stage_id: UUID,
    db: DbSession,
    user: CurrentUser,
    q: Annotated[str, Query(max_length=200)] = "",
    owner_id: UUID | None = None,
    rotting_only: bool = False,
    sort: BoardSort = "position",
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=50)] = 25,
) -> StageDealsPage:
    return await pipeline_service.list_stage_deals(
        db,
        user,
        stage_id,
        q=q,
        owner_id=owner_id,
        rotting_only=rotting_only,
        sort=sort,
        offset=offset,
        limit=limit,
    )


@router.get("/deals", response_model=PipelineDealsListResponse)
async def list_deals(
    db: DbSession,
    user: CurrentUser,
    pipeline_id: UUID | None = None,
    status: DealStatusFilter = "open",
    stage_id: UUID | None = None,
    owner_id: UUID | None = None,
    rotting_only: bool = False,
    q: Annotated[str, Query(max_length=200)] = "",
    sort: BoardSort = "position",
    offset: Annotated[int, Query(ge=0)] = 0,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
) -> PipelineDealsListResponse:
    return await pipeline_service.list_deals(
        db,
        user,
        pipeline_id=pipeline_id,
        status=status,
        stage_id=stage_id,
        owner_id=owner_id,
        rotting_only=rotting_only,
        q=q,
        sort=sort,
        offset=offset,
        limit=limit,
    )


@router.post("/deals", response_model=PipelineDealCard, status_code=status.HTTP_201_CREATED)
async def create_deal(
    data: CreatePipelineDealRequest,
    db: DbSession,
    user: CurrentUser,
) -> PipelineDealCard:
    return await pipeline_service.create_deal(db, user, data)


@router.get("/eligible-leads", response_model=list[EligibleLeadOption])
async def eligible_leads(
    db: DbSession,
    user: CurrentUser,
    q: Annotated[str, Query(max_length=200)] = "",
    limit: Annotated[int, Query(ge=1, le=50)] = 25,
) -> list[EligibleLeadOption]:
    return await pipeline_service.list_eligible_leads(db, user, q=q, limit=limit)


@router.patch("/deals/{deal_id}/move", response_model=PipelineDealCard)
async def move_deal(
    deal_id: UUID,
    data: MoveDealRequest,
    db: DbSession,
    user: CurrentUser,
) -> PipelineDealCard:
    return await pipeline_service.move_deal(db, user, deal_id, data)


@router.patch("/deals/{deal_id}", response_model=PipelineDealCard)
async def update_deal(
    deal_id: UUID,
    data: UpdateDealRequest,
    db: DbSession,
    user: CurrentUser,
) -> PipelineDealCard:
    return await pipeline_service.update_deal(db, user, deal_id, data)


@router.delete("/deals/{deal_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_deal(
    deal_id: UUID,
    db: DbSession,
    user: CurrentUser,
) -> Response:
    await pipeline_service.soft_delete_deal(db, user, deal_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
