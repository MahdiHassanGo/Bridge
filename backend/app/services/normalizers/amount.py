"""Money amounts as people in Bangladesh write them, turned into BDT.

`80 lakh` is 8,000,000, `1 crore 20 lakh` is 12,000,000, `৫০ হাজার` and `50k` are 50,000,
`দেড় লাখ` is 150,000 and `sare 3 lakh` is 350,000.
"""

from dataclasses import dataclass
from decimal import Decimal

from app.services.normalizers.text import ascii_digits, nfc, rx

MAX_AMOUNT = Decimal("999999999999.99")  # NUMERIC(14,2) in the leads table

_UNITS = (
    (rx(r"crores?|koti|cr|কোটি"), Decimal(10_000_000)),
    (rx(r"million"), Decimal(1_000_000)),
    (rx(r"lakhs?|lacs?|laks?|লাখ|লক্ষ"), Decimal(100_000)),
    (rx(r"hajar|hazar|thousand|k|হাজার"), Decimal(1_000)),
)
_WORD_NUMBERS = {
    nfc(word): Decimal(value)
    for words, value in (
        (("der", "dere", "দেড়"), "1.5"),
        (("arai", "adhai", "আড়াই"), "2.5"),
        (("ek", "one", "এক"), "1"),
        (("dui", "two", "দুই"), "2"),
        (("tin", "three", "তিন"), "3"),
        (("char", "four", "চার"), "4"),
        (("pach", "panch", "five", "পাঁচ"), "5"),
        (("choy", "six", "ছয়"), "6"),
        (("sat", "seven", "সাত"), "7"),
        (("at", "aat", "eight", "আট"), "8"),
        (("noy", "nine", "নয়"), "9"),
        (("dosh", "ten", "দশ"), "10"),
        (("bish", "twenty", "বিশ"), "20"),
        (("trish", "thirty", "ত্রিশ"), "30"),
        (("fifty", "ponchash", "পঞ্চাশ"), "50"),
    )
    for word in words
}
# "1 lakh 80" is spoken short for 1 lakh 80 thousand, and "1 crore 20" for 1 crore 20 lakh.
_SPOKEN_REST = {Decimal(100_000): Decimal(1_000), Decimal(10_000_000): Decimal(100_000)}

_HALF = r"(?:(?:sare|share|সাড়ে)\s+)"
_DIGITS = r"\d+(?:,\d{2,3})*(?:\.\d+)?"
_WORD = "|".join(sorted(_WORD_NUMBERS, key=len, reverse=True))
_UNIT = "|".join(f"(?:{unit.pattern})" for unit, _ in _UNITS)
# Latin units end at a word boundary or take the endings -er / -e / -i. Bangla units are followed
# by case endings (লাখের, কোটির), so any letters may follow them.
_UNIT_END = r"(?:(?:er|e|i)?(?![A-Za-z])|(?<=[\u0980-\u09ff])[\u0980-\u09ff]*)"
_CURRENCY = r"(?:taka|tk|bdt|টাকা|৳)"
_AMOUNT = rx(
    rf"(?<![\d.,A-Za-z\u0980-\u09ff])(?:(?P<pre>৳|bdt|tk\.?)\s*)?(?P<half>{_HALF})?"
    rf"(?P<num>{_DIGITS}|(?:{_WORD})(?=\s))"
    rf"(?:\s*(?P<unit>{_UNIT}){_UNIT_END})?(?!\d)(?:\s*/?-?\s*(?P<cur>{_CURRENCY}))?"
)
# A number followed by one of these counts things, not money: 3 bed, 1200 sqft, 5 ta, 25 tarikh.
_COUNTED = rx(
    r"\s*(?:(?:st|nd|rd|th)\b|sq|bed|room|bath|katha|kata|bigha|decimal|ton|kg|gm|pound|pcs|pis|piece|"
    r"ta\b|ti\b|tar\b|tay\b|jon|people|guest|user|person|day|week|month|year|din|mash|bochor|"
    r"soptaho|tarikh|am\b|pm\b|%|:|/|টা|টি|জন|বেড|রুম|কাঠা|দিন|মাস|বছর|তারিখ|সপ্তাহ|স্কয়ার|বর্গ|"
    r"jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|জানু|ফেব্রু|মার্চ|এপ্রিল|মে\b|জুন|জুলাই|আগস্ট|"
    r"সেপ্টে|অক্টো|নভে|ডিসে)"
)
_RANGE_LINK = rx(r"\s*(?:-|–|—|to|theke|থেকে|and|or|ba|বা)\s*")
_AT_LEAST = rx(r"at least|minimum|\bmin\b|kompokkhe|ontoto|more than|above|কমপক্ষে|অন্তত|ন্যূনতম")


