import { describe, expect, it } from "vitest";

import type { ForecastHistory, ReplenishmentItem, ReplenishmentSupplierOption } from "@/api/ai-insights";
import { checkSentence, checkWeeks, comparable, correctionSentence, deviationText, summarizeCheck, weekNote } from "@/pages/ai-insights/replenishment/forecast-check";
import { cartLines, groupBySupplier, lineWarnings, quantityForSupplier, roundOrderQty, violatesSupplierTerms } from "@/pages/ai-insights/replenishment/cart";
import { explainReplenishment, incomingOrders } from "@/pages/ai-insights/replenishment/explain-replenishment";
import { checkMetrics } from "@/pages/ai-insights/today/forecast-summary";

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

describe("forecast check", () => {
  type Week = { start: string; end: string; predicted: number; raw?: number; actual: number | null; status: "COMPARABLE" | "STOCKOUT" | "PENDING" | "PARTIAL_START"; scale?: number; asOf: string };
  const history = (...weeks: Week[]): ForecastHistory => ({
    items: weeks.map((week, index) => ({
      id: `h${index}`, asOf: week.asOf, issuedAt: "", finishedAt: null, model: null, modelVersion: null, calibrationScale: week.scale ?? 1,
      evaluations: [{
        days: 7 as const, start: week.start, end: week.end, predicted: week.predicted, rawPredicted: week.raw ?? week.predicted, actual: week.actual,
        absoluteError: week.actual === null ? null : Math.abs(week.predicted - week.actual), status: week.status, partialStart: false, stockoutDays: 0, unknownDays: 0,
      }],
    })),
  });
  const w = (asOf: string, predicted: number, actual: number | null, extra: Partial<Week> = {}): Week =>
    ({ asOf, start: asOf, end: asOf, predicted, actual, status: "COMPARABLE", ...extra });

  it("keeps one forecast per week, oldest first, and counts only the finished weeks without a stockout", () => {
    const weeks = checkWeeks(history(w("2026-11-01", 10, 10), w("2026-11-03", 11, 10), w("2026-11-08", 10, 12, { status: "STOCKOUT" }), w("2026-11-15", 10, 11), w("2026-11-22", 10, null, { status: "PENDING" })));
    expect(weeks.map((week) => week.from)).toEqual(["2026-11-01", "2026-11-08", "2026-11-15", "2026-11-22"]);
    expect(comparable(weeks).map((week) => week.from)).toEqual(["2026-11-01", "2026-11-15"]);
  });

  it("never takes sales that are not known as 0: a dash in the table, no gap, left out of the error and of the measures", () => {
    // A finished week whose sales were not read (null), and one that really sold nothing (0).
    const weeks = checkWeeks(history(w("2026-11-01", 10, 8), w("2026-11-08", 9, null), w("2026-11-15", 4, 0)));
    expect(comparable(weeks).map((week) => [week.from, week.actual])).toEqual([["2026-11-01", 8], ["2026-11-15", 0]]);
    expect(deviationText(9, null)).toBe("—");
    // The error counts the two known weeks only: |10-8| + |4-0| over 8 sold.
    expect(summarizeCheck(weeks)?.errorPct).toBeCloseTo(75);
    expect(summarizeCheck(weeks)?.count).toBe(2);
    expect(checkMetrics(null, history(w("2026-11-01", 10, 8), w("2026-11-08", 9, null), w("2026-11-15", 4, 0)))).toMatchObject({ kind: "PUBLISHED", weeks: 2, mae: 3, wape: 0.75 });
  });

  it("measures the error and the lean, and how much better the correction made it", () => {
    const summary = summarizeCheck(checkWeeks(history(w("2026-11-01", 100, 160, { raw: 100 }), w("2026-11-08", 140, 160, { raw: 100, scale: 1.4 }))));
    expect(summary?.count).toBe(2);
    expect(summary?.errorPct).toBeCloseTo((60 + 20) / 320 * 100);
    expect(summary?.rawErrorPct).toBeCloseTo(60 + 60 > 0 ? (120 / 320) * 100 : 0);
    expect(summary?.corrected).toBe(true);
    expect(checkSentence(summary)).toBe("Trong 2 tuần gần đây đã kết thúc, dự báo 7 ngày lệch trung bình 25% so với số thực bán và thường thấp hơn thực tế. Nếu chưa điều chỉnh, sẽ lệch khoảng 38%.");
    expect(checkSentence(null)).toContain("Chưa có đủ tuần dự báo đã kết thúc");
    expect(checkSentence(summarizeCheck(checkWeeks(history(w("2026-11-01", 10, 10), w("2026-11-08", 10.3, 10)))))).toContain("không lệch hẳn về phía nào");
  });

  it("says in words why the forecast was or was not moved", () => {
    const applied = correctionSentence({ scale: 1.4, reason: "APPLIED", windows: 5, medianRatio: 1.6, recent: 3 }, 5);
    expect(applied).toBe("Dự báo hiện tại đã được điều chỉnh tăng khoảng 40% vì 3 tuần gần đây liên tiếp bán cao hơn dự báo gốc vào những ngày không khuyến mãi, không dịp lễ (thực bán trung bình bằng 1,6 lần dự báo gốc). Ngày khuyến mãi và dịp lễ không tính vào mức này vì đã có hệ số riêng.");
    expect(correctionSentence({ scale: 0.7, reason: "APPLIED", windows: 2, medianRatio: 0.5 }, 2)).toContain("điều chỉnh giảm khoảng 30%");
    // An older decision without the weeks judged: `windows` only counts the valid weeks, never that all of them leaned alike.
    expect(correctionSentence({ scale: 0.7, reason: "APPLIED", windows: 6, medianRatio: 0.5 }, 6)).toContain("vì các tuần đối chiếu gần đây bán thấp hơn dự báo gốc");
    expect(correctionSentence({ scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1.1 }, 3)).toContain("không cùng một chiều");
    expect(correctionSentence({ scale: 1, reason: "WITHIN_NOISE", windows: 2, medianRatio: 1.3 }, 2)).toContain("dao động ngẫu nhiên");
    expect(correctionSentence({ scale: 1, reason: "NOT_ENOUGH_WINDOWS", windows: 1, medianRatio: 1.5 }, 1)).toContain("ít nhất 2 tuần");
    expect(correctionSentence({ scale: 1, reason: "NOT_ENOUGH_WINDOWS", windows: 0, medianRatio: null }, 0)).toBeNull();
    expect(correctionSentence(undefined, 3)).toBeNull();
  });

  it("describes each week for the owner", () => {
    const [stockout, corrected] = checkWeeks(history(w("2026-11-01", 10, 12, { status: "STOCKOUT" }), w("2026-11-08", 14, 10, { raw: 10, scale: 1.4 })));
    expect(weekNote(stockout)).toBe("Có ngày hết hàng nên không so sánh");
    expect(weekNote(corrected)).toBe("Đã điều chỉnh +40%");
    expect(deviationText(14, 10)).toBe("cao hơn 40%");
    expect(deviationText(8, 10)).toBe("thấp hơn 20%");
    expect(deviationText(10.1, 10)).toBe("sát thực tế");
    expect(deviationText(5, null)).toBe("—");
  });
});

