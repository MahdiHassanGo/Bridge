import { describe, expect, it } from "vitest";
import { chatGroup, shortWhen } from "@/features/chatbot/format";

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
