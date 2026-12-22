"""Local, rule-based lead extractor for Bangla, Banglish and English chats.

It runs inside the API process and sends nothing anywhere. It copies words out of the chat and never
makes a value up: a field it cannot find stays empty, and a field it is unsure about gets a low
confidence so the review screen can highlight it.
"""

import re
from collections.abc import Iterable
from dataclasses import dataclass, field
from datetime import date, timedelta

from app.services.ai.lead_extraction import (
    FollowUpField,
    LanguageField,
    LeadExtraction,
    TextField,
    UrgencyField,
)
from app.services.normalizers.amount import find_amounts
from app.services.normalizers.dates import find_dates
from app.services.normalizers.phone import InvalidPhoneError, normalize_phone
from app.services.normalizers.text import ascii_digits, nfc, rx

MAX_REQUIREMENT = 500

# ---- Chat layout ------------------------------------------------------------------------------

_DATE = r"\d{1,2}/\d{1,2}/\d{2,4}"
_CLOCK = r"\d{1,2}:\d{2}(?::\d{2})?(?:\s*[ap]\.?m\.?)?"
_WHATSAPP = (
    rx(
        rf"^\[(?:{_CLOCK},\s*(?P<d1>{_DATE})|(?P<d2>{_DATE}),?\s*{_CLOCK})\]\s*(?P<who>[^:]{{1,60}}):\s?(?P<text>.*)$"
    ),
    rx(rf"^(?P<d1>{_DATE}),?\s*{_CLOCK}\s+-\s+(?P<who>[^:]{{1,60}}):\s?(?P<text>.*)$"),
)
_PREFIX = re.compile(r"^(?P<who>[^:\n]{1,40}):\s*(?P<text>.+)$")
_LABELS = rx(
    r"(?:my\s+|amar\s+|আমার\s+)?(?:full\s*)?(?:name|nam|phone|phn|ph|mobile|mob|number|num|no|contact|"
    r"email|e-?mail|mail|address|budget|note|date|time|product|order|location|area|size|whatsapp|"
    r"requirement|https?|নাম|মোবাইল|ফোন|নাম্বার|নম্বর|ঠিকানা|বাজেট|ইমেইল|মেইল|তারিখ|সময়)\W*"
)
_SELF = {
    nfc(w) for w in ("me", "you", "ami", "আমি", "agent", "sales", "admin", "support", "seller")
}
_NAMELESS = {nfc(w) for w in ("customer", "client", "buyer", "কাস্টমার", "ক্রেতা", "user")}

# ---- Words that give a clause its meaning -------------------------------------------------------

