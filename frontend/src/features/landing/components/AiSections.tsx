import {
  ArrowDown,
  ArrowRight,
  ClipboardCheck,
  Eye,
  Info,
  LockKeyhole,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Reveal } from "@/features/landing/components/Motion";
import {
  CONTAINER,
  Eyebrow,
  HEADING,
  SamplePicker,
  SampleTag,
  SUBHEADING,
} from "@/features/landing/components/ui";

/**
 * The two AI sections. Their samples are fixed, invented data and call nothing.
 * A sample is chosen with radio buttons and shown by CSS alone, so it also works without JavaScript.
 */

type SampleId = "banglish" | "bangla" | "english";

/** Words of the chat that a field was read from are marked. */
type ChatPart = string | { mark: string };

interface ReadField {
  label: string;
  /** null when the chat does not say it. */
  value: string | null;
  /** The words of the chat that the value came from. */
  from?: string;
  lang?: string;
}

interface ChatSample {
  id: SampleId;
  label: string;
  /** Language of the customer's words, for screen readers and fonts. */
  lang?: string;
  channel: string;
  channelClasses: string;
  messages: ChatPart[][];
  fields: ReadField[];
}

// The chats follow the product's own test cases in backend/tests/fixtures/chat_to_lead.
const CHAT_SAMPLES: ChatSample[] = [
  {
    id: "banglish",
    label: "Banglish",
    lang: "bn-Latn",
    channel: "WhatsApp",
    channelClasses: "border-green-200 bg-green-100 text-green-800",
    messages: [
      ["vai ", { mark: "3 bed er flat" }, " ta koto?"],
      ["budget ", { mark: "80 lakh" }, " er moddhe hole valo hoy."],
      [
        { mark: "sukrobar" },
        " bikale dekhte ashbo. amar number ",
        { mark: "01712-345678" },
      ],
    ],
    fields: [
      { label: "Customer name", value: null },
      { label: "Phone", value: "+8801712345678", from: "01712-345678" },
      { label: "Requirement", value: "3 bed er flat", lang: "bn-Latn" },
      { label: "Budget (BDT)", value: "Up to 8,000,000", from: "80 lakh" },
      { label: "Urgency", value: "High" },
      { label: "Follow-up", value: "The coming Friday", from: "sukrobar" },
      { label: "Customer's language", value: "Banglish" },
    ],
  },
  {
    id: "bangla",
    label: "বাংলা",
    lang: "bn",
    channel: "Messenger",
    channelClasses: "border-yellow-200 bg-yellow-100 text-yellow-800",
    messages: [
      ["আমার নাম ", { mark: "সালমা আক্তার" }, "।"],
      [
        "অফিসের জন্য ",
        { mark: "২০টা চেয়ার" },
        " দরকার। বাজেট ",
        { mark: "৫০ থেকে ৬০ হাজার" },
        " টাকা।",
      ],
      ["ফোন ", { mark: "০১৭০০০০০১০২" }],
    ],
    fields: [
      { label: "Customer name", value: "সালমা আক্তার", lang: "bn" },
      { label: "Phone", value: "+8801700000102", from: "০১৭০০০০০১০২" },
      { label: "Requirement", value: "২০টা চেয়ার", lang: "bn" },
      {
        label: "Budget (BDT)",
        value: "50,000 to 60,000",
        from: "৫০ থেকে ৬০ হাজার",
      },
      { label: "Urgency", value: null },
      { label: "Follow-up", value: null },
      { label: "Customer's language", value: "Bangla" },
    ],
  },
  {
    id: "english",
    label: "English",
    channel: "SMS",
    channelClasses: "border-slate-300 bg-slate-100 text-slate-800",
    messages: [
      [
        "Hi, my name is ",
        { mark: "Nadia Islam" },
        ". I am looking for a ",
        { mark: "3 bedroom apartment in Gulshan" },
        ".",
      ],
      [
        "My budget is around ",
        { mark: "1.5 crore" },
        ". Can I visit on ",
        { mark: "Friday at 4pm" },
        "?",
      ],
      ["My number is ", { mark: "+880 1700-000301" }],
    ],
    fields: [
      { label: "Customer name", value: "Nadia Islam" },
      { label: "Phone", value: "+8801700000301", from: "+880 1700-000301" },
      { label: "Requirement", value: "3 bedroom apartment in Gulshan" },
      { label: "Budget (BDT)", value: "Up to 15,000,000", from: "1.5 crore" },
      { label: "Urgency", value: "High" },
      {
        label: "Follow-up",
        value: "The coming Friday, 4:00 pm",
        from: "Friday at 4pm",
      },
      { label: "Customer's language", value: "English" },
    ],
  },
];

