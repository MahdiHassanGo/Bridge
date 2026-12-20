import { describe, expect, it } from "vitest";
import {
  blankToNull,
  formatAmount,
  formatBudget,
  formatDate,
  looksLikeEmail,
  looksLikePhone,
  statusLabel,
  statusTone,
} from "@/features/leads/format";

describe("lead formatting", () => {
  it("groups amounts the South Asian way", () => {
    expect(formatAmount("8000000.00")).toBe("80,00,000");
    expect(formatAmount("1500.5")).toBe("1,500.5");
    expect(formatAmount(null)).toBeNull();
    expect(formatAmount("abc")).toBeNull();
  });

  it("describes every budget shape", () => {
    const base = { currency: "BDT" };
    expect(
      formatBudget({ ...base, budget_min: "7000000.00", budget_max: "8000000.00" }),
    ).toBe("BDT 70,00,000 to 80,00,000");
    expect(
      formatBudget({ ...base, budget_min: "500.00", budget_max: "500.00" }),
    ).toBe("BDT 500");
    expect(formatBudget({ ...base, budget_min: null, budget_max: "900.00" })).toBe(
      "Up to BDT 900",
    );
    expect(formatBudget({ ...base, budget_min: "900.00", budget_max: null })).toBe(
      "From BDT 900",
    );
    expect(formatBudget({ ...base, budget_min: null, budget_max: null })).toBe(
      "Not set",
    );
  });

  it("decides when a duplicate lookup is worth sending", () => {
    expect(looksLikePhone("01712-345678")).toBe(true);
    expect(looksLikePhone("০১৭১২৩৪৫৬৭৮")).toBe(true);
    expect(looksLikePhone("0171")).toBe(false);
    expect(looksLikeEmail(" rahim@example.com ")).toBe(true);
    expect(looksLikeEmail("rahim@")).toBe(false);
  });

  it("shortens dates", () => {
    expect(formatDate("2026-12-18T10:00:00Z")).toBe("18 Dec 2026");
  });

  it("maps statuses and blank text", () => {
    expect(statusLabel("unqualified")).toBe("Unqualified");
    expect(statusTone("new")).toBe("accent");
    expect(blankToNull("   ")).toBeNull();
    expect(blankToNull(" flat ")).toBe("flat");
  });
});
