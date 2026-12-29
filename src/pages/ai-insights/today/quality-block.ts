import type { ForecastDetail } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { LEAN_SHARE } from "../replenishment/forecast-methods";
import { weekSpan, weeksInOneYear } from "./adjust-summary";
import { fewSalesNote, replayWeeks, trustView, type CheckMetrics, type ReplayWeek } from "./forecast-summary";
import { bestMethodLine, METHOD_CAUTION, methodChoiceNote, productMethodRows } from "./forecast-model";
import { checkVerdict, FULL_CHECK_WEEKS, leanVerdict, LOW_VOLUME_REASON, MIN_CHECK_WEEKS, TRUST_LABELS, type QualityTone } from "./stock-summary";

/**
 * Block 3 of the forecast tab, "Chất lượng dự báo", as data for the view. The verdict is the one `forecastTrust`/`trustView`
 * give (their rule, their thresholds); here it is only said: what was checked, the forecast and the sales of the weeks checked,
 * the official MAE, one main line, then the weeks, the measures and the methods in their own rows. Nothing is worked out again
 * from rounded figures; a total is only a sum of the very weeks the measures rest on, and a missing figure is never taken as 0.
 */

const num = (value: number, digits = 1) => value.toLocaleString("vi-VN", { maximumFractionDigits: digits });
const round1 = (value: number) => Math.round(value * 10) / 10;
const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const dmy = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
const pct = (share: number, digits = 0) => `${num(Math.abs(share) * 100, digits)}%`;

/** A checked quantity with its unit: one decimal at most, "Dưới 0,1" for a positive figure that would show as 0. */
export function qtyText(value: number, unit: string): string {
  if (value > 0 && round1(value) === 0) return `Dưới 0,1 ${unit}`;
  return `${num(value)} ${unit}`;
}

/** How a week's forecast stood against what sold, in units: "Cao hơn 5,5", "Thấp hơn dưới 0,1", "Bằng nhau". */
export function gapText(predicted: number, actual: number): string {
  const gap = predicted - actual;
  if (gap === 0) return "Bằng nhau";
  const side = gap > 0 ? "Cao hơn" : "Thấp hơn";
  return round1(Math.abs(gap)) === 0 ? `${side} dưới 0,1` : `${side} ${num(Math.abs(gap))}`;
}

/** The lean of the totals, as the method table and the measures say it. */
export function leanWords(share: number): string {
  if (share === 0) return "Bằng nhau";
  if (Math.abs(share) < LEAN_SHARE) return "Gần bằng (lệch dưới 5%)";
  return `${share > 0 ? "Cao hơn" : "Thấp hơn"} ${pct(share)}`;
}

export const NO_FORECAST_TEXT = "Chưa có dự báo cho mặt hàng này nên chưa có kết quả kiểm tra.";
export const REPLAY_LEAD = "Hệ thống dự báo lại từng tuần bằng thông tin có trước tuần đó rồi đối chiếu với số bán thực tế. Đây không phải các dự báo đã đưa ra vào thời điểm đó.";
export const WEEKS_RULE = "Bảng chỉ hiển thị những tuần đủ điều kiện kiểm tra. Những ngày hết hàng hoặc chưa rõ tồn kho không được dùng để chấm kết quả.";
export const ROUNDED_NOTE = "Các số đã làm tròn nên mức chênh lệch có thể khác nhẹ.";
export const TOTALS_ROUNDED = "Các số trong bảng đã được làm tròn nên khi cộng lại có thể chênh nhẹ so với số tổng ở trên.";
export const BOTH_ROUNDED = "Các số trong bảng đã được làm tròn nên khi cộng lại có thể chênh nhẹ so với số tổng ở trên, và mức chênh lệch của từng tuần có thể khác nhẹ.";
export const NO_DAYS_NOTE = "Kết quả này chưa lưu số ngày được tính của từng tuần.";
export const SCOPE_DAYS = "Chỉ so sánh số liệu của những ngày còn hàng và có thông tin tồn kho rõ ràng.";
export const SCOPE_WEEK = "Mỗi tuần cần ít nhất 4 ngày đủ điều kiện để được kiểm tra.";
export const SCOPE_PARTIAL = "Cả dự báo và thực bán trong một dòng chỉ tính trên các ngày đủ điều kiện.";
export const SCOPE_HORIZON = "Kết quả chỉ áp dụng cho dự báo 7 ngày của mặt hàng này, không dùng để đánh giá dự báo 14 hoặc 28 ngày.";
export const NO_SHARE_ZERO = "Không tính được hai tỷ lệ này vì tổng số bán trong các ngày được kiểm tra bằng 0.";
export const NO_SHARE_DATA = "Chưa có đủ số liệu để tính hai tỷ lệ này.";

