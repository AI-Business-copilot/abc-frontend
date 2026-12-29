import { describe, expect, it } from "vitest";

import type { ForecastDetail } from "@/api/ai-insights";
import { replayMetrics, type CheckMetrics } from "@/pages/ai-insights/today/forecast-summary";
import {
  FEW_TEXT, gapText, LARGE_TEXT, NO_DAYS_NOTE, NO_FORECAST_TEXT, NO_SHARE_ZERO, qtyText, qualityBlock, ROUNDED_NOTE, SCOPE_PARTIAL, SHORT_AFTER_WARNING,
  SHORT_WATCH, TOTALS_ROUNDED, WEEKS_RULE,
} from "@/pages/ai-insights/today/quality-block";
import { LOW_VOLUME_REASON } from "@/pages/ai-insights/today/stock-summary";

type Details = NonNullable<ForecastDetail["forecast"]["details"]>;
type Week = { asOf: string; actual: number; model: number; mean28?: number; days?: number; served?: number };

/** Weeks as the backend gives them, newest first; each asOf is the last known day before the week. */
const week = (asOf: string, actual: number, model: number, extra: Partial<Week> = {}) => ({ asOf, actual, model, mean28: model, weekday: 10, ses: 10, croston: 10, days: 7, ...extra });
const ends = ["2026-12-21", "2026-12-14", "2026-12-07", "2026-11-30", "2026-11-23", "2026-11-16"];
const weeksOf = (pairs: Array<[number, number]>, extra: Partial<Week> = {}) => pairs.map(([actual, model], n) => week(ends[n], actual, model, extra));

