from collections import defaultdict
from datetime import datetime
from decimal import ROUND_HALF_UP, Decimal
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import BigInteger, and_, cast, exists, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access import scope_to_user, visible_users_clause
from app.models import (
    Company,
    Contact,
    Deal,
    DealStageHistory,
    Lead,
    LostReason,
    Pipeline,
    PipelineStage,
    Team,
    User,
    UserRole,
)
from app.models.mixins import utcnow
from app.schemas.pipeline import (
    BoardSort,
    CreatePipelineDealRequest,
    DealStatusFilter,
    EligibleLeadOption,
    MoveDealRequest,
    OwnerOption,
    PipelineBoardResponse,
    PipelineBoardSummary,
    PipelineDealCard,
    PipelineDealsListResponse,
    PipelineInfo,
    PipelineStageColumn,
    StageDealsPage,
    UpdateDealRequest,
)
from app.services import deal_service
from app.services.notification_service import create_notification, dispatch_notification

POSITION_STEP = 1000.0
POSITION_EPSILON = 1e-6
CENT = Decimal("0.01")
LEAD_STATUS_TO_STAGE_POS = {"new": 0, "contacted": 1, "qualified": 2}


async def ensure_deal_for_lead(
    db: AsyncSession,
    lead: Lead,
    *,
    created_by: UUID | None = None,
) -> Deal | None:
    """Create a linked pipeline deal for a lead if one does not already exist."""
    if lead.status == "unqualified" or lead.deleted_at is not None:
        return None

    existing = await db.scalar(
        select(Deal).where(Deal.lead_id == lead.id, Deal.deleted_at.is_(None))
    )
    if existing is not None:
        return existing

    pipeline = await db.scalar(
        select(Pipeline).where(Pipeline.is_default.is_(True), Pipeline.deleted_at.is_(None))
    )
    if pipeline is None:
        return None

    target_pos = LEAD_STATUS_TO_STAGE_POS.get(lead.status, 3 if lead.status == "converted" else 0)
    stage = await db.scalar(
        select(PipelineStage).where(
            PipelineStage.pipeline_id == pipeline.id,
            PipelineStage.position == target_pos,
            PipelineStage.stage_type == "open",
            ~PipelineStage.is_archived,
        )
    )
    if stage is None and target_pos == 3:
        stage = await db.scalar(
            select(PipelineStage).where(
                PipelineStage.pipeline_id == pipeline.id,
                PipelineStage.position == 2,
                PipelineStage.stage_type == "open",
                ~PipelineStage.is_archived,
            )
        )
    if stage is None:
        stage = await db.scalar(
            select(PipelineStage)
            .where(
                PipelineStage.pipeline_id == pipeline.id,
                PipelineStage.stage_type == "open",
                ~PipelineStage.is_archived,
            )
            .order_by(PipelineStage.position.asc())
        )
    if stage is None:
        return None

    max_pos = await db.scalar(
        select(func.max(Deal.kanban_position)).where(
            Deal.pipeline_id == stage.pipeline_id,
            Deal.stage_id == stage.id,
            Deal.deleted_at.is_(None),
        )
    )
    now = utcnow()
    deal = Deal(
        lead_id=lead.id,
        contact_id=lead.contact_id,
        company_id=lead.company_id,
        owner_id=lead.owner_id,
        team_id=lead.team_id,
        pipeline_id=stage.pipeline_id,
        stage_id=stage.id,
        title=lead.title,
        amount=lead.budget_max if lead.budget_max is not None else lead.budget_min,
        currency=lead.currency,
        created_by=created_by,
        created_at=now,
        stage_entered_at=now,
        kanban_position=max_pos + POSITION_STEP if max_pos is not None else POSITION_STEP,
    )
    db.add(deal)
    await db.flush()
    db.add(
        DealStageHistory(
            deal_id=deal.id,
            to_stage_id=stage.id,
            changed_by=created_by,
            changed_at=now,
        )
    )
    return deal


