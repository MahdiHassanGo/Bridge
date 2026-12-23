import { describe, expect, it } from "vitest";
import {
  formatRelativeTime,
  notificationTypeLabel,
  notificationTypeTone,
  safeLinkPath,
} from "@/features/notifications/format";

describe("notifications format helpers", () => {
  it("formats notification types and tones", () => {
    expect(notificationTypeLabel("lead.assigned")).toBe("Lead assigned");
    expect(notificationTypeLabel("deal.stage_changed")).toBe("Deal stage");
    expect(notificationTypeLabel("custom.event")).toBe("custom event");
    expect(notificationTypeTone("lead.assigned")).toBe("accent");
    expect(notificationTypeTone("deal.stage_changed")).toBe("success");
    expect(notificationTypeTone("task.overdue")).toBe("warning");
    expect(notificationTypeTone("task.due")).toBe("neutral");
  });

  it("formats relative timestamps cleanly", () => {
    const now = Date.parse("2026-12-22T12:00:00Z");
    expect(formatRelativeTime("2026-12-22T11:59:30Z", now)).toBe("Just now");
    expect(formatRelativeTime("2026-12-22T11:45:00Z", now)).toBe("15m ago");
    expect(formatRelativeTime("2026-12-22T09:00:00Z", now)).toBe("3h ago");
    expect(formatRelativeTime("2026-12-20T12:00:00Z", now)).toBe("2d ago");
  });

  it("allows only relative internal link paths", () => {
    expect(safeLinkPath("/leads/123")).toBe("/leads/123");
    expect(safeLinkPath("/pipeline")).toBe("/pipeline");
    expect(safeLinkPath("//evil.example")).toBeNull();
    expect(safeLinkPath("https://evil.example")).toBeNull();
    expect(safeLinkPath("javascript:alert(1)")).toBeNull();
    expect(safeLinkPath(null)).toBeNull();
  });
});