describe("the service level behind the reserve", () => {
  const explain = (extra: Record<string, unknown>) => explainReplenishment({
    details: { landsInDays: 5, stockWhenLands: 7, demandAfterLanding: 7, reviewPeriodDays: 7, leadTimeDays: 5, safetyStock: 6, safetyAuto: 6, safetyWindowDays: 12, rawNeed: 6, serviceLevelPct: 90, baseServiceLevelPct: 90, importance: "B", ...extra },
    suggestedQty: 10, stockoutDate: null, supply: null,
  }, "đôi");

  it("is said under the cards, with why a product's level differs from the shop's", () => {
    expect(explain({}).steps.flatMap((step) => step.lines).some((line) => line.includes("Mức độ đáp ứng"))).toBe(false);
    expect(explain({}).levelNote).toBe("Tồn kho dự phòng được tính với mức độ đáp ứng nhu cầu mục tiêu 90% (mức chung của cửa hàng).");
    expect(explain({ serviceLevelPct: 95, importance: "A" }).levelNote).toBe("Tồn kho dự phòng được tính với mức độ đáp ứng nhu cầu mục tiêu 95%, cao hơn mức chung 90% của cửa hàng vì đây là mặt hàng mang lại nhiều lợi nhuận.");
    expect(explain({ serviceLevelPct: 85, importance: "C" }).levelNote).toBe("Tồn kho dự phòng được tính với mức độ đáp ứng nhu cầu mục tiêu 85%, thấp hơn mức chung 90% của cửa hàng vì đây là mặt hàng mang lại ít lợi nhuận.");
    expect(explain({ safetyUsedManual: true }).levelNote).toBeNull();
  });
});

describe("the stock step on the replenishment page", () => {
  const stockLines = (extra: Record<string, unknown>) => explainReplenishment({
    details: { landsInDays: 5, stockWhenLands: 7, demandAfterLanding: 7, reviewPeriodDays: 7, leadTimeDays: 5, safetyStock: 6, rawNeed: 6, stockAvailable: 67, ...extra },
    suggestedQty: 10, stockoutDate: null, supply: null,
  }, "chai").steps.flatMap((step) => step.lines);

  it("names the figures as the alert does, and keeps a saved calculation's own wording", () => {
    const marked = stockLines({ sellableNow: 20, atMarkUnits: 47, unsellableLotUnits: 0 });
    expect(marked).toEqual(expect.arrayContaining(["Tồn kho chưa trừ hàng đến mốc xử lý: 67 chai.", "Có 47 chai đã đến mốc xử lý và không còn được bán.", "Có thể bán hiện tại: 20 chai."]));
    expect(marked.indexOf("Tồn kho chưa trừ hàng đến mốc xử lý: 67 chai.")).toBeLessThan(marked.indexOf("Có thể bán hiện tại: 20 chai."));
    const plain = stockLines({ stockAvailable: 20, sellableNow: 20, atMarkUnits: 0 });
    expect(plain).toContain("Có thể bán hiện tại: 20 chai.");
    expect(plain.some((line) => line.startsWith("Tồn kho"))).toBe(false);
    // Saved before sellableNow existed: nothing rebuilt that the saved figures do not hold.
    const saved = stockLines({});
    expect(saved).toContain("Tồn kho hiện tại: 67 chai.");
    expect(saved.some((line) => line.includes("Có thể bán hiện tại") || line.includes("mốc xử lý"))).toBe(false);
  });
});

it("says the forecast waits for the new model's own weeks after the model changed", () => {
  expect(correctionSentence({ scale: 1, reason: "NOT_ENOUGH_WINDOWS", windows: 0, medianRatio: null, modelSince: "2026-12-21" }, 3))
    .toBe("Chưa điều chỉnh dự báo: mô hình dự báo vừa được cập nhật, đang chờ đủ 2 tuần so sánh của mô hình mới.");
});
