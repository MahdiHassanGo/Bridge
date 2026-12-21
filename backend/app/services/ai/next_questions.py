"""Questions the user may want to ask next, shown as one-click chips under the latest answer.

They are fixed texts picked by the lookup that was just run. No model writes them, and the
built-in rules read every one of them correctly, so a chip also works when Gemini is off.
"""

from collections.abc import Callable
from dataclasses import dataclass
from typing import get_args

from app.services.ai.chat_plan import AnswerLanguage, Step

MAX_NEXT = 3
_LANGUAGES = get_args(AnswerLanguage)


def _never(step: Step) -> bool:
    return False


@dataclass(frozen=True)
class NextQuestion:
    # English, Bangla, Banglish.
    texts: tuple[str, str, str]
    # True when the answer above already shows this.
    shown: Callable[[Step], bool] = _never


QUESTIONS: dict[str, NextQuestion] = {
    "top_budget": NextQuestion(
        (
            "Which lead has the highest budget?",
            "সবচেয়ে বেশি বাজেটের লিড কোনটা?",
            "sobcheye beshi budget er lead konta?",
        ),
        lambda step: step.lookup == "find_leads" and step.sort == "highest_amount",
    ),
    "no_contact": NextQuestion(
        (
            "Which leads had no contact for 7 days?",
            "৭ দিন ধরে কোন লিডে যোগাযোগ হয়নি?",
            "7 din dhore kon lead e jogajog hoyni?",
        ),
        lambda step: step.no_contact_days is not None,
    ),
    "new_this_month": NextQuestion(
        (
            "How many new leads came this month?",
            "এই মাসে কয়টা নতুন লিড এসেছে?",
            "ei mashe koyta notun lead asche?",
        ),
        lambda step: step.lookup == "find_leads" and step.period == "this_month",
    ),
    "my_leads": NextQuestion(
        ("How many leads do I have?", "আমার কয়টা লিড আছে?", "amar koyta lead ache?"),
        lambda step: step.lookup == "find_leads" and step.owner == "me",
    ),
    "open_deals": NextQuestion(
        ("Which open deals do we have?", "কোন কোন ডিল ওপেন আছে?", "kon kon deal open ache?"),
        lambda step: step.lookup == "find_deals" and step.deal_status == "open",
    ),
    "lost_this_month": NextQuestion(
        (
            "Which deals were lost this month?",
            "এই মাসে কোন ডিল লস্ট হয়েছে?",
            "ei mashe kon deal lost hoyeche?",
        ),
        lambda step: step.lookup == "find_deals" and step.deal_status == "lost",
    ),
    "why_lost": NextQuestion(
        ("Why do we lose deals?", "ডিল হারানোর প্রধান কারণ কী?", "deal hariye jawar main karon ki?"),
        lambda step: step.lookup == "lost_deals",
    ),
    "by_source": NextQuestion(
        (
            "Which lead source brings the most leads?",
            "কোন সোর্স থেকে বেশি লিড আসে?",
            "kon source theke beshi lead ashe?",
        ),
        lambda step: step.lookup == "performance" and step.group_by == "source",
    ),
    "my_calls": NextQuestion(
        (
            "Show my calls this week",
            "এই সপ্তাহে আমার কলগুলো দেখাও",
            "ei soptahe amar call gulo dekhao",
        ),
        lambda step: step.lookup == "find_activities" and step.activity_type == "call",
    ),
    # About the one customer in the answer above.
    "their_last_contact": NextQuestion(
        (
            "When was the last contact with this customer?",
            "তার সাথে শেষ কবে কথা হয়েছে?",
            "tar sathe last kobe kotha hoyeche?",
        ),
        lambda step: step.focus == "last_contact",
    ),
    "their_budget": NextQuestion(
        ("What is this customer's budget?", "তার বাজেট কত?", "tar budget koto?"),
        lambda step: step.focus == "budget",
    ),
    "their_phone": NextQuestion(
        ("What is this customer's phone number?", "তার ফোন নম্বর কত?", "tar phone number koto?"),
        lambda step: step.focus == "phone",
    ),
    "their_status": NextQuestion(
        ("What is this customer's status?", "তার স্ট্যাটাস কী?", "tar status ki?"),
        lambda step: step.focus == "status",
    ),
}

_START = ("my_leads", "no_contact", "open_deals", "new_this_month")
_ONE_CUSTOMER = ("their_last_contact", "their_budget", "their_phone", "their_status")
_AFTER: dict[str, tuple[str, ...]] = {
    "find_leads": ("top_budget", "no_contact", "new_this_month", "by_source"),
    "find_contacts": ("my_leads", "no_contact", "open_deals"),
    "find_deals": ("lost_this_month", "why_lost", "open_deals", "by_source"),
    "find_activities": ("no_contact", "my_calls", "my_leads", "open_deals"),
    "performance": ("by_source", "open_deals", "why_lost", "no_contact"),
    "lost_deals": ("lost_this_month", "open_deals", "by_source"),
}


def next_question_keys(step: Step, total: int | None, asked_which: bool) -> list[str]:
    if asked_which:
        return []  # the user is choosing a customer first
    if step.lookup == "customer":
        # A full summary already shows these facts, so they are offered after one fact only.
        keys = _ONE_CUSTOMER if total == 1 and step.focus else _START
    else:
        keys = _AFTER.get(step.lookup, _START)
    return [key for key in keys if not QUESTIONS[key].shown(step)][:MAX_NEXT]


def next_questions(
    step: Step | None, language: str | None, total: int | None, asked_which: bool
) -> list[str]:
    if step is None:
        return []
    index = _LANGUAGES.index(language) if language in _LANGUAGES else 0
    return [QUESTIONS[key].texts[index] for key in next_question_keys(step, total, asked_which)]
