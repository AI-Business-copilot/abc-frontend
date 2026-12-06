import { describe, expect, it } from "vitest";

import type { ForecastHistory, ReplenishmentItem, ReplenishmentSupplierOption } from "@/api/ai-insights";
import { accuracySentence, summarizeAccuracy } from "@/pages/ai-insights/replenishment/accuracy";
import { cartLines, groupBySupplier, lineWarnings, quantityForSupplier, roundOrderQty, violatesSupplierTerms } from "@/pages/ai-insights/replenishment/cart";
import { explainReplenishment, incomingOrders } from "@/pages/ai-insights/replenishment/explain-replenishment";

const details = {
  dailyRate: 3, forecast14: 40, leadTimeDays: 5, leadTimeSource: "SUPPLIER", reviewPeriodDays: 3, protectionDays: 8, safetyStock: 6,
  safetyStockSource: "AUTO_90PCT", stockAvailable: 10, unsellableLotUnits: 2, sellableStock: 8, onOrder: 0, position: 8,
  reorderPoint: 21, target: 30, rawNeed: 22, minOrderQty: 6, orderMultiple: 12,
};
const item = (overrides: Partial<ReplenishmentItem> = {}): ReplenishmentItem => ({
  id: "i1", variantId: "v1", sku: "A", productName: "Áo", category: null, status: "PENDING", urgency: "HIGH", confidence: "MEDIUM",
  suggestedQty: 24, unitCost: 20000, amount: 480000, orderByDate: "2026-12-01", stockoutDate: "2026-12-02", hiddenUntil: null, hideId: null,
  supplierId: "s1", supplierName: "NCC 1", poId: null, poCode: null, poStatus: null, details, supply: null, ...overrides,
});
const option = (overrides: Partial<ReplenishmentSupplierOption> = {}): ReplenishmentSupplierOption => ({
  supplierId: "s2", supplierName: "NCC 2", supplyPrice: 18000, minOrderQty: 10, orderMultiple: 5, leadTimeDays: 7, isPreferred: false, isSuggested: false, ...overrides,
});

describe("explainReplenishment", () => {
  it("walks from demand to stock to quantity using the stored numbers", () => {
    const result = explainReplenishment(item());
    expect(result.complete).toBe(true);
    expect(result.formula).toBe("24 + 6 − 8 = 22");
    expect(result.steps.map((step) => step.headline)).toEqual([
      "Dự kiến bán 24 sản phẩm trong 8 ngày tới", "Đang có 8 sản phẩm (kể cả hàng đang về)", "Nên nhập 24 sản phẩm",
    ]);
    expect(result.steps[0].lines[0]).toContain("giao hàng 5 ngày (theo nhà cung cấp) + chu kỳ đặt 3 ngày");
    expect(result.steps[1].lines[0]).toContain("trừ 2 có thể không bán kịp trước hạn = 8");
    expect(result.steps[2].lines).toEqual(expect.arrayContaining([
      "Tồn dự phòng 6 (tự tính theo mức đảm bảo có hàng 90%).",
      "Làm tròn lên theo điều kiện đặt hàng (tối thiểu 6, bội số 12): 22 → 24.",
    ]));
    expect(result.whyNow).toContain("đã chạm mức cần đặt thêm (21)");
  });

  it("falls back to the stockout date and omits rounding when nothing was rounded", () => {
    const result = explainReplenishment(item({ suggestedQty: 22, details: { ...details, position: 30, reorderPoint: 21 } }));
    expect(result.steps[2].lines.some((line) => line.startsWith("Làm tròn"))).toBe(false);
    expect(result.whyNow).toBe("Dù tính cả hàng đang đặt, mặt hàng vẫn có thể hết vào 02/12/2026.");
  });

  it("says so instead of inventing numbers when details are missing", () => {
    const result = explainReplenishment(item({ details: {}, stockoutDate: null }));
    expect(result.complete).toBe(false);
    expect(result.formula).toBeNull();
    expect(result.whyNow).toBeNull();
    expect(result.steps[0].headline).toBe("Chưa đủ dữ liệu để tính nhu cầu");
    expect(result.steps[1].headline).toBe("Chưa đủ dữ liệu về tồn kho");
  });

  it("lists valid incoming orders by arrival and keeps the overdue flag", () => {
    expect(incomingOrders({ incoming: [
      { poCode: "B", qty: 2, arrivalDate: "2026-12-05", overdue: false }, { poCode: "A", qty: 5, arrivalDate: "2026-11-28", overdue: true }, { poCode: "bad" }, null,
    ] })).toEqual([
      { poCode: "A", qty: 5, arrivalDate: "2026-11-28", overdue: true }, { poCode: "B", qty: 2, arrivalDate: "2026-12-05", overdue: false },
    ]);
  });
});

