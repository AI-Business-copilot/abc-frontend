import { describe, expect, it } from "vitest";

import type { InsightSettings, NumberSettingPath, SettingLimit, SettingsPlan, ThresholdSettings } from "@/api/ai-insights";
import {
  PATHS, applyThresholds, draftFromSettings, matchingPlan, newRange, parseWhole, settingsFromDraft, splitRanges, thresholdsFromDraft,
  validateNumbers, validateRanges,
} from "@/pages/ai-insights/today/settings-model";

const limits: Record<NumberSettingPath, SettingLimit> = {
  minHistoryDays: { min: 7, max: 60, label: "" },
  "slowMoving.noSaleDays": { min: 7, max: 90, label: "" },
  "slowMoving.maxUnitsInWindow": { min: 0, max: 50, label: "" },
  "declining.periodDays": { min: 7, max: 30, label: "" },
  "declining.minBaseUnits": { min: 1, max: 1000, label: "" },
  "declining.mediumPct": { min: 5, max: 95, label: "" },
  "declining.highPct": { min: 10, max: 100, label: "" },
  "overstock.thresholdDays": { min: 30, max: 180, label: "" },
  "overstock.targetDays": { min: 7, max: 179, label: "" },
  "forecast.minSeriesDays": { min: 28, max: 60, label: "" },
  "stockout.highSlackDays": { min: 1, max: 14, label: "" },
  "stockout.mediumSlackDays": { min: 2, max: 28, label: "" },
  "expiry.planDays": { min: 30, max: 365, label: "" },
  "expiry.discountDays": { min: 15, max: 364, label: "" },
  "expiry.clearanceDays": { min: 8, max: 120, label: "" },
};
const defaults: ThresholdSettings = {
  minHistoryDays: 14, slowMoving: { noSaleDays: 30, maxUnitsInWindow: 2 }, declining: { periodDays: 14, minBaseUnits: 5, mediumPct: 30, highPct: 50 },
  overstock: { thresholdDays: 60, targetDays: 45 }, forecast: { minSeriesDays: 28, serviceLevelPct: 90 }, stockout: { highSlackDays: 7, mediumSlackDays: 14 },
  expiry: { planDays: 180, discountDays: 90, clearanceDays: 30 },
};
const settings: InsightSettings = { ...defaults, forecast: { ...defaults.forecast, closedRanges: [] } };
const fresh = () => draftFromSettings(settings);
const withNumber = (path: NumberSettingPath, text: string) => { const draft = fresh(); return { ...draft.numbers, [path]: text }; };

describe("parseWhole", () => {
  it("takes digits only", () => {
    expect(parseWhole("12")).toBe(12);
    expect(parseWhole(" 7 ")).toBe(7);
    for (const bad of ["", "-1", "1.5", "1,5", "abc", "1e3", "٣", "1234567"]) expect(parseWhole(bad)).toBeNull();
  });
});

describe("validateNumbers", () => {
  it("accepts the defaults", () => {
    expect(validateNumbers(fresh().numbers, limits)).toEqual({ errors: {}, related: {} });
  });

  it("explains blank, non-numbers and out-of-range values with the allowed range", () => {
    const { errors } = validateNumbers({ ...fresh().numbers, minHistoryDays: "", "declining.periodDays": "abc", "declining.minBaseUnits": "0", "stockout.highSlackDays": "99" }, limits);
    expect(errors.minHistoryDays).toBe("Hãy nhập một số.");
    expect(errors["declining.periodDays"]).toMatch(/số nguyên/);
    expect(errors["declining.minBaseUnits"]).toBe("Nhập từ 1 đến 1000 sản phẩm.");
    expect(errors["stockout.highSlackDays"]).toBe("Nhập từ 1 đến 14 ngày.");
  });

  it("lets zero through only where it makes sense", () => {
    expect(validateNumbers(withNumber("slowMoving.maxUnitsInWindow", "0"), limits).errors["slowMoving.maxUnitsInWindow"]).toBeUndefined();
    expect(validateNumbers(withNumber("minHistoryDays", "0"), limits).errors.minHistoryDays).toBe("Nhập từ 7 đến 60 ngày.");
  });

  it("refuses levels that are equal or reversed and marks the other box", () => {
    const equal = validateNumbers({ ...fresh().numbers, "declining.mediumPct": "50", "declining.highPct": "50" }, limits);
    expect(equal.errors["declining.highPct"]).toBe("Mức “Cao” (50%) phải lớn hơn mức “Trung bình” (50%).");
    expect(equal.related["declining.mediumPct"]).toBe(true);
    expect(validateNumbers({ ...fresh().numbers, "stockout.highSlackDays": "10", "stockout.mediumSlackDays": "9" }, limits).errors["stockout.mediumSlackDays"]).toMatch(/lớn hơn/);
    expect(validateNumbers({ ...fresh().numbers, "overstock.thresholdDays": "60", "overstock.targetDays": "60" }, limits).errors["overstock.targetDays"]).toMatch(/nhỏ hơn/);
    expect(validateNumbers({ ...fresh().numbers, minHistoryDays: "40", "slowMoving.noSaleDays": "30" }, limits).errors["slowMoving.noSaleDays"]).toMatch(/ít hơn số ngày bán tối thiểu/);
    const stages = validateNumbers({ ...fresh().numbers, "expiry.planDays": "90", "expiry.discountDays": "90", "expiry.clearanceDays": "95" }, limits);
    expect(stages.errors["expiry.discountDays"]).toBe("Mốc giảm giá (90 ngày) phải ít hơn mốc lên kế hoạch (90 ngày).");
    expect(stages.errors["expiry.clearanceDays"]).toBe("Mốc xử lý (95 ngày) phải ít hơn mốc giảm giá (90 ngày).");
    expect(stages.related["expiry.planDays"]).toBe(true);
  });

  it("does not stack a conflict message on a box that already has its own mistake", () => {
    const result = validateNumbers({ ...fresh().numbers, "declining.mediumPct": "70", "declining.highPct": "5" }, limits);
    expect(result.errors["declining.highPct"]).toBe("Nhập từ 10 đến 100 %.");
  });
});

