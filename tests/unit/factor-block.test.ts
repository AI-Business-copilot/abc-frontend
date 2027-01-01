import { describe, expect, it } from "vitest";

import type { FactorMeasurement, ForecastDetail } from "@/api/ai-insights";
import { adjustPart, DAYS_NOTE, effectWords, factorView, LEGACY_NOTE, NOT_ADDED, NOT_WHOLE } from "@/pages/ai-insights/today/factor-block";

type Details = NonNullable<ForecastDetail["forecast"]["details"]>;
const ASOF = "2026-12-31";
const flat = (value = 1) => Array<number>(28).fill(value);
const forecast = (details: Partial<Details> | null = {}, inner: Partial<ForecastDetail["forecast"]> = {}, overrides: Partial<ForecastDetail> = {}): ForecastDetail => ({
  asOf: ASOF, stale: false, status: "OK",
  forecast: {
    model: "LIGHTGBM_V2", dailyRate: 1, totals: { d7: 7, d14: 14, d28: 28 }, wape: null, confidence: "MEDIUM", seriesDays: 200, dailyRates: flat(),
    details: details ? ({ quantiles: null, drivers: [], events: [], selectionReason: "MODEL", warnings: [], ...details } as Details) : undefined,
    ...inner,
  },
  history: [], ...overrides,
});
const span = (key: FactorMeasurement["key"]) => {
  const days = key === "promotion" || key === "price" ? 14 : 28;
  return { days, from: "2027-01-01", to: days === 14 ? "2027-01-14" : "2027-01-28" };
};
const measured = (key: FactorMeasurement["key"], effect: number, extra: Partial<FactorMeasurement> = {}): FactorMeasurement => ({ key, status: "MEASURED", effect, ...span(key), ...extra });
const absent = (key: FactorMeasurement["key"]): FactorMeasurement => ({ key, status: "ABSENT", ...span(key) });
const notMeasured = (key: FactorMeasurement["key"], reason: "NO_BASE" | "METHOD" = "NO_BASE", extra: Partial<FactorMeasurement> = {}): FactorMeasurement => ({ key, status: "NOT_MEASURED", reason, ...span(key), ...extra });
const newYear = [{ id: "new_year", date: "2027-01-01", daysFromOrigin: 0 }];
const tet = { id: "tet", date: "2027-02-06", daysFromOrigin: 36 };
/** 30% off on the forecast's first two days (01–02/01), as `plannedDiscounts` keeps it. */
const twoDaysOff = () => [0.3, 0.2998, ...Array<number>(26).fill(0)];
const TODAY = "2027-01-01";

