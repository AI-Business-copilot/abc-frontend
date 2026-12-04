import { describe, expect, it } from "vitest";

import { EXCESS_HORIZON_DAYS, buildExcessChart, longSpan } from "@/pages/ai-insights/charts/excess-chart-data";
import { buildSlowChart } from "@/pages/ai-insights/charts/slow-chart-data";

const base = { stock: 120, dailyRate: 2, targetDays: 45, thresholdDays: 60, incoming: [], today: "2026-12-04" };

describe("excess chart", () => {
  it("shrinks the stock at the recent pace and says when it reaches the reasonable level", () => {
    const model = buildExcessChart(base)!;
    expect(model.rows[0]).toMatchObject({ day: "2026-12-04", stock: 120 });
    expect(model.rows[10].stock).toBe(100);
    expect(model.targetQty).toBe(90);
    expect(model.thresholdQty).toBe(120);
    expect(model.reachTargetDays).toBe(15);
    expect(model.clearDays).toBe(60);
    expect(model.cut).toBe(false);
    expect(model.markers).toEqual([{ key: "19/12", label: "Về mức hợp lý 19/12", tone: "info" }]);
    expect(model.keyDates[1]).toContain("khoảng 15 ngày nữa (khoảng ngày 19/12)");
  });

  it("adds goods on order on their day and counts an overdue order as arriving tomorrow", () => {
    const model = buildExcessChart({
      ...base,
      incoming: [{ poId: "a", poCode: "PO-1", qty: 50, arrivalDate: "2026-12-10", overdue: false }, { poId: "b", poCode: "PO-2", qty: 10, arrivalDate: "2026-12-01", overdue: true }],
    })!;
    expect(model.rows[6].arrivals).toEqual(["PO-1 +50"]);
    expect(model.rows[1].arrivals).toEqual(["PO-2 +10"]);
    expect(model.rows[6].stock).toBe(120 + 60 - 12);
    expect(model.clearDays).toBe(90);
    expect(model.markers.filter((marker) => marker.tone === "good").map((marker) => marker.label)).toEqual(["PO-1 +50", "PO-2 +10"]);
  });

  it("stops drawing at the horizon and says so when the stock lasts longer", () => {
    const model = buildExcessChart({ ...base, stock: 2000, dailyRate: 1 })!;
    expect(model.rows).toHaveLength(EXCESS_HORIZON_DAYS + 1);
    expect(model.cut).toBe(true);
    expect(model.notes.join(" ")).toContain("180 ngày đầu");
    expect(model.keyDates.at(-1)).toBe("Bán hết toàn bộ cần khoảng 2.000 ngày (khoảng 5,5 năm).");
  });

  it("draws nothing without stock or a pace to base it on", () => {
    expect(buildExcessChart({ ...base, stock: 0 })).toBeNull();
    expect(buildExcessChart({ ...base, dailyRate: 0 })).toBeNull();
    expect(longSpan(30)).toBe("30 ngày");
  });
});

describe("slow chart", () => {
  const days = (units: number[], stockedOut: number[] = []) => units.map((value, index) => ({
    day: `2026-11-${String(index + 1).padStart(2, "0")}`, units: value, outOfStock: stockedOut.includes(index),
  }));
  const history = (list: ReturnType<typeof days>) => ({ asOf: list[list.length - 1].day, stockAvailable: 5, ageDays: 90, daysSinceLastSale: 9, days: list, incoming: [], promotions: [] });

  it("finds the last sale, the quiet days since and what the last 30 days sold", () => {
    const units = new Array(30).fill(0);
    units[3] = 2;
    units[20] = 1;
    const model = buildSlowChart(history(days(units, [10, 11])))!;
    expect(model.lastSale).toMatchObject({ label: "21/11", units: 1 });
    expect(model.quietDays).toBe(9);
    expect(model.quietFrom).toBe("22/11");
    expect(model.recent).toEqual({ days: 30, units: 3, from: "01/11" });
    expect(model.outOfStockRuns).toEqual([{ from: "11/11", to: "12/11" }]);
  });

  it("treats a window with no sale as quiet all through, and a sale on the last day as not quiet", () => {
    const none = buildSlowChart(history(days(new Array(10).fill(0))))!;
    expect(none.lastSale).toBeNull();
    expect(none.quietDays).toBe(10);
    const today = buildSlowChart(history(days([0, 0, 3])))!;
    expect(today.quietFrom).toBeNull();
    expect(today.quietDays).toBe(0);
    expect(buildSlowChart(null)).toBeNull();
  });
});
