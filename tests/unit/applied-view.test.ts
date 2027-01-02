import { describe, expect, it } from "vitest";

import type { ForecastDetail } from "@/api/ai-insights";
import { adjustOverview } from "@/pages/ai-insights/today/adjust-summary";
import { appliedFactors } from "@/pages/ai-insights/today/applied-factors";
import { appliedFactorLines, appliedTotal, KEPT_MODEL, KEPT_OTHER, levelBasis, UNMATCHED_NOTE, weekdayLabel, weekdayPattern } from "@/pages/ai-insights/today/applied-view";

type Details = NonNullable<ForecastDetail["forecast"]["details"]>;
type Correction = NonNullable<Details["correction"]>;
/** From 03/12/2026, a Thursday; the model's forecast as given (`model`), the days as served = model × level × multiplier. */
const forecast = (details: Partial<Details>, model: number[] = Array(28).fill(3)): ForecastDetail => {
  const multipliers = details.factorMultipliers ?? Array(28).fill(1);
  const scale = details.calibrationScale ?? 1;
  return {
    asOf: "2026-12-02", stale: false, status: "OK",
    forecast: {
      model: "LIGHTGBM_V2", dailyRate: 3, totals: { d7: 21, d14: 42, d28: 84 }, wape: null, confidence: "MEDIUM", seriesDays: 60,
      dailyRates: model.map((value, index) => value * scale * multipliers[index]),
      details: { quantiles: null, drivers: [], events: [], selectionReason: "MODEL", warnings: [], plannedDiscounts: Array(28).fill(0), ...details } as Details,
    },
    history: [],
  } as ForecastDetail;
};
const weekdayOf = (index: number) => (index + 3) % 7; // 0 Monday
const WEEKDAY = [0.86, 1.07, 1.07, 1.06, 0.91, 1.02, 1.02];
/** The weekday part as abc-ml rescales it for a flat model forecast: each whole week keeps its total. */
const rescaled = (weekday: number[]) => {
  const sum = weekday.reduce((a, b) => a + b, 0);
  return Array.from({ length: 28 }, (_, index) => (weekday[weekdayOf(index)] * 7) / sum);
};
const correction = (extra: Partial<Correction>): Correction => ({ scale: 1, reason: "INCONSISTENT", windows: 6, medianRatio: 1, ...extra });
const total = (detail: ForecastDetail) => appliedTotal(adjustOverview(detail, "cái")!, detail, "cái");

