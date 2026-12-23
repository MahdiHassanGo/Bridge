"""Question planner made of word lists, for when Gemini is off or cannot answer.

Known words are taken out of the question one group at a time. What stays over, next to a word
about customers or records, is the name the user typed. The lists hold English, Bangla and Banglish.
"""

import re
from datetime import date
from typing import Any

from app.services.ai.chat_plan import AnswerLanguage, ChatContext, Plan, Step
from app.services.ai.name_match import base_form
from app.services.normalizers.amount import find_amounts
from app.services.normalizers.dates import find_dates, today_in_dhaka
from app.services.normalizers.text import ascii_digits, nfc, rx

_EDGE_L = r"(?<![A-Za-z0-9\u0980-\u09ff])"
_EDGE_R = r"(?![A-Za-z0-9\u0980-\u09ff])"
# Endings that Bangla and Banglish put on borrowed words: leadgula, deal ta, লিডগুলোর.
_TAIL = (
    r"(?:'s|[- ]?(?:gulor|gular|gulo|gula|guli|ta|tar|ti|tir|der|er|ke|te|e|r|s|y)"
    r"|গুলোর|গুলো|গুলি|গুলা|টার|টির|টা|টি|দের|ের|কে|তে|ে|র)?"
)


def _w(words: str, tail: bool = False) -> re.Pattern[str]:
    return rx(f"{_EDGE_L}(?:{words}){_TAIL if tail else ''}{_EDGE_R}")


_BANGLISH = _w(
    r"ache|achhe|amar|amader|apnar|koto|koyta|koita|koyjon|kobe|kon|konta|kothay|ki|kemon|keno|dao|"
    r"den|dekhao|dekhan|bolo|bolen|er|ta|gulo|gula|mot|ei|goto|mash|mashe|mase|theke|sathe|hoyeche|"
    r"hoise|hoyni|hoy|hobe|eseche|asche|ajke|aj|sob|sobcheye|beshi|kom|takar|taka|jon|koro|kore|"
    r"tar|oi|bhai|vai|apu|e|dhonnobad|dhonyobad"
)
_ENGLISH = _w(
    r"the|is|are|was|were|what|which|who|how|many|much|show|list|give|me|my|our|we|do|does|did|of|"
    r"in|from|have|has|had|with|for|and|this|last|why|when|any|there|a|to|tell|about|can|you|i"
)

_SOURCES: dict[str, re.Pattern[str]] = {
    "whatsapp": _w(r"whats ?app|হোয়াটসঅ্যাপ|হোয়াটস অ্যাপ|হোয়াটসএ্যাপ", tail=True),
    "messenger": _w(r"messenger|মেসেঞ্জার", tail=True),
    "facebook": _w(r"facebook|fb|ফেসবুক", tail=True),
    "website": _w(r"web ?site|ওয়েবসাইট", tail=True),
    "referral": _w(r"referrals?|referred|রেফারেল|রেফারেন্স", tail=True),
    "walk_in": _w(r"walk[- ]?ins?|ওয়াক ?ইন", tail=True),
    "phone_call": _w(r"phone calls?"),
}
_STATUSES: dict[str, re.Pattern[str]] = {
    "unqualified": _w(r"unqualified|আনকোয়ালিফাইড", tail=True),
    "qualified": _w(r"qualified|কোয়ালিফাইড", tail=True),
    "converted": _w(r"converted|convert (?:hoyeche|hoise|hoyese)|কনভার্টেড|কনভার্ট হয়েছে", tail=True),
    "contacted": _w(r"contacted|কন্টাক্টেড"),
    "new": _w(r"new|notun|নতুন"),
}
_STAGES: dict[str, re.Pattern[str]] = {
    "negotiation": _w(r"negotiations?|negotiating|নেগোশিয়েশন", tail=True),
    "proposal": _w(r"proposal(?: sent)?|প্রপোজাল", tail=True),
}
_MONTHS = (
    r"january|jan|জানুয়ারি", r"february|feb|ফেব্রুয়ারি", r"march|মার্চ", r"april|এপ্রিল", r"may|"
    r"মে",
    r"june|জুন", r"july|জুলাই", r"august|আগস্ট", r"september|sept|সেপ্টেম্বর", r"october|oct|"
    r"অক্টোবর",
    r"november|nov|নভেম্বর", r"december|dec|ডিসেম্বর",
)  # fmt: skip
_THIS = r"(?:this|ei|e|is|cholti|এই|এ|চলতি)"
_LAST = r"(?:last|previous|goto|gata|goto|গত)"
_WEEK = r"(?:week|s[h]?opta(?:ho)?|s[h]?optah?e|s[h]?aptah?e?|s[h]?optaho|সপ্তাহ)"
_MONTH = r"(?:month|mas[h]?|মাস)"
_PERIODS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "last_days",
        _w(
            rf"(?:in |within )?(?:the )?{_LAST}\s*(?P<n>\d{{1,3}})\s*(?P<unit>days?|din|দিন|weeks?|"
            rf"{_WEEK}|months?|{_MONTH})",
            tail=True,
        ),
    ),
    ("this_week", _w(rf"{_THIS}\s*{_WEEK}", tail=True)),
    ("last_week", _w(rf"{_LAST}\s*{_WEEK}", tail=True)),
    ("this_month", _w(rf"{_THIS}\s*{_MONTH}", tail=True)),
    ("last_month", _w(rf"{_LAST}\s*{_MONTH}", tail=True)),
    ("this_year", _w(r"(?:this year|ei bochor|e bochor|এই বছর|এ বছর)", tail=True)),
    ("yesterday", _w(r"yesterday|goto ?kal(?:ke)?|গতকাল", tail=True)),
    ("today", _w(r"today|ajke|aj|ajker|আজকের|আজকে|আজ", tail=True)),
)
_TYPED_DAY = rx(r"\d{1,2}[/.-]\d{1,2}[/.-]20\d{2}|" + "|".join(_MONTHS))
_JOIN = r"(?:and|to|till|until|through|theke|থেকে|-|–)"
_RANGE_JOIN = rx(rf"^\s*{_JOIN}\s*$")
_RANGE_FIRST_DAY = rx(rf"(?<!\d)(?P<day>\d{{1,2}})(?:st|nd|rd|th)?\s*{_JOIN}\s*$")
_RANGE_LEAD = rx(r"(?:between|from|during|since|on)\s*$")
_RANGE_TAIL = rx(r"^\s*(?:porjonto|পর্যন্ত)")
_RANGE_UNTIL = rx(r"(?:by|until|till|before)\s*$")
# Lookups that can be narrowed to days.
DATED_LOOKUPS = (
    "find_leads", "find_contacts", "find_deals", "find_activities", "performance", "lost_deals",
)  # fmt: skip
_THANKS = _w(
    r"thanks?|thank\s*(?:you|u)|thx|dhonnobad|dhonyobad|shukriya|ধন্যবাদ|থ্যাংকস|থ্যাংক ইউ",
    tail=True,
)
_EVER = _w(r"all time|so far|ever|e porjonto|ekhon porjonto|এ পর্যন্ত|এখন পর্যন্ত")

