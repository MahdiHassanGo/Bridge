"""Every sentence the assistant can say, in English, Bangla and Banglish.

Values such as statuses and sources keep the words used on the other Bridge pages.
"""

from datetime import date
from decimal import Decimal

from app.services.ai.chat_plan import AnswerLanguage

_LANGUAGES: tuple[AnswerLanguage, ...] = ("en", "bn", "banglish")

TEXT: dict[str, tuple[str, str, str]] = {
    # Headlines
    "leads": ("{n} leads found.", "{n}টি লিড পাওয়া গেছে।", "{n} ta lead paowa geche."),
    "lead_one": ("1 lead found.", "1টি লিড পাওয়া গেছে।", "1 ta lead paowa geche."),
    "no_leads": (
        "No leads match this question.",
        "এই প্রশ্নের সাথে মেলে এমন কোনো লিড নেই।",
        "Ei question er sathe mele emon kono lead nei.",
    ),
    "contacts": (
        "{n} customers found.",
        "{n} জন কাস্টমার পাওয়া গেছে।",
        "{n} jon customer paowa geche.",
    ),
    "contact_one": (
        "1 customer found.",
        "1 জন কাস্টমার পাওয়া গেছে।",
        "1 jon customer paowa geche.",
    ),
    "no_contacts": (
        "No customers match this question.",
        "এই প্রশ্নের সাথে মেলে এমন কোনো কাস্টমার নেই।",
        "Ei question er sathe mele emon kono customer nei.",
    ),
    "deals": ("{n} deals found.", "{n}টি ডিল পাওয়া গেছে।", "{n} ta deal paowa geche."),
    "deal_one": ("1 deal found.", "1টি ডিল পাওয়া গেছে।", "1 ta deal paowa geche."),
    "no_deals": (
        "No deals match this question.",
        "এই প্রশ্নের সাথে মেলে এমন কোনো ডিল নেই।",
        "Ei question er sathe mele emon kono deal nei.",
    ),
    "activities": (
        "{n} activities found.",
        "{n}টি কার্যক্রম পাওয়া গেছে।",
        "{n} ta activity paowa geche.",
    ),
    "activity_one": (
        "1 activity found.",
        "1টি কার্যক্রম পাওয়া গেছে।",
        "1 ta activity paowa geche.",
    ),
    "no_activities": (
        "No logged activities match this question.",
        "এই প্রশ্নের সাথে মেলে এমন কোনো কার্যক্রম লেখা নেই।",
        "Ei question er sathe mele emon kono activity lekha nei.",
    ),
    "showing": ("Showing {n} of them.", "এখানে {n}টি দেখানো হলো।", "Ekhane {n} ta dekhano holo."),
    "total_value": ("Total value: {v}", "মোট মূল্য: {v}", "Mot value: {v}"),
    "no_amount": (
        "{n} of them have no amount, so they are not in the total.",
        "{n}টির টাকার পরিমাণ লেখা নেই, তাই মোটের মধ্যে ধরা হয়নি।",
        "{n} tar amount lekha nei, tai mot e dhora hoyni.",
    ),
    "total_budget": (
        "Total budget (the maximum of each lead): {v}",
        "মোট বাজেট (প্রতিটি লিডের সর্বোচ্চ): {v}",
        "Mot budget (prottek lead er sorbocho): {v}",
    ),
    "no_budget": (
        "{n} of them have no budget, so they are not in the total.",
        "{n}টির বাজেট লেখা নেই, তাই মোটের মধ্যে ধরা হয়নি।",
        "{n} tar budget lekha nei, tai mot e dhora hoyni.",
    ),
    "highest": ("The highest amount is:", "সবচেয়ে বেশি পরিমাণ:", "Sobcheye beshi amount:"),
    "lowest": ("The lowest amount is:", "সবচেয়ে কম পরিমাণ:", "Sobcheye kom amount:"),
    "newest": ("The latest one is:", "সবচেয়ে নতুন:", "Sobcheye notun:"),
    "oldest": ("The oldest one is:", "সবচেয়ে পুরোনো:", "Sobcheye purono:"),
    "by_status": ("By status: {v}", "স্ট্যাটাস অনুযায়ী: {v}", "Status onujayi: {v}"),
    "name_missing": (
        "I could not find “{name}” in the records you can see.",
        "আপনি যেসব রেকর্ড দেখতে পারেন তার মধ্যে “{name}” পাওয়া যায়নি।",
        "Apni jesob record dekhte paren tar moddhe “{name}” paowa jayni.",
    ),
    "which_customer": (
        "{n} customers match. Which one do you mean?",
        "{n} জন কাস্টমার মিলেছে। কার কথা বলছেন?",
        "{n} jon customer mileche. Kar kotha bolchen?",
    ),
    "who": (
        "Which customer or lead do you mean? Please write the name.",
        "কোন কাস্টমার বা লিডের কথা বলছেন? নামটি লিখুন।",
        "Kon customer ba lead er kotha bolchen? Naam ta likhun.",
    ),
    "bad_amount": (
        "I could not read the amount “{name}”. Try it like “50 lakh” or “500000”.",
        "“{name}” পরিমাণটি বুঝতে পারিনি। “50 লাখ” বা “500000” এভাবে লিখুন।",
        "“{name}” amount ta bujhte parini. “50 lakh” ba “500000” evabe likhun.",
    ),
    "not_covered": (
        "I could not use this part of your question: “{name}”.",
        "আপনার প্রশ্নের এই অংশটি ব্যবহার করতে পারিনি: “{name}”।",
        "Apnar question er ei ongsho ta use korte parini: “{name}”.",
    ),
    # Labels
    "phone": ("Phone", "ফোন", "Phone"),
    "email": ("Email", "ইমেইল", "Email"),
    "company": ("Company", "কোম্পানি", "Company"),
    "budget": ("Budget", "বাজেট", "Budget"),
    "status": ("Status", "স্ট্যাটাস", "Status"),
    "source": ("Source", "সোর্স", "Source"),
    "owner": ("Owner", "দায়িত্বে", "Owner"),
    "requirement": ("Requirement", "চাহিদা", "Requirement"),
    "last_contact": ("Last contact", "শেষ যোগাযোগ", "Shesh jogajog"),
    "lead": ("Lead", "লিড", "Lead"),
    "deal": ("Deal", "ডিল", "Deal"),
    "stage": ("Stage", "পর্যায়", "Stage"),
    "amount": ("Amount", "পরিমাণ", "Amount"),
    "reason": ("Reason", "কারণ", "Karon"),
    "competitor": ("Competitor", "প্রতিযোগী", "Competitor"),
    "expected_close": ("Expected close", "সম্ভাব্য ক্লোজ", "Expected close"),
    "closed_on": ("Closed", "ক্লোজ হয়েছে", "Close hoyeche"),
    "name": ("Name", "নাম", "Naam"),
    "period": ("Dates", "তারিখ", "Tarikh"),
    "converted_period": ("Converted", "কনভার্ট হওয়ার তারিখ", "Convert howar tarikh"),
    "created": ("Created", "তৈরির তারিখ", "Toirir tarikh"),
    "type": ("Type", "ধরন", "Type"),
    "no_contact": ("No contact for", "যোগাযোগ নেই", "Jogajog nei"),
    "days": ("{n} days or more", "{n} দিন বা বেশি", "{n} din ba beshi"),
    "at_least": ("{v} or more", "{v} বা বেশি", "{v} ba beshi"),
    "at_most": ("{v} or less", "{v} বা কম", "{v} ba kom"),
    "all_time": ("All time", "সব সময়", "Sob somoy"),
    "not_set": ("not recorded", "লেখা নেই", "lekha nei"),
    "me": ("you", "আপনি", "apni"),
    "unassigned": ("Unassigned", "কেউ দায়িত্বে নেই", "Keu dayitte nei"),
    # Performance
    "overview": ("Sales summary", "সেলসের সারাংশ", "Sales er summary"),
    "conversion": (
        "Conversion rate: {v} ({a} of {b} leads converted)",
        "কনভার্শন রেট: {v} ({b}টি লিডের মধ্যে {a}টি কনভার্ট হয়েছে)",
        "Conversion rate: {v} ({b} ta lead er moddhe {a} ta convert hoyeche)",
    ),
    "leads_line": ("Leads: {n} ({v})", "লিড: {n} ({v})", "Lead: {n} ({v})"),
    "open_line": ("Open deals: {n}, {v}", "খোলা ডিল: {n}, {v}", "Open deal: {n}, {v}"),
    "won_line": ("Won deals: {n}, {v}", "জেতা ডিল: {n}, {v}", "Jeta deal: {n}, {v}"),
    "lost_line": ("Lost deals: {n}, {v}", "হারানো ডিল: {n}, {v}", "Harano deal: {n}, {v}"),
    "win_rate": (
        "Win rate: {v} of closed deals",
        "জেতার হার: ক্লোজ হওয়া ডিলের {v}",
        "Jetar rate: close howa deal er {v}",
    ),
    "insight_source": (
        "Top lead source: {name} ({n} leads)",
        "সবচেয়ে বেশি লিডের সোর্স: {name} ({n}টি)",
        "Sobcheye beshi lead er source: {name} ({n} ta)",
    ),
    "insight_waiting": (
        "{n} active leads have had no contact for 7 days or more",
        "{n}টি চলমান লিডের সাথে 7 দিন বা বেশি যোগাযোগ হয়নি",
        "{n} ta cholman lead er sathe 7 din ba beshi jogajog hoyni",
    ),
    "insight_reason": (
        "Most common loss reason: {name} ({n})",
        "ডিল হারানোর প্রধান কারণ: {name} ({n})",
        "Deal haranor prodhan karon: {name} ({n})",
    ),
    "ranked_rep": (
        "Sales reps, best first by won deal amount, then converted leads:",
        "সেলস রেপ, জেতা ডিলের টাকা ও তারপর কনভার্ট হওয়া লিড অনুযায়ী সাজানো:",
        "Sales rep, jeta deal er taka ar tarpor converted lead onujayi sajano:",
    ),
    "ranked_source": (
        "Lead sources, most leads first:",
        "লিডের সোর্স, বেশি থেকে কম:",
        "Lead er source, beshi theke kom:",
    ),
    "ranked_status": ("Leads by status:", "স্ট্যাটাস অনুযায়ী লিড:", "Status onujayi lead:"),
    "ranked_team": (
        "Teams, best first by won deal amount, then converted leads:",
        "টিম, জেতা ডিলের টাকা ও তারপর কনভার্ট হওয়া লিড অনুযায়ী সাজানো:",
        "Team, jeta deal er taka ar tarpor converted lead onujayi sajano:",
    ),
    "n_leads": ("{n} leads", "{n}টি লিড", "{n} ta lead"),
    "n_leads_one": ("1 lead", "1টি লিড", "1 ta lead"),
    "row": (
        "{name}: {n}, {a} converted ({v})",
        "{name}: {n}, {a}টি কনভার্ট ({v})",
        "{name}: {n}, {a} ta convert ({v})",
    ),
    "row_won": (
        ", won deals: {n}, {v}",
        ", {n}টি ডিল জিতেছে, {v}",
        ", {n} ta deal jiteche, {v}",
    ),
    "only_yours": (
        "You can see only your own records, so others are not in this comparison.",
        "আপনি শুধু নিজের রেকর্ড দেখতে পারেন, তাই অন্যরা এই তুলনায় নেই।",
        "Apni shudhu nijer record dekhte paren, tai onnora ei tulonay nei.",
    ),
    "losses": ("{n} lost deals. Reasons:", "{n}টি ডিল হারানো। কারণ:", "{n} ta deal harano. Karon:"),
    "competitors": ("Competitors named:", "যেসব প্রতিযোগীর নাম আছে:", "Je competitor der naam ache:"),
    # Things the assistant does not do
    "lead_scores": (
        "Lead scores and Hot, Warm or Cold leads are not available in Bridge yet. "
        "You can ask for the leads with the highest budget, or without recent contact.",
        "লিড স্কোর এবং Hot, Warm বা Cold লিড এখনো Bridge-এ নেই। "
        "সবচেয়ে বেশি বাজেটের লিড বা অনেকদিন যোগাযোগ নেই এমন লিড জানতে চাইতে পারেন।",
        "Lead score ar Hot, Warm ba Cold lead ekhono Bridge e nei. "
        "Sobcheye beshi budget er lead ba onekdin jogajog nei emon lead jante chaite paren.",
    ),
    "follow_ups": (
        "Follow-up tasks and reminders are not available in Bridge yet. "
        "You can ask which leads had no contact for 7 days.",
        "ফলো-আপ টাস্ক ও রিমাইন্ডার এখনো Bridge-এ নেই। কোন লিডের সাথে 7 দিন যোগাযোগ হয়নি তা জানতে চাইতে পারেন।",
        "Follow-up task ar reminder ekhono Bridge e nei. "
        "Kon lead er sathe 7 din jogajog hoyni ta jante chaite paren.",
    ),
    "quotations": (
        "Quotations are not available in Bridge yet.",
        "কোটেশন এখনো Bridge-এ নেই।",
        "Quotation ekhono Bridge e nei.",
    ),
    "todays_plan": (
        "Today's Plan is not available in Bridge yet. "
        "You can ask which leads had no contact for 7 days.",
        "Today's Plan এখনো Bridge-এ নেই। কোন লিডের সাথে 7 দিন যোগাযোগ হয়নি তা জানতে চাইতে পারেন।",
        "Today's Plan ekhono Bridge e nei. "
        "Kon lead er sathe 7 din jogajog hoyni ta jante chaite paren.",
    ),
    "notifications": (
        "Notifications are not available in Bridge yet.",
        "নোটিফিকেশন এখনো Bridge-এ নেই।",
        "Notification ekhono Bridge e nei.",
    ),
    "change_request": (
        "I can only look things up. I cannot add, change, send or delete anything. "
        "Please do it on the lead's own page.",
        "আমি শুধু তথ্য খুঁজে দিতে পারি। কিছু যোগ, পরিবর্তন, পাঠানো বা ডিলিট করতে পারি না। "
        "লিডের নিজের পেজ থেকে করুন।",
        "Ami shudhu tottho khuje dite pari. Kichu add, change, send ba delete korte pari na. "
        "Lead er nijer page theke korun.",
    ),
    "thanks": (
        "You are welcome. Ask me anything else about your CRM.",
        "আপনাকে স্বাগতম। সিআরএম নিয়ে আর কিছু জানতে চাইলে জিজ্ঞেস করুন।",
        "Apnake shagotom. CRM niye ar kichu jante chaile jiggesh korun.",
    ),
    "help": (
        "I answer questions about your leads, customers, deals, activities and sales results. "
        "For example:\n- How many new leads came this month?\n- What is Rahim's phone number?\n"
        "- Which leads had no contact for 7 days?\n- Why are we losing deals?",
        "আমি আপনার লিড, কাস্টমার, ডিল, কার্যক্রম ও সেলসের ফলাফল নিয়ে প্রশ্নের উত্তর দিই। যেমন:\n"
        "- এই মাসে কয়টা নতুন লিড এসেছে?\n- রহিমের ফোন নম্বর কত?\n"
        "- কোন লিডের সাথে 7 দিন যোগাযোগ হয়নি?\n- আমরা ডিল হারাচ্ছি কেন?",
        "Ami apnar lead, customer, deal, activity ar sales result niye question er answer dei. "
        "Jemon:\n- Ei mashe koyta notun lead eseche?\n- Rahim er phone number koto?\n"
        "- Kon lead er sathe 7 din jogajog hoyni?\n- Amra deal harachchi keno?",
    ),
}


