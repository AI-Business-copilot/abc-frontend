import { describe, expect, it } from "vitest";

import type { FactorMeasurement, ForecastDetail } from "@/api/ai-insights";
import { adjustSummary, effectWords, factorBlock, NOT_WHOLE } from "@/pages/ai-insights/today/factor-block";

type Details = NonNullable<ForecastDetail["forecast"]["details"]>;
const forecast = (details: Partial<Details> | null = {}, inner: Partial<ForecastDetail["forecast"]> = {}, overrides: Partial<ForecastDetail> = {}): ForecastDetail => ({
  asOf: "2026-12-27", stale: false, status: "OK",
  forecast: {
    model: "LIGHTGBM_V2", dailyRate: 1, totals: { d7: 7, d14: 14, d28: 28 }, wape: null, confidence: "MEDIUM", seriesDays: 200,
    details: details ? ({ quantiles: null, drivers: [], events: [], selectionReason: "MODEL", warnings: [], ...details } as Details) : undefined,
    ...inner,
  },
  history: [], ...overrides,
});
const span = (days: number) => ({ days, from: "2026-12-28", to: days === 14 ? "2027-01-10" : "2027-01-24" });
const measured = (key: FactorMeasurement["key"], effect: number, extra: Partial<FactorMeasurement> = {}): FactorMeasurement =>
  ({ key, status: "MEASURED", effect, ...span(key === "promotion" || key === "price" ? 14 : 28), ...extra });
const absent = (key: FactorMeasurement["key"]): FactorMeasurement => ({ key, status: "ABSENT", ...span(key === "promotion" || key === "price" ? 14 : 28) });
const newYear = [{ id: "new_year", date: "2027-01-01", daysFromOrigin: 4 }];
const allAbsent = () => [absent("promotion"), absent("events"), absent("closure"), absent("price")];

