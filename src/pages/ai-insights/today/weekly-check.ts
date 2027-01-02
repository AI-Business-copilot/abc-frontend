import type { BacktestWeek, ForecastDetail } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { adjustWeek, decisionCorrection, totalChanged, totalHeld, weekBasisLines, weekSpan, weeksInOneYear, type AdjustWeek } from "./adjust-summary";
import { appliedReasons, levelOffSentence } from "./applied-view";
import { formatDate } from "./describe-finding";
import { levelCorrectionView, type LevelCheck, type LevelCorrectionView } from "./level-correction";
import { leanWords, NO_DAYS_NOTE, qtyText } from "./quality-block";

/**
 * Tab 3's block B, "Kết quả kiểm tra từng tuần", as data for the view: in the weeks the forecast was checked on, did the
 * adjustments bring it closer to what sold — in how many weeks, by how much on average, and week by week.
 *
 * N: the weeks checked. T: those with all three figures (forecast before, after, sold), never filling a missing one with 0.
 * S: the weeks of T whose total the adjustments changed by 1% or more, or raised from 0 (`totalChanged`, the rule as before).
 * A week is closer or farther by its two gaps |forecast − sold| (raw figures, numeric noise only as equal), never by the way
 * the forecast moved. The count of weeks and the mean gap are two answers and both are shown; neither is turned into a verdict.
 */

const round1 = (value: number) => Math.round(value * 10) / 10;
/** Below this a gap's change is taken as none: numeric noise only, not a rule of the business. */
const EQUAL = 1e-9;
const valid = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
const pct = (share: number) => `${Math.round(share * 100).toLocaleString("vi-VN")}%`;
const num = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
/** "0,4", "dưới 0,1": an amount of a change, the unit said beside it. */
const amount = (value: number) => (value > 0 && round1(value) === 0 ? "dưới 0,1" : num(round1(value)));

export type WeekState = "COMPARED" | "HELD" | "SMALL" | "MISSING";
export type WeekMove = "CLOSER" | "FARTHER" | "SAME";

export interface CheckRow {
  asOf: string; from: string; to: string;
  /** "22–28/12", with the year when the weeks span more than one; `fullSpan` always with it. */
  span: string; fullSpan: string;
  /** Days scored, when kept and a real count out of 7; never taken as 7. */
  days: number | null;
  base: number | null; served: number | null; actual: number | null;
  state: WeekState;
  /** The gaps |forecast − sold| before and after, and how the second differs from the first; null outside T. */
  before: number | null; after: number | null; change: number | null;
  /** Closer, farther or the same gap, by the raw gaps; null outside T. */
  move: WeekMove | null;
  /** What the week's result says, without the unit: "Sát hơn 0,4", "Lệch thêm 0,6", "Tổng không đổi"… */
  result: string;
  /** "1,1 → 0,7": the two gaps, for a week of T whose forecast moved. */
  gaps: string | null;
  /** "Đã dùng: tự điều chỉnh mức bán giảm 30% · điều chỉnh theo dữ liệu cửa hàng", only for what the week's record confirms. */
  used: string | null;
  /** The week as the level-decision view reads it, when it has all three figures. */
  week: AdjustWeek | null;
  /** The week's level decision can be opened (it was kept with what it was read from). */
  basis: boolean;
  /** "Bắt đầu/Dừng tự điều chỉnh mức bán", only when both this week's decision and the one before are known. */
  mark: string | null;
}

export interface SideMeasures { mae: string; wape: string; bias: string }
export interface MeasureTable { title: string; maeName: string; before: SideMeasures; after: SideMeasures; notes: string[] }

