import { describe, expect, it } from "vitest";

import type { ForecastDetail } from "@/api/ai-insights";
import { adjustmentNames, adjustTotals, adjustView, adjustWeeks, adjustWeeksLead, appliedDays, factorCountLine, splitFactorCards, totalsLine, weekAdjustText, weekChangeParts, weekChangeText, weekGapText, weekSpan, weeksInOneYear } from "@/pages/ai-insights/today/adjust-summary";
import type { FactorRow } from "@/pages/ai-insights/replenishment/forecast-factors";

type Details = NonNullable<ForecastDetail["forecast"]["details"]>;
const forecast = (details: Partial<Details> | null, daily?: number[]): ForecastDetail => ({
  asOf: "2026-12-02", stale: false, status: "OK",
  forecast: {
    model: "LIGHTGBM_V2", dailyRate: 3, totals: { d7: 21, d14: 42, d28: 84 }, wape: null, confidence: "MEDIUM", seriesDays: 60,
    dailyRates: daily ?? Array.from({ length: 28 }, () => 3),
    details: details ? ({ quantiles: null, drivers: [], events: [], selectionReason: "MODEL", warnings: [], ...details } as Details) : undefined,
  },
  history: [],
} as ForecastDetail);
const plain = (text: string | null) => text?.replaceAll("**", "") ?? null;

