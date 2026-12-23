"use client";

import {
  AlertCircle,
  ArrowDown,
  ArrowRight,
  ArrowUp,
  History,
  Loader2,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Fragment,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import {
  errorText,
  useAskMutation,
  useAssistantSettingsQuery,
  useDeleteSessionMutation,
  useSessionQuery,
  useSessionsQuery,
} from "@/features/chatbot/api";
import {
  MessageView,
  UserBubble,
} from "@/features/chatbot/components/MessageView";
import {
  CHAT_GROUPS,
  chatGroup,
  dayLabel,
  sameDay,
  shortWhen,
} from "@/features/chatbot/format";
import { ErrorBanner } from "@/features/leads/components/fields";
import { useAuthStore } from "@/stores/auth-store";
import { toast } from "@/stores/toast-store";

const PAGE = "/assistant";
export const MAX_QUESTION = 500;
const COLUMN = "mx-auto w-full max-w-3xl";
const ICON_BUTTON =
  "inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-600 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-blue-700";

interface Suggestion {
  topic: string;
  question: string;
}

const SUGGESTIONS: Record<string, Suggestion[]> = {
  sales_rep: [
    { topic: "My leads", question: "How many leads do I have?" },
    {
      topic: "Needs attention",
      question: "Which leads had no contact for 7 days?",
    },
    { topic: "This month", question: "ei mashe koyta notun lead asche?" },
    { topic: "Biggest budget", question: "আমার সবচেয়ে বেশি বাজেটের লিড কোনটা?" },
  ],
  manager: [
    {
      topic: "Team results",
      question: "Compare the performance of my sales reps",
    },
    { topic: "Open deals", question: "Which open deals do we have?" },
    { topic: "Lost deals", question: "deal hariye jawar main karon ki?" },
    { topic: "This month", question: "এই মাসে কয়টা নতুন লিড এসেছে?" },
  ],
};

/** One line that says an outside service reads the question. Nothing to say when none does. */
function EngineNotice() {
  const settings = useAssistantSettingsQuery();
  if (!settings.data && !settings.isError) return null;
  if (settings.data?.engine === "rules") return null;
  return (
    <p
      id="assistant-notice"
      className="px-1 text-center text-xs leading-relaxed text-slate-500"
    >
      Questions are processed by Google Gemini.
    </p>
  );
}

function ChatList({
  current,
  onOpen,
}: {
  current: string | null;
  onOpen: (id: string | null) => void;
}) {
  const sessions = useSessionsQuery();
  const deleteMutation = useDeleteSessionMutation();
  const [toDelete, setToDelete] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  async function handleDelete() {
    if (!toDelete) return;
    try {
      await deleteMutation.mutateAsync(toDelete);
      if (toDelete === current) onOpen(null);
      toast.success("Chat deleted.");
    } catch (error) {
      toast.error(errorText(error));
    }
    setToDelete(null);
  }

  const now = new Date();
  const wanted = query.trim().toLocaleLowerCase();
  const chats = (sessions.data ?? []).filter(
    (chat) => !wanted || chat.title.toLocaleLowerCase().includes(wanted),
  );
  const groups = CHAT_GROUPS.map((name) => ({
    name,
    chats: chats.filter((chat) => chatGroup(chat.updated_at, now) === name),
  })).filter((group) => group.chats.length > 0);

  return (
    <>
      {sessions.data?.length ? (
        <div className="relative shrink-0 px-3 pb-3">
          <label htmlFor="assistant-chat-search" className="sr-only">
            Search chats
          </label>
          <Search
            className="pointer-events-none absolute left-5.5 top-2.5 h-4 w-4 text-slate-400"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          <input
            id="assistant-chat-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search chats"
            className="h-9 w-full rounded-lg border border-field bg-white pl-8 pr-3 text-sm text-slate-900 outline-none transition-colors placeholder:text-slate-400 focus:border-slate-900 focus:ring-4 focus:ring-slate-900/10"
          />
        </div>
      ) : null}
      <nav
        aria-label="Recent chats"
        className="relative flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-3 pb-3"
      >
        {sessions.isLoading ? (
          <div
            aria-hidden="true"
            className="h-24 animate-pulse rounded-lg bg-slate-200/60"
          />
        ) : sessions.isError ? (
          <p className="px-2 text-sm text-slate-600">
            Could not load your chats.
          </p>
        ) : groups.length ? (
          groups.map((group) => (
            <section key={group.name} className="flex flex-col gap-1">
              <h3 className="px-2 text-xs font-medium text-slate-500">
                {group.name}
              </h3>
              <ul className="flex flex-col gap-0.5">
                {group.chats.map((chat) => (
                  <li key={chat.id} className="group relative">
                    <button
                      type="button"
                      onClick={() => onOpen(chat.id)}
                      aria-current={chat.id === current ? "page" : undefined}
                      className={`flex w-full min-w-0 items-center gap-2.5 rounded-lg py-2 pl-3 pr-9 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700 ${
                        chat.id === current
                          ? "bg-white font-medium text-slate-900 shadow-sm ring-1 ring-slate-200 before:absolute before:inset-y-2 before:left-0 before:w-0.5 before:rounded-full before:bg-blue-700"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                      }`}
                    >
                      <span className="min-w-0 flex-1 truncate">
                        {chat.title}
                      </span>
                      <span
                        aria-hidden="true"
                        className="shrink-0 text-xs font-normal text-slate-400 group-focus-within:invisible group-hover:invisible"
                      >
                        {shortWhen(chat.updated_at, now)}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setToDelete(chat.id)}
                      className="absolute right-1.5 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-slate-400 opacity-0 transition-opacity hover:bg-red-50 hover:text-red-700 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-blue-700 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:none)]:opacity-100"
                      aria-label={`Delete chat: ${chat.title}`}
                    >
                      <Trash2
                        className="h-4 w-4"
                        strokeWidth={1.75}
                        aria-hidden="true"
                      />
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))
        ) : (
          <p className="px-2 text-sm leading-relaxed text-slate-500">
            {wanted
              ? `No chat title has “${query.trim()}”.`
              : "Your questions will be listed here."}
          </p>
        )}
        <ConfirmDialog
          open={toDelete !== null}
          title="Delete this chat?"
          description="The questions and answers in it are removed for good. Your CRM records do not change."
          confirmLabel="Delete chat"
          tone="danger"
          isLoading={deleteMutation.isPending}
          onConfirm={() => void handleDelete()}
          onCancel={() => setToDelete(null)}
        />
      </nav>
    </>
  );
}

function Welcome({ onPick }: { onPick: (question: string) => void }) {
  const user = useAuthStore((state) => state.user);
  const suggestions =
    SUGGESTIONS[user?.role === "sales_rep" ? "sales_rep" : "manager"];
  const firstName = user?.full_name?.trim().split(/\s+/)[0];
  return (
    <div className="flex flex-1 flex-col justify-center gap-8 py-6">
      <div className="flex max-w-xl flex-col gap-2">
        <h2 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">
          {firstName ? `Hi ${firstName}, what` : "What"} would you like to
          know?
        </h2>
        <p className="text-[15px] leading-relaxed text-slate-600">
          Ask about your leads, customers, deals, activities and sales
          results.
        </p>
      </div>
      <div className="flex flex-col gap-2">
        <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Try asking
        </p>
        <ul
          className="divide-y divide-slate-200 border-y border-slate-200"
          aria-label="Example questions"
        >
          {suggestions.map(({ topic, question }) => (
            <li key={question}>
              <button
                type="button"
                onClick={() => onPick(question)}
                aria-label={question}
                className="group flex w-full items-baseline gap-4 py-3 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <span className="w-28 shrink-0 text-xs text-slate-500 sm:w-36">
                  {topic}
                </span>
                <span className="min-w-0 flex-1 text-[15px] text-slate-900 transition-colors group-hover:text-blue-700">
                  {question}
                </span>
                <ArrowRight
                  className="h-4 w-4 shrink-0 self-center text-slate-300 transition-colors group-hover:text-blue-700"
                  strokeWidth={1.75}
                  aria-hidden="true"
                />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function Thinking() {
  return (
    <p className="flex h-8 items-center gap-2.5 text-sm text-slate-500">
      <span aria-hidden="true" className="flex gap-1">
        {["-0.3s", "-0.15s", "0s"].map((delay) => (
          <span
            key={delay}
            style={{ animationDelay: delay }}
            className="h-1.5 w-1.5 animate-bounce rounded-full bg-slate-400 motion-reduce:animate-none"
          />
        ))}
      </span>
      Looking up your records...
    </p>
  );
}

function DayLine({ iso }: { iso: string }) {
  return (
    <p className="flex items-center gap-3 text-xs font-medium text-slate-500">
      <span aria-hidden="true" className="h-px flex-1 bg-slate-200" />
      {dayLabel(iso)}
      <span aria-hidden="true" className="h-px flex-1 bg-slate-200" />
    </p>
  );
}

interface FailedQuestion {
  question: string;
  reason: string;
}

const SMALL_BUTTON =
  "inline-flex h-8 items-center rounded-lg border px-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-blue-700";

function Thread({
  sessionId,
  pending,
  failed,
  onPick,
  onEdit,
  onRetryOpen,
}: {
  sessionId: string | null;
  pending: string | null;
  /** The last question, when the server did not take it. */
  failed: FailedQuestion | null;
  onPick: (question: string) => void;
  onEdit: (question: string) => void;
  onRetryOpen: () => void;
}) {
  const session = useSessionQuery(sessionId);
  const endRef = useRef<HTMLDivElement>(null);
  const count = session.data?.messages.length ?? 0;

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [count, pending, failed]);

  if (sessionId && session.isLoading) {
    return (
      <div aria-hidden="true" className="flex animate-pulse flex-col gap-6">
        <div className="h-10 w-1/2 self-end rounded-2xl bg-slate-100" />
        <div className="h-28 w-4/5 rounded-2xl bg-slate-100" />
        <div className="h-10 w-1/3 self-end rounded-2xl bg-slate-100" />
      </div>
    );
  }
  if (sessionId && session.isError) {
    return (
      <div className="flex flex-col items-start gap-3">
        <ErrorBanner message="This chat was deleted, or it belongs to someone else." />
        <Button variant="secondary" onClick={onRetryOpen}>
          Start a new chat
        </Button>
      </div>
    );
  }
  const messages = session.data?.messages ?? [];
  if (!messages.length && !pending && !failed)
    return <Welcome onPick={onPick} />;
  const lastAt = messages.at(-1)?.created_at;
  const startsToday =
    (pending || failed) &&
    (!lastAt || !sameDay(lastAt, new Date().toISOString()));
  return (
    <div
      role="log"
      aria-live="polite"
      aria-label="Conversation"
      className="flex flex-col gap-6"
    >
      {messages.map((message, index) => {
        const before = messages[index - 1];
        const asked =
          message.role === "assistant" && before?.role === "user"
            ? before.content
            : null;
        return (
          <Fragment key={message.id}>
            {!before || !sameDay(before.created_at, message.created_at) ? (
              <DayLine iso={message.created_at} />
            ) : null}
            <MessageView
              message={message}
              onAsk={
                index === messages.length - 1 && !pending && !failed
                  ? onPick
                  : undefined
              }
              onAskAgain={asked && !pending ? () => onPick(asked) : undefined}
            />
          </Fragment>
        );
      })}
      {startsToday ? <DayLine iso={new Date().toISOString()} /> : null}
      {pending ? (
        <>
          <UserBubble text={pending} />
          <Thinking />
        </>
      ) : failed ? (
        <div className="flex flex-col items-end gap-2">
          <UserBubble text={failed.question} failed />
          <p
            role="alert"
            className="flex max-w-[85%] items-start gap-1.5 text-right text-xs text-red-700"
          >
            <AlertCircle
              className="mt-px h-3.5 w-3.5 shrink-0"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <span>Not sent. {failed.reason}</span>
          </p>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => onEdit(failed.question)}
              className={`${SMALL_BUTTON} border-field bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900`}
            >
              Edit question
            </button>
            <button
              type="button"
              onClick={() => onPick(failed.question)}
              className={`${SMALL_BUTTON} border-blue-700 bg-blue-700 text-white hover:bg-blue-800`}
            >
              Try again
            </button>
          </div>
        </div>
      ) : null}
      <div ref={endRef} />
    </div>
  );
}

/** Ask, read the answer, open the records used. The chat id lives in the URL. */
export function Assistant() {
  const router = useRouter();
  const sessionId = useSearchParams().get("chat");
  const askMutation = useAskMutation();
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null);
  const [failed, setFailed] = useState<FailedQuestion | null>(null);
  const [showChats, setShowChats] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  const [scrolledUp, setScrolledUp] = useState(false);

  function handleScroll() {
    const box = scrollRef.current;
    if (!box) return;
    setScrolledUp(box.scrollHeight - box.scrollTop - box.clientHeight > 160);
  }

  function goToLatest() {
    const box = scrollRef.current;
    const calm = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    box?.scrollTo?.({
      top: box.scrollHeight,
      behavior: calm ? "auto" : "smooth",
    });
    setScrolledUp(false);
  }

  useEffect(() => {
    // Grow with the text, up to the limit set in CSS.
    const box = inputRef.current;
    if (!box || !box.scrollHeight) return;
    box.style.height = "auto";
    box.style.height = `${box.scrollHeight}px`;
  }, [text]);

  useEffect(() => {
    // A mouse means a keyboard is at hand. On a phone, focus would open the on-screen keyboard.
    if (window.matchMedia?.("(pointer: fine)").matches)
      inputRef.current?.focus();

    function jumpToQuestion(event: globalThis.KeyboardEvent) {
      const target = event.target instanceof Element ? event.target : null;
      const busy =
        target?.closest("input, textarea, select, [contenteditable='true']") ||
        document.querySelector("[role='dialog'], [role='alertdialog']");
      if (
        event.key !== "/" ||
        busy ||
        event.ctrlKey ||
        event.metaKey ||
        event.altKey
      )
        return;
      event.preventDefault();
      inputRef.current?.focus();
    }
    window.addEventListener("keydown", jumpToQuestion);
    return () => window.removeEventListener("keydown", jumpToQuestion);
  }, []);

  function open(id: string | null) {
    setError(null);
    setFailed(null);
    setShowChats(false);
    setScrolledUp(false);
    router.replace(id ? `${PAGE}?chat=${id}` : PAGE);
    inputRef.current?.focus();
  }

  async function send(question: string) {
    const trimmed = question.trim();
    const problem =
      trimmed === ""
        ? "Type a question first."
        : trimmed.length > MAX_QUESTION
          ? `Keep the question under ${MAX_QUESTION} characters.`
          : null;
    setError(problem);
    if (problem || askMutation.isPending) {
      inputRef.current?.focus();
      return;
    }
    setPending(trimmed);
    setFailed(null);
    setText("");
    try {
      const result = await askMutation.mutateAsync({
        question: trimmed,
        session_id: sessionId,
      });
      if (result.session.id !== sessionId)
        router.replace(`${PAGE}?chat=${result.session.id}`);
    } catch (askError) {
      // The question stays in the thread, where it can be sent again or changed.
      setFailed({ question: trimmed, reason: errorText(askError) });
    } finally {
      setPending(null);
      inputRef.current?.focus();
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send(text);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing
    ) {
      event.preventDefault();
      void send(text);
    }
  }

  const left = MAX_QUESTION - text.length;
  return (
    <div className="-m-6 flex h-[calc(100dvh-3.5rem)] min-h-[26rem] overflow-hidden bg-white lg:m-0 lg:h-[calc(100dvh-7.5rem)] lg:rounded-2xl lg:border lg:border-slate-200 lg:shadow-sm">
      <aside
        className={`${showChats ? "flex" : "hidden"} w-full min-w-0 flex-col bg-slate-50 lg:flex lg:w-72 lg:shrink-0 lg:border-r lg:border-slate-200`}
      >
        <div className="flex h-16 shrink-0 items-center justify-between gap-2 px-5">
          <h2 className="text-sm font-semibold text-slate-900">Chats</h2>
          <button
            type="button"
            onClick={() => setShowChats(false)}
            aria-label="Back to the conversation"
            className={`${ICON_BUTTON} lg:hidden`}
          >
            <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
          </button>
        </div>
        <div className="px-3 pb-4">
          <Button className="w-full" onClick={() => open(null)}>
            <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            New chat
          </Button>
        </div>
        <ChatList current={sessionId} onOpen={open} />
      </aside>

      <section
        aria-label="Conversation with the assistant"
        className={`${showChats ? "hidden" : "flex"} min-w-0 flex-1 flex-col lg:flex`}
      >
        <header className="flex h-16 shrink-0 items-center gap-3 border-b border-slate-200 px-4 sm:px-6">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[15px] font-semibold text-slate-900">
              CRM Assistant
            </h1>
          </div>
          <div className="flex lg:hidden">
            <button
              type="button"
              onClick={() => setShowChats(true)}
              aria-label="Show my chats"
              className={ICON_BUTTON}
            >
              <History
                className="h-4 w-4"
                strokeWidth={1.75}
                aria-hidden="true"
              />
            </button>
            <button
              type="button"
              onClick={() => open(null)}
              aria-label="New chat"
              className={ICON_BUTTON}
            >
              <Plus className="h-4 w-4" strokeWidth={2} aria-hidden="true" />
            </button>
          </div>
        </header>

        <div
          ref={scrollRef}
          onScroll={handleScroll}
          className="relative flex min-h-0 flex-1 flex-col overflow-y-auto px-4 py-6 sm:px-6"
        >
          <div className={`${COLUMN} flex flex-1 flex-col`}>
            <Thread
              sessionId={sessionId}
              pending={pending}
              failed={failed}
              onPick={(question) => void send(question)}
              onEdit={(question) => {
                setFailed(null);
                setText(question);
                inputRef.current?.focus();
              }}
              onRetryOpen={() => open(null)}
            />
          </div>
          {scrolledUp ? (
            <div className="pointer-events-none sticky bottom-0 z-10 flex h-0 justify-center">
              <button
                type="button"
                onClick={goToLatest}
                aria-label="Go to the latest message"
                className="pointer-events-auto flex h-9 w-9 -translate-y-9 items-center justify-center rounded-full border border-slate-200 bg-white text-slate-700 shadow-md transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700"
              >
                <ArrowDown
                  className="h-4 w-4"
                  strokeWidth={2}
                  aria-hidden="true"
                />
              </button>
            </div>
          ) : null}
        </div>

        <form
          onSubmit={handleSubmit}
          noValidate
          aria-label="Ask a question"
          className="shrink-0 px-4 pb-4 pt-2 sm:px-6"
        >
          <div className={`${COLUMN} flex flex-col gap-2`}>
            <label htmlFor="assistant-question" className="sr-only">
              Your question
            </label>
            <div
              className={`flex items-end gap-2 rounded-2xl border bg-white py-2 pl-4 pr-2 shadow-sm transition-colors focus-within:ring-4 ${
                error
                  ? "border-red-400 focus-within:ring-red-600/10"
                  : "border-field focus-within:border-slate-900 focus-within:ring-slate-900/10"
              }`}
            >
              <textarea
                id="assistant-question"
                ref={inputRef}
                rows={1}
                value={text}
                maxLength={MAX_QUESTION + 100}
                onChange={(event) => {
                  setText(event.target.value);
                  setError(null);
                }}
                onKeyDown={handleKeyDown}
                placeholder="Ask anything about your CRM..."
                aria-invalid={error !== null}
                aria-describedby="assistant-error assistant-notice"
                className="max-h-40 min-h-9 w-full flex-1 resize-none bg-transparent py-1.5 text-sm leading-6 text-slate-900 outline-none placeholder:text-slate-400"
              />
              <button
                type="submit"
                disabled={askMutation.isPending}
                className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 disabled:cursor-not-allowed ${
                  text.trim() || askMutation.isPending
                    ? "bg-blue-700 text-white hover:bg-blue-800"
                    : "bg-slate-200 text-slate-500 hover:bg-slate-300 hover:text-slate-900"
                }`}
              >
                {askMutation.isPending ? (
                  <Loader2
                    className="h-4 w-4 animate-spin motion-reduce:animate-none"
                    strokeWidth={2}
                    aria-hidden="true"
                  />
                ) : (
                  <ArrowUp
                    className="h-4 w-4"
                    strokeWidth={2.25}
                    aria-hidden="true"
                  />
                )}
                <span className="sr-only">Ask</span>
              </button>
            </div>
            <div className="flex min-h-4 justify-between gap-3 px-1 text-xs">
              <p id="assistant-error" role="alert" className="text-red-600">
                {error}
              </p>
              {left <= 100 ? (
                <p
                  className={`shrink-0 tabular-nums ${left < 0 ? "text-red-600" : "text-slate-500"}`}
                >
                  <span className="sr-only">Characters left: </span>
                  {left}
                </p>
              ) : null}
            </div>
            <EngineNotice />
          </div>
        </form>
      </section>
    </div>
  );
}
