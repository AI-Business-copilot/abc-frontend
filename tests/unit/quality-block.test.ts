import { describe, expect, it } from "vitest";

import type { ForecastDetail, ForecastHistory } from "@/api/ai-insights";
import { checkMetrics, replayMetrics, type CheckMetrics } from "@/pages/ai-insights/today/forecast-summary";
import {
  CHART_SOURCE, FEW_TEXT, gapText, NEAR_TOTAL, NO_DAYS_NOTE, NO_FORECAST_TEXT, NO_SHARE_ZERO, NOT_SERVED_NOTE, POS_SALES, PUBLISHED_LEAD, qtyText, qualityBlock, RAW_NOTE, ADJUST_LINK,
  REPLAY_LEAD, ROUNDED_NOTE, SCOPE_HORIZON, SCOPE_PARTIAL, SCOPE_PUBLISHED, SCOPE_REPLAY, TOTALS_ROUNDED, WEEKS_RULE,
} from "@/pages/ai-insights/today/quality-block";
import { LOW_VOLUME_REASON } from "@/pages/ai-insights/today/stock-summary";

type Details = NonNullable<ForecastDetail["forecast"]["details"]>;
type Week = { asOf: string; actual: number; model: number; mean28?: number; days?: number; served?: number };
type Score = { wape: number | null; bias?: number | null };

/** Weeks as the backend gives them, newest first; each asOf is the last known day before the week. */
const week = (asOf: string, actual: number, model: number, extra: Partial<Week> = {}) => ({ asOf, actual, model, mean28: model, weekday: 10, ses: 10, croston: 10, days: 7, ...extra });
const ends = ["2026-12-21", "2026-12-14", "2026-12-07", "2026-11-30", "2026-11-23", "2026-11-16"];
const weeksOf = (pairs: Array<[number, number]>, extra: Partial<Week> = {}) => pairs.map(([actual, model], n) => week(ends[n], actual, model, extra));
/** Weeks with the forecast as served beside the model's: [sold, model, served]. */
const servedOf = (rows: Array<[number, number, number]>) => rows.map(([actual, model, served], n) => week(ends[n], actual, model, { served }));

