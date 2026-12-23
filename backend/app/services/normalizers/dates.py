"""Follow-up dates and times from chat text, in Bangla, Banglish and English.

Relative words (`kal`, `sukrobar`, `3 din por`) are counted from a reference date, which is the day
the message was sent or today in Asia/Dhaka. A clock time without am/pm or a part of the day is
ambiguous, so it is not returned.
"""

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta
from zoneinfo import ZoneInfo

from app.services.normalizers.text import ascii_digits, nfc, rx

DHAKA = ZoneInfo("Asia/Dhaka")

_TODAY = rx(
    r"\b(?:aj|ajk|ajke|ajkei|ajkeo|today|tonight)\b|"
    r"(?<![\u0980-\u09ff])আজ(?:কে|কেই|ই)?(?![\u0980-\u09ff])"
)
_AFTER_TOMORROW = rx(r"\b(?:porshu|porsu|poroshu)(?:din)?\b|day after tomorrow|পরশু")
_TOMORROW = rx(
    r"(?<!goto )\b(?:agami\s*)?(?:kal|kalk|kalke|kalkei)\b|"
    r"\b(?:agamikal|agamikalke|tomorrow|tmrw)\b|"
    r"(?<![\u0980-\u09ff])(?<!গত )(?:আগামী\s*)?কাল(?:কে|কেই|ই)?(?![\u0980-\u09ff])"
)
_WEEKDAYS = (
    rx(r"\bmonday\b|\bs[h]?ombar\b|সোমবার"),
    rx(r"\btuesday\b|\bmongolbar\b|\bmongalbar\b|মঙ্গলবার"),
    rx(r"\bwednesday\b|\bbudhbar\b|\bbudbar\b|বুধবার"),
    rx(r"\bthursday\b|\bbri(?:ho|hos|hosh)?s?h?potibar\b|বৃহস্পতিবার"),
    rx(r"\bfriday\b|\bs[h]?ukrobar\b|\bs[h]?ukkurbar\b|\bjummabar\b|শুক্রবার"),
    rx(r"\bsaturday\b|\bs[h]?onibar\b|শনিবার"),
    rx(r"\bsunday\b|\brobibar\b|\brobbar\b|রবিবার"),
)
_MONTHS = (
    r"jan(?:uary)?|জানু(?:য়ারি|য়ারী)?",
    r"feb(?:ruary)?|ফেব্রু(?:য়ারি|য়ারী)?",
    r"mar(?:ch)?|মার্চ",
    r"apr(?:il)?|এপ্রিল",
    r"may|মে",
    r"june?|জুন",
    r"july?|জুলাই",
    r"aug(?:ust)?|আগস্ট",
    r"sep(?:t|tember)?|সেপ্টেম্বর",
    r"oct(?:ober)?|অক্টোবর",
    r"nov(?:ember)?|নভেম্বর",
    r"dec(?:ember)?|ডিসেম্বর",
)
_MONTH = "|".join(f"(?P<m{index}>{names})" for index, names in enumerate(_MONTHS, start=1))
_WORD_END = r"(?![A-Za-z\u0980-\u09ff])"
_DAY_MONTH = rx(
    rf"(?<!\d)(?P<day>\d{{1,2}})(?:st|nd|rd|th|ই|শে)?\s*(?:of\s+)?(?:{_MONTH}){_WORD_END}"
    r"(?:,?\s*(?P<year>20\d{2}))?"
)
_MONTH_DAY = rx(
    rf"(?<![A-Za-z])(?:{_MONTH}){_WORD_END}\s*(?P<day>\d{{1,2}})(?:st|nd|rd|th)?(?![\d:])"
    r"(?:,?\s*(?P<year>20\d{2}))?"
)
_NUMERIC = rx(r"(?<![\d/.-])(?P<day>\d{1,2})[/.-](?P<month>\d{1,2})[/.-](?P<year>20\d{2})(?!\d)")
_TARIKH = rx(r"(?<!\d)(?P<day>\d{1,2})\s*(?:tarikh|তারিখ)")
_IN_DAYS = rx(
    r"(?<!\d)(?P<n>\d{1,2})\s*(?P<unit>din|দিন|soptaho|সপ্তাহ|days?|weeks?)\s*(?:por|পর|later)|"
    r"\b(?:after|in)\s+(?P<n2>\d{1,2})\s*(?P<unit2>days?|weeks?)\b"
)

