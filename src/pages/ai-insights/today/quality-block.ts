import type { ForecastDetail, ForecastHistory } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { checkWeeks, comparable } from "../replenishment/forecast-check";
import { LEAN_SHARE } from "../replenishment/forecast-methods";
import { weekSpan, weeksInOneYear } from "./adjust-summary";
import { replayServed, replayWeeks, type CheckMetrics } from "./check-metrics";
import { chanceError, checkVerdict, FULL_CHECK_WEEKS, leanVerdict, LOW_VOLUME_REASON, MIN_CHECK_WEEKS, TRUST_LABELS, type QualityTone } from "./stock-summary";
import { fewSalesNote, trustView } from "./forecast-summary";
import { productMethodRows } from "./forecast-model";
import { weeklyCheck } from "./weekly-check";

/**
 * Block 3 of the forecast tab, "Chất lượng dự báo", as data for the view (round 3). The first layer answers what the owner asks:
 * how much sold a week, how far the forecast was from it, above or below, over how many weeks, and whether the adjustments
 * brought it closer; the chart of the same weeks is shown at once. The verdict is the one `forecastTrust`/`trustView` give
 * (their rule, their thresholds), read from the same `metrics` as every figure here: the re-run weeks (the forecast as served
 * when every week kept it), else the forecasts that were given. Nothing is worked out again from rounded figures, a missing
 * figure is never taken as 0, and the two sources are never mixed.
 */

const num = (value: number, digits = 1) => value.toLocaleString("vi-VN", { maximumFractionDigits: digits });
const round1 = (value: number) => Math.round(value * 10) / 10;
const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const dmy = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
const pct = (share: number, digits = 0) => `${num(Math.abs(share) * 100, digits)}%`;
/** Below this a change of the gap is numeric noise only, not a rule of the business. */
const EQUAL = 1e-9;

/** A checked quantity with its unit: one decimal at most, "Dưới 0,1" for a positive figure that would show as 0. */
export function qtyText(value: number, unit: string): string {
  if (value > 0 && round1(value) === 0) return `Dưới 0,1 ${unit}`;
  return `${num(value)} ${unit}`;
}
const qtyLower = (value: number, unit: string) => qtyText(value, unit).replace(/^Dưới/, "dưới");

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
export const PUBLISHED_LEAD = "Đây là các dự báo 7 ngày đã đưa ra cho cửa hàng, đối chiếu với số bán của đúng tuần đó.";
export const CHART_SOURCE = { REPLAY: "Dự báo được tính lại bằng dữ liệu có trước từng tuần. Chỉ tính những ngày đủ điều kiện kiểm tra.", PUBLISHED: "Dự báo đã đưa ra cho cửa hàng, đối chiếu với số bán của cùng tuần." } as const;
export const WEEKS_RULE = "Bảng chỉ hiển thị những tuần đủ điều kiện kiểm tra. Những ngày hết hàng hoặc chưa rõ tồn kho không được dùng để chấm kết quả.";
export const ROUNDED_NOTE = "Các số đã làm tròn nên mức chênh lệch có thể khác nhẹ.";
export const TOTALS_ROUNDED = "Các số trong bảng đã được làm tròn nên khi cộng lại có thể chênh nhẹ so với dòng tổng.";
export const BOTH_ROUNDED = "Các số trong bảng đã được làm tròn nên khi cộng lại có thể chênh nhẹ so với dòng tổng, và mức chênh lệch của từng tuần có thể khác nhẹ.";
export const NO_DAYS_NOTE = "Kết quả này chưa lưu số ngày được tính của từng tuần.";
/** Beside the chart: the re-run weeks kept only the forecast before the adjustments, so the check is of that forecast. */
export const NOT_SERVED_NOTE = "Kết quả kiểm tra dựa trên dự báo trước điều chỉnh, do chưa lưu đủ số liệu sau điều chỉnh.";
export const RAW_NOTE = "Dự báo gốc là dự báo của mô hình trước khi tự điều chỉnh mức bán, chỉ để đối chiếu; chênh lệch và các chỉ số tính theo dự báo đã đưa ra.";
export const POS_SALES = "Thực bán là số bán tại quầy, chưa trừ hàng trả.";
/** The link to Tab 3's block B: as it is when Tab 3 compares the very weeks of the sentence, else to the weeks whose total moved. */
export const ADJUST_LINK = { SAME: "Xem kết quả trước và sau điều chỉnh →", CHANGED: "Xem riêng các tuần có thay đổi tổng dự báo →" } as const;
export const SCOPE_REPLAY = ["Dự báo của từng tuần được tính lại chỉ bằng dữ liệu có trước tuần đó.", "Chỉ so sánh những ngày còn hàng và có thông tin tồn kho rõ ràng; mỗi tuần cần ít nhất 4 ngày đủ điều kiện."];
export const SCOPE_PARTIAL = "Cả dự báo và thực bán trong một dòng chỉ tính trên các ngày đủ điều kiện.";
export const SCOPE_PUBLISHED = "Chỉ tính các tuần đã kết thúc, có dự báo đưa ra trước ngày đầu tuần và không có ngày hết hàng hoặc chưa rõ tồn kho.";
export const SCOPE_HORIZON = "Kết quả chỉ đánh giá dự báo 7 ngày của mặt hàng này, không phải tỷ lệ chính xác của dự báo 14 hoặc 28 ngày.";
export const NO_SHARE_ZERO = "Không tính được hai tỷ lệ này vì tổng số bán trong các tuần được kiểm tra bằng 0.";
export const NO_SHARE_DATA = "Chưa có đủ số liệu để tính hai tỷ lệ này.";

