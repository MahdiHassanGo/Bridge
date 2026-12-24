import uuid
from typing import Annotated

from fastapi import APIRouter, Query

from app.core.deps import CurrentUser, DbSession
from app.models.lead import Lead
from app.schemas.lead import LeadRead
from app.schemas.lead_scoring import (
    LeadRankingResponse,
    LeadScoreRead,
    RankedLeadRead,
    ScoreBand,
    ScoreBreakdown,
)
from app.services import lead_scoring

router = APIRouter(prefix="/lead-scoring", tags=["Lead Scoring"])


def _score_read(lead: Lead) -> LeadScoreRead:
    breakdown = (
        ScoreBreakdown.model_validate(lead.score_breakdown)
        if lead.score_breakdown is not None
        else None
    )
    return LeadScoreRead(
        lead_id=lead.id,
        score=lead.score,
        score_band=lead.score_band,
        score_breakdown=breakdown,
        scored_at=lead.scored_at,
    )


def _ranking_response(leads: list[Lead], *, recalculated: int | None = None) -> LeadRankingResponse:
    items = [
        RankedLeadRead(
            rank=index,
            score=lead.score,
            score_band=lead.score_band,
            scored_at=lead.scored_at,
            lead=LeadRead.model_validate(lead),
        )
        for index, lead in enumerate(leads, start=1)
    ]
    return LeadRankingResponse(items=items, total=len(items), recalculated=recalculated)


@router.get(
    "/rankings",
    response_model=LeadRankingResponse,
    summary="List visible leads prioritized Hot -> Warm -> Cold, highest score first",
)
async def read_lead_rankings(
    current_user: CurrentUser,
    db: DbSession,
    band: ScoreBand | None = None,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> LeadRankingResponse:
    leads = await lead_scoring.list_ranked_leads(
        db,
        current_user,
        band=band.value if band is not None else None,
        limit=limit,
    )
    return _ranking_response(leads)


@router.post(
    "/recalculate",
    response_model=LeadRankingResponse,
    summary="Recalculate scores for every visible lead and return the updated rankings",
)
async def recalculate_all_lead_scores(
    current_user: CurrentUser,
    db: DbSession,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> LeadRankingResponse:
    recalculated = await lead_scoring.recalculate_visible_leads(db, current_user)
    await db.commit()
    leads = await lead_scoring.list_ranked_leads(db, current_user, limit=limit)
    return _ranking_response(leads, recalculated=recalculated)


@router.get(
    "/{lead_id}",
    response_model=LeadScoreRead,
    summary="Get a lead's score and scoring breakdown",
)
async def read_lead_score(
    lead_id: uuid.UUID, current_user: CurrentUser, db: DbSession
) -> LeadScoreRead:
    lead = await lead_scoring.get_score_for_lead(db, current_user, lead_id)
    return _score_read(lead)


@router.post(
    "/{lead_id}/recalculate",
    response_model=LeadScoreRead,
    summary="Recalculate one lead's score from its current data",
)
async def recalculate_lead_score(
    lead_id: uuid.UUID, current_user: CurrentUser, db: DbSession
) -> LeadScoreRead:
    lead = await lead_scoring.recalculate_single_lead(db, current_user, lead_id)
    return _score_read(lead)
