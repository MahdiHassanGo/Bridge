"use client";

import { useRef, useState, type ReactNode } from "react";
import { CalendarDays, Phone, StickyNote } from "lucide-react";
import {
  useMotionValueEvent,
  useReducedMotion,
  useScroll,
} from "motion/react";
import * as m from "motion/react-m";

const STEPS = [
  {
    title: "Add the lead",
    text: "Save the name, phone or email, budget, source and what the customer asked for.",
  },
  {
    title: "Give it an owner",
    text: "Assign the lead to a rep. It moves into their list, and their team head can see it too.",
  },
  {
    title: "Log each conversation",
    text: "Record calls, meetings, emails, messages and notes on one timeline.",
  },
  {
    title: "See what worked",
    text: "Compare conversion by source, team and rep, then decide where to spend your effort.",
  },
];

const LAST_STEP = STEPS.length - 1;

// Invented demo data, like the product screenshots.
const TIMELINE = [
  {
    icon: Phone,
    type: "Call",
    text: "Asked about parking and the handover date",
  },
  { icon: CalendarDays, type: "Meeting", text: "Visited the flat with family" },
  { icon: StickyNote, type: "Note", text: "Prefers a south-facing balcony" },
];

/**
 * Four steps that follow one lead. On wide screens the lead card fills in as the reader scrolls.
 * With reduced motion the finished card is shown from the start.
 */
export function LeadJourney() {
  const listRef = useRef<HTMLOListElement>(null);
  // The finished card is the starting state, so the page is complete without JavaScript.
  const [active, setActive] = useState(LAST_STEP);

  // 0 when the first step reaches the middle of the screen, 1 when the last one ends there.
  const { scrollYProgress } = useScroll({
    target: listRef,
    offset: ["start center", "end center"],
  });
  // With reduced motion the card stays finished, so nothing changes while the reader scrolls.
  const isStill = useReducedMotion();
  useMotionValueEvent(scrollYProgress, "change", (progress) => {
    if (isStill) return;
    setActive(Math.min(LAST_STEP, Math.floor(progress * STEPS.length)));
  });

  return (
    <div className="mt-12 lg:mt-6 lg:grid lg:grid-cols-2 lg:gap-20">
      <ol ref={listRef} className="relative">
        <li
          role="presentation"
          className="absolute bottom-24 left-5 top-5 w-px bg-slate-300 lg:bottom-[calc(20vh+3rem)] lg:top-[calc(20vh-3rem)]"
        >
          <m.span
            style={{ scaleY: scrollYProgress }}
            className="block h-full origin-top bg-blue-700 motion-reduce:transform-none!"
          />
        </li>
        {STEPS.map((step, index) => {
          const isReached = index <= active;
          return (
            <li
              key={step.title}
              aria-current={index === active ? "step" : undefined}
              className="relative grid grid-cols-[2.5rem_1fr] gap-x-5 pb-14 last:pb-0 lg:min-h-[40vh] lg:content-center lg:gap-x-7 lg:pb-0"
            >
              <span
                aria-hidden="true"
                className={`relative flex h-10 w-10 items-center justify-center rounded-full border text-sm font-semibold motion-safe:transition-colors motion-safe:duration-500 ${isReached ? "border-blue-700 bg-blue-700 text-white" : "border-slate-400 bg-white text-slate-700"}`}
              >
                {index + 1}
              </span>
              <div>
                <h3 className="pt-1 text-2xl font-semibold tracking-tight lg:text-3xl">
                  {step.title}
                </h3>
                <p className="mt-3 max-w-md text-lg leading-relaxed text-slate-700">
                  {step.text}
                </p>
                <div
                  aria-hidden="true"
                  className="mt-6 rounded-2xl bg-white p-5 shadow-lg shadow-blue-950/10 lg:hidden"
                >
                  <LeadPart step={index} />
                </div>
              </div>
            </li>
          );
        })}
      </ol>

      <div aria-hidden="true" className="hidden lg:-mb-28 lg:block">
        <div className="sticky top-24 flex h-[calc(100vh-7rem)] max-h-[46rem] items-center">
          <div className="w-full divide-y divide-slate-200 rounded-3xl bg-white px-8 shadow-2xl shadow-blue-950/15">
            {STEPS.map((step, index) => (
              <div key={step.title} className="grid py-6 *:[grid-area:1/1]">
                <Placeholder
                  isShown={index > active}
                  lines={index === 2 ? 3 : 1}
                />
                <m.div
                  initial={false}
                  animate={
                    index <= active
                      ? { opacity: 1, y: 0 }
                      : { opacity: 0, y: 16 }
                  }
                  transition={{ duration: 0.5, ease: "easeOut" }}
                >
                  <LeadPart step={index} />
                </m.div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function Placeholder({ isShown, lines }: { isShown: boolean; lines: number }) {
  return (
    <div
      className={`flex flex-col justify-around gap-3 motion-safe:transition-opacity motion-safe:duration-500 ${isShown ? "" : "opacity-0"}`}
    >
      {Array.from({ length: lines }, (_, index) => (
        <span key={index} className="flex items-center gap-3">
          <span className="h-9 w-9 shrink-0 rounded-full bg-slate-100" />
          <span className="h-3 w-1/2 rounded-full bg-slate-100" />
        </span>
      ))}
    </div>
  );
}

/** The part of the lead record that each step adds. */
function LeadPart({ step }: { step: number }) {
  if (step === 0) {
    return (
      <div>
        <p className="text-xl font-semibold tracking-tight">
          3 bed flat in Dhanmondi
        </p>
        <p className="mt-1 text-sm text-slate-600">
          Rahim Uddin, Uddin Traders
        </p>
        <div className="mt-4 flex flex-wrap gap-2 text-sm">
          <Tag className="border-green-200 bg-green-100 text-green-800">
            WhatsApp
          </Tag>
          <Tag className="border-slate-200 bg-slate-50 text-slate-700">
            BDT 80,00,000 to 95,00,000
          </Tag>
        </div>
      </div>
    );
  }
  if (step === 1) {
    return (
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="text-sm text-slate-600">Owner</p>
          <p className="font-medium">Arif Rahman</p>
        </div>
        <Tag className="border-blue-200 bg-blue-100 text-blue-800">
          Assigned
        </Tag>
      </div>
    );
  }
  if (step === 2) {
    return (
      <ul className="space-y-4">
        {TIMELINE.map(({ icon: Icon, type, text }) => (
          <li key={type} className="flex items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-slate-100 text-slate-700">
              <Icon className="h-4 w-4" />
            </span>
            <p className="text-sm text-slate-700">
              <span className="block font-medium text-slate-900">{type}</span>
              {text}
            </p>
          </li>
        ))}
      </ul>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <Tag className="border-emerald-200 bg-emerald-100 text-emerald-800">
        Converted
      </Tag>
      <p className="text-slate-700">
        Counted for <span className="font-medium text-slate-900">WhatsApp</span>{" "}
        and <span className="font-medium text-slate-900">Arif Rahman</span>
      </p>
    </div>
  );
}

function Tag({
  className,
  children,
}: {
  className: string;
  children: ReactNode;
}) {
  return (
    <span className={`rounded-md border px-2.5 py-1 font-medium ${className}`}>
      {children}
    </span>
  );
}
