"""Shared scoped projection for the loss dashboard, drill-down and export."""

import csv
from collections import Counter, defaultdict
from datetime import datetime, time, timedelta, timezone
from io import StringIO
from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import String, and_, cast, func, or_, select, tuple_
from sqlalchemy.orm import aliased

from app.core.access import scope_to_user, visibility_clause
from app.models import (
    Company,
    Contact,
    Deal,
    DealStageHistory,
    Lead,
    LeadSource,
    LostReason,
    PipelineStage,
    Team,
    User,
)
from app.services.pagination import decode_cursor, encode_cursor

DHAKA = timezone(timedelta(hours=6))
UNASSIGNED = "Unassigned"


def projection(user):
    previous = aliased(PipelineStage)
    history = DealStageHistory
    prior_id = (
        select(history.from_stage_id)
        .where(history.deal_id == Deal.id, history.to_stage_id == Deal.stage_id)
        .order_by(history.changed_at.desc(), history.id.desc())
        .limit(1)
        .correlate(Deal)
        .scalar_subquery()
    )
    lead_access = visibility_clause(Lead, user)
    link = Lead.id == Deal.lead_id
    if lead_access is not None:
        link = and_(link, lead_access)
    competitor = func.nullif(
        func.lower(func.trim(func.regexp_replace(Deal.lost_competitor, r"\s+", " ", "g"))), ""
    )
    stmt = (
        select(
            Deal.id,
            Deal.title,
            Deal.status,
            Deal.amount,
            Deal.currency,
            Deal.version,
            Deal.expected_close_date,
            Deal.contact_id,
            Deal.created_at,
            Deal.closed_at,
            Deal.team_id,
            Deal.owner_id,
            Deal.lost_note,
            Deal.lost_competitor,
            Deal.lost_reason_id,
            Lead.id.label("lead_id"),
            LeadSource.label.label("source"),
            Contact.full_name.label("customer"),
            Company.name.label("company"),
            Team.name.label("team"),
            User.full_name.label("owner"),
            PipelineStage.name.label("stage"),
            previous.name.label("previous_stage"),
            LostReason.label.label("reason"),
            LostReason.code.label("reason_code"),
            competitor.label("competitor"),
        )
        .select_from(Deal)
        .join(PipelineStage, PipelineStage.id == Deal.stage_id)
        .outerjoin(previous, previous.id == prior_id)
        .outerjoin(Lead, link)
        .outerjoin(LeadSource, LeadSource.id == Lead.source_id)
        .outerjoin(Contact, Contact.id == Deal.contact_id)
        .outerjoin(Company, Company.id == Deal.company_id)
        .outerjoin(Team, Team.id == Deal.team_id)
        .outerjoin(User, User.id == Deal.owner_id)
        .outerjoin(LostReason, LostReason.id == Deal.lost_reason_id)
        .where(Deal.deleted_at.is_(None))
    )
    return scope_to_user(stmt, Deal, user).subquery()


def incomplete(c):
    return or_(
        c.amount.is_(None),
        func.coalesce(c.lost_note, "").regexp_match(r"^\s*$"),
        and_(c.reason_code == "competitor", c.competitor.is_(None)),
        c.owner_id.is_(None),
        c.previous_stage.is_(None),
    )


def base_query(rows, f):
    c = rows.c
    stmt = select(rows, incomplete(c).label("incomplete"))
    for key, col in [
        ("owner", cast(c.owner_id, String)),
        ("team", cast(c.team_id, String)),
        ("currency", c.currency),
        ("source", c.source),
    ]:
        values = getattr(f, key)
        if values:
            stmt = stmt.where(func.coalesce(col, "unknown").in_(values))
    if f.minimum is not None:
        stmt = stmt.where(c.amount >= f.minimum)
    if f.maximum is not None:
        stmt = stmt.where(c.amount <= f.maximum)
    if f.q.strip():
        stmt = stmt.where(
            or_(
                *(
                    col.icontains(f.q.strip(), autoescape=True)
                    for col in (c.title, c.customer, c.company, c.lost_competitor)
                )
            )
        )
    if f.start:
        stmt = stmt.where(
            c.closed_at >= datetime.combine(f.start, time.min, DHAKA),
            c.closed_at < datetime.combine(f.end + timedelta(days=1), time.min, DHAKA),
        )
    return stmt