const detail = (weeks: ReturnType<typeof week>[] | null, details: Partial<Details> = {}, inner: Partial<ForecastDetail["forecast"]> = {}, overrides: Partial<ForecastDetail> = {}): ForecastDetail => ({
  asOf: "2026-12-28", stale: false, status: "OK",
  forecast: {
    model: "LIGHTGBM_V2", dailyRate: 2, totals: { d7: 14, d14: 28, d28: 56 }, wape: null, confidence: "MEDIUM", seriesDays: 90,
    details: {
      quantiles: null, drivers: [], events: [], selectionReason: "MODEL", warnings: [],
      backtest: weeks ? { count: weeks.length, weeks, model: { wape: 0.3, bias: 0 }, mean28: { wape: 0.4, bias: 0 }, simple: { weekday: { wape: 0.5, bias: 0 }, ses: { wape: 0.6, bias: 0 }, croston: { wape: 0.7, bias: 0 } } } : null,
      ...details,
    } as Details,
    ...inner,
  },
  history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-12-${String(index + 1).padStart(2, "0")}`, units: 2 })),
  ...overrides,
});
const block = (forecast: ForecastDetail, metrics: CheckMetrics | null = replayMetrics(forecast, 2), salesStale = false) => qualityBlock(forecast, metrics, false, "cái", salesStale);

describe("block 3: the verdict, said from the rule as it stands", () => {
  it("a lean the rule confirms: its side and its weeks in bold, one warning even with a large error, then the short check", () => {
    const lean = block(detail(weeksOf([[10, 14], [10, 14], [10, 14], [10, 14]])));
    expect([lean.label, lean.tone, lean.scope]).toEqual(["Cần lưu ý sai lệch", "off", "Kiểm tra lại dự báo 7 ngày · 4 tuần · 01/12–28/12/2026"]);
    expect(lean.lines).toEqual(["Dự báo **cao hơn thực tế ở 4/4 tuần** được kiểm tra.", SHORT_AFTER_WARNING]);
    expect(lean.totals).toEqual({ forecast: "56 cái", actual: "40 cái" });
    expect(lean.mae).toBe("Mức lệch trung bình mỗi tuần kiểm tra: **4 cái**.");
    // No share on the first layer: neither the error nor the lean.
    expect([...lean.lines, lean.mae].join(" ")).not.toMatch(/%/);
    const both = block(detail(weeksOf([[10, 20], [10, 20], [10, 20], [10, 20]])));
    expect(both.lines).toEqual(["Dự báo **cao hơn thực tế ở 4/4 tuần** được kiểm tra.", SHORT_AFTER_WARNING]);
  });

  it("a large error without a lean: no side made up from the bias; the official MAE, totals over the same weeks", () => {
    const large = block(detail(weeksOf([[10, 16], [10, 4], [10, 16], [10, 4]])));
    expect(large.label).toBe("Cần lưu ý sai lệch");
    expect(large.lines).toEqual([LARGE_TEXT, SHORT_AFTER_WARNING]);
    expect(large.totals).toEqual({ forecast: "40 cái", actual: "40 cái" });
    expect(large.mae).toBe("Mức lệch trung bình mỗi tuần kiểm tra: **6 cái**.");
  });

  it("watched for the short check; an error shown as 50% that the rule does not call large keeps its label", () => {
    expect(block(detail(weeksOf([[10, 11], [10, 11], [10, 11], [10, 11]]))).lines).toEqual([SHORT_WATCH]);
    // 8 sold a week, 49,9% off on alternating sides: under the rule's 50%, so watched and not warned.
    const edge = block(detail(weeksOf([[8, 11.9925], [8, 4.0075], [8, 11.9925], [8, 4.0075]])));
    expect([edge.label, edge.lines]).toEqual(["Cần theo dõi thêm", [SHORT_WATCH]]);
    expect(edge.measures.find((measure) => measure.key === "wape")?.value).toBe("49,9%");
  });

  it("six weeks with nothing to point out: the plain label, no praise, no line", () => {
    const six = block(detail(weeksOf([[10, 10.5], [10, 10.5], [10, 10.5], [10, 10.5], [10, 10.5], [10, 10.5]])));
    expect([six.label, six.tone, six.lines, six.weekNotes]).toEqual(["Chưa có cảnh báo sai lệch", "clear", [], []]);
    expect(six.scopeLines[0]).toBe("Chỉ so sánh số liệu của những ngày còn hàng và có thông tin tồn kho rõ ràng.");
  });
});

describe("block 3: not enough to judge", () => {
  it("few units: the reason first, no share and no MAE on the first layer; the measures still there, with their note", () => {
    const few = block(detail(weeksOf([[1, 5], [2, 5], [3, 5], [3, 5]])));
    expect([few.label, few.lead, few.mae, few.lines]).toEqual(["Chưa đủ dữ liệu kiểm chứng", FEW_TEXT.FEW_UNITS, null, []]);
    expect(few.totals).toEqual({ forecast: "20 cái", actual: "9 cái" });
    expect(few.measures.map((measure) => measure.value)).toEqual(["2,8 cái/tuần kiểm tra", "122,2%", "Cao hơn 122%"]);
    expect(few.measureNotes).toEqual(["Khi số bán ít, chênh lệch vài cái có thể tạo ra tỷ lệ sai số và sai lệch tổng lượng rất lớn."]);
    // A small sample: the methods are listed by their figures, none tagged lowest, and why the shares move is said.
    expect(few.methods?.rows.some((row) => row.lowest)).toBe(false);
    expect(few.methods?.lines).toEqual(["Số bán trong kỳ kiểm tra còn ít nên các tỷ lệ dễ thay đổi."]);
  });

  it("nothing sold: said so, the shares unknown for one reason said once; no chart or methods when the forecast was 0 too", () => {
    const zero = detail(weeksOf([[0, 0], [0, 0], [0, 0], [0, 0]]), { backtest: { count: 4, weeks: weeksOf([[0, 0], [0, 0], [0, 0], [0, 0]]), model: { wape: null, bias: null }, mean28: { wape: null }, simple: { weekday: { wape: null }, ses: { wape: null }, croston: { wape: null } } } as never });
    const none = block(zero);
    expect([none.label, none.lead, none.mae, none.chart, none.methods]).toEqual(["Chưa đủ dữ liệu kiểm chứng", FEW_TEXT.ZERO, null, null, null]);
    expect(none.totals).toEqual({ forecast: "0 cái", actual: "0 cái" });
    expect(none.scope).toBe("Kiểm tra lại dự báo 7 ngày · 4 tuần · 01/12–28/12/2026");
    expect(none.measures.map((measure) => measure.value)).toEqual(["0 cái/tuần kiểm tra", "Chưa xác định", "Chưa xác định"]);
    expect(none.measureNotes).toEqual([NO_SHARE_ZERO]);
    // A forecast above 0 against nothing sold: the pair as it is, and the chart has something to show.
    const above = block(detail(weeksOf([[0, 2], [0, 2], [0, 2], [0, 2]])));
    expect([above.lead, above.totals, above.chart?.length]).toEqual([FEW_TEXT.ZERO, { forecast: "8 cái", actual: "0 cái" }, 4]);
    expect(above.measures[0].value).toBe("2 cái/tuần kiểm tra");
  });

  it("no forecast, a single week, no confidence, still loading: each its own reason, never figures made up", () => {
    expect(qualityBlock(null, null, false)).toMatchObject({ lead: NO_FORECAST_TEXT, totals: null, weeks: [], methods: null });
    expect(qualityBlock(detail(null, {}, {}, { status: "INSUFFICIENT_DATA" } as never), null, false).lead).toBe(NO_FORECAST_TEXT);
    const one = detail(weeksOf([[6, 5]]));
    const single = block(one);
    expect([single.label, single.lead, single.weeks.length, single.chart, single.mae]).toEqual(["Chưa đủ dữ liệu kiểm chứng", FEW_TEXT.FEW_WEEKS, 1, null, null]);
    expect(block(detail(null)).lead).toBe(FEW_TEXT.NO_RESULT);
    expect(block(detail(weeksOf([[10, 11], [10, 11], [10, 11]]), {}, { confidence: null })).lead).toBe(FEW_TEXT.NO_CONFIDENCE);
    expect(qualityBlock(detail(weeksOf([[10, 11]])), null, true)).toMatchObject({ lines: ["Đang kiểm tra dự báo…"], totals: null, weeks: [] });
  });

  it("an old forecast is warned here only when block 1 has not said it", () => {
    const old = detail(weeksOf([[10, 11], [10, 11], [10, 11]]), {}, {}, { stale: true });
    expect(block(old, replayMetrics(old, 2), true).stale).toBeNull();
    expect(block(old, replayMetrics(old, 2), false).stale).toBe("Dự báo chưa được cập nhật gần đây. Nên phân tích lại trước khi quyết định nhập hàng.");
  });

  it("the recent average: no verdict of its own when the check counts, and the reason block 2 gives is not said again", () => {
    const average = (pairs: Array<[number, number]>) => detail(weeksOf(pairs), { selectionReason: "LOW_VOLUME" }, { model: "MEAN_28" });
    const counted = block(average([[10, 11], [10, 9], [10, 11], [10, 12]]));
    expect([counted.label, counted.lines, counted.lead]).toEqual([null, [], null]);
    expect(counted.mae).toBe("Mức lệch trung bình mỗi tuần kiểm tra: **1,3 cái**.");
    expect(counted.notes).not.toContain(LOW_VOLUME_REASON);
    expect(block(average([[1, 2], [1, 2], [1, 2], [1, 2]])).lead).toBe(FEW_TEXT.FEW_UNITS);
  });
});

describe("block 3: the figures and the weeks", () => {
  it("totals only from the very weeks the measures rest on, all known; small figures and gaps near 0 said as such", () => {
    expect(qtyText(0.04, "cái")).toBe("Dưới 0,1 cái");
    expect(qtyText(25.94, "cái")).toBe("25,9 cái");
    expect(qtyText(22, "cái")).toBe("22 cái");
    expect([gapText(6.5, 1), gapText(7.8, 10), gapText(5, 5), gapText(5.02, 5), gapText(4.97, 5)]).toEqual(["Cao hơn 5,5", "Thấp hơn 2,2", "Bằng nhau", "Cao hơn dưới 0,1", "Thấp hơn dưới 0,1"]);
    const forecast = detail(weeksOf([[10, 11], [10, 9], [10, 12]]));
    const metrics = replayMetrics(forecast, 2)!;
    // Measures of other weeks than those listed: no totals worked out against them.
    expect(block(forecast, { ...metrics, weeks: 4 }).totals).toBeNull();
    expect(block(detail(weeksOf([[10, Number.NaN], [10, 9], [10, 12]]))).totals).toBeNull();
    // Figures that round apart: the gap is from the exact ones, and said once to differ a little.
    const rounded = block(detail(weeksOf([[1.04, 2.06], [3, 3], [5, 6]])));
    expect(rounded.weeks.map((row) => row.gap)).toEqual(["Cao hơn 1", "Bằng nhau", "Cao hơn 1"]);
    expect(rounded.weekNotes).toContain(ROUNDED_NOTE);
  });

  it("a week of 4 days and a week missing in the calendar: no row of 0, no cause, the span and the rule as they are", () => {
    const gappy = detail([week("2026-12-21", 4, 5, { days: 4 }), week("2026-12-07", 6, 6), week("2026-11-30", 7, 8)]);
    const view = block(gappy);
    expect(view.scope).toBe("Kiểm tra lại dự báo 7 ngày · 3 tuần được kiểm tra · 01/12–28/12/2026");
    expect(view.weeks.map((row) => [row.span, row.days, row.gap])).toEqual([["22–28/12", "4/7", "Cao hơn 1"], ["08–14/12", "7/7", "Bằng nhau"], ["01–07/12", "7/7", "Cao hơn 1"]]);
    expect(view.gaps).toBe(true);
    expect(view.weekNotes).toEqual([WEEKS_RULE]);
    expect(view.scopeLines).toEqual([
      "Mỗi tuần cần ít nhất 4 ngày đủ điều kiện để được kiểm tra.", SCOPE_PARTIAL, "Không phải mọi tuần trong khoảng 01/12–28/12/2026 đều có kết quả kiểm tra.",
      "Kết quả chỉ áp dụng cho dự báo 7 ngày của mặt hàng này, không dùng để đánh giá dự báo 14 hoặc 28 ngày.",
    ]);
    // Days the result did not keep: a dash, never 7/7.
    const older = block(detail(weeksOf([[10, 11], [10, 9]], { days: undefined })));
    expect(older.weeks.map((row) => row.days)).toEqual(["—", "—"]);
    expect(older.weekNotes).toContain(NO_DAYS_NOTE);
  });

  it("the days column only when some week kept its days; the rows summed as shown said to differ from the totals when they do", () => {
    expect(block(detail(weeksOf([[10, 11], [10, 9], [10, 12]], { days: undefined }))).withDays).toBe(false);
    const some = block(detail([week("2026-12-21", 10, 11, { days: 5 }), week("2026-12-14", 10, 9, { days: undefined }), week("2026-12-07", 10, 12, { days: undefined })]));
    expect([some.withDays, some.weeks.map((row) => row.days)]).toEqual([true, ["5/7", "—", "—"]]);
    expect(some.weekNotes).toContain(NO_DAYS_NOTE);
    // 6,46 + 6,66 + 7,76 + 4,86 = 25,7 above, while the rows read 6,5 + 6,7 + 7,8 + 4,9 = 25,9.
    const apart = block(detail(weeksOf([[1, 6.46], [3, 6.66], [10, 7.76], [8, 4.86]])));
    expect(apart.totals?.forecast).toBe("25,7 cái");
    expect(apart.weekNotes).toContain(TOTALS_ROUNDED);
    // Rows that add up as shown: nothing said.
    const exact = block(detail(weeksOf([[1, 6.5], [3, 6.7], [10, 7.8], [8, 4.9]])));
    expect(exact.weekNotes.filter((note) => note.startsWith("Các số"))).toEqual([]);
  });

  it("the table reads the forecast in use as served, not the model before the adjustments", () => {
    const weeks = weeksOf([[1, 4.2], [3, 6.7], [10, 6], [8, 4.9]]).map((row, n) => ({ ...row, served: [6.5, 6.7, 7.8, 4.9][n] }));
    const served = detail(weeks, { backtest: {
      count: 4, weeks, model: { wape: 0.74, bias: 0.09 }, mean28: { wape: 0.84, bias: 0.2 }, served: { wape: 0.66, bias: 0.17 },
      simple: { weekday: { wape: 0.68, bias: -0.07 }, ses: { wape: 0.61, bias: 0.49 }, croston: { wape: 0.76, bias: -0.07 } },
    } as never });
    const view = block(served);
    expect(view.weeks.map((row) => [row.span, row.predicted, row.actual, row.gap])).toEqual([
      ["22–28/12", 6.5, 1, "Cao hơn 5,5"], ["15–21/12", 6.7, 3, "Cao hơn 3,7"], ["08–14/12", 7.8, 10, "Thấp hơn 2,2"], ["01–07/12", 4.9, 8, "Thấp hơn 3,1"],
    ]);
    expect(view.totals).toEqual({ forecast: "25,9 cái", actual: "22 cái" });
    // The methods: lowest first, the one in use named by its kind, no remark on what the adjustments did.
    expect(view.methods?.rows.map((row) => [row.name, row.wape, row.lean, row.inUse, row.lowest])).toEqual([
      ["Làm mượt mũ (SES)", "61%", "Cao hơn 49%", false, true],
      ["Mô hình AI (tính cả điều chỉnh nếu có)", "66%", "Cao hơn 17%", true, false],
      ["Mức bán ngày thường", "68%", "Thấp hơn 7%", false, false],
      ["Mô hình AI gốc", "74%", "Cao hơn 9%", false, false],
      ["Croston-SBA", "76%", "Thấp hơn 7%", false, false],
      ["Trung bình 28 ngày", "84%", "Cao hơn 20%", false, false],
    ]);
    expect(view.methods?.scope).toBeNull();
    expect(view.methods?.lines).toEqual([]);
    expect(view.methods?.choice).toMatch(/^Làm mượt mũ \(SES\) có sai số thấp hơn trong 4 tuần được kiểm tra/);
  });

  it("methods tied at the shown share are said together, none tagged alone", () => {
    const tied = detail(weeksOf([[10, 11], [10, 11], [10, 11]]), {});
    tied.forecast.details!.backtest = { ...tied.forecast.details!.backtest!, model: { wape: 0.301, bias: 0 }, mean28: { wape: 0.304 }, simple: { weekday: { wape: 0.5, bias: 0 }, ses: { wape: 0.6, bias: 0 }, croston: { wape: 0.7, bias: 0 } } };
    const view = block(tied);
    expect(view.methods?.rows.some((row) => row.lowest)).toBe(false);
    expect(view.methods?.lines).toEqual(["Dự báo đang dùng nằm trong nhóm có tỷ lệ sai số thấp nhất trong kỳ này."]);
  });

  it("the forecasts that were given: named as such, no re-run weeks, no totals; the methods keep their own weeks' scope", () => {
    const forecast = detail(weeksOf([[10, 11], [10, 9], [10, 12]]));
    const published: CheckMetrics = { kind: "PUBLISHED", weeks: 2, from: "2026-11-16", to: "2026-11-29", mae: 2.5, wape: 0.417, bias: 2.5, biasShare: 0.417, soldPerWeek: 6, sameSide: 2 };
    const view = block(forecast, published);
    expect([view.published, view.scope, view.totals, view.weeks]).toEqual([true, "Đối chiếu dự báo 7 ngày đã đưa ra · 2 tuần · 16/11–29/11/2026", null, []]);
    expect(view.mae).toBe("Mức lệch trung bình mỗi tuần kiểm tra: **2,5 cái**.");
    expect(view.scopeLines).toEqual(["Kết quả chỉ áp dụng cho dự báo 7 ngày của mặt hàng này, không dùng để đánh giá dự báo 14 hoặc 28 ngày."]);
    expect(view.methods?.scope).toBe("3 tuần kiểm tra · Kỳ dự báo 7 ngày");
  });
});
