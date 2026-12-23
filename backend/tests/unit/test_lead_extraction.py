"""Chat-to-Lead: the local extractor, the accuracy target and handling of bad answers."""

import json
from datetime import date
from typing import Any

import pytest

from app.services.ai.lead_extraction import LeadExtraction, run_extraction
from app.services.ai.rule_extractor import RuleBasedLeadExtractor
from app.services.capture_fields import LOW_CONFIDENCE, NormalizedCapture, normalize_extraction
from app.services.capture_service import suggest_title
from scripts.chat_to_lead_accuracy import FIXTURES, score

SUNDAY = date(2026, 12, 20)


async def read(text: str, own_name: str | None = None) -> NormalizedCapture:
    extraction = await RuleBasedLeadExtractor().extract(text, today=SUNDAY, own_name=own_name)
    return normalize_extraction(extraction, SUNDAY)


async def test_example_from_the_feature_spec() -> None:
    found = await read(
        "vai 3 bed er flat ta koto? budget 80 lakh er moddhe hole valo hoy. "
        "sukrobar bikale dekhte ashbo. amar number 01712-345678"
    )
    fields = found.fields
    assert fields.phone == "+8801712345678"
    assert "3 bed er flat" in (fields.requirement or "")
    assert (fields.budget_min, fields.budget_max) == (None, 8_000_000)
    assert fields.urgency == "high"
    assert fields.follow_up_date == date(2026, 12, 25)
    assert fields.follow_up_note == "sukrobar bikale dekhte ashbo"
    assert fields.language == "banglish"
    assert fields.name is None and "name" not in found.confidence


@pytest.mark.parametrize("name", ["accuracy_set", "holdout_set", "holdout_set_2"])
async def test_accuracy_stays_above_the_target(name: str) -> None:
    groups, misses = await score(FIXTURES / f"{name}.json")
    for group, results in groups.items():
        if group == "all" or (name == "accuracy_set" and group.startswith("field")):
            share = sum(correct for correct, _ in results) / len(results)
            assert share >= 0.85, (group, misses)


def test_accuracy_set_has_ten_chats_per_language() -> None:
    cases = json.loads((FIXTURES / "accuracy_set.json").read_text(encoding="utf-8"))["cases"]
    languages = [case["language"] for case in cases]
    assert {name: languages.count(name) for name in set(languages)} == {
        "bn": 10,
        "banglish": 10,
        "en": 10,
    }


async def test_our_own_messages_are_not_read_as_the_customer() -> None:
    found = await read(
        "Rafi Test: flat lagbe\nSales Rep: amader office number 01700000001, dam 90 lakh\n"
        "Rafi Test: ok",
        own_name="Sales Rep",
    )
    assert found.fields.name == "Rafi Test"
    assert found.fields.phone is None and found.fields.budget_max is None


async def test_two_unknown_speakers_make_every_field_unsure() -> None:
    found = await read(
        "Rafi Test: flat lagbe, 01700000001\nNila Test: dekhi\nRafi Test: ok\nNila Test: thik ache"
    )
    assert found.fields.phone == "+8801700000001"
    assert all(found.confidence[key] < LOW_CONFIDENCE for key in ("name", "phone", "requirement"))


async def test_an_unsaved_whatsapp_contact_gives_the_phone() -> None:
    found = await read(
        "[10:15, 19/12/2026] +880 1700-000001: laptop lagbe\n[10:16, 19/12/2026] Me: ok"
    )
    assert found.fields.phone == "+8801700000001"
    assert found.fields.name is None


async def test_an_incomplete_phone_stays_empty_with_a_note() -> None:
    found = await read("flat lagbe, amar number 0170000031")
    assert found.fields.phone is None
    assert "not a complete phone number" in found.notes["phone"]


async def test_several_phones_lower_the_confidence() -> None:
    found = await read("flat lagbe. 01700000001 ba 01800000002")
    assert found.confidence["phone"] < LOW_CONFIDENCE


async def test_relative_days_count_from_the_day_the_message_was_sent() -> None:
    found = await read("[10:20, 15/12/2026] Rafi Test: kal call diyen\n[10:21, 15/12/2026] Me: ok")
    assert found.fields.follow_up_date == date(2026, 12, 16)
    assert found.notes["follow_up"] == "This day has already passed."
    assert found.confidence["follow_up"] < LOW_CONFIDENCE


async def test_mixed_digits_and_languages() -> None:
    found = await read("আমার একটা flat lagbe, budget ৮0 লাখ। 017০০-০০০০০১ kalke phone diben please")
    assert found.fields.phone == "+8801700000001"
    assert found.fields.budget_max == 8_000_000
    assert found.fields.follow_up_date == date(2026, 12, 21)
    assert found.fields.language == "mixed"


async def test_a_small_bare_number_is_never_saved_as_the_budget() -> None:
    found = await read("ami 45 er beshi dite parbo na, max 45")
    assert found.fields.budget_max is None


class FakeExtractor:
    """Stands in for a language model that may answer badly."""

    def __init__(self, *answers: Any) -> None:
        self.answers = list(answers)
        self.calls = 0

    async def extract(self, text: str, *, today: date, own_name: str | None = None) -> Any:
        self.calls += 1
        answer = self.answers.pop(0)
        if isinstance(answer, Exception):
            raise answer
        return answer


GOOD = {"name": {"text": "Rafi Test", "confidence": 0.9}}


@pytest.mark.parametrize(
    "bad",
    [
        {"name": "Rafi Test"},
        {"name": {"text": "Rafi", "confidence": 7}},
        {"unknown": 1},
        {"urgency": {"value": "extreme", "confidence": 1}},
        "not json",
        TimeoutError(),
    ],
)
async def test_a_bad_answer_is_retried_once(bad: Any) -> None:
    extractor = FakeExtractor(bad, GOOD)
    result = await run_extraction(extractor, "text", today=SUNDAY)
    assert isinstance(result, LeadExtraction) and result.name.text == "Rafi Test"
    assert extractor.calls == 2


async def test_two_bad_answers_mean_manual_entry() -> None:
    extractor = FakeExtractor({"x": 1}, {"x": 1}, GOOD)
    assert await run_extraction(extractor, "text", today=SUNDAY) is None
    assert extractor.calls == 2


@pytest.mark.parametrize(
    ("requirement", "title"),
    [
        ("3 bed er flat ta koto", "3 bed er flat ta koto"),
        ("I am looking for a 3 bedroom apartment in Gulshan", "3 bedroom apartment in Gulshan"),
        (None, "WhatsApp enquiry"),
        ("ki", "WhatsApp enquiry"),
    ],
)
def test_suggested_title(requirement: str | None, title: str) -> None:
    assert suggest_title(requirement, "whatsapp") == title


def test_a_long_title_is_cut_at_a_word() -> None:
    title = suggest_title("apartment " * 30, "sms")
    assert len(title) <= 80 and title.endswith("apartment")
