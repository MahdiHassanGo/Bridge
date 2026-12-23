"""CRM assistant: reading questions. Gemini is always mocked; nothing reaches Google."""

import json
import re
from collections.abc import Callable
from datetime import date
from decimal import Decimal
from typing import Any

import httpx
import pytest
from pydantic import SecretStr, ValidationError

from app.core.config import get_settings
from app.services.ai import chat_plan
from app.services.ai.answer_text import TEXT, Words, group_digits, money_totals
from app.services.ai.chat_plan import ChatContext, Plan, Step, read_question
from app.services.ai.crm_lookups import period_range
from app.services.ai.gemini_planner import SCHEMA, GeminiPlanner
from app.services.ai.name_match import base_form, sound
from app.services.ai.next_questions import QUESTIONS, next_question_keys, next_questions
from app.services.ai.rule_planner import (
    picked_number,
    plan_question,
    question_language,
    typed_days,
)

KEY = "fake-key-for-tests"
NO_CONTEXT = ChatContext()


def step_of(question: str, context: ChatContext = NO_CONTEXT) -> Step:
    plan = plan_question(question, context)
    assert len(plan.steps) == 1
    return plan.steps[0]


@pytest.mark.parametrize(
    ("question", "language"),
    [
        ("How many leads do we have?", "en"),
        ("amar koyta lead ache?", "banglish"),
        ("আমার কয়টা লিড আছে?", "bn"),
        ("rahim er phone number koto", "banglish"),
    ],
)
def test_language(question: str, language: str) -> None:
    assert question_language(question) == language


@pytest.mark.parametrize(
    ("question", "expected"),
    [
        ("Show my new leads", {"lookup": "find_leads", "owner": "me", "lead_statuses": ["new"]}),
        ("ei mashe koyta notun lead asche?", {"lookup": "find_leads", "period": "this_month"}),
        ("50 lakh er beshi budget er lead", {"lookup": "find_leads", "min_amount": "50 lakh"}),
        ("হোয়াটসঅ্যাপ থেকে কয়টা লিড এসেছে?", {"lookup": "find_leads", "source": "whatsapp"}),
        ("Which leads have had no contact for 7 days?", {"no_contact_days": 7}),
        ("কার কার সাথে অনেকদিন যোগাযোগ হয়নি?", {"lookup": "find_leads", "no_contact_days": 7}),
        (
            "What is Rahim's phone number?",
            {"lookup": "customer", "name": "Rahim", "focus": "phone"},
        ),
        ("করিম শেখের ফোন নম্বর কত?", {"lookup": "customer", "name": "করিম শেখ"}),
        ("How many deals did we lose this month?", {"deal_status": "lost"}),
        ("deal hariye jawar main karon ki?", {"lookup": "lost_deals"}),
        ("কোন সেলস রেপ সবচেয়ে ভালো করছে?", {"lookup": "performance", "group_by": "rep"}),
        ("october e koto gulo lead dhukse", {"period": "month", "month": 10}),
        ("Which of my leads are hot?", {"lookup": "not_available", "feature": "lead_scores"}),
        ("কোটেশন বানিয়ে দাও", {"lookup": "not_available", "feature": "quotations"}),
        ("aj ke ke follow up korte hobe?", {"feature": "follow_ups"}),
        ("Delete the Banani lead", {"lookup": "change_request"}),
        ("rahim er lead ta converted kore dao", {"lookup": "change_request"}),
        ("আজকের আবহাওয়া কেমন?", {"lookup": "help"}),
        ("hello", {"lookup": "help"}),
    ],
)
def test_rule_plans(question: str, expected: dict[str, Any]) -> None:
    found = step_of(question).model_dump()
    assert {key: found[key] for key in expected} == expected


def test_a_follow_up_points_at_the_previous_answer() -> None:
    context = ChatContext(["rahim er details dao"], Step(lookup="customer", name="rahim"), 1)
    assert step_of("tar budget koto?", context).model_dump(exclude_defaults=True) == {
        "lookup": "customer",
        "record_number": 1,
        "focus": "budget",
    }
    second = ChatContext(["show my leads"], Step(lookup="find_leads", owner="me"), 5)
    assert step_of("the second one", second).record_number == 2
    refined = step_of("And how many of those are qualified?", second)
    assert (refined.lookup, refined.owner, refined.lead_statuses) == (
        "find_leads",
        "me",
        ["qualified"],
    )


WHICH = ChatContext(
    ["What is Rahim Uddin's phone number?"],
    Step(lookup="customer", name="Rahim Uddin", focus="phone"),
    2,
    asked_which=True,
)