describe("block A's weekday chart", () => {
  it("reads each weekday's change off the days as served, Σ after ÷ Σ before, never off the factors sent", () => {
    const kept = rescaled(WEEKDAY);
    // The vector sent is not the one applied: the service rescaled it for the product.
    const detail = forecast({ adjustments: { weekday: WEEKDAY }, factorMultipliers: kept, weekdayMultipliers: kept, calibrationScale: 0.7 });
    const pattern = weekdayPattern(detail)!;
    const sum = WEEKDAY.reduce((a, b) => a + b, 0);
    pattern.bars.forEach((bar, weekday) => expect(bar.share).toBeCloseTo((WEEKDAY[weekday] * 7) / sum - 1, 9));
    expect(pattern.bars.map((bar) => weekdayLabel(bar.share))).toEqual(["−14%", "+7%", "+7%", "+6%", "−9%", "+2%", "+2%"]);
    expect(pattern.bars.every((bar) => bar.days === 4)).toBe(true);
    // The level ×0,7 is the same on every day: it is not in the bars.
    expect(pattern.uneven).toBe(false);
  });

  it("weighs each day by its forecast before the factor, and says when days of one weekday moved apart", () => {
    // Without the kept part: worked out by abc-ml's rule from the days as served, each week its own rescale.
    // The first week sells mostly on its Monday (07/12): that week's rescale differs from the others'.
    const model = Array.from({ length: 28 }, (_, index) => (index === 4 ? 10 : index < 7 ? 1 : 3));
    const shape = rescaled(WEEKDAY);
    const weeks = Array.from({ length: 28 }, (_, index) => {
      const start = Math.floor(index / 7) * 7;
      const week = Array.from({ length: 7 }, (_, step) => start + step);
      const base = week.reduce((sum, day) => sum + model[day], 0);
      const weighted = week.reduce((sum, day) => sum + model[day] * WEEKDAY[weekdayOf(day)], 0);
      return (WEEKDAY[weekdayOf(index)] * base) / weighted;
    });
    const detail = forecast({ adjustments: { weekday: WEEKDAY }, factorMultipliers: weeks }, model);
    const pattern = weekdayPattern(detail)!;
    const monday = pattern.bars[0];
    const days = [4, 11, 18, 25];
    const after = days.reduce((sum, day) => sum + model[day] * weeks[day], 0);
    const before = days.reduce((sum, day) => sum + model[day], 0);
    expect(monday.share).toBeCloseTo(after / before - 1, 9);
    // Not a plain mean of the four Mondays' multipliers, which would not weigh the days.
    const plain = days.reduce((sum, day) => sum + weeks[day], 0) / 4 - 1;
    expect(Math.abs((monday.share ?? 0) - plain)).toBeGreaterThan(1e-4);

    const uneven = [...shape];
    uneven[4] = 1.05; // Monday 07/12 up, the other Mondays down: its bar does not speak for each day.
    const mixed = forecast({ adjustments: { weekday: WEEKDAY }, factorMultipliers: uneven, weekdayMultipliers: uneven });
    expect(weekdayPattern(mixed)!.uneven).toBe(true);
    expect(weekdayPattern(mixed)!.bars[0].min).toBeLessThan(0);
    expect(weekdayPattern(mixed)!.bars[0].max).toBeGreaterThan(0);
  });

  it("is not drawn when another factor moves a day, a day was kept to the limits, or the days cannot be told apart", () => {
    const kept = rescaled(WEEKDAY);
    // A promotion told apart (as abc-ml: a 10% discount planned on two days): the days list it, no weekday chart.
    const plan = Array(28).fill(0); plan[3] = 0.1; plan[4] = 0.1;
    const promoted = kept.map((value, index) => (plan[index] ? value * 1.25 : value));
    const withPromotion = forecast({ adjustments: { weekday: WEEKDAY, promotion: 1.25 }, factorMultipliers: promoted, weekdayMultipliers: kept, plannedDiscounts: plan, calibrationScale: 1 });
    expect(weekdayPattern(withPromotion)).toBeNull();
    expect(appliedFactorLines(appliedFactors(withPromotion))).toEqual(["Thứ trong tuần · cả 28 ngày", "Khuyến mãi · 06–07/12"]);
    expect(total(withPromotion)).toMatchObject({ mode: "pair" });

    // Kept to ×2: the weekday part is not all of the day's multiplier.
    const strong = [3, 1, 1, 1, 1, 1, 1];
    const raw = rescaled(strong);
    const clipped = forecast({ adjustments: { weekday: strong }, factorMultipliers: raw.map((value) => Math.min(2, value)), weekdayMultipliers: raw });
    expect(weekdayPattern(clipped)).toBeNull();

    // Multipliers changed on days nothing accounts for (GIẢ LẬP of the survey): never a chart, never a factor named.
    const boosted = kept.map((value, index) => (index < 3 ? value * 1.5 : value));
    const unknown = forecast({ adjustments: { weekday: WEEKDAY }, factorMultipliers: boosted, weekdayMultipliers: kept });
    expect(weekdayPattern(unknown)).toBeNull();
    expect(appliedFactorLines(appliedFactors(unknown))).toEqual([]);

    // No day multipliers, a missing one, or another method: nothing to draw.
    expect(weekdayPattern(forecast({ adjustments: { weekday: WEEKDAY } }))).toBeNull();
    const broken = [...kept]; broken[5] = Number.NaN;
    expect(weekdayPattern(forecast({ adjustments: { weekday: WEEKDAY }, factorMultipliers: broken, weekdayMultipliers: kept }))).toBeNull();
    expect(weekdayPattern(forecast({ adjustments: { weekday: WEEKDAY }, factorMultipliers: kept, selectionReason: "LOW_VOLUME" }))).toBeNull();
    // Every day ×1: nothing moved.
    expect(weekdayPattern(forecast({ adjustments: {}, factorMultipliers: Array(28).fill(1) }))).toBeNull();
  });

  it("leaves a weekday with nothing forecast before as unknown, never as 0%, and never says ±0%", () => {
    const kept = rescaled(WEEKDAY);
    const model = Array.from({ length: 28 }, (_, index) => (weekdayOf(index) === 6 ? 0 : 3));
    const pattern = weekdayPattern(forecast({ adjustments: { weekday: WEEKDAY }, factorMultipliers: kept, weekdayMultipliers: kept }, model))!;
    expect(pattern.bars[6].share).toBeNull();
    expect(weekdayLabel(null)).toBe("—");
    expect(weekdayLabel(0)).toBe("0%");
    expect(weekdayLabel(0.004)).toBe("+<1%");
    expect(weekdayLabel(-0.004)).toBe("−<1%");
  });
});

