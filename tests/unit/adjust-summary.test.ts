import { describe, expect, it } from "vitest";

import type { ForecastDetail } from "@/api/ai-insights";
import { adjustmentNames, adjustTotals, adjustView, adjustWeeks, adjustWeeksLead, appliedDays, appliedWeekdays, dayTone, weekdayGroups, factorCountLine, factorGroups, inUseLine, NO_DAYS, stateCounts, splitFactorCards, totalsLine, weekBasisLines, weekChangeText, weekMark, weekSources, soldAgainstText, decisionCorrection, weekGapText, weekSpan, weeksInOneYear } from "@/pages/ai-insights/today/adjust-summary";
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
    expect(plain(split.shopLine)).toBe("Dự báo được tự điều chỉnh mức bán và điều chỉnh theo các yếu tố của cửa hàng, tổng cộng −23%.");
    // Each kind named alone, the level said not corrected when only the shop's factors moved the forecast.
    expect(plain(splitFactorCards([card("correction", -0.3)]).shopLine)).toBe("Dự báo được tự điều chỉnh mức bán −30%.");
    expect(plain(splitFactorCards([card("shop", 0.1)]).shopLine)).toBe("Dự báo được điều chỉnh theo các yếu tố của cửa hàng +10%. Chưa áp dụng tự điều chỉnh mức bán.");
    expect(splitFactorCards([card("promotion", 0.3)]).shopLine).toBeNull();
    // Below half a percent the share is not shown as "−0%".
    expect(splitFactorCards([card("shop", -0.003)]).shopLine).toBe("Dự báo được điều chỉnh theo các yếu tố của cửa hàng, nhưng tổng số lượng dự kiến bán thay đổi không đáng kể (dưới 1%). Chưa áp dụng tự điều chỉnh mức bán.");
  });

  it("names the adjustments a product can have, phase by phase", () => {
    expect(adjustmentNames({ weekday: [1, 1, 1, 1, 1, 1, 1], promotion: 0.9, events: { shopping_day: { buildup: 1.6, after: 0.8 } }, overlaps: { shopping_day: { buildup: 1.37 } } }))
      .toEqual(["thứ trong tuần", "ngày khuyến mãi", "trước, trong và sau ngày hội mua sắm", "khuyến mãi trùng ngày hội mua sắm"]);
    expect(adjustmentNames(undefined)).toEqual([]);
  });

  it("says by how much the shop's history moved the forecast, or why it did not", () => {
    expect(plain(adjustView(forecast({ correction: { scale: 0.7, reason: "APPLIED", windows: 2, medianRatio: 0.6 } })).lead))
      .toBe("Tổng số lượng dự kiến bán trong 28 ngày tới được điều chỉnh giảm 30% so với dự báo gốc.");
    // Factors that apply to the product, none on the coming days: the forecast stays as it is.
    const waiting = adjustView(forecast({ adjustments: { events: { shopping_day: { buildup: 1.6 } } }, factorMultipliers: Array.from({ length: 28 }, () => 1) }));
    expect(plain(waiting.lead)).toBe("Dự báo 28 ngày tới được giữ nguyên, không có điều chỉnh nào được áp dụng trong kỳ này. Có 1 điều chỉnh đã đủ điều kiện sử dụng (trước và trong ngày hội mua sắm), nhưng không có ngày nào phù hợp để áp dụng trong 28 ngày tới.");
    expect(waiting.cards).toEqual([]);
    // The first line: forecast adjustment = the level correction + the shop's factors, each in use or not.
    expect(adjustView(forecast({ correction: { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1.1 } })).status).toEqual({ level: false, shop: [] });
    expect(adjustView(forecast(shopDetails)).status).toEqual({ level: true, shop: ["thứ trong tuần", "khuyến mãi", "dịp tặng quà"] });
    expect(adjustView(null).status).toBeNull();
    // Weekdays up and down that cancel out over the 28 days: the totals without and with them, and where each weekday's is.
    const weekday = [1.2, 1, 1, 1, 1, 1, 0.8];
    const multipliers = Array.from({ length: 28 }, (_, index) => weekday[(new Date(Date.UTC(2026, 11, 3 + index)).getUTCDay() + 6) % 7]);
    const flat = adjustView(forecast({ adjustments: { weekday }, factorMultipliers: multipliers }, multipliers.map((value) => 3 * value)), "cái");
    expect(flat.cards[0]).toMatchObject({ key: "shop", flat: true, points: [
      "Dự báo đã được điều chỉnh theo thói quen mua hàng vào từng thứ trong tuần.",
      "Có ngày được tăng, có ngày được giảm so với dự báo gốc, nên tổng dự báo 28 ngày tới không đổi: 84 cái trước và 84 cái sau khi điều chỉnh theo yếu tố này.",
      "Mức tăng, giảm của từng thứ xem ở bảng \"Điều chỉnh theo thứ trong tuần\" bên dưới.",
    ] });
    expect(adjustView(forecast({ selectionReason: "LOW_VOLUME" })).lead).toMatch(/^Mặt hàng này đang dùng cách dự báo đơn giản/);
    expect(adjustView(forecast({})).lead).toBe("Dự báo 28 ngày tới được giữ nguyên, không có điều chỉnh nào được áp dụng trong kỳ này.");
    expect(adjustView(null).lead).toBe("Chưa có dự báo nên chưa có điều chỉnh nào.");
  });

  it("counts the adjustments kept track of by where each stands", () => {
    const row = (state: FactorRow["state"]): FactorRow => ({ key: state, label: "", scope: "", state, text: "" });
    expect(plain(factorCountLine([row("IN_USE"), row("WAITING"), row("WAITING"), row("NOT_HELPFUL")])))
      .toBe("Hệ thống đang theo dõi 4 mục điều chỉnh: 1 đang dùng, 1 chưa dùng, 2 đang chờ dữ liệu.");
    expect(factorCountLine([])).toBeNull();
    const check: FactorRow = { ...row("WAITING"), key: "CHECK", waitingFor: "CHECK" };
    expect(plain(factorCountLine([row("IN_USE"), check, row("WAITING")])))
      .toBe("Hệ thống đang theo dõi 3 mục điều chỉnh: 1 đang dùng, 1 đang chờ kiểm chứng, 1 đang chờ dữ liệu.");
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
    expect(plain(totalsLine({ model: 16, served: 18, days: 28 }, "cái"))).toBe("Dự báo gốc 28 ngày tới: 16 cái. Sau điều chỉnh: 18 cái. Chênh lệch: +2 cái (+13%).");
    expect(adjustTotals(forecast({}))).toBeNull();
  });

  it("tells for each adjustment in use whether it moves the next 28 days", () => {
    const applied = appliedDays(forecast(shopDetails));
    expect(applied).toMatchObject({
      LEVEL: "Cả 28 ngày", WEEKDAY: "Cả 28 ngày", PROMOTION: "2 ngày: 05–06/12", "EVENT-gift-BUILDUP": "13 ngày: 15–27/12",
    });
    // Nothing planned for the event's after-phase factor in the window: in use, but it changes nothing now.
    const after = appliedDays(forecast({ ...shopDetails, adjustments: { events: { gift: { after: 0.8 } } }, events: [{ id: "christmas", date: "2027-01-20", daysFromOrigin: 49 }] }));
    expect(after?.["EVENT-gift-AFTER"]).toBe("Không có ngày phù hợp trong kỳ này");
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
    expect(weekSources(weeks[0])).toEqual([]);
    expect(weekSources(weeks[1])).toEqual(["Yếu tố của cửa hàng"]);
    // 26 = 20 × 1,2 × 1,083: the level part and the shop's factors are told apart.
    expect(weekSources(weeks[2])).toEqual(["Tự điều chỉnh mức bán ×1,2", "Yếu tố của cửa hàng +8%"]);
    expect([0, 1, 2].map((index) => weekMark(weeks, index))).toEqual([null, "Bắt đầu điều chỉnh", "Bắt đầu tự điều chỉnh mức bán"]);
    expect(adjustWeeksLead(weeks).map(plain)).toEqual([
      "Trong các tuần được kiểm tra, dự báo bắt đầu được điều chỉnh từ tuần 19–25/11.",
      "Trên 2 tuần có điều chỉnh, dự báo gốc lệch 22% so với số bán, sau điều chỉnh lệch 4%: sát thực tế hơn.",
    ]);
    expect(adjustWeeksLead(adjustWeeks(forecast({ backtest: { count: 1, model: { wape: 0.3 }, mean28: null, weeks: [week("2026-11-25", 20, 20, 18)] } } as Partial<Details>))).map(plain))
      .toEqual(["Không có điều chỉnh nào được áp dụng trong các tuần được kiểm tra."]);
    // Adjusted once, then left alone: not "from week X on".
    expect(adjustWeeksLead(adjustWeeks(forecast({ backtest: { count: 3, model: { wape: 0.3 }, mean28: null, weeks: [week("2026-11-11", 20, 20, 15), week("2026-11-18", 20, 23, 25), week("2026-11-25", 20, 20, 21)] } } as Partial<Details>))).map(plain)[0])
      .toBe("Trong các tuần được kiểm tra, dự báo bắt đầu được điều chỉnh từ tuần 19–25/11. Từ đó, 1/2 tuần có điều chỉnh; các tuần còn lại giữ dự báo gốc.");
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
    const week = { from: "2026-12-11", to: "2026-12-17", days: 7, actual: 7, base: 2.9, served: 3.5, scale: 1.2, shop: 0.01, adjusted: true, decision: null };
    expect([weekChangeText(week), weekSources(week)]).toEqual(["+21%", ["Tự điều chỉnh mức bán ×1,2", "Yếu tố của cửa hàng +1%"]]);
    expect([weekChangeText({ ...week, shop: 0 }), weekSources({ ...week, shop: 0 })]).toEqual(["+21%", ["Tự điều chỉnh mức bán ×1,2"]]);
    expect(weekSources({ ...week, scale: null, shop: null })).toEqual(["Chưa rõ nguồn điều chỉnh"]);
    expect([weekChangeText({ ...week, adjusted: false }), weekSources({ ...week, adjusted: false })]).toEqual(["Không chỉnh", []]);
  });

  it("marks where the adjusting started or stopped, never calling the first week checked its start", () => {
    const base = { from: "", to: "", days: 7, actual: 5, base: 3, served: 3, scale: 1, shop: 0, adjusted: false, decision: null };
    const level = { ...base, served: 2.1, scale: 0.7, adjusted: true };
    expect(weekMark([level, level], 0)).toBe("Đã điều chỉnh từ trước");
    expect(weekMark([level, base], 1)).toBe("Dừng tự điều chỉnh mức bán");
    expect(weekMark([{ ...base, scale: null }, { ...level, scale: null }], 1)).toBe("Bắt đầu điều chỉnh");
    expect(weekMark([level, level], 1)).toBeNull();
    expect(adjustWeeksLead([level, level]).map(plain)[0]).toBe("Mặt hàng này đã được tự điều chỉnh mức bán từ trước khoảng thời gian kiểm tra.");
    const shop = { ...base, served: 3.3, shop: 0.1, adjusted: true, from: "2026-11-27", to: "2026-12-03" };
    expect(adjustWeeksLead([shop]).map(plain)[0]).toBe("Dự báo đã được điều chỉnh từ trước tuần 27/11 – 03/12. Căn cứ điều chỉnh nằm ở các tuần trước đó.");
  });

  it("tells a week's basis: its level decision, where the rest came from, and the earlier weeks it read", () => {
    const decision = { asOf: "2026-11-26", scale: 0.7, reason: "APPLIED" as const, windows: 2, medianRatio: 0.6, recent: 2, noise: null,
      weeks: [{ from: "2026-11-20", to: "2026-11-26", days: 5, actual: 3, predicted: 5 }, { from: "2026-11-13", to: "2026-11-19", days: 6, actual: 3, predicted: 5 }] };
    const week = { from: "2026-11-27", to: "2026-12-03", days: 7, actual: 2, base: 3, served: 2.1, scale: 0.7, shop: 0, adjusted: true, decision };
    expect(weekBasisLines(week)).toEqual(["Số bán trong các tuần trước liên tục thấp hơn dự báo và đạt đủ điều kiện để điều chỉnh. Dự báo tuần này được giảm 30% (×0,7) theo mức bán của mặt hàng."]);
    const notYet = { ...decision, scale: 1, reason: "INCONSISTENT" as const };
    expect(weekBasisLines({ ...week, scale: 1, shop: 0.09, served: 3.3, decision: notYet })).toEqual([
      "Các tuần gần nhất chưa cùng bán cao hơn hoặc cùng bán thấp hơn dự báo trên 10%, nên chưa tự điều chỉnh mức bán.",
      "Tuần này không áp dụng tự điều chỉnh mức bán. Phần thay đổi so với dự báo gốc đến từ các yếu tố của cửa hàng.",
    ]);
    expect(weekBasisLines({ ...week, scale: 1, served: 3, adjusted: false, decision: notYet })[1])
      .toBe("Tuần này không áp dụng tự điều chỉnh mức bán hay điều chỉnh theo các yếu tố của cửa hàng.");
    expect(decisionCorrection(decision)?.windows).toBe(2);
    // An older analysis carried the decision alone: no basis to open.
    expect(decisionCorrection({ asOf: "2026-11-26", scale: 1, reason: "INCONSISTENT" })).toBeNull();
    expect([soldAgainstText(1.6), soldAgainstText(0.6), soldAgainstText(1), soldAgainstText(null)]).toEqual(["160% — Cao hơn 60%", "60% — Thấp hơn 40%", "100% — Bằng dự báo", "—"]);
  });

  it("puts weekdays side by side with the same factor together, and only for the model's forecast", () => {
    expect(weekdayGroups([1.09, 1.09, 1.09, 1, 0.9, 1.2, 1.2])).toEqual([
      { label: "Thứ Hai – Thứ Tư", value: 1.09, text: "Tăng 9%" },
      { label: "Thứ Năm", value: 1, text: "Không đổi" },
      { label: "Thứ Sáu", value: 0.9, text: "Giảm 10%" },
      { label: "Thứ Bảy – Chủ Nhật", value: 1.2, text: "Tăng 20%" },
    ]);
    expect(weekdayGroups([1, 1, 1, 1, 1, 1, 1])).toEqual([]);
    expect(weekdayGroups(undefined)).toEqual([]);
    const adjustments = { weekday: [1.1, 1, 1, 1, 1, 1, 1] } as Details["adjustments"];
    expect(appliedWeekdays(forecast({ adjustments }))).toHaveLength(2);
    expect(appliedWeekdays(forecast({ adjustments, selectionReason: "FEW_CLEAN_DAYS" } as Partial<Details>))).toEqual([]);
    // As the service rescaled them for this product, each weekday's mean over the 28 days (03/12/2026 is a Thursday).
    const rescaled = Array.from({ length: 28 }, (_, index) => [1.04, 1.04, 1.04, 0.92, 0.98, 0.98, 1][index % 7]);
    expect(appliedWeekdays(forecast({ adjustments: { weekday: [1.1, 1, 1, 1, 1, 1, 1] }, weekdayMultipliers: rescaled } as Partial<Details>)).map((group) => [group.label, group.text]))
      .toEqual([["Thứ Hai – Thứ Ba", "Giảm 2%"], ["Thứ Tư", "Không đổi"], ["Thứ Năm – Thứ Bảy", "Tăng 4%"], ["Chủ Nhật", "Giảm 8%"]]);
    expect([dayTone(1.05), dayTone(1.04), dayTone(0.96), dayTone(0.95)]).toEqual(["up", "flat", "flat", "down"]);
  });

  it("counts and groups the factors kept track of, and names the ones in use that move a day", () => {
    const row = (key: string, state: FactorRow["state"], label = key): FactorRow => ({ key, label, scope: "", state, text: "" });
    const rows = [
      row("LEVEL", "NOT_HELPFUL"), row("WEEKDAY", "IN_USE", "Thứ trong tuần"), row("MONTH_CYCLE", "WAITING"),
      row("PROMOTION", "IN_USE", "Khuyến mãi"), { ...row("EVENT-TET", "WAITING"), waitingFor: "CHECK" as const }, row("INTERVAL-7", "IN_USE"),
    ];
    expect(stateCounts(rows).map((entry) => [entry.label, entry.count])).toEqual([["Đang dùng", 3], ["Chưa dùng", 1], ["Đang chờ kiểm chứng", 1], ["Đang chờ dữ liệu", 1]]);
    expect(factorGroups(rows).map((group) => [group.title, group.summary])).toEqual([
      ["Tự điều chỉnh mức bán", "Chưa dùng"],
      ["Đặc điểm theo chu kỳ", "1 đang dùng · 1 đang chờ dữ liệu"],
      ["Khuyến mãi", "Đang dùng"],
      ["Dịp lễ", "Đang chờ kiểm chứng"],
      ["Khoảng dự báo", "Đang dùng"],
    ]);
    expect(inUseLine(rows, { WEEKDAY: "28 ngày", PROMOTION: NO_DAYS }))
      .toBe("Trong 2 điều chỉnh đang dùng, chỉ có 1 điều chỉnh áp dụng vào kỳ dự báo 28 ngày tới: thứ trong tuần.");
    expect(inUseLine(rows, { WEEKDAY: "28 ngày", PROMOTION: "05/12" }))
      .toBe("Cả 2 điều chỉnh đang dùng đều áp dụng vào kỳ dự báo 28 ngày tới: thứ trong tuần, khuyến mãi.");
    expect(inUseLine(rows, {})).toBe("Trong 2 điều chỉnh đang dùng, không có điều chỉnh nào áp dụng vào kỳ dự báo 28 ngày tới.");
    expect(inUseLine(rows, null)).toBeNull();
  });
});