@pytest.mark.parametrize(
    ("question", "number"),
    [
        ("2", 2),
        ("২", 2),
        ("2 number ta", 2),
        ("number 1", 1),
        ("the second one", 2),
        ("ditiyo ta", 2),
        ("প্রথমটা", 1),
        ("tar budget koto?", None),
        ("What is his budget?", None),
        ("2 lakh er beshi lead", None),
    ],
)
def test_only_a_clear_pick_chooses_from_a_list(question: str, number: int | None) -> None:
    assert picked_number(question) == number


def test_a_bare_number_picks_only_after_which_one() -> None:
    assert step_of("2", WHICH).model_dump(exclude_defaults=True) == {
        "lookup": "customer",
        "record_number": 2,
    }
    # Without the open question, or outside the list, a number alone means nothing.
    listed = ChatContext(["show my leads"], Step(lookup="find_leads", owner="me"), 5)
    assert step_of("2", listed).record_number is None
    assert step_of("5", WHICH).record_number is None


@pytest.mark.parametrize("question", ["tar budget koto?", "What is his email?", "তার বাজেট কত?"])
async def test_his_after_which_one_asks_again_and_does_not_take_the_first(question: str) -> None:
    step = (await read_question(question, WHICH)).plan.steps[0]
    assert (step.lookup, step.name, step.record_number) == ("customer", "Rahim Uddin", None)
    # With one customer in the previous answer, "his" is that customer.
    one = ChatContext(["rahim er details dao"], Step(lookup="customer", name="rahim"), 1)
    assert (await read_question(question, one)).plan.steps[0].record_number == 1


async def test_gemini_cannot_take_the_first_one_after_which_one(gemini: Any) -> None:
    plan = {"language": "banglish", "not_covered": None}
    his = {"lookup": "customer", "record_number": 1, "focus": "budget"}
    requests = gemini(reply({**plan, "steps": [his]}), reply({**plan, "steps": [his]}))
    asked = (await read_question("tar budget koto?", WHICH)).plan.steps[0]
    assert (asked.name, asked.record_number, asked.focus) == ("Rahim Uddin", None, "budget")
    # A clear pick is kept, and a bare number is not sent to Google at all.
    picked = await read_question("ditiyo jon er budget koto?", WHICH)
    assert (picked.engine, picked.plan.steps[0].record_number) == ("gemini", 1)
    bare = await read_question("2", WHICH)
    assert (bare.engine, bare.plan.steps[0].record_number, len(requests)) == ("rules", 2, 2)


def test_a_bare_pick_answers_in_the_language_of_the_chat() -> None:
    banglish = ChatContext(WHICH.questions, WHICH.last_step, 2, True, "banglish")
    assert plan_question("2", banglish).language == "banglish"
    assert plan_question("2", WHICH).language == "en"


ONE_CUSTOMER = ChatContext(["rahim er phone"], Step(lookup="customer", name="rahim"), 1)
NEXT_PLANS = {
    "top_budget": {"lookup": "find_leads", "sort": "highest_amount", "limit": 1},
    "no_contact": {"lookup": "find_leads", "no_contact_days": 7},
    "new_this_month": {"lookup": "find_leads", "period": "this_month"},
    "my_leads": {"lookup": "find_leads", "owner": "me"},
    "open_deals": {"lookup": "find_deals", "deal_status": "open"},
    "lost_this_month": {"lookup": "find_deals", "deal_status": "lost", "period": "this_month"},
    "why_lost": {"lookup": "lost_deals"},
    "by_source": {"lookup": "performance", "group_by": "source"},
    "my_calls": {"lookup": "find_activities", "activity_type": "call", "period": "this_week"},
    "their_last_contact": {"lookup": "customer", "record_number": 1, "focus": "last_contact"},
    "their_budget": {"lookup": "customer", "record_number": 1, "focus": "budget"},
    "their_phone": {"lookup": "customer", "record_number": 1, "focus": "phone"},
    "their_status": {"lookup": "customer", "record_number": 1, "focus": "status"},
}


@pytest.mark.parametrize("key", sorted(QUESTIONS))
def test_every_next_question_is_read_correctly_without_gemini(key: str) -> None:
    context = ONE_CUSTOMER if key.startswith("their_") else NO_CONTEXT
    for language, text in zip(("en", "bn", "banglish"), QUESTIONS[key].texts, strict=True):
        plan = plan_question(text, context)
        found = plan.steps[0].model_dump()
        assert plan.language == language, text
        assert {name: found[name] for name in NEXT_PLANS[key]} == NEXT_PLANS[key], text
        assert plan.not_covered is None, text
        # Asked again, it is not offered again.
        assert QUESTIONS[key].shown(plan.steps[0]), text


