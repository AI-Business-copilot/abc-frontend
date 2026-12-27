import { describe, expect, it } from "vitest";

import type { ForecastDetail } from "@/api/ai-insights";
import { AFTER_NOTE, NO_ADJUSTMENT_TEXT, traitAdjustments, adjustCaution, adjustmentNames, adjustOverview, adjustWeeks, adjustWeeksLead, appliedDays, appliedWeekdays, calendarSources, dayBreakdowns, dayChange, dayNote, shopResultExplain, dayTone, weekdayGroups, appliedText, factorCountLine, factorGroups, NO_FORECAST_TEXT, OTHER_METHOD_TEXT, purposeGroups, stateCounts, weekBasisLines, weekChangeText, weekMark, weekSources, soldAgainstText, decisionCorrection, weekGapText, weekSpan, weeksCheck, weeksInOneYear } from "@/pages/ai-insights/today/adjust-summary";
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
  it("names the adjustments a product can have, phase by phase", () => {
    expect(adjustmentNames({ weekday: [1, 1, 1, 1, 1, 1, 1], promotion: 0.9, events: { shopping_day: { buildup: 1.6, after: 0.8 } }, overlaps: { shopping_day: { buildup: 1.37 } } }))
      .toEqual(["thứ trong tuần", "ngày khuyến mãi", "trước, trong và sau ngày hội mua sắm", "khuyến mãi trùng ngày hội mua sắm"]);
    expect(adjustmentNames(undefined)).toEqual([]);
  });

  it("lays out layer 1 alike for every product: the 28 days before and after, then the level correction and the shop's factors", () => {
    // The level corrected down 30%, nothing of the shop's: both cards are there, the second one not in use.
    const level = adjustOverview(forecast({ correction: { scale: 0.7, reason: "APPLIED", windows: 4, medianRatio: 0.6, recent: 3 } }, Array(28).fill(2.1)), "cái")!;
    expect(level.totals).toMatchObject({ change: "Giảm 25,2 cái (30%)" });
    expect(level.totals!.model).toBeCloseTo(84);
    expect(level.level).toEqual({ on: true, result: "Giảm 30%", text: "Trong 3 tuần đối chiếu gần nhất, số bán ở những ngày thường đều thấp hơn dự báo gốc, nên hệ thống giảm mức dự báo của mặt hàng." });
    expect(level.totals).toMatchObject({ period: "03–30/12", afterLevel: null });
    expect(level.shop).toMatchObject({ on: false, items: [], text: "Không có yếu tố nào của cửa hàng được áp dụng trong kỳ dự báo này." });
    // Each reason the level is not corrected, short: the status already says it is not.
    const reason = (correction: Partial<NonNullable<Details["correction"]>>) => adjustOverview(forecast({ correction: { scale: 1, windows: 1, medianRatio: 1, ...correction } as NonNullable<Details["correction"]> }), "cái")!.level;
    expect(reason({ reason: "INCONSISTENT" })).toEqual({ on: false, result: null, text: "Các tuần đối chiếu gần nhất chưa cùng bán cao hơn hoặc cùng bán thấp hơn dự báo trên 10%." });
    expect(reason({ reason: "NOT_ENOUGH_WINDOWS" }).text).toBe("Chưa có đủ 2 tuần hợp lệ để đối chiếu số bán với dự báo.");
    expect(reason({ reason: "NOT_ENOUGH_WINDOWS", modelSince: "2026-11-20" }).text).toBe("Mô hình dự báo vừa được cập nhật. Cần ít nhất 2 tuần đối chiếu theo phiên bản mới.");
    expect(reason({ reason: "WITHIN_NOISE" }).text).toBe("Mức lệch chung vẫn nằm trong mức dao động thường gặp của số bán.");
    expect(reason({ reason: "SMALL_DEVIATION" }).text).toBe("Mức cần điều chỉnh dưới 5%, nên hệ thống chưa thay đổi mức dự báo.");
    // No comparison at all: said, not left blank.
    expect(adjustOverview(forecast({}), "cái")!.level).toEqual({ on: false, result: null, text: "Chưa có số liệu đối chiếu để xác định mức điều chỉnh phù hợp." });
    // Nothing adjusted at all: the forecast is kept as the model gave it.
    expect(adjustOverview(forecast({}), "cái")!.totals?.change).toBe("Giữ nguyên dự báo gốc");
    // Weekdays that only share the weeks out: the total does not change, the weekday is listed with its days.
    const weekday = [1.2, 1, 1, 1, 1, 1, 0.8];
    const shared = Array.from({ length: 28 }, (_, index) => weekday[(new Date(Date.UTC(2026, 11, 3 + index)).getUTCDay() + 6) % 7]);
    const flat = adjustOverview(forecast({ adjustments: { weekday }, factorMultipliers: shared }, shared.map((value) => 3 * value)), "cái")!;
    expect(flat.totals?.change).toBe("Tổng không đổi");
    expect(shopResultExplain(flat.shop, "cái")).toMatchObject({
      what: "Khi chỉ tính các yếu tố của cửa hàng, tổng dự báo 28 ngày tới là 84 cái trước và 84 cái sau điều chỉnh.",
      use: "Tổng không đổi: ngày được tăng bù đúng ngày được giảm, các yếu tố chỉ chia lại số bán giữa các ngày.",
    });
    const nearly = { ...flat.shop, result: "Thay đổi dưới 1%", sums: { with: 13.12, without: 13.1 } };
    expect(shopResultExplain(nearly, "cái")?.what).toBe("Khi chỉ tính các yếu tố của cửa hàng, tổng dự báo 28 ngày tới là 13,1 cái trước và 13,12 cái sau điều chỉnh (chênh lệch +0,02 cái, +0,2%).");
    expect(shopResultExplain(nearly, "cái")?.use).toMatch(/^Thay đổi dưới 1%: các yếu tố làm tổng thay đổi dưới 1%/);
    expect(flat.shop).toMatchObject({ on: true, result: "Tổng không đổi", text: null, idle: [], unknown: [], items: [
      // Only the weekdays it moves are counted: Saturdays and Sundays here.
      { key: "WEEKDAY", label: "Thứ trong tuần", days: "8 ngày (06–07/12, 13–14/12, 20–21/12, 27–28/12)", note: "Phân bổ lại số bán giữa các thứ, không làm thay đổi tổng dự báo của mỗi tuần." },
    ] });
    // A factor in use with no day in the window is said apart; with none in use, the card says so.
    const waiting = adjustOverview(forecast({ adjustments: { events: { shopping_day: { buildup: 1.6 } } }, factorMultipliers: Array(28).fill(1) }), "cái")!;
    expect(waiting.shop).toMatchObject({ on: false, items: [], unknown: [], text: "Không có ngày phù hợp để áp dụng các điều chỉnh của cửa hàng trong kỳ dự báo này.",
      idle: [{ key: "EVENT-shopping_day-BUILDUP", label: "Ngày hội mua sắm — trước và trong dịp", days: "Không có ngày phù hợp", note: null }] });
    // Days that cannot be told are not "no day": without the daily multipliers a promotion factor is unknown.
    const unknown = adjustOverview(forecast({ adjustments: { promotion: 0.85 } }), "cái")!;
    expect(unknown.shop).toMatchObject({ on: false, idle: [], text: "Chưa xác định được ngày áp dụng của điều chỉnh này trong kỳ dự báo.", unknown: [{ key: "PROMOTION", label: "Khuyến mãi", days: "Chưa xác định" }] });
    // Both kinds: the steps between are told, each exact.
    const both = adjustOverview(forecast({ adjustments: { weekday }, factorMultipliers: shared, correction: { scale: 0.7, reason: "APPLIED", windows: 4, medianRatio: 0.6, recent: 3 } }, shared.map((value) => 3 * 0.7 * value)), "cái")!;
    expect(both.totals!.change).toBe("Giảm 25,2 cái (30%)");
    expect(both.totals!.afterLevel).toBeCloseTo(58.8);
    // A base of nothing: no share, the units alone.
    expect(adjustOverview(forecast({ correction: { scale: 0.7, reason: "APPLIED", windows: 4, medianRatio: 0.6 } }, Array(28).fill(0)), "cái")!.totals!.change).toBe("Tổng không đổi");
    expect(adjustOverview(forecast({ selectionReason: "LOW_VOLUME" }), "cái")!.shop.text).toBe("Mặt hàng đang được dự báo theo mức bán gần đây, chưa áp dụng điều chỉnh theo các yếu tố của cửa hàng.");
    expect(adjustOverview(null, "cái")).toBeNull();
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

  it("lists the shop's factors that move the next 28 days, with their days, and what they did together", () => {
    const daily = multipliers.map((value) => 2 * 1.2 * value);
    const overview = adjustOverview(forecast(shopDetails, daily), "cái")!;
    expect(overview.totals!.model).toBeCloseTo(56);
    expect(overview.shop.items.map((item) => `${item.label} · ${item.days}`)).toEqual([
      "Thứ trong tuần · 28 ngày", "Dịp tặng quà · 13 ngày (15–27/12)", "Khuyến mãi · 2 ngày (05–06/12)",
    ]);
    expect(overview.shop.result).toMatch(/^Tăng \d+%$/);
    expect(overview.level.result).toBe("Tăng 20%");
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
    expect(adjustWeeksLead(weeks).map(plain)).toEqual(["Trong các tuần được kiểm tra, dự báo bắt đầu được điều chỉnh từ tuần 19–25/11."]);
    // Whether that came closer is the weekly check's, above the table.
    expect(weeksCheck(weeks)).toMatchObject({ title: "Kiểm tra trên 2 tuần có thay đổi tổng dự báo (trong số 3 tuần được kiểm tra)", before: 22, after: 4 });
    expect(adjustWeeksLead(adjustWeeks(forecast({ backtest: { count: 1, model: { wape: 0.3 }, mean28: null, weeks: [week("2026-11-25", 20, 20, 18)] } } as Partial<Details>)))).toEqual([]);
    // Adjusted once, then left alone: not "from week X on".
    expect(adjustWeeksLead(adjustWeeks(forecast({ backtest: { count: 3, model: { wape: 0.3 }, mean28: null, weeks: [week("2026-11-11", 20, 20, 15), week("2026-11-18", 20, 23, 25), week("2026-11-25", 20, 20, 21)] } } as Partial<Details>))).map(plain)[0])
      .toBe("Trong các tuần được kiểm tra, dự báo bắt đầu được điều chỉnh từ tuần 19–25/11. Từ đó, 1/2 tuần có tổng dự báo thay đổi từ 1% trở lên.");
    // A model week whose total held may still have been moved day by day: only the total is said to have held.
    const held = adjustWeeks(forecast({ backtest: { count: 1, model: { wape: 0.3 }, mean28: null, weeks: [week("2026-11-25", 20, 20, 18)] },
      correction: { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1, past: [{ asOf: "2026-11-25", scale: 1, reason: "INCONSISTENT" }] } } as Partial<Details>))[0];
    expect(weekChangeText(held)).toBe("Tổng không đổi");
    expect(weekBasisLines(held)[1]).toBe("Tuần này không áp dụng tự điều chỉnh mức bán. Tổng dự báo của tuần không thay đổi sau điều chỉnh.");
    expect(weekChangeText({ ...held, byModel: false })).toBe("Không chỉnh");
    // A total moved by 0,5%: left out of the check (under 1%), but not called unchanged.
    const slight = { ...held, base: 20, served: 20.1 };
    expect(slight.adjusted).toBe(false);
    expect(weekChangeText(slight)).toBe("Thay đổi dưới 1%");
    expect(weekBasisLines(slight)[1]).toBe("Tuần này không áp dụng tự điều chỉnh mức bán. Tổng dự báo của tuần thay đổi dưới 1%.");
    expect(weeksCheck([slight]).text).toBe("Tổng dự báo theo tuần không thay đổi sau điều chỉnh.");
    expect(weekBasisLines({ ...held, byModel: false })[1]).toBe("Tuần này không áp dụng tự điều chỉnh mức bán hay điều chỉnh theo các yếu tố của cửa hàng.");
    // Older forecasts without the served forecast on every week: no table.
    expect(adjustWeeks(forecast({ backtest: { count: 1, model: { wape: 0.3 }, mean28: null, weeks: [{ ...week("2026-11-25", 20, 20, 18), served: undefined }] } } as Partial<Details>))).toEqual([]);
  });
});

