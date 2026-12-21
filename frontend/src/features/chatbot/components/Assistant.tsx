"use client";

import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  Briefcase,
  CalendarDays,
  Clock,
  History,
  Info,
  Languages,
  Loader2,
  Lock,
  MessageSquare,
  Plus,
  ShieldCheck,
  Sparkles,
  Trash2,
  TrendingDown,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import {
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
  AssistantAvatar,
  MessageView,
  UserBubble,
} from "@/features/chatbot/components/MessageView";
import {
  CHAT_GROUPS,
  chatGroup,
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
  icon: LucideIcon;
  topic: string;
  question: string;
}

const SUGGESTIONS: Record<string, Suggestion[]> = {
  sales_rep: [
    { icon: Users, topic: "My leads", question: "How many leads do I have?" },
    {
      icon: Clock,
      topic: "Needs attention",
      question: "Which leads had no contact for 7 days?",
    },
    {
      icon: CalendarDays,
      topic: "This month",
      question: "ei mashe koyta notun lead asche?",
    },
    {
      icon: Wallet,
      topic: "Biggest budget",
      question: "আমার সবচেয়ে বেশি বাজেটের লিড কোনটা?",
    },
  ],
  manager: [
    {
      icon: BarChart3,
      topic: "Team results",
      question: "Compare the performance of my sales reps",
    },
    {
      icon: Briefcase,
      topic: "Open deals",
      question: "Which open deals do we have?",
    },
    {
      icon: TrendingDown,
      topic: "Lost deals",
      question: "deal hariye jawar main karon ki?",
    },
    {
      icon: CalendarDays,
      topic: "This month",
      question: "এই মাসে কয়টা নতুন লিড এসেছে?",
    },
  ],
};
const PROMISES: Array<{ icon: LucideIcon; text: string }> = [
  { icon: Languages, text: "English, Bangla and Banglish" },
  { icon: Lock, text: "Only records you can see" },
];

function EngineChip() {
  const settings = useAssistantSettingsQuery();
  if (!settings.data) return null;
  const gemini = settings.data.engine !== "rules";
  const Icon = gemini ? Sparkles : ShieldCheck;
  return (
    <span
      className={`hidden h-6 items-center gap-1 rounded-full border px-2 text-xs font-medium sm:inline-flex ${
        gemini
          ? "border-blue-200 bg-blue-50 text-blue-700"
          : "border-slate-200 bg-slate-50 text-slate-700"
      }`}
    >
      <Icon className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
      {gemini ? "Gemini" : "Built-in rules"}
    </span>
  );
}