export const FEW_TEXT = {
  NO_RESULT: "Chưa có đủ kết quả kiểm tra để đánh giá chất lượng dự báo.",
  ZERO: "Không ghi nhận số bán trong các ngày được kiểm tra, nên chưa đủ căn cứ đánh giá chất lượng dự báo.",
  FEW_UNITS: "Số bán trong các tuần được kiểm tra còn quá ít để đánh giá dự báo sát thực tế đến đâu.",
  FEW_WEEKS: "Chưa có đủ số tuần kiểm tra để đánh giá chất lượng dự báo.",
  NO_CONFIDENCE: "Kết quả hiện có chưa đủ thông tin để đánh giá chất lượng dự báo.",
} as const;

export const SHORT_WATCH = "Kỳ kiểm tra còn ngắn, cần theo dõi thêm.";
export const SHORT_AFTER_WARNING = "Kỳ kiểm tra còn ngắn.";
export const LARGE_TEXT = "Dự báo còn lệch nhiều so với thực bán trong kỳ kiểm tra.";

export interface QualityWeekRow {
  key: string;
  /** "22–28/12", with the year when the weeks run over two years. */
  span: string;
  /** "22/12/2026–28/12/2026", for the chart's tooltip. */
  full: string;
  /** "7/7"; "—" when the result did not keep it. */
  days: string;
  predicted: number;
  actual: number;
  gap: string;
}

export interface QualityMeasure { key: "mae" | "wape" | "bias"; name: string; value: string; note: string }

export interface QualityMethodRow { key: string; name: string; inUse: boolean; lowest: boolean; wape: string; lean: string }

export interface QualityBlock {
  label: string | null;
  tone: QualityTone;
  /** "Kiểm tra lại dự báo 7 ngày · 4 tuần · 01/12–28/12/2026"; null without a check to name. */
  scope: string | null;
  /** Why there is not enough to judge, said before the figures; null otherwise. */
  lead: string | null;
  /** The forecast and the sales of the weeks checked, summed over the same weeks the measures rest on; null when not sure. */
  totals: { forecast: string; actual: string } | null;
  /** "Mức lệch trung bình mỗi tuần kiểm tra: **3,6 cái**."; null when there is not enough to judge or no MAE. */
  mae: string | null;
  /** The main line(s) under the figures; `**…**` marks what to catch first. */
  lines: string[];
  /** The forecast is old and block 1 did not say so. */
  stale: string | null;
  /** The re-run weeks, newest first; empty without them. */
  weeks: QualityWeekRow[];
  /** At least one week kept its scored days: the column shows, the others a dash. Without any, no column. */
  withDays: boolean;
  /** The forecasts that were given are the check (no re-run weeks): their own section, their own words. */
  published: boolean;
  /** Under the weeks' table, each said once. */
  weekNotes: string[];
  /** The chart: the weeks oldest first, only with two weeks or more and something above 0; null otherwise. */
  chart: QualityWeekRow[] | null;
  /** The weeks checked do not follow one another. */
  gaps: boolean;
  measures: QualityMeasure[];
  measureNotes: string[];
  scopeLines: string[];
  notes: string[];
  methods: QualityMethods | null;
}

export interface QualityMethods {
  /** "4 tuần kiểm tra · Kỳ dự báo 7 ngày" when the methods' weeks are not those named at the top; null otherwise. */
  scope: string | null;
  rows: QualityMethodRow[];
  /** A tie at the lowest shown share, said once; a note on a small sample. */
  lines: string[];
  caution: string;
  /** Why the forecast keeps its method, when a method only compared scored lower; null without it. */
  choice: string | null;
}