_NEED = rx(
    r"\b(?:lagbe|lagto|lagate|chai|chacchi|chachchi|chay|dorkar|khujchi|khujtesi|khujtechi|khujsi|"
    r"nibo|nebo|kinbo|kinte|dekhbo|jante|order|need|needs|want|wants|looking for|"
    r"interested|require|book|"
    r"would like|i'd like|quote for|korate|banate)\b|"
    r"লাগবে|চাই|চাচ্ছি|দরকার|প্রয়োজন|খুঁজছি|খুজছি|কিনবো|কিনব|কিনতে|দেখবো|জানতে|নিব|নেব|অর্ডার|করাতে"
)
_ASK = rx(
    r"\b(?:koto|kto|price|dam|rate|cost|fees?|available|ase|ache|ase ki|ache ki|pabo|paoa|pawa|"
    r"how much|do you|is the|are the|have)\b|কত|দাম|মূল্য|খরচ|আছে|পাওয়া|পাব"
)
_AVAILABLE = rx(r"\b(?:available|ase|ache|pabo|paoa|pawa)\b|আছে|পাওয়া|পাব")
_PRICE_ONLY = rx(
    r"\b(?:vai|bhai|bhaiya|vaia|apu|sir|please|plz|ta|er|ki|koto|kto|price|dam|rate|cost|how much|"
    r"is|the|what|of|it|this|eta|etar|ei)\b|ভাই|আপু|টা|কত|দাম|এটা|এটার|এর|কি|[\W\d_]"
)
_MEET = rx(
    r"\b(?:call|phone|ring|visit|meet|meeting|come|coming|see you|talk|discuss|"
    r"appointment|schedule|"
    r"ashbo|asbo|aschi|ashchi|aste|ashte|asben|ashben|ashen|asen|jabo|jete|dekhte|dekha|kotha|"
    r"pathan|pathaben|pick (?:it )?up|knock|reach)\b|"
    r"(?<![\u0980-\u09ff])(?:(?:আসবো|আসব|আসতে|আসেন|আসুন|যাবো|যাব|দেখতে|দেখা|কল|কথা|মিটিং|পাঠান|"
    r"পাঠাবেন)(?![\u0980-\u09ff])|ফোন (?:দি|কর))"
)
_DEADLINE = rx(
    r"\b(?:lagbe|needed|need it|deliver|delivery|er moddhe|er age|before|deadline|program|event|"
    r"birthday|wedding|biye|onushthan|uthte)\b|\b(?:by|for)\s*$|"
    r"লাগবে|ডেলিভারি|মধ্যে|আগে|প্রোগ্রাম|অনুষ্ঠান|বিয়ে|জন্মদিন"
)
_PAST = rx(
    r"\b(?:gotokal|goto|yesterday|last|ago|\w+(?:chilam|silam|chilo|silo)|(?:dekh|ge|bol|kor|pe)lam)\b|"
    r"গত|\S+(?:ছিলাম|ছিল|খলাম|েলাম)"
)
_BUDGET = rx(r"\b(?:budget|bajet)\b|বাজেট")
_LIMIT = rx(
    r"\b(?:moddhe|modhe|vitor|bhitor|within|under|up ?to|upto|max|maximum|porjonto|sorboccho|below|"
    r"can pay|can spend|afford|dite parbo|around|about)\b|মধ্যে|ভিতর|পর্যন্ত|সর্বোচ্চ|দিতে পারব"
)
_QUOTED_PRICE = rx(r"\b(?:price|dam|per|proti|each|advance)\b|দাম|প্রতি|অগ্রিম")
_NOT_URGENT = rx(
    r"\b(?:no (?:rush|hurry)|not urgent|urgent (?:na|nai|noy)|(?:tara|tarahura|"
    r"taratari) (?:nai|nei|na)|"
    r"just (?:checking|asking|curious|janar)|pore janabo|ekhon na|later maybe|next year)\b|"
    r"তাড়া(?:হুড়া)? (?:নেই|নাই)|জরুরি (?:না|নয়)|পরে জানাব|এমনি জানতে"
)
_URGENT = rx(
    r"\b(?:urgent(?:ly)?|asap|joruri|jorur[iy]|emergency|immediately|taratari|jaldi|"
    r"druto|right away|"
    r"as soon as possible|ekhoni|ekhuni)\b|জরুরি|জরুরী|তাড়াতাড়ি|দ্রুত|এখনই|এখনি|ইমার্জেন্সি"
)
_GREETING = rx(
    r"(?:(?:hi|hello|hey|hlw|slm|salam|assalamu?\s*(?:o|wa)?\s*alaikum|good (?:morning|"
    r"evening|afternoon)|"
    r"dear|vai|bhai|bhaiya|vaia|vaiya|apu|sir|madam|ok|okay|great|thanks|thank you|"
    r"dhonnobad|please|"
    r"হ্যালো|হাই|আসসালামু\s*আলাইকুম|সালাম|ভাই|ভাইয়া|আপু|স্যার|ধন্যবাদ|ঠিক আছে)[\s,.!]*)+"
)
_BANGLISH = rx(
    r"\b(?:ami|amar|amake|apni|apnar|apnader|apnara|vai|bhai|bhaiya|vaia|apu|koto|lagbe|chai|korte|er|"
    r"ta|ki|ache|ase|hole|hobe|valo|bhalo|theke|moddhe|jonno|dekhte|ashbo|kal|kalke|aj|ajke|eta|ekta|"
    r"den|diyen|diben|parbo|parben|nai|nei|na|dorkar|janaben|janabo|te|tay|khujchi|khujtesi|ar|o|e|"
    r"lakh|hajar|porshu|dam|khub|ei|banate|dite)\b"
)
_ENGLISH = rx(
    r"\b(?:i|you|we|my|your|me|is|are|am|the|a|an|for|to|of|in|on|at|and|or|can|will|would|do|have|"
    r"need|want|please|this|that|with|from|what|how|it|call|send|looking|thanks|about|there)\b"
)

# ---- Names ----------------------------------------------------------------------------------

