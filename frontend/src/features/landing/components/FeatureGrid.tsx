import type { ReactNode } from "react";
import {
  BellRing,
  Bot,
  ChartNoAxesColumn,
  ChevronDown,
  CopyCheck,
  Kanban,
  MessageSquarePlus,
  MessagesSquare,
  ScrollText,
  Search,
  ShieldCheck,
  TrendingDown,
  TriangleAlert,
  UserRoundCheck,
  type LucideIcon,
} from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Reveal } from "@/features/landing/components/Motion";

// Everything below is invented demo data, drawn with the labels the product uses.
const SOURCE_COLORS = {
  WhatsApp: "border-green-200 bg-green-100 text-green-800",
  Facebook: "border-indigo-200 bg-indigo-100 text-indigo-800",
  Referral: "border-rose-200 bg-rose-100 text-rose-800",
  "Walk-in": "border-yellow-200 bg-yellow-100 text-yellow-800",
};

type Source = keyof typeof SOURCE_COLORS;

const STATUSES = ["All", "New", "Contacted", "Qualified"];

const FOUND: Array<{
  title: string;
  customer: string;
  source: Source;
  status: ReactNode;
}> = [
  {
    title: "3 bed flat in Dhanmondi",
    customer: "Rahim Uddin",
    source: "WhatsApp",
    status: <Badge tone="accent">New</Badge>,
  },
  {
    title: "Flat in Uttara sector 7",
    customer: "Farzana Haque",
    source: "Facebook",
    status: <Badge>Contacted</Badge>,
  },
  {
    title: "Flat near Gulshan 1",
    customer: "Karim Mia",
    source: "Walk-in",
    status: <Badge tone="success">Qualified</Badge>,
  },
  {
    title: "Second flat for family",
    customer: "Mitu Rahman",
    source: "Referral",
    status: <Badge tone="accent">New</Badge>,
  },
];

const REPORT: Array<{ source: Source; leads: number; converted: string }> = [
  { source: "WhatsApp", leads: 20, converted: "25%" },
  { source: "Facebook", leads: 15, converted: "20%" },
  { source: "Referral", leads: 8, converted: "50%" },
];

const CARD =
  "rounded-xl bg-white text-slate-900 shadow-xl shadow-blue-950/10 ring-1 ring-slate-900/5";

interface Feature {
  icon: LucideIcon;
  title: string;
  text: string;
  /** Marks the three features that use AI. Each has more room further down the page. */
  isAi?: boolean;
}

const CAPTURE: Feature[] = [
  {
    icon: MessageSquarePlus,
    title: "Chat-to-Lead",
    text: "Paste a customer chat instead of typing the lead by hand.",
    isAi: true,
  },
  {
    icon: CopyCheck,
    title: "Catch duplicates early",
    text: "A phone number or email that is already saved brings up a notice.",
  },
  {
    icon: UserRoundCheck,
    title: "Assign an owner",
    text: "Team heads and admins can hand a lead to the right person.",
  },
  {
    icon: BellRing,
    title: "Instant notifications",
    text: "The new owner is told the moment a lead is assigned to them.",
  },
];

const MANAGE: Feature[] = [
  {
    icon: Search,
    title: "Search every inquiry",
    text: "Leads and their customers sit in one list, with filters to narrow it down.",
  },
  {
    icon: MessagesSquare,
    title: "Keep the full conversation",
    text: "Calls, meetings, emails, messages and notes stay with the lead.",
  },
  {
    icon: ScrollText,
    title: "Story So Far",
    text: "Read a short summary of a customer's history before you take over.",
    isAi: true,
  },
  {
    icon: ShieldCheck,
    title: "Control who sees what",
    text: "Sales reps, team heads and admins each get their own level of access.",
  },
];

const CLOSE: Feature[] = [
  {
    icon: Kanban,
    title: "Visual sales pipeline",
    text: "Drag each deal from one stage to the next on a board.",
  },
  {
    icon: TrendingDown,
    title: "Lost deal analysis",
    text: "Record why a deal was lost and see which reasons come up most.",
  },
  {
    icon: ChartNoAxesColumn,
    title: "Compare lead sources",
    text: "One report shows how many leads each source brought and how many converted.",
  },
  {
    icon: Bot,
    title: "CRM Assistant",
    text: "Ask a question about your sales in your own words.",
    isAi: true,
  },
];

/**
 * Twelve features in three rows, one for each job. Each row has one drawing, and it only shows
 * screens that exist in the product.
 */
export function FeatureGrid() {
  return (
    <div className="mt-14 space-y-20 lg:mt-20 lg:space-y-28">
      <Group title="Capture" features={CAPTURE}>
        <CaptureDetail />
      </Group>
      <Group title="Manage" features={MANAGE} isFlipped>
        <SearchDetail />
      </Group>
      <Group title="Close" features={CLOSE}>
        <ReportDetail />
      </Group>
    </div>
  );
}

interface GroupProps {
  title: string;
  features: Feature[];
  /** Puts the drawing on the left on wide screens. */
  isFlipped?: boolean;
  children: ReactNode;
}

