"use client";

import { getImageProps } from "next/image";
import { useEffect, useRef, useState } from "react";
import { LANDING_IMAGES } from "@/features/landing/images";
import styles from "@/features/landing/landing.module.css";
import type { LeadFlow } from "@/features/landing/scene/leadFlow";
import { INTRO_SECONDS } from "@/features/landing/scene/timeline";

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";
/** Same width as the Tailwind `lg` breakpoint, where the scene moves beside the text. */
const WIDE_SCREEN = "(min-width: 1024px)";
const MOUSE = "(hover: hover) and (pointer: fine)";
const SMALL_SCREEN_FRAME_MS = 1000 / 30;
/** After a longer pause the intro continues from where it was, instead of jumping ahead. */
const LONGEST_STEP_MS = 100;
const AT_REST = 0.002;

type SceneState = "waiting" | "live" | "still";

const STILL_CLASSES: Record<SceneState, string> = {
  // Held back for a moment by CSS alone, so it also appears when JavaScript never runs.
  waiting: styles.lateStill,
  live: "invisible",
  still: "",
};

/** Run in the first idle moment, so the scene never delays the text or the form. */
function whenIdle(run: () => void): () => void {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(run, { timeout: 2000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 300);
  return () => window.clearTimeout(id);
}

/** Play the intro inside `host`. Returns a function that stops it and frees everything. */
function startScene(
  host: HTMLElement,
  still: HTMLElement,
  setState: (state: SceneState) => void,
): () => void {
  const canvas = document.createElement("canvas");
  canvas.className = `absolute inset-0 h-full w-full ${styles.canvas}`;
  const wideQuery = window.matchMedia(WIDE_SCREEN);
  const isWide = wideQuery.matches;
  const followsPointer = isWide && window.matchMedia(MOUSE).matches;
  const tilt = { x: 0, y: 0 };
  const target = { x: 0, y: 0 };
  let flow: LeadFlow | null = null;
  let isStopped = false;
  let isOnScreen = true;
  let frame = 0;
  let lastFrame = 0;
  let time = 0;

  /** True while the intro plays, or while the scene still turns towards the pointer. */
  function isMoving() {
    return (
      time < INTRO_SECONDS ||
      Math.abs(target.x - tilt.x) > AT_REST ||
      Math.abs(target.y - tilt.y) > AT_REST
    );
  }

  function draw(now: number) {
    frame = 0;
    // Real time, so a slow device shows fewer frames instead of a longer intro.
    const elapsed = Math.min(Math.max(now - lastFrame, 0), LONGEST_STEP_MS);
    // The small margin stops a 60 Hz screen from dropping to 20 frames per second.
    if (isWide || elapsed >= SMALL_SCREEN_FRAME_MS - 4) {
      lastFrame = now;
      time += elapsed / 1000;
      const follow = 1 - Math.exp(-elapsed / 180);
      tilt.x += (target.x - tilt.x) * follow;
      tilt.y += (target.y - tilt.y) * follow;
      flow?.render(time, tilt);
    }
    wake(false);
  }

  /** Ask for the next frame only when something moves and someone can see it. */
  function wake(isFresh = true) {
    if (frame || !flow || !isOnScreen || document.hidden || !isMoving()) return;
    if (isFresh) lastFrame = performance.now();
    frame = window.requestAnimationFrame(draw);
  }

  function sleep() {
    window.cancelAnimationFrame(frame);
    frame = 0;
  }

  function onVisibility() {
    sleep();
    wake();
  }

  function onPointerMove(event: PointerEvent) {
    target.x = (event.clientX / window.innerWidth) * 2 - 1;
    target.y = (event.clientY / window.innerHeight) * 2 - 1;
    wake();
  }

  /** On a slow device or connection the still image comes first. The story is not replayed over it. */
  function isStillShowing() {
    return Number(getComputedStyle(still).opacity) > 0;
  }

  function fit() {
    if (!flow || host.clientWidth === 0) return;
    flow.resize(host.clientWidth, host.clientHeight);
  }

  function resize() {
    fit();
    flow?.render(time, tilt);
  }

  const visibility = new IntersectionObserver((entries) => {
    isOnScreen = entries[entries.length - 1].isIntersecting;
    onVisibility();
  });
  const size = new ResizeObserver(resize);

  async function load() {
    const context = canvas.getContext("webgl2", {
      alpha: true,
      // Drawing at twice the size is not enough: without this the card edges look jagged.
      antialias: true,
      powerPreference: "high-performance",
    });
    if (!context) return stop();
    try {
      const { fontFamily } = getComputedStyle(host);
      const loadFont = (weight: number) =>
        // Without the brand font the labels use the next font in the list.
        document.fonts?.load(`${weight} 16px ${fontFamily}`).catch(() => []);
      const [{ createLeadFlow }] = await Promise.all([
        import("@/features/landing/scene/leadFlow"),
        loadFont(500),
        loadFont(600),
      ]);
      if (isStopped) return;
      if (isStillShowing()) return stop();
      const layout = isWide ? "wide" : "tall";
      flow = createLeadFlow({ canvas, context, layout, fontFamily });
      fit();
      await flow.prepare();
      if (isStopped) return;
      if (isStillShowing()) return stop();
      resize();
      host.append(canvas);
      canvas.addEventListener("webglcontextlost", stop);
      // The two layouts are built separately. After a switch, the matching still image is used.
      wideQuery.addEventListener("change", stop);
      document.addEventListener("visibilitychange", onVisibility);
      if (followsPointer) {
        window.addEventListener("pointermove", onPointerMove, {
          passive: true,
        });
      }
      visibility.observe(host);
      size.observe(host);
      setState("live");
      wake();
    } catch {
      // The scene is decoration, so any failure just leaves the still image.
      stop();
    }
  }

  const cancelIdle = whenIdle(load);

  function stop() {
    if (isStopped) return;
    isStopped = true;
    cancelIdle();
    sleep();
    visibility.disconnect();
    size.disconnect();
    canvas.removeEventListener("webglcontextlost", stop);
    wideQuery.removeEventListener("change", stop);
    document.removeEventListener("visibilitychange", onVisibility);
    window.removeEventListener("pointermove", onPointerMove);
    flow?.dispose();
    flow = null;
    canvas.remove();
    setState("still");
  }

  return stop;
}

/**
 * Decorative 3D scene: a short intro that ends in a finished picture and then stays still.
 * On desktop it turns slightly towards the mouse, and it draws nothing while it rests.
 * A still image of the same last frame is used when motion is reduced, WebGL is missing,
 * loading is slow, or anything fails.
 */
export function HeroScene() {
  const hostRef = useRef<HTMLDivElement>(null);
  const stillRef = useRef<HTMLImageElement>(null);
  const [state, setState] = useState<SceneState>("waiting");

  useEffect(() => {
    const host = hostRef.current;
    const still = stillRef.current;
    if (!host || !still || typeof window.matchMedia !== "function") return;
    const motionQuery = window.matchMedia(REDUCED_MOTION);
    if (motionQuery.matches) return;

    setState("waiting");
    const stop = startScene(host, still, setState);
    const onMotionChange = () => {
      if (motionQuery.matches) stop();
    };
    motionQuery.addEventListener("change", onMotionChange);
    return () => {
      motionQuery.removeEventListener("change", onMotionChange);
      stop();
    };
  }, []);

  const { sceneWide, sceneTall } = LANDING_IMAGES;
  const { props: wide } = getImageProps({ ...sceneWide, sizes: "62vw" });
  const { props: tall } = getImageProps({
    ...sceneTall,
    sizes: "(min-width: 640px) 576px, 100vw",
    loading: "eager",
  });

  return (
    <div
      ref={hostRef}
      aria-hidden="true"
      data-scene={state}
      className="pointer-events-none relative aspect-[61/72] w-full lg:absolute lg:inset-0 lg:aspect-auto"
    >
      <picture>
        <source media={WIDE_SCREEN} srcSet={wide.srcSet} sizes={wide.sizes} />
        <img
          {...tall}
          ref={stillRef}
          alt=""
          className={`absolute inset-0 h-full w-full object-contain object-right ${STILL_CLASSES[state]}`}
        />
      </picture>
    </div>
  );
}