_FEATURES: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("quotations", _w(r"quotations?|quotes?|quotation|কোটেশন", tail=True)),
    ("todays_plan", _w(r"today'?s plan|daily plan|ajker plan|আজকের প্ল্যান|আজকের পরিকল্পনা")),
    ("notifications", _w(r"notifications?|নোটিফিকেশন", tail=True)),
    (
        "follow_ups",
        _w(r"follow[- ]?ups?|reminders?|tasks?|to-?do|ফলো[- ]?আপ|রিমাইন্ডার|টাস্ক", tail=True),
    ),
    (
        "lead_scores",
        _w(r"lead scores?|scores?|scoring|hot|warm|cold|স্কোর|হট|ওয়ার্ম|কোল্ড", tail=True),
    ),
)
_NO_CONTACT = rx(
    r"(?:no|without|without any|had no|not had|haven'?t (?:been )?|not (?:been )?|never )\s*"
    r"(?:recent |any )?(?:contact(?:ed)?|follow(?:ed)?[- ]?up|activity|response)|inactive|stale|"
    r"(?:kotha|jogajog|contact|call|follow ?up)\s*(?:kora\s*)?(?:hoy\s*na?i|hoyni|hoini|hoy na|"
    r"kori\s*ni|"
    r"korini|nei|nai|hocche na)|(?:যোগাযোগ|কথা|কন্টাক্ট)\s*(?:করা\s*)?(?:হয়নি|হয় নি|হয় না|"
    r"হচ্ছে না|নেই|করিনি)"
)
_LONG = _w(
    r"(?:for )?(?:a )?long time|onek ?din(?: dhore)?|অনেক ?দিন(?: ধরে)?|(?:for )?(?:more than |"
    r"over )?"
    r"(?P<n>\d{1,3})\s*(?P<unit>days?|din|দিন|weeks?|soptaho|shoptaho|সপ্তাহ|months?|mash?|মাস)"
    r"(?: or more| dhore| ধরে| er beshi)?"
)
_CHANGE = rx(
    r"^\s*(?:please |pls |can you |could you |i want to |help me )*(?:delete|remove|update|change|"
    r"edit|"
    r"add|create|assign|mark|move|set|send|close|convert|rename|transfer)\b|"
    r"\b(?:delete|remove|update|change|edit|add|create|assign|mark|move|send|close|convert(?:ed)?|"
    r"save|"
    r"transfer|muche|bodle|bodlay|toiri|banay|pathay|pathiye)\s*(?:kore|kor|koro|korun|korte chai|"
    r"dao|"
    r"den|din|felo|felen)\b|"
    r"(?:ডিলিট|মুছে|আপডেট|পরিবর্তন|যোগ|বদলে|তৈরি|অ্যাসাইন|কনভার্ট|পাঠিয়ে|পাঠাও|সেভ)\s*"
    r"(?:করে\s*|করো|করুন|কর)?\s*(?:দাও|দিন|দেন|ফেলো|ফেলুন|করো|করুন|$)"
)
_LOST = _w(
    r"lost|lose|losing|loss(?:es)?|haray\w*|hara[cs]\w*|hare\w*|har(?:iye|iechi|iyechi|ano|alam|"
    r"si|lam)\w*|"
    r"হার\w*[\u0980-\u09ff]*|লস্ট"
)
_WON = _w(
    r"won|win|winning|closed|close|revenue|sales amount|jit\w*|jete\w*|জিত[\u0980-\u09ff]*|জেতা|"
    r"আয়|রেভিনিউ"
)
_CLOSING = _w(
    r"(?:expected|due|likely|going) to close|closing|close (?:hobe|korbe|hote pare)|ক্লোজ হবে|"
    r"শেষ হবে"
)
_OPEN = _w(r"open|active|running|ongoing|chalu|khola|cholman|খোলা|চলমান|চালু|ওপেন")
_WHY = _w(r"why|reasons?|causes?|keno|karon|কারণ|কেন", tail=True)
_RIVAL = _w(r"competitors?|প্রতিযোগী|কম্পিটিটর", tail=True)
_DEAL = _w(r"deals?|ডিল", tail=True)
_LEAD = _w(r"leads?|enquir(?:y|ies)|inquir(?:y|ies)|লিড", tail=True)
_CONTACT = _w(r"customers?|contacts?|clients?|কাস্টমার|গ্রাহক|ক্রেতা|ক্লায়েন্ট", tail=True)
_ACTIVITY: tuple[tuple[str | None, re.Pattern[str]], ...] = (
    ("call", _w(r"calls?|called|কল", tail=True)),
    ("meeting", _w(r"meetings?|মিটিং", tail=True)),
    ("note", _w(r"notes?|নোট", tail=True)),
    (
        None,
        _w(
            r"activit(?:y|ies)|communications?|interactions?|talked|spoke|kotha hoyeche|"
            r"kotha hoise|"
            r"কার্যক্রম|অ্যাক্টিভিটি|কথা হয়েছে|কথা হলো",
            tail=True,
        ),
    ),
)
_FOCUS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "last_contact",
        rx(
            r"last (?:contact(?:ed)?|call(?:ed)?|talk(?:ed)?|sp(?:oke|eak))|when did (?:we|"
            r"i) (?:last )?"
            r"(?:talk|speak|contact|call)|(?:kobe|ses|sesh|shesh).{0,20}(?:kotha|jogajog|contact)|"
            r"(?:kotha|jogajog|contact).{0,12}kobe|শেষ.{0,20}(?:কথা|যোগাযোগ)|কবে.{0,12}(?:কথা|"
            r"যোগাযোগ)"
        ),
    ),
    (
        "phone",
        _w(r"(?:phone|mobile|contact)(?: ?(?:number|no|nambar))?|number|nambar|(?:ফোন|মোবাইল)?\s*"
           r"(?:নম্বর|নাম্বার)|ফোন", tail=True),
    ),
    ("email", _w(r"e-?mail(?: address| id)?|ইমেইল|ই-মেইল", tail=True)),
    ("budget", _w(r"budgets?|বাজেট", tail=True)),
    ("requirement", _w(r"requirements?|needs?|wants?|chahida|ki chay|চাহিদা", tail=True)),
    (
        "status",
        _w(r"status|obostha|kon obostha\w*|অবস্থায়|অবস্থা|স্ট্যাটাস", tail=True),
    ),
    ("owner", _w(r"who owns|owner|who is handling|ke dekhche|কে দেখছে")),
)  # fmt: skip
_STAGE_WORD = _w(r"stages?|পর্যায়ে|পর্যায়|ধাপ|ধাপে", tail=True)
_DETAILS = _w(
    r"details?|summary|summari[sz]e|info(?:rmation)?|about|profile|history|bistarito|somporke|"
    r"বিস্তারিত|সম্পর্কে|সংক্ষেপে|তথ্য|সারাংশ|সামারি|ডিটেইলস",
    tail=True,
)
_PERFORMANCE = _w(
    r"performance|performing|perform|conversion(?: rate)?|win rate|business|overview|"
    r"how are we doing|compare|comparison|best|ranking|top|kemon cholche|kemon korche|"
    r"পারফরম্যান্স|পারফরমেন্স|কনভার্শন(?: রেট| হার)?|ব্যবসা|কেমন চলছে|কেমন করছে|ভালো করছে|সেরা|"
    r"তুলনা",
    tail=True,
)
_SALES = _w(r"sales|সেলস|bikri|বিক্রি", tail=True)
_GROUPS: tuple[tuple[str, re.Pattern[str]], ...] = (
    (
        "rep",
        _w(r"(?:sales )?reps?|representatives?|sales ?(?:men|man|person|people)|(?:সেলস )?রেপ|"
           r"প্রতিনিধি", tail=True),
    ),
    ("source", _w(r"(?:lead )?sources?|channels?|সোর্স|মাধ্যম", tail=True)),
    ("team", _w(r"teams|which team|kon team|কোন টিম")),
)  # fmt: skip
_COUNT = _w(
    r"how many|number of|count|koyta|koita|koy ta|koto ?gul[oa]|koto ?jon|koyjon|kotogulo|koto ta|"
    r"কয়টা|কয়টি|কতগুলো|কতগুলি|কতজন|কয়জন|কতটা|কতটি"
)
_HIGH = _w(
    r"(?:the )?(?:highest|biggest|largest|maximum|most expensive)|sob(?:cheye|theke) (?:beshi|"
    r"boro)|"
    r"সব(?:চেয়ে|থেকে) (?:বেশি|বড়)"
)
_LOW = _w(
    r"(?:the )?(?:lowest|smallest|cheapest|minimum)|sob(?:cheye|theke) (?:kom|choto)|"
    r"সব(?:চেয়ে|থেকে) (?:কম|ছোট)"
)
_NEWEST = _w(r"latest|newest|most recent|recent|sob(?:cheye|sesh) notun|sorboshesh|সর্বশেষ|সাম্প্রতিক")
_OLDEST = _w(r"oldest|sob(?:cheye|theke) purono|সব(?:চেয়ে|থেকে) পুরোনো")
_ONE = _w(
    r"which (?:one|lead|deal)(?! ?s)|what is|the|konta|kon ?ti|কোনটা|কোনটি|কোন(?:\s+(?:লিড|ডিল))টা"
)
_MORE = _w(
    r"(?:more|greater|higher) than|over|above|at least|er beshi|beshi|এর বেশি|বেশি|উপরে|ওপরে"
)
_LESS = _w(r"(?:less|lower) than|under|below|at most|up to|er kom|er moddhe|er niche|কম|মধ্যে|নিচে")
_MINE = _w(r"my|mine|amar|i have|do i|have i|আমার")
_UNASSIGNED = rx(
    r"\bunassigned\b|\b(?:nobody|no ?one)(?: (?:is |has been )?assigned)?\b|"
    r"\bassigned to (?:nobody|no ?one)\b|without (?:an )?owner|no owner|not assigned|"
    r"(?:karo|kauke|keu).{0,20}(?:nei|nai|hoyni|deya)|(?:কেউ|কারো|কাউকে).{0,20}(?:নেই|হয়নি)"
)
_OUR_TEAM = _w(r"(?:my|our|amar|amader|আমার|আমাদের)\s*(?:team|টিম)", tail=True)
_THEIRS = _w(
    r"his|her|hers|he|she|him|its?|that (?:lead|one|customer|deal)|this (?:lead|one|customer|deal)|"
    r"tar|tahar|unar|onar|oi (?:lead|ta)|eta|etar|seta|setar|তার|তাঁর|ওনার|উনার|ওর|ওই লিড|সেটার|"
    r"এটার"
)
_THOSE = _w(
    r"(?:of )?(?:those|these|them)|egula|egulo|ogula|ogulo|segulo|tader|এগুলো|ওগুলো|সেগুলো|তাদের|"
    r"এর মধ্যে|egular moddhe|er moddhe",
    tail=True,
)
_ORDINALS = (
    r"first|1st|prothom|১ম|প্রথম", r"second|2nd|ditiyo|দ্বিতীয়|২য়", r"third|3rd|tritiyo|তৃতীয়|"
    r"৩য়",
    r"fourth|4th|chothurtho|চতুর্থ", r"fifth|5th|ponchom|পঞ্চম",
)  # fmt: skip
_PICKS = [_w(words, tail=True) for words in _ORDINALS]
_NUMBER_WORD = r"(?:number|nombor|nambar|no|নম্বর|নাম্বার)"
_BARE_PICK = rx(
    rf"^\W*(?:{_NUMBER_WORD}\W*)?(10|[1-9])(?:\W*{_NUMBER_WORD})?\W*(?:ta|ti|jon|one|টা|টি|জন)?\W*$"
)


