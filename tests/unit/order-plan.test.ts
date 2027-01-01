import { describe, expect, it } from "vitest";

import type { StockProjectionResult, SupplyView } from "@/api/ai-insights";
import {
  MARK_NOTE, TERMS_ONLY, orderTerms, planCost, planDay, planWarnings, serverLineFor, shortBeforeLanding, stockoutAfter, takesOutAtMark,
} from "@/pages/ai-insights/today/order-plan";
import { stockWithOrder, withPlannedOrder } from "@/pages/ai-insights/today/next-order";

const suggestion = (overrides: Partial<NonNullable<SupplyView["suggestion"]>> = {}): NonNullable<SupplyView["suggestion"]> => ({
  qty: 22, amount: 440_000, unitCost: 20_000, urgency: "HIGH", confidence: "MEDIUM", orderByDate: "2026-12-05", stockoutDate: "2026-12-06",
  supplierId: "s", supplierName: "Nhà cung cấp A", leadTimeDays: 2, minOrderQty: 1, orderMultiple: 1,
  calculation: { rawNeed: 21.4, reviewPeriodDays: 7, safetyStock: 5, landsInDays: 2 }, ...overrides,
});
const supply = (overrides: Partial<SupplyView> = {}): SupplyView => ({
  state: "NEEDS_ORDER", coveredBy: null, severity: "HIGH", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
  stockAvailable: 10, sellableStock: 10, onOrder: 0, hasOverdueOrder: false, incoming: [], dailyRate: 3, daysOfCover: 3, stockoutDate: "2026-12-06",
  stockoutInDays: 3, restockInDays: 8, restockSource: "LEAD_TIME", gapDays: 5, suggestion: suggestion(), ...overrides,
});
type Arrivals = NonNullable<StockProjectionResult["projection"]>["arrivals"];
// 15 days from 03/12, 3 sold a day, a reserve of 5.
const result = (stock: number[] = [7, 4, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], arrivals: Arrivals = [], safetyStock = 5): StockProjectionResult => ({
  startDate: "2026-12-03", evaluatedAt: null, forecastAsOf: null,
  projection: { basis: "FORECAST", stock, demand: Array(15).fill(3), withOrder: null, arrivals, stockoutOffset: 3, safetyStock, leadTimeDays: 2 },
} as StockProjectionResult);
// The same with the server's line for the suggested 22.
const withServerLine = (view = supply()) => {
  const base = result();
  const line = stockWithOrder(base, view, 22)!;
  return { ...base, projection: { ...base.projection!, withOrder: { qty: 22, arrivalOffset: line.landing, stock: line.series } } } as StockProjectionResult;
};
const TODAY = "2026-12-03";

describe("Kế hoạch nhập hàng — the day of the plan", () => {
  it("reads the plan from the first day of its own line, as today's or as another day's", () => {
    const today = planDay(result(), supply(), TODAY);
    expect(today).toEqual({ origin: "2026-12-03", isToday: true, stale: false, mismatch: null });
    expect(planDay(result(), supply(), "2026-12-04")).toMatchObject({ isToday: false, stale: true });
  });

  it("makes up no day without one, and never pairs a suggestion and a line read on different days", () => {
    expect(planDay({ ...result(), startDate: null }, supply(), TODAY)).toMatchObject({ origin: null, isToday: false, stale: false });
    expect(planDay({ ...result(), startDate: "2026-12-02" }, supply(), TODAY).mismatch).toEqual({ suggestion: "2026-12-03", projection: "2026-12-02" });
  });
});

describe("Kế hoạch nhập hàng — the empty day", () => {
  it("counts an empty end of day as running out only with demand on it", () => {
    expect(stockoutAfter([3, 0, 0], [3, 0, 2], 1)).toBe(2);
    expect(stockoutAfter([3, 0, 0], [3, 0, 0], 1)).toBeNull();
    // Before the landing does not count.
    expect(stockoutAfter([0, 4, 1], [3, 3, 3], 1)).toBeNull();
  });
});

describe("Kế hoạch nhập hàng — the suggested quantity's line", () => {
  it("is the server's only when the server drew it for that quantity", () => {
    expect(serverLineFor(result(), 22)).toBe(false);
    expect(serverLineFor(withServerLine(), 22)).toBe(true);
    expect(serverLineFor(withServerLine(), 25)).toBe(false);
  });
});