export interface WeeklyCheck {
  rows: CheckRow[];
  /** The weeks span more than one year, so their dates carry it. */
  withYear: boolean;
  /** N, |T|, |S| and the weeks with a figure missing. */
  total: number; n: number; m: number; missing: number;
  kind: "ONE" | "MANY" | "NONE";
  /** Layer 1: the scope label; for NONE, the one or two sentences instead. */
  head: string | null;
  lines: string[];
  /** The weeks of S closer, farther and at the same gap, the empty kinds left out; over S when it holds two weeks or more. */
  tally: Array<{ move: WeekMove; weeks: number; label: string }>;
  /** The mean gap of S before and after (or the one week's two gaps), with the label over them. */
  pair: { label: string; before: string; after: string } | null;
  verdict: string | null;
  limits: string[];
  /** "Mức chênh được tính từ số liệu chưa làm tròn.", when the shown figures do not make the change by themselves. */
  rounded: string | null;
  /** The same on all of T, when S leaves weeks out; the figures the quality block of Tab 2 works out on the same weeks. */
  allLine: string | null;
  /** The chart of the weeks, oldest first, for ONE and MANY. */
  chart: boolean;
  /** The row to the figures: with each week's basis when any week kept one; none when there is nothing to compare. */
  detail: "BASIS" | "PLAIN" | null;
  /** Totals held every week: block A's current layout may be pointed at (the view decides whether it exists). */
  held: boolean;
  notes: string[];
  measures: MeasureTable[];
}

export const ROUNDED_TEXT = "Mức chênh được tính từ số liệu chưa làm tròn.";
export const ONE_LIMIT = "Chưa đủ số tuần có thay đổi tổng dự báo để đánh giá hiệu quả lâu dài.";
export const JOINT_TEXT = "Kết quả so sánh tác động chung của các điều chỉnh đã dùng trong từng tuần, không tách riêng hiệu quả từng loại.";
export const NO_PROMISE_TEXT = "Kết quả không bảo đảm các điều chỉnh sẽ tiếp tục giúp dự báo tốt hơn trong kỳ tới.";
export const NONE_TEXT = {
  NO_WEEKS: "Chưa có kết quả kiểm tra để đánh giá tác động của điều chỉnh.",
  APPLIED: "Không có điều chỉnh nào được áp dụng trong các tuần được kiểm tra.",
  SMALL: "Không có tuần đủ số liệu nào có tổng dự báo thay đổi từ 1% trở lên.",
  DAYS_NOTE: "Chưa đánh giá được hiệu quả điều chỉnh theo từng ngày từ kết quả theo tuần.",
  NO_PAIR: "Chưa đủ số liệu kiểm tra để so sánh trước và sau điều chỉnh.",
  NO_SERVED: "Kết quả đang xem chưa lưu số liệu dự báo sau điều chỉnh của từng tuần.",
} as const;

/** The mean change of the gap over some weeks of T (after − before, raw): one helper for block B and Tab 2's sentence. */
export function meanGapChange(rows: readonly Pick<CheckRow, "before" | "after">[]): number {
  return (rows.reduce((sum, row) => sum + row.after!, 0) - rows.reduce((sum, row) => sum + row.before!, 0)) / rows.length;
}

const moveOf = (change: number): WeekMove => (Math.abs(change) < EQUAL ? "SAME" : change < 0 ? "CLOSER" : "FARTHER");

/**
 * A week's result: "Sát hơn 0,4", "Lệch thêm dưới 0,1", "Mức lệch không đổi"; "khoảng" when the two rounded gaps shown beside
 * it do not make the change (it is worked out from the raw gaps).
 */
function moveText(before: number, after: number): string {
  const change = after - before;
  const move = moveOf(change);
  if (move === "SAME") return "Mức lệch không đổi";
  const about = Math.abs(change) >= 0.1 && needsRawNote(before, after, change) ? "khoảng " : "";
  return `${move === "CLOSER" ? "Sát hơn" : "Lệch thêm"} ${about}${amount(Math.abs(change))}`;
}

/** The change of the mean gap (or of one week's gap): "Lệch thêm khoảng 0,1 cái mỗi tuần.", "Lệch ít hơn dưới 0,1 cái." */
function verdictText(change: number, unit: string, many: boolean): string {
  if (Math.abs(change) < EQUAL) return many ? "Mức lệch trung bình không đổi." : "Mức lệch không đổi.";
  const each = many ? " mỗi tuần" : "";
  const side = change > 0 ? "thêm" : "ít hơn";
  return Math.abs(change) < 0.1 ? `Lệch ${side} dưới 0,1 ${unit}${each}.` : `Lệch ${side} khoảng ${qtyText(Math.abs(change), unit)}${each}.`;
}

