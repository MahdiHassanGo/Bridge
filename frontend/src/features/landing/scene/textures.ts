/** Draws the flat artwork used in the hero scene. All names and messages are invented demo data. */

interface Source {
  label: string;
  fill: string;
  line: string;
  text: string;
}

// The same colours as `SourceBadge` in the leads list.
const SOURCES = {
  whatsapp: {
    label: "WhatsApp",
    fill: "#dcfce7",
    line: "#bbf7d0",
    text: "#166534",
  },
  facebook: {
    label: "Facebook",
    fill: "#e0e7ff",
    line: "#c7d2fe",
    text: "#3730a3",
  },
  phone: {
    label: "Phone call",
    fill: "#ffedd5",
    line: "#fed7aa",
    text: "#9a3412",
  },
  walkIn: {
    label: "Walk-in",
    fill: "#fef9c3",
    line: "#fef08a",
    text: "#854d0e",
  },
  website: {
    label: "Website",
    fill: "#cffafe",
    line: "#a5f3fc",
    text: "#155e75",
  },
} satisfies Record<string, Source>;

export interface Inquiry {
  source: Source;
  message: string;
}

export const INQUIRIES: Inquiry[] = [
  { source: SOURCES.whatsapp, message: "Flat still open?" },
  { source: SOURCES.facebook, message: "Cater 120 guests?" },
  { source: SOURCES.phone, message: "Call after 5 pm" },
  { source: SOURCES.walkIn, message: "Shop for rent?" },
  { source: SOURCES.website, message: "Factory solar?" },
];

export interface BoardRow {
  source: Source;
  title: string;
  status: "New" | "Assigned";
}

/** Top row first. */
export const BOARD_ROWS: BoardRow[] = [
  { source: SOURCES.whatsapp, title: "3 bed in Dhanmondi", status: "New" },
  { source: SOURCES.facebook, title: "Wedding catering", status: "Assigned" },
  { source: SOURCES.walkIn, title: "Shop in Gulshan 1", status: "Assigned" },
  {
    source: SOURCES.website,
    title: "Factory solar panels",
    status: "Assigned",
  },
];

/**
 * Pixels for one scene unit. It is close to the size on screen, so text is scaled very little.
 * Everything below is drawn in whole pixels. Tiny fonts on a scaled canvas give rough letters.
 * The font sizes and gaps below are made for this value. Changing it alone squeezes the text.
 */
const PIXELS_PER_UNIT = 240;

function makeCanvas(size: { width: number; height: number }) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(size.width * PIXELS_PER_UNIT);
  canvas.height = Math.round(size.height * PIXELS_PER_UNIT);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("2D canvas is not available.");
  context.textBaseline = "middle";
  return { canvas, context };
}

function fillWhite(c: CanvasRenderingContext2D) {
  c.fillStyle = "#ffffff";
  c.fillRect(0, 0, c.canvas.width, c.canvas.height);
}

const BADGE_FONT_SIZE = 48;

function drawBadge(
  c: CanvasRenderingContext2D,
  source: Source,
  x: number,
  y: number,
  font: string,
) {
  c.font = `600 ${BADGE_FONT_SIZE}px ${font}`;
  const padding = 22;
  const height = 76;
  const width = Math.ceil(c.measureText(source.label).width) + padding * 2;
  c.beginPath();
  c.roundRect(x, y - height / 2, width, height, 18);
  c.fillStyle = source.fill;
  c.fill();
  c.strokeStyle = source.line;
  c.lineWidth = 3;
  c.stroke();
  c.fillStyle = source.text;
  c.fillText(source.label, x + padding, y + 2);
}

type Size = { width: number; height: number };

export interface TextureColors {
  ink: string;
  primary: string;
  cream: string;
  sage: string;
}

export function drawInquiry(item: Inquiry, size: Size, font: string, colors: TextureColors) {
  const { canvas, context: c } = makeCanvas(size);
  fillWhite(c);
  drawBadge(c, item.source, 24, canvas.height * 0.28, font);
  c.fillStyle = colors.ink;
  c.font = `600 58px ${font}`;
  c.fillText(item.message, 26, canvas.height * 0.73, canvas.width - 44);
  return canvas;
}

export function drawRow(row: BoardRow, size: Size, font: string, colors: TextureColors) {
  const { canvas, context: c } = makeCanvas(size);
  fillWhite(c);
  c.fillStyle = colors.ink;
  c.font = `600 64px ${font}`;
  c.fillText(row.title, 30, canvas.height * 0.27, canvas.width - 330);
  drawBadge(c, row.source, 28, canvas.height * 0.74, font);
  return canvas;
}

export function drawStatus(
  status: BoardRow["status"],
  size: Size,
  font: string,
  colors: TextureColors,
) {
  const { canvas, context: c } = makeCanvas(size);
  const { width, height } = canvas;
  const isNew = status === "New";
  // The same white as the card, so the rounded ends have no dark fringe.
  fillWhite(c);
  c.fillStyle = isNew ? colors.primary : colors.sage;
  c.beginPath();
  c.roundRect(2, 2, width - 4, height - 4, height / 2);
  c.fill();
  c.fillStyle = isNew ? colors.cream : colors.ink;
  c.font = `600 ${BADGE_FONT_SIZE}px ${font}`;
  c.textAlign = "center";
  c.fillText(status, width / 2, height / 2 + 2);
  return canvas;
}

export function drawBoardTitle(size: Size, font: string, colors: TextureColors) {
  const { canvas, context: c } = makeCanvas(size);
  c.fillStyle = colors.cream;
  c.font = `600 96px ${font}`;
  c.fillText("Leads", 4, canvas.height / 2);
  return canvas;
}