async def sync_deal_from_lead(
    db: AsyncSession,
    lead: Lead,
    *,
    changed_by: UUID | None = None,
) -> None:
    """Keep the linked pipeline deal synchronized with lead status, owner, and deletion."""
    deal = await db.scalar(
        select(Deal).where(Deal.lead_id == lead.id, Deal.deleted_at.is_(None))
    )
    if lead.deleted_at is not None or lead.status == "unqualified":
        if deal is not None:
            deal.deleted_at = utcnow()
        return

    if deal is None:
        await ensure_deal_for_lead(db, lead, created_by=changed_by)
        return

    deal.owner_id = lead.owner_id
    deal.team_id = lead.team_id

    if deal.status != "open":
        return

    current_stage = await db.get(PipelineStage, deal.stage_id)
    if current_stage is None:
        return

    if lead.status == "converted":
        if current_stage.position >= 3:
            return
        target_pos = 3
    else:
        target_pos = LEAD_STATUS_TO_STAGE_POS.get(lead.status, 0)

    target_stage = await db.scalar(
        select(PipelineStage).where(
            PipelineStage.pipeline_id == deal.pipeline_id,
            PipelineStage.position == target_pos,
            PipelineStage.stage_type == "open",
            ~PipelineStage.is_archived,
        )
    )
    if target_stage is None or target_stage.id == deal.stage_id:
        return

    now = utcnow()
    db.add(
        DealStageHistory(
            deal_id=deal.id,
            from_stage_id=deal.stage_id,
            to_stage_id=target_stage.id,
            changed_by=changed_by,
            changed_at=now,
            seconds_in_prev_stage=max(0, int((now - deal.stage_entered_at).total_seconds())),
        )
    )
    max_pos = await db.scalar(
        select(func.max(Deal.kanban_position)).where(
            Deal.pipeline_id == deal.pipeline_id,
            Deal.stage_id == target_stage.id,
            Deal.deleted_at.is_(None),
            Deal.id != deal.id,
        )
    )
    deal.stage_id = target_stage.id
    deal.stage_entered_at = now
    deal.kanban_position = max_pos + POSITION_STEP if max_pos is not None else POSITION_STEP


def _rotting_predicate(now: datetime):
    return and_(
        Deal.status == "open",
        PipelineStage.rotting_days.is_not(None),
        func.extract("epoch", now - Deal.stage_entered_at)
        >= cast(PipelineStage.rotting_days, BigInteger) * 86400,
    )


def _apply_deal_filters(
    stmt,
    *,
    q: str = "",
    owner_id: UUID | None = None,
    rotting_only: bool = False,
    now: datetime,
):
    if owner_id is not None:
        stmt = stmt.where(Deal.owner_id == owner_id)
    if rotting_only:
        stmt = stmt.where(_rotting_predicate(now))
    term = q.strip()
    if term:
        stmt = stmt.where(
            or_(
                Deal.title.icontains(term, autoescape=True),
                Contact.full_name.icontains(term, autoescape=True),
                Company.name.icontains(term, autoescape=True),
            )
        )
    return stmt


def _order_clauses(sort: BoardSort, *, closed_stage: bool = False) -> list:
    if closed_stage and sort == "position":
        return [Deal.closed_at.desc().nulls_last(), Deal.id.desc()]
    if sort == "amount_desc":
        return [Deal.amount.desc().nulls_last(), Deal.kanban_position.asc(), Deal.id.asc()]
    if sort == "close_date_asc":
        return [
            Deal.expected_close_date.asc().nulls_last(),
            Deal.kanban_position.asc(),
            Deal.id.asc(),
        ]
    if sort == "rotting_first":
        return [Deal.stage_entered_at.asc(), Deal.kanban_position.asc(), Deal.id.asc()]
    return [Deal.kanban_position.asc(), Deal.created_at.asc(), Deal.id.asc()]


def _deal_card_stmt(user: User):
    stmt = (
        select(
            Deal.id,
            Deal.lead_id,
            Deal.contact_id,
            Deal.title,
            Contact.full_name.label("customer"),
            Company.name.label("company"),
            Deal.owner_id,
            User.full_name.label("owner"),
            Deal.team_id,
            Team.name.label("team"),
            Deal.amount,
            Deal.currency,
            Deal.expected_close_date,
            Deal.status,
            Deal.stage_id,
            PipelineStage.name.label("stage"),
            PipelineStage.rotting_days.label("stage_rotting_days"),
            Deal.kanban_position,
            Deal.stage_entered_at,
            Deal.closed_at,
            Deal.created_at,
            Deal.version,
            Deal.lost_reason_id,
            LostReason.label.label("reason"),
            Deal.lost_competitor,
            Deal.lost_note,
        )
        .select_from(Deal)
        .join(PipelineStage, PipelineStage.id == Deal.stage_id)
        .outerjoin(Contact, Contact.id == Deal.contact_id)
        .outerjoin(Company, Company.id == Deal.company_id)
        .outerjoin(User, User.id == Deal.owner_id)
        .outerjoin(Team, Team.id == Deal.team_id)
        .outerjoin(LostReason, LostReason.id == Deal.lost_reason_id)
        .where(Deal.deleted_at.is_(None))
    )
    return scope_to_user(stmt, Deal, user)