/** The same on all of T, in the words of Tab 2's sentence. */
function allText(rows: readonly CheckRow[], unit: string): string {
  const change = meanGapChange(rows);
  const lead = `Tính trên cả ${rows.length} tuần đủ số liệu so sánh`;
  if (Math.abs(change) < EQUAL) return `${lead}, mức lệch trung bình không đổi.`;
  if (Math.abs(change) < 0.1) return `${lead}, sau điều chỉnh mức lệch ${change > 0 ? "tăng" : "giảm"} dưới 0,1 ${unit} mỗi tuần.`;
  return `${lead}, sau điều chỉnh dự báo lệch ${change > 0 ? "thêm" : "ít hơn"} khoảng ${qtyText(Math.abs(change), unit)} mỗi tuần.`;
}

/** Whether the two shown gaps do not make the change said: they read the same, or their difference is not its rounding. */
function needsRawNote(before: number, after: number, change: number): boolean {
  if (Math.abs(change) < EQUAL) return false;
  if (Math.abs(change) < 0.1) return true;
  return Math.abs((round1(after) - round1(before)) - Math.sign(change) * round1(Math.abs(change))) > 1e-6;
}

const levelMoved = (week: AdjustWeek | null) => week !== null && week.scale !== null && week.scale !== 1;
const known = (week: AdjustWeek | null) => week !== null && week.scale !== null;
const shopMoved = (week: AdjustWeek) => week.shop !== null && Math.abs(week.shop) >= 0.01;
const levelWords = (scale: number) => `${scale > 1 ? "tăng" : "giảm"} ${pct(Math.abs(scale - 1))}`;

/** What the week's own record confirms was used; nothing guessed from the totals. */
function usedText(week: AdjustWeek | null): string | null {
  if (!week) return null;
  const level = levelAsked(week);
  if (level && !week.adjusted && totalHeld(week.base, week.served)) return `Quyết định điều chỉnh đã lưu: ${levelWords(week.scale!)}`;
  const parts: string[] = [];
  if (level) parts.push(`tự điều chỉnh mức bán ${levelWords(week.scale!)}`);
  if (shopMoved(week)) parts.push("điều chỉnh theo dữ liệu cửa hàng");
  return parts.length ? `Đã dùng: ${parts.join(" · ")}` : null;
}

/**
 * The week's kept decision moved the level. It is the very scale sent with that week's re-run (the service works both out
 * with the same rule, the same cut and the same weeks), and the corrections of the past weeks go to the forecast service
 * all together or not at all: a week whose forecast moved had them applied; one that did not move only has the decision kept.
 */
const levelAsked = (week: AdjustWeek) => week.decision?.reason === "APPLIED" && week.scale !== null && week.scale !== 1;

/** Whether weeks follow one another without a week left out between them. */
const apart = (rows: readonly CheckRow[]) => rows.some((row, index) => index > 0 && addDays(rows[index - 1].asOf, 7) < row.asOf);

function measureTable(scope: readonly CheckRow[], unit: string, title: string): MeasureTable {
  const sum = (pick: (row: CheckRow) => number) => scope.reduce((total, row) => total + pick(row), 0);
  const sold = sum((row) => row.actual!);
  const side = (gap: (row: CheckRow) => number, forecast: (row: CheckRow) => number): SideMeasures => ({
    mae: qtyText(sum(gap) / scope.length, unit),
    wape: sold > 0 ? pct(sum(gap) / sold) : "—",
    bias: sold > 0 ? leanWords((sum(forecast) - sold) / sold) : "—",
  });
  return {
    title,
    maeName: scope.length === 1 ? `Mức lệch (MAE trên 1 tuần, ${unit})` : `Mức lệch trung bình mỗi tuần (MAE, ${unit})`,
    before: side((row) => row.before!, (row) => row.base!),
    after: side((row) => row.after!, (row) => row.served!),
    notes: sold > 0 ? [`Tổng thực bán: ${qtyText(sold, unit)}.`] : ["Không tính được tỷ lệ vì tổng thực bán bằng 0."],
  };
}

