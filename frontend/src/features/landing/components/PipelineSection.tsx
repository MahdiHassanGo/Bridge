import { Bell } from "lucide-react";
import { Reveal } from "@/features/landing/components/Motion";
import {
  CONTAINER,
  Eyebrow,
  HEADING,
  SUBHEADING,
} from "@/features/landing/components/ui";

// Invented demo deals, on the five stages of the product's default pipeline.
const STAGES = [
  {
    name: "New Lead",
    dot: "bg-slate-400",
    deals: [
      {
        title: "Office chairs, bulk order",
        customer: "Shahin Alam",
        amount: "৳2,500,000",
        owner: "SR",
      },
    ],
  },
  {
    name: "Contacted",
    dot: "bg-brand-accent",
    deals: [
      {
        title: "Gulshan shop deal",
        customer: "Karim Mia",
        amount: "৳14,000,000",
        owner: "MA",
      },
      {
        title: "Restaurant marketing",
        customer: "Farzana Haque",
        amount: "৳40,000",
        owner: "MA",
      },
    ],
  },
  {
    name: "Qualified",
    dot: "bg-emerald-500",
    deals: [
      {
        title: "Dhanmondi flat deal",
        customer: "Rahim Uddin",
        amount: "৳7,800,000",
        owner: "AR",
      },
    ],
  },
  {
    name: "Proposal Sent",
    dot: "bg-brand",
    deals: [
      {
        title: "Factory solar panels",
        customer: "Mitu Rahman",
        amount: "৳6,500,000",
        owner: "SR",
      },
    ],
  },
  {
    name: "Negotiation",
    dot: "bg-ink",
    deals: [
      {
        title: "Duplex in Bashundhara",
        customer: "Imran Hossain",
        amount: "৳21,000,000",
        owner: "MA",
      },
    ],
  },
];

// The reason names are the product's own. The counts are invented.
const LOSS_REASONS = [
  { reason: "Pricing Too High", count: 4 },
  { reason: "Chose a Competitor", count: 3 },
  { reason: "Budget Constraints", count: 2 },
  { reason: "Bad Timing", count: 1 },
];

const CARD =
  "rounded-2xl bg-white text-slate-900 shadow-xl shadow-blue-950/10 ring-1 ring-slate-900/5";

export function PipelineSection() {
  return (
    <section
      id="pipeline"
      data-nav="#product"
      className="scroll-mt-14 bg-emerald-50/60"
    >
      <div className={`${CONTAINER} py-20 lg:py-32`}>
        <Reveal className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-20">
          <div>
            <Eyebrow surface="brand">Sales pipeline</Eyebrow>
            <h2 className={HEADING}>See where every deal stands</h2>
          </div>
          <p className="max-w-xl text-lg leading-relaxed text-slate-700">
            Each deal sits on a board with five stages, from New Lead to
            Negotiation. Move it forward as the sale moves, then mark it won or
            lost. A deal that sits too long in one stage is flagged.
          </p>
        </Reveal>

        <figure className="mt-12 lg:mt-16">
          <Reveal from="tilt">
            <Board />
          </Reveal>
          <figcaption className="mt-5 text-sm text-slate-700">
            An example board with invented deals.
          </figcaption>
        </figure>

        <div className="mt-20 grid gap-x-20 gap-y-16 lg:mt-28 lg:grid-cols-2">
          <Reveal>
            <h3 className={SUBHEADING}>Know why deals are lost</h3>
            <p className="mt-4 max-w-lg text-lg leading-relaxed text-slate-700">
              A lost deal is saved with its reason. Lost Deal Analysis shows
              which reasons come up most and how losses move over time, and it
              exports the list as a CSV file.
            </p>
            <LossReasons />
          </Reveal>
          <Reveal delay={0.08}>
            <h3 className={SUBHEADING}>Nobody has to ask what changed</h3>
            <p className="mt-4 max-w-lg text-lg leading-relaxed text-slate-700">
              When someone else moves your deal to a new stage, Bridge sends you
              a notification right away.
            </p>
            <Notification />
          </Reveal>
        </div>
      </div>
    </section>
  );
}

/** A drawing of the pipeline board. The text beside it says the same in words. */
function Board() {
  return (
    <div
      aria-hidden="true"
      className={`grid grid-cols-2 gap-2.5 p-3 sm:gap-3 sm:p-5 md:grid-cols-3 lg:grid-cols-5 ${CARD}`}
    >
      {STAGES.map((stage) => (
        <div key={stage.name} className="min-w-0 rounded-xl bg-slate-100 p-2.5">
          <p className="flex items-center gap-2 px-1 text-sm font-semibold">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${stage.dot}`}
            />
            <span className="min-w-0 flex-1 leading-tight">{stage.name}</span>
            <span className="rounded-full bg-white px-2 py-0.5 text-xs font-medium tabular-nums text-slate-700">
              {stage.deals.length}
            </span>
          </p>
          <div className="mt-2.5 space-y-2">
            {stage.deals.map((deal) => (
              <div
                key={deal.title}
                className="rounded-lg bg-white p-3 shadow-sm ring-1 ring-slate-900/5"
              >
                <p className="text-sm font-semibold leading-snug">
                  {deal.title}
                </p>
                <p className="mt-1 truncate text-xs text-slate-600">
                  {deal.customer}
                </p>
                <p className="mt-2.5 flex items-center justify-between gap-2">
                  <span className="text-sm font-semibold tabular-nums">
                    {deal.amount}
                  </span>
                  <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-[0.625rem] font-semibold text-slate-700">
                    {deal.owner}
                  </span>
                </p>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

function LossReasons() {
  const most = Math.max(...LOSS_REASONS.map((row) => row.count));
  return (
    <div aria-hidden="true" className={`mt-10 max-w-lg p-5 sm:p-7 ${CARD}`}>
      <p className="text-lg font-semibold tracking-tight">Loss reasons</p>
      {LOSS_REASONS.map((row) => (
        <div key={row.reason} className="pt-4">
          <div className="flex justify-between gap-4 text-sm">
            <span className="font-medium">{row.reason}</span>
            <span className="tabular-nums text-slate-700">{row.count}</span>
          </div>
          <span
            className="mt-2 block h-2 rounded-full bg-blue-600"
            style={{ width: `${(row.count / most) * 100}%` }}
          />
        </div>
      ))}
    </div>
  );
}

/** The notification the product sends, with its own wording. */
function Notification() {
  return (
    <div
      aria-hidden="true"
      className={`mt-10 flex max-w-lg gap-4 p-5 sm:p-6 ${CARD}`}
    >
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-800">
        <Bell className="h-5 w-5" strokeWidth={1.75} />
      </span>
      <div className="min-w-0">
        <p className="font-semibold leading-snug">
          Deal moved to Negotiation: Duplex in Bashundhara
        </p>
        <p className="mt-1 text-sm text-slate-700">
          Sohel Rana moved this deal to Negotiation.
        </p>
        <p className="mt-2 text-xs text-slate-600">Just now</p>
      </div>
    </div>
  );
}