def _row_to_card(row, now: datetime) -> PipelineDealCard:
    days_in_stage = max(0, int((now - row.stage_entered_at).total_seconds() // 86400))
    is_rotting = (
        row.status == "open"
        and row.stage_rotting_days is not None
        and days_in_stage >= row.stage_rotting_days
    )
    return PipelineDealCard(
        id=row.id,
        lead_id=row.lead_id,
        contact_id=row.contact_id,
        title=row.title,
        customer=row.customer,
        company=row.company,
        owner_id=row.owner_id,
        owner=row.owner,
        team_id=row.team_id,
        team=row.team,
        amount=row.amount,
        currency=row.currency,
        expected_close_date=row.expected_close_date,
        status=row.status,
        stage_id=row.stage_id,
        stage=row.stage,
        kanban_position=row.kanban_position,
        stage_entered_at=row.stage_entered_at,
        closed_at=row.closed_at,
        created_at=row.created_at,
        version=row.version,
        days_in_stage=days_in_stage,
        is_rotting=is_rotting,
        lost_reason_id=row.lost_reason_id,
        reason=row.reason,
        lost_competitor=row.lost_competitor,
        lost_note=row.lost_note,
    )


async def _fetch_deal_card(db: AsyncSession, user: User, deal_id: UUID) -> PipelineDealCard:
    row = (
        (await db.execute(_deal_card_stmt(user).where(Deal.id == deal_id)))
        .mappings()
        .one_or_none()
    )
    if not row:
        raise HTTPException(404, "Deal unavailable.")
    return _row_to_card(row, utcnow())


async def _resolve_pipeline(db: AsyncSession, pipeline_id: UUID | None) -> Pipeline:
    stmt = select(Pipeline).where(Pipeline.deleted_at.is_(None))
    if pipeline_id is not None:
        stmt = stmt.where(Pipeline.id == pipeline_id)
    else:
        stmt = stmt.where(Pipeline.is_default.is_(True))
    pipeline = await db.scalar(stmt)
    if not pipeline:
        raise HTTPException(404, "Pipeline unavailable.")
    return pipeline


async def _rebalance_stage_if_needed(
    db: AsyncSession,
    pipeline_id: UUID,
    stage_id: UUID,
    moved_deal: Deal,
) -> None:
    siblings = list(
        await db.scalars(
            select(Deal)
            .where(
                Deal.pipeline_id == pipeline_id,
                Deal.stage_id == stage_id,
                Deal.deleted_at.is_(None),
                Deal.id != moved_deal.id,
            )
            .order_by(Deal.kanban_position.asc(), Deal.created_at.asc(), Deal.id.asc())
        )
    )
    has_collision = any(
        abs(sibling.kanban_position - moved_deal.kanban_position) < POSITION_EPSILON
        for sibling in siblings
    )
    if not has_collision:
        return
    ordered = sorted(
        [*siblings, moved_deal],
        key=lambda item: (
            item.kanban_position,
            0 if item.id == moved_deal.id else 1,
            item.created_at,
        ),
    )
    for index, item in enumerate(ordered, start=1):
        item.kanban_position = index * POSITION_STEP


async def get_board(
    db: AsyncSession,
    user: User,
    *,
    pipeline_id: UUID | None = None,
    q: str = "",
    owner_id: UUID | None = None,
    rotting_only: bool = False,
    include_closed: bool = False,
    sort: BoardSort = "position",
    per_stage_limit: int = 25,
) -> PipelineBoardResponse:
    pipeline = await _resolve_pipeline(db, pipeline_id)
    now = utcnow()
    rotting_expr = _rotting_predicate(now)

    stages = list(
        await db.scalars(
            select(PipelineStage)
            .where(PipelineStage.pipeline_id == pipeline.id, ~PipelineStage.is_archived)
            .order_by(PipelineStage.position.asc())
        )
    )

    # 1. SQL aggregate query: exact counts + rotting counts per stage & status
    count_stmt = (
        select(
            Deal.stage_id,
            Deal.status,
            func.count(Deal.id).label("deal_count"),
            func.count(Deal.id).filter(rotting_expr).label("rotting_count"),
        )
        .select_from(Deal)
        .join(PipelineStage, PipelineStage.id == Deal.stage_id)
        .outerjoin(Contact, Contact.id == Deal.contact_id)
        .outerjoin(Company, Company.id == Deal.company_id)
        .where(Deal.pipeline_id == pipeline.id, Deal.deleted_at.is_(None))
        .group_by(Deal.stage_id, Deal.status)
    )
    count_stmt = scope_to_user(count_stmt, Deal, user)
    count_stmt = _apply_deal_filters(
        count_stmt, q=q, owner_id=owner_id, rotting_only=rotting_only, now=now
    )
    count_rows = (await db.execute(count_stmt)).mappings().all()

    stage_counts: dict[UUID, int] = defaultdict(int)
    total_open_deals = 0
    rotting_count = 0
    won_count = 0
    lost_count = 0
    for row in count_rows:
        stage_counts[row.stage_id] += int(row.deal_count)
        if row.status == "open":
            total_open_deals += int(row.deal_count)
            rotting_count += int(row.rotting_count)
        elif row.status == "won":
            won_count += int(row.deal_count)
        elif row.status == "lost":
            lost_count += int(row.deal_count)

    # Keep accurate overall won/lost KPI counts even when rotting_only filters to open deals.
    if rotting_only:
        closed_stmt = (
            select(Deal.status, func.count(Deal.id).label("cnt"))
            .select_from(Deal)
            .outerjoin(Contact, Contact.id == Deal.contact_id)
            .outerjoin(Company, Company.id == Deal.company_id)
            .where(
                Deal.pipeline_id == pipeline.id,
                Deal.deleted_at.is_(None),
                Deal.status.in_(["won", "lost"]),
            )
            .group_by(Deal.status)
        )
        closed_stmt = scope_to_user(closed_stmt, Deal, user)
        closed_stmt = _apply_deal_filters(
            closed_stmt, q=q, owner_id=owner_id, rotting_only=False, now=now
        )
        for row in (await db.execute(closed_stmt)).mappings().all():
            if row.status == "won":
                won_count = int(row.cnt)
            elif row.status == "lost":
                lost_count = int(row.cnt)

    # 2. SQL aggregate query: exact currency totals & weighted forecast per stage
    sum_stmt = (
        select(
            Deal.stage_id,
            Deal.status,
            Deal.currency,
            PipelineStage.win_probability,
            func.sum(Deal.amount).label("total_amount"),
        )
        .select_from(Deal)
        .join(PipelineStage, PipelineStage.id == Deal.stage_id)
        .outerjoin(Contact, Contact.id == Deal.contact_id)
        .outerjoin(Company, Company.id == Deal.company_id)
        .where(
            Deal.pipeline_id == pipeline.id,
            Deal.deleted_at.is_(None),
            Deal.amount.is_not(None),
        )
        .group_by(Deal.stage_id, Deal.status, Deal.currency, PipelineStage.win_probability)
    )
    sum_stmt = scope_to_user(sum_stmt, Deal, user)
    sum_stmt = _apply_deal_filters(
        sum_stmt, q=q, owner_id=owner_id, rotting_only=rotting_only, now=now
    )
    sum_rows = (await db.execute(sum_stmt)).mappings().all()

    stage_totals: dict[UUID, dict[str, Decimal]] = defaultdict(
        lambda: defaultdict(lambda: Decimal("0"))
    )
    stage_weighted: dict[UUID, dict[str, Decimal]] = defaultdict(
        lambda: defaultdict(lambda: Decimal("0"))
    )
    open_totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))
    weighted_totals: dict[str, Decimal] = defaultdict(lambda: Decimal("0"))

    for row in sum_rows:
        total_amt = Decimal(row.total_amount)
        probability = Decimal(row.win_probability or 0) / Decimal(100)
        weighted_amt = (total_amt * probability).quantize(CENT, rounding=ROUND_HALF_UP)
        stage_totals[row.stage_id][row.currency] += total_amt
        stage_weighted[row.stage_id][row.currency] += weighted_amt
        if row.status == "open":
            open_totals[row.currency] += total_amt
            weighted_totals[row.currency] += weighted_amt

    # 3. SQL windowed query: fetch at most `per_stage_limit` cards per stage
    order_by = _order_clauses(sort)
    rn_expr = func.row_number().over(partition_by=Deal.stage_id, order_by=order_by).label("rn")
    ranked_subq = _deal_card_stmt(user).where(Deal.pipeline_id == pipeline.id)
    if not include_closed:
        ranked_subq = ranked_subq.where(Deal.status == "open")
    ranked_subq = _apply_deal_filters(
        ranked_subq, q=q, owner_id=owner_id, rotting_only=rotting_only, now=now
    )
    ranked_cte = ranked_subq.add_columns(rn_expr).subquery()

    card_rows = (
        (
            await db.execute(
                select(ranked_cte)
                .where(ranked_cte.c.rn <= per_stage_limit)
                .order_by(ranked_cte.c.stage_id.asc(), ranked_cte.c.rn.asc())
            )
        )
        .mappings()
        .all()
    )

    deals_by_stage: dict[UUID, list[PipelineDealCard]] = defaultdict(list)
    for row in card_rows:
        deals_by_stage[row.stage_id].append(_row_to_card(row, now))

    columns: list[PipelineStageColumn] = []
    for stage in stages:
        stage_deals = deals_by_stage.get(stage.id, [])
        exact_count = stage_counts.get(stage.id, 0)
        should_paginate = include_closed or stage.stage_type == "open"
        has_more = should_paginate and exact_count > len(stage_deals)
        next_offset = len(stage_deals) if has_more else None

        columns.append(
            PipelineStageColumn(
                id=stage.id,
                name=stage.name,
                position=stage.position,
                stage_type=stage.stage_type,
                win_probability=stage.win_probability,
                rotting_days=stage.rotting_days,
                color=stage.color,
                deal_count=exact_count,
                total_amount_by_currency={
                    k: v.quantize(CENT, rounding=ROUND_HALF_UP)
                    for k, v in sorted(stage_totals[stage.id].items())
                },
                weighted_amount_by_currency={
                    k: v.quantize(CENT, rounding=ROUND_HALF_UP)
                    for k, v in sorted(stage_weighted[stage.id].items())
                },
                deals=stage_deals,
                has_more=has_more,
                next_offset=next_offset,
            )
        )

    owner_stmt = select(User.id, User.full_name).where(
        User.is_active.is_(True), User.deleted_at.is_(None)
    )
    owner_clause = visible_users_clause(user)
    if owner_clause is not None:
        owner_stmt = owner_stmt.where(owner_clause)
    owner_rows = (await db.execute(owner_stmt.order_by(User.full_name.asc()))).mappings().all()

    return PipelineBoardResponse(
        pipeline=PipelineInfo(id=pipeline.id, name=pipeline.name, is_default=pipeline.is_default),
        stages=columns,
        summary=PipelineBoardSummary(
            total_open_deals=total_open_deals,
            total_open_value_by_currency={
                k: v.quantize(CENT, rounding=ROUND_HALF_UP) for k, v in sorted(open_totals.items())
            },
            weighted_pipeline_value_by_currency={
                k: v.quantize(CENT, rounding=ROUND_HALF_UP)
                for k, v in sorted(weighted_totals.items())
            },
            rotting_count=rotting_count,
            won_count=won_count,
            lost_count=lost_count,
        ),
        owners=[OwnerOption(id=r.id, full_name=r.full_name) for r in owner_rows],
    )


