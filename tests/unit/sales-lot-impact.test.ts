import { describe, expect, it } from "vitest";

import type { PerformanceAmounts, PerformanceComparison, PerformanceProduct } from "@/api/product-performance";
import type { LotImpact, LotImpactNote } from "@/api/sales-results";
import { describeResults, productTags } from "@/pages/ai-insights/sales/describe-results";
import { changeOf } from "@/pages/ai-insights/sales/format";
import { lotNoteText, productImpactLine, profitAfterLoss } from "@/pages/ai-insights/sales/lot-impact-text";

const amounts = (gross: string, cogs: string, sold: number): PerformanceAmounts => {
  const profit = (Number(gross) - Number(cogs)).toFixed(2);
  return { unitsSold: sold, unitsReturned: 0, grossSales: gross, discountAmount: "0.00", refundAmount: "0.00", netRevenue: gross, netCogs: cogs, grossProfit: profit, marginPercent: null };
};
const comparison = (current: PerformanceAmounts, previous: PerformanceAmounts): PerformanceComparison => ({
  current, previous,
  changes: {
    unitsSold: changeOf(`${current.unitsSold}.00`, `${previous.unitsSold}.00`), unitsReturned: changeOf("0.00", "0.00"),
    netRevenue: changeOf(current.netRevenue, previous.netRevenue), grossProfit: changeOf(current.grossProfit, previous.grossProfit),
  },
});
const product = (id: string, name: string, current: PerformanceAmounts, previous: PerformanceAmounts): PerformanceProduct => ({ id, name, category: null, ...comparison(current, previous), variants: [] });

const note = (over: Partial<LotImpactNote> = {}): LotImpactNote => ({
  lotItemId: "li-1", lotNumber: "L2", variantId: "v1", sku: "SRM-1", expirationDate: "2026-12-21", stoppedOn: "2026-11-11", expired: false,
  returned: { quantity: 50, slips: 1 }, quarantined: { quantity: 5, defective: 5 }, scrapped: { quantity: 0, value: "0.00" }, ...over,
});

describe("near-expiry lots in the sales analysis", () => {
  it("says what happened to each lot in a few words", () => {
    expect(lotNoteText(note())).toBe("Lô L2 (SRM-1): đến mốc xử lý cận date từ 11/11/2026 nên ngừng bán · trả NCC 50 (1 phiếu) · cách ly 5 (5 hàng lỗi)");
    expect(lotNoteText(note({ stoppedOn: "2026-12-21", returned: { quantity: 0, slips: 0 }, quarantined: { quantity: 0, defective: 0 }, scrapped: { quantity: 6, value: "120000.00" } })).replace(/\u00a0/g, " "))
      .toBe("Lô L2 (SRM-1): hết hạn từ 21/12/2026 nên ngừng bán · hủy 6 (thiệt hại 120.000 ₫)");
    expect(productImpactLine({ productId: "p1", productName: "Sữa rửa mặt", loss: { current: { units: 0, value: "0.00", orders: 0 }, previous: { units: 0, value: "0.00", orders: 0 } }, lots: [note()] }))
      .toBe("1 lô ngừng bán vì đến mốc cận date, đã trả NCC 50");
    expect(profitAfterLoss("1000000.00", "120000.00")).toBe("880000.00");
  });

  it("points at the lots when a product's sales fell, and reports the loss of destroyed goods", () => {
    const items = [
      product("p1", "Sữa rửa mặt", amounts("1000000.00", "600000.00", 10), amounts("3000000.00", "1800000.00", 30)),
      product("p2", "Kem", amounts("2000000.00", "1000000.00", 20), amounts("1000000.00", "500000.00", 10)),
    ];
    const totals = comparison(amounts("3000000.00", "1600000.00", 30), amounts("4000000.00", "2300000.00", 40));
    const lotImpact: LotImpact = {
      loss: { current: { units: 6, value: "120000.00", orders: 1 }, previous: { units: 0, value: "0.00", orders: 0 } },
      products: [{ productId: "p1", productName: "Sữa rửa mặt", loss: { current: { units: 6, value: "120000.00", orders: 1 }, previous: { units: 0, value: "0.00", orders: 0 } }, lots: [note()] }],
    };
    const result = describeResults({ totals, items, lotImpact }, 7);
    const text = (id: string) => result.highlights.find((item) => item.id === id)?.text.replace(/\u00a0/g, " ");
    expect(text("faller")).toContain("sản phẩm này có lô ngừng bán hoặc đã trả NCC vì cận date");
    expect(text("lots")).toBe("1 sản phẩm giảm doanh thu có lô ngừng bán vì đến mốc cận date hoặc đã trả NCC (Sữa rửa mặt); xem tab \"Vì sao\".");
    expect(text("scrap-loss")).toBe("Hàng tồn bị mất 120.000 ₫ trong kỳ (hủy 6 sản phẩm mất 120.000 ₫); lãi còn lại 1,3 triệu ₫.");
    expect(productTags(items[0], totals, lotImpact).map((tag) => tag.id)).toEqual(["lots", "scrap-loss"]);
    expect(productTags(items[1], totals, lotImpact).map((tag) => tag.id)).toEqual([]);
    // Without lot data (an older server) nothing changes.
    expect(describeResults({ totals, items }, 7).highlights.some((item) => item.id === "lots" || item.id === "scrap-loss")).toBe(false);
  });
});