def is_bare_pick(question: str) -> bool:
    """Nothing but a position, such as "2" or "2 number ta"."""
    return _BARE_PICK.match(ascii_digits(nfc(question))) is not None


def picked_number(question: str) -> int | None:
    """The position the user chose from a list: "the second one", "ditiyo ta" or just "2"."""
    text = ascii_digits(nfc(question))
    bare = _BARE_PICK.match(text)
    if bare:
        return int(bare[1])
    return next((index for index, pick in enumerate(_PICKS, start=1) if pick.search(text)), None)


_SMALL = _w(
    r"show|list|give|get|find|search|see|tell|display|open|check|please|pls|want|know|look|up|"
    r"me|i|we|us|our|you|your|my|the|a|an|is|are|was|were|be|been|do|does|did|have|has|had|having|"
    r"what|which|who|whom|whose|how|many|much|when|where|why|any|all|every|there|that|this|those|"
    r"these|of|in|on|at|to|for|from|with|by|and|or|as|it|its|so|far|now|currently|right|total|"
    r"value|worth|amount|came|come|comes|coming|bring|brings|brought|logged|made|got|received|"
    r"still|yet|they|their|them|his|her|hers|he|she|him|also|just|only|new|old|up|out|else|one|"
    r"ones|"
    r"most|least|more|less|than|about|record|records|crm|team|hello|hi|hey|salam|assalamu|alaikum|"
    r"thanks|thank|could|can|will|would|should|but|not|no|yes|ok|last|recent|happened|names?|"
    r"created|added|entered|registered|between|during|since|"
    r"full|complete|each|soho|shoho|saho|"
    r"amar|amader|amra|ami|apnar|apni|tumi|tomar|er|r|ta|ti|te|tar|ki|kii|ke|kar|kake|kon|konta|"
    r"konti|kobe|kothay|kemon|keno|koto|koyta|koita|mot|sob|shob|gulo|gula|guli|gular|gulor|ei|oi|"
    r"o|ar|aro|ekhon|ekhono|akhon|ache|achhe|ase|asa|asha|ashe|asche|asse|aise|eseche|eshechhe|"
    r"esheche|eshechilo|esechilo|ashche|hoyeche|hoise|hoiche|hoyeche|hoy|hobe|hocche|chilo|silo|"
    r"dekhao|dekhan|dekhi|dekhte|chai|dao|den|din|daw|diyo|de|bolo|bolen|bolun|bolte|paro|paren|"
    r"parba|lagbe|jante|janao|theke|thake|sathe|shathe|niye|diye|jonno|modhe|moddhe|vitore|kore|"
    r"koro|korbo|korte|kora|korche|korsi|koresi|korechi|korechhi|dhukse|dhukeche|dhukche|taka|"
    r"takar|tk|bdt|vai|bhai|bhaiya|vaiya|apu|apa|apar|apur|sir|madam|shaheb|saheb|beshi|kom|boro|"
    r"choto|valo|bhalo|main|prodhan|to|na|nai|nei|je|jei|jara|e|main|kotha|jogajog|shesh|sesh|"
    r"kache|porjonto|jaoa|jawa|jawar|jaowar|jacche|jachche|gelo|geche|geeche|holo|hoilo|"
    # "His" and "its" point at the previous answer. They are never part of a name.
    r"tahar|unar|onar|eta|etar|seta|setar|তার|তাঁর|ওনার|উনার|ওর|সেটার|এটার|"
    r"আমার|আমাদের|আমরা|আমি|আপনার|আপনি|তুমি|তোমার|কি|কী|কে|কার|কাকে|কাদের|কোন|কোনটা|কোনটি|কোনো|কবে|"
    r"কোথায়|কেমন|কেন|কত|কতটা|কয়টা|কয়টি|মোট|সব|সকল|এই|এ|ওই|ও|আর|আরও|এবং|এখন|এখনো|আছে|আসা|আসে|"
    r"এসেছে|"
    r"এসেছিল|হয়েছে|হয়|হবে|হচ্ছে|ছিল|দেখাও|দেখান|দেখি|দেখতে|চাই|দাও|দিন|দেন|বলো|বলুন|বলেন|জানাও|"
    r"থেকে|সাথে|সঙ্গে|নিয়ে|দিয়ে|জন্য|মধ্যে|করে|করো|করতে|করা|করছে|করেছি|করেছে|টাকা|টাকার|ভাই|"
    r"ভাইয়ের|"
    r"আপা|আপু|আপুর|স্যার|সাহেব|বেশি|কম|বড়|ছোট|ভালো|সবচেয়ে|প্রধান|না|নেই|যে|কথা|যোগাযোগ|শেষ|মূল্য|"
    r"পরিমাণ|টিমে|টিমের|টিম|পর্যন্ত|নাম|একটু|র|এর|টা|টি|গুলো|গুলোর|সেলস|মাস|মাসে",
    tail=False,
)
_POSSESSIVE = rx(r"(?:'s|[ -]er|(?<=[a-z]{2})er|ের|র)$")
_WORD = re.compile(r"[^\s,;:!?।()\"“”]+")


