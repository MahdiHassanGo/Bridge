"use client";

import {
  CalendarClock,
  ClipboardList,
  UserRound,
  type LucideIcon,
} from "lucide-react";
import Link from "next/link";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { Input } from "@/components/ui/Input";
import {
  errorText,
  useCaptureDuplicatesQuery,
  useConfirmMutation,
  useDiscardMutation,
} from "@/features/chat-to-lead/api";
import { SaveChoice } from "@/features/chat-to-lead/components/SaveChoice";
import { SourceBadge } from "@/features/leads/components/SourceBadge";
import { SelectField, TextareaField } from "@/features/leads/components/fields";
import { blankToNull, looksLikeEmail } from "@/features/leads/format";
import { toast } from "@/stores/toast-store";
import type {
  Capture,
  CaptureConfirmRequest,
  CaptureFieldKey,
  Urgency,
} from "@/types/capture";
import type { PreferredLanguage } from "@/types/leads";

const UNSURE_CLASSES = "!border-amber-400 !bg-amber-50/60";
const NOTE_CLASSES =
  "rounded-lg bg-amber-50 px-3 py-2.5 text-sm text-amber-900";
const CHANNEL_LABELS = {
  whatsapp: "WhatsApp",
  messenger: "Messenger",
  sms: "SMS",
  other: "Other",
} as const;
const FALLBACK_TEXT = {
  quota: "Gemini has reached its request limit",
  unavailable: "Gemini could not be reached",
  invalid_answer: "Gemini gave an answer that could not be used",
} as const;

type FormErrors = Partial<
  Record<
    "title" | "name" | "phone" | "email" | "budget" | "time" | "choice",
    string
  >
>;

function weekday(value: string): string | null {
  const day = new Date(`${value}T00:00:00`);
  return Number.isNaN(day.getTime())
    ? null
    : day.toLocaleDateString("en-GB", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      });
}

function Hint({
  id,
  unsure,
  children,
}: {
  id: string;
  unsure?: boolean;
  children: ReactNode;
}) {
  return (
    <p
      id={id}
      className={`mt-1 text-xs ${unsure ? "text-amber-800" : "text-slate-500"}`}
    >
      {children}
    </p>
  );
}

/** One group of related fields. A long form is easier to check in small parts. */
function Group({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon;
  title: string;
  children: ReactNode;
}) {
  return (
    <fieldset className="flex min-w-0 flex-col gap-4 border-t border-slate-200 pt-6">
      <legend className="float-left flex w-full items-center gap-2 text-sm font-medium text-slate-900">
        <Icon
          className="h-4 w-4 text-slate-500"
          strokeWidth={1.75}
          aria-hidden="true"
        />
        {title}
      </legend>
      {children}
    </fieldset>
  );
}

function ReadBy({ capture }: { capture: Capture }) {
  return (
    <div className="flex flex-col gap-1 text-xs text-slate-600">
      <p>Read by {capture.engine === "gemini" ? "Gemini" : "built-in rules"}</p>
      {capture.fallback_reason ? (
        <p className="text-amber-800">
          {FALLBACK_TEXT[capture.fallback_reason]}, so the built-in rules read
          this chat.
        </p>
      ) : null}
    </div>
  );
}

