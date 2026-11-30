import { describe, expect, it } from "vitest";

import type { PerformanceAmounts, PerformanceComparison, PerformanceProduct } from "@/api/product-performance";
import type { SalesResults, Trend } from "@/api/sales-results";
import { trendRows, waterfallByComponent, waterfallByProduct } from "@/pages/ai-insights/sales/chart-data";
import { NO_CATEGORY, describeResults, groupByCategory, productTags } from "@/pages/ai-insights/sales/describe-results";
import { axisMoney, changeChip, changeOf, changePhrase, compactMoney } from "@/pages/ai-insights/sales/format";
import { dayCount, detectPreset, parseRange, presetRange, previousRange, validateRange } from "@/pages/ai-insights/sales/periods";

const amounts = (o: Partial<{ gross: string; discount: string; refund: string; cogs: string; sold: number; returned: number }> & { revenue?: string } = {}): PerformanceAmounts => {
  const gross = o.gross ?? "0.00";
  const discount = o.discount ?? "0.00";
  const refund = o.refund ?? "0.00";
  const revenue = o.revenue ?? (Number(gross) - Number(discount) - Number(refund)).toFixed(2);
  const cogs = o.cogs ?? "0.00";
  const profit = (Number(revenue) - Number(cogs)).toFixed(2);
  return {
    unitsSold: o.sold ?? 0, unitsReturned: o.returned ?? 0, grossSales: gross, discountAmount: discount, refundAmount: refund, netRevenue: revenue, netCogs: cogs,
    grossProfit: profit, marginPercent: Number(revenue) > 0 ? ((Number(profit) * 100) / Number(revenue)).toFixed(2) : null,
  };
};
const comparison = (current: PerformanceAmounts, previous: PerformanceAmounts): PerformanceComparison => ({
  current, previous,
  changes: {
    unitsSold: changeOf(`${current.unitsSold}.00`, `${previous.unitsSold}.00`), unitsReturned: changeOf(`${current.unitsReturned}.00`, `${previous.unitsReturned}.00`),
    netRevenue: changeOf(current.netRevenue, previous.netRevenue), grossProfit: changeOf(current.grossProfit, previous.grossProfit),
  },
});
const product = (id: string, name: string, current: PerformanceAmounts, previous: PerformanceAmounts, category: string | null = null): PerformanceProduct => ({ id, name, category, ...comparison(current, previous), variants: [] });

describe("format", () => {
  it("shortens amounts for sentences but keeps small ones exact", () => {
    expect(compactMoney("12400000.00")).toBe("12,4 triệu ₫");
    expect(compactMoney("-1250000000.00")).toBe("-1,3 tỷ ₫");
    expect(compactMoney("850000.50").replace(/\u00a0/g, " ")).toBe("850.000,5 ₫");
    expect(axisMoney(2_500_000)).toBe("2,5 tr");
    expect(axisMoney(-48_000)).toBe("-48 k");
  });

  it("computes changes exactly and never invents a ratio from a zero or negative base", () => {
    expect(changeOf("990.00", "200.00")).toEqual({ difference: "790.00", percent: "395.00" });
    expect(changeOf("90.00", "100.00")).toEqual({ difference: "-10.00", percent: "-10.00" });
    expect(changeOf("90.00", "0.00")).toEqual({ difference: "90.00", percent: null });
    expect(changeOf("9007199254740993.00", "9007199254740992.00").difference).toBe("1.00");
    expect(changePhrase(changeOf("108.00", "100.00"))).toBe("tăng 8%");
    expect(changePhrase(changeOf("90.00", "100.00"))).toBe("giảm 10%");
    expect(changePhrase(changeOf("5.00", "5.00"))).toBe("không đổi");
    expect(changePhrase(changeOf("5.00", "-1.00"))).toContain("không tính tỷ lệ");
    expect(changeChip(changeOf("108.50", "100.00"))).toBe("+8,5%");
  });
});

