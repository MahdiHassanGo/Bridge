import uuid
from typing import Annotated

from fastapi import APIRouter, Query

from app.core.deps import CurrentUser, DbSession
from app.schemas.analytics import AnalyticsDashboardResponse, AnalyticsPeriod
from app.services import analytics_service

router = APIRouter(prefix="/analytics", tags=["Analytics"])


@router.get(
    "/dashboard",
    response_model=AnalyticsDashboardResponse,
    summary="Sales performance dashboard metrics scoped by caller role",
)
async def read_analytics_dashboard(
    current_user: CurrentUser,
    db: DbSession,
    period: Annotated[AnalyticsPeriod, Query(description="Lookback window")] = "90d",
    source_id: int | None = None,
    owner_id: uuid.UUID | None = None,
    team_id: uuid.UUID | None = None,
) -> AnalyticsDashboardResponse:
    return await analytics_service.get_dashboard_analytics(
        db,
        current_user,
        period=period,
        source_id=source_id,
        owner_id=owner_id,
        team_id=team_id,
    )
