import { describe, expect, it } from "vitest";
import {
  computeKanbanPosition,
  formatCurrencyMap,
  formatMoney,
} from "@/features/pipeline/api";

describe("computeKanbanPosition", () => {
  it("returns 1000 for an empty column", () => {
    expect(computeKanbanPosition([], 0)).toBe(1000);
  });

  it("places before the first card when targetIndex is 0", () => {
    expect(computeKanbanPosition([1000, 2000], 0)).toBe(0);
  });

  it("places after the last card when targetIndex is at the end", () => {
    expect(computeKanbanPosition([1000, 2000], 2)).toBe(3000);
  });

  it("places at the midpoint when dropping between two cards", () => {
    expect(computeKanbanPosition([1000, 2000, 4000], 2)).toBe(3000);
  });
});

describe("formatMoney and formatCurrencyMap", () => {
  it("formats BDT with Taka sign and handles missing values", () => {
    expect(formatMoney("150000.5", "BDT")).toBe("৳150,000.5");
    expect(formatMoney(null, "BDT")).toBe("No value");
    expect(formatCurrencyMap({})).toBe("৳0");
    expect(formatCurrencyMap({ BDT: "2000.00", USD: "50.00" })).toBe(
      "৳2,000 · USD 50",
    );
  });
});