describe("block A's total", () => {
  it("says a total held once, with the days spread, and never as two equal numbers", () => {
    const kept = rescaled(WEEKDAY);
    expect(total(forecast({ adjustments: { weekday: WEEKDAY }, factorMultipliers: kept, weekdayMultipliers: kept, calibrationScale: 1 })))
      .toEqual({ mode: "held", served: expect.closeTo(84, 9), spread: true, text: "Tổng dự báo 28 ngày giữ nguyên" });
  });

  it("gives one pair when one kind moved the total, the steps when both did, the change from figures not rounded", () => {
    const kept = rescaled(WEEKDAY);
    const level = forecast({ adjustments: { weekday: WEEKDAY }, factorMultipliers: kept, weekdayMultipliers: kept, calibrationScale: 0.7, correction: correction({ scale: 0.7, reason: "APPLIED" }) });
    expect(total(level)).toEqual({ mode: "pair", base: expect.closeTo(84, 9), served: expect.closeTo(58.8, 9), change: "Giảm 25,2 cái (30%)", rounded: false });

    const boosted = kept.map((value, index) => (index < 3 ? value * 1.5 : value));
    const both = forecast({ adjustments: { weekday: WEEKDAY }, factorMultipliers: boosted, weekdayMultipliers: kept, calibrationScale: 0.7, correction: correction({ scale: 0.7, reason: "APPLIED" }) });
    const chain = total(both);
    expect(chain.mode).toBe("chain");
    if (chain.mode !== "chain") return;
    expect(chain.steps.map((step) => step.label)).toEqual(["Dự báo gốc", "Chỉ tính tự điều chỉnh mức bán", "Sau tất cả điều chỉnh"]);
    expect(chain.steps[0].value).toBeCloseTo(84, 9);
    expect(chain.steps[1].value).toBeCloseTo(58.8, 9);
    const served = 3 * 0.7 * boosted.reduce((a, b) => a + b, 0);
    expect(chain.steps[2].value).toBeCloseTo(served, 9);
    expect(chain.moves[0]).toBe("Giảm 25,2 cái");
    expect(chain.moves[1]).toMatch(/^Tăng (khoảng )?\d+,\d cái$/);
    expect(chain.verdict).toBe(`Tổng giảm ${(84 - served).toLocaleString("vi-VN", { maximumFractionDigits: 1 })} cái (${Math.round((1 - served / 84) * 100)}%)`);
  });

  it("keeps both steps when they cancel out at the total, and says it held", () => {
    const kept = rescaled(WEEKDAY);
    // The shop's factors raise the days by exactly what the level took away: ×0,8 then ×1,25.
    const up = kept.map((value) => value * 1.25);
    const cancel = forecast({ adjustments: { weekday: WEEKDAY }, factorMultipliers: up, calibrationScale: 0.8, correction: correction({ scale: 0.8, reason: "APPLIED" }) });
    const result = total(cancel);
    expect(result.mode).toBe("chain");
    if (result.mode === "chain") expect(result.verdict).toBe("Tổng dự báo không đổi");
  });

  it("says 'khoảng' when the amounts shown do not give the change shown", () => {
    // 10,04 → 9,96 shows as 10 → 10, the change 0,08 → 0,1.
    const a = forecast({ adjustments: {}, factorMultipliers: Array(28).fill(1), calibrationScale: 9.96 / 10.04, correction: correction({ scale: 9.96 / 10.04, reason: "APPLIED" }) }, Array(28).fill(10.04 / 28));
    expect(total(a)).toMatchObject({ mode: "held", text: "Tổng dự báo 28 ngày thay đổi dưới 1%" });
    const kept = rescaled(WEEKDAY);
    const boosted = kept.map((value, index) => (index === 0 ? value * 1.004 : value));
    const tiny = forecast({ adjustments: { weekday: WEEKDAY }, factorMultipliers: boosted, weekdayMultipliers: kept, calibrationScale: 0.7, correction: correction({ scale: 0.7, reason: "APPLIED" }) }, Array(28).fill(0.5));
    const chain = total(tiny);
    if (chain.mode !== "chain") throw new Error(chain.mode);
    // A change under 0,05 is never shown as 0.
    expect(chain.moves[1]).toBe("Tăng dưới 0,1 cái");
    // 10,06 → 7,042 shows as 10,1 → 7: the change, 3,018, shows as 3 with "khoảng", never as the 3,1 the rounded pair gives.
    const odd = forecast({ adjustments: { weekday: WEEKDAY }, factorMultipliers: boosted, weekdayMultipliers: kept, calibrationScale: 0.7, correction: correction({ scale: 0.7, reason: "APPLIED" }) }, Array(28).fill(10.06 / 28));
    const steps = total(odd);
    if (steps.mode !== "chain") throw new Error(steps.mode);
    expect(steps.moves[0]).toBe("Giảm khoảng 3 cái");
    expect(steps.rounded).toBe(true);
    // A pair shown 13,6 → 13,9 with the change 0,24: "khoảng", flagged for the note, the amounts left as they are.
    const pairDetail = forecast({ adjustments: {}, factorMultipliers: Array(28).fill(1), calibrationScale: 13.86 / 13.62, correction: correction({ scale: 13.86 / 13.62, reason: "APPLIED" }) }, Array(28).fill(13.62 / 28));
    expect(total(pairDetail)).toMatchObject({ mode: "pair", change: "Tăng khoảng 0,2 cái (2%)", rounded: true });
  });

  it("says what is known when the days were not kept, and one sentence when nothing was adjusted", () => {
    expect(total(forecast({ adjustments: { weekday: WEEKDAY }, calibrationScale: 0.7, correction: correction({ scale: 0.7, reason: "APPLIED" }) })))
      .toMatchObject({ mode: "noBase", text: "Chưa đủ thông tin để xác định mức thay đổi so với dự báo gốc." });
    expect(total(forecast({ adjustments: {}, factorMultipliers: Array(28).fill(1), calibrationScale: 1, correction: correction({}) }))).toEqual({ mode: "kept", text: KEPT_MODEL });
    expect(total(forecast({ selectionReason: "LOW_VOLUME", calibrationScale: 1, correction: correction({ reason: "NOT_ENOUGH_WINDOWS", windows: 1 }) }))).toEqual({ mode: "kept", text: KEPT_OTHER });
    // The 28-day mean with a level: moved, never "không điều chỉnh".
    expect(total(forecast({ selectionReason: "LOW_VOLUME", calibrationScale: 0.7, correction: correction({ scale: 0.7, reason: "APPLIED" }) }))).toMatchObject({ mode: "pair", change: "Giảm 25,2 cái (30%)", rounded: false });
  });
});

