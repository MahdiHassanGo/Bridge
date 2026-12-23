"use client";

import {
  CalendarClock,
  ClipboardList,
  Gauge,
  Info,
  Phone,
  ShieldCheck,
  UserRound,
  Wallet,
} from "lucide-react";
import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  errorText,
  useCaptureSettingsQuery,
  useExtractMutation,
} from "@/features/chat-to-lead/api";
import { TextareaField } from "@/features/leads/components/fields";
import { toast } from "@/stores/toast-store";
import type { Capture, CaptureChannel } from "@/types/capture";

const MAX_LENGTH = 10_000;
const CHANNELS: Array<{ value: CaptureChannel; label: string }> = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "messenger", label: "Messenger" },
  { value: "sms", label: "SMS" },
  { value: "other", label: "Other" },
];

const DETAILS = [
  {
    icon: UserRound,
    label: "Name",
    text: "Left empty when the customer does not say it",
  },
  {
    icon: Phone,
    label: "Phone and email",
    text: "01XXXXXXXXX becomes +8801XXXXXXXXX",
  },
  {
    icon: ClipboardList,
    label: "Requirement",
    text: "What the customer is asking for",
  },
  { icon: Wallet, label: "Budget", text: "80 lakh becomes 8,000,000" },
  { icon: Gauge, label: "Urgency", text: "High, normal or low" },
  {
    icon: CalendarClock,
    label: "Follow-up",
    text: "sukrobar becomes the date of that Friday",
  },
];

function Notice({
  needsCare = false,
  children,
}: {
  needsCare?: boolean;
  children: ReactNode;
}) {
  const Icon = needsCare ? Info : ShieldCheck;
  return (
    <p className="flex gap-2.5 rounded-lg bg-slate-50 px-3 py-2.5 text-slate-700">
      <Icon
        className={`mt-0.5 h-4 w-4 shrink-0 ${needsCare ? "text-amber-700" : "text-slate-500"}`}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span>{children}</span>
    </p>
  );
}

export function PasteForm({ onRead }: { onRead: (capture: Capture) => void }) {
  const settingsQuery = useCaptureSettingsQuery();
  const extractMutation = useExtractMutation();
  const textRef = useRef<HTMLFormElement>(null);
  const [text, setText] = useState("");
  const [channel, setChannel] = useState<CaptureChannel>("whatsapp");
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = text.trim();
    const problem =
      trimmed === ""
        ? "Paste a conversation first."
        : trimmed.length > MAX_LENGTH
          ? `This chat is too long. Keep the important part, up to ${MAX_LENGTH.toLocaleString("en-US")} characters.`
          : null;
    setError(problem);
    if (problem) {
      textRef.current?.querySelector("textarea")?.focus();
      return;
    }
    try {
      onRead(await extractMutation.mutateAsync({ text: trimmed, channel }));
    } catch (extractError) {
      toast.error(errorText(extractError));
    }
  }

  return (
    <div className="grid items-start gap-6 lg:grid-cols-3">
      <Card className="min-w-0 lg:col-span-2">
        <form
          ref={textRef}
          onSubmit={handleSubmit}
          noValidate
          className="flex flex-col gap-6"
          aria-label="Paste a chat"
        >
          <fieldset>
            <legend className="mb-2 text-sm font-medium text-slate-800">
              Where is this chat from?
            </legend>
            <div className="grid grid-cols-2 gap-1 rounded-lg bg-slate-100 p-1 sm:inline-grid sm:grid-cols-4">
              {CHANNELS.map((item) => (
                <label
                  key={item.value}
                  className="cursor-pointer rounded-md px-4 py-1.5 text-center text-sm text-slate-600 transition-colors hover:text-slate-900 has-checked:bg-white has-checked:font-medium has-checked:text-blue-800 has-checked:shadow-sm has-focus-visible:outline-2 has-focus-visible:outline-offset-1 has-focus-visible:outline-blue-700"
                >
                  <input
                    type="radio"
                    name="capture-channel"
                    value={item.value}
                    checked={channel === item.value}
                    onChange={() => setChannel(item.value)}
                    className="sr-only"
                  />
                  {item.label}
                </label>
              ))}
            </div>
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <TextareaField
              label="Conversation"
              id="capture-text"
              rows={10}
              placeholder="vai 3 bed er flat ta koto? budget 80 lakh er moddhe..."
              value={text}
              onChange={(event) => {
                setText(event.target.value);
                setError(null);
              }}
              aria-invalid={error !== null}
              aria-describedby="capture-count capture-error capture-notice"
            />
            <div className="flex justify-between gap-4 text-xs">
              <p id="capture-error" role="alert" className="text-red-600">
                {error}
              </p>
              <p
                id="capture-count"
                className={`shrink-0 ${text.trim().length > MAX_LENGTH ? "text-red-600" : "text-slate-500"}`}
              >
                {text.trim().length.toLocaleString("en-US")} /{" "}
                {MAX_LENGTH.toLocaleString("en-US")}
              </p>
            </div>
          </div>

          <div id="capture-notice" className="text-sm">
            {settingsQuery.data?.engine === "gemini" ? (
              <Notice needsCare>
                When you press Read chat, this text is sent to Google Gemini. On
                Google&apos;s free plan, do not paste real customer information.
              </Notice>
            ) : settingsQuery.data ? (
              <Notice>
                The chat is read by built-in rules on the Bridge server. It is
                not sent to any outside service.
              </Notice>
            ) : settingsQuery.isError ? (
              <Notice needsCare>
                Could not check how this chat will be read. It may be sent to
                Google Gemini.
              </Notice>
            ) : null}
          </div>

          <div className="flex justify-end">
            <Button
              type="submit"
              disabled={settingsQuery.isLoading}
              isLoading={extractMutation.isPending}
            >
              {extractMutation.isPending ? "Reading..." : "Read chat"}
            </Button>
          </div>
        </form>
      </Card>

      <section aria-labelledby="capture-details" className="px-1 lg:pt-6">
        <h2
          id="capture-details"
          className="text-base font-medium text-slate-900"
        >
          What Bridge looks for
        </h2>
        <dl className="mt-4 flex flex-col gap-4 text-sm">
          {DETAILS.map(({ icon: Icon, label, text: detail }) => (
            <div key={label} className="grid grid-cols-[1.25rem_1fr] gap-x-3">
              <dt className="contents font-medium text-slate-800">
                <Icon
                  className="mt-0.5 h-4 w-4 text-slate-500"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                <span>{label}</span>
              </dt>
              <dd className="col-start-2 text-slate-600">{detail}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  );
}