/** Block B of Tab 3; null without a forecast whose details were kept. */
export function weeklyCheck(detail: ForecastDetail | null, unit: string): WeeklyCheck | null {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  if (!details) return null;
  const raw = details.backtest?.weeks ?? [];
  const byModel = details.selectionReason === "MODEL";
  const past = details.correction?.past;
  const sorted = [...raw].sort((a, b) => a.asOf.localeCompare(b.asOf));
  const spans = sorted.map((week) => ({ from: addDays(week.asOf, 1), to: addDays(week.asOf, 7) }));
  const withYear = !weeksInOneYear(spans);

  const rows: CheckRow[] = sorted.map((week, index) => {
    const base = byModel ? week.model : week.mean28;
    const { from, to } = spans[index];
    const days = typeof week.days === "number" && Number.isInteger(week.days) && week.days >= 1 && week.days <= 7 ? week.days : null;
    const shown = { base: valid(base) ? base : null, served: valid(week.served) ? week.served : null, actual: valid(week.actual) ? week.actual : null };
    const common = { asOf: week.asOf, from, to, span: weekSpan(from, to, withYear), fullSpan: weekSpan(from, to, true), days, ...shown, mark: null };
    if (shown.base === null || shown.served === null || shown.actual === null) {
      return { ...common, state: "MISSING", before: null, after: null, change: null, move: null, result: "Chưa đủ số liệu so sánh", gaps: null, used: null, week: null, basis: false };
    }
    const before = Math.abs(shown.base - shown.actual), after = Math.abs(shown.served - shown.actual);
    const read = adjustWeek({ ...(week as BacktestWeek), served: shown.served, actual: shown.actual, model: byModel ? shown.base : week.model, mean28: byModel ? week.mean28 : shown.base }, byModel, past);
    const state: WeekState = totalChanged(shown.base, shown.served) ? "COMPARED" : totalHeld(shown.base, shown.served) ? "HELD" : "SMALL";
    const result = state === "COMPARED" ? moveText(before, after) : state === "HELD" ? "Tổng không đổi" : "Tổng thay đổi dưới 1%";
    return {
      ...common, state, before, after, change: after - before, move: moveOf(after - before), result,
      gaps: state === "HELD" ? null : `${num(round1(before))} → ${num(round1(after))}`,
      used: usedText(read), week: read, basis: decisionCorrection(read.decision) !== null,
    };
  });
  // A start or stop of the level correction, only when both decisions are known; nothing is read from the totals.
  rows.forEach((row, index) => {
    const prior = rows[index - 1];
    if (!prior || !known(prior.week) || !known(row.week)) return;
    if (!levelMoved(prior.week) && levelMoved(row.week)) row.mark = "Bắt đầu tự điều chỉnh mức bán";
    else if (levelMoved(prior.week) && !levelMoved(row.week)) row.mark = "Dừng tự điều chỉnh mức bán";
  });

  const tRows = rows.filter((row) => row.state !== "MISSING");
  const sRows = rows.filter((row) => row.state === "COMPARED");
  const total = rows.length, n = tRows.length, m = sRows.length, missing = total - n;

  const notes: string[] = [];
  if (missing) notes.push(`Có ${missing} tuần chưa đủ số liệu để so sánh trước và sau điều chỉnh; các tuần này không được tính.`);
  if (sRows.some((row) => row.base === 0)) notes.push("Tuần có dự báo gốc bằng 0 không tính được tỷ lệ thay đổi. Tuần đó vẫn được so sánh vì dự báo sau điều chỉnh lớn hơn 0.");
  if (apart(rows)) notes.push("Các tuần được kiểm tra không liền nhau: không phải mọi tuần trong khoảng thời gian này đều được kiểm tra.");
  const noDays = rows.filter((row) => row.days === null).length;
  const pastKept = tRows.filter((row) => row.week?.decision).length;
  // Both missing for every week: one sentence.
  if (noDays === total && n > 0 && pastKept === 0) notes.push("Kết quả này chưa lưu số ngày được tính và căn cứ điều chỉnh của từng tuần.");
  else {
    if (noDays && total) notes.push(noDays === total ? NO_DAYS_NOTE : "Kết quả này chưa lưu số ngày được tính của một số tuần.");
    if (pastKept < n) notes.push(pastKept === 0 ? "Kết quả này chưa lưu căn cứ điều chỉnh của từng tuần." : "Một số tuần chưa lưu căn cứ điều chỉnh.");
  }

  const base = { rows, withYear, total, n, m, missing, notes };
  const none = { kind: "NONE" as const, head: null, tally: [], pair: null, verdict: null, limits: [], rounded: null, allLine: null, chart: false, detail: null, held: false, measures: [] };

  if (m === 0) {
    if (total === 0) return { ...base, ...none, lines: [NONE_TEXT.NO_WEEKS] };
    if (n === 0) return { ...base, ...none, lines: rows.every((row) => row.served === null) ? [NONE_TEXT.NO_PAIR, NONE_TEXT.NO_SERVED] : [NONE_TEXT.NO_PAIR] };
    const held = tRows.every((row) => row.state === "HELD");
    // Without the model nothing could have moved the days: with every decision known as not applied, nothing was adjusted.
    if (held && !missing && !byModel && tRows.every((row) => row.week?.scale === 1)) return { ...base, ...none, lines: [NONE_TEXT.APPLIED] };
    if (held) {
      const lead = missing
        ? `Tổng dự báo không thay đổi ở ${n}/${total} tuần đủ số liệu so sánh.`
        : n === 1 ? "Tổng dự báo không thay đổi trong tuần được kiểm tra." : `Tổng dự báo không thay đổi trong cả ${n} tuần được kiểm tra.`;
      return { ...base, ...none, held: byModel, lines: byModel ? [lead, NONE_TEXT.DAYS_NOTE] : [lead] };
    }
    return { ...base, ...none, lines: [NONE_TEXT.SMALL, allText(tRows, unit)] };
  }

  // A week from a base of 0 has no share of change: the scope names it instead of claiming 1% for every week.
  const fromZero = sRows.some((row) => row.base === 0);
  const onlyZero = sRows.every((row) => row.base === 0);
  const rule = onlyZero ? "có tổng dự báo tăng từ 0" : fromZero ? "có tổng dự báo thay đổi từ 1% trở lên hoặc tăng từ 0" : "có tổng dự báo thay đổi từ 1% trở lên";
  const sold = sRows.reduce((sum, row) => sum + row.actual!, 0);
  const measures = [measureTable(sRows, unit, `Trên ${m} tuần ${rule}`)];
  if (n > m) measures.push(measureTable(tRows, unit, `Trên cả ${n} tuần đủ số liệu so sánh`));
  const shared = {
    lines: [], chart: true, held: false, measures, detail: rows.some((row) => row.basis) ? "BASIS" as const : "PLAIN" as const,
  };
  const partial = missing ? `Trong ${total} tuần kiểm tra, ${n} tuần đủ số liệu so sánh; ${m} tuần ${rule}.` : null;

  if (m === 1) {
    const [week] = sRows;
    const change = week.change!;
    const head = partial
      ?? (n === 1 ? `1 tuần kiểm tra · ${week.base === 0 ? "Tổng dự báo tăng từ 0" : "Tổng dự báo thay đổi từ 1% trở lên"}` : `Chỉ 1/${n} tuần ${rule}.`);
    return {
      ...base, ...shared, kind: "ONE", head, tally: [],
      pair: { label: `Mức lệch tuần ${week.span}`, before: qtyText(week.before!, unit), after: qtyText(week.after!, unit) },
      verdict: verdictText(change, unit, false),
      limits: [ONE_LIMIT, ...(week.actual === 0 ? ["Tuần này không ghi nhận số bán ở những ngày được tính."] : [])],
      rounded: needsRawNote(week.before!, week.after!, change) ? ROUNDED_TEXT : null,
      allLine: n > m ? allText(tRows, unit) : null,
    };
  }

  const count = (move: WeekMove) => sRows.filter((row) => row.move === move).length;
  const [closer, farther, same] = [count("CLOSER"), count("FARTHER"), count("SAME")];
  const tally = ([["CLOSER", closer, "Dự báo sát hơn"], ["FARTHER", farther, "Dự báo lệch thêm"], ["SAME", same, "Mức lệch không đổi"]] as const)
    .filter(([, weeks]) => weeks > 0).map(([move, weeks, label]) => ({ move, weeks, label }));
  const meanBefore = sRows.reduce((sum, row) => sum + row.before!, 0) / m;
  const meanAfter = sRows.reduce((sum, row) => sum + row.after!, 0) / m;
  const change = meanGapChange(sRows);
  return {
    ...base, ...shared, kind: "MANY",
    head: partial ?? `${n} tuần kiểm tra · ${m === n ? `Cả ${n} tuần` : `${m} tuần`} ${rule}`,
    tally,
    pair: { label: "Mức lệch trung bình mỗi tuần", before: qtyText(meanBefore, unit), after: qtyText(meanAfter, unit) },
    verdict: verdictText(change, unit, true),
    limits: sold === 0 ? ["Các tuần so sánh không ghi nhận số bán ở những ngày được tính."] : [],
    rounded: needsRawNote(meanBefore, meanAfter, change) ? ROUNDED_TEXT : null,
    allLine: n > m ? allText(tRows, unit) : null,
  };
}

