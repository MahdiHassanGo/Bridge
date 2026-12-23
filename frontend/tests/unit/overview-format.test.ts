import { describe, expect, it } from "vitest";
import {
  activityHref,
  buildDailyIntakeSeries,
  dhakaDateRange,
  formatCurrencyLines,
  formatPpDelta,
  overviewScopeLabel,
  percentage,
} from "@/features/overview/format";
import type { Activity } from "@/types/activities";

describe("overview formatters", () => {
  it("computes inclusive Asia/Dhaka date ranges", () => {
    // 2026-12-20T20:00:00Z is already 2026-12-21T02:00:00+06:00 in Asia/Dhaka.
    const now = new Date("2026-12-20T20:00:00Z");
    expect(dhakaDateRange("7d", now)).toEqual({
      start: "2026-12-15",
      end: "2026-12-21",
      days: 7,
    });
    expect(dhakaDateRange("30d", now)).toEqual({
      start: "2026-11-22",
      end: "2026-12-21",
      days: 30,
    });
    expect(dhakaDateRange("90d", now)).toEqual({
      start: "2026-09-23",
      end: "2026-12-21",
      days: 90,
    });
  });

  it("fills zero-lead days and excludes cohort leads_converted", () => {
    const series = buildDailyIntakeSeries(
      [
        { day: "2026-12-15", leads_created: 3, leads_converted: 1 },
        { day: "2026-12-17", leads_created: 5, leads_converted: 2 },
      ],
      "2026-12-15",
      "2026-12-18",
    );

    expect(series).toHaveLength(4);
    expect(series.map((p) => [p.day, p.leads_created])).toEqual([
      ["2026-12-15", 3],
      ["2026-12-16", 0],
      ["2026-12-17", 5],
      ["2026-12-18", 0],
    ]);
    expect("leads_converted" in series[0]).toBe(false);
  });

  it("formats pipeline currency maps without combining currencies", () => {
    expect(
      formatCurrencyLines({ USD: "12500", BDT: "450000", EUR: "0" }),
    ).toEqual(["৳450,000", "USD 12,500"]);
    expect(formatCurrencyLines({})).toEqual([]);
  });

  it("formats percentage-point deltas cleanly", () => {
    expect(formatPpDelta(56.24, 50)).toBe("+6.2 pp");
    expect(formatPpDelta(40, 44.5)).toBe("-4.5 pp");
    expect(formatPpDelta(50, 50)).toBe("0.0 pp");
    expect(formatPpDelta(50, 50.01)).toBe("0.0 pp");
  });

  it("maps role scopes, activity links, and percentages", () => {
    expect(overviewScopeLabel("admin")).toBe("All teams");
    expect(overviewScopeLabel("manager")).toBe("Teams you lead");
    expect(overviewScopeLabel("sales_rep")).toBe("Your records");
    expect(percentage(3, 8)).toBe(37.5);
    expect(percentage(1, 0)).toBe(0);

    const baseActivity = {
      id: "a1",
      lead_id: "lead-42",
    } as Activity;
    expect(activityHref(baseActivity)).toBe("/leads/lead-42");
    expect(activityHref({ ...baseActivity, lead_id: null })).toBe(
      "/communications",
    );
  });
});
