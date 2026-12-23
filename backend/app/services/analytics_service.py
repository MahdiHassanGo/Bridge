import uuid
from datetime import datetime, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import Date, Select, cast, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access import scope_to_user
from app.models.lead import Lead, LeadSource, LeadStatus
from app.models.mixins import utcnow
from app.models.team import Team
from app.models.user import User
from app.schemas.analytics import (
    AnalyticsDashboardResponse,
    AnalyticsKPIs,
    AnalyticsPeriod,
    DailyTrendPoint,
    RepPerformance,
    ScoreBandBreakdown,
    SourcePerformance,
    StatusBreakdown,
    TeamPerformance,
)

PERIOD_DAYS: dict[AnalyticsPeriod, int | None] = {
    "7d": 7,
    "30d": 30,
    "90d": 90,
    "365d": 365,
    "all": None,
}
STATUS_ORDER = [s.value for s in LeadStatus]
BAND_ORDER = ["hot", "warm", "cold", "unscored"]


def _rate(converted: int, total: int) -> float:
    return round((converted / total) * 100, 1) if total > 0 else 0.0


def _apply_filters(
    stmt: Select[Any],
    user: User,
    *,
    since: datetime | None,
    source_id: int | None,
    owner_id: uuid.UUID | None,
    team_id: uuid.UUID | None,
) -> Select[Any]:
    # Always apply row-level visibility first so query params cannot bypass RBAC.
    stmt = scope_to_user(stmt, Lead, user)
    if since is not None:
        stmt = stmt.where(Lead.created_at >= since)
    if source_id is not None:
        stmt = stmt.where(Lead.source_id == source_id)
    if owner_id is not None:
        stmt = stmt.where(Lead.owner_id == owner_id)
    if team_id is not None:
        stmt = stmt.where(Lead.team_id == team_id)
    return stmt