class _Text:
    """The question, with every understood part blanked out as it is read."""

    def __init__(self, question: str) -> None:
        self.full = ascii_digits(nfc(question)).strip()
        self.rest = self.full

    def has(self, pattern: re.Pattern[str]) -> bool:
        return pattern.search(self.full) is not None

    def blank(self, start: int, end: int) -> None:
        # Same length, so positions stay valid. A semicolon splits names on both sides of it.
        self.rest = self.rest[:start] + ";" * (end - start) + self.rest[end:]

    def take(self, pattern: re.Pattern[str]) -> re.Match[str] | None:
        match = pattern.search(self.rest)
        if match:
            self.blank(*match.span())
        return match

    def leftover(self) -> str | None:
        """The longest run of words nobody understood, without its case ending."""
        runs: list[list[str]] = []
        for part in re.split(r"[;,!?।\"“”()]+|\.(?=\s|$)", self.rest):
            run: list[str] = []
            for word in _WORD.findall(part):
                if _SMALL.fullmatch(word):
                    if run:
                        runs.append(run)
                    run = []
                else:
                    run.append(word)
            if run:
                runs.append(run)
        if not runs:
            return None
        best = max(runs, key=len)
        best[-1] = base_form(re.sub(r"['’]s$", "", best[-1]))
        return " ".join(best)[:120] or None


