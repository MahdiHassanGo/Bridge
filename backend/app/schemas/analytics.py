import uuid
from datetime import date, datetime
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel

AnalyticsPeriod = Literal["7d", "30d", "90d", "365d", "all"]


class AnalyticsKPIs(BaseModel):
    total_leads: int
    new_leads: int
    contacted_leads: int
    qualified_leads: int
    unqualified_leads: int
    converted_leads: int
    hot_leads: int
    active_contacts: int
    conversion_rate: float
    pipeline_budget_bdt: Decimal


class StatusBreakdown(BaseModel):
    status: str
    count: int


class ScoreBandBreakdown(BaseModel):
    band: str
    count: int


class SourcePerformance(BaseModel):
    source_id: int | None
    source_label: str
    total_leads: int
    converted_leads: int
    conversion_rate: float
    budget_bdt: Decimal


class RepPerformance(BaseModel):
    user_id: uuid.UUID
    full_name: str
    team_name: str | None
    total_leads: int
    qualified_leads: int
    converted_leads: int
    conversion_rate: float
    budget_bdt: Decimal


class TeamPerformance(BaseModel):
    team_id: uuid.UUID | None
    team_name: str
    total_leads: int
    converted_leads: int
    conversion_rate: float
    budget_bdt: Decimal


class DailyTrendPoint(BaseModel):
    day: date
    leads_created: int
    leads_converted: int


class AnalyticsDashboardResponse(BaseModel):
    period: AnalyticsPeriod
    generated_at: datetime
    pipeline_ready: bool = False
    kpis: AnalyticsKPIs
    by_status: list[StatusBreakdown]
    by_score_band: list[ScoreBandBreakdown]
    by_source: list[SourcePerformance]
    by_rep: list[RepPerformance]
    by_team: list[TeamPerformance]
    trend: list[DailyTrendPoint]
