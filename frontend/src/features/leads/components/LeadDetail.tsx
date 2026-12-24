"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent, type ReactNode } from "react";
import { ArrowLeft, Mail, Phone, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/Input";
import { ApiError } from "@/lib/api";
import { LeadScoreBadge } from "@/features/lead-scoring/components/LeadScoreBadge";
import { LeadScoreBreakdown } from "@/features/lead-scoring/components/LeadScoreBreakdown";
import { LeadDeal } from "@/features/lost-deals/DealForms";
import { ActivityLogForm } from "@/features/communications/components/ActivityLogForm";
import { StorySoFar } from "@/features/summarizer/StorySoFar";
import { CommunicationTimeline } from "@/features/communications/components/CommunicationTimeline";
import {
  useAssignLeadMutation,
  useAssignableUsersQuery,
  useDeleteLeadMutation,
  useLeadQuery,
  useUpdateLeadMutation,
} from "@/features/leads/api";
import { Avatar } from "@/features/leads/components/Avatar";
import { SourceBadge } from "@/features/leads/components/SourceBadge";
import {
  ErrorBanner,
  SelectField,
  TextareaField,
} from "@/features/leads/components/fields";
import {
  LEAD_STATUSES,
  blankToNull,
  formatBudget,
  formatDate,
  statusLabel,
  statusTone,
} from "@/features/leads/format";
import { useAuthStore } from "@/stores/auth-store";
import { toast } from "@/stores/toast-store";
import type { Lead, LeadStatus } from "@/types/leads";

function errorText(error: unknown): string {
  if (error instanceof ApiError) {
    return error.detail;
  }
  return "Unable to reach the server. Please try again.";
}

function SummaryRow({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4">
      <dt className="shrink-0 text-slate-500">{label}</dt>
      <dd className="min-w-0 break-words text-right font-medium text-slate-900">
        {children}
      </dd>
    </div>
  );
}

function LeadEditForm({ lead }: { lead: Lead }) {
  const updateMutation = useUpdateLeadMutation(lead.id);
  const [title, setTitle] = useState(lead.title);
  const [status, setStatus] = useState<LeadStatus>(lead.status);
  const [budgetMin, setBudgetMin] = useState(lead.budget_min ?? "");
  const [budgetMax, setBudgetMax] = useState(lead.budget_max ?? "");
  const [requirements, setRequirements] = useState(lead.requirements ?? "");

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      await updateMutation.mutateAsync({
        version: lead.version,
        title: title.trim(),
        status,
        budget_min: blankToNull(budgetMin),
        budget_max: blankToNull(budgetMax),
        requirements: blankToNull(requirements),
      });
      toast.success("Changes saved.");
    } catch (error) {
      toast.error(errorText(error));
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex flex-col gap-4"
      aria-label="Edit lead"
    >
      <Input
        label="Lead title"
        name="title"
        value={title}
        onChange={(event) => setTitle(event.target.value)}
        minLength={2}
        maxLength={200}
        required
      />
      <div className="grid gap-4 md:grid-cols-3">
        <SelectField
          label="Status"
          name="status"
          value={status}
          onChange={(event) => setStatus(event.target.value as LeadStatus)}
        >
          {LEAD_STATUSES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </SelectField>
        <Input
          label="Minimum budget (BDT)"
          name="budget_min"
          type="number"
          min={0}
          step="0.01"
          value={budgetMin}
          onChange={(event) => setBudgetMin(event.target.value)}
        />
        <Input
          label="Maximum budget (BDT)"
          name="budget_max"
          type="number"
          min={0}
          step="0.01"
          value={budgetMax}
          onChange={(event) => setBudgetMax(event.target.value)}
        />
      </div>
      <TextareaField
        label="Requirements"
        name="requirements"
        value={requirements}
        onChange={(event) => setRequirements(event.target.value)}
        maxLength={5000}
      />
      <div className="flex justify-end">
        <Button type="submit" isLoading={updateMutation.isPending}>
          {updateMutation.isPending ? "Saving..." : "Save changes"}
        </Button>
      </div>
    </form>
  );
}

function AssignPanel({ lead }: { lead: Lead }) {
  const assignMutation = useAssignLeadMutation(lead.id);
  const usersQuery = useAssignableUsersQuery(true);
  const [ownerId, setOwnerId] = useState(lead.owner?.id ?? "");

  async function handleAssign(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    try {
      const updated = await assignMutation.mutateAsync({
        owner_id: ownerId,
        version: lead.version,
      });
      toast.success(
        `Lead assigned to ${updated.owner?.full_name ?? "the new owner"}.`,
      );
    } catch (assignError) {
      toast.error(errorText(assignError));
    }
  }

  return (
    <form
      onSubmit={handleAssign}
      className="flex flex-col gap-3"
      aria-label="Assign lead"
    >
      <SelectField
        label="Assigned to"
        name="owner_id"
        value={ownerId}
        onChange={(event) => setOwnerId(event.target.value)}
        required
      >
        <option value="" disabled>
          Choose a sales representative
        </option>
        {(usersQuery.data ?? []).map((user) => (
          <option key={user.id} value={user.id}>
            {user.full_name} ({user.role})
          </option>
        ))}
      </SelectField>
      <div className="flex justify-end">
        <Button
          type="submit"
          variant="secondary"
          disabled={ownerId === "" || ownerId === lead.owner?.id}
          isLoading={assignMutation.isPending}
        >
          {assignMutation.isPending ? "Assigning..." : "Assign"}
        </Button>
      </div>
    </form>
  );
}

export function LeadDetail({ leadId }: { leadId: string }) {
  const router = useRouter();
  const role = useAuthStore((state) => state.user?.role);
  const leadQuery = useLeadQuery(leadId);
  const deleteMutation = useDeleteLeadMutation(leadId);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [showLogActivity, setShowLogActivity] = useState(false);
  const canAssign = role === "admin" || role === "manager";

  async function handleDelete() {
    try {
      await deleteMutation.mutateAsync();
      toast.success("Lead deleted.");
      router.push("/leads");
    } catch (error) {
      setConfirmingDelete(false);
      toast.error(errorText(error));
    }
  }

  if (leadQuery.isLoading) {
    return (
      <div className="flex flex-col gap-6">
        <p className="sr-only">Loading lead...</p>
        <div aria-hidden="true" className="flex animate-pulse flex-col gap-6">
          <div className="h-36 rounded-xl bg-slate-200/70" />
          <div className="h-80 rounded-xl bg-slate-200/70" />
        </div>
      </div>
    );
  }
  if (leadQuery.isError || !leadQuery.data) {
    return (
      <div className="flex flex-col gap-3">
        <ErrorBanner
          message={
            leadQuery.error instanceof ApiError && leadQuery.error.status === 404
              ? "This lead does not exist or you do not have access to it."
              : "The lead could not be loaded."
          }
        />
        <Link href="/leads" className="text-sm font-medium text-blue-700 hover:underline">
          Back to leads
        </Link>
      </div>
    );
  }

  const lead = leadQuery.data;
  const contact = lead.contact;

  return (
    <div className="flex flex-col gap-6">
      <Link
        href="/leads"
        className="inline-flex items-center gap-1.5 self-start text-sm font-medium text-blue-700 hover:underline"
      >
        <ArrowLeft className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        Back to leads
      </Link>

      <Card className="flex flex-col gap-5">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
          <div className="flex min-w-0 items-start gap-4">
            <Avatar />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <h1 className="min-w-0 break-words text-2xl font-semibold tracking-tight text-slate-900">
                  {lead.title}
                </h1>
                <Badge tone={statusTone(lead.status)}>
                  {statusLabel(lead.status)}
                </Badge>
                <LeadScoreBadge score={lead.score} band={lead.score_band} />
              </div>
              <p className="mt-1 break-words text-sm text-slate-600">
                {contact.full_name}
                {lead.company ? `, ${lead.company.name}` : ""}
              </p>
            </div>
          </div>
          <Button
            variant="secondary"
            className="shrink-0 self-start"
            onClick={() => setConfirmingDelete(true)}
          >
            <Trash2 className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
            Delete lead
          </Button>
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-3 border-t border-slate-200 pt-4 text-sm">
          {contact.primary_phone_e164 ? (
            <a
              href={`tel:${contact.primary_phone_e164}`}
              className="inline-flex items-center gap-2 font-medium text-blue-700 hover:underline"
            >
              <Phone className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
              {contact.primary_phone_e164}
            </a>
          ) : (
            <span className="text-slate-500">No phone</span>
          )}
          {contact.primary_email ? (
            <a
              href={`mailto:${contact.primary_email}`}
              className="inline-flex min-w-0 items-center gap-2 font-medium text-blue-700 hover:underline"
            >
              <Mail className="h-4 w-4 shrink-0" strokeWidth={1.75} aria-hidden="true" />
              <span className="min-w-0 break-all">{contact.primary_email}</span>
            </a>
          ) : (
            <span className="text-slate-500">No email</span>
          )}
        </div>
      </Card>

      <div className="grid items-start gap-6 lg:grid-cols-3">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-2">
          <LeadDeal lead={lead} />
          <Card>
            <h2 className="mb-4 text-base font-medium text-slate-900">Details</h2>
            {/* The key resets the form state whenever a newer version of the lead arrives. */}
            <LeadEditForm key={lead.version} lead={lead} />
          </Card>

          <Card>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-medium text-slate-900">
                  Communication history
                </h2>
                <p className="text-xs text-slate-500">
                  Calls, meetings, emails, messages, and notes for this lead
                </p>
              </div>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setShowLogActivity((prev) => !prev)}
                className="h-8 px-3 text-xs"
              >
                {showLogActivity ? "Cancel" : "Log interaction"}
              </Button>
            </div>

            {showLogActivity ? (
              <div className="mb-6 rounded-lg border border-slate-200 bg-slate-50 p-4">
                <ActivityLogForm
                  leadId={lead.id}
                  contactId={contact.id}
                  onSuccess={() => setShowLogActivity(false)}
                />
              </div>
            ) : null}

            <div className="mb-5"><StorySoFar key={lead.id} parent="leads" id={lead.id} /></div>
            <div id="communications" />
            <CommunicationTimeline leadId={lead.id} showParentLinks={false} />
          </Card>
        </div>

        <div className="flex flex-col gap-6">
          <Card>
            <div className="mb-4 flex items-center justify-between gap-3">
              <h2 className="text-base font-medium text-slate-900">Lead score</h2>
              <LeadScoreBadge score={lead.score} band={lead.score_band} />
            </div>
            <LeadScoreBreakdown breakdown={lead.score_breakdown} defaultOpen />
          </Card>

          <Card>
            <h2 className="mb-4 text-base font-medium text-slate-900">Summary</h2>
            <dl className="flex flex-col gap-3 text-sm">
              <SummaryRow label="Budget">{formatBudget(lead)}</SummaryRow>
              <SummaryRow label="Source">
                {lead.source ? <SourceBadge source={lead.source} /> : "Not set"}
              </SummaryRow>
              <SummaryRow label="Owner">
                {lead.owner?.full_name ?? "Unassigned"}
              </SummaryRow>
              <SummaryRow label="Created">
                {formatDate(lead.created_at)}
              </SummaryRow>
              <SummaryRow label="Last updated">
                {formatDate(lead.updated_at)}
              </SummaryRow>
              {lead.tags.length > 0 ? (
                <SummaryRow label="Tags">
                  <span className="flex flex-wrap justify-end gap-1.5">
                    {lead.tags.map((tag) => (
                      <Badge key={tag}>{tag}</Badge>
                    ))}
                  </span>
                </SummaryRow>
              ) : null}
            </dl>
          </Card>

          {canAssign ? (
            <Card>
              <h2 className="mb-4 text-base font-medium text-slate-900">
                Assignment
              </h2>
              <AssignPanel key={lead.version} lead={lead} />
            </Card>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={confirmingDelete}
        title="Are you sure?"
        description={`"${lead.title}" will be deleted and removed from every list. Its history is kept for reports.`}
        confirmLabel={deleteMutation.isPending ? "Deleting..." : "Yes, delete"}
        tone="danger"
        isLoading={deleteMutation.isPending}
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmingDelete(false)}
      />
    </div>
  );
}