async def list_stage_deals(
    db: AsyncSession,
    user: User,
    stage_id: UUID,
    *,
    q: str = "",
    owner_id: UUID | None = None,
    rotting_only: bool = False,
    sort: BoardSort = "position",
    offset: int = 0,
    limit: int = 25,
) -> StageDealsPage:
    stage = await db.scalar(
        select(PipelineStage).where(PipelineStage.id == stage_id, ~PipelineStage.is_archived)
    )
    if not stage:
        raise HTTPException(404, "Stage unavailable.")

    now = utcnow()
    count_stmt = (
        select(func.count(Deal.id))
        .select_from(Deal)
        .join(PipelineStage, PipelineStage.id == Deal.stage_id)
        .outerjoin(Contact, Contact.id == Deal.contact_id)
        .outerjoin(Company, Company.id == Deal.company_id)
        .where(Deal.stage_id == stage_id, Deal.deleted_at.is_(None))
    )
    count_stmt = scope_to_user(count_stmt, Deal, user)
    count_stmt = _apply_deal_filters(
        count_stmt, q=q, owner_id=owner_id, rotting_only=rotting_only, now=now
    )
    total = int((await db.scalar(count_stmt)) or 0)

    items_stmt = _deal_card_stmt(user).where(Deal.stage_id == stage_id)
    items_stmt = _apply_deal_filters(
        items_stmt, q=q, owner_id=owner_id, rotting_only=rotting_only, now=now
    )
    items_stmt = items_stmt.order_by(
        *_order_clauses(sort, closed_stage=(stage.stage_type != "open"))
    ).offset(offset).limit(limit)

    rows = (await db.execute(items_stmt)).mappings().all()
    items = [_row_to_card(row, now) for row in rows]
    next_off = offset + len(items)
    has_more = next_off < total
    return StageDealsPage(
        stage_id=stage_id,
        items=items,
        total=total,
        has_more=has_more,
        next_offset=next_off if has_more else None,
    )