describe("periods", () => {
  const today = "2026-11-30"; // a Monday

  it("builds presets from the last complete day", () => {
    expect(presetRange("last7", today)).toEqual({ from: "2026-11-23", to: "2026-11-29" });
    expect(presetRange("last30", today)).toEqual({ from: "2026-10-31", to: "2026-11-29" });
    expect(presetRange("lastWeek", today)).toEqual({ from: "2026-11-23", to: "2026-11-29" });
    expect(presetRange("lastWeek", "2026-12-03")).toEqual({ from: "2026-11-23", to: "2026-11-29" });
    expect(presetRange("thisMonth", today)).toEqual({ from: "2026-11-01", to: "2026-11-29" });
    expect(presetRange("thisMonth", "2026-12-01")).toEqual({ from: "2026-12-01", to: "2026-12-01" });
    expect(presetRange("lastMonth", today)).toEqual({ from: "2026-10-01", to: "2026-10-31" });
    expect(presetRange("lastMonth", "2026-01-15")).toEqual({ from: "2025-12-01", to: "2025-12-31" });
  });

  it("finds the previous period and recognises presets", () => {
    expect(previousRange({ from: "2026-11-23", to: "2026-11-29" })).toEqual({ from: "2026-11-16", to: "2026-11-22", dayCount: 7 });
    expect(dayCount({ from: "2026-11-01", to: "2026-11-30" })).toBe(30);
    expect(detectPreset({ from: "2026-11-23", to: "2026-11-29" }, today)).toBe("last7");
    expect(detectPreset({ from: "2026-11-02", to: "2026-11-29" }, today)).toBe("custom");
  });

  it("rejects ranges the server would reject, and falls back to 7 days for bad links", () => {
    expect(validateRange({ from: "2026-11-23", to: "2026-11-29" }, today)).toBe("");
    expect(validateRange({ from: "2026-11-29", to: "2026-11-23" }, today)).toContain("sớm hơn");
    expect(validateRange({ from: "2026-11-23", to: "2026-12-01" }, today)).toContain("tương lai");
    expect(validateRange({ from: "2026-01-01", to: "2026-11-29" }, today)).toContain("183");
    expect(validateRange({ from: "", to: "2026-11-29" }, today)).toContain("đủ ngày");
    expect(parseRange(new URLSearchParams("from=2026-11-01&to=2026-11-10"), today)).toEqual({ from: "2026-11-01", to: "2026-11-10" });
    expect(parseRange(new URLSearchParams("from=bad&to=2026-11-10"), today)).toEqual({ from: "2026-11-23", to: "2026-11-29" });
  });
});

describe("describeResults", () => {
  const items = [
    product("a", "Áo", amounts({ gross: "6000000.00", cogs: "3000000.00", sold: 60 }), amounts({ gross: "4000000.00", cogs: "2000000.00", sold: 40 })),
    product("b", "Quần", amounts({ gross: "1000000.00", cogs: "800000.00", sold: 10, returned: 3 }), amounts({ gross: "3000000.00", cogs: "2000000.00", sold: 30 })),
    product("c", "Nón", amounts({ gross: "1000000.00", cogs: "1200000.00", sold: 20 }), amounts({ sold: 0 })),
  ];
  const totals = comparison(amounts({ gross: "8000000.00", discount: "800000.00", cogs: "5000000.00", sold: 90, returned: 3 }), amounts({ gross: "7000000.00", cogs: "4000000.00", sold: 70 }));

  it("writes one plain sentence with exact comparisons", () => {
    const result = describeResults({ totals, items }, 7);
    expect(result.headline?.replace(/\u00a0/g, " ")).toBe("Doanh thu thuần 7,2 triệu ₫, tăng 2,86% so với 7 ngày liền trước. Lợi nhuận gộp 2,2 triệu ₫, giảm 26,67%.");
  });

  it("highlights contributors, margin and discounts, at most four, most important first", () => {
    const result = describeResults({ totals, items }, 7);
    expect(result.highlights.map((item) => item.id)).toEqual(["riser", "faller", "margin", "discount"]);
    expect(result.highlights[0].text).toContain("Áo góp nhiều nhất");
    expect(result.highlights[1].text).toContain("Quần làm giảm doanh thu nhiều nhất");
    expect(result.highlights[2].text).toBe("Biên lợi nhuận gộp giảm từ 42,9% xuống 30,6% (-12,3 điểm %).");
  });

  it("flags high returns and dependence on one product", () => {
    const heavy = comparison(amounts({ gross: "8000000.00", cogs: "4000000.00", sold: 20, returned: 4 }), amounts({ gross: "8000000.00", cogs: "4000000.00", sold: 20 }));
    const result = describeResults({ totals: heavy, items }, 7);
    expect(result.highlights.map((item) => item.id)).toEqual(expect.arrayContaining(["returns"]));
    const concentrated = describeResults({ totals: comparison(amounts({ gross: "8000000.00" }), amounts({ gross: "8000000.00" })), items: [
      product("a", "Áo", amounts({ gross: "7000000.00" }), amounts({ gross: "7000000.00" })), product("b", "B", amounts({ gross: "500000.00" }), amounts({ gross: "500000.00" })), product("c", "C", amounts({ gross: "500000.00" }), amounts({ gross: "500000.00" })),
    ] }, 7);
    expect(concentrated.highlights.map((item) => item.id)).toContain("concentration");
  });

  it("says loss plainly and reports an empty result instead of zeros", () => {
    const loss = describeResults({ totals: comparison(amounts({ gross: "100.00", cogs: "300.00" }), amounts({ gross: "100.00", cogs: "50.00" })), items }, 3);
    expect(loss.headline?.replace(/\u00a0/g, " ")).toContain("Lỗ gộp 200 ₫");
    expect(loss.headline).not.toContain("Lợi nhuận gộp");
    expect(describeResults({ totals, items: [] }, 7)).toEqual({ empty: true, headline: null, highlights: [] });
  });
});

