import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { LeadScoreBadge } from "@/features/lead-scoring/components/LeadScoreBadge";
import { SourceBadge } from "@/features/leads/components/SourceBadge";
import {
  formatBudget,
  formatDate,
  statusLabel,
  statusTone,
} from "@/features/leads/format";
import type { Lead } from "@/types/leads";

function contactLine(lead: Lead): string {
  return (
    lead.contact.primary_phone_e164 ??
    lead.contact.primary_email ??
    "No contact detail"
  );
}

export function LeadTable({ leads }: { leads: Lead[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="bg-slate-50 text-xs font-medium text-slate-600">
          <tr className="border-y border-slate-200">
            <th scope="col" className="py-2.5 pl-6 pr-4">Lead</th>
            <th scope="col" className="py-2.5 pr-4">Customer</th>
            <th scope="col" className="py-2.5 pr-4">Status</th>
            <th scope="col" className="py-2.5 pr-4">Budget</th>
            <th scope="col" className="hidden py-2.5 pr-4 xl:table-cell">Source</th>
            <th scope="col" className="py-2.5 pr-6">Owner</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {leads.map((lead) => (
            <tr key={lead.id} className="transition-colors hover:bg-slate-100">
              <td className="py-3 pl-6 pr-4">
                <Link
                  href={`/leads/${lead.id}`}
                  className="font-medium text-slate-900 hover:text-blue-700 hover:underline"
                >
                  {lead.title}
                </Link>
                <p className="mt-0.5 text-xs text-slate-500">
                  Added {formatDate(lead.created_at)}
                </p>
              </td>
              <td className="py-3 pr-4">
                <p className="text-slate-900">{lead.contact.full_name}</p>
                <p className="mt-0.5 font-mono text-xs text-slate-500">
                  {contactLine(lead)}
                </p>
              </td>
              <td className="py-3 pr-4">
                <div className="flex flex-wrap items-center gap-1.5">
                  <Badge tone={statusTone(lead.status)}>
                    {statusLabel(lead.status)}
                  </Badge>
                  <LeadScoreBadge score={lead.score} band={lead.score_band} />
                </div>
              </td>
              <td className="py-3 pr-4 tabular-nums text-slate-700">
                {formatBudget(lead)}
              </td>
              <td className="hidden py-3 pr-4 text-slate-700 xl:table-cell">
                {lead.source ? (
                  <SourceBadge source={lead.source} />
                ) : (
                  <span className="text-slate-500">Not set</span>
                )}
              </td>
              <td className="py-3 pr-6 text-slate-700">
                {lead.owner?.full_name ?? (
                  <span className="text-slate-500">Unassigned</span>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Phone layout: the whole card opens the lead, and no column is cut off. */
export function LeadCards({ leads }: { leads: Lead[] }) {
  return (
    <ul className="divide-y divide-slate-200 border-t border-slate-200">
      {leads.map((lead) => (
        <li key={lead.id} className="relative px-4 py-4 active:bg-slate-50">
          <div className="flex items-start justify-between gap-3">
            <Link
              href={`/leads/${lead.id}`}
              className="min-w-0 break-words font-medium text-slate-900 after:absolute after:inset-0"
            >
              {lead.title}
            </Link>
            <span className="flex shrink-0 flex-wrap items-center justify-end gap-1.5">
              <LeadScoreBadge score={lead.score} band={lead.score_band} />
              <Badge tone={statusTone(lead.status)}>
                {statusLabel(lead.status)}
              </Badge>
            </span>
          </div>
          <p className="mt-1 break-words text-sm text-slate-700">
            {lead.contact.full_name}
          </p>
          <p className="break-all font-mono text-xs text-slate-500">
            {contactLine(lead)}
          </p>
          <p className="mt-2 text-sm font-medium tabular-nums text-slate-900">
            {formatBudget(lead)}
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>{lead.owner?.full_name ?? "Unassigned"}</span>
            {lead.source ? <SourceBadge source={lead.source} /> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

export function LeadListSkeleton() {
  return (
    <div className="border-t border-slate-200">
      <p className="sr-only">Loading leads...</p>
      <div aria-hidden="true" className="animate-pulse divide-y divide-slate-200">
        {[0, 1, 2, 3, 4].map((row) => (
          <div key={row} className="flex items-center gap-6 px-4 py-4 md:px-6">
            <div className="flex flex-1 flex-col gap-2">
              <div className="h-3.5 w-2/3 rounded bg-slate-200" />
              <div className="h-3 w-1/3 rounded bg-slate-100" />
            </div>
            <div className="h-5 w-20 rounded bg-slate-100" />
            <div className="hidden h-3.5 w-40 rounded bg-slate-100 md:block" />
          </div>
        ))}
      </div>
    </div>
  );
}