class Words:
    """The texts above in one language."""

    def __init__(self, language: AnswerLanguage) -> None:
        self._index = _LANGUAGES.index(language)

    def __call__(self, key: str, **values: object) -> str:
        return TEXT[key][self._index].format(**values)

    def count(self, many: str, one: str, none: str, total: int) -> str:
        return self({0: none, 1: one}.get(total, many), n=total)


def group_digits(amount: Decimal) -> str:
    """South Asian grouping, as on the other pages: 8000000 becomes 80,00,000."""
    text = f"{amount:.2f}".removesuffix(".00")
    whole, _, fraction = text.partition(".")
    head, tail = whole[:-3], whole[-3:]
    while head:
        head, tail = head[:-2], f"{head[-2:]},{tail}"
    return f"{tail}.{fraction}" if fraction else tail


def money(amount: Decimal | None, currency: str = "BDT") -> str | None:
    return None if amount is None else f"{currency} {group_digits(amount)}"


def money_totals(totals: dict[str, Decimal]) -> str:
    """One amount per currency. Different currencies are never added together."""
    return " + ".join(money(value, code) or "" for code, value in sorted(totals.items())) or "BDT 0"


def day(value: date) -> str:
    return f"{value.day} {value:%b %Y}"


def clean(text: str | None, limit: int = 160) -> str:
    """CRM text on one line, so it cannot look like a part of the answer."""
    flat = " ".join((text or "").split())
    return flat if len(flat) <= limit else f"{flat[: limit - 3].rstrip()}..."