describe("block 2, part 1: each factor with its days beside its share", () => {
  it("A (NONLUOITRA, stored before the states): promotion with its days and discount, events named, no share given to a day", () => {
    const rates = [3.08, 3.34, ...Array<number>(26).fill(1)];
    const view = factorView(forecast({
      events: [...newYear, tet], plannedDiscounts: twoDaysOff(),
      drivers: [{ key: "promotion", effect: 0.21197, daysIn14: 2, maxDiscount: 0.3, overlapDays: 1 }, { key: "events", effect: 0.0621, overlapDays: 1 }],
    }, { dailyRates: rates }), "chai", TODAY);
    expect(view.items.map((item) => [item.title, item.when, item.facts, item.effect, item.illustration])).toEqual([
      ["Khuyến mãi", "01–02/01", ["Giảm giá 30%."], "Ước tính làm dự báo 14 ngày đầu tăng 21,2%.",
        "Dự kiến bán trong ngày, đã tính chung các yếu tố: 01/01 khoảng 3,1 chai · 02/01 khoảng 3,3 chai."],
      // Tết ahead of the window is not said to be in it; the event row carries no second illustration of the same day.
      ["Dịp lễ", "Tết Dương lịch (01/01)", [], "Ước tính ảnh hưởng chung của các dịp lễ làm dự báo 28 ngày tăng 6,2%.", null],
    ]);
    // The first layer: one line that they are not added; why, and the overlap, in the basis.
    expect(view.apart).toEqual([NOT_ADDED]);
    // The basis: the exact days each share covers, the stored result's limit once, the reminder last.
    expect(view.basis!.rows.map((row) => [row.title, row.value, row.scope])).toEqual([
      ["Khuyến mãi", "Tăng 21,2%", "14 ngày đầu · 01/01–14/01"], ["Dịp lễ", "Tăng 6,2%", "28 ngày · 01/01–28/01"],
    ]);
    expect(view.basis!.notes).toEqual([
      "Mỗi tỷ lệ được ước tính riêng, trên các kỳ khác nhau, và các yếu tố có thể tác động chồng lên nhau, nên không cộng trực tiếp.",
      "Khuyến mãi và dịp lễ có 1 ngày trùng nhau; phần ảnh hưởng chung của những ngày đó đã được chia cho hai yếu tố.",
      LEGACY_NOTE, NOT_WHOLE,
    ]);
    expect(view.summary).toEqual([]);
  });

  it("J: an old forecast whose events are not in its own days says no overlap, whatever the stored count", () => {
    // Made 40 days earlier: its days 22/11–19/12, the promotion on its first two; New Year and Tết after the window.
    const old = forecast({
      events: [{ id: "new_year", date: "2027-01-01", daysFromOrigin: 40 }, { ...tet, daysFromOrigin: 76 }], plannedDiscounts: twoDaysOff(),
      drivers: [{ key: "promotion", effect: 0.21197, daysIn14: 2, maxDiscount: 0.3, overlapDays: 1 }, { key: "events", effect: 0.0621, overlapDays: 1 }],
    }, {}, { asOf: "2026-11-21" });
    const view = factorView(old, "chai", TODAY);
    expect(view.items.map((item) => [item.title, item.when])).toEqual([["Khuyến mãi", "22–23/11"], ["Dịp lễ", "gần kỳ: Tết Dương lịch (01/01), Tết Nguyên đán (06/02)"]]);
    expect(view.basis!.notes.some((note) => /trùng nhau/.test(note))).toBe(false);
    expect(view.period).toBe("Các yếu tố dưới đây thuộc kỳ dự báo 22/11–19/12 đã kết thúc.");
  });

  it("never sums rounded days and leaves the days out when one of them has no valid forecast", () => {
    const gap = factorView(forecast({ plannedDiscounts: twoDaysOff(), factorMeasurements: [measured("promotion", 0.2, { daysIn14: 2, daysIn28: 2 })] },
      { dailyRates: [3.08, Number.NaN, ...Array<number>(26).fill(1)] }), "chai", TODAY);
    expect(gap.items[0].illustration).toBeNull();
    expect(gap.items[0].effect).toMatch(/tăng 20%\.$/);
    // A run longer than three days is the chart's, not a line here.
    const long = factorView(forecast({ plannedDiscounts: [...Array<number>(5).fill(0.2), ...Array<number>(23).fill(0)], factorMeasurements: [measured("promotion", 0.2, { daysIn14: 5, daysIn28: 5 })] }), "chai", TODAY);
    expect([long.items[0].when, long.items[0].illustration]).toEqual(["01–05/01", null]);
  });

  it("groups promotion days by run and discount, never as one discount, and lists many runs in the basis", () => {
    const planned = [0.3, 0.3, 0, 0.15, 0, 0, 0.1, 0, 0.1, ...Array<number>(19).fill(0)];
    const view = factorView(forecast({ plannedDiscounts: planned, factorMeasurements: [measured("promotion", 0.1, { daysIn14: 5, daysIn28: 5 })] }), "cái", TODAY);
    expect([view.items[0].when, view.items[0].facts]).toEqual(["01–02/01, 04/01, 07/01 và 1 đợt khác", ["Giảm giá từ 10% đến 30%."]]);
    expect(view.basis!.notes[0]).toBe("Các ngày khuyến mãi: 01–02/01 (giảm 30%), 04/01 (giảm 15%), 07/01 (giảm 10%), 09/01 (giảm 10%).");
  });

  it("G: every kind measured; the closure row keeps its count but no share (not its own), a price not measured keeps its prices", () => {
    const view = factorView(forecast({
      events: newYear, plannedDiscounts: [0, 0, 0.2, 0.2, 0.2, ...Array<number>(23).fill(0)],
      factorMeasurements: [
        measured("promotion", 0.18, { maxDiscount14: 0.2, daysIn14: 3, daysIn28: 3 }),
        notMeasured("price", "NO_BASE", { priceChange: { date: "2027-01-05", from: 185000, to: 199000 } }),
        measured("events", 0.06), measured("closure", -0.07, { closedDays: 3 }),
      ],
    }), "chai", TODAY);
    expect(view.items.map((item) => [item.title, item.when, item.facts, item.effect])).toEqual([
      ["Dịp lễ", "Tết Dương lịch (01/01)", [], "Ước tính ảnh hưởng chung của các dịp lễ làm dự báo 28 ngày tăng 6%."],
      ["Khuyến mãi", "03–05/01", ["Giảm giá 20%."], "Ước tính làm dự báo 14 ngày đầu tăng 18%."],
      ["Đổi giá bán", "từ 05/01", ["185.000 đ → 199.000 đ."], "Chưa tính được mức ảnh hưởng."],
      // The measured −7% compares the served forecast (the shop's day factors in) with the raw model's: not the closure's own.
      ["Lịch nghỉ của cửa hàng", null, ["Bản dự báo ghi nhận 3 ngày nghỉ."], "Chưa tách được mức ảnh hưởng riêng của lịch nghỉ."],
    ]);
    expect(view.apart).toEqual([NOT_ADDED]);
    expect(view.basis!.rows.map((row) => row.key)).toEqual(["promotion", "events"]);
    // No overlap stored here: none said.
    expect(view.basis!.notes[0]).toBe("Mỗi tỷ lệ được ước tính riêng, trên các kỳ khác nhau, và các yếu tố có thể tác động chồng lên nhau, nên không cộng trực tiếp.");
  });

  it("D: one share alone has no note on adding; a price measured is against the price unchanged", () => {
    const one = factorView(forecast({ events: newYear, drivers: [{ key: "events", effect: 0.032 }] }), "cái", TODAY);
    expect([one.items.length, one.apart]).toEqual([1, []]);
    const price = factorView(forecast({ factorMeasurements: [absent("promotion"), measured("events", 0.01), absent("closure"),
      measured("price", -0.05, { priceChange: { date: "2026-12-20", from: 200000, to: 220000 } })] }), "cái", TODAY);
    // A change before the period is "từ" its day, ordered at the period's start.
    expect([price.items[0].when, price.items[0].effect]).toEqual(["từ 20/12", "Ước tính làm dự báo 14 ngày đầu giảm 5% so với khi giá không đổi."]);
  });

  it("H: three kinds absent and events small say so in two lines, the small share only in the basis", () => {
    const view = factorView(forecast({ factorMeasurements: [absent("promotion"), absent("price"), absent("closure"), measured("events", 0.012)] }), "cái", TODAY);
    expect([view.items, view.summary]).toEqual([[], ["Không có khuyến mãi, đổi giá hay lịch nghỉ trong kỳ.", "Ảnh hưởng ước tính của các dịp lễ nhỏ."]]);
    expect(view.basis!.rows).toEqual([{ key: "events", title: "Dịp lễ", context: null, value: "Tăng 1,2%", small: true, scope: "28 ngày · 01/01–28/01" }]);
    // None of the four in the days at all.
    const none = factorView(forecast({ factorMeasurements: [absent("promotion"), absent("price"), absent("closure"), measured("events", 0)] }), "cái", TODAY);
    expect(none.summary).toEqual(["Không có yếu tố nào trong 4 loại (khuyến mãi, dịp lễ, đổi giá, lịch nghỉ) cần ước tính riêng cho kỳ này."]);
    // Only some kinds known absent: never the four.
    const some = factorView(forecast({ factorMeasurements: [absent("promotion"), measured("events", 0)] }), "cái", TODAY);
    expect(some.summary).toEqual(["Không có khuyến mãi trong kỳ."]);
  });

  it("tells a small share, a real 0, a missing base and a result without the kind apart, and never makes 2,96% significant", () => {
    const view = factorView(forecast({
      events: newYear, plannedDiscounts: twoDaysOff(),
      factorMeasurements: [measured("promotion", 0.0296, { daysIn14: 2, daysIn28: 2 }), measured("events", 0), measured("closure", -0.012, { closedDays: 1 })],
    }), "cái", TODAY);
    expect(view.items.map((item) => [item.key, item.effect, item.significant])).toEqual([
      ["promotion", "Ảnh hưởng ước tính nhỏ lên dự báo 14 ngày đầu.", false],
      ["events", "Hệ thống chưa ước tính thấy thay đổi trong kỳ đo.", false],
      ["closure", "Chưa tách được mức ảnh hưởng riêng của lịch nghỉ.", false],
    ]);
    expect(effectWords(0.0296)).toBe("Tăng dưới 3%");
    expect(view.basis!.rows.map((row) => [row.key, row.value, row.small])).toEqual([["promotion", "Tăng dưới 3%", true], ["events", "Không đổi", false]]);
    expect(view.apart).toEqual([]);
    const noBase = factorView(forecast({ events: newYear, factorMeasurements: [notMeasured("events")] }), "cái", TODAY);
    expect([noBase.items[0].effect, noBase.basis]).toEqual(["Chưa tính được mức ảnh hưởng.", null]);
    // A result with the states but none for a promotion the plan has: not known, never absent nor small.
    const contradict = factorView(forecast({ plannedDiscounts: twoDaysOff(), factorMeasurements: [absent("promotion"), measured("events", 0)] }), "cái", TODAY);
    expect(contradict.items[0].effect).toBe("Chưa có thông tin để xác định ảnh hưởng của yếu tố này.");
  });

  it("B (stored before the states, no driver): the event in the days has no estimate of its own, said once, not as none", () => {
    const view = factorView(forecast({ events: [...newYear, tet], drivers: [] }), "chai", TODAY);
    expect(view.items.map((item) => [item.title, item.when, item.effect])).toEqual([["Dịp lễ", "Tết Dương lịch (01/01)", "Chưa có ước tính riêng về ảnh hưởng."]]);
    expect([view.basis, view.legacy]).toEqual([null, true]);
    // Nothing in the days and nothing stored: unknown, never "none".
    expect(factorView(forecast({ drivers: [] }), "chai", TODAY).summary).toEqual(["Chưa có kết quả ước tính riêng cho các yếu tố của dự báo này."]);
  });

  it("I: a promotion or a price change after the 14 measured days is not estimated for its days, with its own days", () => {
    const view = factorView(forecast({
      events: newYear, plannedDiscounts: [...Array<number>(20).fill(0), 0.2, 0.2, ...Array<number>(6).fill(0)],
      factorMeasurements: [measured("promotion", 0, { daysIn14: 0, daysIn28: 2 }), notMeasured("events"),
        measured("price", 0.001, { priceChange: { date: "2027-01-20", from: 100000, to: 90000 } })],
    }), "cái", TODAY);
    expect(view.items.map((item) => [item.title, item.when, item.effect])).toEqual([
      ["Dịp lễ", "Tết Dương lịch (01/01)", "Chưa tính được mức ảnh hưởng."],
      ["Đổi giá bán", "từ 20/01", "Đổi giá sau 14 ngày đầu. Chưa có ước tính riêng về mức ảnh hưởng."],
      ["Khuyến mãi", "21–22/01", "Chưa có ước tính riêng về mức ảnh hưởng."],
    ]);
    expect(view.items[2].facts).toEqual(["Giảm giá 20%.", "Sau 14 ngày đầu."]);
    // The 14 days measured are not the days they happen on: no share of theirs in the basis either.
    expect(view.basis).toBeNull();
    // Without the plan kept: its days counted after the first 14, never "0 days in the first 14".
    const unplanned = factorView(forecast({ factorMeasurements: [measured("promotion", 0, { daysIn14: 0, daysIn28: 4 })] }), "cái", TODAY);
    expect(unplanned.items.map((item) => [item.title, item.facts, item.effect])).toEqual([
      ["Khuyến mãi", ["Có 4 ngày khuyến mãi sau 14 ngày đầu."], "Chưa có ước tính riêng về mức ảnh hưởng."],
    ]);
  });

  it("names the events near the window as near, never in it", () => {
    const view = factorView(forecast({ events: [tet], factorMeasurements: [absent("promotion"), measured("events", 0.05), absent("closure")] }), "cái", TODAY);
    expect([view.items[0].when, view.items[0].effect]).toEqual(["gần kỳ: Tết Nguyên đán (06/02)", "Ước tính ảnh hưởng chung của các dịp lễ làm dự báo 28 ngày tăng 5%."]);
  });

  it("J: a period started or ended before today is said as such, with the forecast's own days", () => {
    const started = factorView(forecast({ drivers: [] }, {}, { asOf: "2026-12-25" }), "cái", TODAY);
    expect(started.period).toBe("Trong kỳ dự báo 26/12–22/01.");
    const ended = factorView(forecast({ drivers: [] }, {}, { asOf: "2026-11-20", stale: true }), "cái", TODAY);
    expect(ended.period).toBe("Các yếu tố dưới đây thuộc kỳ dự báo 21/11–18/12 đã kết thúc.");
    expect(factorView(forecast({ drivers: [] }), "cái", TODAY).period).toBeNull();
  });

  it("E/F: the simpler method says why, once, and what in the days it does not estimate; not the method's name again", () => {
    const view = factorView(forecast({ selectionReason: "LOW_VOLUME", events: newYear, factorMeasurements: [notMeasured("events", "METHOD")] }, { model: "MEAN_28" }), "cái", TODAY);
    expect(view.fallback).toEqual([
      "Mặt hàng bán không thường xuyên, nên hệ thống sử dụng cách tính đơn giản hơn.",
      "Kỳ có Tết Dương lịch (01/01), nhưng phương pháp này chưa có ước tính riêng về ảnh hưởng của dịp này.",
    ]);
    expect(view.fallback.join(" ")).not.toMatch(/trung bình 28 ngày/);
    const worse = factorView(forecast({ selectionReason: "BACKTEST_WORSE", plannedDiscounts: twoDaysOff(), events: newYear }, { model: "MEAN_28" }), "cái", TODAY);
    expect(worse.fallback).toEqual([
      "Trong kỳ kiểm tra, mô hình có sai số lớn hơn cách tính đơn giản, nên hệ thống sử dụng cách tính đơn giản.",
      "Kỳ có khuyến mãi (01–02/01), Tết Dương lịch (01/01), nhưng phương pháp này chưa có ước tính riêng về ảnh hưởng của các yếu tố này.",
    ]);
    // No reason stored: none made up.
    expect(factorView(forecast({ selectionReason: undefined }, { model: "MEAN_28" }), "cái", TODAY).fallback).toEqual([]);
  });

  it("says when there is no forecast or no details, and keeps the deep-discount warning", () => {
    expect(factorView(null).note).toBe("Chưa có dự báo để giải thích các yếu tố ảnh hưởng.");
    expect(factorView(forecast(null)).note).toBe("Chưa có thông tin chi tiết về các yếu tố ảnh hưởng đến dự báo này.");
    expect(factorView(forecast({ warnings: ["PROMOTION_DEPTH_CLIPPED"], drivers: [] })).limits).toHaveLength(1);
  });
});

