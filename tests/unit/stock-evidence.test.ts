import { describe, expect, it } from "vitest";

import type { ForecastDetail, Insight, SupplyView } from "@/api/ai-insights";
import { confidenceSentence, incomingCard, quantityExplanation, rateCard, stockCard } from "@/pages/ai-insights/today/stock-evidence";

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

describe("stockCard", () => {
  it("says the stock is live and, when some of it may not sell in time, which number the quantity to order uses", () => {
    const card = stockCard(finding({ supply: supply({ sellableStock: 8 }) }));
    expect(card.headline).toBe("10 cái có thể bán");
    expect(card.lines[0]).toBe("Khi tính số lượng cần nhập, hệ thống chỉ tính 8 vì khoảng 2 cái có thể không bán kịp trước hạn dùng.");
    expect(card.lines.at(-1)).toMatch(/^Cập nhật lúc \d{2}:\d{2}\.$/);
    expect(card.badge).toEqual({ label: "Số liệu từ kho", tone: "good" });
  });

  it("marks stock from the analysis as possibly out of date, and says when stock is gone", () => {
    const stored = stockCard(finding({ supply: null }));
    expect(stored.lines).toEqual(["Số liệu tại lần phân tích ngày 30/11/2026."]);
    expect(stored.badge.tone).toBe("limited");
    expect(stockCard(finding({ metrics: { stockAvailable: 0 }, supply: supply({ stockAvailable: 0, sellableStock: 0 }) })).headline).toBe("Đã hết hàng");
  });
});

describe("rateCard", () => {
  it("is good when a fresh forecast with enough history supports the pace", () => {
    const card = rateCard(finding(), forecast());
    expect(card.headline).toBe("Khoảng 3 cái/ngày");
    expect(card.lines).toEqual(["Dựa trên dự báo bán hàng các ngày tới.", "Trong 28 ngày qua đã bán được 56 cái."]);
    expect(card.badge).toEqual({ label: "Khá tốt", tone: "good" });
  });

  it("is limited, with the reasons, when the forecast is old, uncertain, replaced by an average, short or the product ran out", () => {
    const card = rateCard(
      finding({ metrics: { dailyRate: 3, possibleStockoutBias: true } }),
      forecast({ stale: true, history: forecast().history.slice(-10) }, { confidence: null, details: { quantiles: null, drivers: [], events: [], selectionReason: "BACKTEST_WORSE", backtest: null, warnings: [] } }),
    );
    expect(card.badge).toEqual({ label: "Còn hạn chế", tone: "limited" });
    expect(card.lines).toEqual(expect.arrayContaining([
      "Dự báo đã cũ hoặc chưa được cập nhật.",
      "Chưa đánh giá được độ tin cậy của dự báo.",
      "Hệ thống dùng mức bán trung bình gần đây thay cho mô hình dự báo.",
      "Mới có 10 ngày số liệu bán gần đây.",
      "Sản phẩm từng hết hàng gần đây nên nhu cầu thực có thể cao hơn số liệu bán.",
    ]));
    expect(rateCard(finding(), forecast({}, { confidence: "LOW" })).badge.tone).toBe("limited");
  });

  it("says there is no forecast when there is none, and uses the recent average for low-stock alerts", () => {
    const card = rateCard(finding({ type: "LOW_STOCK", metrics: { avgDaily30: 2 } }), null);
    expect(card.badge).toEqual({ label: "Chưa có dự báo", tone: "missing" });
    expect(card.headline).toBe("Khoảng 2 cái/ngày");
    expect(card.lines[0]).toBe("Dựa trên mức bán trung bình 30 ngày gần nhất.");
    expect(rateCard(finding(), null, true).badge.label).toBe("Đang kiểm tra dự báo");
    expect(rateCard(finding({ metrics: {}, supply: null }), null).headline).toBe("Chưa có tốc độ bán");
  });

  it("gives the range the sales are likely to fall in", () => {
    const card = rateCard(finding(), forecast({}, { details: { quantiles: { d7: { p05: 8, p10: 12, p25: 16, p50: 21, p75: 25, p90: 30, p95: 33 }, d14: { p05: 0, p10: 0, p25: 0, p50: 0, p75: 0, p90: 0, p95: 0 }, d28: { p05: 0, p10: 0, p25: 0, p50: 0, p75: 0, p90: 0, p95: 0 } }, drivers: [], events: [], selectionReason: "MODEL", backtest: null, warnings: [] } }));
    expect(card.lines).toContain("Khả năng cao (khoảng 80%) bán 12–30 cái trong 7 ngày tới.");
    expect(card.badge.tone).toBe("good");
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

describe("incomingCard", () => {
  const order = { poId: "po-1", poCode: "PO-1", qty: 10, arrivalDate: "2026-12-05", overdue: false };

  it("lists each order with its date, and flags one past its date", () => {
    const card = incomingCard(finding({ supply: supply({ state: "ORDER_PARTIAL", onOrder: 14, incoming: [{ ...order, poId: "p2", poCode: "PO-2", qty: 4, arrivalDate: "2026-12-01", overdue: true }, order], hasOverdueOrder: true }) }));
    expect(card.headline).toBe("14 cái đang về");
    expect(card.facts).toEqual([
      [{ label: "Đơn nhập hàng", value: "PO-2" }, { label: "Số lượng chờ nhận", value: "4 cái" }, { label: "Ngày giao dự kiến", value: "01/12/2026 (đã quá hẹn)" }],
      [{ label: "Đơn nhập hàng", value: "PO-1" }, { label: "Số lượng chờ nhận", value: "10 cái" }, { label: "Ngày giao dự kiến", value: "05/12/2026" }],
    ]);
    expect(card.lines.at(-1)).toMatch(/ngày mai/);
    expect(card.badge.tone).toBe("limited");
    expect(incomingCard(finding({ supply: supply({ state: "ORDER_TIGHT", onOrder: 10, incoming: [order] }) })).badge).toEqual({ label: "Đã đặt", tone: "good" });
  });

  it("says when goods could come if an order were placed today, and how sure that is", () => {
    const card = incomingCard(finding({ supply: supply({ suggestion }) }));
    expect(card.headline).toBe("Chưa có đơn nhập nào đang về");
    expect(card.lines).toEqual([
      "Nếu đặt hàng hôm nay, dự kiến hàng về ngày 11/12.",
      "Thời gian giao hàng dự kiến của nhà cung cấp: 5 ngày.",
      "Ngày hàng về chỉ là ước tính nếu đặt hàng hôm nay.",
    ]);
    expect(card.badge).toEqual({ label: "Ước tính", tone: "limited" });
    expect(incomingCard(finding({ metrics: {}, supply: supply({ restockInDays: null }) })).lines).toEqual(["Chưa rõ thời gian nhập hàng."]);
  });

  it("falls back to the analysis when the live supply could not be read", () => {
    expect(incomingCard(finding({ supply: null })).lines[0]).toBe("Thời gian nhập hàng ước tính khoảng 8 ngày; chưa có nghĩa là đã đặt hàng.");
    expect(incomingCard(finding({ supply: null, metrics: { restockInDays: 4, restockSource: "OPEN_PO" } })).lines[0]).toBe("Lúc phân tích có đơn đang đặt, hàng về khoảng 4 ngày nữa.");
    expect(incomingCard(finding({ supply: null, metrics: {} })).headline).toBe("Chưa rõ đơn đang về");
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