def question_language(question: str) -> AnswerLanguage:
    bangla = len(re.findall(r"[\u0980-\u09ff]", question))
    latin = len(re.findall(r"[A-Za-z]", question))
    if bangla > latin / 2:
        return "bn"
    return (
        "banglish" if len(_BANGLISH.findall(question)) > len(_ENGLISH.findall(question)) else "en"
    )


def take_all(text: _Text, pattern: re.Pattern[str]) -> bool:
    found = False
    while text.take(pattern):
        found = True
    return found


def _days(match: re.Match[str]) -> int:
    unit = match["unit"].lower()
    size = 7 if unit.startswith(("week", "s", "স")) else 30 if unit.startswith(("m", "ম")) else 1
    return max(1, min(366, int(match["n"]) * size))


def _nearest_year(value: date, today: date) -> date:
    """A day typed without a year is the one closest to today, past or coming."""
    options = []
    for year in (today.year - 1, today.year, today.year + 1):
        try:
            options.append(value.replace(year=year))
        except ValueError:  # 29 February
            continue
    return min(options, key=lambda item: abs((item - today).days))


def typed_days(text: str, today: date) -> tuple[date, date, int, int] | None:
    """Days typed as a date: "5 December", "1 to 15 December", "1/12/2026 to 15/12/2026".

    Returns the first day, the last day and where the words are. Words such as "tomorrow" or
    "Monday" are not typed days, because in a question about records they can mean either side.
    """
    mentions = [
        item for item in find_dates(text, today) if _TYPED_DAY.search(text[item.start : item.end])
    ]
    if not mentions:
        return None

    def value(index: int) -> date:
        item = mentions[index]
        has_year = re.search(r"20\d{2}", text[item.start : item.end])
        return item.value if has_year else _nearest_year(item.value, today)

    first = mentions[0]
    start = end = value(0)
    left, right = first.start, first.end
    if len(mentions) > 1 and _RANGE_JOIN.match(text[first.end : mentions[1].start]):
        end, right = value(1), mentions[1].end
    elif match := _RANGE_FIRST_DAY.search(text[:left]):
        try:
            start, left = end.replace(day=int(match["day"])), match.start()
        except ValueError:
            pass
    if lead := _RANGE_LEAD.search(text[:left]):
        left = lead.start()
    elif start == end and (until := _RANGE_UNTIL.search(text[:left])):
        # "By 5 January" is every day from today to that day.
        start, left = min(today, end), until.start()
    if tail := _RANGE_TAIL.match(text[right:]):
        right += tail.end()
    return min(start, end), max(start, end), left, right