export const FEW_TEXT = {
  NO_RESULT: "Chưa có đủ dữ liệu kiểm tra chất lượng dự báo.",
  ZERO: { REPLAY: "Không phát sinh số bán trong các ngày được kiểm tra.", PUBLISHED: "Không phát sinh số bán trong các tuần được kiểm tra." },
  ONE_WEEK: "Mới có 1 tuần đủ điều kiện kiểm tra.",
  FEW_WEEKS: "Chưa có đủ số tuần kiểm tra để đánh giá chất lượng dự báo.",
  NO_CONFIDENCE: "Kết quả hiện có chưa đủ thông tin để đánh giá chất lượng dự báo.",
  NO_WEEKS: "Kết quả này chưa lưu số liệu của từng tuần, chỉ có các chỉ số tổng hợp ở phần chi tiết.",
} as const;

export const LARGE_TEXT = "Dự báo còn lệch nhiều so với thực bán trong kỳ kiểm tra.";
export const NEAR_TOTAL = "Tổng lượng gần bằng, nhưng từng tuần vẫn có sai lệch.";

export interface QualityWeekRow {
  key: string;
  /** "22–28/12", with the year when the weeks run over two years. */
  span: string;
  /** "22/12/2026–28/12/2026", for the chart's tooltip. */
  full: string;
  /** "7/7"; "—" when the result did not keep it. */
  days: string;
  predicted: number;
  /** The forecast given, before the level correction, when it differs as shown; reference only. */
  raw: number | null;
  actual: number;
  gap: string;
}

export interface QualityMeasure { key: "mae" | "wape" | "bias"; name: string; value: string; note: string }

export interface QualityMethodRow { key: string; name: string; inUse: boolean; lowest: boolean; wape: string; lean: string }

export interface QualityMethods {
  /** "4 tuần kiểm tra · Kỳ dự báo 7 ngày" when the methods' weeks are not those named at the top; null otherwise. */
  scope: string | null;
  rows: QualityMethodRow[];
  /** Under the table, at most two sentences: why the forecast keeps its method, or the limit of the comparison. */
  lines: string[];
}