@dataclass(frozen=True)
class Amount:
    start: int
    end: int
    value: Decimal
    unit: Decimal | None
    has_currency: bool

    @property
    def is_money(self) -> bool:
        """True when a unit or a currency says this is money and not just a number."""
        return self.unit is not None or self.has_currency


@dataclass(frozen=True)
class BudgetRange:
    minimum: Decimal | None
    maximum: Decimal | None


def _unit_value(unit: str | None) -> Decimal | None:
    if unit is None:
        return None
    return next(value for pattern, value in _UNITS if pattern.fullmatch(unit))


def find_amounts(text: str) -> list[Amount]:
    """Every amount in `text`, left to right. `1 crore 20 lakh` is joined into one amount."""
    source = ascii_digits(nfc(text))
    found: list[Amount] = []
    for match in _AMOUNT.finditer(source):
        raw, unit = match["num"], _unit_value(match["unit"])
        has_currency = bool(match["cur"] or match["pre"])
        word = _WORD_NUMBERS.get(raw.lower())
        if word is not None and unit is None:
            continue
        if unit is None and not has_currency and _COUNTED.match(source, match.end("num")):
            continue
        number = word if word is not None else Decimal(raw.replace(",", ""))
        if match["half"]:
            number += Decimal("0.5")
        value = number * unit if unit else number
        previous = found[-1] if found else None
        if (
            previous is not None
            and previous.unit
            and unit
            and unit < previous.unit
            and source[previous.end : match.start()].strip() == ""
        ):
            found[-1] = Amount(
                previous.start, match.end(), previous.value + value, unit, has_currency
            )
        elif (
            previous is not None
            and previous.unit in _SPOKEN_REST
            and unit is None
            and 10 <= number <= 99
            and source[previous.end : match.start()].strip() == ""
        ):
            total = previous.value + number * _SPOKEN_REST[previous.unit]
            found[-1] = Amount(previous.start, match.end(), total, previous.unit, has_currency)
        else:
            found.append(Amount(match.start(), match.end(), value, unit, has_currency))
    return [item for item in found if 0 < item.value <= MAX_AMOUNT]


def parse_budget(text: str) -> BudgetRange | None:
    """Read a budget phrase. One amount is the maximum unless the text says `at least`."""
    source = ascii_digits(nfc(text))
    amounts = find_amounts(source)
    for first, second in zip(amounts, amounts[1:], strict=False):
        if not _RANGE_LINK.fullmatch(source[first.end : second.start]):
            continue
        low = first.value
        if first.unit is None and second.unit is not None and first.value < 1000:
            low = first.value * second.unit  # 50 theke 60 hajar
        if low <= second.value:
            return BudgetRange(low, second.value)

    # A small bare number is not read as taka: "max 45" may mean 45 thousand.
    money = [item for item in amounts if item.is_money] or [
        item for item in amounts if item.value >= 1000
    ]
    if not money:
        return None
    value = money[0].value
    if _AT_LEAST.search(source[: money[0].start]):
        return BudgetRange(value, None)
    return BudgetRange(None, value)