describe("the tab of the shop's own adjustments", () => {
  it("keeps the model's factors in the forecast tab and moves the correction to the adjustment tab", () => {
    const card = (key: string, effect: number | null) => ({ key, title: key, effect, points: [], scope: null, source: "" });
    const split = splitFactorCards([card("promotion", 0.3), card("correction", -0.3), card("shop", 0.1)]);
    expect(split.model.map((item) => item.key)).toEqual(["promotion"]);
    expect(split.shop.map((item) => item.key)).toEqual(["correction", "shop"]);
    // −30% then +10% is −23%: adjustments multiply.
    expect(plain(split.shopLine)).toBe("Dự báo còn được điều chỉnh −23% theo những gì hệ thống học được từ cửa hàng.");
    expect(splitFactorCards([card("promotion", 0.3)]).shopLine).toBeNull();
    // Below half a percent the share is not shown as "−0%".
    expect(splitFactorCards([card("correction", -0.003)]).shopLine).toBe("Hệ thống đã điều chỉnh dự báo theo đặc điểm bán hàng học được từ cửa hàng, nhưng tổng số lượng dự kiến bán thay đổi không đáng kể (dưới 1%).");
  });

  it("names the adjustments a product can have, phase by phase", () => {
    expect(adjustmentNames({ weekday: [1, 1, 1, 1, 1, 1, 1], promotion: 0.9, events: { shopping_day: { buildup: 1.6, after: 0.8 } }, overlaps: { shopping_day: { buildup: 1.37 } } }))
      .toEqual(["thứ trong tuần", "ngày khuyến mãi", "trước, trong và sau ngày hội mua sắm", "khuyến mãi trùng ngày hội mua sắm"]);
    expect(adjustmentNames(undefined)).toEqual([]);
  });

  it("says by how much the shop's history moved the forecast, or why it did not", () => {
    expect(plain(adjustView(forecast({ correction: { scale: 0.7, reason: "APPLIED", windows: 2, medianRatio: 0.6 } })).lead))
      .toBe("Dự báo 28 ngày tới đã được điều chỉnh −30% theo những gì hệ thống học được từ cửa hàng.");
    // Factors that apply to the product, none on the coming days: the forecast stays as it is.
    const waiting = adjustView(forecast({ adjustments: { events: { shopping_day: { buildup: 1.6 } } }, factorMultipliers: Array.from({ length: 28 }, () => 1) }));
    expect(plain(waiting.lead)).toBe("Có 1 điều chỉnh dùng được cho mặt hàng này (trước và trong ngày hội mua sắm), nhưng trong 28 ngày tới chưa có ngày nào cần chỉnh nên dự báo giữ nguyên.");
    expect(waiting.cards).toEqual([]);
    expect(adjustView(forecast({ correction: { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1.1 } })).level)
      .toBe("Chưa điều chỉnh dự báo: các tuần gần đây lệch không cùng một chiều nên chưa đủ chắc để thay đổi mức dự báo.");
    expect(adjustView(forecast({ selectionReason: "LOW_VOLUME" })).lead).toMatch(/^Mặt hàng này đang dùng cách dự báo đơn giản/);
    expect(adjustView(forecast({})).lead).toMatch(/^Dự báo này chưa được điều chỉnh/);
    expect(adjustView(null).lead).toBe("Chưa có dự báo nên chưa có điều chỉnh nào.");
  });

  it("counts the adjustments kept track of by where each stands", () => {
    const row = (state: FactorRow["state"]): FactorRow => ({ key: state, label: "", scope: "", state, text: "" });
    expect(plain(factorCountLine([row("IN_USE"), row("WAITING"), row("WAITING"), row("NOT_HELPFUL")])))
      .toBe("Hệ thống đang theo dõi 4 điều chỉnh: 1 đang dùng, 1 chưa dùng, 2 đang chờ dữ liệu.");
    expect(factorCountLine([])).toBeNull();
    const check: FactorRow = { ...row("WAITING"), key: "CHECK", waitingFor: "CHECK" };
    expect(plain(factorCountLine([row("IN_USE"), check, row("WAITING")])))
      .toBe("Hệ thống đang theo dõi 3 điều chỉnh: 1 đang dùng, 1 đang chờ kiểm chứng, 1 đang chờ dữ liệu.");
  });

  // 03/12 to 30/12/2026, 03/12 a Thursday; Christmas (25/12) moves 15–27/12 before and in it, 28/12–03/01 after.
  const weekday = [1.1, 0.95, 1.05, 0.9, 0.97, 1.2, 0.83];
  const days = Array.from({ length: 28 }, (_, index) => new Date(Date.UTC(2026, 11, 3 + index)));
  const promotionDays = new Set([2, 3]); // 05–06/12
  const multipliers = days.map((date, index) => {
    const day = date.getUTCDate();
    let value = weekday[(date.getUTCDay() + 6) % 7];
    if (day >= 15 && day <= 27) value *= 1.3;
    if (promotionDays.has(index)) value *= 1.5;
    return Math.min(2, Math.max(0.5, value));
  });
  const shopDetails: Partial<Details> = {
    adjustments: { weekday, promotion: 1.5, events: { gift: { buildup: 1.3 } } },
    factorMultipliers: multipliers, events: [{ id: "christmas", date: "2026-12-25", daysFromOrigin: 23 }],
    correction: { scale: 1.2, reason: "APPLIED", windows: 3, medianRatio: 1.25 },
  };

  it("works the model's own forecast back out of the served one", () => {
    const daily = multipliers.map((value) => 2 * 1.2 * value);
    const totals = adjustTotals(forecast(shopDetails, daily));
    expect(totals?.model).toBeCloseTo(56);
    expect(totals?.served).toBeCloseTo(daily.reduce((sum, value) => sum + value, 0));
    expect(plain(totalsLine({ model: 16, served: 18, days: 28 }, "cái"))).toBe("28 ngày tới: mô hình dự báo 16 cái, sau điều chỉnh là 18 cái (+13%).");
    expect(adjustTotals(forecast({}))).toBeNull();
  });

  it("tells for each adjustment in use whether it moves the next 28 days", () => {
    const applied = appliedDays(forecast(shopDetails));
    expect(applied).toMatchObject({
      LEVEL: "Cả 28 ngày", WEEKDAY: "Cả 28 ngày", PROMOTION: "2 ngày: 05–06/12", "EVENT-gift-BUILDUP": "13 ngày: 15–27/12",
    });
    // Nothing planned for the event's after-phase factor in the window: in use, but it changes nothing now.
    const after = appliedDays(forecast({ ...shopDetails, adjustments: { events: { gift: { after: 0.8 } } }, events: [{ id: "christmas", date: "2027-01-20", daysFromOrigin: 49 }] }));
    expect(after?.["EVENT-gift-AFTER"]).toBe("Không có ngày nào");
    expect(appliedDays(forecast({ selectionReason: "LOW_VOLUME" }))).toBeNull();
  });
  it("shows week by week the forecast before and after adjusting, and from which week it was adjusted", () => {
    const week = (asOf: string, model: number, served: number, actual: number) => ({ asOf, days: 7, actual, model, mean28: 10, weekday: 10, ses: 10, croston: 10, served });
    const detail = forecast({
      backtest: { count: 3, model: { wape: 0.3 }, mean28: { wape: 0.4 }, weeks: [week("2026-11-11", 20, 20, 15), week("2026-11-18", 20, 23, 25), week("2026-11-25", 20, 26, 26)] },
      correction: { scale: 1.2, reason: "APPLIED", windows: 3, medianRatio: 1.25, past: [
        { asOf: "2026-11-25", scale: 1.2, reason: "APPLIED" }, { asOf: "2026-11-18", scale: 1, reason: "NOT_ENOUGH_WINDOWS" }, { asOf: "2026-11-11", scale: 1, reason: "NOT_ENOUGH_WINDOWS" },
      ] },
    } as Partial<Details>);
    const weeks = adjustWeeks(detail);
    expect(weeks.map((item) => [item.from, item.adjusted])).toEqual([["2026-11-12", false], ["2026-11-19", true], ["2026-11-26", true]]);
    expect(weekAdjustText(weeks[0])).toBe("Không điều chỉnh");
    expect(weekAdjustText(weeks[1])).toBe("Yếu tố cửa hàng +15%");
    // 26 = 20 × 1,2 × 1,083: the level part and the shop's factors are told apart.
    expect(weekAdjustText(weeks[2])).toBe("Mức bán ×1,2 · yếu tố cửa hàng +8%");
    expect(adjustWeeksLead(weeks).map(plain)).toEqual([
      "Dự báo bắt đầu được điều chỉnh từ tuần 19–25/11; các tuần trước đó dùng dự báo gốc.",
      "Trên 2 tuần có điều chỉnh, dự báo gốc lệch 22% so với số bán, sau điều chỉnh lệch 4%: sát thực tế hơn.",
    ]);
    expect(adjustWeeksLead(adjustWeeks(forecast({ backtest: { count: 1, model: { wape: 0.3 }, mean28: null, weeks: [week("2026-11-25", 20, 20, 18)] } } as Partial<Details>))).map(plain))
      .toEqual(["Trong 1 tuần được kiểm chứng, dự báo chưa được điều chỉnh tuần nào: dự báo đang dùng chính là dự báo gốc."]);
    // Adjusted once, then left alone: not "from week X on".
    expect(adjustWeeksLead(adjustWeeks(forecast({ backtest: { count: 3, model: { wape: 0.3 }, mean28: null, weeks: [week("2026-11-11", 20, 20, 15), week("2026-11-18", 20, 23, 25), week("2026-11-25", 20, 20, 21)] } } as Partial<Details>))).map(plain)[0])
      .toBe("Dự báo được điều chỉnh lần đầu ở tuần 19–25/11; các tuần trước đó dùng dự báo gốc. Từ đó, 1/2 tuần có điều chỉnh; các tuần còn lại giữ dự báo gốc.");
    // Older forecasts without the served forecast on every week: no table.
    expect(adjustWeeks(forecast({ backtest: { count: 1, model: { wape: 0.3 }, mean28: null, weeks: [{ ...week("2026-11-25", 20, 20, 18), served: undefined }] } } as Partial<Details>))).toEqual([]);
  });
});

