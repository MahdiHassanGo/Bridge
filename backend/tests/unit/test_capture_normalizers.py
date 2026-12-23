"""Chat-to-Lead: amounts, dates and times in Bangla, Banglish and English."""

from datetime import date, time
from decimal import Decimal

import pytest

from app.services.normalizers import parse_budget, parse_follow_up
from app.services.normalizers.dates import today_in_dhaka

SUNDAY = date(2026, 12, 20)


@pytest.mark.parametrize(
    ("text", "minimum", "maximum"),
    [
        ("80 lakh", None, 8_000_000),
        ("৮০ লাখের মধ্যে", None, 8_000_000),
        ("1.5 crore", None, 15_000_000),
        ("1 crore 20 lakh", None, 12_000_000),
        ("1 lakh 80", None, 180_000),
        ("দেড় লাখ টাকা", None, 150_000),
        ("arai lakh", None, 250_000),
        ("সাড়ে তিন লাখ", None, 350_000),
        ("50 hajar", None, 50_000),
        ("40k", None, 40_000),
        ("1,50,000 taka", None, 150_000),
        ("50 theke 60 hajar", 50_000, 60_000),
        ("৫০-৬০ হাজার টাকা", 50_000, 60_000),
        ("between 200,000 and 300,000 taka", 200_000, 300_000),
        ("at least 5 lakh", 500_000, None),
    ],
)
def test_parse_budget(text: str, minimum: int | None, maximum: int | None) -> None:
    budget = parse_budget(text)
    assert budget is not None
    assert budget.minimum == (None if minimum is None else Decimal(minimum))
    assert budget.maximum == (None if maximum is None else Decimal(maximum))


@pytest.mark.parametrize("text", ["", "3 bed er flat", "24 tarikh", "1200 sqft", "at 4pm", "5 ta"])
def test_numbers_that_are_not_money_are_ignored(text: str) -> None:
    assert parse_budget(text) is None


def test_an_amount_too_large_for_the_database_is_ignored() -> None:
    assert parse_budget("999999999 crore") is None


@pytest.mark.parametrize(
    ("text", "day", "at"),
    [
        ("sukrobar bikale", date(2026, 12, 25), None),
        ("শুক্রবার বিকালে", date(2026, 12, 25), None),
        ("kal sokal 10 tay", date(2026, 12, 21), time(10)),
        ("আগামীকাল সকাল ১১টায়", date(2026, 12, 21), time(11)),
        ("porshu", date(2026, 12, 22), None),
        ("3 din por", date(2026, 12, 23), None),
        ("in 2 weeks", date(2027, 1, 3), None),
        ("Friday at 4:30 pm", date(2026, 12, 25), time(16, 30)),
        ("রাত ৮টায় আজকে", SUNDAY, time(20)),
        ("15 January", date(2027, 1, 15), None),  # already past this year
        ("5 tarikh", date(2027, 1, 5), None),
        ("31/12/2026", date(2026, 12, 31), None),
    ],
)
def test_parse_follow_up(text: str, day: date, at: time | None) -> None:
    found = parse_follow_up(text, SUNDAY)
    assert found is not None
    assert (found.on, found.at) == (day, at)


def test_a_clock_time_without_part_of_day_is_not_guessed() -> None:
    found = parse_follow_up("kal 4 tay", SUNDAY)
    assert found is not None and found.at is None


def test_a_weekday_named_on_that_weekday_is_ambiguous() -> None:
    found = parse_follow_up("robibar", SUNDAY)
    assert found is not None
    assert found.on == date(2026, 12, 27) and found.ambiguous


@pytest.mark.parametrize(
    "text", ["gotokal", "গতকাল", "may be", "next week", "31/02/2026", "99 tarikh"]
)
def test_text_without_a_clear_future_day_gives_nothing(text: str) -> None:
    assert parse_follow_up(text, SUNDAY) is None


def test_today_is_the_day_in_dhaka_not_in_utc() -> None:
    from datetime import UTC, datetime

    assert today_in_dhaka(datetime(2026, 12, 20, 19, 0, tzinfo=UTC)) == date(2026, 12, 21)