def use_typed_days(plan: Plan, question: str, previous: Step | None) -> None:
    """Days come from the words of the question, never from a planner's guess.

    A question with typed days gets exactly those days on every lookup that can use them. A
    "range" without typed days repeats the previous range in a follow-up, and is refused otherwise.
    """
    text = _Text(question)
    found = typed_days(text.full, today_in_dhaka())
    for step in plan.steps:
        if found and step.lookup in DATED_LOOKUPS:
            step.period, step.period_days, step.month = "range", None, None
            step.date_from, step.date_to = found[0].isoformat(), found[1].isoformat()
        elif step.period == "range" and not found:
            if not (previous and previous.period == "range" and previous.date_from):
                raise ValueError("The plan has a date range that is not in the question.")
            step.date_from, step.date_to = previous.date_from, previous.date_to
        elif step.period != "range":
            step.date_from = step.date_to = None
    if (
        found
        and plan.not_covered
        and (
            find_dates(plan.not_covered, today_in_dhaka())
            or plan.not_covered.casefold() in text.full[found[2] : found[3]].casefold()
        )
    ):
        plan.not_covered = None


class RulePlanner:
    async def plan(self, question: str, context: ChatContext) -> Plan:
        return plan_question(question, context)


def _read_filters(text: _Text) -> dict[str, Any]:
    """Everything that narrows a lookup: no contact, dates, amounts, source, status and owner."""
    found: dict[str, Any] = {}
    if text.take(_NO_CONTACT):
        length = text.take(_LONG)
        found["no_contact_days"] = _days(length) if length and length["n"] else 7
    typed = typed_days(text.rest, today_in_dhaka())
    if typed:
        # "1 to 15 December" wins over "this month" in the same question.
        text.blank(typed[2], typed[3])
        found.update(period="range", date_from=typed[0].isoformat(), date_to=typed[1].isoformat())
    for name, pattern in _PERIODS:
        match = text.take(pattern)
        if match and "period" in found:
            if not typed:
                # A second period, as in "this month with last month". No lookup compares two.
                found["second_period"] = match[0].strip()
            continue
        if match:
            found["period"] = name
            if name == "last_days":
                found["period_days"] = _days(match)
    if "period" not in found:
        dates = find_dates(text.rest, today_in_dhaka())
        for number, names in enumerate(_MONTHS, start=1):
            # "Monday" is a day that no lookup can filter on. "December" is a month.
            match = None if dates else text.rest and _w(names, tail=True).search(text.rest)
            if match:
                text.blank(*match.span())
                found.update(period="month", month=number)
                break
    text.take(_EVER)

    amounts = [item for item in find_amounts(text.rest) if item.is_money or item.value >= 1000]
    if amounts:
        item = amounts[0]
        words = text.rest[item.start : item.end].strip()
        text.blank(item.start, item.end)
        is_less = text.take(_LESS) is not None
        if not is_less:
            text.take(_MORE)
        found["max_amount" if is_less else "min_amount"] = words
    for name, pattern in (("highest_amount", _HIGH), ("lowest_amount", _LOW),
                          ("oldest", _OLDEST), ("newest", _NEWEST)):  # fmt: skip
        if text.take(pattern):
            found["sort"] = name
            if text.has(_ONE) and not text.has(rx(r"\b(?:leads|deals)\b|গুলো|gul[oa]")):
                found["limit"] = 1
            break
    for code, pattern in _SOURCES.items():
        if text.take(pattern):
            found["source"] = code
            break
    for status, pattern in _STATUSES.items():
        if text.take(pattern):
            found.setdefault("lead_statuses", []).append(status)
    for stage, pattern in _STAGES.items():
        if text.take(pattern):
            found["stage"] = stage
            break
    if found.get("lead_statuses") == ["new"] and "period" in found:
        # "New leads this month" are the ones that came in, whatever their status is now.
        del found["lead_statuses"]
    if text.take(_UNASSIGNED):
        found["owner"] = "unassigned"
    elif text.take(_OUR_TEAM):
        pass  # "my team" is everything the user may see, not only their own records
    elif text.has(_MINE):
        found["owner"] = "me"
    return found


