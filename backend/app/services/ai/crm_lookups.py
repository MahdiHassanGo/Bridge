"""The fixed, read-only lookups behind the CRM assistant.

Each one starts from the same visibility rules as the rest of Bridge (`core/access.py`), with the
signed-in user passed in by the server. A plan can only narrow that set. Counts, sums and rates
are computed here, and CRM text is returned as plain data.
"""

import uuid
from collections import Counter, defaultdict
from dataclasses import dataclass, field
from datetime import date, datetime, time, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import Select, and_, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.access import scope_to_user, visibility_clause, visible_users_clause
from app.models.activity import Activity
from app.models.company import Company
from app.models.contact import Contact
from app.models.deal import PipelineStage
from app.models.lead import Lead, LeadSource
from app.models.team import Team
from app.models.user import User, UserRole
from app.schemas.deal import ReportFilters
from app.services import activity_service, lost_reports
from app.services.ai.answer_text import Words, clean, day, money, money_totals
from app.services.ai.chat_plan import MAX_RECORDS, Plan, Step
from app.services.ai.name_match import match_name
from app.services.normalizers.amount import find_amounts
from app.services.normalizers.dates import DHAKA

ACTIVE = ("new", "contacted", "qualified")
DEFAULT_NO_CONTACT_DAYS = 7
BUDGET = func.coalesce(Lead.budget_max, Lead.budget_min)
ACTIVITY_NAMES = {"whatsapp": "WhatsApp", "sms": "SMS"}
LAST_CONTACT = func.coalesce(Lead.last_activity_at, Lead.created_at)


@dataclass
class Found:
    """The result of one lookup."""

    lines: list[str]
    # Records the answer is based on: {"type", "id", "label", "detail", "lead_id"}.
    records: list[dict[str, Any]] = field(default_factory=list)
    # The filters that were used, shown under the answer.
    filters: list[str] = field(default_factory=list)
    total: int | None = None


class NameMissing(Exception):
    """Nobody and nothing with this name is visible to the user."""


class UnreadableAmount(Exception):
    """The amount words are not a number."""


def _midnight(value: date) -> datetime:
    return datetime.combine(value, time.min, DHAKA)


def period_range(step: Step, today: date) -> tuple[date, date] | None:
    """First and last day of the period, both included. Weeks start on Monday, as in reports."""
    monday = today - timedelta(days=today.weekday())
    first = today.replace(day=1)
    match step.period:
        case None:
            return None
        case "today":
            return today, today
        case "yesterday":
            return today - timedelta(days=1), today - timedelta(days=1)
        case "this_week":
            return monday, today
        case "last_week":
            return monday - timedelta(days=7), monday - timedelta(days=1)
        case "this_month":
            return first, today
        case "last_month":
            end = first - timedelta(days=1)
            return end.replace(day=1), end
        case "this_year":
            return today.replace(month=1, day=1), today
        case "last_days":
            return today - timedelta(days=(step.period_days or 30) - 1), today
        case "range":
            try:
                start = date.fromisoformat(step.date_from or "")
                end = date.fromisoformat(step.date_to or "")
            except ValueError:
                return None
            return min(start, end), max(start, end)
        case "month":
            month = step.month or today.month
            start = date(today.year - (month > today.month), month, 1)
            return start, min(today, (start + timedelta(days=32)).replace(day=1) - timedelta(1))


def read_amount(words: str | None) -> Decimal | None:
    if not words:
        return None
    amounts = find_amounts(words)
    if len(amounts) != 1:
        raise UnreadableAmount(words)
    return amounts[0].value