export interface QualityBlock {
  label: string | null;
  tone: QualityTone;
  /** The check the block reads: the re-run weeks or the forecasts that were given; null without one. */
  source: "REPLAY" | "PUBLISHED" | null;
  /** "Kiểm tra lại dự báo 7 ngày · 4 tuần · 04/12–31/12/2026"; null without a check to name. */
  scope: string | null;
  /** Why there is not enough to judge, said instead of the two figures; null otherwise. */
  lead: string | null;
  /** The two figures of the first layer, over the same weeks: sold a week and missed by a week. */
  figures: { sold: string; miss: string } | null;
  /** The side (`**…**` marks what to catch first), the large error when no side can be said, then the short check. */
  lines: string[];
  /** The forecast is old and block 1 did not say so. */
  stale: string | null;
  /** Said beside the chart (or under the lines without one): which forecast the check is of, when not the one in use. */
  basis: string | null;
  /** The chart of the weeks, oldest first, shown at once; null without two weeks with something above 0. */
  chart: { rows: QualityWeekRow[]; forecastName: string; source: string; gaps: boolean } | null;
  /** What the adjustments did on the same weeks (null: nothing to say) and whether Tab 3's block B is there to go to. */
  adjust: { text: string | null; link: string | null } | null;
  /** Layer 2, "Xem số liệu kiểm tra chi tiết"; null when there is nothing behind the first layer. */
  detail: {
    lead: string;
    forecastName: string;
    /** Newest first. */
    weeks: QualityWeekRow[];
    withDays: boolean;
    /** The sums of the rows as exact figures, shown like the rows. */
    totals: { forecast: number; actual: number } | null;
    weekNotes: string[];
    measures: QualityMeasure[];
    measureNotes: string[];
    scopeLines: string[];
    notes: string[];
  } | null;
  methods: QualityMethods | null;
}

function follows(weeks: ReadonlyArray<{ from: string; to: string }>): boolean {
  return weeks.every((week, index) => index === 0 || week.from === addDays(weeks[index - 1].to, 1));
}

function measuresOf(metrics: CheckMetrics | null, unit: string, zeroSold: boolean): { list: QualityMeasure[]; notes: string[] } {
  if (!metrics) return { list: [], notes: [] };
  const unknown = "Không xác định";
  const list: QualityMeasure[] = [
    { key: "mae", name: "Mức lệch trung bình (MAE)", value: metrics.mae === null ? unknown : `${qtyText(metrics.mae, unit)}/tuần`, note: "Trung bình mức lệch của từng tuần, không phân biệt cao hay thấp." },
    { key: "wape", name: "Tỷ lệ sai số (WAPE)", value: metrics.wape === null ? unknown : pct(metrics.wape, 1), note: "Tổng mức lệch của các tuần chia cho tổng số thực bán." },
    { key: "bias", name: "Sai lệch tổng lượng (Bias)", value: metrics.biasShare === null ? unknown : leanWords(metrics.biasShare), note: "Tổng dự báo so với tổng số thực bán, có chiều cao hay thấp." },
  ];
  const notes: string[] = [];
  if (metrics.wape === null && metrics.biasShare === null) notes.push(zeroSold ? NO_SHARE_ZERO : NO_SHARE_DATA);
  return { list, notes };
}

/** The weeks of the check, oldest first, as the measures read them. */
interface Week { from: string; to: string; days: number | null; predicted: number; actual: number; raw?: number }

/**
 * The side of the weeks checked, told as what happened on them when the warning rule does not hold: the total gap in units with
 * the weeks above, below and equal; never "usually", never a trend. Null when it cannot be said from the weeks themselves.
 */
function sideOf(weeks: readonly Week[], unit: string): string | null {
  const sold = weeks.reduce((sum, week) => sum + week.actual, 0);
  if (!weeks.length || !(sold > 0)) return null;
  const gap = weeks.reduce((sum, week) => sum + week.predicted - week.actual, 0);
  const above = weeks.filter((week) => week.predicted > week.actual).length;
  const below = weeks.filter((week) => week.predicted < week.actual).length;
  const equal = weeks.length - above - below;
  if (Math.abs(gap / sold) < LEAN_SHARE) return above + below > 0 ? NEAR_TOTAL : null;
  const counts = [above ? `${above} tuần cao hơn` : null, below ? `${below} tuần thấp hơn` : null, equal ? `${equal} tuần bằng nhau` : null].filter(Boolean).join(", ");
  const span = weeks.length === 1 ? "trong tuần kiểm tra" : `trong ${weeks.length} tuần kiểm tra`;
  return `Tổng dự báo ${gap > 0 ? "cao" : "thấp"} hơn thực bán ${qtyLower(Math.abs(gap), unit)} ${span}${weeks.length > 1 ? ` (${counts})` : ""}.`;
}

/**
 * What the adjustments did to the gap. On the very weeks of the first layer when Tab 3 has them all ("Tính trên cả N tuần" when
 * Tab 3 then compares fewer: its link says it shows the changed weeks apart); else on the weeks whose total moved, with how many
 * weeks could be compared when some could not. Null text when there is nothing sound to say; no link without a week to compare.
 */