describe("block A's level correction", () => {
  const weeks = (ratios: number[]) => ratios.map((ratio, index) => ({ from: `2026-11-${String(26 - index * 7).padStart(2, "0")}`, to: `2026-12-0${2 - Math.min(index, 1)}`, days: 5, predicted: 4, actual: 4 * ratio }));
  const applied = (extra: Partial<Correction> = {}, details: Partial<Details> = {}) => levelBasis(forecast({
    adjustments: {}, factorMultipliers: Array(28).fill(1), calibrationScale: 0.7,
    correction: correction({ scale: 0.7, reason: "APPLIED", medianRatio: 0.311, recent: 3, weeks: weeks([0.3, 0.31, 0.2, 0.75, 0.4, 0.4]), noise: { ratio: 0.382, low: 0.6, high: 1.66 }, ...extra }),
    ...details,
  }));

  it("gives the level, the newest weeks by their count, the pooled share and the limit, all from the decision kept", () => {
    expect(applied()).toMatchObject({
      state: "applied", value: "Giảm 30%",
      reason: "Trong 3 tuần đối chiếu gần nhất, số bán đều thấp hơn dự báo gốc.",
      pooled: "Tính trên 6 tuần đối chiếu, số bán chỉ bằng 38% dự báo gốc.",
      limit: { way: "giảm", needed: "59%", applied: "30%", note: "Hệ thống giới hạn mức giảm tối đa ở 30%." },
    });
    // A raise cut at ×1,5.
    expect(applied({ scale: 1.5, medianRatio: 2, weeks: weeks([2, 2.1, 1.9, 2, 2, 2]), noise: { ratio: 2, low: 0.6, high: 1.6 } }, { calibrationScale: 1.5 })).toMatchObject({
      value: "Tăng 50%", reason: "Trong 3 tuần đối chiếu gần nhất, số bán đều cao hơn dự báo gốc.",
      pooled: "Tính trên 6 tuần đối chiếu, số bán bằng 200% dự báo gốc.",
      limit: { way: "tăng", needed: "86%", applied: "50%", note: "Hệ thống giới hạn mức tăng tối đa ở 50%." },
    });
  });

  it("says no count of weeks, no pooled share and no limit it cannot back", () => {
    // Within the limits: no limit sentence.
    expect(applied({ scale: 0.8, medianRatio: 0.77 }, { calibrationScale: 0.8 })).toMatchObject({ value: "Giảm 20%", limit: null });
    // No `recent`, or newest weeks not all on the side: the general words.
    expect(applied({ recent: undefined })).toMatchObject({ reason: "Các tuần đối chiếu gần đây có số bán ở ngày thường thấp hơn dự báo gốc." });
    expect(applied({ weeks: weeks([1.2, 0.31, 0.2, 0.75, 0.4, 0.4]) })).toMatchObject({ reason: "Các tuần đối chiếu gần đây có số bán ở ngày thường thấp hơn dự báo gốc." });
    // The weeks kept are not the ones counted, or no pooled figure: no share.
    expect(applied({ weeks: weeks([0.3, 0.31, 0.2]) })).toMatchObject({ pooled: null });
    expect(applied({ noise: null })).toMatchObject({ pooled: null });
  });

  it("gives the scale served alone when the decision kept does not account for it", () => {
    expect(applied({}, { calibrationScale: 0.8 })).toEqual({ state: "unmatched", value: "Giảm 20%", note: UNMATCHED_NOTE });
    expect(levelBasis(forecast({ calibrationScale: 0.9, correction: correction({}) }))).toEqual({ state: "unmatched", value: "Giảm 10%", note: UNMATCHED_NOTE });
    expect(levelBasis(forecast({ calibrationScale: 0.9 }))).toEqual({ state: "unmatched", value: "Giảm 10%", note: UNMATCHED_NOTE });
    // An older forecast without the scale served: the decision's own.
    expect(applied({}, { calibrationScale: undefined })).toMatchObject({ state: "applied", value: "Giảm 30%" });
  });

  it("says why not in one sentence by the stored reason, and nothing made up without a decision", () => {
    const off = (extra: Partial<Correction>) => levelBasis(forecast({ calibrationScale: 1, correction: correction(extra) }));
    expect(off({ reason: "INCONSISTENT" })).toMatchObject({ state: "off", sentence: "Chưa tự điều chỉnh mức bán vì các tuần đối chiếu còn lệch khác nhau." });
    expect(off({ reason: "WITHIN_NOISE" })).toMatchObject({ sentence: "Chưa tự điều chỉnh mức bán vì mức lệch còn trong phạm vi dao động thường gặp." });
    expect(off({ reason: "SMALL_DEVIATION" })).toMatchObject({ sentence: "Chưa tự điều chỉnh mức bán vì mức cần điều chỉnh còn dưới 5%." });
    expect(off({ reason: "NOT_ENOUGH_WINDOWS", windows: 1 })).toMatchObject({ sentence: "Chưa đủ tuần đối chiếu để tự điều chỉnh mức bán." });
    expect(off({ reason: "NOT_ENOUGH_WINDOWS", windows: 0, modelSince: "2026-11-20" })).toMatchObject({ sentence: "Chưa đủ tuần đối chiếu theo phiên bản mô hình mới để tự điều chỉnh mức bán." });
    expect(levelBasis(forecast({ calibrationScale: 1 }))).toEqual({ state: "off", sentence: "Chưa tự điều chỉnh mức bán.", view: null });
    expect(levelBasis(forecast({}))).toEqual({ state: "unknown", sentence: "Chưa đủ thông tin để xác định tự điều chỉnh mức bán." });
  });
});
