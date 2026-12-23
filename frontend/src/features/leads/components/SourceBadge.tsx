import type { LeadSource } from "@/types/leads";

const FALLBACK = "bg-slate-100 text-slate-700 border-slate-200";

// One colour per source code from the lead_sources table. A new source stays grey until added here.
const SOURCE_CLASSES: Record<string, string> = {
  whatsapp: "bg-green-100 text-green-800 border-green-200",
  messenger: "bg-fuchsia-100 text-fuchsia-800 border-fuchsia-200",
  facebook: "bg-indigo-100 text-indigo-800 border-indigo-200",
  phone_call: "bg-orange-100 text-orange-800 border-orange-200",
  referral: "bg-rose-100 text-rose-800 border-rose-200",
  walk_in: "bg-yellow-100 text-yellow-800 border-yellow-200",
  website: "bg-cyan-100 text-cyan-800 border-cyan-200",
  other: FALLBACK,
};

export function SourceBadge({ source }: { source: LeadSource }) {
  return (
    <span
      className={`inline-flex items-center whitespace-nowrap rounded-md border px-2 py-0.5 text-xs font-medium ${
        SOURCE_CLASSES[source.code] ?? FALLBACK
      }`}
    >
      {source.label}
    </span>
  );
}