function adjustOf(detail: ForecastDetail, weeks: readonly Week[], unit: string, judged: boolean): QualityBlock["adjust"] {
  const check = weeklyCheck(detail, unit);
  if (!check || check.m === 0) return null;
  const all = check.rows.filter((row) => row.state !== "MISSING");
  const same = all.length === weeks.length && all.every((row, index) => row.from === weeks[index].from && row.served === weeks[index].predicted && row.actual === weeks[index].actual);
  const changed = check.rows.filter((row) => row.state === "COMPARED");
  const scope = same ? all : changed;
  // Tab 3 compares the weeks whose total moved: the same weeks as the sentence, or fewer.
  const link = same && changed.length < all.length ? ADJUST_LINK.CHANGED : ADJUST_LINK.SAME;
  const change = (scope.reduce((sum, row) => sum + row.after!, 0) - scope.reduce((sum, row) => sum + row.before!, 0)) / scope.length;
  if (!judged || Math.abs(change) < EQUAL) return { text: null, link };
  const each = scope.length > 1 ? " mỗi tuần" : "";
  const amount = Math.abs(change) < 0.1 ? `dưới 0,1 ${unit}` : `khoảng ${qtyText(Math.abs(change), unit)}`;
  if (same) {
    const lead = all.length === 1 ? "Trong tuần kiểm tra" : changed.length < all.length ? `Tính trên cả ${all.length} tuần kiểm tra` : `Trong ${all.length} tuần kiểm tra`;
    const text = Math.abs(change) < 0.1
      ? `${lead}, sau điều chỉnh mức lệch ${change > 0 ? "tăng" : "giảm"} ${amount}${each}.`
      : `${lead}, sau điều chỉnh dự báo lệch ${change > 0 ? "thêm" : "ít hơn"} ${amount}${each}.`;
    return { text, link };
  }
  const compared = check.missing ? `Có ${all.length}/${check.rows.length} tuần đủ số liệu so sánh trước và sau điều chỉnh. ` : "";
  const weeksOf = changed.length === 1 ? "tuần" : `${changed.length} tuần`;
  return { text: `${compared}Trong ${weeksOf} có thay đổi tổng dự báo, mức lệch ${change > 0 ? "tăng" : "giảm"} ${amount}${each}.`, link };
}

const METHOD_NAMES: Record<string, string> = {
  MODEL: "Mô hình AI gốc", MEAN_28: "Trung bình 28 ngày", WEEKDAY_MEAN: "Mức bán ngày thường",
  SES: "Ưu tiên số bán gần đây (SES)", CROSTON_SBA: "Dự báo cho hàng bán không đều (Croston-SBA)",
};

/**
 * The methods scored on the same re-run weeks, the one in use first, the others by their error; the one in use and its own method
 * before the adjustments as one row when every week gave them the same forecast. Why the forecast keeps its method, when another
 * scored lower, in two sentences at most; a lowest named only when it is sound. Never with the forecasts that were given.
 */