// Written out in full, because Tailwind only builds the class names it can find in the code.
const CHAT_SHOWN: Record<SampleId, string> = {
  banglish: "group-has-[#chat-sample-banglish:checked]/chat:grid",
  bangla: "group-has-[#chat-sample-bangla:checked]/chat:grid",
  english: "group-has-[#chat-sample-english:checked]/chat:grid",
};

const CHAT_FACTS = [
  {
    title: "Three languages",
    text: "English, Bangla and Banglish, even when one chat mixes them.",
  },
  {
    title: "Local amounts and days",
    text: "80 lakh is saved as 8,000,000, and sukrobar as the date of that Friday.",
  },
  {
    title: "Unsure fields stand out",
    text: "A field Bridge is not sure about is highlighted with a note to check it.",
  },
];

/** A sample slides up a little when it is chosen. It never starts invisible. */
const SLIDE_IN =
  "motion-safe:transition-transform motion-safe:duration-500 motion-safe:starting:translate-y-3";

/** Its bottom is covered by the rounded top of the next section. */
export function ChatToLeadSection() {
  return (
    <section
      id="ai"
      data-nav="#ai"
      className="scroll-mt-14 rounded-t-[2.5rem] bg-inverse pb-32 pt-20 text-white lg:rounded-t-[4rem] lg:pb-48 lg:pt-32"
    >
      <div className={CONTAINER}>
        <Reveal className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-20">
          <div>
            <Eyebrow surface="dark">AI: Chat-to-Lead</Eyebrow>
            <h2 className={HEADING}>
              Paste the chat. Bridge fills in the lead.
            </h2>
          </div>
          <p className="max-w-xl text-lg leading-relaxed text-slate-300">
            Copy a conversation from WhatsApp, Messenger or SMS into
            Chat-to-Lead. Bridge picks out the name, phone, requirement, budget,
            urgency and follow-up day, so nobody types them again.
          </p>
        </Reveal>

        <Reveal className="group/chat mt-12 lg:mt-16">
          <SamplePicker
            legend="Try a sample chat in"
            name="chat-sample"
            surface="dark"
            options={CHAT_SAMPLES.map(({ id, label, lang }) => ({
              id,
              label,
              lang: id === "bangla" ? lang : undefined,
            }))}
          />
          {CHAT_SAMPLES.map((sample) => (
            <div
              key={sample.id}
              data-sample={sample.id}
              className={`mt-6 hidden items-stretch gap-4 lg:grid-cols-[minmax(0,5fr)_auto_minmax(0,7fr)] lg:gap-6 ${CHAT_SHOWN[sample.id]} ${SLIDE_IN}`}
            >
              <ChatCard sample={sample} />
              <div
                aria-hidden="true"
                className="flex items-center justify-center"
              >
                <span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-accent text-ink">
                  <ArrowDown className="h-5 w-5 lg:hidden" />
                  <ArrowRight className="hidden h-5 w-5 lg:block" />
                </span>
              </div>
              <ReadCard sample={sample} />
            </div>
          ))}
          <p className="mt-5 text-sm text-slate-300">
            Sample only. These chats are invented, and this page sends nothing
            to any AI service.
          </p>
        </Reveal>

        <ul className="mt-14 grid gap-px overflow-hidden rounded-3xl bg-white/15 ring-1 ring-white/15 sm:grid-cols-3 lg:mt-20">
          {CHAT_FACTS.map((fact) => (
            <li key={fact.title} className="bg-inverse p-6 sm:p-8">
              <h3 className="text-xl font-semibold tracking-tight">
                {fact.title}
              </h3>
              <p className="mt-2 leading-relaxed text-slate-300">{fact.text}</p>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}

function ChatCard({ sample }: { sample: ChatSample }) {
  return (
    <div className="rounded-3xl border border-white/15 bg-white/5 p-5 sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-semibold tracking-tight">
          The customer wrote
        </h3>
        <span
          className={`rounded-md border px-2 py-0.5 text-xs font-medium ${sample.channelClasses}`}
        >
          {sample.channel}
        </span>
      </div>
      <ul lang={sample.lang} className="mt-5 space-y-3">
        {sample.messages.map((parts, index) => (
          <li
            key={index}
            className="w-fit max-w-[94%] rounded-2xl rounded-bl-md bg-white px-4 py-3 leading-relaxed text-ink"
          >
            {parts.map((part, partIndex) =>
              typeof part === "string" ? (
                part
              ) : (
                <mark
                  key={partIndex}
                  className="rounded bg-amber-200 px-1 py-0.5 text-ink"
                >
                  {part.mark}
                </mark>
              ),
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReadCard({ sample }: { sample: ChatSample }) {
  return (
    <div className="rounded-3xl bg-white p-5 text-slate-900 shadow-2xl shadow-black/25 sm:p-7">
      <div className="flex items-center justify-between gap-3">
        <h3 className="text-lg font-semibold tracking-tight">
          What Bridge read
        </h3>
        <SampleTag>Sample result</SampleTag>
      </div>
      <dl className="mt-4 divide-y divide-slate-200 border-y border-slate-200">
        {sample.fields.map((field) => (
          <div
            key={field.label}
            className="grid gap-x-4 gap-y-0.5 py-3 sm:grid-cols-[10.5rem_1fr]"
          >
            <dt className="text-sm text-slate-600 sm:pt-0.5">{field.label}</dt>
            <dd className="min-w-0 break-words">
              {field.value ? (
                <span lang={field.lang} className="font-medium">
                  {field.value}
                </span>
              ) : (
                <span className="text-slate-600">Not found in the chat</span>
              )}
              {field.from ? (
                <span className="mt-0.5 block font-mono text-xs text-slate-600">
                  from “<span lang={sample.lang}>{field.from}</span>”
                </span>
              ) : null}
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 text-sm leading-relaxed text-slate-600">
        In Bridge, your rep checks each field and then saves the lead.
      </p>
    </div>
  );
}

type StatusTone = "accent" | "neutral" | "success";

interface SampleLead {
  title: string;
  customer: string;
  status: string;
  tone: StatusTone;
  budget: string;
}

// The same invented leads as in the other examples on the page.
const LEADS: Record<"dhanmondi" | "uttara" | "gulshan" | "family", SampleLead> =
  {
    dhanmondi: {
      title: "3 bed flat in Dhanmondi",
      customer: "Rahim Uddin",
      status: "New",
      tone: "accent",
      budget: "BDT 80,00,000 to 95,00,000",
    },
    uttara: {
      title: "Flat in Uttara sector 7",
      customer: "Farzana Haque",
      status: "Contacted",
      tone: "neutral",
      budget: "BDT 50,00,000 to 70,00,000",
    },
    gulshan: {
      title: "Flat near Gulshan 1",
      customer: "Karim Mia",
      status: "Qualified",
      tone: "success",
      budget: "BDT 1,20,00,000 to 1,50,00,000",
    },
    family: {
      title: "Second flat for family",
      customer: "Mitu Rahman",
      status: "New",
      tone: "accent",
      budget: "BDT 60,00,000 to 75,00,000",
    },
  };

interface AskSample {
  id: SampleId;
  label: string;
  lang?: string;
  question: string;
  /** The sentences are the ones the assistant uses, from backend/app/services/ai/answer_text.py. */
  headline: string;
  total: string;
  records: SampleLead[];
}

const ASK_SAMPLES: AskSample[] = [
  {
    id: "banglish",
    label: "Banglish",
    lang: "bn-Latn",
    question: "amar koyta lead ache?",
    headline: "4 ta lead paowa geche.",
    total: "Mot budget (prottek lead er sorbocho): BDT 3,90,00,000",
    records: [LEADS.dhanmondi, LEADS.uttara, LEADS.gulshan, LEADS.family],
  },
  {
    id: "bangla",
    label: "বাংলা",
    lang: "bn",
    question: "এই মাসে কয়টা নতুন লিড এসেছে?",
    headline: "2টি লিড পাওয়া গেছে।",
    total: "মোট বাজেট (প্রতিটি লিডের সর্বোচ্চ): BDT 1,70,00,000",
    records: [LEADS.dhanmondi, LEADS.family],
  },
  {
    id: "english",
    label: "English",
    question: "Which leads had no contact for 7 days?",
    headline: "2 leads found.",
    total: "Total budget (the maximum of each lead): BDT 2,20,00,000",
    records: [LEADS.uttara, LEADS.gulshan],
  },
];

const ASK_SHOWN: Record<SampleId, string> = {
  english: "group-has-[#ask-sample-english:checked]/ask:block",
  bangla: "group-has-[#ask-sample-bangla:checked]/ask:block",
  banglish: "group-has-[#ask-sample-banglish:checked]/ask:block",
};

// Invented, like the lead it describes. The four lists are the ones Story So Far fills in.
const STORY = {
  summary:
    "Rahim Uddin wants a 3 bed flat in Dhanmondi and has visited it with his family. He asked about parking and the handover date, and he has not decided yet.",
  nextSteps: [
    "Send the parking details and the handover date.",
    "Call again after he has talked to his family.",
  ],
  lists: [
    {
      title: "Requirements",
      items: ["3 bed flat", "Prefers a south-facing balcony"],
    },
    { title: "Objections", items: [] },
    { title: "Decisions", items: ["Visited the flat with family"] },
    {
      title: "Open questions",
      items: ["Asked about parking and the handover date"],
    },
  ],
};

const IN_CHARGE: Array<{ icon: LucideIcon; title: string; text: string }> = [
  {
    icon: ClipboardCheck,
    title: "A person confirms every lead",
    text: "Chat-to-Lead saves nothing to your leads until someone has checked the form.",
  },
  {
    icon: Eye,
    title: "The assistant only looks things up",
    text: "It cannot add, change, send or delete anything in the CRM.",
  },
  {
    icon: LockKeyhole,
    title: "Access rules still apply",
    text: "An answer uses only the records that the person asking is allowed to see.",
  },
  {
    icon: Info,
    title: "You are told when Gemini is used",
    text: "Bridge shows a notice wherever your text goes to Google Gemini.",
  },
];

const PANEL =
  "rounded-3xl bg-white p-5 shadow-xl shadow-blue-950/10 ring-1 ring-slate-900/5 sm:p-8";

/** Its rounded top overlaps the section above. */
export function AssistantSection() {
  return (
    <section
      id="assistant"
      data-nav="#ai"
      className="relative z-10 -mt-10 scroll-mt-14 rounded-t-[2.5rem] bg-blue-50 lg:-mt-16 lg:rounded-t-[4rem]"
    >
      <div className={`${CONTAINER} py-20 lg:py-28`}>
        <Reveal className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-20">
          <div>
            <Eyebrow>AI: CRM Assistant and Story So Far</Eyebrow>
            <h2 className={HEADING}>
              Ask a question. Catch up on any customer.
            </h2>
          </div>
          <p className="max-w-xl text-lg leading-relaxed text-slate-700">
            Two more jobs the AI takes off your team: finding an answer in the
            records, and catching up on a customer someone else was handling.
          </p>
        </Reveal>

        <div className="mt-12 grid gap-6 lg:mt-16 lg:grid-cols-12">
          <Reveal className="lg:col-span-7">
            <AssistantPanel />
          </Reveal>
          <Reveal delay={0.08} className="lg:col-span-5">
            <StoryPanel />
          </Reveal>
        </div>

        <Reveal className="mt-16 lg:mt-24">
          <h3 className={SUBHEADING}>You stay in charge</h3>
          <ul className="mt-8 grid gap-x-10 gap-y-8 sm:grid-cols-2 lg:grid-cols-4">
            {IN_CHARGE.map(({ icon: Icon, title, text }) => (
              <li key={title} className="border-t border-slate-300 pt-5">
                <Icon
                  className="h-6 w-6 text-blue-700"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <h4 className="mt-4 text-lg font-semibold tracking-tight">
                  {title}
                </h4>
                <p className="mt-1.5 text-pretty leading-relaxed text-slate-700">
                  {text}
                </p>
              </li>
            ))}
          </ul>
        </Reveal>
      </div>
    </section>
  );
}

function AssistantPanel() {
  return (
    <article className={`group/ask h-full ${PANEL}`}>
      <div className="flex items-start justify-between gap-3">
        <h3 className={SUBHEADING}>CRM Assistant</h3>
        <SampleTag />
      </div>
      <p className="mt-3 max-w-xl text-lg leading-relaxed text-slate-700">
        Ask about your leads, customers, deals, activities and sales results.
        The answer comes back in the language of the question, with the records
        it used.
      </p>
      <div className="mt-6">
        <SamplePicker
          legend="Ask in"
          name="ask-sample"
          options={ASK_SAMPLES.map(({ id, label, lang }) => ({
            id,
            label,
            lang: id === "bangla" ? lang : undefined,
          }))}
        />
      </div>
      {ASK_SAMPLES.map((sample) => (
        <div
          key={sample.id}
          data-sample={sample.id}
          className={`mt-6 hidden ${ASK_SHOWN[sample.id]} ${SLIDE_IN}`}
        >
          <p
            lang={sample.lang}
            className="ml-auto w-fit max-w-[88%] rounded-2xl rounded-br-md bg-blue-700 px-4 py-2.5 text-white"
          >
            {sample.question}
          </p>
          <p className="mt-5 font-mono text-xs font-medium uppercase tracking-wider text-slate-600">
            CRM Assistant
          </p>
          <div lang={sample.lang}>
            <p className="mt-2 text-lg font-semibold text-slate-900">
              {sample.headline}
            </p>
            <p className="mt-1 text-slate-700">{sample.total}</p>
          </div>
          <p className="mt-4 text-xs text-slate-600">
            Records used · {sample.records.length}
          </p>
          <ul className="mt-2 divide-y divide-slate-200 rounded-xl border border-slate-200">
            {sample.records.map((lead) => (
              <li
                key={lead.title}
                className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 px-3.5 py-2.5"
              >
                <div className="min-w-0">
                  <p className="font-medium">{lead.title}</p>
                  <p className="text-xs text-slate-600">
                    Lead · {lead.customer}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <Badge tone={lead.tone}>{lead.status}</Badge>
                  <span className="text-xs tabular-nums text-slate-700">
                    {lead.budget}
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </article>
  );
}

function StoryPanel() {
  return (
    <article className={`h-full ${PANEL}`}>
      <div className="flex items-start justify-between gap-3">
        <h3 className={SUBHEADING}>Story So Far</h3>
        <SampleTag />
      </div>
      <p className="mt-3 text-lg leading-relaxed text-slate-700">
        One click on a lead or a deal drafts a handover from its calls,
        meetings, messages and notes, whether they are written in English,
        Bangla or Banglish.
      </p>
      <div className="mt-6 space-y-4 rounded-2xl border border-slate-200 p-4 text-sm text-slate-700 sm:p-5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
          <span className="font-medium text-slate-800">3 interactions</span>
          <Badge>Call</Badge>
          <Badge>Meeting</Badge>
          <Badge>Note</Badge>
        </div>
        <p className="leading-relaxed text-slate-800">{STORY.summary}</p>
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-3.5">
          <p className="text-xs font-semibold text-slate-900">
            Suggested next steps
          </p>
          <ul className="mt-1.5 list-disc space-y-1 pl-4 text-slate-800">
            {STORY.nextSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ul>
        </div>
        <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          {STORY.lists.map((list) => (
            <div
              key={list.title}
              className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3.5"
            >
              <dt className="font-semibold text-slate-900">{list.title}</dt>
              <dd className="mt-1.5">
                {list.items.length ? (
                  <ul className="list-disc space-y-1 pl-4 text-slate-800">
                    {list.items.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                  </ul>
                ) : (
                  <span className="text-xs text-slate-600">None noted.</span>
                )}
              </dd>
            </div>
          ))}
        </dl>
        <p className="text-xs text-slate-600">Review before handing over.</p>
      </div>
    </article>
  );
}