def selected(c, f):
    clauses = [c.status == "lost"]
    for key, col in [
        ("stage", c.previous_stage),
        ("reason", c.reason_code),
        ("competitor", c.competitor),
    ]:
        values = getattr(f, key)
        if values:
            clauses.append(func.coalesce(col, "unknown").in_(values))
    if f.completeness != "all":
        clauses.append(incomplete(c) == (f.completeness == "incomplete"))
    return and_(*clauses)


async def page(db, user, f, *, open_only=False, lead_id=None):
    rows = projection(user)
    c = rows.c
    stmt = base_query(rows, f)
    if lead_id:
        stmt = stmt.where(c.lead_id == lead_id)
    elif open_only:
        stmt = stmt.where(c.status == "open")
    else:
        stmt = stmt.where(selected(c, f))
    order = c.created_at if open_only else c.closed_at
    if f.cursor:
        stamp, key = decode_cursor(f.cursor)
        if not stamp.tzinfo:
            raise HTTPException(400, "Invalid cursor.")
        stmt = stmt.where(tuple_(order, c.id) < tuple_(stamp, key))
    items = (
        (await db.execute(stmt.order_by(order.desc(), c.id.desc()).limit(f.limit + 1)))
        .mappings()
        .all()
    )
    cursor = None
    if len(items) > f.limit:
        items = items[: f.limit]
        cursor = encode_cursor(items[-1][order.key], items[-1].id)
    return {"items": [dict(r) for r in items], "next_cursor": cursor}


async def detail(db, user, deal_id: UUID):
    rows = projection(user)
    row = (await db.execute(select(rows).where(rows.c.id == deal_id))).mappings().one_or_none()
    if not row:
        raise HTTPException(404, "Deal unavailable.")
    history = DealStageHistory
    events = await db.execute(
        select(PipelineStage.name, history.changed_at, history.seconds_in_prev_stage)
        .join(PipelineStage, PipelineStage.id == history.to_stage_id)
        .where(history.deal_id == deal_id)
        .order_by(history.changed_at, history.id)
    )
    return {**row, "history": [dict(e) for e in events.mappings()]}


def rate(lost, won):
    return round(100 * lost / (lost + won), 2) if lost + won else None


def bucket(day, unit):
    if unit == "month":
        return day.replace(day=1)
    return day - timedelta(days=day.weekday()) if unit == "week" else day


def group():
    return {
        "lost": 0,
        "won": 0,
        "matched": 0,
        "amounts": defaultdict(int),
        "reasons": Counter(),
        "days": 0,
        "teams": set(),
    }


def accumulate(g, r):
    g[r.status] += 1
    g["teams"].add(r.team or UNASSIGNED)
    if r.matched:
        g["matched"] += 1
        g["reasons"][r.reason] += 1
        g["days"] += (r.closed_at - r.created_at).total_seconds() / 86400
        if r.amount is not None:
            g["amounts"][r.currency] += r.amount


def summarize(g):
    top = max(g["reasons"].values(), default=0)
    return {
        "count": g["matched"],
        "teams": sorted(g["teams"]),
        "lost": g["lost"],
        "won": g["won"],
        "rate": rate(g["lost"], g["won"]),
        "amounts": g["amounts"],
        "top": [k for k, v in g["reasons"].items() if v == top],
        "days": round(g["days"] / g["matched"], 1) if g["matched"] else None,
    }


