import { describe, expect, it } from "vitest";

import type { ForecastDetail } from "@/api/ai-insights";
import { AFTER_NOTE, KEPT_TEXT, NO_ADJUSTMENT_TEXT, NO_BASE_TEXT, NO_DAYS, NO_SHOP_DATA, PARTIAL_DAYS, SAME_DAYS_TEXT, SAME_TEXT, traitAdjustments, adjustCaution, adjustmentNames, adjustOverview, adjustWeeks, adjustWeeksLead, appliedDays, dayBreakdowns, appliedText, levelDetail, factorCountLine, factorGroups, NO_FORECAST_TEXT, OTHER_METHOD_TEXT, purposeGroups, stateCounts, weekBasisLines, weekChangeText, weekMark, weekSources, soldAgainstText, decisionCorrection, weekGapText, weekSpan, weeksCheck, weeksInOneYear } from "@/pages/ai-insights/today/adjust-summary";
import { appliedFactors, EVENT_WINDOWS, shareText } from "@/pages/ai-insights/today/applied-factors";
import type { FactorRow } from "@/pages/ai-insights/replenishment/forecast-factors";

type Details = NonNullable<ForecastDetail["forecast"]["details"]>;
const forecast = (details: Partial<Details> | null, daily?: number[]): ForecastDetail => ({
  asOf: "2026-12-02", stale: false, status: "OK",
  forecast: {
    model: "LIGHTGBM_V2", dailyRate: 3, totals: { d7: 21, d14: 42, d28: 84 }, wape: null, confidence: "MEDIUM", seriesDays: 60,
    // Without days given: a flat model forecast of 3 a day, moved by the day multipliers as abc-ml does.
    dailyRates: daily ?? (details?.factorMultipliers ? details.factorMultipliers.map((value) => 3 * value) : Array.from({ length: 28 }, () => 3)),
    details: details ? ({ quantiles: null, drivers: [], events: [], selectionReason: "MODEL", warnings: [], ...details } as Details) : undefined,
  },
  history: [],
} as ForecastDetail);
const plain = (text: string | null) => text?.replaceAll("**", "") ?? null;

/**
 * The day multipliers as abc-ml builds them (`day_multipliers`, abcml/serving/adjustments.py) for a flat model forecast: the
 * weekday rescaled so each whole week keeps its total, the month phase, the promotion on days planned 5% off or more, each
 * event phase once, the promotion-in-event on promoted days, kept to ×0,5–×2.
 */