_LATIN_WORD = r"[A-Za-z][A-Za-z'’.-]*"
_BANGLA_WORD = r"[\u0980-\u09ff]+"
_NAME_WORDS = rf"(?:{_LATIN_WORD}|{_BANGLA_WORD})(?:[ \t]+(?:{_LATIN_WORD}|{_BANGLA_WORD})){{0,3}}"
_NAMED = (
    (
        rx(
            rf"(?:\b(?:my|amar)\s+(?:name|nam)(?:\s+is|\s+holo|\s*[:=-])?|আমার\s+নাম(?:\s+হলো)?\s*[:=-]?)\s+(?P<name>{_NAME_WORDS})"
        ),
        0.95,
    ),
    (rx(rf"(?m:^)\s*(?:name|nam|নাম)\s*[:=-]\s*(?P<name>{_NAME_WORDS})"), 0.95),
    (
        rx(
            rf"(?:\bami|আমি)\s+(?P<name>{_NAME_WORDS}?)\s+(?:bolchi|bolsi|boltesi|boltechi|বলছি|বলতেছি)"
        ),
        0.9,
    ),
)
# "I am" and "this is" also start ordinary sentences, so the name must be capitalised.
_INTRODUCED = re.compile(
    r"\b(?:[Tt]his is|I am|I['’]m|[Aa]mi|"
    r"[Nn]ame)\s+(?P<name>[A-Z][a-z'’.-]+(?:\s+[A-Z][a-z'’.-]+){0,2})"
)
_CAPITALISED = re.compile(r"[A-Z][a-z'’.-]+(?:\s+[A-Z][a-z'’.-]+){1,2}")
_SIGN_OFF = rx(r"(?:thanks|thank you|regards|best regards|best|sincerely|dhonnobad|ধন্যবাদ)[\s,.!]*")
_NAME_STOP = {
    nfc(word)
    for word in (
        "and ar amar ami from theke number phone mobile ekta i we my is here looking interested "
        "from of at er bolchi bolsi vai bhai এবং আর আমার আমি একটা থেকে নাম্বার নম্বর ফোন মোবাইল বলছি ভাই"
    ).split()
}

# ---- Contact details --------------------------------------------------------------------------

_EMAIL = re.compile(r"[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}")
_PHONE = re.compile(r"(?<![\d+])\+?\d(?:[\s().-]{0,2}\d){7,14}(?!\d)")
_NEARLY_PHONE = re.compile(r"(?<![\d+])(?:\+?88)?01[3-9](?:[\s-]?\d){5,10}(?!\d)")
_OWN_PHONE = rx(r"\b(?:my|amar|personal|whatsapp)\b|আমার|ব্যক্তিগত")
_OTHER_PHONE = rx(r"\b(?:office|shop|hotline|your|apnar|apnader|old)\b|অফিস|দোকান|আপনার|আপনাদের|হটলাইন")


@dataclass
class _Message:
    text: str
    who: str | None = None
    sent_on: date | None = None
    unsure_date: bool = False


@dataclass
class _Clause:
    text: str
    sentence: int
    message: _Message
    is_question: bool
    kind: str = ""


@dataclass
class _Chat:
    messages: list[_Message]  # only the customer's
    replies: list[_Message] = field(default_factory=list)
    customer: str | None = None
    # False when two unknown people talk and nothing says which one is the customer.
    knows_customer: bool = True


def _message_date(raw: str | None, today: date) -> tuple[date | None, bool]:
    """Chat exports use day/month or month/day. Returns the date and whether it was a toss-up."""
    if not raw:
        return None, False
    first, second, year = (int(part) for part in raw.split("/"))
    year += 2000 if year < 100 else 0
    options: list[date] = []
    for month, day in ((second, first), (first, second)):
        try:
            option = date(year, month, day)
        except ValueError:
            continue
        if option <= today and option not in options:
            options.append(option)
    return (options[0], len(options) > 1) if options else (None, False)


def _read_messages(text: str, today: date) -> list[_Message]:
    lines = text.split("\n")
    prefixes = [
        match["who"].strip().casefold()
        for line in lines
        if (match := _PREFIX.match(line)) and not _LABELS.fullmatch(match["who"].strip())
    ]
    known = _SELF | _NAMELESS
    speakers = {
        who
        for who in prefixes
        if len(who.split()) <= 4 and (who in known or prefixes.count(who) > 1)
    }
    if speakers:  # in a chat with speakers, a name that appears once is a speaker too
        speakers.update(who for who in prefixes if len(who.split()) <= 4)

    messages: list[_Message] = []
    for line in lines:
        stamped = next((m for pattern in _WHATSAPP if (m := pattern.match(line.strip()))), None)
        if stamped:
            groups = stamped.groupdict()
            sent_on, unsure = _message_date(groups.get("d1") or groups.get("d2"), today)
            messages.append(_Message(stamped["text"], stamped["who"].strip(" ~"), sent_on, unsure))
            continue
        prefixed = _PREFIX.match(line)
        if prefixed and prefixed["who"].strip().casefold() in speakers:
            messages.append(_Message(prefixed["text"], prefixed["who"].strip()))
        elif messages:
            messages[-1].text += f"\n{line}"
        else:
            messages.append(_Message(line))
    return messages


