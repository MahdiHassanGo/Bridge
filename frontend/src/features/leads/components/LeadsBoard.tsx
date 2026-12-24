"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { MessageSquarePlus, Plus, Search, Users } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Input } from "@/components/ui/Input";
import {
  useAssignableUsersQuery,
  useLeadSourcesQuery,
  useLeadsQuery,
} from "@/features/leads/api";
import {
  LeadCards,
  LeadListSkeleton,
  LeadTable,
} from "@/features/leads/components/LeadList";
import { NewLeadPanel } from "@/features/leads/components/NewLeadPanel";
import { PrioritizedLeads } from "@/features/lead-scoring/components/PrioritizedLeads";
import { ErrorBanner, SelectField } from "@/features/leads/components/fields";
import { LEAD_STATUSES } from "@/features/leads/format";
import { useMediaQuery } from "@/features/leads/useMediaQuery";
import { useAuthStore } from "@/stores/auth-store";
import type { LeadStatus } from "@/types/leads";

const STATUS_FILTERS: Array<{ value: LeadStatus | ""; label: string }> = [
  { value: "", label: "All" },
  ...LEAD_STATUSES,
];

export function LeadsBoard() {
  const router = useRouter();
  const role = useAuthStore((state) => state.user?.role);
  // A rep only ever sees their own leads, so an owner filter would do nothing for them.
  const canFilterOwner = role === "admin" || role === "manager";
  const isWide = useMediaQuery("(min-width: 768px)");

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<LeadStatus | "">("");
  const [sourceId, setSourceId] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [showPriority, setShowPriority] = useState(false);
  const deferredSearch = useDeferredValue(search);

  const sourcesQuery = useLeadSourcesQuery();
  const usersQuery = useAssignableUsersQuery(canFilterOwner);
  const leadsQuery = useLeadsQuery({
    q: deferredSearch,
    status,
    source_id: sourceId,
    owner_id: ownerId,
  });
  const leads = leadsQuery.data?.pages.flatMap((page) => page.items) ?? [];
  const hasFilters =
    search.trim() !== "" || status !== "" || sourceId !== "" || ownerId !== "";

  function clearFilters() {
    setSearch("");
    setStatus("");
    setSourceId("");
    setOwnerId("");
  }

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
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={showPriority ? "primary" : "secondary"}
            onClick={() => setShowPriority((value) => !value)}
            className="flex-1 whitespace-nowrap"
          >
            {showPriority ? "Back to all leads" : "Priority view"}
          </Button>
          <Link
            href="/leads/capture"
            className="inline-flex h-10 flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-lg border border-field bg-white px-4 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
          >
            <MessageSquarePlus className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            New lead from chat
          </Link>
          <Button
            onClick={() => setShowForm(true)}
            className="flex-1 whitespace-nowrap"
          >
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            New lead
          </Button>
        </div>
      </div>

      {showForm ? (
        <NewLeadPanel
          onClose={() => setShowForm(false)}
          onCreated={(lead) => {
            setShowForm(false);
            router.push(`/leads/${lead.id}`);
          }}
        />
      ) : null}

      {showPriority ? (
        <PrioritizedLeads />
      ) : (
      <Card className="overflow-hidden !p-0">
        <div className="flex flex-col gap-4 p-4 md:px-6 md:py-5">
          <div
            className={`grid grid-cols-2 gap-4 ${
              canFilterOwner
                ? "md:grid-cols-[1fr_11rem_13rem]"
                : "md:grid-cols-[1fr_11rem]"
            }`}
          >
            <div className="relative col-span-2 md:col-span-1">
              <Input
                label="Search"
                type="search"
                name="q"
                placeholder="Name, phone, email, company or title"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                maxLength={100}
                className="pl-9"
              />
              <Search
                className="pointer-events-none absolute bottom-3 left-3 h-4 w-4 text-slate-400"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </div>
            <div className={canFilterOwner ? "" : "col-span-2 md:col-span-1"}>
              <SelectField
                id="filter-source"
                label="Source"
                value={sourceId}
                onChange={(event) => setSourceId(event.target.value)}
              >
                <option value="">All sources</option>
                {(sourcesQuery.data ?? []).map((source) => (
                  <option key={source.id} value={source.id}>
                    {source.label}
                  </option>
                ))}
              </SelectField>
            </div>
            {canFilterOwner ? (
              <SelectField
                id="filter-owner"
                label="Owner"
                value={ownerId}
                onChange={(event) => setOwnerId(event.target.value)}
              >
                <option value="">All owners</option>
                {(usersQuery.data ?? []).map((user) => (
                  <option key={user.id} value={user.id}>
                    {user.full_name}
                  </option>
                ))}
              </SelectField>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div
              role="group"
              aria-label="Filter by status"
              className="flex flex-wrap gap-2"
            >
              {STATUS_FILTERS.map((item) => {
                const isActive = status === item.value;
                return (
                  <button
                    key={item.label}
                    type="button"
                    aria-pressed={isActive}
                    onClick={() => setStatus(item.value)}
                    className={`h-8 rounded-full border px-3 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${
                      isActive
                        ? "border-blue-700 bg-blue-700 font-medium text-white"
                        : "border-field bg-white text-slate-700 hover:bg-slate-100"
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
            {hasFilters ? (
              <button
                type="button"
                onClick={clearFilters}
                className="h-8 rounded text-sm font-medium text-blue-700 hover:underline focus-visible:outline-2 focus-visible:outline-blue-700"
              >
                Clear filters
              </button>
            ) : null}
          </div>

          <ErrorBanner
            message={
              leadsQuery.isError
                ? "Leads could not be loaded. Check that the API is running."
                : null
            }
          />
        </div>

        {leadsQuery.isLoading ? (
          <LeadListSkeleton />
        ) : leads.length > 0 ? (
          // While a new filter loads, the previous rows stay on screen but look inactive.
          <div
            className={`transition-opacity ${
              leadsQuery.isPlaceholderData ? "opacity-50" : ""
            }`}
          >
            {isWide ? <LeadTable leads={leads} /> : <LeadCards leads={leads} />}
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 px-4 py-3 md:px-6">
              <p className="text-sm text-slate-600">
                Showing {leads.length} {leads.length === 1 ? "lead" : "leads"}
              </p>
              {leadsQuery.hasNextPage ? (
                <Button
                  variant="secondary"
                  onClick={() => void leadsQuery.fetchNextPage()}
                  disabled={leadsQuery.isPlaceholderData}
                  isLoading={leadsQuery.isFetchingNextPage}
                >
                  {leadsQuery.isFetchingNextPage ? "Loading..." : "Load more"}
                </Button>
              ) : null}
            </div>
          </div>
        ) : leadsQuery.isError ? null : (
          <div className="flex flex-col items-center gap-3 border-t border-slate-200 px-4 py-12 text-center">
            <Users
              className="h-8 w-8 text-slate-400"
              strokeWidth={1.5}
              aria-hidden="true"
            />
            <p className="text-sm text-slate-600">
              {hasFilters
                ? "No leads match these filters."
                : "No leads yet. Create the first one with New lead."}
            </p>
          </div>
        )}
      </Card>
      )}
    </div>
  );
}