function Group({ title, features, isFlipped = false, children }: GroupProps) {
  return (
    <div className="grid gap-8 lg:grid-cols-12 lg:gap-16">
      <Reveal
        className={`lg:col-span-5 lg:self-center ${isFlipped ? "lg:order-2" : ""}`}
      >
        <h3 className="text-3xl font-semibold tracking-tight">{title}</h3>
        <ul className="mt-5 divide-y divide-slate-200 border-t border-slate-200">
          {features.map(({ icon: Icon, title: name, text, isAi }) => (
            <li key={name} className="flex gap-4 py-5 last:pb-0">
              <Icon
                className="mt-0.5 h-6 w-6 shrink-0 text-blue-700"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <div>
                <div className="flex items-center gap-2.5">
                  <h4 className="text-lg font-semibold tracking-tight">
                    {name}
                  </h4>
                  {isAi ? (
                    <span className="rounded-md border border-blue-200 bg-blue-50 px-1.5 py-0.5 font-mono text-xs font-semibold text-blue-800">
                      AI
                    </span>
                  ) : null}
                </div>
                <p className="mt-1 text-pretty leading-relaxed text-slate-600">
                  {text}
                </p>
              </div>
            </li>
          ))}
        </ul>
      </Reveal>
      <Reveal delay={0.08} className="lg:col-span-7">
        <div
          aria-hidden="true"
          className="flex h-full items-center justify-center rounded-3xl bg-blue-50 p-4 sm:p-10 lg:min-h-[28rem]"
        >
          <div className="w-full max-w-xl">{children}</div>
        </div>
      </Reveal>
    </div>
  );
}

function SourceTag({ source }: { source: Source }) {
  return (
    <span
      className={`whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${SOURCE_COLORS[source]}`}
    >
      {source}
    </span>
  );
}

function SearchDetail() {
  return (
    <div className={`p-5 sm:p-7 ${CARD}`}>
      <p className="flex h-11 items-center gap-2.5 rounded-lg border border-slate-300 px-3.5">
        <Search className="h-4 w-4 text-slate-500" />
        flat
      </p>
      <div className="mt-3 flex flex-wrap gap-1.5 text-xs font-medium sm:gap-2 sm:text-sm">
        {STATUSES.map((status, index) => (
          <span
            key={status}
            className={`rounded-full border px-3 py-1 max-sm:last:hidden ${index === 0 ? "border-blue-700 bg-blue-700 text-white" : "border-slate-300 text-slate-700"}`}
          >
            {status}
          </span>
        ))}
      </div>
      <div className="mt-3 divide-y divide-slate-200">
        {FOUND.map((lead) => (
          <div
            key={lead.title}
            className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-3.5 last:pb-0"
          >
            <div>
              <p className="font-medium">{lead.title}</p>
              <p className="text-sm text-slate-600">{lead.customer}</p>
            </div>
            <div className="flex gap-2">
              <SourceTag source={lead.source} />
              {lead.status}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The part of the lead form where a repeated phone number is noticed. */
function CaptureDetail() {
  return (
    <div className={`space-y-5 p-5 text-sm sm:p-7 ${CARD}`}>
      <p className="text-lg font-semibold tracking-tight">New lead</p>
      <div className="grid gap-5 sm:grid-cols-2">
        <FakeField label="Customer name">Rahim Uddin</FakeField>
        <FakeField label="Phone">01712-345678</FakeField>
      </div>
      <div className="flex gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-900">
        <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" />
        <div>
          <p className="font-medium">
            This phone or email is already in the CRM.
          </p>
          <p className="mt-1">Rahim Uddin (owner: Arif Rahman)</p>
        </div>
      </div>
      <FakeField label="Assigned to">
        Arif Rahman
        <ChevronDown className="h-4 w-4 text-slate-500" />
      </FakeField>
    </div>
  );
}

function FakeField({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <div>
      <p className="text-slate-600">{label}</p>
      <p className="mt-1.5 flex h-11 items-center justify-between rounded-lg border border-slate-300 px-3.5 font-medium">
        {children}
      </p>
    </div>
  );
}

function ReportDetail() {
  const most = Math.max(...REPORT.map((row) => row.leads));
  return (
    <div className={`p-5 sm:p-7 ${CARD}`}>
      <p className="text-lg font-semibold tracking-tight">By lead source</p>
      <div className="mt-5 grid grid-cols-[1fr_auto_6.5rem] border-b border-slate-200 pb-3 text-sm text-slate-600">
        <span>Source</span>
        <span className="text-right">Leads</span>
        <span className="text-right">Converted</span>
      </div>
      {REPORT.map((row) => (
        <div key={row.source} className="pt-5">
          <div className="grid grid-cols-[1fr_auto_6.5rem] tabular-nums">
            <span className="font-medium">{row.source}</span>
            <span className="text-right">{row.leads}</span>
            <span className="text-right">{row.converted}</span>
          </div>
          <span
            className="mt-2.5 block h-2 rounded-full bg-blue-600"
            style={{ width: `${(row.leads / most) * 100}%` }}
          />
        </div>
      ))}
    </div>
  );
}
