"use client";

import { useId } from "react";
import { useMutation } from "@tanstack/react-query";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ApiError, apiFetch } from "@/lib/api";

const sections = [
  ["requirements", "Requirements"],
  ["objections", "Objections"],
  ["decisions", "Decisions"],
  ["open_questions", "Open questions"],
] as const;

type Sentiment = "positive" | "neutral" | "cautious" | "negative";
type SummarySource = "gemini" | "openrouter" | "rules";

type Story = {
  story:
    | ({
        summary: string;
        next_steps?: string[];
        sentiment?: Sentiment | null;
      } & Record<(typeof sections)[number][0], string[]>)
    | null;
  source: SummarySource | null;
  activities_used: number;
  limited: boolean;
  channels?: string[];
  earliest_activity_at?: string | null;
  latest_activity_at?: string | null;
  generated_at?: string | null;
  fallback_reason?: string | null;
};

const SOURCE_LABELS: Record<SummarySource, string> = {
  gemini: "Gemini AI",
  openrouter: "OpenRouter AI",
  rules: "Rules fallback",
};

const SENTIMENT_META: Record<
  Sentiment,
  { label: string; tone: "success" | "neutral" | "warning" }
> = {
  positive: { label: "Positive", tone: "success" },
  neutral: { label: "Neutral", tone: "neutral" },
  cautious: { label: "Cautious", tone: "warning" },
  negative: { label: "Negative", tone: "warning" },
};

const CHANNEL_LABELS: Record<string, string> = {
  call: "Call",
  meeting: "Meeting",
  email: "Email",
  sms: "SMS",
  whatsapp: "WhatsApp",
  messenger: "Messenger",
  note: "Note",
  system: "System",
};

function formatDate(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return null;
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(parsed);
}

function formatDateRange(
  earliest: string | null | undefined,
  latest: string | null | undefined,
): string | null {
  const start = formatDate(earliest);
  const end = formatDate(latest);
  if (!start && !end) return null;
  if (!start || start === end) return end ?? start;
  return `${start} – ${end}`;
}

export function StorySoFar({
  parent,
  id,
}: {
  parent: "leads" | "deals";
  id: string;
}) {
  const headingId = useId();
  const { data, error, isPending, mutate } = useMutation({
    mutationFn: () =>
      apiFetch<Story>(`/api/v1/story-so-far/${parent}/${id}`, {
        method: "POST",
      }),
  });
  const story = data?.story;
  const sentiment = story?.sentiment ? SENTIMENT_META[story.sentiment] : null;
  const dateRange = formatDateRange(
    data?.earliest_activity_at,
    data?.latest_activity_at,
  );
  const generatedLabel = formatDate(data?.generated_at);
  const nextSteps = story?.next_steps ?? [];
  const channels = data?.channels ?? [];

  return (
    <section
      aria-labelledby={headingId}
      className="rounded-xl border border-field bg-white p-5"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-56">
          <div className="flex flex-wrap items-center gap-2">
            <h2 id={headingId} className="text-base font-semibold text-slate-900">
              Story So Far
            </h2>
            {data?.source ? (
              <Badge tone={data.source === "rules" ? "neutral" : "accent"}>
                {SOURCE_LABELS[data.source]}
              </Badge>
            ) : null}
            {sentiment ? (
              <Badge tone={sentiment.tone}>{sentiment.label}</Badge>
            ) : null}
          </div>
          <p className="mt-1 text-xs text-slate-600">
            Draft a team handover from recent interactions. Notes are sent to
            Gemini (with OpenRouter fallback) when configured.
          </p>
        </div>
        <Button
          type="button"
          variant="secondary"
          isLoading={isPending}
          onClick={() => mutate()}
        >
          {isPending
            ? "Generating…"
            : story
              ? "Refresh summary"
              : "Generate summary"}
        </Button>
      </div>

      {error ? (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error instanceof ApiError
            ? error.detail
            : "Could not generate the summary. Try again."}
        </p>
      ) : null}

      <div aria-live="polite" aria-busy={isPending}>
        {data && !story ? (
          <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2.5 text-sm text-slate-600">
            No interactions to summarize yet.
          </p>
        ) : null}

        {data && story ? (
          <div className="mt-4 space-y-4 break-words text-sm text-slate-700">
            <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-y border-slate-200 py-2.5 text-xs text-slate-600">
              <span className="font-medium tabular-nums text-slate-800">
                {data.activities_used}{" "}
                {data.activities_used === 1 ? "interaction" : "interactions"}
              </span>
              {dateRange ? (
                <span className="font-mono tabular-nums">{dateRange}</span>
              ) : null}
              {channels.length ? (
                <div className="flex flex-wrap items-center gap-1.5">
                  {channels.map((channel) => (
                    <Badge key={channel} tone="neutral">
                      {CHANNEL_LABELS[channel] ?? channel}
                    </Badge>
                  ))}
                </div>
              ) : null}
            </div>

            <p className="leading-relaxed text-slate-800">{story.summary}</p>

            {nextSteps.length ? (
              <div className="rounded-lg border border-blue-200 bg-blue-50/60 p-3.5">
                <h3 className="text-xs font-semibold text-slate-900">
                  Suggested next steps
                </h3>
                <ul className="mt-1.5 list-disc space-y-1 pl-4 text-sm text-slate-800">
                  {nextSteps.map((step, index) => (
                    <li key={`${index}-${step}`}>{step}</li>
                  ))}
                </ul>
              </div>
            ) : null}

            <dl className="grid gap-3 sm:grid-cols-2">
              {sections.map(([field, label]) => (
                <div
                  key={field}
                  className="min-w-0 rounded-lg border border-slate-200 bg-slate-50 p-3.5"
                >
                  <dt className="flex items-center justify-between gap-2 font-semibold text-slate-900">
                    <span>{label}</span>
                    <span className="font-mono text-xs font-normal tabular-nums text-slate-600">
                      {story[field].length}
                    </span>
                  </dt>
                  <dd className="mt-1.5">
                    {story[field].length ? (
                      <ul className="list-disc space-y-1 pl-4 text-slate-800">
                        {story[field].map((item, index) => (
                          <li key={`${index}-${item}`}>{item}</li>
                        ))}
                      </ul>
                    ) : (
                      <span className="text-xs text-slate-600">
                        None noted.
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>

            <p className="text-xs text-slate-600">
              {SOURCE_LABELS[data.source ?? "rules"]} draft from{" "}
              {data.activities_used}{" "}
              {data.activities_used === 1 ? "interaction" : "interactions"}
              {generatedLabel ? ` on ${generatedLabel}` : ""}.
              {data.limited ? " Some older history was omitted." : ""}
              {data.fallback_reason
                ? " Used fallback after primary provider failed."
                : ""}{" "}
              Review before handing over.
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
