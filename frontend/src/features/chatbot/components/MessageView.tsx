"use client";

import Link from "next/link";
import {
  ArrowUpRight,
  Bot,
  Briefcase,
  Check,
  Copy,
  CornerDownRight,
  FileText,
  SlidersHorizontal,
  UserRound,
} from "lucide-react";
import { useState } from "react";
import { clockTime } from "@/features/chatbot/format";
import type { ChatMessage, CitedRecord } from "@/features/chatbot/types";
import { toast } from "@/stores/toast-store";

const REASONS: Record<string, string> = {
  quota: "Gemini reached its limit",
  unavailable: "Gemini did not respond",
  invalid_answer: "Gemini gave an answer that Bridge could not use",
};
const KINDS = {
  lead: { icon: FileText, name: "Lead", tile: "bg-blue-50 text-blue-700" },
  deal: {
    icon: Briefcase,
    name: "Deal",
    tile: "bg-emerald-50 text-emerald-700",
  },
  contact: {
    icon: UserRound,
    name: "Contact",
    tile: "bg-violet-50 text-violet-700",
  },
};

export function AssistantAvatar() {
  return (
    <span
      aria-hidden="true"
      className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-700 text-white"
    >
      <Bot className="h-4 w-4" strokeWidth={1.75} />
    </span>
  );
}

/** Plain text, where lines that start with "- " become a list. Never rendered as HTML. */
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
    <div className="flex flex-col gap-2 break-words leading-relaxed">
      {blocks.map((block, index) =>
        "items" in block ? (
          <ul
            key={index}
            className="flex list-disc flex-col gap-1.5 pl-5 marker:text-slate-400"
          >
            {block.items.map((item, itemIndex) => (
              <li key={itemIndex}>{item}</li>
            ))}
          </ul>
        ) : (
          <p
            key={index}
            className={index === 0 ? "font-medium text-slate-900" : undefined}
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
  const Icon = kind.icon;
  const body = (
    <>
      {position ? (
        <span
          aria-hidden="true"
          className="w-4 shrink-0 text-center text-xs font-medium tabular-nums text-slate-400"
        >
          {position}
        </span>
      ) : null}
      <span
        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${kind.tile}`}
      >
        <Icon className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-slate-900">
          {record.label}
        </span>
        <span className="block truncate text-xs text-slate-600">
          <span className="sr-only">{kind.name}: </span>
          {record.detail || kind.name}
        </span>
      </span>
    </>
  );
  const row = "flex items-center gap-3 px-3 py-2.5";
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
      className={`rounded-md p-1.5 transition-colors hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-blue-700 ${
        copied ? "text-emerald-700" : "text-slate-400 hover:text-slate-900"
      }`}
    >
      <Icon className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
    </button>
  );
}

export function UserBubble({
  text,
  time,
}: {
  text: string;
  time?: string;
}) {
  return (
    <div className="flex flex-col items-end gap-1">
      <p className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-br-md bg-blue-700 px-4 py-2.5 text-sm leading-relaxed text-white">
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
}: {
  message: ChatMessage;
  /** Given for the latest answer only: asks a next question, or picks a record by number. */
  onAsk?: (question: string) => void;
}) {
  if (message.role === "user") {
    return (
      <UserBubble
        text={message.content}
        time={clockTime(message.created_at)}
      />
    );
  }
  const reader =
    message.engine === "gemini"
      ? "Question understood by Gemini"
      : "Question understood by built-in rules";
  const numbered = message.records.length > 1;
  const canChoose = Boolean(onAsk) && message.asks_which;
  const nextQuestions = onAsk ? message.suggestions : [];
  return (
    <article className="flex flex-col gap-2.5 text-sm text-slate-700">
      <div className="flex items-center gap-3">
        <AssistantAvatar />
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <h3 className="text-sm font-medium text-slate-900">
            Bridge Assistant
          </h3>
          <span className="text-xs text-slate-400">
            {clockTime(message.created_at)}
          </span>
          <span className="ml-auto">
            <CopyButton text={message.content} />
          </span>
        </div>
      </div>
      <div className="flex min-w-0 flex-col gap-2.5 sm:pl-11">
        <div className="rounded-2xl rounded-tl-md border border-slate-200 bg-slate-50 px-4 py-3">
          <AnswerText text={message.content} />
        </div>
        {message.records.length > 0 ? (
          <div className="flex flex-col gap-1.5">
            <p className="text-xs font-medium text-slate-600">
              Records used
              <span className="font-normal text-slate-400">
                {" "}
                · {message.records.length}
              </span>
            </p>
            <ol className="divide-y divide-slate-100 overflow-hidden rounded-xl border border-slate-200 bg-white">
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
                      className="mr-2.5 h-8 shrink-0 rounded-lg border border-blue-200 bg-blue-50 px-3 text-xs font-medium text-blue-700 transition-colors hover:border-blue-300 hover:bg-blue-100 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700"
                    >
                      This one
                    </button>
                  ) : null}
                </li>
              ))}
            </ol>
          </div>
        ) : null}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-xs text-slate-500">
          {message.filters.length > 0 ? (
            <>
              <span className="inline-flex items-center gap-1 font-medium text-slate-600">
                <SlidersHorizontal
                  className="h-3 w-3"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
                Based on
              </span>
              <ul aria-label="Filters used" className="contents">
                {message.filters.map((filter) => (
                  <li
                    key={filter}
                    className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-slate-600"
                  >
                    {filter}
                  </li>
                ))}
              </ul>
            </>
          ) : null}
          <span className="basis-full">
            {reader}
            {message.fallback_reason
              ? `, because ${REASONS[message.fallback_reason]}`
              : ""}
          </span>
        </div>
        {nextQuestions.length > 0 ? (
          <ul aria-label="Ask next" className="flex flex-wrap gap-2 pt-1">
            {nextQuestions.map((question) => (
              <li key={question}>
                <button
                  type="button"
                  onClick={() => onAsk?.(question)}
                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1 text-left text-xs text-slate-700 transition-colors hover:border-blue-300 hover:bg-blue-50 hover:text-blue-800 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700"
                >
                  <CornerDownRight
                    className="h-3 w-3 shrink-0 text-slate-400"
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  {question}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    </article>
  );
}
