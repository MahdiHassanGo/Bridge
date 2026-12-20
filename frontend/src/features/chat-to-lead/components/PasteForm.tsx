"use client";

import { useRef, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import {
  errorText,
  useCaptureSettingsQuery,
  useExtractMutation,
} from "@/features/chat-to-lead/api";
import { SelectField, TextareaField } from "@/features/leads/components/fields";
import { toast } from "@/stores/toast-store";
import type { Capture, CaptureChannel } from "@/types/capture";

const MAX_LENGTH = 10_000;
const CHANNELS: Array<{ value: CaptureChannel; label: string }> = [
  { value: "whatsapp", label: "WhatsApp" },
  { value: "messenger", label: "Messenger" },
  { value: "sms", label: "SMS" },
  { value: "other", label: "Other" },
];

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
    <Card className="max-w-3xl">
      <form
        ref={textRef}
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-4"
        aria-label="Paste a chat"
      >
        <div className="sm:w-56">
          <SelectField
            label="Where is this chat from?"
            id="capture-channel"
            value={channel}
            onChange={(event) => setChannel(event.target.value as CaptureChannel)}
          >
            {CHANNELS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </SelectField>
        </div>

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
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
              When you press Read chat, this text is sent to Google Gemini. On
              Google&apos;s free plan, do not paste real customer information.
            </p>
          ) : settingsQuery.data ? (
            <p className="text-slate-600">
              The chat is read by built-in rules on the Bridge server. It is not
              sent to any outside service.
            </p>
          ) : settingsQuery.isError ? (
            <p className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-amber-900">
              Could not check how this chat will be read. It may be sent to
              Google Gemini.
            </p>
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
  );
}
