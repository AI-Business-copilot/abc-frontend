import { describe, expect, it } from "vitest";

import type { SupplyView } from "@/api/ai-insights";
import { lateOrderTiming, orderRounding, reorderPointCheck } from "@/pages/ai-insights/today/quantity-breakdown";

// MIMI's T-shirt: 15 in stock, 5 days to deliver, a 7-day cycle, the supplier's minimum 10 and multiple 5.
const calculation = {
  leadTimeDays: 5, reviewPeriodDays: 7, safetyStock: 5.1, safetyAuto: 5.1, safetyLeadTimePart: 0, safetyUsedManual: false, safetyWindowDays: 12,
  serviceLevelPct: 90, baseServiceLevelPct: 90, importance: "B", unsellableLotUnits: 0, position: 15, reorderPoint: 9.6,
  landsInDays: 5, stockWhenLands: 10.6, landingInPeriod: 0, demandAfterLanding: 6.6, rawNeed: 1.1, minOrderQty: 10, orderMultiple: 5,
};
const supply = (overrides: Partial<SupplyView> = {}, calc: Record<string, unknown> = {}, suggestion: Partial<NonNullable<SupplyView["suggestion"]>> = {}): SupplyView => ({
  state: "NEEDS_ORDER", coveredBy: null, severity: "HIGH", evaluatedAt: "2026-12-26T03:00:00.000Z", forecastAsOf: "2026-12-25",
  stockAvailable: 15, sellableStock: 15, onOrder: 0, hasOverdueOrder: false, incoming: [], dailyRate: 0.9, daysOfCover: 16, stockoutDate: "2027-01-10",
  stockoutInDays: 15, restockInDays: 5, restockSource: "LEAD_TIME", gapDays: 0,
  suggestion: {
    qty: 10, amount: 950_000, unitCost: 95_000, urgency: "MEDIUM", confidence: "MEDIUM", orderByDate: "2027-01-05", stockoutDate: "2027-01-10",
    supplierId: "s", supplierName: "Xưởng may Phương Nam", leadTimeDays: 5, minOrderQty: 10, orderMultiple: 5, calculation: { ...calculation, ...calc }, ...suggestion,
  },
  ...overrides,
} as SupplyView);

describe("Quy cách đặt hàng và thời điểm", () => {
  it("names only the rule that raised the quantity, and nothing it cannot tell from the stored gap", () => {
    expect(orderRounding(22.3, 24, 1, 12, "cái")).toMatchObject({ kind: "steps", reason: "Số lượng đặt phải là bội số của 12 cái.", byRules: true });
    expect(orderRounding(3.2, 6, 5, 3, "cái")).toMatchObject({ kind: "steps", reason: "Đặt tối thiểu 5 cái và theo bội số 3 cái." });
    expect(orderRounding(7.2, 15, 12, 5, "cái")).toMatchObject({ steps: [
      { label: "Lượng cần bổ sung", value: "Khoảng 7,2 cái" }, { label: "Làm tròn lên số nguyên", value: "8 cái" },
      { label: "Áp dụng số lượng tối thiểu", value: "12 cái" }, { label: "Làm tròn lên theo bội số đặt hàng (5 cái)", value: "15 cái" },
    ] });
    expect(orderRounding(1.1, 2, 1, 1, "cái")).toMatchObject({ kind: "steps", reason: "Số lượng được làm tròn lên đơn vị nguyên.", byRules: false, changed: true });
    expect(orderRounding(4, 4, null, null, "cái")).toMatchObject({ kind: "steps", reason: null, byRules: false, changed: false });
    // A minimum that did not raise it is said only behind the row.
    expect(orderRounding(12.4, 13, 10, 1, "cái")).toMatchObject({ reason: "Số lượng được làm tròn lên đơn vị nguyên.", notes: ["Số lượng đặt tối thiểu là 10 cái; số lượng 13 cái đã phù hợp."] });
    // 3,0 stored may have been 2,96 or 3,04: with a multiple of 2 either path ends on 4, by a different rule; only the rules are said.
    expect(orderRounding(3, 4, 1, 2, "cái")).toEqual({ kind: "rules", rules: [{ label: "Bội số đặt hàng", value: "2 cái" }] });
    // Without a multiple only 3,04 → 4 ends on 4: the path is certain.
    expect(orderRounding(3, 4, 1, 1, "cái")).toMatchObject({ kind: "steps", reason: "Số lượng được làm tròn lên đơn vị nguyên." });
    // No path ends on the quantity: the rules if any, else that it cannot be told.
    expect(orderRounding(2, 6, 5, 1, "cái")).toEqual({ kind: "rules", rules: [{ label: "Số lượng đặt tối thiểu", value: "5 cái" }] });
    expect(orderRounding(2, 4, 1, 1, "cái")).toEqual({ kind: "unknown" });
    // 2,0 stored may be 2,04: rounding up to 3 is a path of its own.
    expect(orderRounding(2, 3, 1, 1, "cái")).toMatchObject({ kind: "steps", reason: "Số lượng được làm tròn lên đơn vị nguyên." });
    // The path itself, for the parts of the quantity: 14,3 → 15 → the minimum 30 → the multiple 12.
    expect(orderRounding(14.3, 36, 30, 12, "cái")).toMatchObject({ path: { whole: 15, afterMin: 30, final: 36, byWhole: true, byMin: true, byMultiple: true, min: 30, step: 12 } });
    expect(orderRounding(null, 10, 1, 1, "cái")).toEqual({ kind: "unknown" });
  });

  it("moves why now to the grounds of the timing: past the day to order, due today, or under the reorder point", () => {
    expect(lateOrderTiming(supply({ gapDays: 4 }, {}, { orderByDate: "2026-12-24" }))).toBe("Đã quá thời điểm nên đặt hàng. Dù đặt hôm nay, cửa hàng vẫn có thể thiếu hàng khoảng 4 ngày.");
    expect(lateOrderTiming(supply({ gapDays: 4 }, {}, { orderByDate: "2026-12-26" }))).toBe("Dù đặt hàng hôm nay, cửa hàng vẫn có thể thiếu hàng khoảng 4 ngày trước khi nhận hàng.");
    expect(lateOrderTiming(supply({ gapDays: 0 }, {}, { orderByDate: "2026-12-24" }))).toBeNull();
    expect(lateOrderTiming(supply())).toBeNull();
    expect(reorderPointCheck(supply())).toBeNull();
    expect(reorderPointCheck(supply({}, { position: 9.6 }))?.facts).toEqual([{ label: "Hàng hiện có và đang về", value: "9,6 cái" }, { label: "Mức cần đặt hàng", value: "9,6 cái" }]);
  });
});
