import { describe, expect, it } from "vitest";

import type { SupplyView } from "@/api/ai-insights";
import { describeFinding, metricRows, type FindingInput } from "@/pages/ai-insights/today/describe-finding";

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
    expect(view.bar?.a.label).toBe("Tồn đủ bán đến 06/12");
    expect(view.bar?.b.label).toBe("Hàng về 11/12 (ước tính)");
    expect(view.bar?.verdict).toBe("Có thể thiếu hàng khoảng 5 ngày");
  });

  it("words the conclusion for stock gone, stock out today and no known pace, without inventing dates", () => {
    expect(describeFinding(input({ type: "STOCKOUT_RISK", metrics: { stockAvailable: 0, dailyRate: 2, stockoutInDays: 0 } })).conclusion).toBe("Đã hết hàng. Nhu cầu khoảng 2/ngày.");
    expect(describeFinding(input({ type: "STOCKOUT_RISK", metrics: { stockAvailable: 2, dailyRate: 3, stockoutInDays: 0 } })).conclusion).toBe("Còn 2 sản phẩm có thể bán, bán khoảng 3/ngày → có thể hết hàng ngay hôm nay.");
    const plain = describeFinding(input({ type: "STOCKOUT_RISK", metrics: { stockAvailable: 10, stockoutInDays: 4, restockInDays: 6 } }));
    expect(plain.conclusion).toBe("Còn 10 sản phẩm có thể bán → dự kiến hết hàng (sau 4 ngày).");
    expect(plain.bar?.b.label).toBe("Hàng về sau");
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

  it("shows whether the sales pace can clear a lot before its expiry", () => {
    const view = describeFinding(input({
      type: "EXPIRATION_RISK", reasonCode: "DEMAND_BELOW_STOCK_BEFORE_EXPIRY", lotNumber: "L2",
      metrics: { lotQuantity: 60, daysToExpiry: 10, avgDaily30: 2, projectedSellableQty: 20, atRiskQty: 40 },
    }));
    expect(view.bar).toMatchObject({ short: true, a: { days: 10 }, b: { days: 30 } });
    expect(view.summary).toContain("Ước tính 40 sản phẩm có nguy cơ không bán kịp.");
    expect(describeFinding(input({ type: "EXPIRATION_RISK", reasonCode: "NO_DEMAND_BEFORE_EXPIRY", metrics: { lotQuantity: 5, daysToExpiry: 9, avgDaily30: 0 } })).bar).toBeNull();
  });

  it("describes slow, overstocked, and declining products without inventing numbers", () => {
    expect(describeFinding(input({ type: "SLOW_MOVING", metrics: { neverSold: true, stockAvailable: 3 } })).title).toBe("Chưa ghi nhận lần bán");
    const slow = describeFinding(input({ type: "SLOW_MOVING", metrics: { daysWithoutSale: 45, sold30: 0, stockAvailable: 9 } }));
    expect(slow.facts.map((fact) => fact.value)).toEqual(["45", "0", "9"]);
    const over = describeFinding(input({ type: "OVERSTOCK", suggestedAction: "STOP_REORDER", metrics: { stockAvailable: 300, daysOfCover: 150.4, excessQty: 120 } }));
    expect(over.facts[1].value).toBe("150,4 ngày");
    expect(over.todo).toBe("Cân nhắc tạm dừng nhập thêm");
    const declining = describeFinding(input({ type: "DECLINING_SALES", reasonCode: "DECLINE_POSSIBLY_STOCKOUT", suggestedAction: "INVESTIGATE", metrics: { periodDays: 14, recentUnits: 5, previousUnits: 20, dropPct: 75 } }));
    expect(declining.summary).toContain("14 ngày gần đây bán 5 sản phẩm, so với 20 ở kỳ trước (giảm 75%)");
    expect(declining.notes).toEqual(["Việc hết hàng có thể ảnh hưởng đến kết quả này."]);
    expect(describeFinding(input({ type: "DECLINING_SALES", metrics: {} })).facts.map((fact) => fact.value)).toEqual(["—", "—", "—"]);
  });

  it("lists only labelled, primitive metrics", () => {
    const rows = metricRows({ stockAvailable: 4, rateSource: "FORECAST", incoming: [{ qty: 1 }], formula: "x", neverSold: false });
    expect(rows.map((row) => [row.key, row.value])).toEqual([["stockAvailable", "4"], ["rateSource", "Dự báo"], ["neverSold", "Không"]]);
  });
});