export function ReviewForm({
  capture,
  onDiscarded,
}: {
  capture: Capture;
  onDiscarded: () => void;
}) {
  const { fields } = capture;
  const formRef = useRef<HTMLFormElement>(null);
  const isSaving = useRef(false);
  const confirmMutation = useConfirmMutation(capture);
  const discardMutation = useDiscardMutation(capture.id);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);

  const [values, setValues] = useState({
    title: capture.suggested_title,
    name: fields.name ?? "",
    phone: fields.phone ?? "",
    email: fields.email ?? "",
    requirement: fields.requirement ?? "",
    budgetMin: fields.budget_min ?? "",
    budgetMax: fields.budget_max ?? "",
    urgency: fields.urgency ?? "",
    followUpDate: fields.follow_up_date ?? "",
    followUpTime: fields.follow_up_time?.slice(0, 5) ?? "",
    followUpNote: fields.follow_up_note ?? "",
    language:
      fields.language && fields.language !== "mixed" ? fields.language : "",
  });
  const [touched, setTouched] = useState<ReadonlySet<CaptureFieldKey>>(
    new Set(),
  );
  const [errors, setErrors] = useState<FormErrors>({});
  const [choice, setChoice] = useState("");
  // The lookup runs when the user leaves the field, not on every key press.
  const [checked, setChecked] = useState({
    phone: values.phone,
    email: values.email,
  });

  const duplicatesQuery = useCaptureDuplicatesQuery(
    capture,
    checked.phone,
    checked.email,
  );
  const duplicates = duplicatesQuery.data ?? [];
  const canChoose = duplicates.some(
    (match) => match.can_view || match.leads.length > 0,
  );
  const isKnownChoice = duplicates.some(
    (match) =>
      choice === `contact:${match.contact_id}` ||
      match.leads.some((lead) => choice === `lead:${lead.id}`),
  );
  const effectiveChoice = !canChoose
    ? "new"
    : choice === "new" || isKnownChoice
      ? choice
      : "";
  const isAttach = effectiveChoice.startsWith("lead:");
  const usesContact = effectiveChoice.startsWith("contact:");

  function update(name: keyof typeof values, key?: CaptureFieldKey) {
    return (event: { target: { value: string } }) => {
      setValues((current) => ({ ...current, [name]: event.target.value }));
      setErrors({});
      if (key) {
        setTouched((current) => new Set(current).add(key));
      }
    };
  }

  /** Highlight and explanation for a field, until the user edits it. */
  function hintFor(key: CaptureFieldKey, isEmpty: boolean) {
    const id = `hint-${key}`;
    if (touched.has(key)) {
      return { className: "", hint: null, describedBy: undefined };
    }
    const note = capture.notes[key];
    const isLow = capture.low_confidence.includes(key);
    if (note || isLow) {
      return {
        className: UNSURE_CLASSES,
        hint: (
          <Hint id={id} unsure>
            {note ? `${note} ` : ""}
            {isEmpty ? "" : "Not sure. Please check."}
          </Hint>
        ),
        describedBy: id,
      };
    }
    return isEmpty
      ? {
          className: "",
          hint: <Hint id={id}>Not found in the chat</Hint>,
          describedBy: id,
        }
      : { className: "", hint: null, describedBy: undefined };
  }

  function validate(): FormErrors {
    const found: FormErrors = {};
    if (canChoose && effectiveChoice === "") {
      found.choice = "Choose where this chat should go.";
    }
    if (values.followUpTime && !values.followUpDate) {
      found.time = "Choose a follow-up date for this time.";
    }
    if (
      values.budgetMin !== "" &&
      values.budgetMax !== "" &&
      Number(values.budgetMax) < Number(values.budgetMin)
    ) {
      found.budget = "Maximum budget cannot be lower than minimum budget.";
    }
    if (values.email.trim() && !looksLikeEmail(values.email)) {
      found.email = "Enter a valid email address.";
    }
    if (isAttach) {
      return found;
    }
    if (values.title.trim().length < 2) {
      found.title = "Enter a lead title.";
    }
    if (!usesContact) {
      if (values.name.trim().length < 2) {
        found.name = "Enter the customer's name.";
      }
      if (!values.phone.trim() && !values.email.trim()) {
        found.phone = "Add a phone number or an email before saving.";
      }
    }
    return found;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving.current) {
      return;
    }
    const found = validate();
    setErrors(found);
    const order: Array<[keyof FormErrors, string]> = [
      ["choice", "input[name=save-choice]"],
      ["name", "#capture-name"],
      ["phone", "#capture-phone"],
      ["email", "#capture-email"],
      ["title", "#capture-title"],
      ["budget", "#capture-budget-max"],
      ["time", "#capture-follow-up-date"],
    ];
    const first = order.find(([key]) => found[key]);
    if (first) {
      formRef.current?.querySelector<HTMLElement>(first[1])?.focus();
      return;
    }

    const payload: CaptureConfirmRequest = {
      action: isAttach ? "attach" : "create",
      ...(isAttach ? { lead_id: effectiveChoice.slice("lead:".length) } : {}),
      ...(usesContact
        ? { contact_id: effectiveChoice.slice("contact:".length) }
        : {}),
      title: blankToNull(values.title),
      name: blankToNull(values.name),
      phone: blankToNull(values.phone),
      email: blankToNull(values.email),
      requirement: blankToNull(values.requirement),
      budget_min: blankToNull(values.budgetMin),
      budget_max: blankToNull(values.budgetMax),
      urgency: (values.urgency || null) as Urgency | null,
      follow_up_date: blankToNull(values.followUpDate),
      follow_up_time: blankToNull(values.followUpTime),
      follow_up_note: blankToNull(values.followUpNote),
      language: (values.language || null) as PreferredLanguage | null,
    };
    isSaving.current = true;
    try {
      const result = await confirmMutation.mutateAsync(payload);
      toast.success(
        result.action === "attached"
          ? "Chat added to the lead."
          : "Lead created.",
      );
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      isSaving.current = false;
    }
  }

  async function handleDiscard() {
    try {
      await discardMutation.mutateAsync();
      toast.success("Chat discarded.");
      onDiscarded();
    } catch (error) {
      setConfirmingDiscard(false);
      toast.error(errorText(error));
    }
  }

  const name = hintFor("name", values.name === "");
  const phone = hintFor("phone", values.phone === "");
  const email = hintFor("email", values.email === "");
  const requirement = hintFor("requirement", values.requirement === "");
  const budget = hintFor(
    "budget",
    values.budgetMin === "" && values.budgetMax === "",
  );
  const urgency = hintFor("urgency", values.urgency === "");
  const followUp = hintFor("follow_up", values.followUpDate === "");
  const day = values.followUpDate ? weekday(values.followUpDate) : null;
  const phoneError =
    errors.phone ??
    (duplicatesQuery.isError && checked.phone
      ? errorText(duplicatesQuery.error)
      : undefined);

  return (
    <div className="grid items-start gap-6 lg:grid-cols-3">
      <Card className="min-w-0 lg:col-span-2">
        <form
          ref={formRef}
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-6"
          aria-label="Review lead details"
        >
          <div>
            <h2 className="text-base font-medium text-slate-900">
              Check the details
            </h2>
            <p className="mt-0.5 text-sm text-slate-600">
              Correct anything that is wrong. Yellow fields need a closer look.
            </p>
          </div>

          {capture.extraction_ok ? null : (
            <p role="alert" className={NOTE_CLASSES}>
              The chat could not be read automatically. Please fill in the form.
            </p>
          )}
          {capture.already_saved_to ? (
            <p role="status" className={NOTE_CLASSES}>
              This exact chat was saved before, to{" "}
              <Link
                href={`/leads/${capture.already_saved_to.id}`}
                className="font-medium underline"
              >
                {capture.already_saved_to.title}
              </Link>
              .
            </p>
          ) : null}

          <SaveChoice
            duplicates={duplicates}
            value={effectiveChoice}
            onChange={(value) => {
              setChoice(value);
              setErrors({});
            }}
            error={errors.choice}
          />

          <Group icon={UserRound} title="Customer">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <Input
                  id="capture-name"
                  label="Customer name"
                  value={values.name}
                  onChange={update("name", "name")}
                  maxLength={160}
                  error={errors.name}
                  aria-invalid={Boolean(errors.name)}
                  aria-describedby={name.describedBy}
                  className={name.className}
                />
                {name.hint}
              </div>
              <div>
                <SelectField
                  id="capture-language"
                  label="Customer's language"
                  value={values.language}
                  onChange={update("language", "language")}
                >
                  <option value="">Not set</option>
                  <option value="bn">Bangla</option>
                  <option value="banglish">Banglish</option>
                  <option value="en">English</option>
                </SelectField>
                {fields.language === "mixed" && !touched.has("language") ? (
                  <Hint id="hint-language">The chat mixes languages</Hint>
                ) : null}
              </div>
              <div>
                <Input
                  id="capture-phone"
                  label="Phone"
                  type="tel"
                  value={values.phone}
                  onChange={update("phone", "phone")}
                  onBlur={() =>
                    setChecked((current) => ({
                      ...current,
                      phone: values.phone.trim(),
                    }))
                  }
                  maxLength={32}
                  error={phoneError}
                  aria-invalid={Boolean(phoneError)}
                  aria-describedby={phone.describedBy}
                  className={phone.className}
                />
                {phone.hint}
              </div>
              <div>
                <Input
                  id="capture-email"
                  label="Email"
                  type="email"
                  value={values.email}
                  onChange={update("email", "email")}
                  onBlur={() =>
                    setChecked((current) => ({
                      ...current,
                      email: looksLikeEmail(values.email)
                        ? values.email.trim()
                        : "",
                    }))
                  }
                  error={errors.email}
                  aria-invalid={Boolean(errors.email)}
                  aria-describedby={email.describedBy}
                  className={email.className}
                />
                {email.hint}
              </div>
            </div>
          </Group>

          <Group icon={ClipboardList} title="Request">
            <div>
              <Input
                id="capture-title"
                label="Lead title"
                value={values.title}
                onChange={update("title")}
                maxLength={200}
                error={errors.title}
                aria-invalid={Boolean(errors.title)}
              />
            </div>

            <div>
              <TextareaField
                id="capture-requirement"
                label="Requirement"
                value={values.requirement}
                onChange={update("requirement", "requirement")}
                maxLength={5000}
                aria-describedby={requirement.describedBy}
                className={requirement.className}
              />
              {requirement.hint}
            </div>

            <div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Input
                  id="capture-budget-min"
                  label="Minimum budget (BDT)"
                  type="number"
                  min={0}
                  step="0.01"
                  value={values.budgetMin}
                  onChange={update("budgetMin", "budget")}
                  aria-describedby={budget.describedBy}
                  className={values.budgetMin ? budget.className : ""}
                />
                <Input
                  id="capture-budget-max"
                  label="Maximum budget (BDT)"
                  type="number"
                  min={0}
                  step="0.01"
                  value={values.budgetMax}
                  onChange={update("budgetMax", "budget")}
                  error={errors.budget}
                  aria-invalid={Boolean(errors.budget)}
                  aria-describedby={budget.describedBy}
                  className={values.budgetMax ? budget.className : ""}
                />
              </div>
              {budget.hint}
              {fields.budget_text && !touched.has("budget") ? (
                <Hint id="budget-source">
                  From the chat: &quot;{fields.budget_text}&quot;
                </Hint>
              ) : null}
            </div>
          </Group>

          <Group icon={CalendarClock} title="Follow-up">
            <div className="grid gap-4 sm:grid-cols-3">
              <div>
                <SelectField
                  id="capture-urgency"
                  label="Urgency"
                  value={values.urgency}
                  onChange={update("urgency", "urgency")}
                  aria-describedby={urgency.describedBy}
                  className={urgency.className}
                >
                  <option value="">Not set</option>
                  <option value="high">High</option>
                  <option value="normal">Normal</option>
                  <option value="low">Low</option>
                </SelectField>
                {urgency.hint}
              </div>
              <div>
                <Input
                  id="capture-follow-up-date"
                  label="Follow-up date"
                  type="date"
                  value={values.followUpDate}
                  onChange={update("followUpDate", "follow_up")}
                  aria-describedby={followUp.describedBy}
                  className={followUp.className}
                />
                {day ? <Hint id="follow-up-day">{day}</Hint> : null}
                {followUp.hint}
              </div>
              <Input
                id="capture-follow-up-time"
                label="Follow-up time"
                type="time"
                value={values.followUpTime}
                onChange={update("followUpTime", "follow_up")}
                error={errors.time}
                aria-invalid={Boolean(errors.time)}
              />
            </div>
            <Input
              id="capture-follow-up-note"
              label="Follow-up note"
              placeholder="Optional"
              value={values.followUpNote}
              onChange={update("followUpNote")}
              maxLength={255}
            />
          </Group>

          <div className="flex flex-col-reverse justify-between gap-2 border-t border-slate-200 pt-5 sm:flex-row">
            <Button
              type="button"
              variant="secondary"
              onClick={() => setConfirmingDiscard(true)}
              disabled={confirmMutation.isPending}
            >
              Discard chat
            </Button>
            <Button type="submit" isLoading={confirmMutation.isPending}>
              {confirmMutation.isPending
                ? "Saving..."
                : isAttach
                  ? "Add chat to lead"
                  : "Save as new lead"}
            </Button>
          </div>
        </form>
      </Card>

      <Card className="flex min-w-0 flex-col gap-4 lg:sticky lg:top-6">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-medium text-slate-900">
            Original chat
          </h2>
          {capture.channel === "sms" ? (
            <Badge>SMS</Badge>
          ) : (
            <SourceBadge
              source={{
                id: 0,
                code: capture.channel,
                label: CHANNEL_LABELS[capture.channel],
              }}
            />
          )}
        </div>
        <div
          role="region"
          aria-label="Original chat text"
          tabIndex={0}
          className="max-h-96 overflow-y-auto whitespace-pre-wrap break-words rounded-2xl rounded-tl-sm bg-slate-100 px-4 py-3 text-sm leading-relaxed text-slate-800 focus-visible:outline-2 focus-visible:outline-blue-700"
        >
          {capture.raw_text}
        </div>
        <ReadBy capture={capture} />
      </Card>

      <ConfirmDialog
        open={confirmingDiscard}
        title="Discard this chat?"
        description="No lead is saved, and the chat text is deleted."
        confirmLabel={discardMutation.isPending ? "Discarding..." : "Discard"}
        cancelLabel="Keep reviewing"
        tone="danger"
        isLoading={discardMutation.isPending}
        onConfirm={() => void handleDiscard()}
        onCancel={() => setConfirmingDiscard(false)}
      />
    </div>
  );
}
