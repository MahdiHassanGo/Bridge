"use client";

import Link from "next/link";
import { ArrowRight, ArrowUpRight, Check, Copy, RotateCcw } from "lucide-react";
import { useState } from "react";
import { Badge } from "@/components/ui/Badge";
import { clockTime, copyText } from "@/features/chatbot/format";
import type { ChatMessage, CitedRecord } from "@/features/chatbot/types";
import { LEAD_STATUSES, statusTone } from "@/features/leads/format";
import { toast } from "@/stores/toast-store";

const KINDS = { lead: "Lead", deal: "Deal", contact: "Contact" };
const QUIET_BUTTON =
  "rounded-md p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700";

/** Plain text, where lines that start with "- " become rows. Never rendered as HTML. */
function AnswerText({ text }: { text: string }) {
  const blocks: Array<{ items: string[] } | { line: string }> = [];
  for (const line of text.split("\n")) {
    const last = blocks.at(-1);
    if (line.startsWith("- ")) {
      if (last && "items" in last) last.items.push(line.slice(2));
      else blocks.push({ items: [line.slice(2)] });
    } else if (line.trim()) {
      blocks.push({ line });
    }
  }
  return (
    <div className="flex flex-col gap-2.5 break-words text-[15px] leading-7 text-slate-700">
      {blocks.map((block, index) =>
        "items" in block ? (
          <ul
            key={index}
            className="divide-y divide-slate-200 border-y border-slate-200 text-sm leading-6"
          >
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex} className="py-2 text-slate-800">
                {item}
              </li>
            ))}
          </ul>
        ) : (
          <p
            key={index}
            className={
              index === 0
                ? "text-base font-semibold leading-7 text-slate-900"
                : undefined
            }
          >
            {block.line}
          </p>
        ),
      )}
    </div>
  );
}

function RecordLink({
  record,
  position,
}: {
  record: CitedRecord;
  position: number | null;
}) {
  const kind = KINDS[record.type];
  // The same badge as on the Leads page, so a status reads the same everywhere.
  const status = LEAD_STATUSES.find((item) => item.value === record.status);
  const facts = Boolean(status || record.stage || record.amount);
  const who = [kind, record.customer, record.owner].filter(Boolean).join(" · ");
  // On a phone the status and amount go under the name, so a long budget cannot cut the name.
  const body = (
    <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-3 gap-y-1.5">
      {position ? (
        <span
          aria-hidden="true"
          className="w-4 shrink-0 text-xs tabular-nums text-slate-400"
        >
          {position}
        </span>
      ) : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-slate-900">
          {record.label}
        </span>
        <span className="block truncate text-xs text-slate-600">
          {facts ? (
            who
          ) : (
            <>
              <span className="sr-only">{kind}: </span>
              {record.detail || kind}
            </>
          )}
        </span>
      </span>
      {facts ? (
        <span
          className={`flex w-full items-center gap-2.5 sm:w-auto sm:shrink-0 sm:gap-4 sm:pl-0 ${position ? "pl-7" : ""}`}
        >
          {status ? (
            <Badge tone={statusTone(status.value)}>{status.label}</Badge>
          ) : record.stage ? (
            <Badge>{record.stage}</Badge>
          ) : null}
          {record.amount ? (
            <span className="text-xs tabular-nums text-slate-700 sm:w-48 sm:text-right">
              {record.amount}
            </span>
          ) : null}
        </span>
      ) : (
        <span aria-hidden="true" className="shrink-0 text-xs text-slate-400">
          {kind}
        </span>
      )}
    </span>
  );
  const row = "flex items-center gap-3 px-3.5 py-2.5";
  if (!record.lead_id) return <div className={row}>{body}</div>;
  return (
    <Link
      href={`/leads/${record.lead_id}`}
      className={`group ${row} transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700`}
    >
      {body}
      <ArrowUpRight
        className="h-4 w-4 shrink-0 text-slate-400 transition-colors group-hover:text-blue-700"
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <span className="sr-only">Open lead</span>
    </Link>
  );
}

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy the answer.");
    }
  }

  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      onClick={() => void copy()}
      aria-label={copied ? "Answer copied" : "Copy answer"}
      title="Copy"
      className={`${QUIET_BUTTON} ${copied ? "text-emerald-700" : ""}`}
    >
      <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}