async def aggregate(db, user, f, *, summary_only=False):
    rows = projection(user)
    c = rows.c
    days = (f.end - f.start).days + 1 if f.start else None
    unit = "month" if not days or days > 120 else "week" if days > 31 else "day"
    stmt = (
        base_query(rows, f)
        .where(c.status.in_(["lost", "won"]))
        .add_columns(selected(c, f).label("matched"))
    )
    total = group()
    contacts = set()
    counts = Counter()
    missing = partial = 0
    groups = defaultdict(lambda: defaultdict(group))
    trend = defaultdict(group)
    records = await db.stream(stmt.execution_options(yield_per=500))
    async for r in records.mappings():
        accumulate(total, r)
        if r.matched:
            contacts.add(r.contact_id)
            missing += r.amount is None
            partial += bool(r.incomplete)
            if r.amount is not None:
                counts[r.currency] += 1
        if summary_only:
            continue
        accumulate(trend[bucket(r.closed_at.astimezone(DHAKA).date(), unit)], r)
        dimensions = {
            "team": (str(r.team_id or "unknown"), r.team or UNASSIGNED),
            "owner": (str(r.owner_id or "unknown"), r.owner or UNASSIGNED),
            "source": (r.source or "unknown", r.source or "Unknown source"),
        }
        if r.matched:
            dimensions["reason"] = (r.reason_code, r.reason)
            dimensions["stage"] = (
                r.previous_stage or "unknown",
                r.previous_stage or "Unknown stage",
            )
            if r.reason_code == "competitor":
                dimensions["competitor"] = (
                    r.competitor or "unknown",
                    r.competitor or "Unknown competitor",
                )
        for key, pair in dimensions.items():
            accumulate(groups[key][pair], r)
    summary = {
        **summarize(total),
        "customers": len(contacts),
        "missing": missing,
        "incomplete": partial,
        "averages": {k: round(v / counts[k], 2) for k, v in total["amounts"].items()},
    }
    if summary_only:
        return summary
    if trend or f.start:
        day = bucket(f.start, unit) if f.start else min(trend)
        end = f.end or max(trend)
        while day <= end:
            trend[day]
            if unit == "month":
                day = (day + timedelta(days=32)).replace(day=1)
            else:
                day += timedelta(days=7 if unit == "week" else 1)
    previous = None
    if days and f.start.toordinal() > days:
        previous = await aggregate(
            db,
            user,
            f.model_copy(
                update={"start": f.start - timedelta(days=days), "end": f.start - timedelta(days=1)}
            ),
            summary_only=True,
        )
    breakdown = {}
    for key, items in groups.items():
        breakdown[key] = sorted(
            [{"key": k, "name": name, **summarize(g)} for (k, name), g in items.items()],
            key=lambda item: (-item["count"], item["name"]),
        )
    insights = []
    if summary["count"]:
        leading = breakdown["reason"][0]["count"]
        insights.append(
            f"{', '.join(summary['top'])} accounted for {leading} losses each."
            if len(summary["top"]) > 1
            else f"{summary['top'][0]} accounted for {leading} losses."
        )
        stage = breakdown["stage"][0]
        insights.append(f"{stage['count']} losses came from {stage['name']}.")
        if missing:
            insights.append(f"{missing} losses have no recorded amount.")
    return {
        "summary": summary,
        "previous": previous,
        "groups": breakdown,
        "unit": unit,
        "trend": [{"date": day, **summarize(g)} for day, g in sorted(trend.items())],
        "insights": insights,
    }


async def options(db, user):
    rows = projection(user)
    c = rows.c
    values = defaultdict(dict)
    result = await db.stream(
        select(
            c.team_id,
            c.team,
            c.owner_id,
            c.owner,
            c.source,
            c.previous_stage,
            c.competitor,
            c.currency,
        )
        .where(c.status.in_(["lost", "won"]))
        .distinct()
    )
    async for r in result:
        for k, id_, name in [
            ("team", r.team_id, r.team),
            ("owner", r.owner_id, r.owner),
            ("stage", r.previous_stage, r.previous_stage),
            ("competitor", r.competitor, r.competitor),
            ("source", r.source, r.source),
            ("currency", r.currency, r.currency),
        ]:
            values[k][str(id_ or "unknown")] = name or "Unknown"
    return values


def safe_cell(value):
    if isinstance(value, str) and value.lstrip().startswith(("=", "+", "-", "@")):
        return "'" + value
    return value


async def export_csv(db, user, f):
    rows = projection(user)
    c = rows.c
    stmt = base_query(rows, f).where(selected(c, f)).order_by(c.closed_at.desc(), c.id.desc())
    output = StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "Deal ID",
            "Deal Title",
            "Customer Name",
            "Company",
            "Lead Source",
            "Sales Representative",
            "Team",
            "Amount",
            "Currency",
            "Loss Reason Code",
            "Loss Reason",
            "Competitor",
            "Previous Stage",
            "Lost Date",
            "Days to Loss",
            "Notes",
        ]
    )
    yield "\ufeff" + output.getvalue()
    result = await db.stream(stmt.execution_options(yield_per=500))
    async for r in result.mappings():
        output.seek(0)
        output.truncate()
        writer.writerow(
            map(
                safe_cell,
                [
                    r.id,
                    r.title,
                    r.customer,
                    r.company,
                    r.source,
                    r.owner,
                    r.team,
                    r.amount,
                    r.currency,
                    r.reason_code,
                    r.reason,
                    r.lost_competitor,
                    r.previous_stage,
                    r.closed_at.astimezone(DHAKA).isoformat(),
                    round((r.closed_at - r.created_at).total_seconds() / 86400, 2),
                    r.lost_note,
                ],
            )
        )
        yield output.getvalue()