/* ------------------------------------------------------------------ the chart's scale */

/** One axis for every week: from 0 to a round top over every figure drawn, with its ticks. */
export function chartScale(rows: readonly CheckRow[]): { top: number; ticks: number[] } {
  const values = rows.flatMap((row) => [row.base, row.served, row.actual]).filter((value): value is number => value !== null);
  const max = Math.max(0, ...values);
  if (max === 0) return { top: 1, ticks: [0, 1] };
  const rough = max / 4;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 2.5, 5, 10].map((factor) => factor * power).find((value) => value >= rough) ?? 10 * power;
  const top = Math.ceil(max / step - 1e-9) * step;
  const ticks: number[] = [];
  for (let value = 0; value <= top + 1e-9; value += step) ticks.push(Math.round(value * 1000) / 1000);
  return { top, ticks };
}

/* ------------------------------------------------------------------ a week's own basis */

export interface WeekBasisView {
  title: string;
  /** "Dữ liệu đến hết ngày 11/12/2026": the last day the decision knew, as kept with it. */
  asOf: string | null;
  lines: string[];
  view: LevelCorrectionView;
  checks: LevelCheck[];
}

/**
 * Why a checked week was adjusted as it was, from that week's own kept decision only (never today's): the level it got and
 * why in a few sentences, the shop's part when it can be told apart; the conditions and the weeks read stay one row deeper.
 */
