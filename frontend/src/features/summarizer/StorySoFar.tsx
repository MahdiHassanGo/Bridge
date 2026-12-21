"use client";

import { useId } from "react";
import { useMutation } from "@tanstack/react-query";
import { Button } from "@/components/ui/Button";
import { ApiError, apiFetch } from "@/lib/api";

const sections = [
  ["requirements", "Requirements"],
  ["objections", "Objections"],
  ["decisions", "Decisions"],
  ["open_questions", "Open questions"],
] as const;

type Story = {
  story: ({ summary: string } & Record<(typeof sections)[number][0], string[]>) | null;
  source: "gemini" | "rules" | null;
  activities_used: number;
  limited: boolean;
};

export function StorySoFar({ parent, id }: { parent: "leads" | "deals"; id: string }) {
  const headingId = useId();
  const { data, error, isPending, mutate } = useMutation({
    mutationFn: () => apiFetch<Story>(`/api/v1/story-so-far/${parent}/${id}`, { method: "POST" }),
  });
  const story = data?.story;

  return (
    <section aria-labelledby={headingId} className="rounded-xl border border-field bg-white p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 basis-48">
          <h2 id={headingId} className="font-semibold text-slate-900">Story So Far</h2>
          <p className="mt-1 text-xs text-slate-600">
            Draft a handover from recent interactions. Bridge sends these notes to Google when Gemini is enabled.
          </p>
        </div>
        <Button type="button" variant="secondary" isLoading={isPending} onClick={() => mutate()}>
          {isPending ? "Generating…" : story ? "Refresh summary" : "Generate summary"}
        </Button>
      </div>
      {error ? (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error instanceof ApiError ? error.detail : "Could not generate the summary. Try again."}
        </p>
      ) : null}
      <div aria-live="polite" aria-busy={isPending}>
        {data && !story ? <p className="mt-3 text-sm text-slate-600">No interactions to summarize yet.</p> : null}
        {data && story ? (
          <div className="mt-4 space-y-4 break-words text-sm text-slate-700">
            <p>{story.summary}</p>
            <dl className="grid gap-3 sm:grid-cols-2">
              {sections.map(([field, label]) => (
                <div key={field} className="min-w-0 rounded-lg bg-slate-50 p-3">
                  <dt className="font-semibold text-slate-900">{label}</dt>
                  <dd className="mt-1">
                    {story[field].length ? (
                      <ul className="list-disc space-y-1 pl-4">
                        {story[field].map((item, index) => <li key={`${index}-${item}`}>{item}</li>)}
                      </ul>
                    ) : <span className="text-slate-600">None found.</span>}
                  </dd>
                </div>
              ))}
            </dl>
            <p className="text-xs text-slate-600">
              {data.source === "gemini" ? "AI draft" : "Rules-based draft"} from {data.activities_used}{" "}
              {data.activities_used === 1 ? "interaction" : "interactions"}.
              {data.limited ? " Some history was omitted." : ""} Review before handing over.
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