export function UserBubble({
  text,
  time,
  failed = false,
}: {
  text: string;
  time?: string;
  /** The question did not reach the server. */
  failed?: boolean;
}) {
  return (
    <div className="flex flex-col items-end gap-1">
      <p
        className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md px-4 py-2.5 text-[15px] leading-relaxed ${
          failed
            ? "border border-red-300 bg-red-50 text-slate-900"
            : "bg-blue-700 text-white"
        }`}
      >
        <span className="sr-only">You asked: </span>
        {text}
      </p>
      {time ? <span className="text-xs text-slate-400">{time}</span> : null}
    </div>
  );
}

export function MessageView({
  message,
  onAsk,
  onAskAgain,
}: {
  message: ChatMessage;
  /** Given for the latest answer only: asks a next question, or picks a record by number. */
  onAsk?: (question: string) => void;
  /** Asks the question behind this answer once more, for a fresh result. */
  onAskAgain?: () => void;
}) {
  if (message.role === "user") {
    return (
      <UserBubble
        text={message.content}
        time={clockTime(message.created_at)}
      />
    );
  }
  const numbered = message.records.length > 1;
  const canChoose = Boolean(onAsk) && message.asks_which;
  const nextQuestions = onAsk ? message.suggestions : [];
  return (
    <article className="flex flex-col gap-3 text-sm text-slate-700">
      <div className="flex items-center gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          CRM Assistant
        </h3>
        <span className="text-xs text-slate-400">
          {clockTime(message.created_at)}
        </span>
        <span className="ml-auto flex items-center gap-0.5">
          {onAskAgain ? (
            <button
              type="button"
              onClick={onAskAgain}
              aria-label="Ask this question again"
              title="Ask again"
              className={QUIET_BUTTON}
            >
              <RotateCcw
                className="h-3.5 w-3.5"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </button>
          ) : null}
          <CopyButton text={copyText(message)} />
        </span>
      </div>
      <AnswerText text={message.content} />
      {message.records.length > 0 ? (
        <div className="flex flex-col gap-1.5">
          <p className="text-xs font-medium text-slate-500">
            Records used
            <span className="font-normal text-slate-400">
              {" "}
              · {message.records.length}
            </span>
          </p>
          <ol className="divide-y divide-slate-200 overflow-hidden rounded-lg border border-slate-200 bg-white">
            {message.records.map((record, index) => (
              <li
                key={`${record.type}-${record.id}`}
                className="flex items-center"
              >
                <div className="min-w-0 flex-1">
                  <RecordLink
                    record={record}
                    position={numbered ? index + 1 : null}
                  />
                </div>
                {canChoose ? (
                  <button
                    type="button"
                    onClick={() => onAsk?.(String(index + 1))}
                    aria-label={`Choose number ${index + 1}: ${record.label}`}
                    className="mr-2.5 h-8 shrink-0 rounded-lg border border-field bg-white px-3 text-xs font-medium text-slate-900 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700"
                  >
                    This one
                  </button>
                ) : null}
              </li>
            ))}
          </ol>
        </div>
      ) : null}
      {message.filters.length > 0 ? (
        <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 text-xs text-slate-500">
          <span className="font-medium text-slate-600">Based on</span>
          <ul aria-label="Filters used" className="contents">
            {message.filters.map((filter) => (
              <li
                key={filter}
                className="after:ml-1.5 after:text-slate-300 after:content-['·'] last:after:hidden"
              >
                {filter}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {nextQuestions.length > 0 ? (
        <div className="flex flex-col gap-1 border-t border-slate-200 pt-3">
          <p className="text-xs font-medium text-slate-500">Ask next</p>
          <ul aria-label="Ask next" className="flex flex-col items-start">
            {nextQuestions.map((question) => (
              <li key={question}>
                <button
                  type="button"
                  onClick={() => onAsk?.(question)}
                  className="group inline-flex items-center gap-1.5 rounded-md py-1 text-left text-sm text-blue-700 underline-offset-4 transition-colors hover:text-blue-800 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
                >
                  {question}
                  <ArrowRight
                    className="h-3.5 w-3.5 shrink-0 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                </button>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </article>
  );
}