def test_next_questions_follow_the_answer() -> None:
    leads = Step(lookup="find_leads", owner="me")
    assert next_question_keys(leads, 6, False) == ["top_budget", "no_contact", "new_this_month"]
    stale = Step(lookup="find_leads", no_contact_days=7)
    assert next_question_keys(stale, 2, False) == ["top_budget", "new_this_month", "by_source"]
    phone = Step(lookup="customer", name="rahim", focus="phone")
    assert next_question_keys(phone, 1, False) == [
        "their_last_contact",
        "their_budget",
        "their_status",
    ]
    # While the user is choosing between customers, nothing else is offered.
    assert next_question_keys(phone, 2, True) == []
    # A full summary, a customer that was not found and a refusal start over.
    for step, total in (
        (Step(lookup="customer", name="rahim"), 1),
        (phone, 0),
        (Step(lookup="change_request"), None),
    ):
        assert next_question_keys(step, total, False)[0] == "my_leads"
    assert next_questions(leads, "bn", 6, False)[0] == "সবচেয়ে বেশি বাজেটের লিড কোনটা?"
    assert next_questions(leads, "unknown", 6, False)[0] == "Which lead has the highest budget?"
    assert next_questions(None, "en", None, False) == []


@pytest.mark.parametrize(
    ("question", "first", "last"),
    [
        ("How many leads came on 5 December 2026?", "2026-12-05", "2026-12-05"),
        ("Leads created between 1 December 2026 and 15 December 2026", "2026-12-01", "2026-12-15"),
        ("leads between 1 and 15 December 2026", "2026-12-01", "2026-12-15"),
        ("leads from 1/12/2026 to 15/12/2026", "2026-12-01", "2026-12-15"),
        ("leads from 15/12/2026 to 1/12/2026", "2026-12-01", "2026-12-15"),
        ("1 december 2026 theke 15 december 2026 porjonto koyta lead asche?", "2026-12-01",
         "2026-12-15"),
        ("১ ডিসেম্বর ২০২৬ থেকে ১৫ ডিসেম্বর ২০২৬ পর্যন্ত কয়টা লিড এসেছে?", "2026-12-01", "2026-12-15"),
        # Typed days win over a period named in the same question.
        ("leads from 1/12/2026 to 15/12/2026 this month", "2026-12-01", "2026-12-15"),
    ],
)  # fmt: skip
def test_typed_days_become_an_exact_range(question: str, first: str, last: str) -> None:
    plan = plan_question(question, NO_CONTEXT)
    step = plan.steps[0]
    assert (step.lookup, step.period, step.date_from, step.date_to) == (
        "find_leads", "range", first, last,
    )  # fmt: skip
    assert (step.name, plan.not_covered) == (None, None)


def test_a_day_without_a_year_is_the_one_closest_to_today() -> None:
    today = date(2026, 12, 21)
    assert typed_days("leads on 1 December", today)[:2] == (date(2026, 12, 1), date(2026, 12, 1))
    assert typed_days("closing on 5 January", today)[:2] == (date(2027, 1, 5), date(2027, 1, 5))
    assert typed_days("leads on 20 December", date(2027, 1, 3))[0] == date(2026, 12, 20)
    # "By" a day is every day from today to that day.
    assert typed_days("deals closing by 5 January", today)[:2] == (today, date(2027, 1, 5))
    assert typed_days("leads tomorrow or on Monday", today) is None


def test_a_day_that_is_not_typed_as_a_date_is_reported_as_not_used() -> None:
    plan = plan_question("How many leads came tomorrow?", NO_CONTEXT)
    assert plan.not_covered == "tomorrow"
    assert plan.steps[0].period is None


def test_a_range_becomes_real_days() -> None:
    today = date(2026, 12, 21)
    step = Step(lookup="find_leads", period="range", date_from="2026-12-15", date_to="2026-12-01")
    assert period_range(step, today) == (date(2026, 12, 1), date(2026, 12, 15))
    assert period_range(Step(lookup="find_leads", period="range"), today) is None
    broken = Step(lookup="find_leads", period="range", date_from="2026-02-31", date_to="2026-03-01")
    assert period_range(broken, today) is None
    with pytest.raises(ValidationError):
        Step(lookup="find_leads", period="range", date_from="1 December")


def test_a_second_period_is_reported_and_never_read_as_a_name() -> None:
    plan = plan_question("Compare new leads this month with last month", NO_CONTEXT)
    step = plan.steps[0]
    assert (step.period, step.name, plan.not_covered) == ("this_month", None, "last month")


