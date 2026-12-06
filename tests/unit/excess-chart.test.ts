import { describe, expect, it } from "vitest";

import { EXCESS_HORIZON_DAYS, buildExcessChart, longSpan } from "@/pages/ai-insights/charts/excess-chart-data";
import { buildSlowChart, buildSlowMilestones } from "@/pages/ai-insights/charts/slow-chart-data";

const base = { stock: 120, dailyRate: 2, targetDays: 45, incoming: [], today: "2026-12-04" };

describe("excess chart", () => {
  it("shrinks the stock at the recent pace, ends a little after it reaches the reasonable level and marks that point", () => {
    const model = buildExcessChart(base)!;
    expect(model.rows).toHaveLength(21);
    expect(model.rows[0]).toMatchObject({ day: "2026-12-04", stock: 120 });
    expect(model.rows[10].stock).toBe(100);
    expect(model.targetQty).toBe(90);
    expect(model.excessNow).toBe(30);
    expect(model.peak).toBe(120);
    expect(model.reachTargetDays).toBe(15);
    expect(model.clearDays).toBe(60);
    expect(model.targetMark).toEqual({ key: "19/12", stock: 90 });
    expect(model.keyDates[1]).toContain("khoảng 15 ngày nữa (khoảng ngày 19/12)");
  });

  it("lists today, the day the stock reaches the reasonable level and the day everything is sold, in order", () => {
    const model = buildExcessChart(base)!;
    expect(model.milestones.map((item) => [item.key, item.day, item.title, item.value, item.note])).toEqual([
      ["now", "2026-12-04", "Hôm nay", "Tồn 120", "đủ bán khoảng 60 ngày"],
      ["target", "2026-12-19", "Về mức hợp lý", "Còn khoảng 90", "sau 15 ngày"],
      ["clear", "2027-02-02", "Bán hết", "Hết hàng", "sau 60 ngày"],
    ]);
    expect(model.paceGoal).toBeNull();
  });

  it("adds goods on order on their day, shows each order among the dates and counts an overdue order as arriving tomorrow", () => {
    const model = buildExcessChart({
      ...base,
      incoming: [{ poId: "a", poCode: "PO-1", qty: 50, arrivalDate: "2026-12-10", overdue: false }, { poId: "b", poCode: "PO-2", qty: 10, arrivalDate: "2026-12-01", overdue: true }],
    })!;
    expect(model.rows[6].arrivals).toEqual(["PO-1 +50"]);
    expect(model.rows[1].arrivals).toEqual(["PO-2 +10"]);
    expect(model.rows[6].stock).toBe(120 + 60 - 12);
    expect(model.clearDays).toBe(90);
    expect(model.markers.map((marker) => marker.label)).toEqual(["PO-1 +50", "PO-2 +10"]);
    expect(model.milestones.map((item) => item.key)).toEqual(["now", "arrival-PO-2", "arrival-PO-1", "target", "clear"]);
    expect(model.milestones[1]).toMatchObject({ title: "Hàng về", value: "+10", note: "PO-2 · quá ngày giao" });
  });

  it("stops drawing at the horizon, gives the day everything sells only as a date and says how fast it would have to sell to get back in 60 days", () => {
    const model = buildExcessChart({ ...base, stock: 2000, dailyRate: 1 })!;
    expect(model.rows).toHaveLength(EXCESS_HORIZON_DAYS + 1);
    expect(model.targetMark).toBeNull();
    expect(model.milestones.at(-1)).toMatchObject({ key: "clear", note: "sau 2.000 ngày (khoảng 5,5 năm)" });
    expect(model.keyDates.at(-1)).toBe("Bán hết toàn bộ cần khoảng 2.000 ngày (khoảng 5,5 năm).");
    expect(model.paceGoal).toBe("Muốn về mức hợp lý trong 60 ngày cần bán khoảng 32,6 sản phẩm/ngày, gấp 32,6 lần hiện nay (1/ngày).");
  });

  it("leaves out what depends on a reasonable level when it is not known", () => {
    const model = buildExcessChart({ ...base, targetDays: null })!;
    expect(model.targetQty).toBeNull();
    expect(model.excessNow).toBeNull();
    expect(model.targetMark).toBeNull();
    expect(model.paceGoal).toBeNull();
    expect(model.milestones.map((item) => item.key)).toEqual(["now", "clear"]);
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

describe("slow milestones", () => {
  const input = { today: "2026-12-03", neverSold: false, daysWithoutSale: 40, lastSale: { day: "2026-10-24", units: 1 }, noSaleDays: 30, maxUnits: 2, sold30: 1, ageDays: 120, stock: 9, cost: 10000 };

  it("gives the last sale, the day the quiet period reached the limit and today with how long it has been quiet", () => {
    const { milestones, thresholdDay } = buildSlowMilestones(input);
    expect(thresholdDay).toBe("2026-11-23");
    expect(milestones.map((item) => [item.key, item.day, item.title, item.value])).toEqual([
      ["last", "2026-10-24", "Lần bán gần nhất", "Bán 1"],
      ["threshold", "2026-11-23", "Bắt đầu bị báo", "30 ngày chưa bán"],
      ["now", "2026-12-03", "Hôm nay", "Đã 40 ngày chưa bán"],
    ]);
    expect(milestones[2].note).toMatch(/^đang giữ .*vốn$/);
  });

  it("says what the last 30 days sold against the limit when the alert is about low sales, not a long quiet period", () => {
    const { milestones, thresholdDay } = buildSlowMilestones({ ...input, daysWithoutSale: 10, lastSale: { day: "2026-11-23", units: 1 } });
    expect(thresholdDay).toBeNull();
    expect(milestones.map((item) => item.key)).toEqual(["last", "now"]);
    expect(milestones[1]).toMatchObject({ value: "30 ngày bán 1", note: "báo khi bán từ 2 trở xuống" });
  });

  it("works the last sale out from the days without sale when it was before the days drawn", () => {
    const { milestones, thresholdDay } = buildSlowMilestones({ ...input, daysWithoutSale: 70, lastSale: null });
    expect(milestones[0]).toMatchObject({ day: "2026-09-24", note: "trước 60 ngày gần nhất" });
    expect(thresholdDay).toBe("2026-10-24");
  });

  it("gives a product that never sold only when it was created and today", () => {
    const { milestones, thresholdDay } = buildSlowMilestones({ ...input, neverSold: true, daysWithoutSale: null, lastSale: null, ageDays: 45 });
    expect(thresholdDay).toBeNull();
    expect(milestones.map((item) => [item.key, item.day, item.value])).toEqual([
      ["created", "2026-10-19", "Chưa bán lần nào"],
      ["now", "2026-12-03", "Chưa bán sau 45 ngày"],
    ]);
  });
});
