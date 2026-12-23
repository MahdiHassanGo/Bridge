"""Finding a typed name in CRM text, also across Bangla and English letters.

`করিম`, `Karim` and `Korim` are the same name to a user. Exact words are tried in SQL first. Only
when nothing matches are the consonants compared, which survive most spelling differences.
"""

import re
from typing import Any

from sqlalchemy import ColumnElement, Select, and_, func, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.normalizers import InvalidPhoneError, normalize_phone
from app.services.normalizers.text import ascii_digits, nfc

# Names compared by sound. Newest first, so a very large CRM stays fast.
MAX_NAMES = 3000

_LATIN_PAIRS = (
    ("chh", "C"), ("ch", "C"), ("sh", "s"), ("kh", "k"), ("gh", "g"), ("th", "t"), ("dh", "d"),
    ("ph", "f"), ("bh", "b"), ("ck", "k"), ("v", "b"), ("z", "j"), ("q", "k"), ("c", "k"),
    ("C", "c"), ("x", "ks"), ("w", ""), ("h", ""), ("y", ""),
)  # fmt: skip
_BANGLA = {
    nfc(letter): sound
    for letters, sound in (
        ("ক খ", "k"), ("গ ঘ", "g"), ("ঙ ং", "ng"), ("চ ছ", "c"), ("জ ঝ য", "j"),
        ("ট ঠ ত থ ৎ", "t"), ("ড ঢ দ ধ", "d"), ("ণ ন ঞ", "n"), ("প", "p"), ("ফ", "f"),
        ("ব ভ", "b"), ("ম", "m"), ("র ড় ঢ়", "r"), ("ল", "l"), ("শ ষ স", "s"),
    )
    for letter in letters.split()
}  # fmt: skip
_BANGLA_VOWELS = "অআইঈউঊঋএঐওঔ"
_BANGLA_ENDING = re.compile(nfc(r"(?:গুলো|টির|টার|টা|টি|দের|ের|কে|র|ে)$"))
_LATIN_ENDING = re.compile(r"(?<=\w{3})(?:'s|[-']?(?:er|ke|r))$", re.IGNORECASE)


def words_of(text: str) -> list[str]:
    return re.findall(r"[^\s,.;:!?।()\"“”]+", nfc(text))


def base_form(word: str) -> str:
    """The word without its case ending: `রহিমের` and `rahimer` become the bare name."""
    return _BANGLA_ENDING.sub("", word) if len(word) > 3 else word


def _forms(word: str) -> set[str]:
    return {word, base_form(word), _LATIN_ENDING.sub("", word)} - {""}


def sound(word: str) -> str:
    """Consonants only. A starting vowel is kept as `a`, so Arif and Rafi stay different."""
    word = nfc(word).lower()
    if re.search(r"[\u0980-\u09ff]", word):
        # NFC splits য় ড় ঢ় into a letter and a dot. য় is a vowel sound, ড় and ঢ় sound like r.
        word = re.sub("[\u09a1\u09a2]\u09bc", "র", word).replace("\u09af\u09bc", "")
        letters = "".join(_BANGLA.get(char, "") for char in word)
        starts_open = word[0] in _BANGLA_VOWELS
    else:
        starts_open = word[:1] in "aeiou"
        for pair, replacement in _LATIN_PAIRS:
            word = word.replace(pair, replacement)
        letters = re.sub(r"[^a-z]|[aeiou]", "", word)
    return ("a" if starts_open else "") + re.sub(r"(.)\1+", r"\1", letters)


def _sounds_like(name: str, text: str) -> bool:
    known = {sound(word) for word in words_of(text)}
    found = [
        next((sound(form) for form in _forms(word) if sound(form) in known), None)
        for word in words_of(name)
    ]
    # Short names such as Haque (k) only count together with the rest of the name.
    return all(found) and len("".join(found)) >= 2


def _starts_word(column: Any, text: str) -> ColumnElement[bool]:
    # \m is the start of a word in PostgreSQL. The text is escaped, so it is matched literally.
    return func.coalesce(column, "").op("~*")(r"\m" + re.sub(r"([^\w\s])", r"\\\1", text))


def _phone(text: str) -> str | None:
    if len(re.sub(r"\D", "", ascii_digits(text))) < 10:
        return None
    try:
        return normalize_phone(text)
    except InvalidPhoneError:
        return None


async def match_name(
    db: AsyncSession,
    stmt: Select[Any],
    names: list[str],
    texts: list[Any],
    *,
    phone: Any = None,
    email: Any = None,
) -> ColumnElement[bool] | None:
    """A filter for the rows of `stmt` that carry one of `names`, or None when no row does.

    `stmt` must already be limited to what the user may see, so a hidden name is never found.
    """

    async def has_rows(clause: ColumnElement[bool]) -> bool:
        found = stmt.with_only_columns(texts[0], maintain_column_froms=True).where(clause).limit(1)
        return (await db.execute(found)).first() is not None

    for name in names:
        number = _phone(name) if phone is not None else None
        if number:
            return phone == number if await has_rows(phone == number) else None
        if email is not None and "@" in name:
            clause = func.lower(email) == name.lower()
            return clause if await has_rows(clause) else None
        words = words_of(name)
        if not words:
            continue
        whole = or_(*(_starts_word(text, " ".join(words)) for text in texts))
        if await has_rows(whole):
            return whole
        every = and_(
            *(
                or_(*(_starts_word(text, form) for form in sorted(_forms(word)) for text in texts))
                for word in words
            )
        )
        if await has_rows(every):
            return every

    for text in texts:
        rows = await db.scalars(
            stmt.with_only_columns(text, maintain_column_froms=True)
            .where(text.is_not(None))
            .distinct()
            .limit(MAX_NAMES)
        )
        alike = [value for value in rows if any(_sounds_like(name, value) for name in names)]
        if alike:
            return text.in_(alike)
    return None
