import { describe, expect, it } from "vitest";

import type { ForecastDetail, Insight, SupplyView } from "@/api/ai-insights";
import { confidenceSentence, quantityExplanation, rateBasis } from "@/pages/ai-insights/today/stock-evidence";

const supply = (overrides: Partial<SupplyView> = {}): SupplyView => ({
  state: "NEEDS_ORDER", coveredBy: null, severity: "HIGH", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
  stockAvailable: 10, sellableStock: 10, onOrder: 0, hasOverdueOrder: false, incoming: [], dailyRate: 3, daysOfCover: 3, stockoutDate: "2026-12-06",
  stockoutInDays: 3, restockInDays: 8, restockSource: "LEAD_TIME", gapDays: 5, suggestion: null, ...overrides,
});
const finding = (overrides: Partial<Insight> = {}): Insight => ({
  id: "a", type: "STOCKOUT_RISK", severity: "HIGH", current: true, reasonCode: "R", suggestedAction: "REORDER",
  metrics: { stockAvailable: 10, dailyRate: 3, stockoutInDays: 3, restockInDays: 8, restockSource: "LEAD_TIME" },
  valueAtRisk: 1000, priorityScore: 90, hiddenUntil: null, hideId: null, firstDetectedAt: "2026-11-29T00:00:00Z", lastDetectedAt: "2026-11-30T00:00:00Z",
  variantId: "v1", sku: "S1", productName: "Áo thử", category: null, lotItemId: null, lotNumber: null, expirationDate: null, supply: supply(), ...overrides,
});
const forecast = (overrides: Partial<ForecastDetail> = {}, inner: Partial<ForecastDetail["forecast"]> = {}): ForecastDetail => ({
  asOf: "2026-12-02", stale: false, status: "OK",
  forecast: { model: "SES", dailyRate: 3, totals: { d7: 21, d14: 42, d28: 84 }, wape: null, confidence: "MEDIUM", seriesDays: 60, ...inner },
  history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 2).padStart(2, "0")}`, units: 2 })), ...overrides,
});
const calculation = {
  dailyRate: 3, forecast14: 42, leadTimeDays: 5, leadTimeSource: "SUPPLIER", reviewPeriodDays: 7, protectionDays: 12, safetyStock: 6,
  safetyStockSource: "AUTO_90PCT", unsellableLotUnits: 2, sellableStock: 8, onOrder: 0, position: 8, reorderPoint: 21, target: 30, rawNeed: 22,
  minOrderQty: 1, orderMultiple: 1,
};
const suggestion = { qty: 22, amount: 440, unitCost: 20, urgency: "HIGH" as const, confidence: "MEDIUM", orderByDate: null, stockoutDate: "2026-12-06", supplierId: "s", supplierName: "A", leadTimeDays: 5, minOrderQty: 1, orderMultiple: 1, calculation };

describe("rateBasis", () => {
  it("says where the pace comes from: the next 14 days' forecast, the forecast of the days ahead, or the 30-day average", () => {
    expect(rateBasis(finding({ supply: supply({ dailyRate14: 0.9 } as Partial<SupplyView>) }))).toBe("Dựa trên dự báo 14 ngày tới");
    expect(rateBasis(finding())).toBe("Dựa trên dự báo các ngày tới");
    expect(rateBasis(finding({ type: "LOW_STOCK", metrics: { rateSource: "AVG_30" } }))).toBe("Dựa trên mức bán trung bình 30 ngày gần nhất");
  });
});

describe("confidenceSentence", () => {
  it("only judges a forecast that exists", () => {
    expect(confidenceSentence(forecast())).toBe("Độ chắc chắn của dự báo: vừa phải.");
    expect(confidenceSentence(forecast({}, { confidence: null }))).toBe("Chưa đủ dữ liệu để đánh giá độ chắc chắn của dự báo.");
    expect(confidenceSentence(forecast({}, { confidence: "HIGH", details: { quantiles: { d7: { p05: 0, p10: 0, p25: 0, p50: 0, p75: 0, p90: 0, p95: 0 }, d14: { p05: 20, p10: 27, p25: 35, p50: 42, p75: 50, p90: 57, p95: 62 }, d28: { p05: 0, p10: 0, p25: 0, p50: 0, p75: 0, p90: 0, p95: 0 } }, drivers: [], events: [], selectionReason: "MODEL", backtest: null, warnings: [] } }))).toBe("Độ chắc chắn của dự báo: tương đối chắc (14 ngày tới có thể lệch khoảng ±36%).");
    expect(confidenceSentence(forecast({ status: "INSUFFICIENT_DATA" }))).toBeNull();
    expect(confidenceSentence(null)).toBeNull();
  });
});

describe("quantityExplanation", () => {
  it("explains the quantity in three steps and a sum, from the live numbers", () => {
    const explanation = quantityExplanation(supply({ sellableStock: 8, suggestion }))!;
    expect(explanation.steps.map((step) => step.title)).toEqual(["1. Sẽ bán bao nhiêu?", "2. Đang có bao nhiêu?", "3. Cần nhập bao nhiêu?"]);
    expect(explanation.steps[2].headline).toBe("Nên nhập 22 sản phẩm");
    expect(explanation.formula).toBe("24 + 6 − 8 = 22");
    expect(explanation.steps[1].lines[0]).toBe("Tồn có thể bán hiện tại 10, trừ 2 có thể không bán kịp trước hạn = 8.");
  });

  it("has nothing to explain without a quantity or the numbers behind it", () => {
    expect(quantityExplanation(null)).toBeNull();
    expect(quantityExplanation(supply())).toBeNull();
    expect(quantityExplanation(supply({ suggestion: { ...suggestion, qty: 0 } }))).toBeNull();
    expect(quantityExplanation(supply({ suggestion: { ...suggestion, calculation: undefined } }))).toBeNull();
  });
});