describe("block 2: what the model measured", () => {
  it("lists the shares of 3% or more, the 14-day ones first, neutral and with their own days (NONLUOITRA)", () => {
    const block = factorBlock(forecast({
      events: newYear,
      factorMeasurements: [
        measured("promotion", 0.495, { maxDiscount14: 0.3, daysIn14: 6, daysIn28: 6, overlapDays: 5 }), measured("events", 0.039, { overlapDays: 5 }),
        absent("closure"), absent("price"),
      ],
    }));
    expect(block.significant.map((row) => [row.title, row.context, effectWords(row.effect), row.days])).toEqual([
      ["Khuyến mãi", "Giảm giá đến 30% · 6 ngày trong kỳ đo", "Tăng 49,5%", 14], ["Ảnh hưởng của dịp lễ", "Trong kỳ có Tết Dương lịch (01/01)", "Tăng 3,9%", 28],
    ]);
    expect([block.apart, block.status, block.legacy]).toEqual([true, [], false]);
    // The split of the overlap is said once, in how the shares were measured.
    expect(block.overlap).toBe("Có 5 ngày khuyến mãi trùng dịp lễ.");
    expect(block.how[0]).toBe("Hệ thống thay đổi thông tin của từng yếu tố rồi tính lại dự báo để ước tính mức ảnh hưởng trong kỳ tương ứng.");
    expect(block.how).toContain("Dịp lễ: mô hình được tính lại khi bỏ thông tin về các dịp lễ trong và gần kỳ dự báo, trên 28 ngày. Kết quả phản ánh ảnh hưởng chung của những thông tin này, không tách riêng cho từng dịp lễ.");
    // Two shares in the first layer already say they are not added: not again in the third.
    expect(block.how).not.toContain("Các tỷ lệ không cộng trực tiếp với nhau.");
    expect(block.how.at(-1)).toBe(NOT_WHOLE);
  });

  it("names a price change with both prices and its day, one share without the line on adding (MASCARADAI)", () => {
    const block = factorBlock(forecast({ factorMeasurements: [absent("promotion"), measured("price", 0.15, { priceChange: { date: "2026-12-13", from: 225000, to: 209000 } }), measured("events", 0.012), absent("closure")] }));
    expect(block.significant.map((row) => [row.title, row.context])).toEqual([["Đổi giá bán", "225.000 đ → 209.000 đ · Từ 13/12"]]);
    expect(block.apart).toBe(false);
    // Events measured for every model forecast, but none dated in the days and the share small: nothing to name.
    expect(block.measured.map((row) => row.key)).toEqual(["price"]);
  });

  it("says a small share as under 3% with its days, a real 0 as no change, and never makes 2,96% significant", () => {
    const one = factorBlock(forecast({ events: newYear, factorMeasurements: [absent("promotion"), measured("events", -0.024), absent("closure"), absent("price")] }));
    expect(one.significant).toEqual([]);
    expect(one.status).toEqual(["Dịp lễ: ảnh hưởng ước tính dưới 3% trong kỳ 28 ngày. Trong kỳ có Tết Dương lịch (01/01)."]);
    expect(one.measured.map((row) => effectWords(row.effect))).toEqual(["Giảm 2,4%"]);
    const zero = factorBlock(forecast({ events: newYear, factorMeasurements: [absent("promotion"), measured("events", 0), absent("closure"), absent("price")] }));
    expect(zero.status).toEqual(["Dịp lễ: không làm thay đổi tổng dự báo theo phép đo. Trong kỳ có Tết Dương lịch (01/01)."]);
    const many = factorBlock(forecast({ events: newYear, factorMeasurements: [measured("promotion", 0.02, { daysIn14: 2 }), measured("events", 0.01), absent("closure"), absent("price")] }));
    expect(many.status).toEqual(["Các yếu tố đã đo chỉ làm dự báo thay đổi nhẹ (dưới 3% với từng yếu tố)."]);
    expect(many.how).toContain("Các tỷ lệ không cộng trực tiếp với nhau.");
    expect([effectWords(0.0296), effectWords(0.03), effectWords(-0.004), effectWords(0), effectWords(0.25)]).toEqual(["Tăng dưới 3%", "Tăng 3%", "Giảm dưới 1%", "Không đổi", "Tăng 25%"]);
    const edge = factorBlock(forecast({ events: newYear, factorMeasurements: [absent("promotion"), measured("events", 0.0296), absent("closure"), absent("price")] }));
    expect([edge.significant.length, edge.status]).toEqual([0, ["Dịp lễ: ảnh hưởng ước tính dưới 3% trong kỳ 28 ngày. Trong kỳ có Tết Dương lịch (01/01)."]]);
  });

  it("keeps a factor without a valid measure apart from a small one, each reason in its own words", () => {
    const failed = factorBlock(forecast({ events: newYear, factorMeasurements: [absent("promotion"), { key: "events", status: "NOT_MEASURED", reason: "NO_BASE", ...span(28) }, absent("closure"), absent("price")] }));
    expect(failed.status).toEqual(["Dịp lễ: chưa tính được mức ảnh hưởng. Trong kỳ có Tết Dương lịch (01/01)."]);
    expect(failed.unmeasured.map((row) => [row.state, row.period])).toEqual([["Chưa tính được mức ảnh hưởng", "28 ngày · 28/12–24/01"]]);
    expect(failed.measured).toEqual([]);
    expect(failed.how).toEqual([]);
    const mixed = factorBlock(forecast({
      events: newYear,
      factorMeasurements: [measured("promotion", 0.2, { daysIn14: 3, maxDiscount14: 0.1 }), { key: "events", status: "NOT_MEASURED", reason: "NO_BASE", ...span(28) },
        { key: "closure", status: "NOT_MEASURED", reason: "NO_BASE", ...span(28), closedDays: 2 }, absent("price")],
    }));
    expect(mixed.status).toEqual([
      "Dịp lễ: chưa tính được mức ảnh hưởng. Trong kỳ có Tết Dương lịch (01/01).", "Lịch nghỉ của cửa hàng: chưa tính được mức ảnh hưởng.",
    ]);
    expect(mixed.unmeasured.map((row) => [row.title, row.context])).toEqual([["Ảnh hưởng của dịp lễ", "Trong kỳ có Tết Dương lịch (01/01)"], ["Lịch nghỉ của cửa hàng", "2 ngày nghỉ trong kỳ"]]);
  });

  it("names several events as one group with one share, never a share each", () => {
    const events = [...newYear, { id: "valentine", date: "2027-01-20", daysFromOrigin: 23 }];
    const block = factorBlock(forecast({ events, factorMeasurements: [absent("promotion"), measured("events", 0.05), absent("closure"), absent("price")] }));
    expect(block.significant.map((row) => [row.title, row.context])).toEqual([["Ảnh hưởng của dịp lễ", "Trong kỳ có Tết Dương lịch (01/01), Valentine (20/01)"]]);
  });

  it("says there is nothing to measure only when every kind was checked, and unknown otherwise", () => {
    expect(factorBlock(forecast({ factorMeasurements: allAbsent() })).status).toEqual(["Không có yếu tố khuyến mãi, dịp lễ, đổi giá hoặc lịch nghỉ cần ước tính riêng trong kỳ này."]);
    // A kind left out was not checked: no "none" from it.
    expect(factorBlock(forecast({ factorMeasurements: allAbsent().slice(0, 3) })).status).toEqual(["Chưa có kết quả ước tính riêng cho các yếu tố của dự báo này."]);
    expect(factorBlock(forecast({})).status).toEqual(["Chưa có kết quả ước tính riêng cho các yếu tố của dự báo này."]);
  });

  it("reads a result stored before the states: its shares as they are, any other factor of the days as not in it (TONERCANBA, AOTHUNCO)", () => {
    const old = factorBlock(forecast({ events: newYear }));
    expect([old.legacy, old.status]).toEqual([true, ["Dịp lễ: kết quả đang xem chưa có ước tính riêng. Trong kỳ có Tết Dương lịch (01/01)."]]);
    expect(old.unmeasured.map((row) => row.period)).toEqual(["Chưa lưu"]);
    expect(old.measured).toEqual([]);
    const withShare = factorBlock(forecast({ events: newYear, drivers: [{ key: "events", effect: 0.043 }] }));
    expect(withShare.significant.map((row) => [row.title, row.days, row.from, row.to])).toEqual([["Ảnh hưởng của dịp lễ", 28, "2026-12-28", "2027-01-24"]]);
    // An older promotion share gives the deepest discount of all 28 days, so it is not said to be the measured days'.
    const promo = factorBlock(forecast({ drivers: [{ key: "promotion", effect: 0.4, maxDiscount: 0.3, daysIn14: 6 }] }));
    expect(promo.significant[0].context).toBe("Giảm giá đến 30% trong kỳ dự báo · 6 ngày trong kỳ đo");
  });

  it("for the 28-day mean says why it is used and what is in the days without a share (AOKHOACGIO)", () => {
    const block = factorBlock(forecast({ selectionReason: "LOW_VOLUME", events: newYear }, { model: "MEAN_28" }));
    expect(block).toMatchObject({ byModel: false, fallback: "Mặt hàng bán không thường xuyên, nên dự báo được tính từ mức bán gần đây (28 ngày).", significant: [], measured: [], how: [] });
    expect(block.status).toEqual(["Kỳ dự báo có Tết Dương lịch (01/01). Phương pháp này chưa có ước tính riêng về ảnh hưởng của dịp này."]);
    const fresh = factorBlock(forecast({
      selectionReason: "FEW_CLEAN_DAYS", events: newYear,
      factorMeasurements: [{ key: "promotion", status: "NOT_MEASURED", reason: "METHOD", ...span(14) }, { key: "events", status: "NOT_MEASURED", reason: "METHOD", ...span(28) }, absent("closure"), absent("price")],
    }, { model: "MEAN_28" }));
    expect(fresh.status).toEqual(["Kỳ dự báo có khuyến mãi, Tết Dương lịch (01/01). Phương pháp này chưa có ước tính riêng về ảnh hưởng của các yếu tố này."]);
    expect(fresh.fallback).toBe("Chưa đủ ngày bán hàng phù hợp để sử dụng mô hình, nên hệ thống dự báo theo mức bán gần đây (28 ngày).");
    expect(factorBlock(forecast({ selectionReason: "BACKTEST_WORSE" }, { model: "MEAN_28" })).fallback)
      .toBe("Trong kỳ kiểm tra, mô hình có sai số lớn hơn cách tính thay thế, nên hệ thống sử dụng mức bán trung bình 28 ngày gần nhất.");
    expect(factorBlock(forecast({ selectionReason: "CALENDAR_UNSUPPORTED" }, { model: "MEAN_28" })).fallback)
      .toBe("Kỳ dự báo nằm ngoài phạm vi lịch dịp lễ được hỗ trợ, nên hệ thống sử dụng mức bán trung bình 28 ngày gần nhất.");
  });

  it("says a promotion or a price change after the 14 measured days as not estimated for its days, never as absent", () => {
    const block = factorBlock(forecast({
      factorMeasurements: [measured("promotion", 0.004, { maxDiscount14: 0, daysIn14: 0, daysIn28: 3 }), absent("events"), absent("closure"),
        measured("price", -0.001, { priceChange: { date: "2027-01-15", from: 100000, to: 120000 } })],
    }));
    expect(block.measured).toEqual([]);
    expect(block.status).toEqual([
      "Khuyến mãi chỉ diễn ra sau 14 ngày đầu của kỳ dự báo. Hệ thống chưa có mức ảnh hưởng riêng cho giai đoạn này.",
      "Giá bán đổi từ 15/01, sau 14 ngày đầu của kỳ dự báo. Hệ thống chưa có mức ảnh hưởng riêng cho giai đoạn này.",
    ]);
    expect(block.status).not.toContain("Không có yếu tố khuyến mãi, dịp lễ, đổi giá hoặc lịch nghỉ cần ước tính riêng trong kỳ này.");
    expect(block.unmeasured.map((row) => row.period)).toEqual(["Sau 14 ngày đầu", "Sau 14 ngày đầu"]);
    // A method that measures nothing has its own words, apart from a failed measure.
    const method = factorBlock(forecast({ factorMeasurements: [{ key: "closure", status: "NOT_MEASURED", reason: "METHOD", ...span(28), closedDays: 2 }] }));
    expect(method.unmeasured.map((row) => [row.state, row.period])).toEqual([["Phương pháp này chưa có ước tính riêng", "Không áp dụng"]]);
  });

  it("says when there is no forecast or no details", () => {
    expect(factorBlock(null).note).toBe("Chưa có dự báo để giải thích các yếu tố ảnh hưởng.");
    expect(factorBlock(forecast(null)).note).toBe("Chưa có thông tin chi tiết về các yếu tố ảnh hưởng đến dự báo này.");
  });

  it("keeps the deep-discount warning beside the promotion", () => {
    expect(factorBlock(forecast({ warnings: ["PROMOTION_DEPTH_CLIPPED"] })).limits).toEqual([
      "Mức giảm giá dự kiến vượt quá mức mô hình từng học. Dự báo chỉ tính đến mức giảm giá sâu nhất mà mô hình đã học.",
    ]);
  });
});

