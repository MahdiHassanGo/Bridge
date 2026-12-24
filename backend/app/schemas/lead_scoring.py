import uuid
from datetime import datetime
from enum import StrEnum

from pydantic import BaseModel, Field

from app.schemas.lead import LeadRead


class ScoreBand(StrEnum):
    HOT = "hot"
    WARM = "warm"
    COLD = "cold"


class ScoreFactor(BaseModel):
    key: str
    label: str
    points: int = Field(ge=0)
    max_points: int = Field(ge=0)
    reason: str


class ScoreBreakdown(BaseModel):
    model_version: str
    total: int = Field(ge=0, le=100)
    band: ScoreBand
    summary: str
    factors: list[ScoreFactor]


class LeadScoreRead(BaseModel):
    lead_id: uuid.UUID
    score: int | None = Field(default=None, ge=0, le=100)
    score_band: ScoreBand | None = None
    score_breakdown: ScoreBreakdown | None = None
    scored_at: datetime | None = None


class RankedLeadRead(BaseModel):
    rank: int = Field(ge=1)
    score: int | None = Field(default=None, ge=0, le=100)
    score_band: ScoreBand | None = None
    scored_at: datetime | None = None
    lead: LeadRead


class LeadRankingResponse(BaseModel):
    items: list[RankedLeadRead]
    total: int = Field(ge=0)
    recalculated: int | None = Field(default=None, ge=0)