# Part of the day -> (first hour, last hour) that a 12-hour clock value may mean.
_PERIODS = (
    (rx(r"\bbhor(?:e|er)?\b|ভোর"), {4: 4, 5: 5, 6: 6}),
    (rx(r"\bs[h]?okal(?:e|er)?\b|\bmorning\b|সকাল"), {h: h for h in range(6, 12)}),
    (rx(r"\bdupur(?:e|er)?\b|\bnoon\b|দুপুর"), {11: 11, 12: 12, 1: 13, 2: 14, 3: 15}),
    (
        rx(r"\bbikal(?:e|er)?\b|\bbikel(?:e|er)?\b|\bafternoon\b|বিকাল|বিকেল"),
        {h: h + 12 for h in range(2, 7)},
    ),
    (
        rx(r"\bs[h]?ondh?[ay]+(?:y|r|e|er)?\b|\bevening\b|সন্ধ্যা|সন্ধা"),
        {h: h + 12 for h in range(5, 9)},
    ),
    (rx(r"\brat(?:e|er)?\b|\bnight\b|রাত"), {**{h: h + 12 for h in range(7, 12)}, 12: 0}),
)
_PERIOD_WORD = "|".join(f"(?:{pattern.pattern})" for pattern, _ in _PERIODS)
_CLOCK = rx(
    r"(?<![\d:])(?P<hour>\d{1,2})(?:[:.](?P<minute>\d{2}))?\s*(?P<half>am|pm|a\.m\.?|p\.m\.?)\b"
)
_PERIOD_CLOCK = rx(
    rf"(?P<period>{_PERIOD_WORD})[\u0980-\u09ff]*\s*(?P<hour>\d{{1,2}})(?:[:.](?P<minute>\d{{2}}))?"
    r"(?!\d)\s*(?P<ta>টা|ta\b|tay\b|tar\b|tai\b)?"
)


@dataclass(frozen=True)
class DateMention:
    start: int
    end: int
    value: date
    # True when the words can mean more than one day, such as a weekday named on that same weekday.
    ambiguous: bool = False


@dataclass(frozen=True)
class FollowUp:
    on: date
    at: time | None
    ambiguous: bool = False


def today_in_dhaka(now: datetime | None = None) -> date:
    return (now or datetime.now(DHAKA)).astimezone(DHAKA).date()


def _safe_date(year: int, month: int, day: int) -> date | None:
    try:
        return date(year, month, day)
    except ValueError:
        return None


def _next_day_of_month(day: int, reference: date) -> date | None:
    year, month = reference.year, reference.month
    for _ in range(3):  # a month without this day is skipped
        candidate = _safe_date(year, month, day)
        if candidate is not None and candidate >= reference:
            return candidate
        year, month = (year + 1, 1) if month == 12 else (year, month + 1)
    return None


def find_dates(text: str, reference: date) -> list[DateMention]:
    """Every day named in `text`, left to right."""
    source = ascii_digits(nfc(text))
    found: list[DateMention] = []

    def add(start: int, end: int, value: date | None, ambiguous: bool = False) -> None:
        if value is not None and not any(start < item.end and item.start < end for item in found):
            found.append(DateMention(start, end, value, ambiguous))

    for match in _NUMERIC.finditer(source):
        day, month, year = int(match["day"]), int(match["month"]), int(match["year"])
        add(match.start(), match.end(), _safe_date(year, month, day))
    for pattern in (_DAY_MONTH, _MONTH_DAY):
        for match in pattern.finditer(source):
            month = next(index for index in range(1, 13) if match[f"m{index}"])
            day = int(match["day"])
            value = _safe_date(int(match["year"] or reference.year), month, day)
            if value is not None and match["year"] is None and value < reference:
                value = _safe_date(reference.year + 1, month, day)
            add(match.start(), match.end(), value)
    for match in _TARIKH.finditer(source):
        add(match.start(), match.end(), _next_day_of_month(int(match["day"]), reference))
    for match in _IN_DAYS.finditer(source):
        count = int(match["n"] or match["n2"])
        unit = (match["unit"] or match["unit2"]).lower()
        is_week = unit.startswith(("week", "soptaho", nfc("সপ্তাহ")))
        add(match.start(), match.end(), reference + timedelta(days=count * (7 if is_week else 1)))
    for match in _AFTER_TOMORROW.finditer(source):
        add(match.start(), match.end(), reference + timedelta(days=2))
    for match in _TOMORROW.finditer(source):
        add(match.start(), match.end(), reference + timedelta(days=1))
    for weekday, pattern in enumerate(_WEEKDAYS):
        for match in pattern.finditer(source):
            ahead = (weekday - reference.weekday()) % 7
            add(match.start(), match.end(), reference + timedelta(days=ahead or 7), ahead == 0)
    for match in _TODAY.finditer(source):
        add(match.start(), match.end(), reference)
    return sorted(found, key=lambda item: item.start)


def find_time(text: str) -> time | None:
    """A clock time, only when am/pm or a part of the day makes it certain."""
    source = ascii_digits(nfc(text))
    if match := _CLOCK.search(source):
        hour, minute = int(match["hour"]), int(match["minute"] or 0)
        if not (1 <= hour <= 12 and minute < 60):
            return None
        is_pm = match["half"].lower().startswith("p")
        return time(hour % 12 + (12 if is_pm else 0), minute)
    for match in _PERIOD_CLOCK.finditer(source):
        minute = int(match["minute"] or 0)
        hours = next(hours for pattern, hours in _PERIODS if pattern.match(match["period"]))
        hour = hours.get(int(match["hour"]))
        if hour is not None and minute < 60:
            return time(hour, minute)
    return None


def parse_follow_up(text: str, reference: date) -> FollowUp | None:
    """The first day named in `text`, with its time when that is certain."""
    mentions = find_dates(text, reference)
    if not mentions:
        return None
    return FollowUp(mentions[0].value, find_time(text), mentions[0].ambiguous)