@pytest.mark.parametrize(
    ("question", "language"),
    [("thanks, that helps", "en"), ("Thank you", "en"), ("dhonnobad", "banglish"),
     ("ধন্যবাদ", "bn")],
)  # fmt: skip
def test_thanks_gets_a_short_reply(question: str, language: str) -> None:
    plan = plan_question(question, NO_CONTEXT)
    assert (plan.steps[0].lookup, plan.language) == ("thanks", language)
    assert Words(plan.language)("thanks") != Words(plan.language)("help")


@pytest.mark.parametrize(
    ("question", "lookup"),
    [("thanks, show my leads", "find_leads"), ("thanks what is Rahim's number", "customer"),
     ("Thank you Traders er phone number", "customer")],
)  # fmt: skip
def test_thanks_with_a_question_is_still_answered(question: str, lookup: str) -> None:
    assert step_of(question).lookup == lookup


def test_a_plan_cannot_name_a_user_or_an_unknown_lookup() -> None:
    with pytest.raises(ValidationError):
        Plan.model_validate(
            {"language": "en", "steps": [{"lookup": "find_leads", "user_id": "someone"}]}
        )
    with pytest.raises(ValidationError):
        Plan.model_validate({"language": "en", "steps": [{"lookup": "run_sql"}]})
    with pytest.raises(ValidationError):
        Plan.model_validate({"language": "en", "steps": [{"lookup": "help"}] * 4})


def test_names_match_across_scripts() -> None:
    assert sound("করিম") == sound("Karim") == sound("Korim")
    assert sound("সাদিয়া") == sound("Sadia")
    assert sound("ইসলাম") == sound("Islam")
    assert sound("Arif") != sound("Rafi")
    assert base_form("রহিমের") == "রহিম"


def test_money_is_grouped_and_never_mixed_across_currencies() -> None:
    assert group_digits(Decimal("8000000")) == "80,00,000"
    assert group_digits(Decimal("21800000.50")) == "2,18,00,000.50"
    assert money_totals({"BDT": Decimal(100), "USD": Decimal(5)}) == "BDT 100 + USD 5"
    assert money_totals({}) == "BDT 0"


def test_schema_has_every_field_required_and_nothing_extra() -> None:
    step = SCHEMA["properties"]["steps"]["items"]
    assert step["additionalProperties"] is False
    assert set(step["required"]) == set(Step.model_fields)
    assert "user" not in json.dumps(SCHEMA)


# Gemini

Handler = Callable[[httpx.Request], httpx.Response]


def reply(plan: Any, finish: str = "STOP") -> httpx.Response:
    text = plan if isinstance(plan, str) else json.dumps(plan)
    return httpx.Response(
        200,
        json={"candidates": [{"content": {"parts": [{"text": text}]}, "finishReason": finish}]},
    )


def gemini_plan(**step: Any) -> dict[str, Any]:
    return {"language": "en", "steps": [{"lookup": "find_leads", **step}], "not_covered": None}


@pytest.fixture
def gemini(monkeypatch: pytest.MonkeyPatch) -> Callable[..., list[httpx.Request]]:
    """Switch Gemini on with scripted answers. Returns the list of requests it received."""

    def switch_on(*answers: httpx.Response | Exception) -> list[httpx.Request]:
        queue, requests = list(answers), []

        def handle(request: httpx.Request) -> httpx.Response:
            requests.append(request)
            answer = queue.pop(0)
            if isinstance(answer, Exception):
                raise answer
            return answer

        monkeypatch.setattr(get_settings(), "GEMINI_API_KEY", SecretStr(KEY))
        monkeypatch.setattr(
            chat_plan,
            "get_gemini_planner",
            lambda: GeminiPlanner(SecretStr(KEY), "test-model", httpx.MockTransport(handle)),
        )
        return requests

    return switch_on


async def test_gemini_gets_the_question_only(gemini: Any) -> None:
    requests = gemini(reply(gemini_plan(name="Rahim")))
    context = ChatContext(["show my leads"], Step(lookup="find_leads", owner="me"), 4)
    reading = await read_question("What about Rahim?", context)

    assert (reading.engine, reading.fallback_reason) == ("gemini", None)
    assert reading.plan.steps[0].name == "Rahim"
    request = requests[0]
    assert request.headers["x-goog-api-key"] == KEY
    assert KEY not in str(request.url)
    sent = json.loads(json.loads(request.content)["contents"][0]["parts"][0]["text"])
    assert sent == {
        "question": "What about Rahim?",
        "earlier_questions": ["show my leads"],
        "previous_records": 4,
        "previous_lookup": {"lookup": "find_leads", "owner": "me"},
    }