describe("the checked weeks, short", () => {
  it("notes in layer 1 when the checked weeks say the adjustments took the forecast further from what sold", () => {
    const week = (served: number, base: number, actual: number) => ({ from: "2026-12-20", to: "2026-12-26", days: 7, actual, base, served, scale: 0.7, shop: 0, adjusted: served !== base, byModel: false, decision: null });
    expect(adjustCaution([week(5.5, 7.9, 16), week(3.6, 5.2, 11)])).toBe("Trong 2 tuần được kiểm tra, tỷ lệ sai số tăng từ 51% lên 66% sau điều chỉnh.");
    expect(adjustCaution([week(5.5, 7.9, 16), week(5.2, 5.2, 11)])).toBe("Tính chung 1 tuần có điều chỉnh (trong số 2 tuần được kiểm tra), tỷ lệ sai số tăng từ 51% lên 66% sau điều chỉnh.");
    // Closer after adjusting, or the same once rounded: no note.
    expect(adjustCaution([week(9, 7.9, 10)])).toBeNull();
    expect(adjustCaution([])).toBeNull();
  });

  it("sums up the weekly check: error shares before and after, the verdict, and the side of the sales", () => {
    const week = (served: number, base: number, actual: number, more: object = {}) => ({ from: "2026-12-20", to: "2026-12-26", days: 7, actual, base, served, scale: served === base ? 1 : 0.7, shop: 0, adjusted: served !== base, byModel: true, decision: null, ...more });
    // Every week adjusted: "có điều chỉnh"; further from what sold, and on the low side.
    expect(weeksCheck([week(5.5, 7.9, 16), week(3.6, 5.2, 11)])).toEqual({
      title: "Kiểm tra trên 2 tuần có điều chỉnh", text: null, before: 51, after: 66,
      verdict: "Dự báo lệch nhiều hơn sau điều chỉnh.", change: "Tỷ lệ sai số tăng 15 điểm phần trăm khi tính chung các tuần có điều chỉnh.",
      single: null, side: { base: "Thấp hơn 51%", served: "Thấp hơn 66%" },
    });
    // One week of two changed its total, by the model: another may have been adjusted day by day only, so only the total is claimed.
    expect(weeksCheck([week(12, 10, 13), week(10, 10, 9)])).toEqual({
      title: "Kiểm tra trên 1 tuần có thay đổi tổng dự báo (trong số 2 tuần được kiểm tra)", text: null, before: 23, after: 8,
      verdict: "Dự báo sát thực tế hơn sau điều chỉnh.", change: "Tỷ lệ sai số giảm 15 điểm phần trăm trong tuần có thay đổi tổng dự báo.",
      single: "Kết quả mới phản ánh một tuần có thay đổi tổng dự báo, chưa đủ để đánh giá hiệu quả lâu dài.",
      side: { base: "Thấp hơn 23%", served: "Thấp hơn 8%" },
    });
    // The recent average is never moved day by day: the unchanged week had no adjustment.
    expect(weeksCheck([week(12, 10, 13, { byModel: false }), week(10, 10, 9, { byModel: false })]).title).toBe("Kiểm tra trên 1 tuần có điều chỉnh (trong số 2 tuần được kiểm tra)");
    // Different shares that round alike are "almost" the same; truly equal ones are the same.
    expect(weeksCheck([week(110.4, 90, 100)])).toMatchObject({ before: 10, after: 10, verdict: "Sai số gần như không đổi sau điều chỉnh.", change: null, side: { base: "Thấp hơn 10%", served: "Cao hơn 10%" } });
    expect(weeksCheck([week(12, 8, 10)])).toMatchObject({ before: 20, after: 20, verdict: "Sai số không đổi sau điều chỉnh.", change: null });
    expect(weeksCheck([week(10.2, 9.8, 10)]).side).toEqual({ base: "Gần bằng (lệch dưới 5%)", served: "Gần bằng (lệch dưới 5%)" });
    // Nothing sold on the adjusted weeks: no share is made up.
    expect(weeksCheck([week(3, 4, 0), week(5, 5, 6)])).toMatchObject({ before: null, after: null, text: "Chưa tính được tỷ lệ sai số vì các tuần có điều chỉnh không có số bán." });
    // No total changed: with the model the days may still have been moved; with the recent average and no level, nothing was.
    expect(weeksCheck([week(5, 5, 6), week(4, 4, 3)])).toMatchObject({ title: null, before: null, text: "Tổng dự báo theo tuần không thay đổi sau điều chỉnh." });
    expect(weeksCheck([week(5, 5, 6, { byModel: false }), week(4, 4, 3, { byModel: false })]).text).toBe("Không có điều chỉnh nào được áp dụng trong các tuần được kiểm tra.");
    expect(weeksCheck([week(5, 5, 6, { byModel: false, scale: null })]).text).toBe("Tổng dự báo theo tuần không thay đổi sau điều chỉnh.");
    expect(weeksCheck([]).title).toBeNull();
    // The caution in layer 1 reads the same weeks and names them alike.
    expect(adjustCaution([week(5.5, 7.9, 16), week(5.2, 5.2, 11)])).toBe("Tính chung 1 tuần có thay đổi tổng dự báo (trong số 2 tuần được kiểm tra), tỷ lệ sai số tăng từ 51% lên 66% sau điều chỉnh.");
  });

  it("drops the year when the weeks share one, and the month when a week does", () => {
    expect(weekSpan("2026-12-18", "2026-12-24")).toBe("18–24/12");
    expect(weekSpan("2026-11-27", "2026-12-03")).toBe("27/11–03/12");
    expect(weekSpan("2026-12-28", "2027-01-03", true)).toBe("28/12/2026–03/01/2027");
    expect(weeksInOneYear([{ from: "2026-12-18", to: "2026-12-24" }])).toBe(true);
    expect(weeksInOneYear([{ from: "2026-12-28", to: "2027-01-03" }])).toBe(false);
  });

  it("says how each forecast stood against what sold, and what the adjustments changed all together", () => {
    expect([weekGapText(2.1, 2), weekGapText(2.9, 7), weekGapText(2, 2), weekGapText(3, 0)]).toEqual(["Cao hơn 5%", "Thấp hơn 59%", "Sát thực tế", "—"]);
    const week = { from: "2026-12-11", to: "2026-12-17", days: 7, actual: 7, base: 2.9, served: 3.5, scale: 1.2, shop: 0.01, adjusted: true, byModel: false, decision: null };
    expect([weekChangeText(week), weekSources(week)]).toEqual(["+21%", ["Tự điều chỉnh mức bán ×1,2", "Yếu tố của cửa hàng +1%"]]);
    expect([weekChangeText({ ...week, shop: 0 }), weekSources({ ...week, shop: 0 })]).toEqual(["+21%", ["Tự điều chỉnh mức bán ×1,2"]]);
    expect(weekSources({ ...week, scale: null, shop: null })).toEqual(["Chưa rõ nguồn điều chỉnh"]);
    expect([weekChangeText({ ...week, adjusted: false, served: 2.9 }), weekSources({ ...week, adjusted: false, served: 2.9 })]).toEqual(["Không chỉnh", []]);
  });

  it("marks where the adjusting started or stopped, never calling the first week checked its start", () => {
    const base = { from: "", to: "", days: 7, actual: 5, base: 3, served: 3, scale: 1, shop: 0, adjusted: false, byModel: false, decision: null };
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
    const week = { from: "2026-11-27", to: "2026-12-03", days: 7, actual: 2, base: 3, served: 2.1, scale: 0.7, shop: 0, adjusted: true, byModel: false, decision };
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

  it("counts and groups the factors kept track of, by purpose", () => {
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
    // The two purposes: the forecast's quantity, and only the range around it.
    expect(purposeGroups(rows, true).map((group) => group.title)).toEqual(["Khoảng dự báo"]);
    expect(purposeGroups(rows, false).map((group) => group.title)).not.toContain("Khoảng dự báo");
  });

  it("says whether each tracked adjustment applies in this forecast, from the forecast alone", () => {
    const row = (key: string, state: FactorRow["state"] = "IN_USE"): FactorRow => ({ key, label: key, scope: "", state, text: "" });
    const model = forecast({ adjustments: { weekday: [1.1, 1.1, 1.1, 1.1, 1.1, 1.1, 0.6], promotion: 0.9 }, correction: { scale: 0.8, reason: "APPLIED", windows: 3, medianRatio: 0.8 } });
    expect(appliedText(row("WEEKDAY"), null)).toBe(NO_FORECAST_TEXT);
    expect(appliedText(row("WEEKDAY", "NOT_HELPFUL"), model)).toBe("Không áp dụng");
    expect(appliedText(row("LEVEL"), model)).toBe("Cả 28 ngày");
    expect(appliedText(row("WEEKDAY"), model)).toBe("Cả 28 ngày");
    // No daily multipliers: the promotion days cannot be told apart.
    expect(appliedText(row("PROMOTION"), model)).toBe("Chưa xác định ngày áp dụng");
    // In use, but nothing in this forecast says it was sent.
    expect(appliedText(row("EVENT-tet-BUILDUP"), model)).toBe("Chưa xác định");
    // Weekend only, the other days left alone.
    expect(appliedText(row("WEEKDAY"), forecast({ adjustments: { weekday: [1, 1, 1, 1, 1, 1.2, 1] } }))).toBe("4 ngày (05/12, 12/12, 19/12, 26/12)");
    // The recent average: the level still applies, the shop's factors do not.
    const average = forecast({ selectionReason: "LOW_VOLUME", correction: { scale: 0.8, reason: "APPLIED", windows: 3, medianRatio: 0.8 } });
    expect(appliedText(row("LEVEL"), average)).toBe("Cả 28 ngày");
    expect(appliedText(row("WEEKDAY"), average)).toBe(OTHER_METHOD_TEXT);
    expect(appliedText(row("INTERVAL-ORDINARY"), average)).toBe(OTHER_METHOD_TEXT);
    // The range: applied only when the forecast kept the service's range, for the kind of week it was calibrated for.
    expect(appliedText(row("INTERVAL-ORDINARY"), model)).toBe("Chưa xác định");
    const band = { p05: 0, p10: 1, p25: 1.5, p50: 2, p75: 2.5, p90: 3, p95: 4 };
    const wider = { ...band, p10: 0.8, p90: 3.3 };
    const ranged = forecast({ quantiles: { d7: wider, d14: wider, d28: wider }, serviceQuantiles: { d7: band, d14: band, d28: band }, intervalStrata: { d7: "ORDINARY", d14: "ORDINARY", d28: "ORDINARY" } });
    expect(appliedText(row("INTERVAL-ORDINARY"), ranged)).toBe("Đã điều chỉnh khoảng có thể bán");
    expect(appliedText(row("INTERVAL-SPECIAL"), ranged)).toBe("Không áp dụng trong kỳ này");
    // Both kinds of week in one forecast, only the ordinary weeks calibrated: the 28 days are of the special kind, yet their
    // range is the service's own; skipped or applied without a change, the forecast cannot say which.
    const mixed = forecast({ quantiles: { d7: wider, d14: wider, d28: band }, serviceQuantiles: { d7: band, d14: band, d28: band }, intervalStrata: { d7: "ORDINARY", d14: "ORDINARY", d28: "SPECIAL" } });
    expect(appliedText(row("INTERVAL-ORDINARY"), mixed)).toBe("Đã điều chỉnh khoảng có thể bán");
    expect(appliedText(row("INTERVAL-SPECIAL"), mixed)).toBe("Khoảng không thay đổi trong kỳ này");
    // The kinds of week recorded, but no range to compare with.
    expect(appliedText(row("INTERVAL-ORDINARY"), forecast({ serviceQuantiles: { d7: band, d14: band, d28: band }, intervalStrata: { d7: "ORDINARY", d14: "ORDINARY", d28: "ORDINARY" } }))).toBe("Chưa xác định");
  });

  it("takes each day of the calendar apart, factor by factor, so the parts meet the day's total", () => {
    // From 26/12/2026 (a Saturday): New Year is no factor group; Christmas' after-phase (gift) runs to 03/01.
    const weekday = [0.95, 1.08, 1.08, 1, 0.97, 1.02, 1.02];
    const month = [0.98, 1, 1.01];
    const days = Array.from({ length: 28 }, (_, index) => new Date(Date.UTC(2026, 11, 26 + index)).toISOString().slice(0, 10));
    const phaseOf = (day: string) => { const date = Number(day.slice(8, 10)); return date <= 10 ? 0 : date <= 20 ? 1 : 2; };
    const plain = days.map((day) => weekday[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7] * month[phaseOf(day)]);
    const multipliers = plain.map((value, index) => (index >= 1 && index <= 7 ? value * 0.8 : index === 8 ? value * 1.2 : value)); // 27/12–02/01 after Christmas, 03/01 a promotion
    const detail = { ...forecast({ adjustments: { weekday, month_cycle: month, promotion: 1.2, events: { gift: { after: 0.8 } } }, factorMultipliers: multipliers,
      events: [{ id: "christmas", date: "2026-12-24", daysFromOrigin: -1 }] } as Partial<Details>, multipliers.map((value) => 2 * value)), asOf: "2026-12-25" };
    const breakdown = dayBreakdowns(detail, { christmas: "Đêm Giáng sinh" });
    expect(breakdown).toHaveLength(28);
    const sunday = breakdown[1];
    expect(sunday.parts.map((part) => [part.label, part.sub, part.value])).toEqual([
      ["Thứ trong tuần", "Chủ Nhật", 1.02], ["Chu kỳ tháng", "Ngày 21 đến cuối tháng", 1.01], ["Dịp tặng quà — Sau dịp", "Đêm Giáng sinh", 0.8],
    ]);
    expect(sunday.tag).toBe("Lễ");
    expect(dayChange(sunday.total)).toBe("−18%");
    // The day's forecast step by step ends on the forecast as served, as sent, never worked back from rounded parts.
    expect(sunday).toMatchObject({ scale: 1, served: 2 * multipliers[1] });
    expect(sunday.base).toBeCloseTo(2);
    // The factors on their own lines say why: no line above them unless nothing moved the day or it cancels out.
    expect(dayNote(sunday)).toBeNull();
    // The quantities leave the level correction out: 2 a day before the shop's factors.
    expect(sunday.base).toBeCloseTo(2);
    const promoted = breakdown[8];
    expect(promoted.tag).toBe("KM");
    expect(promoted.parts.map((part) => part.key)).toEqual(["weekday", "month", "promotion"]);
    expect(breakdown[11].tag).toBeNull();
    // Above the calendar: the factors of every day once, then those of some days with their days, and the marks in use.
    const sources = calendarSources(breakdown)!;
    expect(sources.lead).toBe("Áp dụng hằng ngày: Thứ trong tuần, Chu kỳ tháng. Áp dụng thêm: Dịp tặng quà (27/12 – 02/01), Khuyến mãi (03/01).");
    expect(sources.marks).toEqual(["KM: Khuyến mãi", "Lễ: Dịp lễ"]);
    expect(sources.combined).toBe(true);
    const weekdayOnly = breakdown.map((day) => ({ ...day, parts: day.parts.filter((part) => part.key === "weekday"), tag: null }));
    expect(calendarSources(weekdayOnly)).toEqual({ lead: "Mức điều chỉnh của mỗi ngày được tính theo thứ trong tuần.", marks: [], combined: false });
    expect(calendarSources([])).toBeNull();
    expect(breakdown[11].parts.some((part) => part.key === "other")).toBe(false);
    // What the parts do not explain is kept apart, and the limits are said when the factors went past them.
    const unknown = dayBreakdowns({ ...detail, forecast: { ...detail.forecast, details: { ...detail.forecast.details!, factorMultipliers: multipliers.map((value, index) => (index === 11 ? value * 1.1 : value)) } } });
    expect(unknown[11].parts.at(-1)).toMatchObject({ key: "other", label: "Yếu tố khác" });
    const capped = dayBreakdowns({ ...detail, forecast: { ...detail.forecast, details: { ...detail.forecast.details!, adjustments: { weekday, promotion: 2 }, factorMultipliers: multipliers.map((value, index) => (index === 8 ? 2 : value)) } } });
    expect(capped[8].limited).toBeCloseTo(1.02 * 2);
    expect(dayNote({ ...sunday, parts: [], total: 1 })).toBe("Không có yếu tố nào của cửa hàng làm thay đổi dự báo ngày này.");
    expect(dayNote({ ...sunday, total: 1.002 })).toBe("Các yếu tố của cửa hàng làm tăng và giảm dự báo, nhưng khi tính chung, dự báo ngày này không thay đổi.");
    expect(dayBreakdowns(forecast({ factorMultipliers: Array(28).fill(1) }))).toEqual([]);
  });
});

describe("block D: the adjustments of a trait's days", () => {
  const row = (key: string, state: FactorRow["state"], value: number): FactorRow =>
    ({ key, label: key, scope: "", state, text: "", factor: { key: key.startsWith("EVENT") ? "EVENT" : key, status: state === "IN_USE" ? "READY" : state, value, check: null } as never });
  it("says the two figures are read against different things, and in which direction they go", () => {
    const opposite = traitAdjustments({ key: "PROMOTION", change: 0.27 }, [row("PROMOTION", "IN_USE", 0.85)], null)[0];
    // No forecast: eligible, nothing said about this period beyond that.
    expect(opposite.compare).toBe("Mức tăng 27% là ước tính số bán trong lịch sử so với ngày thường. Mức giảm 15% là mức điều chỉnh đã đủ điều kiện sử dụng. Hai mức này có mốc so sánh khác nhau nên có thể ngược chiều.");
    expect(opposite.period).toBe("Chưa có dự báo để xác định");
    // In use and on some days of this forecast: applied.
    const applied = forecast({ adjustments: { promotion: 0.85 }, factorMultipliers: [0.85, 0.85, ...Array(26).fill(1)] });
    const used = traitAdjustments({ key: "PROMOTION", change: 0.27 }, [row("PROMOTION", "IN_USE", 0.85)], applied)[0];
    expect([used.period, used.compare]).toEqual(["2 ngày (03–04/12)",
      "Mức tăng 27% là ước tính số bán trong lịch sử so với ngày thường. Mức giảm 15% là điều chỉnh bổ sung được áp dụng vào dự báo. Hai mức này có mốc so sánh khác nhau nên có thể ngược chiều."]);
    // The recent average: in use, yet not applied by the method; said so beside the eligible figure.
    const average = traitAdjustments({ key: "PROMOTION", change: 0.27 }, [row("PROMOTION", "IN_USE", 0.85)], forecast({ selectionReason: "LOW_VOLUME", adjustments: { promotion: 0.85 } }))[0];
    expect([average.period, average.compare]).toEqual([OTHER_METHOD_TEXT,
      "Mức tăng 27% là ước tính số bán trong lịch sử so với ngày thường. Mức giảm 15% là mức điều chỉnh đã đủ điều kiện sử dụng. Hai mức này có mốc so sánh khác nhau nên có thể ngược chiều."]);
    const worked = traitAdjustments({ key: "PROMOTION", change: 1 }, [row("PROMOTION", "NO_CHANGE", 0.966)], null)[0];
    expect(worked.compare).toBe("Mức tăng 100% là ước tính số bán trong lịch sử so với ngày thường. Mức giảm 3,4% là mức điều chỉnh hệ thống tính được, nhưng không được áp dụng vì chưa đạt ngưỡng điều chỉnh. Hai mức này có mốc so sánh khác nhau nên có thể ngược chiều.");
    const same = traitAdjustments({ key: "shopping_day", change: 0.84 }, [row("EVENT-shopping_day-BUILDUP", "NOT_HELPFUL", 1.378), row("EVENT-shopping_day-AFTER", "NO_CHANGE", 0.953)], null);
    expect(same[0].compare).toBe("Mức tăng 84% là ước tính số bán trong lịch sử so với ngày thường. Mức điều chỉnh này đã được tính nhưng chưa đạt yêu cầu sử dụng. Hai mức này có mốc so sánh khác nhau nên không so sánh trực tiếp với nhau.");
    // The phase after the occasion was not what the trait measured: no comparison, said apart.
    expect([same[1].compare, same[1].note, same[1].state]).toEqual([null, AFTER_NOTE, "Không cần chỉnh"]);
    expect(traitAdjustments({ key: "tet", change: null }, [], null)).toMatchObject([{ key: null, state: NO_ADJUSTMENT_TEXT }]);
  });
});