describe("block 2, part 2: what the shop's own data adjusted", () => {
  const weekday = [0.819, 1.085, 1.089, 1.08, 0.884, 1.018, 1.023];
  /** The weekday factors of 01/01 (a Friday) onwards, each week keeping its total. */
  const weekdayDays = (week = [0.884, 1.018, 1.023, 0.819, 1.085, 1.089, 1.08]) => Array.from({ length: 28 }, (_, index) => week[index % 7] / (week.reduce((a, b) => a + b, 0) / 7));
  /** One consistent world: the days as served are the model's base × the day factor × the level correction. */
  const shop = (multipliers: number[], extra: Partial<Details> = {}, base = 1.4) => forecast({
    adjustments: { weekday }, factorMultipliers: multipliers, calibrationScale: 1,
    correction: { reason: "INCONSISTENT", scale: 1, windows: 6, medianRatio: 1.4 } as Details["correction"], ...extra,
  }, { dailyRates: multipliers.map((value) => base * value * (extra.calibrationScale ?? 1)) });

  it("B: the total moved a little, two days a lot: both said, the days against the forecast before the day factors, no cause given", () => {
    const multipliers = [0.5, 0.509, ...Array<number>(26).fill(1)];
    const part = adjustPart(shop(multipliers, { adjustments: { weekday, events: { gift: { after: 0.5 } } } }), "chai")!;
    expect(part.lines).toEqual(["Sau điều chỉnh, tổng dự báo 28 ngày giảm 1,4 chai (khoảng 4%) so với dự báo gốc."]);
    expect(part.days).toBe("01/01: giảm 50% · 02/01: giảm 49,1%");
    expect(part.links.map((link) => link.target)).toEqual(["shop"]);
    expect(DAYS_NOTE).toBe("So với dự báo trước khi áp dụng điều chỉnh theo ngày.");
    expect(part.lines.join(" ")).not.toMatch(/quà|dịp lễ/);
  });

  it("shows at most two days of 20% and more, the largest, in day order; none under 20% or when every day moved alike", () => {
    const many = [1, 0.75, 1.3, 0.6, ...Array<number>(24).fill(1)];
    expect(adjustPart(shop(many), "cái")!.days).toBe("03/01: tăng 30% · 04/01: giảm 40%");
    expect(adjustPart(shop(weekdayDays()), "cái")!.days).toBeNull();
    expect(adjustPart(shop(flat(0.7)), "cái")!.days).toBeNull();
  });

  it("A/D: the day factors only moved the days: one line, no pair of totals", () => {
    const part = adjustPart(shop(weekdayDays()), "cái")!;
    expect(part.lines).toEqual(["Phân bổ lại lượng dự báo giữa các ngày, không thay đổi tổng 28 ngày."]);
    expect(part.days).toBeNull();
  });

  it("C: the level correction is said with its share and, when its decision matches, its reason; the day factors kept the total", () => {
    const applied = { reason: "APPLIED", scale: 0.7, windows: 6, medianRatio: 0.41 } as Details["correction"];
    const part = adjustPart(shop(weekdayDays(), { calibrationScale: 0.7, correction: applied }, 0.53), "chai")!;
    expect(part.lines).toEqual([
      "Tự điều chỉnh mức bán: giảm 30% trên toàn kỳ.",
      "Các tuần đối chiếu gần đây có số bán ngày thường thấp hơn dự báo gốc.",
      "Yếu tố của cửa hàng chỉ phân bổ lại lượng dự báo giữa các ngày, không thay đổi tổng.",
    ]);
    expect(part.links.map((link) => link.target)).toEqual(["level"]);
    // A decision that does not match the scale served: the share alone, no reason made up.
    const odd = adjustPart(shop(weekdayDays(), { calibrationScale: 0.7, correction: { reason: "INCONSISTENT", scale: 1, windows: 6, medianRatio: 1 } as Details["correction"] }, 0.53), "chai")!;
    expect(odd.lines[0]).toBe("Tự điều chỉnh mức bán: giảm 30% trên toàn kỳ.");
    expect(odd.lines).not.toContain("Các tuần đối chiếu gần đây có số bán ngày thường thấp hơn dự báo gốc.");
  });

  it("E: the simpler method still says its level correction; F: nothing applied, no part at all", () => {
    const applied = { reason: "APPLIED", scale: 0.7, windows: 6, medianRatio: 0.5 } as Details["correction"];
    const mean = forecast({ selectionReason: "LOW_VOLUME", calibrationScale: 0.7, correction: applied, factorMultipliers: flat() }, { model: "MEAN_28", dailyRates: flat(0.125) });
    expect(adjustPart(mean, "chai")!.lines).toEqual(["Tự điều chỉnh mức bán: giảm 30% trên toàn kỳ.", "Các tuần đối chiếu gần đây có số bán ngày thường thấp hơn dự báo gốc."]);
    const plain = forecast({ selectionReason: "LOW_VOLUME", calibrationScale: 1, correction: { reason: "INCONSISTENT", scale: 1, windows: 6, medianRatio: 1 } as Details["correction"], factorMultipliers: flat() }, { model: "MEAN_28" });
    expect(adjustPart(plain, "chai")).toBeNull();
  });

  it("without the day factors stored, says it is adjusted but not by how much, and shows no days", () => {
    const part = adjustPart(forecast({ adjustments: { weekday }, calibrationScale: 0.7, correction: { reason: "APPLIED", scale: 0.7, windows: 6, medianRatio: 0.5 } as Details["correction"] }), "cái")!;
    expect(part.lines[0]).toBe("Tự điều chỉnh mức bán: giảm 30% trên toàn kỳ.");
    expect(part.days).toBeNull();
  });
});
