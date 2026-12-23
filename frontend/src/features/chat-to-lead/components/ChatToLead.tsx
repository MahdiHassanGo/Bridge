"use client";

import { Check } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ErrorBanner } from "@/features/leads/components/fields";
import { errorText, useCaptureQuery } from "@/features/chat-to-lead/api";
import { PasteForm } from "@/features/chat-to-lead/components/PasteForm";
import { ReviewForm } from "@/features/chat-to-lead/components/ReviewForm";
import { SavedPanel } from "@/features/chat-to-lead/components/SavedPanel";
import { ApiError } from "@/lib/api";

const PAGE = "/leads/capture";
const STEPS = ["Paste", "Review", "Saved"] as const;

function Steps({ current }: { current: (typeof STEPS)[number] }) {
  const currentIndex = STEPS.indexOf(current);
  return (
    <ol className="flex items-center gap-3 text-sm" aria-label="Progress">
      {STEPS.map((step, index) => {
        const isCurrent = step === current;
        // The last step has nothing after it, so it counts as done once reached.
        const isDone = index < currentIndex || current === "Saved";
        return (
          <li
            key={step}
            aria-current={isCurrent ? "step" : undefined}
            className="flex items-center gap-3"
          >
            {index > 0 ? (
              <span
                aria-hidden="true"
                className={`h-px w-6 sm:w-12 ${index <= currentIndex ? "bg-blue-300" : "bg-slate-300"}`}
              />
            ) : null}
            <span
              className={`flex items-center gap-2 ${
                isCurrent ? "font-medium text-slate-900" : "text-slate-600"
              }`}
            >
              <span
                className={`flex h-6 w-6 items-center justify-center rounded-full text-xs font-medium ${
                  isDone
                    ? "bg-blue-100 text-blue-800"
                    : isCurrent
                      ? "bg-blue-700 text-white"
                      : "border border-slate-300 bg-white text-slate-600"
                }`}
              >
                {isDone ? (
                  <>
                    <Check
                      className="h-3.5 w-3.5"
                      strokeWidth={2.5}
                      aria-hidden="true"
                    />
                    <span className="sr-only">Done:</span>
                  </>
                ) : (
                  index + 1
                )}
              </span>
              {step}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

function OpenCapture({ id, onRestart }: { id: string; onRestart: () => void }) {
  const query = useCaptureQuery(id);

  if (query.isLoading) {
    return (
      <div>
        <p className="sr-only">Loading chat...</p>
        <div
          aria-hidden="true"
          className="h-96 animate-pulse rounded-xl bg-slate-200/70"
        />
      </div>
    );
  }
  const capture = query.data;
  if (!capture || capture.status === "discarded") {
    const isGone =
      capture !== undefined ||
      (query.error instanceof ApiError &&
        [404, 422].includes(query.error.status));
    return (
      <Card className="flex flex-col items-start gap-4">
        <ErrorBanner
          message={
            isGone
              ? "This chat was discarded, or you do not have access to it."
              : errorText(query.error)
          }
        />
        <div className="flex gap-2">
          {isGone ? null : (
            <Button variant="secondary" onClick={() => void query.refetch()}>
              Try again
            </Button>
          )}
          <Button onClick={onRestart}>Paste a chat</Button>
        </div>
      </Card>
    );
  }
  return (
    <>
      <Steps current={capture.status === "confirmed" ? "Saved" : "Review"} />
      {capture.status === "confirmed" ? (
        <SavedPanel capture={capture} onRestart={onRestart} />
      ) : (
        <ReviewForm
          key={capture.id}
          capture={capture}
          onDiscarded={onRestart}
        />
      )}
    </>
  );
}

/** Paste, review, saved. The chat id lives in the URL, so a refresh keeps the chat open. */
export function ChatToLead() {
  const router = useRouter();
  const importId = useSearchParams().get("import");

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Chat-to-Lead
        </h1>
        <p className="text-sm text-slate-600">
          Turn a Bangla, Banglish or English chat into a lead. Nothing is saved
          to your leads until you confirm.
        </p>
      </div>
      {importId ? (
        <OpenCapture id={importId} onRestart={() => router.replace(PAGE)} />
      ) : (
        <>
          <Steps current="Paste" />
          <PasteForm
            onRead={(capture) => router.replace(`${PAGE}?import=${capture.id}`)}
          />
        </>
      )}
    </div>
  );
}
