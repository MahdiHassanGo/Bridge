import { describe, expect, it } from "vitest";
import {
  chatGroup,
  copyText,
  dayLabel,
  sameDay,
  shortWhen,
} from "@/features/chatbot/format";

const NOW = new Date(2026, 11, 20, 15, 0);
const at = (day: number, hour = 10) =>
  new Date(2026, 11, day, hour, 30).toISOString();

describe("chatGroup", () => {
  it.each([
    [at(20, 0), "Today"],
    [at(19, 23), "Yesterday"],
    [at(18), "Last 7 days"],
    [at(13), "Last 7 days"],
    [at(12), "Older"],
    // A clock that runs ahead never makes a chat fall out of the list.
    [at(21), "Today"],
  ])("puts %s under %s", (iso, group) => {
    expect(chatGroup(iso, NOW)).toBe(group);
  });
});

describe("shortWhen", () => {
  it("shows the time for today and the date for other days", () => {
    expect(shortWhen(at(20), NOW)).toMatch(/10[:.]30/);
    expect(shortWhen(at(18), NOW)).toMatch(/18/);
    expect(shortWhen(at(18), NOW)).not.toMatch(/10[:.]30/);
  });
});

describe("dayLabel", () => {
  it("names today and yesterday, and dates every other day with its year", () => {
    expect(dayLabel(at(20, 0), NOW)).toBe("Today");
    expect(dayLabel(at(19, 23), NOW)).toBe("Yesterday");
    expect(dayLabel(at(18), NOW)).toMatch(/18.*2026|2026.*18/);
  });

  it("knows when two messages are from the same day", () => {
    expect(sameDay(at(20, 0), at(20, 23))).toBe(true);
    expect(sameDay(at(19, 23), at(20, 0))).toBe(false);
  });
});

describe("copyText", () => {
  it("is the answer alone when it used no records and no filters", () => {
    expect(copyText({ content: " Hello. ", records: [], filters: [] })).toBe(
      "Hello.",
    );
  });

  it("adds numbered records and the filters", () => {
    const record = {
      type: "lead" as const,
      id: "1",
      label: "Flat in Uttara",
      lead_id: "1",
    };
    expect(
      copyText({
        content: "2 leads found.",
        records: [
          { ...record, detail: "Rahim Uddin" },
          { ...record, id: "2", label: "Shop", detail: "" },
        ],
        filters: ["Owner: you"],
      }),
    ).toBe(
      "2 leads found.\n\nRecords used:\n1. Flat in Uttara (Rahim Uddin)\n2. Shop\n\nBased on: Owner: you",
    );
  });
});
