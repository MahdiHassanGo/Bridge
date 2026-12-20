"use client";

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
  return (
    <ol className="flex gap-2 text-sm" aria-label="Progress">
      {STEPS.map((step, index) => {
        const isCurrent = step === current;
        return (
          <li
            key={step}
            aria-current={isCurrent ? "step" : undefined}
            className={`rounded-full border px-3 py-1 ${
              isCurrent
                ? "border-blue-700 bg-blue-50 font-medium text-blue-700"
                : "border-slate-200 bg-white text-slate-600"
            }`}
          >
            {index + 1}. {step}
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
        <div aria-hidden="true" className="h-96 animate-pulse rounded-xl bg-slate-200/70" />
      </div>
    );
  }
  const capture = query.data;
  if (!capture || capture.status === "discarded") {
    const isGone =
      capture !== undefined ||
      (query.error instanceof ApiError && [404, 422].includes(query.error.status));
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
        <ReviewForm key={capture.id} capture={capture} onDiscarded={onRestart} />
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