describe("cart", () => {
  it("rounds like the server: at least the minimum, then to a whole multiple", () => {
    expect(roundOrderQty(22, 6, 12)).toBe(24);
    expect(roundOrderQty(2, 10, 5)).toBe(10);
    expect(roundOrderQty(11.2, 1, 1)).toBe(12);
  });

  it("prices a line from the chosen supplier and groups lines by supplier", () => {
    const items = [item(), item({ id: "i2", sku: "B", unitCost: 10000 }), item({ id: "i3", sku: "C", supplierId: null, supplierName: null })];
    const lines = cartLines(items, { i1: { qty: 24 }, i2: { qty: 10, supplier: option() }, i3: { qty: 5 } });
    expect(lines.map((line) => [line.item.sku, line.supplierId, line.amount])).toEqual([["A", "s1", 480000], ["B", "s2", 180000], ["C", null, 100000]]);
    const groups = groupBySupplier(lines);
    expect(groups.map((group) => [group.supplierName, group.total])).toEqual([["NCC 1", 480000], ["NCC 2", 180000], [null, 100000]]);
  });

  it("ignores items that are not pending", () => {
    expect(cartLines([item({ status: "ORDERED" })], { i1: { qty: 3 } })).toEqual([]);
  });

  it("proposes the quantity a different supplier would accept", () => {
    expect(quantityForSupplier(item(), option())).toBe(25);
    expect(quantityForSupplier(item({ details: {} }), option({ minOrderQty: 30 }))).toBe(30);
  });

  it("warns softly, but only a changed supplier makes the quantity invalid", () => {
    const [same] = cartLines([item()], { i1: { qty: 7 } });
    expect(lineWarnings(same)).toEqual(["Không theo bội số đặt hàng (12)"]);
    expect(violatesSupplierTerms(same)).toBe(false);
    const [changed] = cartLines([item()], { i1: { qty: 12, supplier: option() } });
    expect(violatesSupplierTerms(changed)).toBe(true);
    const [zero] = cartLines([item({ unitCost: 0, supplierId: null, details: { ...details, incoming: [{ poCode: "P", qty: 1, arrivalDate: "2026-11-01", overdue: true }] } })], { i1: { qty: 12 } });
    expect(lineWarnings(zero)).toEqual(["Chưa có nhà cung cấp", "Giá nhập bằng 0", "Có đơn đang về đã quá hạn"]);
  });
});

describe("summarizeAccuracy", () => {
  const evaluation = (days: 7 | 14 | 28, predicted: number, actual: number | null, status: ForecastHistory["items"][number]["evaluations"][number]["status"] = "COMPARABLE") =>
    ({ days, start: "2026-11-01", end: "2026-11-07", predicted, actual, absoluteError: actual === null ? null : Math.abs(predicted - actual), status, partialStart: false, stockoutDays: 0, unknownDays: 0 });
  const history = (...evaluations: ReturnType<typeof evaluation>[]): ForecastHistory => ({
    items: [{ id: "h", asOf: "2026-10-31", issuedAt: "", finishedAt: null, model: null, modelVersion: null, evaluations }],
  });

  it("compares only comparable windows and reports error and bias", () => {
    const summary = summarizeAccuracy(history(evaluation(7, 12, 10), evaluation(7, 8, 10), evaluation(7, 50, 10, "STOCKOUT"), evaluation(14, 30, 20)));
    expect(summary).toMatchObject({ count: 2, horizonDays: 7 });
    expect(summary?.errorPct).toBeCloseTo(20);
    expect(summary?.biasPct).toBeCloseTo(0);
    expect(accuracySentence(summary)).toBe("Trong 2 lần dự báo 7 ngày gần đây đã kết thúc, dự báo lệch trung bình 20% so với số thực bán và không lệch hẳn về phía nào.");
  });

  it("falls back to a longer horizon and says when nothing can be compared", () => {
    expect(summarizeAccuracy(history(evaluation(14, 30, 20)))?.horizonDays).toBe(14);
    expect(summarizeAccuracy(history(evaluation(7, 5, 0), evaluation(7, 5, null, "PENDING")))).toBeNull();
    expect(accuracySentence(null)).toContain("Chưa có đủ lần dự báo");
    expect(accuracySentence(summarizeAccuracy(history(evaluation(7, 15, 10))))).toContain("thường cao hơn thực tế");
  });
});
