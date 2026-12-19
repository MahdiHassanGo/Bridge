"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import { useLeadsQuery } from "@/features/leads/api";
import { LeadCreateForm } from "@/features/leads/components/LeadCreateForm";
import { ErrorBanner, SelectField } from "@/features/leads/components/fields";
import {
  LEAD_STATUSES,
  formatBudget,
  statusLabel,
  statusTone,
} from "@/features/leads/format";
import type { LeadStatus } from "@/types/leads";

export function LeadsBoard() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<LeadStatus | "">("");
  const [showForm, setShowForm] = useState(false);
  const deferredSearch = useDeferredValue(search);

  const leadsQuery = useLeadsQuery({ q: deferredSearch, status });
  const leads = leadsQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const hasFilters = search.trim() !== "" || status !== "";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Leads & Contacts
          </h1>
          <p className="text-sm text-slate-600">
            Every potential customer assigned to you or your team
          </p>
        </div>
        {showForm ? null : (
          <Button onClick={() => setShowForm(true)}>New lead</Button>
        )}
      </div>

      {showForm ? (
        <Card>
          <h2 className="mb-4 text-base font-medium text-slate-900">
            New lead
          </h2>
          <LeadCreateForm
            onCancel={() => setShowForm(false)}
            onCreated={(lead) => {
              setShowForm(false);
              router.push(`/leads/${lead.id}`);
            }}
          />
        </Card>
      ) : null}

      <Card className="flex flex-col gap-4">
        <div className="grid gap-4 md:grid-cols-[1fr_14rem]">
          <Input
            label="Search"
            type="search"
            name="q"
            placeholder="Name, phone, email, company or title"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            maxLength={100}
          />
          <SelectField
            label="Status"
            name="status"
            value={status}
            onChange={(event) =>
              setStatus(event.target.value as LeadStatus | "")
            }
          >
            <option value="">All statuses</option>
            {LEAD_STATUSES.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </SelectField>
        </div>

        <ErrorBanner
          message={
            leadsQuery.isError
              ? "Leads could not be loaded. Check that the API is running."
              : null
          }
        />

        {leadsQuery.isLoading ? (
          <p className="py-6 text-center text-sm text-slate-500">
            Loading leads...
          </p>
        ) : leads.length === 0 && !leadsQuery.isError ? (
          <p className="py-6 text-center text-sm text-slate-500">
            {hasFilters
              ? "No leads match this search."
              : "No leads yet. Create the first one with New lead."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] text-left text-sm">
              <thead>
                <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
                  <th scope="col" className="py-2 pr-4">Lead</th>
                  <th scope="col" className="py-2 pr-4">Customer</th>
                  <th scope="col" className="py-2 pr-4">Status</th>
                  <th scope="col" className="py-2 pr-4">Budget</th>
                  <th scope="col" className="py-2 pr-4">Source</th>
                  <th scope="col" className="py-2">Owner</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {leads.map((lead) => (
                  <tr key={lead.id}>
                    <td className="py-3 pr-4">
                      <Link
                        href={`/leads/${lead.id}`}
                        className="font-medium text-blue-700 hover:underline"
                      >
                        {lead.title}
                      </Link>
                    </td>
                    <td className="py-3 pr-4">
                      <p className="text-slate-900">{lead.contact.full_name}</p>
                      <p className="font-mono text-xs text-slate-500">
                        {lead.contact.primary_phone_e164 ??
                          lead.contact.primary_email ??
                          "No contact detail"}
                      </p>
                    </td>
                    <td className="py-3 pr-4">
                      <Badge tone={statusTone(lead.status)}>
                        {statusLabel(lead.status)}
                      </Badge>
                    </td>
                    <td className="py-3 pr-4 text-slate-700">
                      {formatBudget(lead)}
                    </td>
                    <td className="py-3 pr-4 text-slate-700">
                      {lead.source?.label ?? "Not set"}
                    </td>
                    <td className="py-3 text-slate-700">
                      {lead.owner?.full_name ?? "Unassigned"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {leadsQuery.hasNextPage ? (
          <div className="flex justify-center">
            <Button
              variant="secondary"
              onClick={() => void leadsQuery.fetchNextPage()}
              isLoading={leadsQuery.isFetchingNextPage}
            >
              {leadsQuery.isFetchingNextPage ? "Loading..." : "Load more"}
            </Button>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
