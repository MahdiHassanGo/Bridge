"use client";

import { useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ApiError } from "@/lib/api";
import {
  useCreateLeadMutation,
  useDuplicatesQuery,
  useLeadSourcesQuery,
} from "@/features/leads/api";
import {
  SelectField,
  TextareaField,
} from "@/features/leads/components/fields";
import {
  blankToNull,
  looksLikeEmail,
  looksLikePhone,
} from "@/features/leads/format";
import { toast } from "@/stores/toast-store";
import type { Lead } from "@/types/leads";

interface LeadCreateFormProps {
  onCreated: (lead: Lead) => void;
  onCancel: () => void;
}

export function LeadCreateForm({ onCreated, onCancel }: LeadCreateFormProps) {
  const createMutation = useCreateLeadMutation();
  const sourcesQuery = useLeadSourcesQuery();

  const [title, setTitle] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [companyName, setCompanyName] = useState("");
  const [sourceId, setSourceId] = useState("");
  const [budgetMin, setBudgetMin] = useState("");
  const [budgetMax, setBudgetMax] = useState("");
  const [requirements, setRequirements] = useState("");
  // Duplicate lookups run when the rep leaves the phone or email field, not on every key press.
  const [checkedPhone, setCheckedPhone] = useState("");
  const [checkedEmail, setCheckedEmail] = useState("");

  const duplicatesQuery = useDuplicatesQuery(checkedPhone, checkedEmail);
  const duplicates = duplicatesQuery.data ?? [];

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (
      budgetMin !== "" &&
      budgetMax !== "" &&
      Number(budgetMax) < Number(budgetMin)
    ) {
      toast.error("Maximum budget cannot be lower than minimum budget.");
      return;
    }

    try {
      const lead = await createMutation.mutateAsync({
        title: title.trim(),
        contact: {
          full_name: fullName.trim(),
          phone: blankToNull(phone),
          email: blankToNull(email),
          company_name: blankToNull(companyName),
        },
        source_id: sourceId === "" ? null : Number(sourceId),
        requirements: blankToNull(requirements),
        budget_min: blankToNull(budgetMin),
        budget_max: blankToNull(budgetMax),
      });
      toast.success("Lead created.");
      onCreated(lead);
    } catch (error) {
      toast.error(
        error instanceof ApiError
          ? error.detail
          : "Unable to reach the server. Please try again.",
      );
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="flex min-h-0 flex-1 flex-col"
      aria-label="New lead"
    >
      <div className="flex flex-1 flex-col gap-4 overflow-y-auto px-6 py-5">
        <Input
          label="Lead title"
          name="title"
          placeholder="3 bed flat in Dhanmondi"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          minLength={2}
          maxLength={200}
          required
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Customer name"
            name="full_name"
            placeholder="Rahim Uddin"
            value={fullName}
            onChange={(event) => setFullName(event.target.value)}
            minLength={2}
            maxLength={160}
            required
          />
          <Input
            label="Company"
            name="company_name"
            placeholder="Optional"
            value={companyName}
            onChange={(event) => setCompanyName(event.target.value)}
            maxLength={200}
          />
          <Input
            label="Phone"
            name="phone"
            type="tel"
            placeholder="01712-345678"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            onBlur={() => setCheckedPhone(looksLikePhone(phone) ? phone.trim() : "")}
            maxLength={32}
          />
          <Input
            label="Email"
            name="email"
            type="email"
            placeholder="Optional"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            onBlur={() => setCheckedEmail(looksLikeEmail(email) ? email.trim() : "")}
          />
        </div>

        {duplicates.length > 0 ? (
          <div
            role="status"
            className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900"
          >
            <p className="font-medium">
              This phone or email is already in the CRM. You can still save.
            </p>
            <ul className="mt-1 list-disc pl-5">
              {duplicates.map((match) => (
                <li key={match.contact_id}>
                  {match.full_name}
                  {match.company_name ? `, ${match.company_name}` : ""}
                  {match.owner_name ? ` (owner: ${match.owner_name})` : ""}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        <SelectField
          label="Source"
          name="source_id"
          value={sourceId}
          onChange={(event) => setSourceId(event.target.value)}
        >
          <option value="">Not set</option>
          {(sourcesQuery.data ?? []).map((source) => (
            <option key={source.id} value={source.id}>
              {source.label}
            </option>
          ))}
        </SelectField>
        <div className="grid gap-4 sm:grid-cols-2">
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
          placeholder="What the customer is looking for"
          value={requirements}
          onChange={(event) => setRequirements(event.target.value)}
          maxLength={5000}
        />
      </div>

      <div className="flex justify-end gap-2 border-t border-slate-200 px-6 py-4">
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button type="submit" isLoading={createMutation.isPending}>
          {createMutation.isPending ? "Saving..." : "Save lead"}
        </Button>
      </div>
    </form>
  );
}