describe("productTags", () => {
  const totals = comparison(amounts({ gross: "10000000.00", cogs: "5000000.00", sold: 100 }), amounts({ gross: "10000000.00", cogs: "5000000.00", sold: 100 }));
  const tag = (item: PerformanceProduct) => productTags(item, totals).map((entry) => entry.id);

  it("marks losses, new and stopped products, high returns and low margins", () => {
    expect(tag(product("1", "A", amounts({ gross: "100.00", cogs: "200.00", sold: 1 }), amounts({ sold: 1 })))).toEqual(["loss"]);
    expect(tag(product("2", "B", amounts({ gross: "100.00", sold: 1 }), amounts()))).toEqual(["new"]);
    expect(tag(product("3", "C", amounts(), amounts({ gross: "100.00", sold: 1 })))).toEqual(["stopped"]);
    expect(tag(product("4", "D", amounts({ gross: "100000.00", cogs: "10000.00", sold: 20, returned: 4 }), amounts({ sold: 20 })))).toEqual(["returns"]);
    expect(tag(product("5", "E", amounts({ gross: "1000000.00", cogs: "900000.00", sold: 20 }), amounts({ sold: 20 })))).toEqual(["low-margin"]);
    expect(tag(product("6", "F", amounts({ gross: "1000.00", cogs: "990.00", sold: 2 }), amounts({ sold: 2 })))).toEqual([]);
  });
});

describe("groupByCategory", () => {
  it("adds exact amounts per category and recomputes margin and changes", () => {
    const rows = groupByCategory([
      product("a", "Áo 1", amounts({ gross: "100.10", cogs: "40.00", sold: 2 }), amounts({ gross: "50.00", sold: 1 }), "Áo"),
      product("b", "Áo 2", amounts({ gross: "100.20", cogs: "40.00", sold: 3 }), amounts({ gross: "50.00", sold: 1 }), "Áo"),
      product("c", "Kem", amounts({ gross: "10.00", sold: 1 }), amounts(), null),
    ]);
    const shirts = rows.find((row) => row.name === "Áo")!;
    expect(shirts.current).toMatchObject({ netRevenue: "200.30", netCogs: "80.00", grossProfit: "120.30", unitsSold: 5, marginPercent: "60.05" });
    expect(shirts.changes.netRevenue).toEqual({ difference: "100.30", percent: "100.30" });
    expect(rows.find((row) => row.name === NO_CATEGORY)!.changes.netRevenue.percent).toBeNull();
  });
});