const SERVED_NAMES = { MODEL: "Mô hình AI (tính cả điều chỉnh nếu có)", MEAN: "Trung bình 28 ngày (tính cả điều chỉnh nếu có)" } as const;

function follows(weeks: readonly ReplayWeek[]): boolean {
  return weeks.every((week, index) => index === 0 || week.from === addDays(weeks[index - 1].to, 1));
}

function measuresOf(metrics: CheckMetrics | null, unit: string, zeroSold: boolean): { list: QualityMeasure[]; notes: string[] } {
  if (!metrics) return { list: [], notes: [] };
  const unknown = "Chưa xác định";
  const list: QualityMeasure[] = [
    {
      key: "mae", name: "Mức lệch trung bình (MAE)", value: metrics.mae === null ? unknown : `${qtyText(metrics.mae, unit)}/tuần kiểm tra`,
      note: "Trung bình mức lệch giữa dự báo và thực bán của từng tuần, không phân biệt cao hay thấp.",
    },
    {
      key: "wape", name: "Tỷ lệ sai số (WAPE)", value: metrics.wape === null ? unknown : pct(metrics.wape, 1),
      note: "Tổng mức lệch của từng tuần chia cho tổng số thực bán.",
    },
    {
      key: "bias", name: "Sai lệch tổng lượng (Bias)", value: metrics.biasShare === null ? unknown : leanWords(metrics.biasShare),
      note: "So sánh tổng dự báo với tổng số thực bán trong các tuần được kiểm tra.",
    },
  ];
  const notes: string[] = [];
  if (metrics.wape === null && metrics.biasShare === null) notes.push(zeroSold ? NO_SHARE_ZERO : NO_SHARE_DATA);
  return { list, notes };
}

/**
 * Block 3 from the forecast and the check its verdict rests on (`metrics`: the re-run weeks, else the forecasts that were given).
 * `salesStale`: block 1 already says the forecast is old.
 */