describe("block 2: the adjustments applied", () => {
  const level = { correction: { scale: 0.7, reason: "APPLIED" as const, windows: 3, medianRatio: 0.7 } };
  it("gives the 28 days before and after from the adjustment tab's totals, with the change and what is applied (AOTHUNCO)", () => {
    const daily = Array(28).fill(0.7);
    const summary = adjustSummary(forecast({ ...level, factorMultipliers: Array(28).fill(1) } as Partial<Details>, { dailyRates: daily }), "cái");
    expect(summary).toEqual({ pair: { model: "28 cái", served: "19,6 cái" }, change: "Giảm 8,4 cái (30%) so với dự báo gốc", source: "Có Tự điều chỉnh mức bán." });
  });
  it("says a total held or barely moved in one line, and nothing when nothing is applied", () => {
    const week = [1.2, 0.8, 1, 1, 1, 1, 1];
    const shared = { adjustments: { weekday: week }, factorMultipliers: Array.from({ length: 28 }, (_, i) => week[i % 7]), correction: { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1 } } as Partial<Details>;
    const rates = Array.from({ length: 28 }, (_, i) => 2 * week[i % 7]);
    expect(adjustSummary(forecast(shared, { dailyRates: rates }), "cái")).toEqual({ pair: null, change: "Phân bổ lại dự báo theo ngày; tổng 28 ngày không đổi.", source: null });
    expect(adjustSummary(forecast(shared, { dailyRates: rates.map((value, i) => (i === 0 ? value * 1.01 : value)) }), "cái")?.change).toBe("Tổng dự báo 28 ngày thay đổi dưới 1%.");
    expect(adjustSummary(forecast({ adjustments: {}, factorMultipliers: Array(28).fill(1), correction: { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1 } }, { dailyRates: Array(28).fill(1) }), "cái")).toBeNull();
    // The level's scale not known (no correction kept): no total is worked back.
    expect(adjustSummary(forecast({}, { dailyRates: Array(28).fill(1) }), "cái")).toBeNull();
    // Without the days, only what is known to be applied: no pair worked back from the scale.
    expect(adjustSummary(forecast(level as Partial<Details>), "cái")).toEqual({ pair: null, change: "Đang áp dụng Tự điều chỉnh mức bán.", source: null });
    expect(adjustSummary(null, "cái")).toBeNull();
  });
});
