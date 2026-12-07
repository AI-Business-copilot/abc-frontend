import { describe, expect, it } from "vitest";

import type { PerformanceAmounts, PerformanceComparison, PerformanceProduct } from "@/api/product-performance";
import type { LotImpact, LotImpactNote } from "@/api/sales-results";
import { changeOf, centsOf } from "@/pages/ai-insights/sales/format";
import { nextSteps } from "@/pages/ai-insights/sales/next-steps";
import { bridgeHeadline, buildProfitBridge, mainReason, productFactors, signedMoney } from "@/pages/ai-insights/sales/profit-bridge";
import { vendorReturnLink } from "@/lib/lot-handling-text";

const amounts = (gross: string, cogs: string, sold: number, o: { discount?: string; refund?: string; returnedCogs?: string; returned?: number } = {}): PerformanceAmounts => {
  const revenue = (Number(gross) - Number(o.discount ?? 0) - Number(o.refund ?? 0)).toFixed(2);
  const netCogs = (Number(cogs) - Number(o.returnedCogs ?? 0)).toFixed(2);
  return {
    unitsSold: sold, unitsReturned: o.returned ?? 0, grossSales: gross, discountAmount: o.discount ?? "0.00", refundAmount: o.refund ?? "0.00",
    netRevenue: revenue, netCogs, salesCogs: cogs, returnedCogs: o.returnedCogs ?? "0.00", grossProfit: (Number(revenue) - Number(netCogs)).toFixed(2), marginPercent: null,
  };
};
const comparison = (current: PerformanceAmounts, previous: PerformanceAmounts): PerformanceComparison => ({
  current, previous,
  changes: {
    unitsSold: changeOf(`${current.unitsSold}.00`, `${previous.unitsSold}.00`), unitsReturned: changeOf("0.00", "0.00"),
    netRevenue: changeOf(current.netRevenue, previous.netRevenue), grossProfit: changeOf(current.grossProfit, previous.grossProfit),
  },
});
const product = (id: string, name: string, current: PerformanceAmounts, previous: PerformanceAmounts): PerformanceProduct => ({ id, name, category: null, ...comparison(current, previous), variants: [] });
const sumOf = (list: PerformanceAmounts[]) => amounts(
  list.reduce((t, a) => t + Number(a.grossSales), 0).toFixed(2), list.reduce((t, a) => t + Number(a.salesCogs), 0).toFixed(2), list.reduce((t, a) => t + a.unitsSold, 0),
);
const norm = (text: string) => text.replace(/\u00a0/g, " ");

const note = (over: Partial<LotImpactNote> = {}): LotImpactNote => ({
  lotItemId: "li-1", lotNumber: "L2", variantId: "v1", sku: "SRM-1", expirationDate: "2026-12-21", stoppedOn: "2026-11-11", expired: false,
  returned: { quantity: 40, slips: 2, cost: "2000000.00", refund: "1000000.00" }, quarantined: { quantity: 0, defective: 0 }, scrapped: { quantity: 6, value: "120000.00" },
  now: { stock: 30, returnable: 30, deadline: "2026-12-10" }, ...over,
});
const zeroReturn = { units: 0, cost: "0.00", refund: "0.00", loss: "0.00", slips: 0, estimatedLines: 0 };
const vendorNow = { units: 40, cost: "2000000.00", refund: "1000000.00", loss: "1000000.00", slips: 2, estimatedLines: 0 };
const scrapNow = { units: 6, value: "120000.00", orders: 1 };
const noScrap = { units: 0, value: "0.00", orders: 0 };

// Sữa rửa mặt sells less (its lot stopped), Kem sells more but costs more, Son is new.
const items = [
  product("p1", "Sữa rửa mặt", amounts("1000000.00", "600000.00", 10), amounts("3000000.00", "1800000.00", 30)),
  product("p2", "Kem", amounts("2000000.00", "1200000.00", 20), amounts("1000000.00", "500000.00", 10)),
  product("p3", "Son", amounts("500000.00", "300000.00", 5), amounts("0.00", "0.00", 0)),
];
const totals = comparison(sumOf(items.map((i) => i.current)), sumOf(items.map((i) => i.previous)));
const lotImpact: LotImpact = {
  loss: { current: scrapNow, previous: noScrap },
  vendorReturn: { current: vendorNow, previous: zeroReturn },
  products: [{ productId: "p1", productName: "Sữa rửa mặt", loss: { current: scrapNow, previous: noScrap }, vendorReturn: { current: vendorNow, previous: zeroReturn }, lots: [note()] }],
};
const data = { totals, items, lotImpact };