def _split_sides(messages: list[_Message], own_name: str | None) -> _Chat:
    own = _SELF | ({nfc(own_name).casefold()} if own_name else set())
    others = [
        message for message in messages if not message.who or message.who.casefold() not in own
    ]
    replies = [message for message in messages if message.who and message.who.casefold() in own]
    speakers = list(dict.fromkeys(message.who for message in others if message.who))
    customer = speakers[0] if speakers else None
    knows_customer = len(speakers) <= 1
    if not knows_customer:
        replies += [message for message in others if message.who != customer]
        others = [message for message in others if message.who == customer]
    return _Chat(others, replies, customer, knows_customer)


def _clauses(messages: Iterable[_Message]) -> list[_Clause]:
    found: list[_Clause] = []
    sentence = 0
    for message in messages:
        for part in re.finditer(r"(?:[^\n।!?.]|\.(?!\s|$))+([?])?", message.text):
            sentence += 1
            for piece in re.split(r"[,;](?=\s)|[,;](?!\d)", part.group().rstrip("?")):
                if text := piece.strip(" \t,;-*•"):
                    found.append(_Clause(text, sentence, message, part.group(1) is not None))
    return found


def _valid_phone(raw: str) -> str | None:
    try:
        return normalize_phone(raw)
    except InvalidPhoneError:
        return None


def _find_phone(text: str, speaker: str | None) -> TextField:
    digits = ascii_digits(text)
    best: tuple[int, str] | None = None
    distinct: set[str] = set()
    for match in _PHONE.finditer(digits):
        normalized = _valid_phone(match.group())
        if normalized is None:
            continue
        distinct.add(normalized)
        before = text[max(0, match.start() - 20) : match.start()]
        score = bool(_OWN_PHONE.search(before)) - 2 * bool(_OTHER_PHONE.search(before))
        if best is None or score > best[0]:
            best = (score, text[match.start() : match.end()].strip())
    if best is not None:
        confidence = 0.6 if len(distinct) > 1 or best[0] < 0 else 0.98
        return TextField(text=best[1], confidence=confidence)
    if speaker and _valid_phone(speaker):  # WhatsApp shows an unsaved contact as a number
        return TextField(text=speaker, confidence=0.9)
    if match := _NEARLY_PHONE.search(digits):
        # Kept so the review screen can say what is wrong. It never becomes a phone number.
        return TextField(text=text[match.start() : match.end()].strip(), confidence=0.1)
    return TextField()


def _find_email(text: str) -> TextField:
    emails = list(dict.fromkeys(match.group() for match in _EMAIL.finditer(text)))
    if not emails:
        return TextField()
    return TextField(text=emails[0], confidence=0.98 if len(emails) == 1 else 0.6)


def _clean_name(raw: str) -> str | None:
    words: list[str] = []
    for word in raw.split():
        if word.casefold() in _NAME_STOP:
            break
        words.append(word.strip("."))
        if word.endswith(".") and len(word) > 3:  # end of the sentence, not "Md." or "A."
            break
    name = " ".join(words).strip()
    if len(name) < 2:
        return None
    return name.title() if name.islower() else name


def _find_name(text: str, chat: _Chat, clauses: list[_Clause]) -> TextField:
    for pattern, confidence in _NAMED:
        if (match := pattern.search(text)) and (name := _clean_name(match["name"])):
            return TextField(text=name, confidence=confidence)
    if (match := _INTRODUCED.search(text)) and (name := _clean_name(match["name"])):
        return TextField(text=name, confidence=0.9 if " " in name else 0.65)
    speaker = chat.customer
    if (
        speaker
        and speaker.casefold() not in _NAMELESS
        and not re.search(r"\d", ascii_digits(speaker))
    ):
        return TextField(text=speaker, confidence=0.85 if chat.knows_customer else 0.5)
    # A signature after "Thanks," or a full name written right next to the contact details.
    for index, clause in enumerate(clauses):
        if not _CAPITALISED.fullmatch(clause.text):
            continue
        if index and _SIGN_OFF.fullmatch(clauses[index - 1].text):
            return TextField(text=clause.text, confidence=0.8)
        neighbours = clauses[max(0, index - 1) : index] + clauses[index + 1 : index + 2]
        if any(near.sentence == clause.sentence and near.kind == "contact" for near in neighbours):
            return TextField(text=clause.text, confidence=0.6)
    return TextField()