function methodsOf(detail: ForecastDetail, metrics: CheckMetrics | null, few: boolean): QualityMethods | null {
  const details = detail.forecast.details;
  const rows = details ? productMethodRows(details.backtest, details.selectionReason) : null;
  if (!rows || !details?.backtest) return null;
  const byModel = details.selectionReason === "MODEL";
  const own = byModel ? "MODEL" : "MEAN_28";
  const weeks = details.backtest.weeks ?? [];
  const same = rows.some((row) => row.method === "SERVED") && weeks.length > 0
    && weeks.every((week) => typeof week.served === "number" && week.served === (byModel ? week.model : week.mean28));
  const kept = rows.filter((row) => !(same && row.method === own));
  if (kept.length < 2) return null;
  const inUseName = (adjusted: boolean) => `Dự báo đang dùng (${byModel ? "mô hình AI" : "trung bình 28 ngày"}${adjusted ? " có điều chỉnh" : ""})`;
  const shownShare = (wape: number) => Math.round(wape * 100);
  const top = Math.min(...kept.map((row) => shownShare(row.wape)));
  const tied = kept.filter((row) => shownShare(row.wape) === top).length > 1;
  const ordered = [...kept].sort((a, b) => (a.inUse === b.inUse ? a.wape - b.wape : a.inUse ? -1 : 1));
  const count = details.backtest.count;
  const lines: string[] = [];
  const used = kept.find((row) => row.inUse);
  const best = [...kept].sort((a, b) => a.wape - b.wape)[0];
  if (few) lines.push("Số bán còn ít nên các tỷ lệ dễ thay đổi.");
  // Lower as the table shows it: two methods at the same shown share are not said apart.
  else if (used && best !== used && shownShare(best.wape) < shownShare(used.wape) && best.method !== "SERVED" && best.method !== "MODEL") {
    const soldPerWeek = metrics?.kind === "BACKTEST" ? metrics.soldPerWeek : null;
    const shaky = count < FULL_CHECK_WEEKS || (!!soldPerWeek && soldPerWeek > 0 && used.wape - best.wape < chanceError(soldPerWeek));
    const name = METHOD_NAMES[best.method] ?? best.label;
    lines.push(best.method === "MEAN_28"
      ? "Trung bình 28 ngày có sai số thấp hơn trong kỳ kiểm tra. Hệ thống chỉ chuyển sang cách tính này khi đạt điều kiện lựa chọn phương pháp."
      : `Trong ${count} tuần kiểm tra, ${name} có sai số thấp hơn nhưng chỉ được dùng để đối chiếu. ${shaky ? "Kỳ kiểm tra còn ngắn, chưa đủ căn cứ để kết luận phương pháp này tiếp tục tốt hơn." : "Sai số thấp hơn trong kỳ này không bảo đảm sẽ thấp hơn ở kỳ tới."}`);
  } else lines.push("Kết quả chỉ phản ánh các tuần đã kiểm tra.");
  return {
    scope: metrics?.kind === "BACKTEST" && metrics.weeks === count ? null : `${count} tuần kiểm tra · Kỳ dự báo 7 ngày`,
    rows: ordered.map((row) => ({
      key: row.method, inUse: row.inUse, lowest: !few && !tied && shownShare(row.wape) === top,
      name: row.method === "SERVED" ? inUseName(!same) : row.inUse ? inUseName(false) : METHOD_NAMES[row.method] ?? row.label,
      wape: `${shownShare(row.wape)}%`, lean: leanWords(row.bias),
    })),
    lines,
  };
}

/**
 * Block 3 from the forecast shown and the check its verdict rests on (`metrics`: the re-run weeks, else the forecasts that were
 * given, `history` for their weeks). `salesStale`: block 1 already says the forecast is old.
 */
