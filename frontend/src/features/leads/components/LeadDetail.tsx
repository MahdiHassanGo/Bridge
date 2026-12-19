"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/Input";
import { ApiError } from "@/lib/api";
import { ActivityLogForm } from "@/features/communications/components/ActivityLogForm";
import { CommunicationTimeline } from "@/features/communications/components/CommunicationTimeline";
import {
  useAssignLeadMutation,
  useAssignableUsersQuery,
  useDeleteLeadMutation,
  useLeadQuery,
  useUpdateLeadMutation,
} from "@/features/leads/api";
import {
  ErrorBanner,
  SelectField,
  TextareaField,
} from "@/features/leads/components/fields";
import {
  LEAD_STATUSES,
  blankToNull,
  formatBudget,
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
    return <p className="text-sm text-slate-500">Loading lead...</p>;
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
      <div className="flex flex-col gap-2">
        <Link href="/leads" className="text-sm font-medium text-blue-700 hover:underline">
          Back to leads
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            {lead.title}
          </h1>
          <Badge tone={statusTone(lead.status)}>{statusLabel(lead.status)}</Badge>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card>
          <p className="text-xs font-medium text-slate-500">Customer</p>
          <p className="mt-1.5 text-lg font-medium text-slate-900">
            {contact.full_name}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            {lead.company?.name ?? "No company"}
          </p>
          <p className="mt-2 font-mono text-xs text-slate-600">
            {contact.primary_phone_e164 ?? "No phone"}
          </p>
          <p className="font-mono text-xs text-slate-600">
            {contact.primary_email ?? "No email"}
          </p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500">Budget</p>
          <p className="mt-1.5 text-lg font-medium text-slate-900">
            {formatBudget(lead)}
          </p>
          <p className="mt-2 text-sm text-slate-600">
            Source: {lead.source?.label ?? "Not set"}
          </p>
        </Card>
        <Card>
          <p className="text-xs font-medium text-slate-500">Owner</p>
          <p className="mt-1.5 text-lg font-medium text-slate-900">
            {lead.owner?.full_name ?? "Unassigned"}
          </p>
          <p className="mt-2 text-sm text-slate-600">
            Created {new Date(lead.created_at).toLocaleDateString("en-GB")}
          </p>
        </Card>
      </div>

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

        <CommunicationTimeline leadId={lead.id} showParentLinks={false} />
      </Card>

      {canAssign ? (
        <Card>
          <h2 className="mb-4 text-base font-medium text-slate-900">
            Assignment
          </h2>
          <AssignPanel key={lead.version} lead={lead} />
        </Card>
      ) : null}

      <Card>
        <h2 className="text-base font-medium text-slate-900">Delete lead</h2>
        <p className="mt-1 text-sm text-slate-600">
          The lead is hidden from every list. Its history is kept for reports.
        </p>
        <div className="mt-3">
          <Button variant="secondary" onClick={() => setConfirmingDelete(true)}>
            Delete lead
          </Button>
        </div>
      </Card>

      <ConfirmDialog
        open={confirmingDelete}
        title="Are you sure?"
        description={`"${lead.title}" will be deleted and removed from every list.`}
        confirmLabel={deleteMutation.isPending ? "Deleting..." : "Yes, delete"}
        tone="danger"
        isLoading={deleteMutation.isPending}
        onConfirm={() => void handleDelete()}
        onCancel={() => setConfirmingDelete(false)}
      />
    </div>
  );
}