export function qualityBlock(detail: ForecastDetail | null, metrics: CheckMetrics | null, loading: boolean, unit = "cái", salesStale = false): QualityBlock {
  const trust = trustView(detail, metrics, loading, unit);
  const empty: QualityBlock = {
    label: trust.label, tone: trust.tone, scope: null, lead: null, totals: null, mae: null, lines: [], stale: null, weeks: [], withDays: false, published: false,
    weekNotes: [], chart: null, gaps: false, measures: [], measureNotes: [], scopeLines: [], notes: [], methods: null,
  };
  if (loading) return { ...empty, lines: ["Đang kiểm tra dự báo…"] };
  if (!detail || detail.status !== "OK") return { ...empty, lead: NO_FORECAST_TEXT };

  const details = detail.forecast.details;
  const average = trust.method !== null;
  const replay = metrics?.kind === "BACKTEST" ? replayWeeks(detail) : [];
  const shownWeeks = replay.length ? replay : metrics ? [] : replayWeeks(detail);
  const published = metrics?.kind === "PUBLISHED";
  const verdict = checkVerdict(metrics);
  const totalSold = shownWeeks.reduce((sum, week) => sum + week.actual, 0);
  const zeroSold = shownWeeks.length > 0 && totalSold === 0;
  const few = trust.label === TRUST_LABELS.FEW;

  // What was checked: the weeks with a result, from the first to the last of them.
  const gaps = !follows(shownWeeks);
  const count = shownWeeks.length || metrics?.weeks || 0;
  const from = shownWeeks[0]?.from ?? metrics?.from ?? null;
  const to = shownWeeks[shownWeeks.length - 1]?.to ?? metrics?.to ?? null;
  const range = from && to ? `${dm(from)}–${dmy(to)}` : null;
  const scope = count > 0
    ? [published ? "Đối chiếu dự báo 7 ngày đã đưa ra" : "Kiểm tra lại dự báo 7 ngày", `${count} tuần${gaps ? " được kiểm tra" : ""}`, range].filter(Boolean).join(" · ")
    : null;

  // The two totals: sums of the very weeks the measures rest on, all of them finite and known.
  const sound = shownWeeks.length > 0 && shownWeeks.every((week) => Number.isFinite(week.predicted) && Number.isFinite(week.actual) && week.predicted >= 0 && week.actual >= 0)
    && (!metrics || metrics.weeks === shownWeeks.length);
  const totals = sound
    ? { forecast: qtyText(shownWeeks.reduce((sum, week) => sum + week.predicted, 0), unit), actual: qtyText(totalSold, unit) }
    : null;

  // Why there is not enough to judge: one reason, the first that holds.
  let lead: string | null = null;
  if (few) {
    if (!shownWeeks.length && !metrics) lead = FEW_TEXT.NO_RESULT;
    else if (zeroSold || (metrics && metrics.wape === null && metrics.mae !== null)) lead = FEW_TEXT.ZERO;
    else if (verdict === "FEW_UNITS") lead = FEW_TEXT.FEW_UNITS;
    else if (!metrics || metrics.weeks < MIN_CHECK_WEEKS) lead = shownWeeks.length || metrics ? FEW_TEXT.FEW_WEEKS : FEW_TEXT.NO_RESULT;
    else if (detail.forecast.confidence === null) lead = FEW_TEXT.NO_CONFIDENCE;
    else lead = FEW_TEXT.NO_RESULT;
  } else if (!metrics) lead = FEW_TEXT.NO_RESULT;

  const mae = !few && metrics && metrics.mae !== null ? `Mức lệch trung bình mỗi tuần kiểm tra: **${qtyText(metrics.mae, unit)}**.` : null;

  // The main line: the lean the rule found, else the large error, else why it is still watched. The recent average is not judged.
  const reasons = [...trust.notes, ...trust.more].filter((reason) => !(average && reason === LOW_VOLUME_REASON));
  const lines: string[] = [];
  const weeks = metrics?.weeks ?? 0;
  const short = weeks >= MIN_CHECK_WEEKS && weeks < FULL_CHECK_WEEKS;
  if (!few && !average && metrics) {
    const lean = verdict === "FEW_UNITS" ? null : leanVerdict(metrics);
    if (trust.label === TRUST_LABELS.OFF) {
      if (lean && metrics.biasShare !== null) {
        const side = metrics.biasShare > 0 ? "cao" : "thấp";
        lines.push(metrics.sameSide != null
          ? `Dự báo **${side} hơn thực tế ở ${metrics.sameSide}/${metrics.weeks} tuần** được kiểm tra.`
          : `Dự báo có xu hướng ${side} hơn thực tế trong các tuần được kiểm tra.`);
      } else if (verdict === "LARGE") lines.push(LARGE_TEXT);
      if (short) lines.push(SHORT_AFTER_WARNING);
    } else if (trust.label === TRUST_LABELS.WATCH) {
      if (short) lines.push(SHORT_WATCH);
      else if (reasons.length) lines.push(reasons.shift()!);
    }
  }

  // The weeks: newest first in the table, oldest first in the chart.
  const withYear = !weeksInOneYear(shownWeeks);
  const rows: QualityWeekRow[] = shownWeeks.map((week) => ({
    key: week.from, span: weekSpan(week.from, week.to, withYear), full: `${dmy(week.from)}–${dmy(week.to)}`,
    days: week.days === null ? "—" : `${week.days}/7`, predicted: week.predicted, actual: week.actual, gap: gapText(week.predicted, week.actual),
  }));
  const partial = shownWeeks.some((week) => week.days !== null && week.days < 7);
  const weekNotes: string[] = [];
  const ruled = shownWeeks.length > 0 && (shownWeeks.length < FULL_CHECK_WEEKS || gaps || partial);
  if (ruled) weekNotes.push(WEEKS_RULE);
  if (shownWeeks.some((week) => week.days === null)) weekNotes.push(NO_DAYS_NOTE);
  // Rounding said only when it shows: the rows summed as shown against the totals above, a gap against its two figures.
  const tenths = (value: number) => Math.round(value * 10);
  const sumsApart = !!totals && (["predicted", "actual"] as const).some((key) => tenths(shownWeeks.reduce((sum, week) => sum + week[key], 0)) !== shownWeeks.reduce((sum, week) => sum + tenths(week[key]), 0));
  const gapsApart = shownWeeks.some((week) => round1(Math.abs(week.predicted - week.actual)) !== round1(Math.abs(round1(week.predicted) - round1(week.actual))));
  if (sumsApart || gapsApart) weekNotes.push(sumsApart && gapsApart ? BOTH_ROUNDED : sumsApart ? TOTALS_ROUNDED : ROUNDED_NOTE);
  const chart = rows.length >= 2 && rows.some((row) => row.predicted > 0 || row.actual > 0) ? rows : null;

  // The measures, the scope and what else holds the result back, in the deepest layer.
  const { list: measures, notes: measureNotes } = measuresOf(metrics, unit, zeroSold);
  if (metrics && !zeroSold && (verdict === "FEW_UNITS" || fewSalesNote(metrics, unit))) {
    measureNotes.push(`Khi số bán ít, chênh lệch vài ${unit} có thể tạo ra tỷ lệ sai số và sai lệch tổng lượng rất lớn.`);
  }
  const scopeLines = published || !shownWeeks.length
    ? (metrics || shownWeeks.length ? [SCOPE_HORIZON] : [])
    : [
      ...(ruled ? [] : [SCOPE_DAYS]), SCOPE_WEEK, ...(partial ? [SCOPE_PARTIAL] : []),
      ...(gaps && range ? [`Không phải mọi tuần trong khoảng ${range} đều có kết quả kiểm tra.`] : []), SCOPE_HORIZON,
    ];

  // The methods: only those scored on the same re-run weeks, never set against the forecasts that were given.
  let methods: QualityMethods | null = null;
  const methodRows = details ? productMethodRows(details.backtest, details.selectionReason) : null;
  if (methodRows && details?.backtest) {
    const byModel = details.selectionReason === "MODEL";
    const shownShare = (wape: number) => Math.round(wape * 100);
    const top = Math.min(...methodRows.map((row) => shownShare(row.wape)));
    const tied = methodRows.filter((row) => shownShare(row.wape) === top).length > 1;
    const rows = methodRows.map((row) => ({
      key: row.method, inUse: row.inUse, lowest: !few && !tied && shownShare(row.wape) === top,
      name: row.method === "SERVED" ? (byModel ? SERVED_NAMES.MODEL : SERVED_NAMES.MEAN) : row.label,
      wape: `${shownShare(row.wape)}%`, lean: leanWords(row.bias),
    }));
    const lines: string[] = [];
    if (!few && tied) { const tie = bestMethodLine(methodRows); if (tie) lines.push(tie); }
    if (few && verdict === "FEW_UNITS") lines.push("Số bán trong kỳ kiểm tra còn ít nên các tỷ lệ dễ thay đổi.");
    else if (few && details.backtest.count < MIN_CHECK_WEEKS) lines.push(`Mới có ${details.backtest.count} tuần kiểm tra nên các tỷ lệ dễ thay đổi.`);
    const choice = methodChoiceNote(methodRows, details.backtest.count, byModel, metrics?.kind === "BACKTEST" ? metrics.soldPerWeek : null);
    methods = {
      scope: metrics?.kind === "BACKTEST" && metrics.weeks === details.backtest.count ? null : `${details.backtest.count} tuần kiểm tra · Kỳ dự báo 7 ngày`,
      rows, lines, caution: METHOD_CAUTION, choice: choice?.text ?? null,
    };
  }

  return {
    label: trust.label, tone: trust.tone, scope, lead, totals, mae, lines,
    stale: trust.stale && !salesStale ? trust.stale : null,
    weeks: [...rows].reverse(), withDays: shownWeeks.some((week) => week.days !== null), published, weekNotes, chart, gaps, measures, measureNotes, scopeLines, notes: reasons, methods,
  };
}