describe("closed days", () => {
  const today = "2026-12-03";
  it("keeps upcoming ones on top and finished ones apart", () => {
    const ranges = [newRange({ from: "2026-11-20", to: "2026-11-25" }), newRange({ from: "2027-01-28", to: "2027-02-05" }), newRange({ from: "2026-12-01", to: "2026-12-05" }), newRange()];
    const { upcoming, recent } = splitRanges(ranges, today);
    expect(upcoming.map((range) => range.from)).toEqual(["2026-12-01", "2027-01-28", ""]);
    expect(recent.map((range) => range.from)).toEqual(["2026-11-20"]);
  });

  it("reports incomplete, reversed, long, old, far and overlapping ranges", () => {
    const incomplete = newRange({ from: "2026-12-10" });
    const reversed = newRange({ from: "2026-12-12", to: "2026-12-10" });
    const long = newRange({ from: "2027-01-01", to: "2027-03-01" });
    const old = newRange({ from: "2026-08-01", to: "2026-08-02" });
    const far = newRange({ from: "2028-01-01", to: "2028-01-02" });
    const a = newRange({ from: "2026-12-20", to: "2026-12-25" });
    const b = newRange({ from: "2026-12-25", to: "2026-12-28" });
    const errors = validateRanges([incomplete, reversed, long, old, far, a, b], today, 60);
    expect(errors[incomplete.key]).toMatch(/cả ngày bắt đầu và ngày kết thúc/);
    expect(errors[reversed.key]).toMatch(/từ ngày bắt đầu trở đi/);
    expect(errors[long.key]).toMatch(/tối đa 45 ngày/);
    expect(errors[old.key]).toMatch(/quá 60 ngày/);
    expect(errors[far.key]).toMatch(/1 năm tới/);
    expect(errors[a.key]).toBeUndefined();
    expect(errors[b.key]).toMatch(/Chồng lên đợt nghỉ 20\/12\/2026 – 25\/12\/2026/);
  });
});

describe("drafts and plans", () => {
  it("round-trips the settings and sorts the closed days", () => {
    const draft = draftFromSettings({ ...settings, forecast: { ...settings.forecast, closedRanges: [{ from: "2026-12-20", to: "2026-12-22", note: " Tết " }, { from: "2026-12-05", to: "2026-12-06" }] } });
    const result = settingsFromDraft(draft)!;
    expect(result.forecast.closedRanges).toEqual([{ from: "2026-12-05", to: "2026-12-06" }, { from: "2026-12-20", to: "2026-12-22", note: "Tết" }]);
    expect(PATHS).toHaveLength(15);
  });

  it("gives nothing to save while a number is wrong", () => {
    expect(thresholdsFromDraft({ ...fresh(), numbers: { ...fresh().numbers, minHistoryDays: "x" } })).toBeNull();
    expect(settingsFromDraft({ ...fresh(), numbers: { ...fresh().numbers, minHistoryDays: "" } })).toBeNull();
  });

  it("applies a plan to the thresholds only, keeping the closed days", () => {
    const draft = { ...fresh(), closedRanges: [newRange({ from: "2026-12-20", to: "2026-12-22" })] };
    const quiet: ThresholdSettings = { ...defaults, declining: { ...defaults.declining, mediumPct: 40, highPct: 60 }, forecast: { minSeriesDays: 28, serviceLevelPct: 95 } };
    const applied = applyThresholds(draft, quiet);
    expect(applied.numbers["declining.mediumPct"]).toBe("40");
    expect(applied.serviceLevelPct).toBe(95);
    expect(applied.closedRanges).toBe(draft.closedRanges);
  });

  it("finds the plan that equals the thresholds", () => {
    const plans: SettingsPlan[] = [
      { id: "default", name: "Mặc định", description: null, system: true, settings: defaults },
      { id: "mine", name: "Của tôi", description: null, system: false, settings: { ...defaults, minHistoryDays: 20 } },
    ];
    expect(matchingPlan(plans, defaults)?.id).toBe("default");
    expect(matchingPlan(plans, { ...defaults, minHistoryDays: 20 })?.id).toBe("mine");
    expect(matchingPlan(plans, { ...defaults, minHistoryDays: 21 })).toBeNull();
    expect(matchingPlan(plans, { ...defaults, forecast: { ...defaults.forecast, serviceLevelPct: 95 } })).toBeNull();
    expect(matchingPlan(plans, null)).toBeNull();
  });
});