const scores = { model: { wape: 0.3, bias: 0 }, mean28: { wape: 0.4, bias: 0 }, simple: { weekday: { wape: 0.5, bias: 0 }, ses: { wape: 0.6, bias: 0 }, croston: { wape: 0.7, bias: 0 } } };
const detail = (weeks: ReturnType<typeof week>[] | null, backtest: Record<string, unknown> = {}, details: Partial<Details> = {}, inner: Partial<ForecastDetail["forecast"]> = {}, overrides: Partial<ForecastDetail> = {}): ForecastDetail => ({
  asOf: "2026-12-28", stale: false, status: "OK",
  forecast: {
    model: "LIGHTGBM_V2", dailyRate: 2, totals: { d7: 14, d14: 28, d28: 56 }, wape: null, confidence: "MEDIUM", seriesDays: 90,
    details: {
      quantiles: null, drivers: [], events: [], selectionReason: "MODEL", warnings: [],
      backtest: weeks ? { count: weeks.length, weeks, ...scores, ...backtest } : null,
      ...details,
    } as Details,
    ...inner,
  },
  history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-12-${String(index + 1).padStart(2, "0")}`, units: 2 })),
  ...overrides,
});
const block = (forecast: ForecastDetail, metrics: CheckMetrics | null = replayMetrics(forecast, 2), salesStale = false, history: ForecastHistory | null = null) =>
  qualityBlock(forecast, metrics, false, "cái", salesStale, history);
/** Every text of the first layer, where no share may appear. */
const firstLayer = (view: ReturnType<typeof block>) => [view.scope, view.lead, view.figures?.sold, view.figures?.miss, ...view.lines, view.adjust?.text].filter(Boolean).join(" ");

/** Forecasts that were given, as the backend keeps them: one per week, its 7-day evaluation. */
const published = (weeks: Array<{ start: string; end: string; predicted: number; raw?: number; actual: number | null; status?: "COMPARABLE" | "STOCKOUT" | "PENDING" }>): ForecastHistory => ({
  items: weeks.map((row, index) => ({
    id: `h${index}`, asOf: addDay(row.start, -1), issuedAt: "", finishedAt: null, model: null, modelVersion: null, calibrationScale: 1,
    evaluations: [{
      days: 7 as const, start: row.start, end: row.end, predicted: row.predicted, rawPredicted: row.raw ?? row.predicted, actual: row.actual,
      absoluteError: row.actual === null ? null : Math.abs(row.predicted - row.actual), status: row.status ?? "COMPARABLE", partialStart: false, stockoutDays: 0, unknownDays: 0,
    }],
  })),
});
function addDay(day: string, by: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + by);
  return date.toISOString().slice(0, 10);
}

describe("mục 03 layer 1: the scope, the two figures, the side", () => {
  it("A lean the rule confirms: its side and its weeks in bold, then the short check; no share anywhere on the first layer", () => {
    const lean = block(detail(weeksOf([[10, 14], [10, 14], [10, 14], [10, 14]])));
    expect([lean.label, lean.tone, lean.source, lean.scope]).toEqual(["Cần lưu ý sai lệch", "off", "REPLAY", "Kiểm tra lại dự báo 7 ngày · 4 tuần · 01/12–28/12/2026"]);
    expect(lean.figures).toEqual({ sold: "10 cái", miss: "4 cái" });
    expect(lean.lines).toEqual(["Dự báo **cao hơn thực tế ở 4/4 tuần** được kiểm tra.", "Mới kiểm tra 4 tuần."]);
    expect(lean.lead).toBeNull();
    expect(firstLayer(lean)).not.toMatch(/%/);
  });

  it("below the warning: the weeks as they went, above or below, the total gap in units; never 'usually'", () => {
    const above = block(detail(weeksOf([[10, 11], [10, 9], [10, 11], [10, 12]])));
    expect([above.label, above.figures]).toEqual(["Cần theo dõi thêm", { sold: "10 cái", miss: "1,3 cái" }]);
    expect(above.lines).toEqual(["Tổng dự báo cao hơn thực bán 3 cái trong 4 tuần kiểm tra (3 tuần cao hơn, 1 tuần thấp hơn).", "Mới kiểm tra 4 tuần."]);
    const below = block(detail(weeksOf([[10, 9], [10, 8], [10, 11], [10, 9]])));
    expect(below.lines[0]).toBe("Tổng dự báo thấp hơn thực bán 3 cái trong 4 tuần kiểm tra (1 tuần cao hơn, 3 tuần thấp hơn).");
    // Two weeks, one on each side: the example of the spec, the gap with its tenth.
    const mixed = block(detail(weeksOf([[12, 7.3], [10, 10.6]])));
    expect(mixed.lines[0]).toBe("Tổng dự báo thấp hơn thực bán 4,1 cái trong 2 tuần kiểm tra (1 tuần cao hơn, 1 tuần thấp hơn).");
    expect([above, below, mixed].map(firstLayer).join(" ")).not.toMatch(/thường|xu hướng|%/);
  });

  it("a large error with totals that nearly meet: said as such, not as a lean made up from the bias", () => {
    const near = block(detail(weeksOf([[10, 16], [10, 4], [10, 16], [10, 4]])));
    expect(near.label).toBe("Cần lưu ý sai lệch");
    expect(near.lines).toEqual([NEAR_TOTAL, "Mới kiểm tra 4 tuần."]);
    expect(near.figures).toEqual({ sold: "10 cái", miss: "6 cái" });
  });

  it("six weeks with nothing to point out: the plain label, the side as it went, no short-check line, no rule note", () => {
    const six = block(detail(weeksOf([[10, 10.2], [10, 10.2], [10, 10.2], [10, 10.2], [10, 10.2], [10, 10.2]]), { served: { wape: 0.02, bias: 0.02 } }));
    expect([six.label, six.tone]).toEqual(["Chưa có cảnh báo sai lệch", "clear"]);
    expect(six.lines).toEqual([NEAR_TOTAL]);
    // The weeks kept no forecast as served: said beside the chart, not only deep in the detail.
    expect([six.basis, six.detail?.weekNotes]).toEqual([NOT_SERVED_NOTE, []]);
    expect(six.scope).toBe("Kiểm tra lại dự báo 7 ngày · 6 tuần · 17/11–28/12/2026");
  });

  it("an old forecast is warned here only when block 1 has not said it", () => {
    const old = detail(weeksOf([[10, 11], [10, 11], [10, 11]]), {}, {}, {}, { stale: true });
    expect(block(old, replayMetrics(old, 2), true).stale).toBeNull();
    expect(block(old, replayMetrics(old, 2), false).stale).toBe("Dự báo chưa được cập nhật gần đây. Nên phân tích lại trước khi quyết định nhập hàng.");
  });
});

describe("mục 03: the chart, shown at once with its source", () => {
  it("the same weeks oldest first, named as re-run; the forecasts that were given named as such", () => {
    const view = block(detail(weeksOf([[10, 11], [10, 9], [10, 12]])));
    expect(view.chart?.rows.map((row) => row.key)).toEqual(["2026-12-08", "2026-12-15", "2026-12-22"]);
    expect([view.chart?.forecastName, view.chart?.source, view.chart?.gaps]).toEqual(["Dự báo khi kiểm tra", CHART_SOURCE.REPLAY, false]);
    expect(CHART_SOURCE.REPLAY).toBe("Dự báo được tính lại bằng dữ liệu có trước từng tuần. Chỉ tính những ngày đủ điều kiện kiểm tra.");
  });

  it("no chart for one week, or when the forecast and the sales were all 0", () => {
    expect(block(detail(weeksOf([[6, 5]]))).chart).toBeNull();
    const zero = detail(weeksOf([[0, 0], [0, 0], [0, 0]]), { model: { wape: null, bias: null }, mean28: { wape: null }, simple: { weekday: { wape: null }, ses: { wape: null }, croston: { wape: null } } });
    expect(block(zero).chart).toBeNull();
    expect(block(detail(weeksOf([[0, 2], [0, 2], [0, 2]]))).chart?.rows.length).toBe(3);
  });

  it("weeks that do not follow each other: the chart says so, the scope counts the weeks checked", () => {
    const gappy = block(detail([week("2026-12-21", 4, 5, { days: 4 }), week("2026-12-07", 6, 6), week("2026-11-30", 7, 8)]));
    expect(gappy.chart?.gaps).toBe(true);
    expect(gappy.scope).toBe("Kiểm tra lại dự báo 7 ngày · 3 tuần được kiểm tra · 01/12–28/12/2026");
  });
});

describe("mục 03: not enough to judge", () => {
  it("E few units: how many sold over how many weeks, no figures, no share; the table and the measures behind with their note", () => {
    const few = block(detail(weeksOf([[1, 5], [2, 5], [3, 5], [2, 5]])));
    expect([few.label, few.figures, few.lines]).toEqual(["Chưa đủ dữ liệu kiểm chứng", null, []]);
    expect(few.lead).toBe("Chỉ bán được 8 cái trong 4 tuần được kiểm tra, chưa đủ dữ liệu để đánh giá độ chính xác của dự báo.");
    expect(firstLayer(few)).not.toMatch(/%/);
    expect(few.chart?.rows.length).toBe(4);
    expect(few.detail?.totals).toEqual({ forecast: 20, actual: 8 });
    expect(few.detail?.measureNotes).toEqual(["Khi số bán ít, chênh lệch vài cái có thể tạo ra tỷ lệ sai số và sai lệch tổng lượng rất lớn."]);
    // A small sample: no method tagged lowest, and why the shares move is said.
    expect(few.methods?.rows.some((row) => row.lowest)).toBe(false);
    expect(few.methods?.lines).toEqual(["Số bán còn ít nên các tỷ lệ dễ thay đổi."]);
  });

  it("F the recent average: no verdict of its own, the reason block 2 gives not said again; few units said the same way", () => {
    const average = (pairs: Array<[number, number]>) => detail(weeksOf(pairs), {}, { selectionReason: "LOW_VOLUME" }, { model: "MEAN_28" });
    const counted = block(average([[10, 11], [10, 9], [10, 11], [10, 12]]));
    expect([counted.label, counted.lead]).toEqual([null, null]);
    expect(counted.figures).toEqual({ sold: "10 cái", miss: "1,3 cái" });
    expect(counted.detail?.notes).not.toContain(LOW_VOLUME_REASON);
    expect(block(average([[1, 2], [1, 2], [1, 2], [1, 2]])).lead).toBe("Chỉ bán được 4 cái trong 4 tuần được kiểm tra, chưa đủ dữ liệu để đánh giá độ chính xác của dự báo.");
  });

  it("nothing sold: said so, the shares unknown for one reason; no chart or methods when the forecast was 0 too", () => {
    const zeroScores = { model: { wape: null, bias: null }, mean28: { wape: null }, simple: { weekday: { wape: null }, ses: { wape: null }, croston: { wape: null } } };
    const none = block(detail(weeksOf([[0, 0], [0, 0], [0, 0], [0, 0]]), zeroScores));
    expect([none.label, none.figures, none.chart, none.methods]).toEqual(["Chưa đủ dữ liệu kiểm chứng", null, null, null]);
    expect(none.lead).toBe(`${FEW_TEXT.ZERO.REPLAY} Dự báo khi kiểm tra cũng bằng 0 ở mọi tuần.`);
    expect(none.detail?.measures.map((measure) => measure.value)).toEqual(["0 cái/tuần", "Không xác định", "Không xác định"]);
    expect(none.detail?.measureNotes).toEqual([NO_SHARE_ZERO]);
    const above = block(detail(weeksOf([[0, 2], [0, 2], [0, 2], [0, 2]]), zeroScores));
    expect([above.lead, above.detail?.totals]).toEqual([FEW_TEXT.ZERO.REPLAY, { forecast: 8, actual: 0 }]);
    expect(above.methods).toBeNull();
  });

  it("no forecast, no check, one week, no confidence, still loading: each its own reason, never figures made up", () => {
    expect(qualityBlock(null, null, false)).toMatchObject({ lead: NO_FORECAST_TEXT, figures: null, chart: null, detail: null, methods: null });
    expect(qualityBlock(detail(null, {}, {}, {}, { status: "INSUFFICIENT_DATA" } as never), null, false).lead).toBe(NO_FORECAST_TEXT);
    const nothing = block(detail(null));
    expect([nothing.lead, nothing.scope, nothing.detail, nothing.methods, nothing.chart]).toEqual([FEW_TEXT.NO_RESULT, null, null, null, null]);
    const one = detail(weeksOf([[30, 28]]));
    const single = block(one, replayMetrics(one, 1));
    expect([single.label, single.lead, single.figures, single.chart]).toEqual(["Chưa đủ dữ liệu kiểm chứng", FEW_TEXT.ONE_WEEK, null, null]);
    expect(single.detail?.weeks.length).toBe(1);
    expect(block(detail(weeksOf([[10, 11], [10, 11], [10, 11]]), {}, {}, { confidence: null })).lead).toBe(FEW_TEXT.NO_CONFIDENCE);
    expect(qualityBlock(detail(weeksOf([[10, 11]])), null, true)).toMatchObject({ lines: ["Đang kiểm tra dự báo…"], figures: null, detail: null });
  });
});

describe("mục 03 layer 2: Xem số liệu kiểm tra chi tiết", () => {
  it("figures only from the very weeks the measures rest on, all known; small figures and gaps near 0 said as such", () => {
    expect(qtyText(0.04, "cái")).toBe("Dưới 0,1 cái");
    expect(qtyText(25.94, "cái")).toBe("25,9 cái");
    expect([gapText(6.5, 1), gapText(7.8, 10), gapText(5, 5), gapText(5.02, 5), gapText(4.97, 5)]).toEqual(["Cao hơn 5,5", "Thấp hơn 2,2", "Bằng nhau", "Cao hơn dưới 0,1", "Thấp hơn dưới 0,1"]);
    const forecast = detail(weeksOf([[10, 11], [10, 9], [10, 12]]));
    const metrics = replayMetrics(forecast, 2)!;
    // Measures of other weeks than those kept: no weeks, no chart and no side worked out against them.
    const other = block(forecast, { ...metrics, weeks: 4 });
    expect([other.detail?.weeks, other.chart, other.lead, other.figures]).toEqual([[], null, FEW_TEXT.NO_WEEKS, null]);
    // The short check is still said; no side worked out without the weeks.
    expect(other.lines).toEqual(["Mới kiểm tra 4 tuần."]);
    expect(block(detail(weeksOf([[10, Number.NaN], [10, 9], [10, 12]]))).detail?.totals ?? null).toBeNull();
    // Figures that round apart: the gap is from the exact ones, and said once to differ a little.
    const rounded = block(detail(weeksOf([[1.04, 2.06], [3, 3], [5, 6]])));
    expect(rounded.detail?.weeks.map((row) => row.gap)).toEqual(["Cao hơn 1", "Bằng nhau", "Cao hơn 1"]);
    expect(rounded.detail?.weekNotes).toContain(ROUNDED_NOTE);
  });

  it("newest first, the totals under them, the measures, the rules and the 7-day line; the re-run named as such", () => {
    const view = block(detail(weeksOf([[10, 11], [10, 9], [10, 12]])));
    expect(view.detail?.lead).toBe(REPLAY_LEAD);
    expect(view.detail?.weeks.map((row) => [row.span, row.days, row.predicted, row.actual, row.gap])).toEqual([
      ["22–28/12", "7/7", 11, 10, "Cao hơn 1"], ["15–21/12", "7/7", 9, 10, "Thấp hơn 1"], ["08–14/12", "7/7", 12, 10, "Cao hơn 2"],
    ]);
    expect(view.detail?.totals).toEqual({ forecast: 32, actual: 30 });
    expect(view.detail?.measures.map((measure) => [measure.name, measure.value])).toEqual([
      ["Mức lệch trung bình (MAE)", "1,3 cái/tuần"], ["Tỷ lệ sai số (WAPE)", "13,3%"], ["Sai lệch tổng lượng (Bias)", "Cao hơn 7%"],
    ]);
    expect(view.detail?.scopeLines).toEqual([...SCOPE_REPLAY, SCOPE_HORIZON]);
    // The sold a week of layer 1 is the mean of the same weeks as the table: 30 over 3.
    expect(view.figures?.sold).toBe("10 cái");
  });

  it("a week of 4 days and a week missing in the calendar: no row of 0, the span and the rule as they are", () => {
    const view = block(detail([week("2026-12-21", 4, 5, { days: 4 }), week("2026-12-07", 6, 6), week("2026-11-30", 7, 8)]));
    expect(view.detail?.weeks.map((row) => [row.span, row.days, row.gap])).toEqual([["22–28/12", "4/7", "Cao hơn 1"], ["08–14/12", "7/7", "Bằng nhau"], ["01–07/12", "7/7", "Cao hơn 1"]]);
    expect(view.detail?.weekNotes).toEqual([WEEKS_RULE]);
    expect(view.detail?.scopeLines).toEqual([...SCOPE_REPLAY, SCOPE_PARTIAL, "Không phải mọi tuần trong khoảng 01/12–28/12/2026 đều được kiểm tra.", SCOPE_HORIZON]);
    // Days the result did not keep: a dash, never 7/7, and no days column when no week kept them.
    const older = block(detail(weeksOf([[10, 11], [10, 9]], { days: undefined })));
    expect([older.detail?.withDays, older.detail?.weeks.map((row) => row.days)]).toEqual([false, ["—", "—"]]);
    expect(older.detail?.weekNotes).toContain(NO_DAYS_NOTE);
  });

  it("the rows summed as shown said to differ from the totals when they do", () => {
    // 6,46 + 6,66 + 7,76 + 4,86 = 25,7 above, while the rows read 6,5 + 6,7 + 7,8 + 4,9 = 25,9.
    const apart = block(detail(weeksOf([[1, 6.46], [3, 6.66], [10, 7.76], [8, 4.86]])));
    expect(apart.detail?.totals?.forecast).toBeCloseTo(25.74);
    expect(apart.detail?.weekNotes).toContain(TOTALS_ROUNDED);
    const exact = block(detail(weeksOf([[1, 6.5], [3, 6.7], [10, 7.8], [8, 4.9]])));
    expect(exact.detail?.weekNotes.filter((note) => note.startsWith("Các số"))).toEqual([]);
  });
});

describe("mục 03: the forecasts that were given (H)", () => {
  const history = published([
    { start: "2026-11-30", end: "2026-12-06", predicted: 12, actual: 10 },
    { start: "2026-12-07", end: "2026-12-13", predicted: 9, actual: 11 },
    { start: "2026-12-14", end: "2026-12-20", predicted: 14, raw: 10, actual: 10 },
    { start: "2026-12-21", end: "2026-12-27", predicted: 13, actual: null, status: "PENDING" },
  ]);

  it("their own weeks and scope, named as given; never set against the re-run weeks or the methods; no adjustment link", () => {
    const forecast = detail(null);
    const metrics = checkMetrics(forecast, history);
    expect(metrics).toMatchObject({ kind: "PUBLISHED", weeks: 3 });
    const view = block(forecast, metrics, false, history);
    expect([view.source, view.scope]).toEqual(["PUBLISHED", "Đối chiếu dự báo 7 ngày đã đưa ra · 3 tuần · 30/11–20/12/2026"]);
    expect(view.figures).toEqual({ sold: "10,3 cái", miss: "2,7 cái" });
    expect([view.chart?.forecastName, view.chart?.source]).toEqual(["Dự báo đã đưa ra", CHART_SOURCE.PUBLISHED]);
    expect(view.detail?.lead).toBe(PUBLISHED_LEAD);
    // The forecast given is the one scored; the one before the level correction is beside it for reference only.
    expect(view.detail?.weeks.map((row) => [row.span, row.days, row.predicted, row.raw, row.actual, row.gap])).toEqual([
      ["14–20/12", "—", 14, 10, 10, "Cao hơn 4"], ["07–13/12", "—", 9, null, 11, "Thấp hơn 2"], ["30/11–06/12", "—", 12, null, 10, "Cao hơn 2"],
    ]);
    expect(view.figures?.miss).toBe("2,7 cái");
    expect([view.detail?.withDays, view.detail?.weekNotes, view.detail?.scopeLines]).toEqual([false, [RAW_NOTE], [SCOPE_PUBLISHED, POS_SALES, SCOPE_HORIZON]]);
    expect([view.methods, view.adjust, view.basis]).toEqual([null, null, null]);
  });

  it("a check of other weeks than the history read: no weeks shown against its measures", () => {
    const metrics: CheckMetrics = { kind: "PUBLISHED", weeks: 2, from: "2026-11-16", to: "2026-11-29", mae: 2.5, wape: 0.417, bias: 2.5, biasShare: 0.417, soldPerWeek: 6, sameSide: 2 };
    const view = block(detail(null), metrics, false, history);
    expect([view.detail?.weeks, view.chart, view.lead]).toEqual([[], null, FEW_TEXT.NO_WEEKS]);
    expect(view.scope).toBe("Đối chiếu dự báo 7 ngày đã đưa ra · 2 tuần · 16/11–29/11/2026");
  });
});

describe("mục 03: what the adjustments did, with the link to Tab 3's block B", () => {
  const servedScore = (wape: number, bias = 0): Record<string, Score> => ({ served: { wape, bias } });

  it("worse on the very weeks shown: one sentence with the change a week, and the link", () => {
    const view = block(detail(servedOf([[10, 11, 14], [10, 9, 13], [10, 11, 14], [10, 12, 15]]), servedScore(0.4, 0.4)));
    expect(view.adjust).toEqual({ text: "Trong 4 tuần kiểm tra, sau điều chỉnh dự báo lệch thêm khoảng 2,8 cái mỗi tuần.", link: ADJUST_LINK.SAME });
    // The first layer reads the forecast as served: the same weeks as Tab 3's "after".
    expect(view.figures?.miss).toBe("4 cái");
  });

  it("better: said as less off", () => {
    const view = block(detail(servedOf([[10, 14, 11], [10, 13, 9], [10, 14, 11], [10, 15, 12]]), servedScore(0.13, 0.08)));
    expect(view.adjust).toEqual({ text: "Trong 4 tuần kiểm tra, sau điều chỉnh dự báo lệch ít hơn khoảng 2,8 cái mỗi tuần.", link: ADJUST_LINK.SAME });
  });

  it("a change under 0,1 a week said as such; none at all: the link alone", () => {
    const tiny = block(detail(servedOf([[10, 11, 11.2], [10, 9, 9.2], [10, 11, 11.2], [10, 12, 12.15]]), servedScore(0.13, 0.07)));
    expect(tiny.adjust?.text).toBe("Trong 4 tuần kiểm tra, sau điều chỉnh mức lệch tăng dưới 0,1 cái mỗi tuần.");
    const even = block(detail(servedOf([[10, 11, 11.2], [10, 9, 9.2], [10, 11, 11.2], [10, 12, 11.8]]), servedScore(0.13, 0.08)));
    expect(even.adjust).toEqual({ text: null, link: ADJUST_LINK.SAME });
  });

  it("the very weeks of the first layer when Tab 3 has them all; else only the weeks whose total moved, said by their count", () => {
    const view = block(detail(servedOf([[10, 11, 14], [10, 9, 9], [10, 11, 11], [10, 12, 12]]), servedScore(0.18, 0.1)));
    // Tab 3 compares the one week whose total moved: the sentence says it is on all four, the link that Tab 3 shows them apart.
    expect(view.adjust).toEqual({ text: "Tính trên cả 4 tuần kiểm tra, sau điều chỉnh dự báo lệch thêm khoảng 0,8 cái mỗi tuần.", link: ADJUST_LINK.CHANGED });
    expect(ADJUST_LINK.CHANGED).toBe("Xem riêng các tuần có thay đổi tổng dự báo →");
    // A week whose forecast before the adjustments was not kept: Tab 3 leaves it out, so the first layer's four weeks are not its set.
    const unknownBase = servedOf([[10, 11, 14], [10, 9, 9], [10, 11, 11], [10, 12, 12]]).map((row, n) => (n === 3 ? { ...row, model: null as never, mean28: null as never } : row));
    const subset = block(detail(unknownBase, servedScore(0.18, 0.1)));
    // How many weeks could be compared, so the other three are not read as weeks that did not change.
    expect(subset.adjust).toEqual({ text: "Có 3/4 tuần đủ số liệu so sánh trước và sau điều chỉnh. Trong tuần có thay đổi tổng dự báo, mức lệch tăng khoảng 3 cái.", link: ADJUST_LINK.SAME });
    // Tab 3 shows a week without a forecast as served apart: the sentence keeps to the weeks whose total moved.
    const partial = detail([...servedOf([[10, 11, 14], [10, 9, 9], [10, 11, 11]]), week(ends[3], 10, 12)], servedScore(0.18, 0.1));
    const apart = block(partial, { ...replayMetrics(partial, 2)!, weeks: 4 });
    expect(apart.adjust?.text ?? null).toBe(null);
  });

  it("no adjustment to compare: no sentence and no link; few sold: the link without a sentence", () => {
    expect(block(detail(servedOf([[10, 11, 11], [10, 9, 9], [10, 11, 11]]), servedScore(0.1, 0.03))).adjust).toBeNull();
    expect(block(detail(weeksOf([[10, 11], [10, 9], [10, 11]]))).adjust).toBeNull();
    expect(block(detail(servedOf([[1, 5, 3], [2, 5, 3], [3, 5, 3], [2, 5, 3]]), servedScore(0.6, 0.5))).adjust).toEqual({ text: null, link: ADJUST_LINK.SAME });
  });
});

describe("mục 03 layer 2: So sánh các phương pháp dự báo", () => {
  const served = (): ForecastDetail => {
    const weeks = weeksOf([[1, 4.2], [3, 6.7], [10, 6], [8, 4.9]]).map((row, n) => ({ ...row, served: [6.5, 6.7, 7.8, 4.9][n] }));
    return detail(weeks, {
      model: { wape: 0.74, bias: 0.09 }, mean28: { wape: 0.84, bias: 0.2 }, served: { wape: 0.66, bias: 0.17 },
      simple: { weekday: { wape: 0.68, bias: -0.07 }, ses: { wape: 0.61, bias: 0.49 }, croston: { wape: 0.76, bias: -0.07 } },
    });
  };

  it("the one in use first, the others by error, friendly names; a lower reference method said in two sentences at most", () => {
    const view = block(served());
    expect(view.methods?.rows.map((row) => [row.name, row.wape, row.lean, row.inUse, row.lowest])).toEqual([
      ["Dự báo đang dùng (mô hình AI có điều chỉnh)", "66%", "Cao hơn 17%", true, false],
      ["Ưu tiên số bán gần đây (SES)", "61%", "Cao hơn 49%", false, true],
      ["Mức bán ngày thường", "68%", "Thấp hơn 7%", false, false],
      ["Mô hình AI gốc", "74%", "Cao hơn 9%", false, false],
      ["Dự báo cho hàng bán không đều (Croston-SBA)", "76%", "Thấp hơn 7%", false, false],
      ["Trung bình 28 ngày", "84%", "Cao hơn 20%", false, false],
    ]);
    expect(view.methods?.scope).toBeNull();
    expect(view.methods?.lines).toEqual(["Trong 4 tuần kiểm tra, Ưu tiên số bán gần đây (SES) có sai số thấp hơn nhưng chỉ được dùng để đối chiếu. Kỳ kiểm tra còn ngắn, chưa đủ căn cứ để kết luận phương pháp này tiếp tục tốt hơn."]);
    expect(view.methods!.lines[0].split(". ").length).toBeLessThanOrEqual(2);
  });

  it("G the recent average lower than the model: the condition to switch said, no advice to change", () => {
    const forecast = detail(weeksOf([[10, 11], [10, 9], [10, 11], [10, 12]]), { model: { wape: 0.57, bias: 0.1 }, mean28: { wape: 0.48, bias: 0 } });
    const view = block(forecast);
    expect(view.methods?.rows[0]).toMatchObject({ name: "Dự báo đang dùng (mô hình AI)", inUse: true });
    expect(view.methods?.lines).toEqual(["Trung bình 28 ngày có sai số thấp hơn trong kỳ kiểm tra. Hệ thống chỉ chuyển sang cách tính này khi đạt điều kiện lựa chọn phương pháp."]);
  });

  it("the forecast in use the same as its own method on every week: one row, not two", () => {
    const weeks = servedOf([[10, 11, 11], [10, 9, 9], [10, 11, 11], [10, 12, 12]]);
    const view = block(detail(weeks, { served: { wape: 0.125, bias: 0.08 }, model: { wape: 0.125, bias: 0.08 } }));
    expect(view.methods?.rows.map((row) => row.key)).toEqual(["SERVED", "MEAN_28", "WEEKDAY_MEAN", "SES", "CROSTON_SBA"]);
    expect(view.methods?.rows[0].name).toBe("Dự báo đang dùng (mô hình AI)");
  });

  it("methods tied at the shown share: none tagged alone; the in-use lowest tagged when it is sound", () => {
    const tied = detail(weeksOf([[10, 11], [10, 11], [10, 11]]), { model: { wape: 0.301, bias: 0 }, mean28: { wape: 0.304 } });
    expect(block(tied).methods?.rows.some((row) => row.lowest)).toBe(false);
    const clear = block(detail(weeksOf([[10, 11], [10, 9], [10, 11], [10, 12]])));
    expect(clear.methods?.rows[0]).toMatchObject({ inUse: true, lowest: true });
    expect(clear.methods?.lines).toEqual(["Kết quả chỉ phản ánh các tuần đã kiểm tra."]);
    // A reference method lower only before rounding: the table shows both at 12%, so no sentence says it is lower.
    const close = block(detail(weeksOf([[10, 11], [10, 9], [10, 11], [10, 12]]), { model: { wape: 0.124, bias: 0 }, simple: { weekday: { wape: 0.5, bias: 0 }, ses: { wape: 0.116, bias: 0 }, croston: { wape: 0.7, bias: 0 } } }));
    expect(close.methods?.rows.map((row) => [row.key, row.wape, row.lowest]).slice(0, 2)).toEqual([["MODEL", "12%", false], ["SES", "12%", false]]);
    expect(close.methods?.lines).toEqual(["Kết quả chỉ phản ánh các tuần đã kiểm tra."]);
  });

  it("a method table of other weeks than the first layer says its own scope", () => {
    const forecast = detail(weeksOf([[10, 11], [10, 9], [10, 12]]));
    const view = block(forecast, { ...replayMetrics(forecast, 2)!, weeks: 2 });
    expect(view.methods?.scope).toBe("3 tuần kiểm tra · Kỳ dự báo 7 ngày");
  });
});