async def list_deals(
    db: AsyncSession,
    user: User,
    *,
    pipeline_id: UUID | None = None,
    status: DealStatusFilter = "open",
    stage_id: UUID | None = None,
    owner_id: UUID | None = None,
    rotting_only: bool = False,
    q: str = "",
    sort: BoardSort = "position",
    offset: int = 0,
    limit: int = 25,
) -> PipelineDealsListResponse:
    pipeline = await _resolve_pipeline(db, pipeline_id)
    now = utcnow()

    count_stmt = (
        select(func.count(Deal.id))
        .select_from(Deal)
        .join(PipelineStage, PipelineStage.id == Deal.stage_id)
        .outerjoin(Contact, Contact.id == Deal.contact_id)
        .outerjoin(Company, Company.id == Deal.company_id)
        .where(Deal.pipeline_id == pipeline.id, Deal.deleted_at.is_(None))
    )
    count_stmt = scope_to_user(count_stmt, Deal, user)
    if status != "all":
        count_stmt = count_stmt.where(Deal.status == status)
    if stage_id is not None:
        count_stmt = count_stmt.where(Deal.stage_id == stage_id)
    count_stmt = _apply_deal_filters(
        count_stmt, q=q, owner_id=owner_id, rotting_only=rotting_only, now=now
    )
    total = int((await db.scalar(count_stmt)) or 0)

    items_stmt = _deal_card_stmt(user).where(Deal.pipeline_id == pipeline.id)
    if status != "all":
        items_stmt = items_stmt.where(Deal.status == status)
    if stage_id is not None:
        items_stmt = items_stmt.where(Deal.stage_id == stage_id)
    items_stmt = _apply_deal_filters(
        items_stmt, q=q, owner_id=owner_id, rotting_only=rotting_only, now=now
    )
    closed_view = status in ("won", "lost")
    items_stmt = items_stmt.order_by(
        *_order_clauses(sort, closed_stage=closed_view)
    ).offset(offset).limit(limit)

    rows = (await db.execute(items_stmt)).mappings().all()
    items = [_row_to_card(row, now) for row in rows]
    next_off = offset + len(items)
    has_more = next_off < total
    return PipelineDealsListResponse(
        items=items,
        total=total,
        has_more=has_more,
        next_offset=next_off if has_more else None,
    )