function mlMultipliers(asOf: string, adjustments: NonNullable<Details["adjustments"]>, plan: number[] = Array(28).fill(0), events: Array<{ id: string; date: string }> = []): number[] {
  const days = Array.from({ length: 28 }, (_, index) => new Date(Date.parse(`${asOf}T00:00:00Z`) + (index + 1) * 86_400_000).toISOString().slice(0, 10));
  const weekday = days.map((day) => adjustments.weekday?.[(new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7] ?? 1);
  return days.map((day, index) => {
    const start = Math.floor(index / 7) * 7;
    let value = (weekday[index] * 7) / weekday.slice(start, start + 7).reduce((sum, item) => sum + item, 0);
    const date = Number(day.slice(8, 10));
    if (adjustments.month_cycle) value *= adjustments.month_cycle[date <= 10 ? 0 : date <= 20 ? 1 : 2];
    const promoted = plan[index] >= 0.05;
    if (promoted && adjustments.promotion !== undefined) value *= adjustments.promotion;
    const seen = new Set<string>();
    for (const event of events) {
      const window = EVENT_WINDOWS[event.id];
      const offset = (Date.parse(`${day}T00:00:00Z`) - Date.parse(`${event.date}T00:00:00Z`)) / 86_400_000;
      const phase = offset >= -window.pre && offset < window.during ? "buildup" : offset >= window.during && offset < window.during + window.post ? "after" : null;
      if (!phase || seen.has(`${window.group}-${phase}`)) continue;
      seen.add(`${window.group}-${phase}`);
      value *= adjustments.events?.[window.group]?.[phase] ?? 1;
      if (promoted) value *= adjustments.overlaps?.[window.group]?.[phase] ?? 1;
    }
    return Math.min(2, Math.max(0.5, value));
  });
}

describe("the tab of the shop's own adjustments", () => {
  it("names the adjustments a product can have, phase by phase", () => {
    expect(adjustmentNames({ weekday: [1, 1, 1, 1, 1, 1, 1], promotion: 0.9, events: { shopping_day: { buildup: 1.6, after: 0.8 } }, overlaps: { shopping_day: { buildup: 1.37 } } }))
      .toEqual(["thứ trong tuần", "ngày khuyến mãi", "trước, trong và sau ngày hội mua sắm", "khuyến mãi trùng ngày hội mua sắm"]);
    expect(adjustmentNames(undefined)).toEqual([]);
  });

  it("lays out layer 1: the 28 days before and after, then the level correction and the shop's factors as two rows", () => {
    // The level corrected down 30%, nothing of the shop's.
    const levelOnly = adjustOverview(forecast({ adjustments: {}, factorMultipliers: Array(28).fill(1), calibrationScale: 0.7, correction: { scale: 0.7, reason: "APPLIED", windows: 4, medianRatio: 0.6, recent: 3 } }, Array(28).fill(2.1)), "cái")!;
    expect(levelOnly.totals).toMatchObject({ period: "03–30/12", kind: "moved", change: "Giảm 25,2 cái (30%)", afterLevel: null, dailyChanged: true });
    expect(levelOnly.totals.base).toBeCloseTo(84);
    expect(levelOnly.level).toEqual({ value: "Giảm 30%", on: true, open: true, text: "Ở ngày thường, số bán các tuần đối chiếu gần đây thấp hơn dự báo gốc." });
    expect(levelOnly.shop).toEqual({ value: "Chưa áp dụng", text: "Không sử dụng điều chỉnh theo yếu tố của cửa hàng trong kỳ này.", on: false, open: false });
    // Each reason the level is not corrected, by the stored reason.
    const reason = (correction: Partial<NonNullable<Details["correction"]>>) => adjustOverview(forecast({ correction: { scale: 1, windows: 1, medianRatio: 1, ...correction } as NonNullable<Details["correction"]> }), "cái")!.level;
    expect(reason({ reason: "NOT_ENOUGH_WINDOWS" })).toEqual({ value: "Chưa áp dụng", text: "Chưa đủ 2 tuần hợp lệ để đối chiếu.", on: false, open: true });
    expect(reason({ reason: "NOT_ENOUGH_WINDOWS", modelSince: "2026-11-20" }).text).toBe("Cần thêm tuần đối chiếu theo phiên bản mô hình mới.");
    expect(reason({ reason: "INCONSISTENT" }).text).toBe("Sai lệch giữa các tuần chưa đủ nhất quán để tự điều chỉnh.");
    expect(reason({ reason: "WITHIN_NOISE" }).text).toBe("Sai lệch vẫn nằm trong mức dao động thường gặp của số bán.");
    expect(reason({ reason: "SMALL_DEVIATION" }).text).toBe("Mức cần điều chỉnh còn nhỏ.");
    expect(adjustOverview(forecast({}), "cái")!.level).toEqual({ value: "Chưa xác định", text: "Chưa đủ thông tin để xác định mức điều chỉnh.", on: false, open: false });
    // Nothing adjusted at all: one number, kept as the model gave it.
    const none = adjustOverview(forecast({ adjustments: {}, factorMultipliers: Array(28).fill(1), correction: { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1 } }), "cái")!;
    expect(none.totals).toMatchObject({ kind: "kept", change: KEPT_TEXT, dailyChanged: false });
    // The weekdays alone: the weeks' totals kept, the days moved.
    const weekday = [1.2, 1, 1, 1, 1, 1, 0.8];
    const shared = mlMultipliers("2026-12-02", { weekday });
    const flat = adjustOverview(forecast({ adjustments: { weekday }, factorMultipliers: shared, correction: { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1 } }, shared.map((value) => 3 * value)), "cái")!;
    expect(flat.totals).toMatchObject({ kind: "same", change: SAME_DAYS_TEXT, dailyChanged: true });
    // Alone, the line above already says the total held and the days moved: no line under the value.
    expect(flat.shop).toEqual({ value: "Phân bổ lại theo ngày", text: null, on: true, open: true });
    // Both kinds: the steps between are told, each exact.
    const both = adjustOverview(forecast({ adjustments: { weekday }, factorMultipliers: shared, calibrationScale: 0.7, correction: { scale: 0.7, reason: "APPLIED", windows: 4, medianRatio: 0.6, recent: 3 } }, shared.map((value) => 3 * 0.7 * value)), "cái")!;
    expect(both.totals.change).toBe("Giảm 25,2 cái (30%)");
    expect(both.shop.text).toBe("Điều chỉnh lượng dự báo giữa các ngày, không làm thay đổi tổng.");
    expect(both.totals.base).toBeCloseTo(84);
    expect(both.totals.afterLevel).toBeCloseTo(58.8);
    // A base of nothing: no share is made up.
    const zero = adjustOverview(forecast({ adjustments: {}, factorMultipliers: Array(28).fill(1), calibrationScale: 0.7, correction: { scale: 0.7, reason: "APPLIED", windows: 4, medianRatio: 0.6 } }, Array(28).fill(0)), "cái")!;
    expect(zero.totals).toMatchObject({ kind: "same", change: SAME_TEXT, dailyChanged: false });
    // About 0,5%: neither "không đổi" nor a rounded 1%.
    const slight = adjustOverview(forecast({ adjustments: {}, factorMultipliers: Array(28).fill(1), calibrationScale: 1.005, correction: { scale: 1.005, reason: "APPLIED", windows: 4, medianRatio: 1 } }, Array(28).fill(3.015)), "cái")!;
    expect(slight.totals).toMatchObject({ kind: "small", change: "Thay đổi dưới 1%" });
    // The recent average: abc-ml never moves its days; the level still applies to it.
    const average = adjustOverview(forecast({ selectionReason: "LOW_VOLUME", calibrationScale: 0.8, correction: { scale: 0.8, reason: "APPLIED", windows: 3, medianRatio: 0.8 } }, Array(28).fill(2.4)), "cái")!;
    expect(average.shop).toEqual({ value: "Không áp dụng", text: "Không áp dụng với phương pháp đang dùng.", on: false, open: false });
    expect(average.totals).toMatchObject({ kind: "moved", change: "Giảm 16,8 cái (20%)" });
    // Day multipliers missing: the shop's part is unknown, and so is the forecast before adjusting.
    const missing = adjustOverview(forecast({ adjustments: { weekday } }), "cái")!;
    expect(missing.shop).toMatchObject({ value: "Chưa xác định", text: NO_SHOP_DATA });
    expect(missing.totals).toMatchObject({ kind: "noBase", change: NO_BASE_TEXT });
    const broken = adjustOverview(forecast({ adjustments: { weekday }, factorMultipliers: shared.map((value, index) => (index === 4 ? Number.NaN : value)) }, Array(28).fill(3)), "cái")!;
    expect(broken.shop.value).toBe("Chưa xác định");
    expect(broken.totals.kind).toBe("noBase");
    // A factor in use with no day in the window: pointed to, not listed.
    const waiting = adjustOverview(forecast({ adjustments: { events: { shopping_day: { buildup: 1.6 } } }, factorMultipliers: Array(28).fill(1) }), "cái")!;
    expect(waiting.shop).toMatchObject({ value: "Chưa áp dụng", text: "Không có ngày phù hợp trong kỳ dự báo này.", open: false });
    expect(waiting.idle).toEqual(["EVENT-shopping_day-BUILDUP"]);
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
  const plan = Array.from({ length: 28 }, (_, index) => (index === 2 || index === 3 ? 0.2 : 0)); // 05–06/12
  const christmas = [{ id: "christmas", date: "2026-12-25", daysFromOrigin: 23 }];
  const adjustments = { weekday, promotion: 1.5, events: { gift: { buildup: 1.3 } } };
  const multipliers = mlMultipliers("2026-12-02", adjustments, plan, christmas);
  const shopDetails: Partial<Details> = {
    adjustments, factorMultipliers: multipliers, plannedDiscounts: plan, events: christmas, calibrationScale: 1.2,
    correction: { scale: 1.2, reason: "APPLIED", windows: 3, medianRatio: 1.25 },
  };

  it("names the shop's factors that move the next 28 days and what they did together", () => {
    const overview = adjustOverview(forecast(shopDetails, multipliers.map((value) => 2 * 1.2 * value)), "cái")!;
    expect(overview.totals.base).toBeCloseTo(56);
    expect(overview.shop.value).toMatch(/^Tăng \d+%$/);
    expect(overview.shop.text).toBe("Có điều chỉnh theo thứ trong tuần, khuyến mãi, dịp tặng quà.");
    expect(overview.level.value).toBe("Tăng 20%");
  });

  it("tells for each adjustment in use the days it moves, checked against the stored day multipliers", () => {
    expect(appliedDays(forecast(shopDetails))).toMatchObject({
      LEVEL: "Cả 28 ngày", WEEKDAY: "Cả 28 ngày", PROMOTION: "2 ngày: 05–06/12", "EVENT-gift-BUILDUP": "13 ngày: 15–27/12",
    });
    // Nothing planned for the event's after-phase in the window: in use, but it changes nothing now.
    const later = [{ id: "christmas", date: "2027-01-20", daysFromOrigin: 49 }];
    const after = appliedDays(forecast({ adjustments: { events: { gift: { after: 0.8 } } }, factorMultipliers: Array(28).fill(1), events: later }));
    expect(after?.["EVENT-gift-AFTER"]).toBe(NO_DAYS);
    expect(appliedDays(forecast({ selectionReason: "LOW_VOLUME" }))).toBeNull();
  });

  it("never takes a promotion from what the weekday rescale leaves over (an older forecast without its weekday part)", () => {
    // As NUOCTAYTRA: weekday and promotion factors in use, no discount planned, the weekday rescaled week by week.
    const adjustments = { weekday: [1.08, 0.97, 1.02, 0.95, 1.1, 0.9, 1.04], promotion: 0.9 };
    const multipliers = mlMultipliers("2026-12-28", adjustments);
    const detail = { ...forecast({ adjustments, factorMultipliers: multipliers, plannedDiscounts: Array(28).fill(0) }, multipliers.map((value) => 2 * value)), asOf: "2026-12-28" };
    const view = appliedFactors(detail);
    expect(view.separated).toBe(true);
    expect(view.factors).toEqual([{ key: "WEEKDAY", status: { state: "applied", days: expect.any(Array) } }, { key: "PROMOTION", status: { state: "none" } }]);
    expect(appliedDays(detail)).toMatchObject({ WEEKDAY: "Cả 28 ngày", PROMOTION: NO_DAYS });
    const days = dayBreakdowns(detail);
    expect(days.every((day) => day.parts?.map((part) => part.key).join() === "weekday")).toBe(true);
    // The weekday part is the rescaled one, so the parts meet the day's total exactly: no leftover.
    expect(days[0].parts![0].value).toBeCloseTo(multipliers[0], 9);
    const overview = adjustOverview(detail, "chai")!;
    expect(overview.shop.value).toBe("Phân bổ lại theo ngày");
    expect(overview.idle).toEqual(["PROMOTION"]);
    expect(appliedText({ key: "PROMOTION", label: "", scope: "", state: "IN_USE", text: "" }, detail)).toBe("Không có ngày phù hợp");
    // A planned discount under 5% is no promotion day for the factor either.
    const under = mlMultipliers("2026-12-28", adjustments, Array(28).fill(0.04));
    expect(appliedDays({ ...detail, forecast: { ...detail.forecast, details: { ...detail.forecast.details!, factorMultipliers: under, plannedDiscounts: Array(28).fill(0.04) } } })?.PROMOTION).toBe(NO_DAYS);
  });

  it("reads the weekday part kept with the forecast day by day, and leaves unknown what does not add up", () => {
    const adjustments = { weekday: [1.1, 1, 1, 1, 1, 1, 0.9], promotion: 1.3 };
    const plan = Array.from({ length: 28 }, (_, index) => (index === 10 ? 0.15 : 0));
    const multipliers = mlMultipliers("2026-12-02", adjustments, plan);
    // The kept weekday part as the service sent it: whatever its rescale, the day is checked against it.
    const kept = multipliers.map((value, index) => (index === 10 ? value / 1.3 : value));
    const withKept = forecast({ adjustments, factorMultipliers: multipliers, plannedDiscounts: plan, weekdayMultipliers: kept } as Partial<Details>);
    expect(appliedDays(withKept)).toMatchObject({ WEEKDAY: "8 ngày: 06–07/12, 13–14/12, 20–21/12, 27–28/12", PROMOTION: "1 ngày: 13/12" });
    // The plan missing: promotion days cannot be told, nor (with a promotion factor) any day's parts.
    const noPlan = forecast({ adjustments, factorMultipliers: multipliers });
    expect(appliedDays(noPlan)).toMatchObject({ WEEKDAY: "Chưa xác định", PROMOTION: "Chưa xác định" });
    expect(dayBreakdowns(noPlan).every((day) => day.parts === null)).toBe(true);
    // One day not made the way abc-ml makes it: that day unknown (the week's rescale is worked out, not fitted, so the others
    // of the week still are), the factor's days partly known.
    const off = multipliers.map((value, index) => (index === 9 ? value * 1.07 : value));
    const partial = forecast({ adjustments, factorMultipliers: off, plannedDiscounts: plan });
    expect(appliedDays(partial)).toMatchObject({ WEEKDAY: PARTIAL_DAYS });
    const view = appliedFactors(partial);
    expect(view.separated).toBe(false);
    expect(view.days!.filter((day) => day.parts === null).map((day) => day.date)).toEqual(["2026-12-12"]);
    expect(appliedText({ key: "WEEKDAY", label: "", scope: "", state: "IN_USE", text: "" }, partial)).toBe(PARTIAL_DAYS);
    // A kept weekday part that is not valid is not used: the week-by-week check takes over.
    const invalid = forecast({ adjustments, factorMultipliers: multipliers, plannedDiscounts: plan, weekdayMultipliers: [1, 2] } as Partial<Details>);
    expect(appliedDays(invalid)).toMatchObject({ WEEKDAY: "8 ngày: 06–07/12, 13–14/12, 20–21/12, 27–28/12", PROMOTION: "1 ngày: 13/12" });
  });

  it("names a day's parts only when no other choice of parts gives its multiplier", () => {
    const christmas = [{ id: "christmas", date: "2026-12-25", daysFromOrigin: 23 }];
    // Kept at ×2 by the gift build-up alone: whether the promotion of 15/12 applied cannot be told.
    const capped = { promotion: 1.5, events: { gift: { buildup: 2 } } };
    const plan = Array.from({ length: 28 }, (_, index) => (index === 12 ? 0.2 : 0));
    const cappedDays = appliedFactors(forecast({ adjustments: capped, factorMultipliers: mlMultipliers("2026-12-02", capped, plan, christmas), plannedDiscounts: plan, events: christmas }));
    expect(cappedDays.days![12]).toMatchObject({ total: 2, parts: null });
    expect(cappedDays.days![13].parts!.map((part) => part.key)).toEqual(["event-gift-buildup"]);
    expect(cappedDays.factors.find((factor) => factor.key === "PROMOTION")!.status).toEqual({ state: "unknown" });
    // Two parts that cancel out: the day could have had both or neither.
    const cancel = { promotion: 0.8, events: { gift: { buildup: 1.25 } } };
    const cancelDays = appliedFactors(forecast({ adjustments: cancel, factorMultipliers: mlMultipliers("2026-12-02", cancel, plan, christmas), plannedDiscounts: plan, events: christmas }));
    expect(cancelDays.days![12].parts).toBeNull();
    expect(cancelDays.days![12].total).toBeCloseTo(1, 9);
    // A factor on every day of every week that abc-ml did not apply: the weekly rescale is worked out by its rule from the
    // forecast as served, never fitted, so it does not soak the factor up and the days stay unknown.
    const weekday = [1.1, 1, 1, 1, 1, 1, 0.9];
    const served = mlMultipliers("2026-12-02", { weekday });
    const wrong = appliedFactors(forecast({ adjustments: { weekday, month_cycle: [1.1, 1.1, 1.1] }, factorMultipliers: served }));
    expect(wrong.days!.every((day) => day.parts === null)).toBe(true);
    expect(wrong.factors.map((factor) => factor.status.state)).toEqual(["unknown", "unknown"]);
  });

  it("reads the level from the scale the service applied, and the weeks it was judged on only when kept", () => {
    const applied = (more: Partial<Details>) => adjustOverview(forecast({ adjustments: {}, factorMultipliers: Array(28).fill(1), ...more }), "cái")!.level;
    // The decision kept beside the forecast says ×0,7; the service applied ×0,75: the forecast as served is what is told.
    expect(applied({ calibrationScale: 0.75, correction: { scale: 0.7, reason: "APPLIED", windows: 4, medianRatio: 0.6 } }).value).toBe("Giảm 25%");
    // Moved although the decision kept says not: its value, no reason made up.
    expect(applied({ calibrationScale: 0.9, correction: { scale: 1, reason: "INCONSISTENT", windows: 4, medianRatio: 0.9 } })).toEqual({ value: "Giảm 10%", text: null, on: true, open: false });
    // `windows` counts the valid weeks only; the weeks judged on one side are `recent`.
    expect(levelDetail({ scale: 0.7, reason: "APPLIED", windows: 6, medianRatio: 0.3 }).text).toBe("Các tuần đối chiếu gần đây có số bán ở ngày thường thấp hơn dự báo gốc, nên hệ thống giảm mức dự báo của mặt hàng.");
    expect(levelDetail({ scale: 0.7, reason: "APPLIED", windows: 6, medianRatio: 0.3, recent: 3 }).text).toBe("Trong 3 tuần đối chiếu gần nhất, số bán ở những ngày thường đều thấp hơn dự báo gốc, nên hệ thống giảm mức dự báo của mặt hàng.");
  });

  it("keeps a day to the limits as the service does, and says what the factors made before them", () => {
    const adjustments = { weekday: [1, 1, 1, 1, 1, 1.6, 1], promotion: 1.8 };
    const plan = Array.from({ length: 28 }, (_, index) => (index === 2 ? 0.3 : 0)); // 05/12, a Saturday
    const multipliers = mlMultipliers("2026-12-02", adjustments, plan);
    expect(multipliers[2]).toBe(2);
    const days = dayBreakdowns(forecast({ adjustments, factorMultipliers: multipliers, plannedDiscounts: plan }));
    expect(days[2].parts!.map((part) => part.key)).toEqual(["weekday", "promotion"]);
    expect(days[2].limited).toBeGreaterThan(2);
    expect(days[3].limited).toBeNull();
  });

  it("shows a multiplier's share with one decimal, the same way everywhere", () => {
    expect([shareText(1.085), shareText(0.888), shareText(1), shareText(1.0002), shareText(0.7)]).toEqual(["+8,5%", "−11,2%", "0%", "+<0,1%", "−30%"]);
    expect([shareText(1.085, true), shareText(1, true), shareText(0.9996, true)]).toEqual(["Tăng 8,5%", "Không đổi", "Giảm dưới 0,1%"]);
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
    const modelAdjustments = { weekday: [1.1, 1.1, 1.1, 1.1, 1.1, 1.1, 0.6], promotion: 0.9 };
    const model = forecast({ adjustments: modelAdjustments, factorMultipliers: mlMultipliers("2026-12-02", modelAdjustments), plannedDiscounts: Array(28).fill(0), calibrationScale: 0.8, correction: { scale: 0.8, reason: "APPLIED", windows: 3, medianRatio: 0.8 } });
    expect(appliedText(row("WEEKDAY"), null)).toBe(NO_FORECAST_TEXT);
    expect(appliedText(row("WEEKDAY", "NOT_HELPFUL"), model)).toBe("Không áp dụng");
    expect(appliedText(row("LEVEL"), model)).toBe("Cả 28 ngày");
    expect(appliedText(row("WEEKDAY"), model)).toBe("Cả 28 ngày");
    // No discount planned in the window: the promotion factor has no day; without the plan or the day multipliers, unknown.
    expect(appliedText(row("PROMOTION"), model)).toBe("Không có ngày phù hợp");
    expect(appliedText(row("PROMOTION"), forecast({ ...model.forecast.details, plannedDiscounts: undefined }))).toBe("Chưa xác định ngày áp dụng");
    expect(appliedText(row("WEEKDAY"), forecast({ adjustments: modelAdjustments }))).toBe("Chưa xác định ngày áp dụng");
    // In use, but nothing in this forecast says it was sent.
    expect(appliedText(row("EVENT-tet-BUILDUP"), model)).toBe("Chưa xác định");
    // Friday and Saturday only (the week's total kept, so no rescale), the other days left alone.
    expect(appliedText(row("WEEKDAY"), forecast({ adjustments: { weekday: [1, 1, 1, 1, 0.8, 1.2, 1] }, factorMultipliers: mlMultipliers("2026-12-02", { weekday: [1, 1, 1, 1, 0.8, 1.2, 1] }) }))).toBe("8 ngày (04–05/12, 11–12/12, 18–19/12, 25–26/12)");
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
    // From 26/12/2026 (a Saturday): Christmas' after-phase (gift) runs to 03/01; 03/01 a promotion.
    const adjustments = { weekday: [0.95, 1.08, 1.08, 1, 0.97, 1.02, 1.02], month_cycle: [0.98, 1, 1.01], promotion: 1.2, events: { gift: { after: 0.8 } } };
    const plan = Array.from({ length: 28 }, (_, index) => (index === 8 ? 0.1 : 0));
    const events = [{ id: "christmas", date: "2026-12-24", daysFromOrigin: -1 }];
    const multipliers = mlMultipliers("2026-12-25", adjustments, plan, events);
    const detail = { ...forecast({ adjustments, factorMultipliers: multipliers, plannedDiscounts: plan, events, calibrationScale: 0.8, correction: { scale: 0.8, reason: "APPLIED", windows: 3, medianRatio: 0.8 } } as Partial<Details>,
      multipliers.map((value) => 2 * 0.8 * value)), asOf: "2026-12-25" };
    const breakdown = dayBreakdowns(detail, { christmas: "Đêm Giáng sinh" });
    expect(breakdown).toHaveLength(28);
    const sunday = breakdown[1];
    expect(sunday.parts!.map((part) => [part.label, part.sub])).toEqual([
      // The day's name is the detail's title: the weekday part names no day again.
      ["Thứ trong tuần", null], ["Chu kỳ tháng", "Ngày 21 đến cuối tháng"], ["Dịp tặng quà — Sau dịp", "Đêm Giáng sinh"],
    ]);
    expect(sunday.parts!.reduce((value, part) => value * part.value, 1)).toBeCloseTo(sunday.total!, 9);
    // The day's forecast before and after: the served one as sent, the one before worked back through the level and the factors.
    expect(sunday).toMatchObject({ scale: 0.8, served: 2 * 0.8 * multipliers[1] });
    expect(sunday.base).toBeCloseTo(2);
    expect(breakdown[8].parts!.map((part) => part.key)).toEqual(["weekday", "month", "promotion"]);
    expect(breakdown[11].parts!.some((part) => part.key.startsWith("event"))).toBe(false);
    // A day the parts do not account for is left unknown, never given a leftover part.
    const off = dayBreakdowns({ ...detail, forecast: { ...detail.forecast, details: { ...detail.forecast.details!, weekdayMultipliers: breakdown.map((day, index) => day.parts![0].value * (index === 11 ? 1.1 : 1)) } } });
    expect(off[11].parts).toBeNull();
    expect(dayBreakdowns(forecast({}))).toEqual([]);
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
    const applied = forecast({ adjustments: { promotion: 0.85 }, factorMultipliers: [0.85, 0.85, ...Array(26).fill(1)], plannedDiscounts: [0.1, 0.1, ...Array(26).fill(0)] });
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