describe("why profit moved between two periods", () => {
  it("splits a product's change into volume, price and cost that add up exactly", () => {
    expect(productFactors(items[0])).toMatchObject({ volume: -80000000n, price: 0n, cost: 0n, customerReturns: 0n });
    expect(productFactors(items[1])).toMatchObject({ volume: 50000000n, price: 0n, cost: -20000000n });
    // A new product: all of its profit is volume.
    expect(productFactors(items[2])).toMatchObject({ volume: 20000000n, price: 0n, cost: 0n });
    // Same units, sold dearer with a smaller discount.
    const dearer = productFactors(product("p", "X", amounts("1300000.00", "500000.00", 10, { discount: "100000.00" }), amounts("1000000.00", "500000.00", 10)));
    expect(dearer).toMatchObject({ volume: 0n, price: 20000000n, cost: 0n });
    // Customer returns: refund less the cost that came back.
    const returns = productFactors(product("p", "X", amounts("1000000.00", "500000.00", 10, { refund: "100000.00", returnedCogs: "50000.00", returned: 1 }), amounts("1000000.00", "500000.00", 10)));
    expect(returns.customerReturns).toBe(-5000000n);
    // Odd amounts still add up to the change to the cent.
    const odd = product("p", "X", amounts("1000.01", "333.33", 3), amounts("777.77", "123.45", 7));
    const f = productFactors(odd);
    expect(f.volume + f.price + f.cost + f.customerReturns).toBe(centsOf(odd.current.grossProfit) - centsOf(odd.previous.grossProfit));
  });

  it("goes from last period's profit to this one's, counting what stock handling lost", () => {
    const bridge = buildProfitBridge(data);
    expect(bridge.before).toBe("1700000.00");
    expect(bridge.after).toBe("280000.00");
    expect(bridge.change).toBe("-1420000.00");
    expect(bridge.factors.map((f) => [f.key, f.cents])).toEqual([["vendorReturns", -100000000n], ["cost", -20000000n], ["scrap", -12000000n], ["volume", -10000000n]]);
    expect(bridge.factors.reduce((t, f) => t + f.cents, 0n)).toBe(centsOf(bridge.change));
    expect(bridge.factors.map((f) => f.label)).toEqual(["Mất vốn khi trả NCC", "Giá nhập tăng", "Hủy hàng nhiều hơn", "Bán ít hơn"]);
    expect(bridge.stockLoss.current).toEqual({ scrap: "120000.00", vendor: "1000000.00", total: "1120000.00" });
    const volume = bridge.factors.find((f) => f.key === "volume")!;
    expect(volume.products.map((p) => p.id)).toEqual(["p1"]);
    expect(volume.text).toBe("Sữa rửa mặt bán 10 thay vì 30 (lô L2 ngừng bán từ 11/11)");
    expect(norm(bridge.factors[0].text)).toMatch(/^Sữa rửa mặt: trả NCC 40, hoàn 1 triệu ₫ \/ giá vốn 2 triệu ₫$/);
    expect(norm(bridgeHeadline(bridge, 7))).toMatch(/^Kỳ này lãi 280\.000 ₫, giảm .+ so với 7 ngày liền trước\. Giảm chủ yếu vì mất vốn khi trả NCC \(−1 triệu ₫\) và giá nhập tăng \(−200\.000 ₫\)\.$/);
  });

  it("works without lot figures from an older server, and says when nothing changed", () => {
    const bridge = buildProfitBridge({ totals, items });
    expect(bridge.after).toBe("1400000.00");
    expect(bridge.factors.map((f) => f.key)).toEqual(["cost", "volume"]);
    const same = buildProfitBridge({ totals: comparison(items[1].previous, items[1].previous), items: [product("p", "X", items[1].previous, items[1].previous)] });
    expect(same.factors).toEqual([]);
    expect(norm(bridgeHeadline(same, 7))).toBe("Kỳ này lãi 500.000 ₫, không đổi so với 7 ngày liền trước.");
    expect(norm(signedMoney(12000000n))).toBe("+120.000 ₫");
    expect(norm(signedMoney(-12000000n))).toBe("−120.000 ₫");
  });

  it("names each product's main reason, with the lot when it stopped selling", () => {
    expect(mainReason(items[0], lotImpact)).toEqual({ label: "Mất vốn khi trả NCC", tone: "bad" });
    expect(mainReason(items[0], null)).toEqual({ label: "Bán ít hơn", tone: "bad" });
    const noLoss: LotImpact = { ...lotImpact, products: [{ ...lotImpact.products[0], loss: { current: noScrap, previous: noScrap }, vendorReturn: { current: zeroReturn, previous: zeroReturn } }] };
    expect(mainReason(items[0], noLoss)).toEqual({ label: "Bán ít hơn · lô ngừng bán vì cận date", tone: "bad" });
    expect(mainReason(items[1], lotImpact)).toEqual({ label: "Bán nhiều hơn", tone: "good" });
    expect(mainReason(product("p", "X", items[1].previous, items[1].previous), null)).toBeNull();
  });
});

describe("what to do next", () => {
  it("lists at most three steps, a lot that can still go back first", () => {
    const steps = nextSteps(data, buildProfitBridge(data));
    expect(steps.map((s) => s.id)).toEqual(["return-li-1", "cost", "scrap"]);
    expect(steps[0].text).toBe("Sữa rửa mặt (lô L2) còn 30 sản phẩm trả NCC được đến hết 10/12.");
    expect(steps[0].link).toEqual({ label: "Lập phiếu trả", to: vendorReturnLink("li-1") });
    expect(norm(steps[1].text)).toBe("Kem: giá vốn 50.000 ₫ → 60.000 ₫ mỗi sản phẩm, làm lãi giảm 200.000 ₫. Cân nhắc giá bán hoặc nhà cung cấp.");
    expect(steps[1].link.to).toBe("/app/scenarios?q=Kem");
    expect(norm(steps[2].text)).toBe("Kỳ này hủy 6 sản phẩm (1 phiếu), mất 120.000 ₫.");
  });

  it("suggests checking a product that sold less for no lot reason", () => {
    const plain = { totals, items, lotImpact: undefined };
    const steps = nextSteps(plain, buildProfitBridge(plain));
    expect(steps.map((s) => s.id)).toEqual(["cost", "volume"]);
    expect(steps[1].text).toBe("Sữa rửa mặt bán 10 thay vì 30. Xem cảnh báo tồn kho và nhu cầu của sản phẩm này.");
    expect(steps[1].link.to).toBe(`/app/today?q=${encodeURIComponent("Sữa rửa mặt")}`);
  });
});
