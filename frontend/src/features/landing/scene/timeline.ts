/**
 * Layout and movement of the hero scene, as plain functions of time.
 * Inquiries from five sources travel along clean paths and become rows on one leads board.
 * Nothing here needs Three.js or a browser, so it can be tested on its own.
 *
 * Units: the board lies in the z = 0 plane. Larger z is closer to the reader.
 */

export type LayoutName = "wide" | "tall";

export interface Place {
  x: number;
  y: number;
  z: number;
  rotX: number;
  rotY: number;
  rotZ: number;
}

export interface Pose extends Place {
  scale: number;
  /** Size of the status label on a row, from 0 to 1. It appears once the row is in place. */
  label: number;
}

export interface Point {
  x: number;
  y: number;
}

/** Start, two control points and end of a cubic curve. */
export type Curve = [Point, Point, Point, Point];

export interface SceneLayout {
  /** The part of the scene that must fit inside the canvas, in scene units. */
  frame: { width: number; height: number };
  camera: { fov: number; x: number; y: number };
  /** Resting turn of the whole scene. */
  turn: { x: number; y: number; z: number };
  board: { x: number; y: number; width: number; height: number };
  /** Centre of the first row slot. The other slots follow below it. */
  firstSlot: { x: number; y: number };
  titleY: number;
  inquiries: Place[];
  /** One path per inquiry. Each is a curve from the edge of its own card to the board. */
  paths: Curve[];
  /** The newest row, held just above the first slot. This is the focal point. */
  focal: Place;
}

export const ROW = { width: 4.5, height: 1.08, pitch: 1.24 };
export const INQUIRY = { width: 2.5, height: 1.16 };
export const SLOT_COUNT = 4;

const at = (
  x: number,
  y: number,
  z: number,
  rotX = 0,
  rotY = 0,
  rotZ = 0,
): Place => ({
  x,
  y,
  z,
  rotX,
  rotY,
  rotZ,
});

const point = (x: number, y: number): Point => ({ x, y });

const WIDE_CARD_X = -3.2;
const WIDE_BOARD_X = -0.5;

/** From the right edge of a card to the left edge of the board. */
function sidePath(cardY: number, boardY: number): Curve {
  const start = WIDE_CARD_X + INQUIRY.width / 2;
  const middle = (start + WIDE_BOARD_X) / 2;
  return [
    point(start, cardY),
    point(middle, cardY),
    point(middle, boardY),
    point(WIDE_BOARD_X, boardY),
  ];
}

export const LAYOUTS: Record<LayoutName, SceneLayout> = {
  /** Beside the text. The board runs off the right edge of the screen, its rows do not. */
  wide: {
    frame: { width: 10.3, height: 8.8 },
    camera: { fov: 30, x: 0, y: 0 },
    turn: { x: -0.26, y: -0.17, z: 0 },
    board: { x: 5.5, y: -0.1, width: 12, height: 6.9 },
    firstSlot: { x: 2.2, y: 1.2 },
    titleY: 2.6,
    inquiries: [2.8, 1.4, 0, -1.4, -2.8].map((y, index) =>
      at(WIDE_CARD_X, y, index % 2 ? 0.25 : 0.1),
    ),
    paths: [
      sidePath(2.8, 1.6),
      sidePath(1.4, 0.8),
      sidePath(0, 0),
      sidePath(-1.4, -0.8),
      sidePath(-2.8, -1.6),
    ],
    focal: at(2.12, 1.28, 0.55, 0, 0, 0.03),
  },
  /** Under the text on small screens. The paths run down and the board runs off the bottom. */
  tall: {
    frame: { width: 6.1, height: 7.2 },
    camera: { fov: 30, x: 0, y: 0 },
    turn: { x: -0.24, y: 0, z: 0 },
    board: { x: 0, y: -4.2, width: 5.5, height: 7.6 },
    firstSlot: { x: 0, y: -2.1 },
    titleY: -1.02,
    inquiries: [
      at(-1.56, 2.75, 0.1),
      at(1.56, 2.75, 0.1),
      at(-1.56, 1.32, 0.25),
      at(1.56, 1.32, 0.25),
    ],
    paths: [
      // The upper two run down the gap between the columns, so no path passes behind a card.
      [
        point(-0.31, 2.75),
        point(-0.12, 2.75),
        point(-0.14, 2.3),
        point(-0.14, -0.4),
      ],
      [
        point(0.31, 2.75),
        point(0.12, 2.75),
        point(0.14, 2.3),
        point(0.14, -0.4),
      ],
      [
        point(-1.56, 0.74),
        point(-1.56, 0.1),
        point(-0.9, 0.3),
        point(-0.9, -0.4),
      ],
      [point(1.56, 0.74), point(1.56, 0.1), point(0.9, 0.3), point(0.9, -0.4)],
    ],
    focal: at(-0.05, -2.02, 0.45, 0, 0, 0.025),
  },
};

/** After this many seconds the intro is over, and nothing moves by itself again. */
export const INTRO_SECONDS = 4.2;

const PATH_SECONDS = 1.3;
const ROW_SECONDS = 1.25;
const LABEL_SECONDS = 0.35;

/** Smooth start and stop, held at 0 before and at 1 after. */
export function ease(value: number): number {
  const t = Math.min(1, Math.max(0, value));
  return t * t * t * (t * (t * 6 - 15) + 10);
}

function mix(from: number, to: number, amount: number): number {
  return from + (to - from) * amount;
}

/** How much of a path is drawn, from 0 to 1. */
export function pathAt(index: number, time: number): number {
  return ease((time - 0.7 - index * 0.12) / PATH_SECONDS);
}

/** One loose inquiry. It settles towards the board from closer to the reader. */
export function inquiryAt(
  layout: SceneLayout,
  index: number,
  time: number,
): Pose {
  const place = layout.inquiries[index];
  const shown = ease((time - 0.1 - index * 0.14) / 0.9);
  return {
    ...place,
    z: place.z + (1 - shown) * 1.6,
    rotZ: (1 - shown) * (index % 2 ? -0.22 : 0.22),
    scale: shown,
    label: 0,
  };
}

/** Where a slot sits on the board. Slot 0 is the top row. */
export function slotAt(layout: SceneLayout, slot: number): Place {
  return at(layout.firstSlot.x, layout.firstSlot.y - slot * ROW.pitch, 0.1);
}

/** One row of the board. The lowest row lands first, and row 0 stops just above its slot. */
export function rowAt(layout: SceneLayout, slot: number, time: number): Pose {
  const target = slot === 0 ? layout.focal : slotAt(layout, slot);
  const from = layout.inquiries[slot % layout.inquiries.length];
  const start = 0.5 + (SLOT_COUNT - 1 - slot) * 0.6;
  const moved = ease((time - start) / ROW_SECONDS);
  const lift = Math.sin(moved * Math.PI) * 0.9;

  return {
    x: mix(from.x, target.x, moved),
    y: mix(from.y, target.y, moved),
    z: mix(from.z, target.z, moved) + lift,
    rotX: mix(from.rotX, target.rotX, moved),
    rotY: mix(from.rotY, target.rotY, moved),
    rotZ: mix(from.rotZ, target.rotZ, moved),
    scale: mix(0.45, 1, moved) * ease((time - start) / 0.4),
    label: ease((time - start - ROW_SECONDS) / LABEL_SECONDS),
  };
}