export function qualityBlock(detail: ForecastDetail | null, metrics: CheckMetrics | null, loading: boolean, unit = "cái", salesStale = false, history: ForecastHistory | null = null): QualityBlock {
  const trust = trustView(detail, metrics, loading, unit);
  const empty: QualityBlock = { label: trust.label, tone: trust.tone, source: null, scope: null, lead: null, figures: null, lines: [], stale: null, basis: null, chart: null, adjust: null, detail: null, methods: null };
  if (loading) return { ...empty, lines: ["Đang kiểm tra dự báo…"] };
  if (!detail || detail.status !== "OK") return { ...empty, lead: NO_FORECAST_TEXT };

  const source = metrics?.kind === "PUBLISHED" ? "PUBLISHED" : metrics ? "REPLAY" : null;
  const average = trust.method !== null;
  const few = trust.label === TRUST_LABELS.FEW;
  const verdict = checkVerdict(metrics);
  // The weeks of the very check the measures rest on, oldest first; none when only its scores were kept.
  const weeks: Week[] = source === "PUBLISHED"
    ? comparable(checkWeeks(history)).map((week) => ({ from: week.from, to: week.to, days: null, predicted: week.predicted, actual: week.actual, raw: week.raw }))
    : source === "REPLAY" ? replayWeeks(detail) : [];
  const sound = weeks.length > 0 && weeks.length === metrics?.weeks
    && weeks.every((week) => Number.isFinite(week.predicted) && Number.isFinite(week.actual) && week.predicted >= 0 && week.actual >= 0);
  const shown = sound ? weeks : [];
  const served = source === "REPLAY" && replayServed(detail);
  const forecastName = source === "PUBLISHED" ? "Dự báo đã đưa ra" : "Dự báo khi kiểm tra";
  const totalSold = shown.reduce((sum, week) => sum + week.actual, 0);
  const zeroSold = shown.length > 0 && totalSold === 0;
  const zeroAll = zeroSold && shown.every((week) => week.predicted === 0);

  // What was checked: the weeks with a result, from the first to the last of them.
  const gaps = !follows(shown);
  const count = shown.length || metrics?.weeks || 0;
  const from = shown[0]?.from ?? metrics?.from ?? null;
  const to = shown[shown.length - 1]?.to ?? metrics?.to ?? null;
  const range = from && to ? `${dm(from)}–${dmy(to)}` : null;
  const scope = count > 0
    ? [source === "PUBLISHED" ? "Đối chiếu dự báo 7 ngày đã đưa ra" : "Kiểm tra lại dự báo 7 ngày", `${count} tuần${gaps ? " được kiểm tra" : ""}`, range].filter(Boolean).join(" · ")
    : null;

  // Not enough to judge: one reason instead of the figures, the first that holds.
  let lead: string | null = null;
  if (!metrics) lead = FEW_TEXT.NO_RESULT;
  else if (zeroSold || (metrics.wape === null && metrics.mae !== null)) lead = zeroAll ? `${FEW_TEXT.ZERO[source!]} Dự báo khi kiểm tra cũng bằng 0 ở mọi tuần.` : FEW_TEXT.ZERO[source!];
  else if (few) {
    if (verdict === "FEW_UNITS" && shown.length) lead = `Chỉ bán được ${qtyText(totalSold, unit)} trong ${shown.length} tuần được kiểm tra, chưa đủ dữ liệu để đánh giá độ chính xác của dự báo.`;
    else if (verdict === "FEW_UNITS") lead = "Số bán trong các tuần được kiểm tra còn quá ít để đánh giá độ chính xác của dự báo.";
    else if (metrics.weeks === 1) lead = FEW_TEXT.ONE_WEEK;
    else if (metrics.weeks < MIN_CHECK_WEEKS) lead = FEW_TEXT.FEW_WEEKS;
    else if (detail.forecast.confidence === null) lead = FEW_TEXT.NO_CONFIDENCE;
    else lead = FEW_TEXT.NO_RESULT;
  } else if (!shown.length) lead = FEW_TEXT.NO_WEEKS;

  // The two figures, from the same weeks: their mean sales and the official MAE of those weeks.
  const figures = !lead && metrics && metrics.mae !== null && metrics.soldPerWeek ? { sold: qtyText(metrics.soldPerWeek, unit), miss: qtyText(metrics.mae, unit) } : null;

  // The side: the warning the rule found, else what happened on the weeks; the large error only when no side can be said.
  const lines: string[] = [];
  const reasons = [...trust.notes, ...trust.more].filter((reason) => !(average && reason === LOW_VOLUME_REASON));
  const weeksChecked = metrics?.weeks ?? 0;
  const short = weeksChecked >= MIN_CHECK_WEEKS && weeksChecked < FULL_CHECK_WEEKS;
  // Without the weeks, only their scores: the short check still said, and a warning the scores themselves carry.
  if (metrics && (!lead || lead === FEW_TEXT.NO_WEEKS)) {
    const lean = verdict === "FEW_UNITS" || average ? null : leanVerdict(metrics);
    if (trust.label === TRUST_LABELS.OFF && lean && metrics.biasShare !== null && metrics.sameSide != null) {
      lines.push(`Dự báo **${metrics.biasShare > 0 ? "cao" : "thấp"} hơn thực tế ở ${metrics.sameSide}/${metrics.weeks} tuần** được kiểm tra.`);
    } else {
      const side = sideOf(shown, unit);
      if (side) lines.push(side);
      else if (!average && verdict === "LARGE") lines.push(LARGE_TEXT);
    }
    if (short) lines.push(trust.label === TRUST_LABELS.OFF || trust.label === TRUST_LABELS.WATCH ? `Mới kiểm tra ${weeksChecked} tuần.` : `Mới kiểm tra ${weeksChecked} tuần, cần theo dõi thêm.`);
    else if (trust.label === TRUST_LABELS.WATCH && reasons.length) lines.push(reasons.shift()!);
  }

  // The weeks: newest first in the table, oldest first in the chart.
  const withYear = !weeksInOneYear(shown);
  const rows: QualityWeekRow[] = shown.map((week) => ({
    key: week.from, span: weekSpan(week.from, week.to, withYear), full: `${dmy(week.from)}–${dmy(week.to)}`,
    days: week.days === null ? "—" : `${week.days}/7`, predicted: week.predicted, actual: week.actual, gap: gapText(week.predicted, week.actual),
    raw: typeof week.raw === "number" && Number.isFinite(week.raw) && round1(week.raw) !== round1(week.predicted) ? week.raw : null,
  }));
  const chart = rows.length >= 2 && rows.some((row) => row.predicted > 0 || row.actual > 0)
    ? { rows, forecastName, source: CHART_SOURCE[source === "PUBLISHED" ? "PUBLISHED" : "REPLAY"], gaps }
    : null;

  // What the adjustments did: the re-run weeks as served only, never the forecasts that were given.
  const adjust = source === "REPLAY" && served && shown.length ? adjustOf(detail, shown, unit, !few && !lead) : null;

  // Layer 2: the weeks with their exact figures, the measures, how the weeks were checked.
  const partial = source === "REPLAY" && shown.some((week) => week.days !== null && week.days < 7);
  const weekNotes: string[] = [];
  const ruled = source === "REPLAY" && shown.length > 0 && (shown.length < FULL_CHECK_WEEKS || gaps || partial);
  if (ruled) weekNotes.push(WEEKS_RULE);
  if (source === "REPLAY" && shown.some((week) => week.days === null)) weekNotes.push(NO_DAYS_NOTE);
  if (rows.some((row) => row.raw !== null)) weekNotes.push(RAW_NOTE);
  const totals = shown.length > 1 ? { forecast: shown.reduce((sum, week) => sum + week.predicted, 0), actual: totalSold } : null;
  const tenths = (value: number) => Math.round(value * 10);
  const sumsApart = !!totals && (["predicted", "actual"] as const).some((key) => tenths(shown.reduce((sum, week) => sum + week[key], 0)) !== shown.reduce((sum, week) => sum + tenths(week[key]), 0));
  const gapsApart = shown.some((week) => round1(Math.abs(week.predicted - week.actual)) !== round1(Math.abs(round1(week.predicted) - round1(week.actual))));
  if (sumsApart || gapsApart) weekNotes.push(sumsApart && gapsApart ? BOTH_ROUNDED : sumsApart ? TOTALS_ROUNDED : ROUNDED_NOTE);

  const { list: measures, notes: measureNotes } = measuresOf(metrics, unit, zeroSold);
  if (metrics && !zeroSold && (verdict === "FEW_UNITS" || fewSalesNote(metrics, unit))) measureNotes.push(`Khi số bán ít, chênh lệch vài ${unit} có thể tạo ra tỷ lệ sai số và sai lệch tổng lượng rất lớn.`);
  const scopeLines = !metrics ? [] : source === "PUBLISHED"
    ? [SCOPE_PUBLISHED, POS_SALES, SCOPE_HORIZON]
    : [...SCOPE_REPLAY, ...(partial ? [SCOPE_PARTIAL] : []), ...(gaps && range ? [`Không phải mọi tuần trong khoảng ${range} đều được kiểm tra.`] : []), SCOPE_HORIZON];
  const detailPart = metrics && (shown.length || measures.length)
    ? { lead: source === "PUBLISHED" ? PUBLISHED_LEAD : REPLAY_LEAD, forecastName, weeks: [...rows].reverse(), withDays: shown.some((week) => week.days !== null), totals, weekNotes, measures, measureNotes, scopeLines, notes: reasons }
    : null;

  // The methods: only those scored on the same re-run weeks, never set against the forecasts that were given.
  const methods = source === "PUBLISHED" || zeroSold ? null : methodsOf(detail, metrics, few);

  return {
    label: trust.label, tone: trust.tone, source, scope, lead, figures, lines,
    stale: trust.stale && !salesStale ? trust.stale : null,
    basis: source === "REPLAY" && shown.length && !served && !zeroAll ? NOT_SERVED_NOTE : null,
    chart: zeroAll ? null : chart, adjust, detail: detailPart, methods,
  };
}