describe("chart data", () => {
  const slice = (from: string, to: string, revenue: string, partial = false, sold = 1) => ({ from, to, partial, unitsSold: sold, unitsReturned: 0, grossSales: revenue, discountAmount: "0.00", refundAmount: "0.00", netRevenue: revenue, netCogs: "0.00", grossProfit: revenue });
  const trend: Trend = { granularity: "day", points: [
    { index: 1, days: 1, current: slice("2026-11-27", "2026-11-27", "100.00"), previous: slice("2026-11-20", "2026-11-20", "80.00") },
    { index: 2, days: 1, current: slice("2026-11-28", "2026-11-28", "120.00"), previous: slice("2026-11-21", "2026-11-21", "90.00") },
    { index: 3, days: 1, current: slice("2026-11-29", "2026-11-29", "50.00", true), previous: slice("2026-11-22", "2026-11-22", "95.00") },
  ] };

  it("keeps the unfinished day out of the solid line and joins it with a dashed one", () => {
    const rows = trendRows(trend, "netRevenue");
    expect(rows.map((row) => row.current)).toEqual([100, 120, null]);
    expect(rows.map((row) => row.currentDashed)).toEqual([null, 120, 50]);
    expect(rows.map((row) => row.previous)).toEqual([80, 90, 95]);
    expect(rows[0].label).toBe("27/11");
    expect(trendRows(trend, "unitsSold")[0].current).toBe(1);
  });

  const totals = comparison(amounts({ gross: "900.00", discount: "50.00", refund: "10.00", cogs: "400.00", sold: 9 }), amounts({ gross: "700.00", discount: "20.00", refund: "30.00", cogs: "300.00", sold: 7 }));
  const reconcile = (steps: ReturnType<typeof waterfallByProduct>) => {
    const deltas = steps.filter((step) => step.kind !== "total").reduce((sum, step) => sum + step.amount, 0);
    return steps[0].amount + deltas;
  };

  it("explains the change by product and the steps add up to this period", () => {
    const items = Array.from({ length: 8 }, (_, index) => product(`p${index}`, `SP ${index}`, amounts({ gross: `${(index + 1) * 100}.00` }), amounts({ gross: `${(8 - index) * 50}.00` })));
    const sum = (key: "current" | "previous") => items.reduce((total, item) => total + Number(item[key].netRevenue), 0);
    const flow = comparison(amounts({ revenue: sum("current").toFixed(2) }), amounts({ revenue: sum("previous").toFixed(2) }));
    const steps = waterfallByProduct(items, flow, "netRevenue", 2);
    expect(steps[0]).toMatchObject({ label: "Kỳ trước", kind: "total" });
    expect(steps[steps.length - 1]).toMatchObject({ label: "Kỳ này", kind: "total" });
    expect(steps.filter((step) => step.kind === "up" && step.key !== "rest")).toHaveLength(2);
    expect(steps.find((step) => step.key === "rest")?.detail).toBe("4 sản phẩm khác");
    expect(reconcile(steps)).toBeCloseTo(Number(flow.current.netRevenue));
  });

  it("explains the change by money line using the signed impacts", () => {
    const components = {
      grossSales: { current: "900.00", previous: "700.00", difference: "200.00", impact: "200.00" },
      discountAmount: { current: "50.00", previous: "20.00", difference: "30.00", impact: "-30.00" },
      refundAmount: { current: "10.00", previous: "30.00", difference: "-20.00", impact: "20.00" },
      netRevenue: { current: "840.00", previous: "650.00", difference: "190.00", impact: "190.00" },
      netCogs: { current: "400.00", previous: "300.00", difference: "100.00", impact: "-100.00" },
    } as SalesResults["components"];
    const revenue = waterfallByComponent(components, totals, "netRevenue");
    expect(revenue.map((step) => step.label)).toEqual(["Kỳ trước", "Tiền hàng", "Giảm giá", "Hoàn tiền", "Kỳ này"]);
    expect(reconcile(revenue)).toBeCloseTo(840);
    const profit = waterfallByComponent(components, totals, "grossProfit");
    expect(profit.map((step) => step.kind)).toEqual(["total", "up", "down", "total"]);
    expect(reconcile(profit)).toBeCloseTo(440);
    expect(profit[2].range).toEqual([440, 540]);
  });
});