@pytest.mark.parametrize(
    ("answers", "reason"),
    [
        ([httpx.Response(429)], "quota"),
        ([httpx.Response(503)], "unavailable"),
        ([httpx.ConnectTimeout("slow")], "unavailable"),
        ([reply("not json"), reply("{}")], "invalid_answer"),
        ([reply(gemini_plan(user_id="x")), reply(gemini_plan(), finish="MAX_TOKENS")],
         "invalid_answer"),
        # A name that the user never typed is refused, so an invented record is never looked up.
        ([reply(gemini_plan(name="Sohel Rana")), reply(gemini_plan(name="Sohel Rana"))],
         "invalid_answer"),
    ],
)  # fmt: skip
async def test_the_rules_answer_when_gemini_cannot(
    gemini: Any, answers: list[Any], reason: str, caplog: pytest.LogCaptureFixture
) -> None:
    gemini(*answers)
    reading = await read_question("How many leads do I have?", NO_CONTEXT)
    assert (reading.engine, reading.fallback_reason) == ("rules", reason)
    assert reading.plan.steps[0].lookup == "find_leads"
    assert "How many leads" not in caplog.text and KEY not in caplog.text


async def test_a_reference_to_a_record_that_was_not_listed_is_dropped(gemini: Any) -> None:
    gemini(reply(gemini_plan(record_number=3)))
    reading = await read_question("the third one", ChatContext(["x"], None, 2))
    assert reading.plan.steps[0].record_number is None


async def test_without_a_key_gemini_is_never_called(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(chat_plan, "get_gemini_planner", lambda: pytest.fail("called Gemini"))
    reading = await read_question("How many leads do I have?", NO_CONTEXT)
    assert (reading.engine, reading.fallback_reason) == ("rules", None)


async def test_gemini_cannot_guess_a_period_for_typed_days(gemini: Any) -> None:
    """Gemini once answered "between 1 and 15 December" with "the last 15 days"."""
    guess = gemini_plan(period="last_days", period_days=15)
    guess["not_covered"] = "between 1 December 2026 and 15 December 2026"
    gemini(reply(guess))
    question = "Leads created between 1 December 2026 and 15 December 2026"
    reading = await read_question(question, NO_CONTEXT)

    step = reading.plan.steps[0]
    assert reading.engine == "gemini"
    assert (step.period, step.period_days) == ("range", None)
    assert (step.date_from, step.date_to) == ("2026-12-01", "2026-12-15")
    assert reading.plan.not_covered is None


async def test_gemini_cannot_invent_the_days_of_a_range(gemini: Any) -> None:
    invented = gemini_plan(period="range", date_from="2026-01-01", date_to="2026-01-31")
    gemini(reply(invented), reply(invented))
    reading = await read_question("show my leads", NO_CONTEXT)

    assert (reading.engine, reading.fallback_reason) == ("rules", "invalid_answer")
    assert reading.plan.steps[0].period is None


async def test_a_follow_up_keeps_the_range_of_the_previous_answer(gemini: Any) -> None:
    gemini(
        reply(
            {**gemini_plan(period="range"), "steps": [{"lookup": "find_deals", "period": "range"}]}
        )
    )
    previous = Step(
        lookup="find_leads", period="range", date_from="2026-12-01", date_to="2026-12-15"
    )
    reading = await read_question("and deals?", ChatContext(["leads 1 to 15 dec"], previous, 3))

    step = reading.plan.steps[0]
    assert (step.lookup, step.date_from, step.date_to) == ("find_deals", "2026-12-01", "2026-12-15")


@pytest.mark.parametrize(
    "question",
    [
        "Show all my leads with status and budget",
        "leads with owner and phone",
        "amar lead gulo status soho dekhao",
        "show my leads with full details",
        "list my leads with their budgets",
    ],
)
def test_field_words_in_a_list_question_are_not_read_as_a_name(question: str) -> None:
    step = step_of(question)
    assert step.lookup == "find_leads"
    assert step.name is None


def test_a_field_word_after_a_name_still_asks_about_that_customer() -> None:
    step = step_of("What is the status and budget of Rahim's lead")
    assert (step.lookup, step.name) == ("customer", "Rahim")


def test_the_assistant_writes_every_number_in_one_set_of_digits() -> None:
    # Counts, amounts and dates from the CRM are in 0-9, so the fixed Bangla text is too.
    # Otherwise one answer reads "১টি লিড" and the next "6টি লিড".
    written = [text for texts in TEXT.values() for text in texts]
    written += [text for question in QUESTIONS.values() for text in question.texts]
    assert written
    for text in written:
        assert not re.search("[০-৯]", text), text
