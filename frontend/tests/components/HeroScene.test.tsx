import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HeroScene } from "@/features/landing/components/HeroScene";
import { createLeadFlow } from "@/features/landing/scene/leadFlow";
import { INTRO_SECONDS } from "@/features/landing/scene/timeline";

vi.mock("@/features/landing/scene/leadFlow", () => ({
  createLeadFlow: vi.fn(),
}));

const flow = {
  prepare: vi.fn(),
  render: vi.fn(),
  resize: vi.fn(),
  dispose: vi.fn(),
};
const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
let frames: FrameRequestCallback[] = [];
let showOnScreen: (isIntersecting: boolean) => void = () => {};

function setUp({ reducedMotion = false, webgl = true, isLate = false } = {}) {
  vi.stubGlobal("matchMedia", (query: string) => ({
    matches: query.includes("reduced-motion") ? reducedMotion : true,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  getContext.mockReturnValue((webgl ? {} : null) as never);
  const { container, unmount } = render(<HeroScene />);
  // jsdom does not run the CSS that holds the still image back, so set its state here.
  container.querySelector("img")!.style.opacity = isLate ? "1" : "0";
  const scene = container.querySelector<HTMLElement>("[data-scene]")!;
  return { scene, unmount, canvas: () => container.querySelector("canvas") };
}

/** Run the waiting animation frame, `ms` after the start. */
function runFrame(ms: number) {
  const waiting = frames;
  frames = [];
  act(() => waiting.forEach((frame) => frame(performance.now() + ms)));
}

beforeEach(() => {
  frames = [];
  vi.mocked(createLeadFlow).mockReset().mockReturnValue(flow);
  Object.values(flow).forEach((mock) => mock.mockReset());
  vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) =>
    frames.push(frame),
  );
  vi.stubGlobal("cancelAnimationFrame", () => {
    frames = [];
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    "IntersectionObserver",
    class {
      constructor(callback: (entries: unknown[]) => void) {
        showOnScreen = (isIntersecting) =>
          act(() => callback([{ isIntersecting }]));
      }
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("HeroScene", () => {
  it("is decoration only", () => {
    const { scene } = setUp({ reducedMotion: true });
    expect(scene).toHaveAttribute("aria-hidden", "true");
    expect(scene).toHaveClass("pointer-events-none");
    expect(scene.querySelector("img")).toHaveAttribute("alt", "");
    expect(scene.querySelector("button")).toBeNull();
  });

  it("shows the still image and never asks for WebGL when motion is reduced", async () => {
    const { canvas } = setUp({ reducedMotion: true });
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(getContext).not.toHaveBeenCalled();
    expect(createLeadFlow).not.toHaveBeenCalled();
    expect(canvas()).toBeNull();
  });

  it("shows the still image when WebGL is missing", async () => {
    const { scene, canvas } = setUp({ webgl: false });
    await waitFor(() => expect(scene).toHaveAttribute("data-scene", "still"));
    expect(createLeadFlow).not.toHaveBeenCalled();
    expect(canvas()).toBeNull();
    expect(scene.querySelector("img")).not.toHaveClass("invisible");
  });

  it("shows the still image when the scene fails to start", async () => {
    vi.mocked(createLeadFlow).mockImplementation(() => {
      throw new Error("No GPU");
    });
    const { scene, canvas } = setUp();
    await waitFor(() => expect(scene).toHaveAttribute("data-scene", "still"));
    expect(canvas()).toBeNull();
  });

  it("does not start over a still image that is already showing", async () => {
    const { scene } = setUp({ isLate: true });
    await waitFor(() => expect(scene).toHaveAttribute("data-scene", "still"));
    expect(createLeadFlow).not.toHaveBeenCalled();
  });

  it("shows the scene only after the slow graphics work is done", async () => {
    let finish = () => {};
    flow.prepare.mockReturnValue(
      new Promise<void>((resolve) => {
        finish = resolve;
      }),
    );
    const { scene, canvas } = setUp();
    await waitFor(() => expect(flow.prepare).toHaveBeenCalled());
    expect(scene).toHaveAttribute("data-scene", "waiting");
    expect(canvas()).toBeNull();
    expect(frames).toHaveLength(0);
    finish();
    await waitFor(() => expect(scene).toHaveAttribute("data-scene", "live"));
    expect(canvas()).not.toBeNull();
  });

  it("keeps the still image when it appeared during the slow graphics work", async () => {
    const { scene, canvas } = setUp();
    flow.prepare.mockImplementation(async () => {
      scene.querySelector("img")!.style.opacity = "1";
    });
    await waitFor(() => expect(scene).toHaveAttribute("data-scene", "still"));
    expect(canvas()).toBeNull();
    expect(flow.dispose).toHaveBeenCalledTimes(1);
  });

  it("stops asking for frames when the intro is over", async () => {
    const { scene } = setUp();
    await waitFor(() => expect(scene).toHaveAttribute("data-scene", "live"));
    let count = 0;
    while (frames.length > 0 && count < 500) {
      count += 1;
      runFrame(count * 100);
    }
    expect(count).toBeGreaterThan(10);
    expect(count).toBeLessThan(500);
    const [lastTime] = flow.render.mock.lastCall!;
    expect(lastTime).toBeGreaterThanOrEqual(INTRO_SECONDS);
  });

  it("waits while it is off screen", async () => {
    const { scene } = setUp();
    await waitFor(() => expect(scene).toHaveAttribute("data-scene", "live"));
    showOnScreen(false);
    expect(frames).toHaveLength(0);
    showOnScreen(true);
    expect(frames).toHaveLength(1);
  });

  it("frees the scene and its canvas on unmount", async () => {
    const { scene, unmount, canvas } = setUp();
    await waitFor(() => expect(scene).toHaveAttribute("data-scene", "live"));
    expect(canvas()).not.toBeNull();
    unmount();
    expect(flow.dispose).toHaveBeenCalledTimes(1);
    expect(frames).toHaveLength(0);
  });
});
