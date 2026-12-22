import { describe, expect, it } from "vitest";
import {
  activityTypeLabel,
  activityTypeTone,
  formatDuration,
  outcomeLabel,
} from "@/features/communications/format";

describe("communications format helpers", () => {
  it("formats activity types and tones", () => {
    expect(activityTypeLabel("call")).toBe("Call");
    expect(activityTypeLabel("whatsapp")).toBe("WhatsApp");
    expect(activityTypeTone("call")).toBe("accent");
    expect(activityTypeTone("whatsapp")).toBe("success");
    expect(activityTypeTone("note")).toBe("warning");
    expect(activityTypeTone("email")).toBe("neutral");
  });

  it("formats call durations cleanly", () => {
    expect(formatDuration(null)).toBeNull();
    expect(formatDuration(45)).toBe("45s");
    expect(formatDuration(120)).toBe("2m");
    expect(formatDuration(185)).toBe("3m 5s");
  });

  it("formats outcomes with fallback", () => {
    expect(outcomeLabel(null)).toBeNull();
    expect(outcomeLabel("follow_up_needed")).toBe("Follow-up needed");
    expect(outcomeLabel("custom_status")).toBe("custom status");
  });
});