describe("the checked weeks, short", () => {
  it("drops the year when the weeks share one, and the month when a week does", () => {
    expect(weekSpan("2026-12-18", "2026-12-24")).toBe("18–24/12");
    expect(weekSpan("2026-11-27", "2026-12-03")).toBe("27/11–03/12");
    expect(weekSpan("2026-12-28", "2027-01-03", true)).toBe("28/12/2026–03/01/2027");
    expect(weeksInOneYear([{ from: "2026-12-18", to: "2026-12-24" }])).toBe(true);
    expect(weeksInOneYear([{ from: "2026-12-28", to: "2027-01-03" }])).toBe(false);
  });

  it("says how each forecast stood against what sold, and what the adjustments changed all together", () => {
    expect([weekGapText(2.1, 2), weekGapText(2.9, 7), weekGapText(2, 2), weekGapText(3, 0)]).toEqual(["Cao hơn 5%", "Thấp hơn 59%", "Sát thực tế", "—"]);
    const week = { from: "2026-12-11", to: "2026-12-17", days: 7, actual: 7, base: 2.9, served: 3.5, scale: 1.2, shop: 0.01, adjusted: true };
    expect([weekChangeText(week), weekChangeParts(week)]).toEqual(["+21%", "Mức bán ×1,2 · yếu tố cửa hàng +1%"]);
    expect([weekChangeText({ ...week, shop: 0 }), weekChangeParts({ ...week, shop: 0 })]).toEqual(["+21%", null]);
    expect([weekChangeText({ ...week, adjusted: false }), weekChangeParts({ ...week, adjusted: false })]).toEqual(["Không chỉnh", null]);
  });
});