_PERIOD_KEYS = ("period", "period_days", "month", "date_from", "date_to")


def plan_question(question: str, context: ChatContext) -> Plan:
    language = question_language(question)

    def one(lookup: str, **values: Any) -> Plan:
        step = Step.model_validate({"lookup": lookup, **values})
        return Plan(language=language, steps=[step], not_covered=not_covered)

    not_covered = None
    if context.asked_which and is_bare_pick(question):
        position = picked_number(question) or 1
        if position <= context.record_count:
            language = context.language or language
            return one("customer", record_number=position)
    text = _Text(question)
    no_contact = text.has(_NO_CONTACT)
    for feature, pattern in _FEATURES:
        if text.has(pattern) and not (feature == "follow_ups" and no_contact):
            return one("not_available", feature=feature)
    if text.has(_CHANGE):
        return one("change_request")

    if (
        text.has(_THANKS)
        and "?" not in text.full
        and len(_WORD.findall(text.full)) <= 6
        and not any(text.has(pattern) for pattern in (_LEAD, _DEAL, _CONTACT, _COUNT, _SALES))
        and not any(text.has(pattern) for _, pattern in _FOCUS)
    ):
        return one("thanks")

    dates = find_dates(text.full, today_in_dhaka())
    filters = _read_filters(text)
    second_period = filters.pop("second_period", None)
    if dates and "period" not in filters and "no_contact_days" not in filters:
        not_covered = text.full[dates[0].start : dates[0].end]
        text.blank(dates[0].start, dates[0].end)
    elif second_period:
        not_covered = second_period

    number = None
    for index, words in enumerate(_ORDINALS, start=1):
        if text.take(_w(words, tail=True)):
            number = index
            break
    those = text.take(_THOSE) is not None
    theirs = text.has(_THEIRS)
    focus = next((name for name, pattern in _FOCUS if text.take(pattern)), None)
    # A second field word, as in "status and budget", is a field too and never a name.
    for _, pattern in _FOCUS:
        take_all(text, pattern)
    details = text.take(_DETAILS) is not None
    closing = text.take(_CLOSING) is not None
    lost, won = take_all(text, _LOST), take_all(text, _WON)
    why, rival = take_all(text, _WHY), take_all(text, _RIVAL)
    if text.take(_STAGE_WORD) is None and filters.get("stage") is None:
        is_stage = False
    else:
        is_stage = True
    performance = take_all(text, _PERFORMANCE)
    group = next((name for name, pattern in _GROUPS if text.take(pattern)), None)
    sales = text.take(_SALES) is not None
    deal, lead = text.take(_DEAL) is not None, text.take(_LEAD) is not None
    contact = text.take(_CONTACT) is not None
    counted = text.take(_COUNT) is not None
    is_open = text.take(_OPEN) is not None
    activity = None
    is_activity = False
    for kind, pattern in _ACTIVITY:
        if text.take(pattern):
            activity, is_activity = kind, True
            break

    period = {key: filters[key] for key in _PERIOD_KEYS if key in filters}
    owner = {"owner": filters["owner"]} if "owner" in filters else {}
    name = text.leftover()
    is_record = deal or lead or contact or details or focus or counted or is_activity
    if name and not (is_record or lost or won or performance or is_stage or filters):
        # Only a short phrase can be a bare name. Anything longer is about something else.
        others = [w for w in _WORD.findall(text.full) if w not in name.split()]
        if others or len(name.split()) > 3:
            return one("help")
    elif name and not (is_record or lost or won or performance or is_stage) and not lead:
        return one("help")

    # Follow-ups
    previous = context.last_step
    if not name and context.record_count and (number or (theirs and not those)):
        position = min(number or 1, 10)
        if position <= context.record_count and not (counted or performance or lost or won):
            return one("customer", record_number=position, focus=focus)
    says_nothing_new = not (deal or lead or contact or is_activity or performance or lost or won)
    if previous and (those or (says_nothing_new and (filters or name) and not (focus or details))):
        fields = previous.model_dump(exclude_defaults=True)
        if "period" in filters:
            for key in _PERIOD_KEYS:
                fields.pop(key, None)
        fields.update(filters)
        if name:
            fields["name"] = name
        return one(**fields)

    # Deals, then results, then activities, then one customer, then lists
    if (why or rival) and (lost or rival or deal) and not name:
        return one("lost_deals", **period, **owner)
    if group and not name and not is_stage:
        return one("performance", group_by=group, **period)
    if deal or ((won or lost or is_stage) and not (lead or contact)):
        status = "lost" if lost else "won" if won else "open" if is_open or is_stage else None
        keep = ("min_amount", "max_amount", "sort", "limit", "stage")
        values = {key: filters[key] for key in keep if key in filters}
        if name and not (lost or won or is_open):
            status = None
        if closing:
            values["period_on"] = "expected_close"
        return one("find_deals", name=name, deal_status=status, **values, **period, **owner)
    if performance or (sales and not (lead or contact)):
        if details or performance or not name:
            return one("performance", name=name, **period, **owner)
    if is_activity and not focus:
        return one("find_activities", name=name, activity_type=activity, **period, **owner)
    lists = counted or filters.get("sort") or filters.get("no_contact_days")
    if name and not lists and not (lead and filters.keys() - {"owner"}):
        return one("customer", name=name, focus=focus)
    if contact and not lead and not filters.get("no_contact_days"):
        keep_sort = {key: filters[key] for key in ("sort", "limit") if key in filters}
        return one("find_contacts", name=name, **keep_sort, **period, **owner)
    if lead or filters.keys() - {*_PERIOD_KEYS, "owner"}:
        filters.pop("stage", None)
        if is_open and "lead_statuses" not in filters:
            filters["lead_statuses"] = ["new", "contacted", "qualified"]
        return one("find_leads", name=name, **filters)
    if details and not name:
        return one("performance", **period, **owner)
    if focus and not name:
        return one("customer", focus=focus)
    return one("help")