describe("Kế hoạch nhập hàng — quantity, cost and warnings", () => {
  it("says the order rules above 1, and what a quantity breaks, together when both", () => {
    const strict = suggestion({ qty: 30, minOrderQty: 30, orderMultiple: 10 });
    expect(orderTerms(strict, "chai")).toBe("Đặt tối thiểu 30 chai · Bội số đặt hàng 10 chai");
    expect(orderTerms(suggestion(), "chai")).toBeNull();
    const view = supply({ suggestion: strict });
    expect(planWarnings(view, 25, "chai")).toEqual(["Số lượng này chưa đáp ứng mức đặt tối thiểu 30 và bội số 10 chai.", TERMS_ONLY]);
    expect(TERMS_ONLY).toBe("Chỉ để tham khảo, chưa phù hợp quy cách đặt hàng.");
    expect(planWarnings(view, 20, "chai")).toEqual([
      "Số lượng này thấp hơn mức đặt tối thiểu 30 chai.", TERMS_ONLY,
      "Số lượng này thấp hơn lượng cần bổ sung để đáp ứng nhu cầu và duy trì dự phòng (khoảng 21,4 chai).",
    ]);
    expect(planWarnings(view, 35, "chai")).toEqual(["Số lượng đặt chưa đúng bội số 10 chai.", TERMS_ONLY]);
    expect(planWarnings(supply(), 21, "chai")).toEqual(["Số lượng này thấp hơn lượng cần bổ sung để đáp ứng nhu cầu và duy trì dự phòng (khoảng 21,4 chai)."]);
    expect(planWarnings(supply(), 22, "chai")).toEqual([]);
  });

  it("prices the quantity from the same unit cost, never shows a price not set as free, and hides one not to be seen", () => {
    expect(planCost(suggestion(), 22)).toEqual({ kind: "amount", amount: 440_000, diff: null });
    expect(planCost(suggestion(), 25)).toEqual({ kind: "amount", amount: 500_000, diff: 60_000 });
    expect(planCost(suggestion(), 20)).toEqual({ kind: "amount", amount: 400_000, diff: -40_000 });
    expect(planCost(suggestion({ amount: 0, unitCost: 0 }), 25)).toEqual({ kind: "noPrice" });
    expect(planCost(suggestion({ amount: null, unitCost: null }), 25)).toEqual({ kind: "hidden" });
    expect(planCost(suggestion({ unitCost: null }), 25)).toEqual({ kind: "unknown" });
  });

  it("warns of a shortage before the goods land by the server's count for ordering today, the one the story says", () => {
    const period = { fromOffset: 3, toOffset: 4, from: "2026-12-06", to: "2026-12-07", days: 2, units: 6 };
    const counted = (periods: typeof period[]) => supply({ shortage: { now: { periods, days: 0, units: 0, beyondHorizon: false }, ifOrdered: { periods, days: 0, units: 0, beyondHorizon: false }, orderArrivalOffset: 5 } });
    expect(shortBeforeLanding(result(), counted([period]), 5)).toBe(true);
    expect(shortBeforeLanding(result(), counted([]), 5)).toBe(false);
    // Landing before the run starts: nothing short before it.
    expect(shortBeforeLanding(result(), counted([period]), 3)).toBe(false);
  });

  it("without that count, a day short is one whose demand is not met, not one that ends empty having sold all it had", () => {
    // 10 on the shelf, 3 a day: 7, 4, 1, then 1 of 3 sold on day 3 — short from day 3.
    expect(shortBeforeLanding(result(), supply(), 5)).toBe(true);
    expect(shortBeforeLanding(result(), supply(), 3)).toBe(false);
    // 6 on the shelf, 2 a day, 12 landing on day 3: the shelf is empty at the end of day 2 with every sale met.
    const exact = { ...result([4, 2, 0, 10, 8, 6, 4, 2, 0, 0, 0, 0, 0, 0, 0], [{ offset: 3, poCode: "PO-1", qty: 12, overdue: false }]) };
    exact.projection = { ...exact.projection!, demand: Array(15).fill(2) };
    expect(shortBeforeLanding(exact, supply({ stockAvailable: 6, sellableStock: 6 }), 5)).toBe(false);
    expect(shortBeforeLanding(result(Array(15).fill(0)), supply({ stockAvailable: 0, sellableStock: 0 }), 2)).toBe(true);
  });

  it("draws no line of a new order on the chart for an invalid quantity", () => {
    const projected = withServerLine();
    expect(withPlannedOrder(projected, supply(), null)?.projection?.withOrder).toBeNull();
    expect(withPlannedOrder(projected, supply(), undefined)).toBe(projected);
    expect(withPlannedOrder(projected, supply(), 25)?.projection?.withOrder?.qty).toBe(25);
  });
});

describe("Kế hoạch nhập hàng — lots at their mark", () => {
  it("explains the drop only when a lot reaches its handling mark within the projected days", () => {
    expect(MARK_NOTE).toBe("Tồn kho dự kiến đã tính đến lượng hàng không còn được bán khi đến mốc xử lý.");
    const withMark = result();
    withMark.projection!.writeOff = [0, 0, 3, ...Array(12).fill(0)];
    expect(takesOutAtMark(withMark)).toBe(true);
    expect(takesOutAtMark(result())).toBe(false);
  });
});
