import { describe, expect, it } from "vitest";

import type { SupplyView } from "@/api/ai-insights";
import { describeFinding, metricRows, salesResultsLink, type FindingInput } from "@/pages/ai-insights/today/describe-finding";

const base = { suggestedAction: "REORDER", variantId: "v1", lotNumber: null, expirationDate: null } as const;
const input = (overrides: Partial<FindingInput> & Pick<FindingInput, "type">): FindingInput => ({ reasonCode: "R", metrics: {}, ...base, ...overrides });

describe("describeFinding", () => {
  it("explains a stockout with the stock, the demand, and the gap before restock", () => {
    const view = describeFinding(input({
      type: "STOCKOUT_RISK", reasonCode: "STOCKOUT_BEFORE_RESTOCK",
      metrics: { stockAvailable: 10, dailyRate: 3, stockoutInDays: 3, restockInDays: 5, gapDays: 2, restockSource: "LEAD_TIME" },
    }));
    expect(view.title).toBe("Sắp hết hàng");
    expect(view.summary).toContain("Còn 10 sản phẩm có thể bán, dự kiến bán khoảng 3/ngày.");
    expect(view.summary).toContain("Có thể hết hàng sau khoảng 3 ngày.");
    expect(view.summary).toContain("thiếu hàng khoảng 2 ngày");
    expect(view.facts.map((fact) => fact.value)).toEqual(["10", "3 ngày", "5 ngày"]);
    expect(view.bar).toMatchObject({ short: true, a: { days: 3 }, b: { days: 5 } });
    expect(view.notes.join(" ")).toContain("chưa có nghĩa là đã đặt hàng");
    expect(view.primary).toEqual({ label: "Nhập hàng", to: "/app/replenishment?variant=v1" });
  });

  it("states the day the stock runs out and when goods come, from the live supply", () => {
    const supply: SupplyView = {
      state: "NEEDS_ORDER", coveredBy: null, severity: "HIGH", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
      stockAvailable: 10, sellableStock: 10, onOrder: 0, hasOverdueOrder: false, incoming: [], dailyRate: 3, daysOfCover: 3, stockoutDate: "2026-12-06",
      stockoutInDays: 3, restockInDays: 8, restockSource: "LEAD_TIME", gapDays: 5, suggestion: null,
    };
    const view = describeFinding(input({
      type: "STOCKOUT_RISK", supply,
      metrics: { stockAvailable: 10, dailyRate: 3, stockoutInDays: 3, restockInDays: 8, gapDays: 5, restockSource: "LEAD_TIME" },
    }));
    expect(view.conclusion).toBe("Còn 10 sản phẩm có thể bán, bán khoảng 3/ngày → dự kiến hết hàng ngày 06/12 (sau 3 ngày).");
    expect(view.bar?.a.label).toBe("Dự kiến hết hàng: 06/12");
    expect(view.bar?.b.label).toBe("Hàng về nếu đặt hôm nay: 11/12");
    expect(view.bar?.verdict).toBe("Có thể thiếu hàng khoảng 5 ngày");
  });

  it("words the conclusion for stock gone, stock out today and no known pace, without inventing dates", () => {
    expect(describeFinding(input({ type: "STOCKOUT_RISK", metrics: { stockAvailable: 0, dailyRate: 2, stockoutInDays: 0 } })).conclusion).toBe("Đã hết hàng. Nhu cầu khoảng 2/ngày.");
    expect(describeFinding(input({ type: "STOCKOUT_RISK", metrics: { stockAvailable: 2, dailyRate: 3, stockoutInDays: 0 } })).conclusion).toBe("Còn 2 sản phẩm có thể bán, bán khoảng 3/ngày → có thể hết hàng ngay hôm nay.");
    const plain = describeFinding(input({ type: "STOCKOUT_RISK", metrics: { stockAvailable: 10, stockoutInDays: 4, restockInDays: 6 } }));
    expect(plain.conclusion).toBe("Còn 10 sản phẩm có thể bán → dự kiến hết hàng (sau 4 ngày).");
    expect(plain.bar?.b.label).toBe("Hàng về nếu đặt hôm nay");
  });

  it("describes falling sales with the two periods and keeps the figures in one short statement", () => {
    const view = describeFinding(input({ type: "DECLINING_SALES", reasonCode: "SALES_DROP", metrics: { periodDays: 14, recentUnits: 20, previousUnits: 42, dropPct: 52.4 } }));
    expect(view.conclusion).toBe("14 ngày gần đây bán 20, so với 42 ở kỳ trước (giảm 52,4%).");
    expect(view.periods).toEqual({ days: 14, recent: 20, previous: 42, dropPct: 52.4 });
    const unknown = describeFinding(input({ type: "DECLINING_SALES", metrics: {} }));
    expect(unknown.conclusion).toBe("Lượng bán gần đây giảm so với kỳ trước.");
    expect(unknown.periods).toBeUndefined();
  });

  it("links falling sales to the products tab on the two periods compared, with the product marked", () => {
    expect(salesResultsLink("v1", 14, "2026-12-03")).toBe("/app/sales-results?tab=products&from=2026-11-19&to=2026-12-02&variant=v1");
    expect(salesResultsLink("v1", 30, "2026-12-03")).toBe("/app/sales-results?tab=products&from=2026-11-03&to=2026-12-02&variant=v1");
    expect(salesResultsLink("v1", null, "2026-12-03")).toBe("/app/sales-results?tab=products&variant=v1");
    const view = describeFinding(input({ type: "DECLINING_SALES", variantId: "v9", metrics: { periodDays: 7, recentUnits: 1, previousUnits: 9 } }));
    expect(view.primary.label).toBe("Xem phân tích bán hàng");
    expect(view.primary.to).toMatch(/^\/app\/sales-results\?tab=products&from=\d{4}-\d{2}-\d{2}&to=\d{4}-\d{2}-\d{2}&variant=v9$/);
  });

  it("does not claim a gap when goods arrive before the stock runs out", () => {
    const view = describeFinding(input({
      type: "STOCKOUT_RISK", reasonCode: "RESTOCK_WINDOW_CLOSING",
      metrics: { stockAvailable: 40, dailyRate: 2, stockoutInDays: 20, restockInDays: 5, restockSource: "OPEN_PO" },
    }));
    expect(view.bar?.short).toBe(false);
    expect(view.bar?.verdict).toBe("Hàng kịp về trước khi hết");
    expect(view.summary).not.toContain("thiếu hàng");
    expect(view.notes.join(" ")).toContain("xác nhận ngày giao");
  });

  it("handles products that are already out of stock", () => {
    const view = describeFinding(input({ type: "STOCKOUT_RISK", metrics: { stockAvailable: 0, stockoutInDays: 0, restockInDays: 4 } }));
    expect(view.title).toBe("Đã hết hàng");
    expect(view.summary).toContain("Tồn có thể bán đã hết.");
    expect(view.summary).not.toContain("Có thể hết hàng");
    expect(view.facts[1].value).toBe("Trong ngày");
  });

  it("compares cover days with lead time for low stock and omits the bar without a lead time", () => {
    const withLead = describeFinding(input({ type: "LOW_STOCK", metrics: { stockAvailable: 6, avgDaily30: 2, daysOfCover: 3, leadTimeDays: 5, onOrderQty: 0, reorderPoint: 12 } }));
    expect(withLead.bar).toMatchObject({ short: true });
    expect(withLead.facts[2]).toEqual({ label: "Đang đặt, chưa về", value: "0" });
    expect(describeFinding(input({ type: "LOW_STOCK", metrics: { stockAvailable: 6 } })).bar).toBeNull();
  });

  it("describes expiry lots by reason code", () => {
    const expired = describeFinding(input({ type: "EXPIRATION_RISK", reasonCode: "EXPIRED_IN_STOCK", lotNumber: "L1", expirationDate: "2026-11-01", metrics: { lotQuantity: 8, daysToExpiry: -3 } }));
    expect(expired.title).toBe("Đã hết hạn nhưng còn tồn");
    expect(expired.facts[2].value).toBe("Quá hạn 3 ngày");
    expect(expired.summary).toContain("Lô L1");
    const unsellable = describeFinding(input({ type: "EXPIRATION_RISK", reasonCode: "UNSELLABLE_NEAR_EXPIRY", metrics: { lotQuantity: 2 } }));
    expect(unsellable.facts[2].value).toBe("Không thể bán");
    expect(unsellable.summary).toContain("Lô hàng");
  });

  it("shows whether the sales pace can clear a lot before its handling mark, and what happens to the rest there", () => {
    const metrics = { lotQuantity: 60, daysToExpiry: 10, clearanceDays: 3, avgDaily30: 2, projectedSellableQty: 20, atRiskQty: 40, stage: "DISCOUNT" };
    const view = describeFinding(input({ type: "EXPIRATION_RISK", reasonCode: "DEMAND_BELOW_STOCK_BEFORE_EXPIRY", lotNumber: "L2", metrics }));
    expect(view.bar).toMatchObject({ short: true, a: { label: "Còn đến mốc xử lý", days: 7 }, b: { days: 30 } });
    expect(view.summary).toContain("Ước tính 40 sản phẩm sẽ phải cách ly lô, hủy khi hết hạn (chưa khai điều kiện đổi trả với nhà cung cấp).");
    const returnable = describeFinding(input({ type: "EXPIRATION_RISK", lotNumber: "L2", metrics: { ...metrics, sellDays: 6, returnable: true, refundPct: 50 } }));
    expect(returnable.bar).toMatchObject({ a: { days: 6 } });
    expect(returnable.summary).toContain("Ước tính 40 sản phẩm sẽ phải trả nhà cung cấp (hoàn 50% giá vốn).");
    expect(returnable.facts[2]).toEqual({ label: "Còn lại tại mốc xử lý", value: "40" });

    const atMark = describeFinding(input({ type: "EXPIRATION_RISK", lotNumber: "L2", lotItemId: "li-2", metrics: { ...metrics, clearanceDays: 30, stage: "CLEARANCE", returnable: true, refundPct: 50 } }));
    expect(atMark.bar).toBeNull();
    expect(atMark.todo).toBe("Trả nhà cung cấp phần còn lại");
    expect(atMark.primary).toEqual({ label: "Lập phiếu trả nhà cung cấp", to: "/purchases/returns?lotItemId=li-2" });
    expect(atMark.facts[2].label).toBe("Cần xử lý");
    const quarantine = describeFinding(input({ type: "EXPIRATION_RISK", lotNumber: "L2", lotItemId: "li-2", metrics: { ...metrics, clearanceDays: 30, stage: "CLEARANCE", returnable: false } }));
    expect(quarantine.conclusion).toContain("Đã đến mốc xử lý (còn 30 ngày trở xuống): ngừng bán và cách ly lô, hủy khi hết hạn.");
    expect(quarantine.primary).toEqual({ label: "Cách ly lô", to: "/inventory/lots?focus=li-2" });
    expect(describeFinding(input({ type: "EXPIRATION_RISK", reasonCode: "NO_DEMAND_BEFORE_EXPIRY", metrics: { lotQuantity: 5, daysToExpiry: 9, avgDaily30: 0 } })).bar).toBeNull();
  });

  it("uses the lot's handling for the supplier's window, deadline, cap, quarantine and next step", () => {
    const lotHandling = {
      lotItemId: "li-3", today: "2026-12-06", daysToExpiry: 40, clearanceDays: 30, markDays: 45, markDate: "2026-11-30", markBy: "SUPPLIER",
      stage: "AT_MARK", stock: 60, quarantined: 20, quarantine: "PARTIAL", handling: "RETURN", nextAction: "RETURN",
      return: {
        status: "ELIGIBLE", source: "RECEIPT", supplier: { id: "s1", name: "NCC A" }, receipt: { id: "r-1", code: "PN-1" }, refundPct: 40,
        minDaysLeft: 20, maxDaysLeft: 45, windowStated: true, opensOn: "2026-11-30", deadline: "2026-12-26", minOrderQty: null, orderedQty: 60,
        cap: { maxQty: 100, cycle: "MONTH", used: 70, remaining: 30, cycleStart: "2026-12-01" }, returnableQty: 30,
      },
    };
    const view = describeFinding(input({ type: "EXPIRATION_RISK", reasonCode: "AT_HANDLING_MARK", lotNumber: "L3", lotItemId: "li-3", metrics: { lotQuantity: 60, daysToExpiry: 40, clearanceDays: 45, stage: "CLEARANCE", atRiskQty: 60, lotHandling } }));
    // The card says it briefly: the terms, the cap when it limits the return, and the counts. Both ways stay open.
    expect(view.title).toBe("Đã đến mốc xử lý: trả NCC hoặc cách ly");
    expect(view.primary).toEqual({ label: "Lập phiếu trả nhà cung cấp", to: "/purchases/returns?lotItemId=li-3" });
    expect(view.returnInfo?.tone).toBe("return");
    expect(view.returnInfo?.title).toMatch(/: trả NCC hoặc cách ly$/);
    expect(view.returnInfo?.text).toBe("NCC A nhận trả 40% · hạn chót 26/12/2026. Hạn mức trả kỳ này chỉ còn 30. Đã cách ly 20 · còn 40 trên kệ · trả được thêm 30.");
    expect(view.returnInfo?.link).toEqual({ label: "Xem chính sách đổi trả", to: "/purchases/suppliers?focus=s1" });
    expect(view.facts).toContainEqual({ label: "Nhà cung cấp", value: "NCC A" });

    const waiting = describeFinding(input({ type: "EXPIRATION_RISK", reasonCode: "AT_HANDLING_MARK", lotItemId: "li-3", metrics: { lotQuantity: 60, stage: "CLEARANCE", lotHandling: { ...lotHandling, quarantine: "FULL", quarantined: 60, nextAction: "WAIT_RETURN", return: { ...lotHandling.return, status: "NOT_YET" } } } }));
    expect(waiting.title).toBe("Đã cách ly, chờ trả nhà cung cấp");
    expect(waiting.todo).toBe("Đã cách ly, chờ tới khoảng được trả NCC");
    expect(waiting.primary.label).toBe("Xem lô hàng");

    // Part of the lot went back since the analysis: the alert shows what was returned and what is left.
    const partly = describeFinding(input({ type: "EXPIRATION_RISK", reasonCode: "AT_HANDLING_MARK", lotNumber: "L3", lotItemId: "li-3", metrics: {
      lotQuantity: 60, daysToExpiry: 40, clearanceDays: 45, stage: "CLEARANCE", atRiskQty: 60,
      lotHandling: { ...lotHandling, stock: 25, quarantined: 5, defective: 5, returned: { quantity: 35, slips: 2, lastAt: "2026-12-05T03:00:00.000Z" }, return: { ...lotHandling.return, returnableQty: 20 } },
    } }));
    expect(partly.facts).toContainEqual({ label: "Đã trả NCC", value: "35 (2 phiếu)" });
    expect(partly.facts).toContainEqual({ label: "Còn lại trong lô", value: "25" });
    expect(partly.facts).toContainEqual({ label: "Hàng lỗi đã cách ly", value: "5" });
    expect(partly.summary).toContain("còn 25 sản phẩm (đã trả NCC 35)");
    expect(partly.returnInfo?.text).toBe("NCC A nhận trả 40% · hạn chót 26/12/2026. Đã trả NCC 35 · đã cách ly 5 (5 lỗi) · còn 20 trên kệ · trả được thêm 20.");
  });

  it("describes slow, overstocked, and declining products without inventing numbers", () => {
    expect(describeFinding(input({ type: "SLOW_MOVING", metrics: { neverSold: true, stockAvailable: 3 } })).title).toBe("Chưa ghi nhận lần bán");
    const slow = describeFinding(input({ type: "SLOW_MOVING", metrics: { daysWithoutSale: 45, sold30: 0, stockAvailable: 9 } }));
    expect(slow.facts.map((fact) => fact.value)).toEqual(["45", "0", "9"]);
    const over = describeFinding(input({ type: "OVERSTOCK", suggestedAction: "STOP_REORDER", metrics: { stockAvailable: 300, daysOfCover: 150.4, excessQty: 120 } }));
    expect(over.facts[1].value).toBe("150,4 ngày");
    expect(over.todo).toBe("Cân nhắc tạm dừng nhập thêm");
    const declining = describeFinding(input({ type: "DECLINING_SALES", reasonCode: "DECLINE_POSSIBLY_STOCKOUT", suggestedAction: "INVESTIGATE", metrics: { periodDays: 14, recentUnits: 5, previousUnits: 20, dropPct: 75 } }));
    expect(declining.summary).toContain("Trong 14 ngày qua bán được 5 cái, giảm 75% so với 14 ngày trước đó (20 cái).");
    expect(declining.notes).toEqual(["Việc hết hàng có thể ảnh hưởng đến kết quả này."]);
    expect(describeFinding(input({ type: "DECLINING_SALES", metrics: {} })).facts.map((fact) => fact.value)).toEqual(["—", "—", "—"]);
  });

  it("says which limit a falling-sales alert passed, and leaves it out when the alert did not keep the limits", () => {
    const metrics = { periodDays: 14, recentUnits: 10, previousUnits: 21, dropPct: 52.4 };
    expect(describeFinding(input({ type: "DECLINING_SALES", metrics: { ...metrics, mediumPct: 30, highPct: 50 } })).conclusion).toContain("(giảm 52,4%, vượt ngưỡng Cao 50%)");
    expect(describeFinding(input({ type: "DECLINING_SALES", metrics: { ...metrics, dropPct: 35, mediumPct: 30, highPct: 50 } })).conclusion).toContain("(giảm 35%, vượt ngưỡng Trung bình 30%)");
    expect(describeFinding(input({ type: "DECLINING_SALES", metrics })).conclusion).toContain("(giảm 52,4%)");
  });

  it("compares excess stock with the reasonable level and slow stock with its limit", () => {
    const over = describeFinding(input({ type: "OVERSTOCK", metrics: { stockAvailable: 300, avgDaily30: 0.5, daysOfCover: 600, thresholdDays: 60, targetDays: 45, excessQty: 277 } }));
    expect(over.conclusion).toBe("Còn 300 sản phẩm, bán khoảng 0,5/ngày → đủ bán khoảng 600 ngày (ngưỡng báo 60 ngày). Dư khoảng 277 sản phẩm so với mức hợp lý 45 ngày bán.");
    expect(over.bar).toMatchObject({ short: true, a: { days: 600 }, b: { days: 45 } });
    expect(over.primary).toEqual({ label: "Thử giảm giá", to: "/app/scenarios?variant=v1" });
    expect(describeFinding(input({ type: "OVERSTOCK", metrics: { stockAvailable: 3 } })).bar).toBeNull();

    const limits = { noSaleDays: 30, maxUnitsInWindow: 2, stockAvailable: 4 };
    const quiet = describeFinding(input({ type: "SLOW_MOVING", metrics: { ...limits, daysWithoutSale: 30, sold30: 0 } }));
    expect(quiet.bar?.verdict).toBe("Vừa chạm ngưỡng báo");
    const fewSales = describeFinding(input({ type: "SLOW_MOVING", metrics: { ...limits, daysWithoutSale: 12, sold30: 2 } }));
    expect(fewSales.conclusion).toBe("30 ngày gần nhất chỉ bán 2 sản phẩm (ngưỡng báo: từ 2 sản phẩm trở xuống). Còn 4 sản phẩm có thể bán.");
    expect(fewSales.bar).toBeNull();
    expect(describeFinding(input({ type: "SLOW_MOVING", metrics: { neverSold: true, ageDays: 45 } })).primary.label).toBe("Thử giảm giá");
  });

  it("lists only labelled, primitive metrics", () => {
    const rows = metricRows({ stockAvailable: 4, rateSource: "FORECAST", incoming: [{ qty: 1 }], formula: "x", neverSold: false });
    expect(rows.map((row) => [row.key, row.value])).toEqual([["stockAvailable", "4"], ["rateSource", "Dự báo"], ["neverSold", "Không"]]);
  });
});