async def get_dashboard_analytics(
    db: AsyncSession,
    user: User,
    *,
    period: AnalyticsPeriod = "90d",
    source_id: int | None = None,
    owner_id: uuid.UUID | None = None,
    team_id: uuid.UUID | None = None,
) -> AnalyticsDashboardResponse:
    """Compute role-scoped lead analytics for the dashboard.

    shortcut: deals/activities/quotations tables do not exist yet, so this queries `leads`
    directly instead of `mv_daily_rep_metrics`. Upgrade once Features 4 and 7 migrations merge.
    """
    now = utcnow()
    days = PERIOD_DAYS[period]
    since = now - timedelta(days=days) if days is not None else None
    filter_kwargs = {
        "since": since,
        "source_id": source_id,
        "owner_id": owner_id,
        "team_id": team_id,
    }

    budget_expr = func.coalesce(Lead.budget_max, Lead.budget_min, Decimal("0.00"))
    active_budget = func.coalesce(
        func.sum(budget_expr).filter(Lead.status != LeadStatus.UNQUALIFIED.value),
        Decimal("0.00"),
    )

    kpi_stmt = _apply_filters(
        select(
            func.count(Lead.id),
            func.count(Lead.id).filter(Lead.status == LeadStatus.NEW.value),
            func.count(Lead.id).filter(Lead.status == LeadStatus.CONTACTED.value),
            func.count(Lead.id).filter(Lead.status == LeadStatus.QUALIFIED.value),
            func.count(Lead.id).filter(Lead.status == LeadStatus.UNQUALIFIED.value),
            func.count(Lead.id).filter(Lead.status == LeadStatus.CONVERTED.value),
            func.count(Lead.id).filter(Lead.score_band == "hot"),
            func.count(func.distinct(Lead.contact_id)),
            active_budget,
        ),
        user,
        **filter_kwargs,
    )
    (
        total,
        new_c,
        contacted_c,
        qualified_c,
        unqualified_c,
        converted_c,
        hot_c,
        contacts_c,
        pipeline_budget,
    ) = (await db.execute(kpi_stmt)).one()

    status_counts = {
        LeadStatus.NEW.value: new_c,
        LeadStatus.CONTACTED.value: contacted_c,
        LeadStatus.QUALIFIED.value: qualified_c,
        LeadStatus.UNQUALIFIED.value: unqualified_c,
        LeadStatus.CONVERTED.value: converted_c,
    }
    by_status = [StatusBreakdown(status=s, count=status_counts[s]) for s in STATUS_ORDER]

    band_expr = func.coalesce(Lead.score_band, "unscored")
    band_stmt = _apply_filters(
        select(band_expr, func.count(Lead.id)).group_by(band_expr),
        user,
        **filter_kwargs,
    )
    band_map = dict((await db.execute(band_stmt)).all())
    by_score_band = [ScoreBandBreakdown(band=b, count=int(band_map.get(b, 0))) for b in BAND_ORDER]

    source_stmt = _apply_filters(
        select(
            Lead.source_id,
            func.coalesce(LeadSource.label, "Unspecified"),
            func.count(Lead.id),
            func.count(Lead.id).filter(Lead.status == LeadStatus.CONVERTED.value),
            active_budget,
        )
        .outerjoin(LeadSource, Lead.source_id == LeadSource.id)
        .group_by(Lead.source_id, LeadSource.label)
        .order_by(func.count(Lead.id).desc()),
        user,
        **filter_kwargs,
    )
    by_source = [
        SourcePerformance(
            source_id=sid,
            source_label=label,
            total_leads=t_cnt,
            converted_leads=c_cnt,
            conversion_rate=_rate(c_cnt, t_cnt),
            budget_bdt=budget,
        )
        for sid, label, t_cnt, c_cnt, budget in (await db.execute(source_stmt)).all()
    ]

    rep_stmt = _apply_filters(
        select(
            User.id,
            User.full_name,
            Team.name,
            func.count(Lead.id),
            func.count(Lead.id).filter(Lead.status == LeadStatus.QUALIFIED.value),
            func.count(Lead.id).filter(Lead.status == LeadStatus.CONVERTED.value),
            active_budget,
        )
        .join(User, Lead.owner_id == User.id)
        .outerjoin(Team, Lead.team_id == Team.id)
        .group_by(User.id, User.full_name, Team.name)
        .order_by(func.count(Lead.id).desc(), User.full_name.asc()),
        user,
        **filter_kwargs,
    )
    by_rep = [
        RepPerformance(
            user_id=uid,
            full_name=name,
            team_name=tname,
            total_leads=t_cnt,
            qualified_leads=q_cnt,
            converted_leads=c_cnt,
            conversion_rate=_rate(c_cnt, t_cnt),
            budget_bdt=budget,
        )
        for uid, name, tname, t_cnt, q_cnt, c_cnt, budget in (await db.execute(rep_stmt)).all()
    ]

    team_stmt = _apply_filters(
        select(
            Team.id,
            func.coalesce(Team.name, "Unassigned"),
            func.count(Lead.id),
            func.count(Lead.id).filter(Lead.status == LeadStatus.CONVERTED.value),
            active_budget,
        )
        .outerjoin(Team, Lead.team_id == Team.id)
        .group_by(Team.id, Team.name)
        .order_by(func.count(Lead.id).desc()),
        user,
        **filter_kwargs,
    )
    by_team = [
        TeamPerformance(
            team_id=tid,
            team_name=tname,
            total_leads=t_cnt,
            converted_leads=c_cnt,
            conversion_rate=_rate(c_cnt, t_cnt),
            budget_bdt=budget,
        )
        for tid, tname, t_cnt, c_cnt, budget in (await db.execute(team_stmt)).all()
    ]

    day_expr = cast(func.timezone("Asia/Dhaka", Lead.created_at), Date)
    trend_stmt = _apply_filters(
        select(
            day_expr.label("day"),
            func.count(Lead.id),
            func.count(Lead.id).filter(Lead.status == LeadStatus.CONVERTED.value),
        )
        .group_by(day_expr)
        .order_by(day_expr.asc()),
        user,
        **filter_kwargs,
    )
    trend = [
        DailyTrendPoint(day=day, leads_created=created, leads_converted=conv)
        for day, created, conv in (await db.execute(trend_stmt)).all()
    ]

    return AnalyticsDashboardResponse(
        period=period,
        generated_at=now,
        pipeline_ready=False,
        kpis=AnalyticsKPIs(
            total_leads=total,
            new_leads=new_c,
            contacted_leads=contacted_c,
            qualified_leads=qualified_c,
            unqualified_leads=unqualified_c,
            converted_leads=converted_c,
            hot_leads=hot_c,
            active_contacts=contacts_c,
            conversion_rate=_rate(converted_c, total),
            pipeline_budget_bdt=pipeline_budget,
        ),
        by_status=by_status,
        by_score_band=by_score_band,
        by_source=by_source,
        by_rep=by_rep,
        by_team=by_team,
        trend=trend,
    )
