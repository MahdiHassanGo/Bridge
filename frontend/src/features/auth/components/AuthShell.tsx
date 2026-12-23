"use client";

import { usePathname } from "next/navigation";
import type { PointerEvent, ReactNode } from "react";
import {
  LazyMotion,
  MotionConfig,
  domAnimation,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from "motion/react";
import * as m from "motion/react-m";
import { Card } from "@/components/ui/Card";
import { Logo } from "@/components/ui/Logo";
import styles from "@/features/auth/auth.module.css";

const EASE_OUT = [0.2, 0.75, 0.2, 1] as const;
const SOFT = { stiffness: 70, damping: 18, mass: 0.6 } as const;

interface Scene {
  src: string;
  /** The same picture without motion. */
  still: string;
  width: number;
  height: number;
  title: string;
  text: string;
}

/** One picture and one line per page. The pictures are Storyset files, see public/auth/CREDITS.md. */
const SCENES: Record<"login" | "register", Scene> = {
  login: {
    src: "/auth/login.svg",
    still: "/auth/login-still.svg",
    width: 750,
    height: 500,
    title: "Your pipeline is right where you left it.",
    text: "Leads, follow-ups and deals, ready the moment you sign in.",
  },
  register: {
    src: "/auth/register.svg",
    still: "/auth/register-still.svg",
    width: 500,
    height: 500,
    title: "One place for every lead your team is working.",
    text: "Create your account and add your first lead today.",
  },
};

/**
 * The frame around the sign-in and register forms: the form on one side, a moving picture on the other.
 * Content only moves into place and never starts invisible, so the page reads without JavaScript.
 * With reduced motion, everything is simply in place.
 */
export function AuthShell({ children }: { children: ReactNode }) {
  const pathname = usePathname() ?? "/login";
  const page = pathname.startsWith("/register") ? "register" : "login";
  const scene = SCENES[page];
  const calm = useReducedMotion();

  // The picture and the discs behind it follow the pointer by a few pixels.
  const pointerX = useSpring(useMotionValue(0), SOFT);
  const pointerY = useSpring(useMotionValue(0), SOFT);
  const pictureX = useTransform(pointerX, (value) => value * 18);
  const pictureY = useTransform(pointerY, (value) => value * 12);
  const backX = useTransform(pointerX, (value) => value * -26);
  const backY = useTransform(pointerY, (value) => value * -18);

  function follow(event: PointerEvent<HTMLElement>) {
    if (calm || event.pointerType === "touch") return;
    const box = event.currentTarget.getBoundingClientRect();
    pointerX.set((event.clientX - box.left) / box.width - 0.5);
    pointerY.set((event.clientY - box.top) / box.height - 0.5);
  }

  function rest() {
    pointerX.set(0);
    pointerY.set(0);
  }

  return (
    <LazyMotion features={domAnimation} strict>
      <MotionConfig reducedMotion="user">
        <div className="relative flex min-h-screen flex-col bg-slate-50 lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.08fr)]">
          <header className="absolute left-5 top-5 z-10 sm:left-10 lg:left-16 lg:top-8">
            <Logo />
          </header>

          <main className="flex items-start justify-center px-4 pb-12 pt-8 sm:px-10 lg:min-h-screen lg:items-center lg:px-16 lg:py-24">
            <m.div
              key={page}
              initial={{ y: 24 }}
              animate={{ y: 0 }}
              transition={{ duration: 0.6, ease: EASE_OUT }}
              className={`${styles.stagger} w-full max-w-md motion-reduce:transform-none!`}
            >
              <Card className="shadow-[0_28px_60px_-36px_rgb(36_22_21/0.45)] sm:p-8">
                {children}
              </Card>
            </m.div>
          </main>

          {/* After the form in the page, so the keyboard reaches the form first. Shown above it on a phone. */}
          <aside
            data-testid="auth-art"
            data-page={page}
            onPointerMove={follow}
            onPointerLeave={rest}
            className={`${styles.art} relative flex flex-col items-center justify-center order-first overflow-hidden px-6 pb-6 pt-20 lg:order-none lg:min-h-screen lg:rounded-l-[2.5rem] lg:px-12 lg:py-16`}
          >
            <m.div
              aria-hidden="true"
              style={{ x: backX, y: backY }}
              className="absolute inset-0"
            >
              <span className={styles.discSage} />
              <span className={styles.discCoral} />
              <span className={styles.discCream} />
            </m.div>

            <m.div
              key={page}
              initial={{ y: 28, scale: 0.94 }}
              animate={{ y: 0, scale: 1 }}
              transition={{ type: "spring", stiffness: 120, damping: 16 }}
              style={{ x: pictureX, y: pictureY }}
              className="relative w-full max-w-[13rem] motion-reduce:transform-none! sm:max-w-[16rem] lg:max-w-[34rem]"
            >
              <picture>
                {/* The files move on their own. Visitors who ask for less motion get the still copy. */}
                <source
                  media="(prefers-reduced-motion: reduce)"
                  srcSet={scene.still}
                />
                <img
                  src={scene.src}
                  alt=""
                  width={scene.width}
                  height={scene.height}
                  fetchPriority="high"
                  decoding="async"
                  className="mx-auto h-auto max-h-[9.5rem] w-auto lg:max-h-[min(54vh,30rem)] lg:w-full"
                />
              </picture>
            </m.div>

            <m.div
              key={`${page}-words`}
              initial={{ y: 18 }}
              animate={{ y: 0 }}
              transition={{ duration: 0.7, delay: 0.12, ease: EASE_OUT }}
              className="relative mt-8 hidden max-w-md text-center motion-reduce:transform-none! lg:block"
            >
              <p className="text-2xl font-semibold leading-snug tracking-tight text-ink">
                {scene.title}
              </p>
              <p className="mt-2 text-sm text-slate-600">{scene.text}</p>
            </m.div>

            <a
              href="https://storyset.com"
              target="_blank"
              rel="noopener noreferrer"
              className="relative mt-3 rounded text-xs text-slate-600 underline-offset-2 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 lg:absolute lg:bottom-5 lg:right-6 lg:mt-0"
            >
              Illustrations by Storyset
            </a>
          </aside>
        </div>
      </MotionConfig>
    </LazyMotion>
  );
}