async def create_deal(
    db: AsyncSession,
    user: User,
    data: CreatePipelineDealRequest,
) -> PipelineDealCard:
    lead = await db.scalar(
        scope_to_user(select(Lead).where(Lead.id == data.lead_id).with_for_update(), Lead, user)
    )
    if not lead:
        raise HTTPException(404, "Lead unavailable.")
    if lead.version != data.lead_version or lead.status == "unqualified":
        raise HTTPException(409, "Lead changed or is unqualified.")

    if data.stage_id is not None:
        stage = await db.scalar(
            select(PipelineStage)
            .join(Pipeline)
            .where(
                PipelineStage.id == data.stage_id,
                Pipeline.is_default.is_(True),
                Pipeline.deleted_at.is_(None),
                PipelineStage.stage_type == "open",
                ~PipelineStage.is_archived,
            )
        )
        if not stage:
            raise HTTPException(422, "Select an active open pipeline stage.")
    else:
        position = {"new": 0, "contacted": 1, "qualified": 2, "converted": 2}[lead.status]
        stage = await db.scalar(
            select(PipelineStage)
            .join(Pipeline)
            .where(
                Pipeline.is_default.is_(True),
                Pipeline.deleted_at.is_(None),
                PipelineStage.position == position,
                PipelineStage.stage_type == "open",
                ~PipelineStage.is_archived,
            )
        )
        if not stage:
            raise HTTPException(409, "Default pipeline stage unavailable.")

    max_pos = await db.scalar(
        select(func.max(Deal.kanban_position)).where(
            Deal.pipeline_id == stage.pipeline_id,
            Deal.stage_id == stage.id,
            Deal.deleted_at.is_(None),
        )
    )
    now = utcnow()
    deal = Deal(
        lead_id=data.lead_id,
        title=data.title,
        amount=data.amount,
        currency=data.currency,
        expected_close_date=data.expected_close_date,
        contact_id=lead.contact_id,
        company_id=lead.company_id,
        owner_id=lead.owner_id,
        team_id=lead.team_id,
        pipeline_id=stage.pipeline_id,
        stage_id=stage.id,
        created_by=user.id,
        created_at=now,
        stage_entered_at=now,
        kanban_position=max_pos + POSITION_STEP if max_pos is not None else POSITION_STEP,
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
    await deal_service.commit(db)
    return await _fetch_deal_card(db, user, deal.id)


async def move_deal(
    db: AsyncSession,
    user: User,
    deal_id: UUID,
    data: MoveDealRequest,
) -> PipelineDealCard:
    deal = await db.scalar(
        scope_to_user(select(Deal).where(Deal.id == deal_id, Deal.deleted_at.is_(None)), Deal, user)
    )
    if not deal:
        raise HTTPException(404, "Deal unavailable.")
    if deal.version != data.version:
        raise HTTPException(409, "Deal changed. Refresh and try again.")

    target_stage = await db.scalar(
        select(PipelineStage).where(
            PipelineStage.id == data.stage_id,
            PipelineStage.pipeline_id == deal.pipeline_id,
            ~PipelineStage.is_archived,
        )
    )
    if not target_stage:
        raise HTTPException(404, "Target stage unavailable.")

    now = utcnow()
    if target_stage.stage_type == "lost":
        reason_id = data.lost_reason_id or (deal.lost_reason_id if deal.status == "lost" else None)
        if not reason_id:
            raise HTTPException(422, "Select an active loss reason.")
        if reason_id != deal.lost_reason_id or deal.status != "lost":
            reason = await db.scalar(
                select(LostReason)
                .where(LostReason.id == reason_id, LostReason.is_active.is_(True))
                .with_for_update(read=True)
            )
            if not reason:
                raise HTTPException(422, "Select an active loss reason.")
        deal.status = "lost"
        deal.closed_at = deal.closed_at or now
        deal.lost_reason_id = reason_id
        if "lost_competitor" in data.model_fields_set:
            deal.lost_competitor = data.lost_competitor
        if "lost_note" in data.model_fields_set:
            deal.lost_note = data.lost_note
    elif target_stage.stage_type == "won":
        deal.status = "won"
        deal.closed_at = deal.closed_at or now
        deal.lost_reason_id = None
        deal.lost_competitor = None
        deal.lost_note = None
    else:
        deal.status = "open"
        deal.closed_at = None
        deal.lost_reason_id = None
        deal.lost_competitor = None
        deal.lost_note = None

    stage_changed = deal.stage_id != target_stage.id
    if stage_changed:
        db.add(
            DealStageHistory(
                deal_id=deal.id,
                from_stage_id=deal.stage_id,
                to_stage_id=target_stage.id,
                changed_by=user.id,
                changed_at=now,
                seconds_in_prev_stage=max(0, int((now - deal.stage_entered_at).total_seconds())),
            )
        )
        deal.stage_id = target_stage.id
        deal.stage_entered_at = now

    if stage_changed and deal.lead_id is not None:
        lead = await db.scalar(
            select(Lead).where(Lead.id == deal.lead_id, Lead.deleted_at.is_(None))
        )
        if lead is not None:
            if target_stage.stage_type == "open":
                if target_stage.position == 0:
                    lead.status = "new"
                    lead.converted_at = None
                elif target_stage.position == 1:
                    lead.status = "contacted"
                    lead.converted_at = None
                elif target_stage.position == 2:
                    lead.status = "qualified"
                    lead.converted_at = None
                else:
                    lead.status = "converted"
                    lead.converted_at = lead.converted_at or now
            elif target_stage.stage_type == "won":
                lead.status = "converted"
                lead.converted_at = lead.converted_at or now

    if data.kanban_position is not None:
        deal.kanban_position = data.kanban_position
    else:
        max_pos = await db.scalar(
            select(func.max(Deal.kanban_position)).where(
                Deal.pipeline_id == deal.pipeline_id,
                Deal.stage_id == target_stage.id,
                Deal.deleted_at.is_(None),
                Deal.id != deal.id,
            )
        )
        deal.kanban_position = max_pos + POSITION_STEP if max_pos is not None else POSITION_STEP

    await _rebalance_stage_if_needed(db, deal.pipeline_id, target_stage.id, deal)
    notification = None
    if stage_changed and deal.owner_id is not None and deal.owner_id != user.id:
        notification = await create_notification(
            db,
            recipient_id=deal.owner_id,
            actor_id=user.id,
            type="deal.stage_changed",
            title=f"Deal moved to {target_stage.name}: {deal.title}",
            body=f"{user.full_name} moved this deal to {target_stage.name}.",
            link_path="/pipeline",
            payload={"deal_id": str(deal.id), "stage_id": str(target_stage.id)},
        )
    await deal_service.commit(db)
    await dispatch_notification(db, notification)
    return await _fetch_deal_card(db, user, deal.id)


async def update_deal(
    db: AsyncSession,
    user: User,
    deal_id: UUID,
    data: UpdateDealRequest,
) -> PipelineDealCard:
    deal = await db.scalar(
        scope_to_user(select(Deal).where(Deal.id == deal_id, Deal.deleted_at.is_(None)), Deal, user)
    )
    if not deal:
        raise HTTPException(404, "Deal unavailable.")
    if deal.version != data.version:
        raise HTTPException(409, "Deal changed. Refresh and try again.")

    fields = data.model_fields_set - {"version"}
    if "owner_id" in fields:
        if data.owner_id is None:
            if user.role == UserRole.SALES_REP:
                raise HTTPException(403, "Only managers or admins can unassign a deal.")
            deal.owner_id = None
            deal.team_id = None
        else:
            target_user = await db.scalar(
                select(User).where(
                    User.id == data.owner_id,
                    User.is_active.is_(True),
                    User.deleted_at.is_(None),
                )
            )
            if not target_user:
                raise HTTPException(404, "Selected owner is unavailable.")
            clause = visible_users_clause(user)
            if clause is not None:
                allowed = await db.scalar(
                    select(User.id).where(User.id == target_user.id, clause)
                )
                if not allowed:
                    raise HTTPException(403, "Cannot assign deal to this user.")
            deal.owner_id = target_user.id
            deal.team_id = target_user.team_id

    for key in fields - {"owner_id"}:
        setattr(deal, key, getattr(data, key))

    await deal_service.commit(db)
    return await _fetch_deal_card(db, user, deal.id)


async def soft_delete_deal(db: AsyncSession, user: User, deal_id: UUID) -> None:
    deal = await db.scalar(
        scope_to_user(select(Deal).where(Deal.id == deal_id, Deal.deleted_at.is_(None)), Deal, user)
    )
    if not deal:
        raise HTTPException(404, "Deal unavailable.")
    deal.deleted_at = utcnow()
    await deal_service.commit(db)


async def list_eligible_leads(
    db: AsyncSession,
    user: User,
    *,
    q: str = "",
    limit: int = 25,
) -> list[EligibleLeadOption]:
    has_active_deal = exists(
        select(Deal.id).where(Deal.lead_id == Lead.id, Deal.deleted_at.is_(None))
    )
    stmt = (
        select(
            Lead.id,
            Lead.version,
            Lead.title,
            Lead.status,
            Contact.full_name.label("contact_name"),
            Company.name.label("company_name"),
            User.full_name.label("owner_name"),
            Lead.budget_min,
            Lead.budget_max,
            Lead.currency,
        )
        .select_from(Lead)
        .join(Contact, Contact.id == Lead.contact_id)
        .outerjoin(Company, Company.id == Lead.company_id)
        .outerjoin(User, User.id == Lead.owner_id)
        .where(
            Lead.deleted_at.is_(None),
            Lead.status != "unqualified",
            ~has_active_deal,
        )
    )
    stmt = scope_to_user(stmt, Lead, user)
    term = q.strip()
    if term:
        stmt = stmt.where(
            or_(
                Lead.title.icontains(term, autoescape=True),
                Contact.full_name.icontains(term, autoescape=True),
                Company.name.icontains(term, autoescape=True),
            )
        )
    rows = (await db.execute(stmt.order_by(Lead.created_at.desc()).limit(limit))).mappings().all()
    return [EligibleLeadOption(**dict(row)) for row in rows]
