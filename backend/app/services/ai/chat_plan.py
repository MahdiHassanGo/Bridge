"""Contract between the CRM assistant and whatever reads the question.

A planner turns a question into a `Plan`: up to three read-only lookups with checked arguments.
It never sees CRM records, never writes SQL and has no field for the user or their role, so it
cannot widen what the signed-in user may see. `crm_lookups` runs the plan.

Gemini reads the question when GEMINI_API_KEY is set. The built-in rules do it otherwise, and take
over whenever Gemini cannot answer.
"""

import logging
from dataclasses import dataclass, field
from typing import Literal, Protocol

from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.core.config import get_settings
from app.services.ai.lead_extraction import (
    Engine,
    ExtractorUnavailable,
    FallbackReason,
    gemini_enabled,
    openrouter_enabled,
)

logger = logging.getLogger(__name__)

AnswerLanguage = Literal["en", "bn", "banglish"]
Lookup = Literal[
    "find_leads",
    "customer",
    "find_contacts",
    "find_deals",
    "find_activities",
    "performance",
    "lost_deals",
    "not_available",
    "change_request",
    "help",
    "thanks",
]
LeadStatusName = Literal["new", "contacted", "qualified", "unqualified", "converted"]
SourceCode = Literal[
    "whatsapp", "messenger", "facebook", "phone_call", "referral", "walk_in", "website", "other"
]
Feature = Literal["lead_scores", "follow_ups", "quotations", "todays_plan", "notifications"]
Period = Literal[
    "today",
    "yesterday",
    "this_week",
    "last_week",
    "this_month",
    "last_month",
    "this_year",
    "last_days",
    "month",
    "range",
]
MAX_RECORDS = 10