class CrmLookups:
    """Runs plans for one user at one moment."""

    def __init__(self, db: AsyncSession, user: User, plan: Plan, now: datetime) -> None:
        self.db = db
        self.user = user
        self.plan = plan
        self.now = now
        self.today = now.astimezone(DHAKA).date()
        self.say = Words(plan.language)

    async def run(self, step: Step, previous: list[dict[str, Any]]) -> Found:
        try:
            match step.lookup:
                case "find_leads":
                    return await self.find_leads(step)
                case "customer":
                    return await self.customer(step, previous)
                case "find_contacts":
                    return await self.find_contacts(step)
                case "find_deals":
                    return await self.find_deals(step)
                case "find_activities":
                    return await self.find_activities(step)
                case "performance":
                    return await self.performance(step)
                case "lost_deals":
                    return await self.lost_deals(step)
                case "not_available":
                    return Found([self.say(step.feature or "help")])
                case "change_request" | "help" | "thanks":
                    return Found([self.say(step.lookup)])
        except NameMissing:
            return Found([self.say("name_missing", name=clean(step.name, 80))], total=0)
        except UnreadableAmount as exc:
            return Found([self.say("bad_amount", name=clean(str(exc), 60))])

    # Shared filters

    def _label(self, key: str, value: object) -> str:
        return f"{self.say(key)}: {value}"

    def _dates(self, stmt: Select[Any], step: Step, column: Any) -> Select[Any]:
        days = period_range(step, self.today)
        if days is None:
            return stmt
        return stmt.where(
            column >= _midnight(days[0]), column < _midnight(days[1] + timedelta(days=1))
        )

    def _dates_label(self, step: Step, key: str = "period") -> str:
        days = period_range(step, self.today)
        if days is None:
            return self._label(key, self.say("all_time"))
        start, end = days
        return self._label(key, day(start) if start == end else f"{day(start)} - {day(end)}")

    async def _team_member(self, names: list[str]) -> list[User]:
        stmt = select(User)
        clause = visible_users_clause(self.user)
        if clause is not None:
            stmt = stmt.where(clause)
        match = await match_name(self.db, stmt, names, [User.full_name])
        return [] if match is None else list(await self.db.scalars(stmt.where(match)))

    async def _by_name(
        self,
        stmt: Select[Any],
        step: Step,
        texts: list[Any],
        owner: Any,
        filters: list[str],
        **identifiers: Any,
    ) -> Select[Any]:
        """Keep rows about the named customer, or owned by the named team member."""
        names = [name for name in (step.name, step.name_latin) if name]
        if not names:
            return stmt
        match = await match_name(self.db, stmt, names, texts, **identifiers)
        if match is not None:
            filters.append(self._label("name", clean(step.name, 80)))
            return stmt.where(match)
        members = await self._team_member(names)
        if not members:
            raise NameMissing
        filters.append(self._label("owner", ", ".join(clean(m.full_name) for m in members)))
        return stmt.where(owner.in_([member.id for member in members]))

    def _by_owner(
        self, stmt: Select[Any], step: Step, owner: Any, filters: list[str]
    ) -> Select[Any]:
        if step.owner:
            filters.append(self._label("owner", self.say(step.owner)))
            return stmt.where(owner == self.user.id if step.owner == "me" else owner.is_(None))
        return stmt

    def _amounts(
        self, stmt: Select[Any], step: Step, amount: Any, currency: Any, filters: list[str]
    ) -> Select[Any]:
        low, high = read_amount(step.min_amount), read_amount(step.max_amount)
        if low is not None:
            stmt = stmt.where(amount >= low)
            filters.append(self._label("amount", self.say("at_least", v=money(low))))
        if high is not None:
            stmt = stmt.where(amount <= high)
            filters.append(self._label("amount", self.say("at_most", v=money(high))))
        return stmt if low is None and high is None else stmt.where(currency == "BDT")

    async def _count(self, stmt: Select[Any], key: Any) -> int:
        rows = stmt.with_only_columns(key, maintain_column_froms=True).subquery()
        return await self.db.scalar(select(func.count()).select_from(rows)) or 0

    # Leads

    def _leads(self) -> Select[Any]:
        return scope_to_user(
            select(
                Lead.id,
                Lead.title,
                Lead.status,
                Lead.budget_min,
                Lead.budget_max,
                Lead.currency,
                Lead.requirements,
                Lead.created_at,
                Lead.last_activity_at,
                Lead.contact_id,
                Contact.full_name.label("customer"),
                Company.name.label("company"),
                LeadSource.label.label("source"),
                User.full_name.label("owner"),
            )
            .select_from(Lead)
            .outerjoin(Contact, Contact.id == Lead.contact_id)
            .outerjoin(Company, Company.id == Lead.company_id)
            .outerjoin(LeadSource, LeadSource.id == Lead.source_id)
            .outerjoin(User, User.id == Lead.owner_id),
            Lead,
            self.user,
        )

    def _budget(self, row: Any) -> str | None:
        low, high = money(row.budget_min, row.currency), money(row.budget_max, row.currency)
        return f"{low} - {high}" if low and high and low != high else high or low

    def _lead_record(self, row: Any) -> dict[str, Any]:
        parts = [clean(row.customer), row.status.capitalize(), self._budget(row)]
        owner = None
        if self.user.role != UserRole.SALES_REP:
            owner = clean(row.owner) or self.say("unassigned")
            parts.append(owner)
        return {
            "type": "lead",
            "id": str(row.id),
            "label": clean(row.title),
            "detail": " · ".join(part for part in parts if part),
            "lead_id": str(row.id),
            "customer": clean(row.customer) or None,
            "owner": owner,
            "status": row.status,
            "amount": self._budget(row) or None,
        }

    async def find_leads(self, step: Step) -> Found:
        filters: list[str] = []
        stmt = self._by_owner(self._leads(), step, Lead.owner_id, filters)
        stmt = await self._by_name(
            stmt,
            step,
            [Contact.full_name, Company.name, Lead.title],
            Lead.owner_id,
            filters,
            phone=Contact.primary_phone_e164,
            email=Contact.primary_email,
        )
        statuses = step.lead_statuses or (ACTIVE if step.no_contact_days else ())
        if list(statuses) == ["new"] and step.period:
            # "New leads this month" are the ones that came in, whatever their status is now.
            statuses = ()
        if statuses:
            stmt = stmt.where(Lead.status.in_(statuses))
            filters.append(self._label("status", ", ".join(s.capitalize() for s in statuses)))
        if step.source:
            label = await self.db.scalar(
                select(LeadSource.label).where(LeadSource.code == step.source)
            )
            stmt = stmt.where(LeadSource.code == step.source)
            filters.append(self._label("source", label or step.source))
        if step.no_contact_days:
            stmt = stmt.where(LAST_CONTACT < self.now - timedelta(days=step.no_contact_days))
            filters.append(self._label("no_contact", self.say("days", n=step.no_contact_days)))
        stmt = self._amounts(stmt, step, BUDGET, Lead.currency, filters)
        # "Converted this month" is about the day it was converted, not the day it came in.
        converted = list(step.lead_statuses) == ["converted"]
        stmt = self._dates(stmt, step, Lead.converted_at if converted else Lead.created_at)
        filters.append(self._dates_label(step, "converted_period" if converted else "created"))

        total = await self._count(stmt, Lead.id)
        order = {
            "highest_amount": BUDGET.desc().nulls_last(),
            "lowest_amount": BUDGET.asc().nulls_last(),
            "oldest": Lead.created_at.asc(),
        }.get(step.sort or "", Lead.created_at.desc())
        if step.no_contact_days and step.sort is None:
            order = LAST_CONTACT.asc()
        limit = step.limit or MAX_RECORDS
        rows = (await self.db.execute(stmt.order_by(order, Lead.id.desc()).limit(limit))).all()
        records = [self._lead_record(row) for row in rows]
        lines = self._headline(step, total, records, "leads", "lead_one", "no_leads")
        if total > 1 and step.limit != 1:
            budgets = await self.db.execute(
                stmt.with_only_columns(Lead.currency, func.sum(BUDGET), func.count(BUDGET))
                .group_by(Lead.currency)
                .order_by(None)
            )
            totals, counted = {}, 0
            for currency, amount, number in budgets:
                counted += number
                if amount is not None:
                    totals[currency] = amount
            if counted:
                lines.append(self.say("total_budget", v=money_totals(totals)))
                if counted < total:
                    lines.append(self.say("no_budget", n=total - counted))
        return Found(lines, records, filters, total)

    def _headline(
        self, step: Step, total: int, records: list[dict[str, Any]], many: str, one: str, none: str
    ) -> list[str]:
        if step.sort and step.limit == 1 and records:
            label = {"highest_amount": "highest", "lowest_amount": "lowest"}.get(
                step.sort, step.sort
            )
            return [self.say(label), f"- {records[0]['label']} ({records[0]['detail']})"]
        lines = [self.say.count(many, one, none, total)]
        if total > len(records) > 0:
            lines[0] += " " + self.say("showing", n=len(records))
        return lines

    # One customer

    async def customer(self, step: Step, previous: list[dict[str, Any]]) -> Found:
        leads = self._leads()
        contacts = scope_to_user(select(Contact), Contact, self.user).outerjoin(
            Company, Company.id == Contact.company_id
        )
        names = [name for name in (step.name, step.name_latin) if name]
        rows: list[Any] = []
        contact_ids: list[uuid.UUID] = []
        if step.record_number and not names:
            if step.record_number > len(previous):
                return Found([self.say("who")])
            lead_id = previous[step.record_number - 1].get("lead_id")
            if lead_id:
                # Read again with the user's rights, which may have changed since that answer.
                rows = list(await self.db.execute(leads.where(Lead.id == uuid.UUID(lead_id))))
            if not rows:
                return Found([self.say("no_leads")], total=0)
        elif names:
            match = await match_name(
                self.db,
                leads,
                names,
                [Contact.full_name, Company.name, Lead.title],
                phone=Contact.primary_phone_e164,
                email=Contact.primary_email,
            )
            if match is not None:
                rows = list(
                    await self.db.execute(
                        leads.where(match)
                        .order_by(Lead.created_at.desc(), Lead.id.desc())
                        .limit(50)
                    )
                )
            else:
                match = await match_name(
                    self.db,
                    contacts,
                    names,
                    [Contact.full_name, Company.name],
                    phone=Contact.primary_phone_e164,
                    email=Contact.primary_email,
                )
                if match is None:
                    raise NameMissing
                contact_ids = list(
                    await self.db.scalars(
                        contacts.with_only_columns(Contact.id, maintain_column_froms=True)
                        .where(match)
                        .limit(MAX_RECORDS)
                    )
                )
        else:
            return Found([self.say("who")])

        filters = [self._label("name", clean(step.name, 80))] if names else []
        contact_ids = contact_ids or list(dict.fromkeys(row.contact_id for row in rows))
        if len(contact_ids) > 1:
            lines = [self.say("which_customer", n=len(contact_ids))]
            if not rows:
                people = await self.db.scalars(select(Contact).where(Contact.id.in_(contact_ids)))
                lines += [f"- {clean(person.full_name)}" for person in people]
            # The page puts a "This one" button on each row, and a typed "2" still picks.
            records = [self._lead_record(row) for row in rows[:MAX_RECORDS]]
            return Found(lines, records, filters, len(contact_ids))
        return await self._one_customer(step, contact_ids[0], rows, filters)

    async def _one_customer(
        self, step: Step, contact_id: uuid.UUID, rows: list[Any], filters: list[str]
    ) -> Found:
        # The lead is visible, so its customer is shown too, as on the lead page.
        contact, company = (
            await self.db.execute(
                select(Contact, Company.name)
                .outerjoin(Company, Company.id == Contact.company_id)
                .where(Contact.id == contact_id)
            )
        ).one()
        empty = self.say("not_set")
        facts = {
            "phone": contact.primary_phone_e164 or empty,
            "email": contact.primary_email or empty,
            "company": clean(company) or empty,
        }
        lines = [clean(contact.full_name)]
        focus = step.focus if step.focus in facts else None
        if focus:
            lines.append(f"- {self._label(focus, facts[focus])}")
        elif step.focus is None:
            lines += [f"- {self._label(key, value)}" for key, value in facts.items()]

        shown = rows[:5]
        for row in shown:
            values = {
                "status": row.status.capitalize(),
                "budget": self._budget(row) or empty,
                "requirement": clean(row.requirements) or empty,
                "owner": clean(row.owner) or self.say("unassigned"),
            }
            if focus or step.focus == "last_contact":
                continue
            wanted = [step.focus] if step.focus else list(values)
            details = "; ".join(self._label(key, values[key]) for key in wanted)
            lines.append(f"- {self._label('lead', clean(row.title))}. {details}")

        if step.focus is None and rows:
            deals = lost_reports.projection(self.user).c
            for deal in await self.db.execute(
                select(deals).where(deals.lead_id.in_([row.id for row in shown]))
            ):
                lines.append(
                    f"- {self._label('deal', clean(deal.title))}. "
                    f"{self._label('stage', deal.stage)}; "
                    f"{self._label('amount', money(deal.amount, deal.currency) or empty)}"
                )
        if step.focus in (None, "last_contact"):
            stmt = activity_service._activity_visibility_stmt(self.user).where(
                Activity.contact_id == contact_id
            )
            activities = list(
                await self.db.scalars(
                    stmt.order_by(Activity.occurred_at.desc(), Activity.id.desc()).limit(3)
                )
            )
            if not activities:
                lines.append(f"- {self._label('last_contact', empty)}")
            for index, activity in enumerate(activities):
                text = self._activity_line(activity)
                lines.append(
                    f"- {self._label('last_contact', text)}" if index == 0 else f"- {text}"
                )
        return Found(lines, [self._lead_record(row) for row in shown], filters, 1)

    def _activity_line(self, activity: Any) -> str:
        when = day(activity.occurred_at.astimezone(DHAKA).date())
        text = clean(activity.subject, 120) or clean(activity.body, 120)
        line = f"{when}, {ACTIVITY_NAMES.get(activity.type, activity.type.capitalize())}"
        return f"{line}: “{text}”" if text else line

    # Contacts

    async def find_contacts(self, step: Step) -> Found:
        filters: list[str] = []
        stmt = scope_to_user(
            select(Contact.id, Contact.full_name, Contact.primary_phone_e164, Company.name)
            .select_from(Contact)
            .outerjoin(Company, Company.id == Contact.company_id),
            Contact,
            self.user,
        )
        stmt = self._by_owner(stmt, step, Contact.owner_id, filters)
        stmt = await self._by_name(
            stmt, step, [Contact.full_name, Company.name], Contact.owner_id, filters
        )
        stmt = self._dates(stmt, step, Contact.created_at)
        filters.append(self._dates_label(step, "created"))
        total = await self._count(stmt, Contact.id)
        rows = (
            await self.db.execute(
                stmt.order_by(Contact.created_at.desc(), Contact.id.desc()).limit(
                    step.limit or MAX_RECORDS
                )
            )
        ).all()
        leads = defaultdict(list)
        for lead in await self.db.execute(
            self._leads()
            .where(Lead.contact_id.in_([row.id for row in rows]))
            .order_by(Lead.created_at)
        ):
            leads[lead.contact_id].append(str(lead.id))
        records = [
            {
                "type": "contact",
                "id": str(row.id),
                "label": clean(row.full_name),
                "detail": " · ".join(clean(part) for part in row[2:4] if part),
                "lead_id": leads[row.id][-1] if leads[row.id] else None,
            }
            for row in rows
        ]
        lines = [self.say.count("contacts", "contact_one", "no_contacts", total)]
        if total > len(records):
            lines[0] += " " + self.say("showing", n=len(records))
        return Found(lines, records, filters, total)

    # Deals

    async def find_deals(self, step: Step) -> Found:
        filters: list[str] = []
        deals = lost_reports.projection(self.user)
        c = deals.c
        stmt = self._by_owner(select(deals), step, c.owner_id, filters)
        stmt = await self._by_name(
            stmt, step, [c.title, c.customer, c.company], c.owner_id, filters
        )
        if step.deal_status:
            stmt = stmt.where(c.status == step.deal_status)
            filters.append(self._label("status", step.deal_status.capitalize()))
        if step.stage:
            stage = await self.db.scalar(
                select(PipelineStage.name)
                .where(PipelineStage.name.istartswith(step.stage))
                .order_by(PipelineStage.position)
                .limit(1)
            )
            stmt = stmt.where(c.stage == stage)
            filters.append(self._label("stage", stage or step.stage.capitalize()))
        stmt = self._amounts(stmt, step, c.amount, c.currency, filters)

        about = step.period_on or ("closed" if step.deal_status in ("won", "lost") else "created")
        if about == "expected_close":
            # A plain date. Look at the whole period, because these days are in the future.
            days = self._whole_period(step)
            if days:
                stmt = stmt.where(c.expected_close_date.between(*days))
                filters.append(self._label("expected_close", f"{day(days[0])} - {day(days[1])}"))
        else:
            stmt = self._dates(stmt, step, c.closed_at if about == "closed" else c.created_at)
            filters.append(self._dates_label(step, "closed_on" if about == "closed" else "created"))

        totals: dict[str, Decimal] = {}
        counts: Counter[str] = Counter()
        missing = 0
        for status, currency, number, with_amount, amount in await self.db.execute(
            stmt.with_only_columns(
                c.status, c.currency, func.count(), func.count(c.amount), func.sum(c.amount)
            ).group_by(c.status, c.currency)
        ):
            counts[status] += number
            missing += number - with_amount
            if amount is not None:
                totals[currency] = totals.get(currency, Decimal(0)) + amount
        total = sum(counts.values())

        order = {
            "highest_amount": c.amount.desc().nulls_last(),
            "lowest_amount": c.amount.asc().nulls_last(),
            "oldest": c.created_at.asc(),
        }.get(step.sort or "", func.coalesce(c.closed_at, c.created_at).desc())
        limit = step.limit or MAX_RECORDS
        rows = (await self.db.execute(stmt.order_by(order, c.id.desc()).limit(limit))).all()
        records = [self._deal_record(row) for row in rows]
        lines = self._headline(step, total, records, "deals", "deal_one", "no_deals")
        if total > 1 and step.limit != 1:
            lines.append(self.say("total_value", v=money_totals(totals)))
            if missing:
                lines.append(self.say("no_amount", n=missing))
            if step.deal_status is None and len(counts) > 1:
                parts = [f"{s.capitalize()} {counts[s]}" for s in ("open", "won", "lost")]
                lines.append(self.say("by_status", v=", ".join(parts)))
        elif total == 1:
            lines += self._deal_facts(rows[0])
        return Found(lines, records, filters, total)

    def _whole_period(self, step: Step) -> tuple[date, date] | None:
        days = period_range(step, self.today)
        if days is None:
            return None
        start, end = days
        if step.period == "this_week":
            end = start + timedelta(days=6)
        elif step.period in ("this_month", "month"):
            if step.period == "month" and (step.month or 0) > self.today.month:
                start = start.replace(year=self.today.year)
            end = (start + timedelta(days=32)).replace(day=1) - timedelta(days=1)
        elif step.period == "this_year":
            end = start.replace(month=12, day=31)
        return start, end

    def _deal_record(self, row: Any) -> dict[str, Any]:
        parts = [clean(row.customer), row.stage, money(row.amount, row.currency)]
        if row.status == "lost":
            parts.append(clean(row.reason))
        owner = None
        if self.user.role != UserRole.SALES_REP:
            owner = clean(row.owner) or self.say("unassigned")
            parts.append(owner)
        return {
            "type": "deal",
            "id": str(row.id),
            "label": clean(row.title),
            "detail": " · ".join(part for part in parts if part),
            "lead_id": str(row.lead_id) if row.lead_id else None,
            "customer": clean(row.customer) or None,
            "owner": owner,
            "stage": row.stage or None,
            "amount": money(row.amount, row.currency),
        }

    def _deal_facts(self, row: Any) -> list[str]:
        facts = [
            ("stage", row.stage),
            ("amount", money(row.amount, row.currency) or self.say("not_set")),
            ("expected_close", row.expected_close_date and day(row.expected_close_date)),
            ("closed_on", row.closed_at and day(row.closed_at.astimezone(DHAKA).date())),
            ("reason", clean(row.reason)),
            ("competitor", clean(row.lost_competitor)),
        ]
        return [f"- {self._label(key, value)}" for key, value in facts if value]

    # Activities

    async def find_activities(self, step: Step) -> Found:
        filters: list[str] = []
        # The customer and lead are joined with their own rules, so a logged entry about a record
        # that now belongs to someone else does not show that record's name.
        rules = [
            [clause] if (clause := visibility_clause(model, self.user)) is not None else []
            for model in (Lead, Contact)
        ]
        stmt = (
            activity_service._activity_visibility_stmt(self.user)
            .outerjoin(Lead, and_(Lead.id == Activity.lead_id, *rules[0]))
            .outerjoin(Contact, and_(Contact.id == Activity.contact_id, *rules[1]))
        )
        stmt = self._by_owner(stmt, step, Activity.created_by, filters)
        stmt = await self._by_name(
            stmt, step, [Contact.full_name, Lead.title], Activity.created_by, filters
        )
        if step.activity_type:
            stmt = stmt.where(Activity.type == step.activity_type)
            kind = step.activity_type
            filters.append(self._label("type", ACTIVITY_NAMES.get(kind, kind.capitalize())))
        stmt = self._dates(stmt, step, Activity.occurred_at)
        filters.append(self._dates_label(step))
        total = await self._count(stmt, Activity.id)
        order = Activity.occurred_at.asc() if step.sort == "oldest" else Activity.occurred_at.desc()
        rows = (
            await self.db.execute(
                stmt.add_columns(Lead.id, Lead.title, Contact.full_name)
                .order_by(order, Activity.id.desc())
                .limit(step.limit or 5)
            )
        ).all()
        lines = [self.say.count("activities", "activity_one", "no_activities", total)]
        if total > len(rows):
            lines[0] += " " + self.say("showing", n=len(rows))
        records = []
        for activity, lead_id, title, customer in rows:
            about = clean(customer) or clean(title)
            text = self._activity_line(activity)
            lines.append(f"- {about}, {text}" if about else f"- {text}")
            if lead_id and not any(record["id"] == str(lead_id) for record in records):
                records.append(
                    {
                        "type": "lead",
                        "id": str(lead_id),
                        "label": clean(title),
                        "detail": clean(customer),
                        "lead_id": str(lead_id),
                    }
                )
        return Found(lines, records, filters, total)

    # Performance

    async def performance(self, step: Step) -> Found:
        filters: list[str] = []
        leads = scope_to_user(select(Lead.id), Lead, self.user)
        deals = lost_reports.projection(self.user)
        c = deals.c
        won_lost = select(deals)
        names = [name for name in (step.name, step.name_latin) if name]
        if names:
            members = await self._team_member(names)
            if not members:
                raise NameMissing
            ids = [member.id for member in members]
            leads = leads.where(Lead.owner_id.in_(ids))
            won_lost = won_lost.where(c.owner_id.in_(ids))
            filters.append(self._label("owner", ", ".join(clean(m.full_name) for m in members)))
        elif step.owner == "me" and step.group_by not in ("rep", "team"):
            # "My sales reps" compares people, so it cannot mean only the user's own records.
            leads = leads.where(Lead.owner_id == self.user.id)
            won_lost = won_lost.where(c.owner_id == self.user.id)
            filters.append(self._label("owner", self.say("me")))
        leads = self._dates(leads, step, Lead.created_at)
        closed = self._dates(won_lost, step, c.closed_at).where(c.status != "open")
        filters.append(self._dates_label(step))
        if step.group_by:
            return await self._ranking(step, leads, closed, c, filters)

        status_rows = await self.db.execute(
            leads.with_only_columns(Lead.status, func.count()).group_by(Lead.status)
        )
        by_status: dict[str, int] = {row[0]: row[1] for row in status_rows}
        total = sum(by_status.values())
        converted = by_status.get("converted", 0)
        conversion = self.say("conversion", v=self._percent(converted, total), a=converted, b=total)
        open_now = won_lost.where(c.status == "open")
        money_by: dict[str, tuple[int, dict[str, Decimal]]] = {}
        for key, stmt in (
            ("open", open_now),
            ("won", closed.where(c.status == "won")),
            ("lost", closed.where(c.status == "lost")),
        ):
            rows = await self.db.execute(
                stmt.with_only_columns(c.currency, func.count(), func.sum(c.amount)).group_by(
                    c.currency
                )
            )
            number, amounts = 0, {}
            for currency, count, amount in rows:
                number += count
                if amount is not None:
                    amounts[currency] = amount
            money_by[key] = (number, amounts)
        statuses = ", ".join(
            f"{name.capitalize()} {by_status[name]}"
            for name in (*ACTIVE, "unqualified", "converted")
            if by_status.get(name)
        )
        heading = self.say("overview")
        if names:
            heading += ": " + ", ".join(clean(member.full_name) for member in members)
        lines = [heading, f"- {self.say('leads_line', n=total, v=statuses or 0)}"]
        lines.append(f"- {conversion}")
        for key in ("open", "won", "lost"):
            number, amounts = money_by[key]
            lines.append(f"- {self.say(f'{key}_line', n=number, v=money_totals(amounts))}")
        won, lost = money_by["won"][0], money_by["lost"][0]
        if won + lost:
            lines.append(f"- {self.say('win_rate', v=self._percent(won, won + lost))}")
        lines += await self._insights(leads, closed, c)
        return Found(lines, [], filters, total)

    @staticmethod
    def _percent(part: int, whole: int) -> str:
        return f"{round(100 * part / whole, 1) if whole else 0.0}%"

    async def _insights(self, leads: Select[Any], closed: Select[Any], c: Any) -> list[str]:
        lines = []
        top = (
            await self.db.execute(
                leads.join(LeadSource, LeadSource.id == Lead.source_id)
                .with_only_columns(LeadSource.label, func.count(), maintain_column_froms=True)
                .group_by(LeadSource.label)
                .order_by(func.count().desc(), LeadSource.label)
                .limit(1)
            )
        ).first()
        if top:
            lines.append(f"- {self.say('insight_source', name=top[0], n=top[1])}")
        waiting = await self._count(
            leads.where(
                Lead.status.in_(ACTIVE),
                LAST_CONTACT < self.now - timedelta(days=DEFAULT_NO_CONTACT_DAYS),
            ),
            Lead.id,
        )
        if waiting:
            lines.append(f"- {self.say('insight_waiting', n=waiting)}")
        reason = (
            await self.db.execute(
                closed.where(c.status == "lost")
                .with_only_columns(c.reason, func.count())
                .group_by(c.reason)
                .order_by(func.count().desc(), c.reason)
                .limit(1)
            )
        ).first()
        if reason:
            lines.append(f"- {self.say('insight_reason', name=clean(reason[0]), n=reason[1])}")
        return lines

    async def _ranking(
        self, step: Step, leads: Select[Any], closed: Select[Any], c: Any, filters: list[str]
    ) -> Found:
        group = step.group_by or "rep"
        column, join = {
            "rep": (User.full_name, (User, User.id == Lead.owner_id)),
            "team": (Team.name, (Team, Team.id == Lead.team_id)),
            "source": (LeadSource.label, (LeadSource, LeadSource.id == Lead.source_id)),
            "status": (Lead.status, None),
        }[group]
        # People and teams are grouped by id, so two reps with the same name stay separate.
        key = {"rep": Lead.owner_id, "team": Lead.team_id}.get(group, column)
        stmt = leads.outerjoin(*join) if join else leads
        groups: dict[Any, dict[str, Any]] = defaultdict(
            lambda: {"name": None, "leads": 0, "converted": 0, "won": 0, "amounts": {}}
        )
        for value, name, number, converted in await self.db.execute(
            stmt.with_only_columns(
                key,
                column,
                func.count(),
                func.count().filter(Lead.status == "converted"),
                maintain_column_froms=True,
            ).group_by(key, column)
        ):
            groups[value].update(name=name, leads=number, converted=converted)
        if group != "status":
            deal_key, deal_name = {
                "rep": (c.owner_id, c.owner),
                "team": (c.team_id, c.team),
                "source": (c.source, c.source),
            }[group]
            for value, name, currency, number, amount in await self.db.execute(
                closed.where(c.status == "won")
                .with_only_columns(
                    deal_key, deal_name, c.currency, func.count(), func.sum(c.amount)
                )
                .group_by(deal_key, deal_name, c.currency)
            ):
                groups[value]["name"] = name
                groups[value]["won"] += number
                if amount is not None:
                    groups[value]["amounts"][currency] = amount
        if not groups:
            return Found([self.say("no_leads")], [], filters, 0)

        def rank(item: dict[str, Any]) -> tuple[Any, ...]:
            if group in ("rep", "team"):
                won = item["amounts"].get("BDT", Decimal(0))
                return (-won, -item["converted"], -item["leads"], item["name"] or "~")
            return (-item["leads"], -item["converted"], item["name"] or "~")

        ordered = sorted(groups.values(), key=rank)
        lines = [self.say(f"ranked_{group}")]
        missing = self.say("unassigned" if group in ("rep", "team") else "not_set")
        for item in ordered[:MAX_RECORDS]:
            name = clean(item["name"]) or missing
            if group == "status":
                lines.append(f"- {name.capitalize()}: {item['leads']}")
                continue
            line = self.say(
                "row",
                name=name,
                n=self.say("n_leads_one" if item["leads"] == 1 else "n_leads", n=item["leads"]),
                a=item["converted"],
                v=self._percent(item["converted"], item["leads"]),
            )
            if item["won"]:
                line += self.say("row_won", n=item["won"], v=money_totals(item["amounts"]))
            lines.append(f"- {line}")
        if group in ("rep", "team") and self.user.role == UserRole.SALES_REP:
            lines.append(self.say("only_yours"))
        return Found(lines, [], filters, len(groups))

    # Lost deals

    async def lost_deals(self, step: Step) -> Found:
        days = period_range(step, self.today)
        options = ReportFilters(start=days[0], end=days[1]) if days else ReportFilters()
        if step.owner == "me":
            options.owner = [str(self.user.id)]
        names = [name for name in (step.name, step.name_latin) if name]
        filters = []
        if names:
            members = await self._team_member(names)
            if not members:
                raise NameMissing
            options.owner = [str(member.id) for member in members]
            filters.append(self._label("owner", ", ".join(clean(m.full_name) for m in members)))
        filters.append(self._dates_label(step, "closed_on"))
        report = await lost_reports.aggregate(self.db, self.user, options)
        total = report["summary"]["count"]
        if not total:
            return Found([self.say("no_deals")], [], filters, 0)
        lines = [self.say("losses", n=total)]
        lines += [f"- {clean(g['name'])}: {g['count']}" for g in report["groups"]["reason"]]
        lines.append(self.say("total_value", v=money_totals(dict(report["summary"]["amounts"]))))
        rivals = [g for g in report["groups"].get("competitor", []) if g["key"] != "unknown"]
        if rivals:
            # The report groups competitors in lower case. Show them as they were typed.
            c = lost_reports.projection(self.user).c
            typed = {
                row[0]: row[1]
                for row in await self.db.execute(
                    select(c.competitor, func.max(c.lost_competitor))
                    .where(c.competitor.in_([g["key"] for g in rivals]))
                    .group_by(c.competitor)
                )
            }
            lines.append(self.say("competitors"))
            lines += [f"- {clean(typed[g['key']])}: {g['count']}" for g in rivals[:5]]
        page = await lost_reports.page(self.db, self.user, options.model_copy(update={"limit": 5}))
        records = [self._deal_record(_Row(item)) for item in page["items"]]
        return Found(lines, records, filters, total)


class _Row:
    """Attribute access for the dictionaries that `lost_reports.page` returns."""

    def __init__(self, values: dict[str, Any]) -> None:
        self.__dict__.update(values)