export function weekBasis(row: CheckRow): WeekBasisView | null {
  const week = row.week;
  const correction = week ? decisionCorrection(week.decision) : null;
  const view = levelCorrectionView(correction ?? undefined);
  if (!week || !correction || !view) return null;
  const lines: string[] = [];
  // Kept but the week's forecast did not move: the decision is said as kept, not as applied, and nothing of the shop's part.
  const keptOnly = levelAsked(week) && !week.adjusted && totalHeld(week.base, week.served);
  if (correction.reason === "APPLIED") {
    const { reason, pooled, limit } = appliedReasons(correction, view);
    lines.push(keptOnly ? `Quyết định điều chỉnh đã lưu: ${levelWords(correction.scale)} theo mức bán của mặt hàng.` : `Đã áp dụng ${levelWords(correction.scale)} theo mức bán của mặt hàng.`, `${reason} Đạt đủ 4 điều kiện.`);
    if (pooled) lines.push(pooled);
    if (limit) lines.push(`Mức ${limit.way} tính được ${limit.needed}, ${keptOnly ? "quyết định" : "áp dụng"} ${limit.applied}.`);
  } else lines.push(levelOffSentence(correction));
  const shop = keptOnly ? "Tổng dự báo của tuần không thay đổi so với dự báo gốc." : weekBasisLines(week)[1];
  if (shop) lines.push(shop);
  return {
    title: `Căn cứ điều chỉnh tuần ${row.fullSpan}`,
    asOf: week.decision?.asOf ? `Dữ liệu đến hết ngày ${formatDate(week.decision.asOf)}` : null,
    lines, view, checks: view.checks,
  };
}