class Step(BaseModel):
    """One lookup. Fields a lookup does not use are ignored."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    lookup: Lookup
    # Words naming a customer, company, lead, deal or team member, copied from the question.
    name: str | None = Field(default=None, max_length=120)
    # The same name in English letters when it was typed in Bangla.
    name_latin: str | None = Field(default=None, max_length=120)
    # "The second one": position in the previous answer.
    record_number: int | None = Field(default=None, ge=1, le=MAX_RECORDS)
    owner: Literal["me", "unassigned"] | None = None
    lead_statuses: list[LeadStatusName] = Field(default_factory=list, max_length=5)
    source: SourceCode | None = None
    deal_status: Literal["open", "won", "lost"] | None = None
    stage: Literal["new", "contacted", "qualified", "proposal", "negotiation"] | None = None
    activity_type: (
        Literal["call", "meeting", "email", "sms", "whatsapp", "messenger", "note"] | None
    ) = None
    period: Period | None = None
    period_days: int | None = Field(default=None, ge=1, le=366)
    month: int | None = Field(default=None, ge=1, le=12)
    # First and last day of period "range", as YYYY-MM-DD. Bridge reads them from the question.
    date_from: str | None = Field(default=None, pattern=r"^20\d{2}-\d{2}-\d{2}$")
    date_to: str | None = Field(default=None, pattern=r"^20\d{2}-\d{2}-\d{2}$")
    # Which date of a deal the period is about. Empty picks the usual one for its status.
    period_on: Literal["created", "closed", "expected_close"] | None = None
    # Words such as "50 lakh". Python turns them into numbers.
    min_amount: str | None = Field(default=None, max_length=60)
    max_amount: str | None = Field(default=None, max_length=60)
    no_contact_days: int | None = Field(default=None, ge=1, le=366)
    group_by: Literal["rep", "source", "status", "team"] | None = None
    sort: Literal["newest", "oldest", "highest_amount", "lowest_amount"] | None = None
    limit: int | None = Field(default=None, ge=1, le=MAX_RECORDS)
    focus: (
        Literal["phone", "email", "budget", "status", "requirement", "last_contact", "owner"] | None
    ) = None
    feature: Feature | None = None


class Plan(BaseModel):
    """What a planner must return. Anything else is rejected."""

    model_config = ConfigDict(extra="forbid")

    language: AnswerLanguage
    steps: list[Step] = Field(min_length=1, max_length=3)
    # Words of the question that no field can express. The answer tells the user about them.
    not_covered: str | None = Field(default=None, max_length=200)


@dataclass(frozen=True)
class ChatContext:
    """What a follow-up question may build on. It holds no CRM records, only their number."""

    questions: list[str] = field(default_factory=list)
    last_step: Step | None = None
    record_count: int = 0
    # The last answer was "several customers match, which one do you mean?".
    asked_which: bool = False
    # The language of the last answer. "2" alone does not say which language to answer in.
    language: AnswerLanguage | None = None


class QuestionPlanner(Protocol):
    async def plan(self, question: str, context: ChatContext) -> Plan: ...


@dataclass(frozen=True)
class QuestionReading:
    plan: Plan
    engine: Engine
    # Why Gemini was switched on but did not read this question.
    fallback_reason: FallbackReason | None = None


def get_gemini_planner() -> QuestionPlanner:
    from app.services.ai.gemini_planner import GeminiPlanner

    settings = get_settings()
    return GeminiPlanner(settings.GEMINI_API_KEY, settings.GEMINI_MODEL)


def get_openrouter_planner() -> QuestionPlanner:
    from app.services.ai.openrouter import OpenRouterPlanner

    settings = get_settings()
    return OpenRouterPlanner(settings.OPENROUTER_API_KEY, settings.OPENROUTER_MODEL)


def get_rule_planner() -> QuestionPlanner:
    from app.services.ai.rule_planner import RulePlanner

    return RulePlanner()


async def ask_planner(planner: QuestionPlanner, question: str, context: ChatContext) -> Plan | None:
    """A bad answer is retried once, then None means the caller needs another planner."""
    for attempt in (1, 2):
        try:
            return await planner.plan(question, context)
        except ExtractorUnavailable:
            raise
        except ValidationError as exc:
            # Only our own field names are logged. The message can hold words of the question.
            fields = sorted({str(error["loc"][-1])[:40] for error in exc.errors() if error["loc"]})
            logger.warning("Plan attempt %s returned invalid fields: %s", attempt, fields)
        except Exception as exc:  # noqa: BLE001 - the rules must still get their turn
            logger.warning("Plan attempt %s failed: %s", attempt, type(exc).__name__)
    return None


def ask_which_again(plan: Plan, question: str, context: ChatContext) -> Plan:
    """After "which one do you mean?", only a clear pick such as "the second one" chooses.

    "His budget?" still fits every customer that matched, so the same name is looked up again
    and the user is asked again. Picking the first one would answer for the wrong person.
    """
    from app.services.ai.rule_planner import picked_number

    previous = context.last_step
    if not (context.asked_which and previous and previous.name) or picked_number(question):
        return plan
    for step in plan.steps:
        if step.lookup == "customer" and step.record_number and not step.name:
            step.record_number = None
            step.name, step.name_latin = previous.name, previous.name_latin
    return plan


async def read_question(question: str, context: ChatContext) -> QuestionReading:
    reading = await _read_question(question, context)
    ask_which_again(reading.plan, question, context)
    return reading


async def _read_question(question: str, context: ChatContext) -> QuestionReading:
    from app.services.ai.rule_planner import is_bare_pick

    reason: FallbackReason | None = None
    if context.asked_which and is_bare_pick(question):
        # "2" answers our own question. It needs no reading by Gemini.
        return QuestionReading(await get_rule_planner().plan(question, context), "rules")
    if gemini_enabled():
        try:
            plan = await ask_planner(get_gemini_planner(), question, context)
        except ExtractorUnavailable as exc:
            reason = exc.reason
        else:
            if plan is not None:
                return QuestionReading(plan, "gemini")
            reason = "invalid_answer"
        logger.warning("Gemini did not read the question (%s). Trying fallback.", reason)
    if openrouter_enabled():
        try:
            plan = await ask_planner(get_openrouter_planner(), question, context)
        except ExtractorUnavailable as exc:
            reason = exc.reason
        else:
            if plan is not None:
                # shortcut: DB CHECK constrains engine to ('rules','gemini'); keep compatible.
                return QuestionReading(plan, "gemini")
            reason = "invalid_answer"
        logger.warning(
            "OpenRouter did not read the question (%s). Using the built-in rules.", reason
        )
    return QuestionReading(await get_rule_planner().plan(question, context), "rules", reason)