def _find_budget(clauses: list[_Clause]) -> TextField:
    best = TextField()
    for clause in clauses:
        if clause.kind == "contact":
            continue
        amounts = find_amounts(clause.text)
        has_budget, has_limit = _BUDGET.search(clause.text), _LIMIT.search(clause.text)
        # "45 er beshi na" may mean 45 thousand. A small bare number is left for the user.
        usable = any(item.is_money or item.value >= 1000 for item in amounts)
        if not usable or not (has_budget or has_limit or any(a.is_money for a in amounts)):
            continue
        if has_budget:
            confidence = 0.95
        elif has_limit:
            confidence = 0.85
        elif _QUOTED_PRICE.search(clause.text):
            continue
        else:
            confidence = 0.6
        if confidence >= best.confidence:
            best = TextField(text=clause.text[:1000], confidence=confidence)
    return best


def _find_follow_up(clauses: list[_Clause], today: date) -> tuple[FollowUpField, date | None]:
    """The last day on which the two sides plan to talk or meet, and the nearest deadline."""
    plans: list[tuple[_Clause, date, float]] = []
    deadline: date | None = None
    for clause in clauses:
        said_on = clause.message.sent_on or today
        mentions = find_dates(clause.text, said_on)
        if not mentions or _PAST.search(clause.text):
            continue
        mention = mentions[0]
        around = clause.text[: mention.start] + clause.text[mention.end :]
        if _MEET.search(around):
            confidence = 0.6 if mention.ambiguous or clause.message.unsure_date else 0.88
        elif _DEADLINE.search(around) or _DEADLINE.search(clause.text[: mention.start]):
            deadline = min(deadline, mention.value) if deadline else mention.value
            continue
        else:
            confidence = 0.45
        if mention.value < today:
            confidence = min(confidence, 0.4)
        plans.append((clause, mention.value, confidence))
    if not plans:
        return FollowUpField(), deadline
    top = max(confidence for _, _, confidence in plans)
    clause, _, confidence = [plan for plan in plans if plan[2] == top][-1]
    if len({day for _, day, score in plans if score == top}) > 1:
        confidence = min(confidence, 0.6)
    return (
        FollowUpField(
            text=clause.text[:1000], confidence=confidence, said_on=clause.message.sent_on
        ),
        deadline,
    )


def _find_urgency(
    text: str, follow_up: FollowUpField, deadline: date | None, today: date
) -> UrgencyField:
    if _NOT_URGENT.search(text):
        return UrgencyField(value="low", confidence=0.85)
    if _URGENT.search(text):
        return UrgencyField(value="high", confidence=0.95)
    planned = None
    if follow_up.text:
        planned = find_dates(follow_up.text, follow_up.said_on or today)[0].value
    week_ahead = today + timedelta(days=7)
    if any(day and today <= day <= week_ahead for day in (deadline, planned)):
        return UrgencyField(value="high", confidence=0.75)
    if planned and planned > week_ahead:
        return UrgencyField(value="normal", confidence=0.75)
    return UrgencyField()


def _find_requirement(clauses: list[_Clause]) -> TextField:
    kept: list[tuple[int, str]] = []
    best = 0.0
    previous: _Clause | None = None
    for clause in clauses:
        score = 0.0
        if clause.kind in ("contact", "name", "greeting", "plan"):
            previous = None
            continue
        text = re.sub(rf"^{_GREETING.pattern}", "", clause.text, flags=re.IGNORECASE).strip()
        if _NOT_URGENT.search(text) or not text:
            previous = None
            continue
        if _NEED.search(text) and clause.kind != "budget":
            score = 0.85
        elif _ASK.search(text) and clause.kind != "budget":
            score = 0.75 if _PRICE_ONLY.sub("", text) else 0.4
        elif clause.is_question and clause.kind != "budget":
            score = 0.55
        elif previous is not None and previous.sentence == clause.sentence and not clause.kind:
            score = 0.5  # "3 bed flat lagbe, south facing"
        if score:
            kept.append((clause.sentence, text))
            best = max(best, score)
            previous = clause
        else:
            previous = None
    if not kept:
        return TextField()
    joined = kept[0][1]
    for (sentence, _), (next_sentence, text) in zip(kept, kept[1:], strict=False):
        joined += (", " if sentence == next_sentence else ". ") + text
    return TextField(text=joined[:MAX_REQUIREMENT].strip(), confidence=best)