/** Where the question goes. On a phone the long Gemini text folds into one line. */
function EngineNotice() {
  const settings = useAssistantSettingsQuery();
  const [open, setOpen] = useState(false);
  if (!settings.data && !settings.isError) return null;
  const gemini = settings.data?.engine !== "rules";
  const folds = gemini && !settings.isError;
  const Icon = gemini ? Info : ShieldCheck;
  return (
    <div className="flex justify-center gap-1.5 text-xs text-slate-500">
      <Icon
        className={`mt-px h-3.5 w-3.5 shrink-0 ${gemini ? "text-amber-700" : "text-slate-400"}`}
        strokeWidth={1.75}
        aria-hidden="true"
      />
      <div className="flex min-w-0 flex-col gap-1">
        {folds ? (
          <p className="sm:hidden">
            Sent to Google Gemini. Do not type real customer details.{" "}
            <button
              type="button"
              onClick={() => setOpen(!open)}
              aria-expanded={open}
              aria-controls="assistant-notice"
              className="font-medium text-slate-700 underline underline-offset-2 focus-visible:outline-2 focus-visible:outline-blue-700"
            >
              {open ? "Less" : "More"}
            </button>
          </p>
        ) : null}
        <p
          id="assistant-notice"
          className={folds && !open ? "hidden sm:block" : undefined}
        >
          {settings.isError
            ? "Could not check how questions are read. Your question may be sent to Google Gemini."
            : gemini
              ? "Your question is sent to Google Gemini to understand it. CRM records are not sent. On the free plan, do not type real customer details."
              : "Questions are read by built-in rules on the Bridge server. Nothing is sent to an outside service."}
        </p>
      </div>
    </div>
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
  const chats = sessions.data ?? [];
  const groups = CHAT_GROUPS.map((name) => ({
    name,
    chats: chats.filter((chat) => chatGroup(chat.updated_at, now) === name),
  })).filter((group) => group.chats.length > 0);

  return (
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
                    className={`flex w-full min-w-0 items-center gap-2.5 rounded-lg py-2 pl-2.5 pr-9 text-left text-sm transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-blue-700 ${
                      chat.id === current
                        ? "bg-white font-medium text-slate-900 shadow-sm ring-1 ring-slate-200"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <MessageSquare
                      className={`h-4 w-4 shrink-0 ${chat.id === current ? "text-blue-700" : "text-slate-400"}`}
                      strokeWidth={1.75}
                      aria-hidden="true"
                    />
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
          Your questions will be listed here.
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
  );
}

function Welcome({ onPick }: { onPick: (question: string) => void }) {
  const user = useAuthStore((state) => state.user);
  const suggestions =
    SUGGESTIONS[user?.role === "sales_rep" ? "sales_rep" : "manager"];
  const firstName = user?.full_name?.trim().split(/\s+/)[0];
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-7 py-6 text-center">
      <div className="flex flex-col items-center gap-4">
        <span
          aria-hidden="true"
          className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-700 text-white shadow-sm"
        >
          <Sparkles className="h-6 w-6" strokeWidth={1.5} />
        </span>
        <div className="flex max-w-lg flex-col gap-1.5">
          <h2 className="text-xl font-semibold tracking-tight text-slate-900 sm:text-2xl">
            {firstName ? `Hi ${firstName}, what` : "What"} would you like to
            know?
          </h2>
          <p className="text-sm leading-relaxed text-slate-600">
            Ask about your leads, customers, deals, activities and sales
            results. Every answer links to the records it used.
          </p>
        </div>
      </div>
      <ul
        className="grid w-full gap-2.5 sm:grid-cols-2"
        aria-label="Example questions"
      >
        {suggestions.map(({ icon: Icon, topic, question }) => (
          <li key={question}>
            <button
              type="button"
              onClick={() => onPick(question)}
              aria-label={question}
              className="group flex h-full w-full items-start gap-3 rounded-xl border border-slate-200 bg-white p-3.5 text-left transition-colors hover:border-blue-300 hover:bg-blue-50 focus-visible:outline-2 focus-visible:outline-blue-700"
            >
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 transition-colors group-hover:bg-blue-100 group-hover:text-blue-700">
                <Icon className="h-4 w-4" strokeWidth={1.75} />
              </span>
              <span className="flex min-w-0 flex-col gap-0.5">
                <span className="text-xs font-medium text-slate-500">
                  {topic}
                </span>
                <span className="text-sm text-slate-800">{question}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      <ul className="flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs text-slate-500">
        {PROMISES.map(({ icon: Icon, text }) => (
          <li key={text} className="inline-flex items-center gap-1.5">
            <Icon
              className="h-3.5 w-3.5 text-slate-400"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            {text}
          </li>
        ))}
      </ul>
    </div>
  );
}

function Thinking() {
  return (
    <div className="flex gap-3">
      <AssistantAvatar />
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
    </div>
  );
}

function Thread({
  sessionId,
  pending,
  onPick,
  onRetryOpen,
}: {
  sessionId: string | null;
  pending: string | null;
  onPick: (question: string) => void;
  onRetryOpen: () => void;
}) {
  const session = useSessionQuery(sessionId);
  const endRef = useRef<HTMLDivElement>(null);
  const count = session.data?.messages.length ?? 0;

  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: "end" });
  }, [count, pending]);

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
  if (!messages.length && !pending) return <Welcome onPick={onPick} />;
  return (
    <div
      role="log"
      aria-live="polite"
      aria-label="Conversation"
      className="flex flex-col gap-6"
    >
      {messages.map((message, index) => (
        <MessageView
          key={message.id}
          message={message}
          onAsk={index === messages.length - 1 && !pending ? onPick : undefined}
        />
      ))}
      {pending ? (
        <>
          <UserBubble text={pending} />
          <Thinking />
        </>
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

  function open(id: string | null) {
    setError(null);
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
    setText("");
    try {
      const result = await askMutation.mutateAsync({
        question: trimmed,
        session_id: sessionId,
      });
      if (result.session.id !== sessionId)
        router.replace(`${PAGE}?chat=${result.session.id}`);
    } catch (askError) {
      setText(trimmed);
      toast.error(errorText(askError));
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
        <p className="flex shrink-0 items-center gap-1.5 border-t border-slate-200 px-5 py-3 text-xs text-slate-500">
          <Lock
            className="h-3.5 w-3.5 shrink-0 text-slate-400"
            strokeWidth={1.75}
            aria-hidden="true"
          />
          Only you can see your chats.
        </p>
      </aside>

      <section
        aria-label="Conversation with the assistant"
        className={`${showChats ? "hidden" : "flex"} min-w-0 flex-1 flex-col lg:flex`}
      >
        <header className="flex h-16 shrink-0 items-center gap-3 border-b border-slate-200 px-4 sm:px-6">
          <AssistantAvatar />
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-sm font-semibold text-slate-900">
              CRM Assistant
            </h1>
            <p className="truncate text-xs text-slate-500">
              Reads your records. Never changes them.
            </p>
          </div>
          <EngineChip />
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
              onPick={(question) => void send(question)}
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
                  : "border-field focus-within:border-blue-700 focus-within:ring-blue-700/10"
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
              ) : (
                <p className="hidden shrink-0 text-slate-400 sm:block">
                  Enter to send, Shift+Enter for a new line
                </p>
              )}
            </div>
            <EngineNotice />
          </div>
        </form>
      </section>
    </div>
  );
}
