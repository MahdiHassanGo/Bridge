"use client";

import type { ComponentProps, ReactNode } from "react";
import { LazyMotion, MotionConfig, useScroll } from "motion/react";
import * as m from "motion/react-m";

const EASE_OUT = [0.2, 0.75, 0.2, 1] as const;
const loadFeatures = () =>
  import("@/features/landing/motionFeatures").then((module) => module.default);

/**
 * Motion settings for the whole landing page.
 * Content only moves and never fades in, so the server-rendered page can be read without JavaScript.
 * With reduced motion, everything is simply in place.
 */
export function MotionRoot({ children }: { children: ReactNode }) {
  return (
    <LazyMotion features={loadFeatures} strict>
      <MotionConfig reducedMotion="user">{children}</MotionConfig>
    </LazyMotion>
  );
}

interface RevealProps {
  children: ReactNode;
  className?: string;
  /** Seconds to wait, for items that arrive one after another. */
  delay?: number;
  /** "tilt" also lays the block back a little, for wide screenshots. */
  from?: "below" | "tilt";
}

/** With reduced motion, blocks start in place instead of jumping there when they scroll into view. */
const STILL = "motion-reduce:transform-none!";

const HIDDEN = {
  below: { y: 44 },
  tilt: { y: 60, rotateX: 14, scale: 0.95, transformPerspective: 1400 },
};
const SHOWN = { y: 0, rotateX: 0, scale: 1 };

function revealProps({
  delay = 0,
  from = "below",
}: Pick<RevealProps, "delay" | "from">) {
  return {
    initial: HIDDEN[from],
    whileInView: SHOWN,
    viewport: { once: true, amount: 0.1 },
    transition: { duration: 0.9, delay, ease: EASE_OUT },
  } as const;
}

/** Slides its content into place when it scrolls into view. */
export function Reveal({ children, className, delay, from }: RevealProps) {
  return (
    <m.div
      {...revealProps({ delay, from })}
      className={`${STILL} ${className ?? ""}`}
    >
      {children}
    </m.div>
  );
}

/** The same as Reveal, for list items. */
export function RevealItem({ children, className, delay }: RevealProps) {
  return (
    <m.li {...revealProps({ delay })} className={`${STILL} ${className ?? ""}`}>
      {children}
    </m.li>
  );
}

/** Slides in as soon as the page opens. For the hero only. */
export function Enter({
  children,
  delay = 0,
}: Pick<RevealProps, "children" | "delay">) {
  return (
    <m.div
      initial={{ y: 32 }}
      animate={{ y: 0 }}
      transition={{ duration: 0.9, delay, ease: EASE_OUT }}
      className={STILL}
    >
      {children}
    </m.div>
  );
}

const SPRING = { type: "spring", stiffness: 420, damping: 26 } as const;

/** A link that lifts on hover and gives way when pressed. */
export function LiftLink({ children, ...props }: ComponentProps<typeof m.a>) {
  return (
    <m.a
      whileHover={{ y: -2 }}
      whileTap={{ scale: 0.97 }}
      transition={SPRING}
      {...props}
    >
      {children}
    </m.a>
  );
}

/** The same movement for a block, such as a card or a wrapped button. */
export function Lift({
  children,
  className,
}: Pick<RevealProps, "children" | "className">) {
  return (
    <m.div
      whileHover={{ y: -3 }}
      whileTap={{ scale: 0.99 }}
      transition={SPRING}
      className={className}
    >
      {children}
    </m.div>
  );
}

/** Three lines that join into one when they scroll into view. */
export function JoiningLines({
  className,
  height = 64,
}: {
  className?: string;
  /** Height of the drawing, on a width of 400. */
  height?: number;
}) {
  return (
    <svg
      viewBox={`0 0 400 ${height}`}
      preserveAspectRatio="none"
      fill="none"
      aria-hidden="true"
      className={className}
    >
      {[60, 200, 340].map((x, index) => (
        <m.path
          key={x}
          d={`M${x} 0C${x} ${height * 0.5625} 200 ${height * 0.375} 200 ${height}`}
          stroke="currentColor"
          strokeWidth="2"
          className="motion-reduce:[stroke-dasharray:none]!"
          initial={{ pathLength: 0 }}
          whileInView={{ pathLength: 1 }}
          viewport={{ once: true, amount: 0.6 }}
          transition={{ duration: 0.9, delay: index * 0.1, ease: "easeInOut" }}
        />
      ))}
    </svg>
  );
}

/**
 * A thin line that grows from left to right as the page is scrolled.
 * It only scales, and it is hidden when motion is reduced.
 */
export function ScrollProgress({ className }: { className?: string }) {
  const { scrollYProgress } = useScroll();
  return (
    <m.div
      aria-hidden="true"
      style={{ scaleX: scrollYProgress }}
      className={`origin-left motion-reduce:hidden ${className ?? ""}`}
    />
  );
}
