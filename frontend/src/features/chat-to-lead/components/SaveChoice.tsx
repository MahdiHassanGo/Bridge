import { UserRoundSearch } from "lucide-react";
import Link from "next/link";
import type { CaptureDuplicate } from "@/types/capture";

/** "new", "contact:<id>" or "lead:<id>". Empty until the user picks one. */
export type SaveChoiceValue = string;

interface SaveChoiceProps {
  duplicates: CaptureDuplicate[];
  value: SaveChoiceValue;
  onChange: (value: SaveChoiceValue) => void;
  error?: string;
}

function Option({
  value,
  selected,
  onChange,
  title,
  detail,
}: {
  value: string;
  selected: string;
  onChange: (value: string) => void;
  title: string;
  detail: string;
}) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 transition-colors hover:border-slate-300 has-checked:border-blue-700 has-checked:bg-blue-50">
      <input
        type="radio"
        name="save-choice"
        value={value}
        checked={selected === value}
        onChange={() => onChange(value)}
        className="mt-1 accent-blue-700"
      />
      <span className="min-w-0 break-words">
        <span className="font-medium text-slate-900">{title}</span>
        <span className="block text-slate-600">{detail}</span>
      </span>
    </label>
  );
}

/** Warns about contacts with the same phone or email and asks where the chat should go. */
export function SaveChoice({
  duplicates,
  value,
  onChange,
  error,
}: SaveChoiceProps) {
  if (duplicates.length === 0) {
    return null;
  }
  const canChoose = duplicates.some(
    (match) => match.can_view || match.leads.length > 0,
  );

  return (
    <section
      aria-label="Possible duplicates"
      className="flex flex-col gap-4 rounded-xl bg-slate-50 p-4 text-sm"
    >
      <div role="status" className="flex gap-3 text-slate-700">
        <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-800">
          <UserRoundSearch
            className="h-4.5 w-4.5"
            strokeWidth={1.75}
            aria-hidden="true"
          />
        </span>
        <div className="min-w-0">
          <p className="font-medium text-slate-900">
            This customer may already be in the CRM
          </p>
          <ul className="mt-0.5">
            {duplicates.map((match) => (
              <li key={match.contact_id} className="break-words">
                {match.full_name}
                {match.company_name ? `, ${match.company_name}` : ""} (same{" "}
                {match.matched_on.join(" and ")}
                {match.owner_name ? `, owner: ${match.owner_name}` : ""})
                {match.can_view || match.leads.length > 0
                  ? ""
                  : ". You cannot open this contact. Talk to the owner before saving."}
              </li>
            ))}
          </ul>
        </div>
      </div>

      {canChoose ? (
        <fieldset
          className="flex flex-col gap-2"
          aria-describedby={error ? "save-choice-error" : undefined}
        >
          <legend className="mb-2 font-medium text-slate-900">
            Where should this chat go?
          </legend>
          {duplicates.flatMap((match) => [
            ...match.leads.map((lead) => (
              <div key={lead.id} className="flex flex-col gap-1">
                <Option
                  value={`lead:${lead.id}`}
                  selected={value}
                  onChange={onChange}
                  title={`Add to existing lead: ${lead.title}`}
                  detail="Adds the chat to its history. The lead's own details do not change."
                />
                <Link
                  href={`/leads/${lead.id}`}
                  target="_blank"
                  className="self-start pl-3 text-xs font-medium text-blue-700 hover:underline"
                >
                  View this lead in a new tab
                </Link>
              </div>
            )),
            match.can_view ? (
              <Option
                key={match.contact_id}
                value={`contact:${match.contact_id}`}
                selected={value}
                onChange={onChange}
                title={`New lead for ${match.full_name}`}
                detail="Uses the contact you already have. Its name, phone and email do not change."
              />
            ) : null,
          ])}
          <Option
            value="new"
            selected={value}
            onChange={onChange}
            title="New lead and new contact"
            detail="For a different person who shares this phone or email."
          />
          {error ? (
            <p
              id="save-choice-error"
              role="alert"
              className="text-xs text-red-600"
            >
              {error}
            </p>
          ) : null}
        </fieldset>
      ) : null}
    </section>
  );
}
