"use client";

import Link from "next/link";
import { useRef, useState, type MouseEvent, type ReactNode } from "react";
import {
  AnimatePresence,
  motion,
  useMotionTemplate,
  useMotionValue,
  useSpring,
} from "motion/react";
import { ArrowRight } from "lucide-react";

export const OVERVIEW_EASE = [0.22, 1, 0.36, 1] as const;

export const OVERVIEW_SPRING = {
  type: "spring" as const,
  stiffness: 380,
  damping: 30,
  mass: 0.75,
};

/** Soft multi-stop neutral shimmer matching Bridge's warm canvas palette. */
export function ShimmerBlock({ className = "" }: { className?: string }) {
  return <div className={`bridge-shimmer rounded-lg ${className}`} />;
}

/**
 * Interactive dashboard card with subtle pointer-tracked 3D perspective tilt and
 * a soft neutral specular spotlight. Falls back to static flat hover on touch
 * devices and under `prefers-reduced-motion`.
 */
export function TiltSpotlightCard({
  children,
  className = "",
  tilt = true,
  delay = 0,
}: {
  children: ReactNode;
  className?: string;
  tilt?: boolean;
  delay?: number;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);

  const rotateX = useMotionValue(0);
  const rotateY = useMotionValue(0);
  const pointerX = useMotionValue(50);
  const pointerY = useMotionValue(50);

  const smoothRotateX = useSpring(rotateX, { stiffness: 300, damping: 26 });
  const smoothRotateY = useSpring(rotateY, { stiffness: 300, damping: 26 });
  const spotlight = useMotionTemplate`radial-gradient(280px circle at ${pointerX}% ${pointerY}%, color-mix(in srgb, var(--bridge-accent) 12%, transparent), transparent 65%)`;

  function handleMove(event: MouseEvent<HTMLDivElement>) {
    const el = cardRef.current;
    if (!el || typeof window === "undefined") return;
    if (
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ||
      !window.matchMedia?.("(hover: hover) and (pointer: fine)").matches
    ) {
      return;
    }
    const rect = el.getBoundingClientRect();
    const xPct = (event.clientX - rect.left) / rect.width;
    const yPct = (event.clientY - rect.top) / rect.height;
    pointerX.set(xPct * 100);
    pointerY.set(yPct * 100);
    if (tilt) {
      rotateY.set((xPct - 0.5) * 6);
      rotateX.set((0.5 - yPct) * 6);
    }
  }

  function handleLeave() {
    setHovered(false);
    rotateX.set(0);
    rotateY.set(0);
  }

  return (
    <motion.div
      ref={cardRef}
      initial={{ opacity: 0, y: 14 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.42, delay, ease: OVERVIEW_EASE }}
      onMouseEnter={() => setHovered(true)}
      onMouseMove={handleMove}
      onMouseLeave={handleLeave}
      style={
        tilt
          ? {
              transformPerspective: 900,
              rotateX: smoothRotateX,
              rotateY: smoothRotateY,
            }
          : undefined
      }
      className={`group relative overflow-hidden rounded-2xl border border-slate-200/90 bg-white shadow-[0_1px_2px_rgba(36,22,21,0.04)] transition-[border-color,box-shadow] duration-200 hover:border-slate-300/90 hover:shadow-[0_10px_28px_-14px_rgba(36,22,21,0.14)] ${className}`}
    >
      <motion.div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 transition-opacity duration-200"
        style={{ background: spotlight, opacity: hovered ? 1 : 0 }}
      />
      <div className="relative z-10 h-full">{children}</div>
    </motion.div>
  );
}

/** Single-DOM-node number pop-in transition that stays screen-reader and test friendly. */
export function PopNumber({
  value,
  className = "",
}: {
  value: string | number;
  className?: string;
}) {
  return (
    <span className="inline-flex overflow-hidden align-bottom">
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={String(value)}
          initial={{ opacity: 0, y: 10, scale: 0.94 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          exit={{ opacity: 0, y: -8, scale: 0.96 }}
          transition={OVERVIEW_SPRING}
          className={className}
        >
          {value}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/** Crisp vertical crossfade swap for changing labels, badges, and meta descriptions. */
export function StateText({
  textKey,
  children,
  className = "",
}: {
  textKey: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={`inline-flex overflow-hidden align-middle ${className}`}>
      <AnimatePresence mode="popLayout" initial={false}>
        <motion.span
          key={textKey}
          initial={{ opacity: 0, y: 5 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: -5 }}
          transition={{ duration: 0.18, ease: OVERVIEW_EASE }}
          className="inline-block"
        >
          {children}
        </motion.span>
      </AnimatePresence>
    </span>
  );
}

/** Secondary navigation link with directional arrow nudge and animated left-to-right underline. */
export function LearnMoreLink({
  href,
  children,
  className = "",
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  return (
    <Link
      href={href}
      className={`group/link relative inline-flex shrink-0 items-center gap-1 rounded py-0.5 text-xs font-medium text-blue-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-700 ${className}`}
    >
      <span className="relative">
        {children}
        <span
          aria-hidden="true"
          className="absolute inset-x-0 -bottom-0.5 h-px origin-left scale-x-0 bg-current transition-transform duration-200 ease-out group-hover/link:scale-x-100"
        />
      </span>
      <ArrowRight
        className="h-3.5 w-3.5 transition-transform duration-200 ease-out group-hover/link:translate-x-0.5"
        strokeWidth={1.75}
        aria-hidden="true"
      />
    </Link>
  );
}

/** GPU-composited clip-path progress bar reveal for pipeline stages and lead sources. */
export function RevealBar({
  percent,
  color,
  delay = 0,
  trackClassName = "h-2 w-full overflow-hidden rounded-full bg-slate-100",
}: {
  percent: number;
  color: string;
  delay?: number;
  trackClassName?: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  return (
    <div className={trackClassName}>
      <motion.div
        initial={{ clipPath: "inset(0 100% 0 0 round 9999px)" }}
        animate={{ clipPath: `inset(0 ${100 - clamped}% 0 0 round 9999px)` }}
        transition={{ duration: 0.65, delay, ease: OVERVIEW_EASE }}
        className="h-full w-full rounded-full"
        style={{ backgroundColor: color }}
      />
    </div>
  );
}