def _find_language(messages: list[_Message]) -> LanguageField:
    text = _EMAIL.sub(" ", "\n".join(message.text for message in messages))
    bangla = len(re.findall(r"[\u0980-\u09ff]", text))
    latin = len(re.findall(r"[A-Za-z]", text))
    if bangla + latin < 2:
        return LanguageField()
    share = bangla / (bangla + latin)
    if share >= 0.75:
        return LanguageField(value="bn", confidence=0.98)
    if share > 0.2:
        return LanguageField(value="mixed", confidence=0.8)
    banglish, english = len(_BANGLISH.findall(text)), len(_ENGLISH.findall(text))
    if banglish == english == 0:
        return LanguageField(value="en", confidence=0.4)
    gap = abs(banglish - english) / (banglish + english)
    return LanguageField(
        value="banglish" if banglish >= english else "en", confidence=0.95 if gap > 0.4 else 0.6
    )


def _label_clauses(clauses: list[_Clause], today: date) -> None:
    """Say what each clause is about, so contact details do not end up in the requirement."""
    for clause in clauses:
        text, digits = clause.text, ascii_digits(clause.text)
        has_phone = any(_valid_phone(match.group()) for match in _PHONE.finditer(digits))
        need = _NEED.search(text)
        if has_phone or _EMAIL.search(text) or _NEARLY_PHONE.search(digits):
            clause.kind = "contact"
        elif _GREETING.fullmatch(text) or _SIGN_OFF.fullmatch(text):
            clause.kind = "greeting"
        elif any(p.search(text) for p, _ in _NAMED) or (_INTRODUCED.search(text) and not need):
            clause.kind = "name"
        elif _MEET.search(text) and (find_dates(text, today) or not need):
            clause.kind = "plan"
        elif (_BUDGET.search(text) or _LIMIT.search(text)) and find_amounts(text):
            if not need and not _AVAILABLE.search(text):
                clause.kind = "budget"


def clean_chat(text: str) -> str:
    """Remove the invisible direction marks and narrow spaces that phones add to copied chats."""
    source = re.sub(r"[\u200b\u200e\u200f\u202a-\u202e\ufeff]", "", nfc(text))
    return re.sub(r"[\u00a0\u202f]", " ", source).replace("\r\n", "\n").replace("\r", "\n")


def said_on(words: str, chat: str, today: date) -> date | None:
    """The day the message holding `words` was sent, when the chat shows it."""
    return next(
        (message.sent_on for message in _read_messages(chat, today) if words in message.text),
        None,
    )


class RuleBasedLeadExtractor:
    async def extract(
        self, text: str, *, today: date, own_name: str | None = None
    ) -> LeadExtraction:
        source = clean_chat(text)
        chat = _split_sides(_read_messages(source, today), own_name)
        customer_text = "\n".join(message.text for message in chat.messages)
        clauses = _clauses(chat.messages)
        _label_clauses(clauses, today)

        follow_up, deadline = _find_follow_up(clauses, today)
        if follow_up.text is None:  # a day proposed by our side still needs the customer's yes
            follow_up, _ = _find_follow_up(_clauses(chat.replies), today)
            follow_up.confidence = min(follow_up.confidence, 0.5)

        result = LeadExtraction(
            name=_find_name(customer_text, chat, clauses),
            phone=_find_phone(customer_text, chat.customer),
            email=_find_email(customer_text),
            requirement=_find_requirement(clauses),
            budget=_find_budget(clauses),
            follow_up=follow_up,
            urgency=_find_urgency(customer_text, follow_up, deadline, today),
            language=_find_language(chat.messages),
        )
        if not chat.knows_customer:
            for item in (
                result.phone,
                result.email,
                result.requirement,
                result.budget,
                result.follow_up,
            ):
                item.confidence = min(item.confidence, 0.6)
        return result
