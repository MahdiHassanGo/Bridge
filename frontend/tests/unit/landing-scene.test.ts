import { describe, expect, it } from "vitest";
import {
  INQUIRY,
  inquiryAt,
  INTRO_SECONDS,
  LAYOUTS,
  pathAt,
  ROW,
  rowAt,
  SLOT_COUNT,
  type LayoutName,
} from "@/features/landing/scene/timeline";

const NAMES = Object.keys(LAYOUTS) as LayoutName[];

describe.each(NAMES)("hero scene, %s layout", (name) => {
  const layout = LAYOUTS[name];

  function everyPose(time: number) {
    return [
      ...layout.inquiries.map((_, index) => inquiryAt(layout, index, time)),
      ...Array.from({ length: SLOT_COUNT }, (_, slot) =>
        rowAt(layout, slot, time),
      ),
      ...layout.paths.map((_, index) => pathAt(index, time)),
    ];
  }

  it("moves during the intro and is completely still after it", () => {
    expect(INTRO_SECONDS).toBeLessThanOrEqual(5);
    expect(everyPose(1)).not.toEqual(everyPose(1.5));
    expect(everyPose(INTRO_SECONDS)).toEqual(everyPose(INTRO_SECONDS + 60));
  });

  it("ends with every row visible and labelled, and no rows overlapping", () => {
    const rows = Array.from({ length: SLOT_COUNT }, (_, slot) =>
      rowAt(layout, slot, INTRO_SECONDS),
    );
    for (const row of rows) {
      expect(row.scale).toBe(1);
      expect(row.label).toBe(1);
    }
    for (let slot = 1; slot < rows.length; slot += 1) {
      expect(rows[slot - 1].y - rows[slot].y).toBeGreaterThan(ROW.height);
    }
  });

  it("keeps the row being placed below the board title", () => {
    const top = layout.focal.y + ROW.height / 2;
    expect(top).toBeLessThan(layout.titleY - 0.25);
  });

  it("keeps loose cards inside the frame and apart from each other", () => {
    layout.inquiries.forEach((card, index) => {
      expect(Math.abs(card.x) + INQUIRY.width / 2).toBeLessThan(
        layout.frame.width / 2,
      );
      for (const other of layout.inquiries.slice(index + 1)) {
        const isApart =
          Math.abs(card.x - other.x) > INQUIRY.width ||
          Math.abs(card.y - other.y) > INQUIRY.height;
        expect(isApart).toBe(true);
      }
    });
  });

  it("starts each path on the edge of its own card and ends it on the board", () => {
    const { board } = layout;
    expect(layout.paths).toHaveLength(layout.inquiries.length);
    layout.paths.forEach(([start, , , end], index) => {
      const card = layout.inquiries[index];
      const dx = Math.abs(start.x - card.x) / (INQUIRY.width / 2);
      const dy = Math.abs(start.y - card.y) / (INQUIRY.height / 2);
      expect(Math.max(dx, dy)).toBeCloseTo(1, 1);

      const toLeftEdge = Math.abs(end.x - (board.x - board.width / 2));
      const toTopEdge = Math.abs(end.y - (board.y + board.height / 2));
      expect(Math.min(toLeftEdge, toTopEdge)).toBeLessThan(0.05);
    });
  });
});
