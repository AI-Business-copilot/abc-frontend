import type { BacktestWeek, ForecastDetail } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { adjustWeek, decisionCorrection, totalChanged, totalHeld, weekSpan, weeksInOneYear, type AdjustWeek } from "./adjust-summary";
import { leanWords, NO_DAYS_NOTE, qtyText } from "./quality-block";

/**
 * Tab 3's block B, "Kết quả kiểm tra từng tuần", as data for the view: in the weeks the forecast was checked on, did the
 * adjustments bring it closer to what sold, and by how many units.
 *
 * T: the checked weeks with all three figures (forecast before, after, sold), never filling a missing one with 0.
 * S: the weeks of T whose total the adjustments changed by 1% or more (`totalChanged`, the rule of the check as before).
 * Every figure of the main comparison comes from S alone: one week's two gaps, or the mean gap of each side over S (its MAE,
 * never the analysis's MAE over all weeks). T is shown deeper down, on its own and named as such.
 */

const round1 = (value: number) => Math.round(value * 10) / 10;
/** Below this a gap's change is taken as none: numeric noise only, not a rule of the business. */
const EQUAL = 1e-9;
const valid = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value) && value >= 0;
/** "Lệch 9,1 hũ", "Lệch dưới 0,1 hũ". */
const gapText = (value: number, unit: string) => `Lệch ${qtyText(value, unit).replace(/^Dưới/, "dưới")}`;
const pct = (share: number) => `${Math.round(share * 100).toLocaleString("vi-VN")}%`;

export type WeekState = "COMPARED" | "HELD" | "SMALL" | "MISSING";

export interface CheckRow {
  asOf: string; from: string; to: string;
  /** "22–28/12", with the year when the weeks span more than one. */
  span: string;
  /** Days scored, when kept and a real count out of 7; never taken as 7. */
  days: number | null;
  base: number | null; served: number | null; actual: number | null;
  state: WeekState;
  /** The gaps |forecast − sold| before and after, and how the second differs from the first; null outside T. */
  before: number | null; after: number | null; change: number | null;
  /** What the last column says: the change of the gap for a week of S, why it is not compared otherwise. */
  result: string;
  /** The week as the level-decision view reads it, when it has all three figures. */
  week: AdjustWeek | null;
  /** The week's level decision can be opened (it was kept with what it was read from). */
  basis: boolean;
  /** "Bắt đầu/Dừng tự điều chỉnh mức bán", only when both this week's decision and the one before are known. */
  mark: string | null;
}

export interface CheckFigures {
  /** One week (m = 1) shows its forecasts and sales; several show the mean gap of each side. */
  base: string; served: string; actual: string | null;
  beforeGap: string; afterGap: string;
}

export interface SideMeasures { mae: string; wape: string; bias: string }

export interface CheckMeasures {
  title: string; maeName: string;
  before: SideMeasures; after: SideMeasures;
  notes: string[];
  /** All of T, when it holds weeks S leaves out. */
  all: { title: string; before: { mae: string; total: string }; after: { mae: string; total: string }; sold: string } | null;
}

export interface WeeklyCheck {
  rows: CheckRow[];
  /** The weeks span more than one year, so their dates carry it. */
  withYear: boolean;
  /** |T|, |S| and the weeks with a figure missing. */
  n: number; m: number; missing: number;
  kind: "ONE" | "MANY" | "NONE";
  /** Layer 1: the scope line(s), the figures, the verdict and its limits; or, with no week to compare, the sentences instead. */
  scope: string[];
  figures: CheckFigures | null;
  verdict: string | null;
  limits: string[];
  /** "Mức chênh được tính từ số liệu chưa làm tròn.", when the shown figures do not make the change by themselves. */
  rounded: string | null;
  lines: string[];
  /** The table's columns: every one; forecast and sales only (no week adjusted); or one forecast for both (totals held). */
  table: "FULL" | "NONE" | "HELD";
  notes: string[];
  chart: boolean;
  measures: CheckMeasures | null;
}

export const ROUNDED_TEXT = "Mức chênh được tính từ số liệu chưa làm tròn.";
export const SCOPE_TEXT = "Các tuần được kiểm tra lại bằng dữ liệu có trước từng tuần. Chỉ tính số bán và dự báo của những ngày đủ điều kiện còn hàng để bán.";
export const RULE_TEXT = "Khi so sánh mức lệch trước và sau điều chỉnh, chỉ tính các tuần có tổng dự báo thay đổi từ 1% trở lên.";
export const ONE_LIMIT = "Chỉ một tuần được so sánh, chưa đủ để đánh giá hiệu quả lâu dài.";
export const JOINT_TEXT = "Kết quả so sánh tác động chung của các điều chỉnh đã dùng trong từng tuần, không tách riêng hiệu quả từng loại.";
export const NO_PROMISE_TEXT = "Kết quả không bảo đảm các điều chỉnh sẽ tiếp tục giúp dự báo tốt hơn trong kỳ tới.";
export const NONE_TEXT = {
  APPLIED: "Không có điều chỉnh nào được áp dụng trong các tuần được kiểm tra.",
  SMALL: "Không tuần nào có tổng dự báo thay đổi từ 1% trở lên.",
  SMALL_NOTE: "Chưa thể đánh giá hiệu quả điều chỉnh theo phép so sánh tổng dự báo từng tuần.",
  DAYS_NOTE: "Việc tổng dự báo không đổi không cho biết hiệu quả điều chỉnh theo từng ngày.",
  NO_PAIR: "Chưa đủ số liệu kiểm tra để so sánh trước và sau điều chỉnh.",
} as const;

/**
 * How the gap changed after the adjustments, in units: "lệch ít hơn khoảng 1,8 cái", "lệch thêm khoảng 1,6 hũ mỗi tuần",
 * below 0,1 said as such, and the same gap only when it truly is (numeric noise only).
 */
function verdictText(change: number, unit: string, many: boolean): string {
  const each = many ? " mỗi tuần" : "";
  if (Math.abs(change) < EQUAL) return "Mức lệch không đổi sau điều chỉnh.";
  if (Math.abs(change) < 0.1) return `Mức lệch ${change > 0 ? "tăng" : "giảm"} dưới 0,1 ${unit}${each}.`;
  return `Sau điều chỉnh, dự báo lệch ${change > 0 ? "thêm" : "ít hơn"} khoảng ${qtyText(Math.abs(change), unit)}${each}.`;
}

/** The same for a row of the table, where the unit is in the header. */
function rowResult(change: number): string {
  if (Math.abs(change) < EQUAL) return "Mức lệch không đổi";
  if (Math.abs(change) < 0.1) return `Lệch ${change > 0 ? "tăng" : "giảm"} dưới 0,1`;
  return `Lệch ${change > 0 ? "thêm" : "ít hơn"} ${round1(Math.abs(change)).toLocaleString("vi-VN")}`;
}

/** Whether the two shown gaps do not make the change said: they read the same, or their difference is not its rounding. */
function needsRawNote(before: number, after: number, change: number): boolean {
  if (Math.abs(change) < EQUAL) return false;
  if (Math.abs(change) < 0.1) return true;
  return Math.abs((round1(after) - round1(before)) - Math.sign(change) * round1(Math.abs(change))) > 1e-6;
}

const levelMoved = (week: AdjustWeek | null) => week !== null && week.scale !== null && week.scale !== 1;
const known = (week: AdjustWeek | null) => week !== null && week.scale !== null;

/** Whether weeks follow one another without a week left out between them. */
const apart = (rows: readonly CheckRow[]) => rows.some((row, index) => index > 0 && addDays(rows[index - 1].asOf, 7) < row.asOf);

function measures(rows: CheckRow[], scope: CheckRow[], unit: string, m: number, rule: string): CheckMeasures {
  const sum = (list: CheckRow[], pick: (row: CheckRow) => number) => list.reduce((total, row) => total + pick(row), 0);
  const sold = sum(scope, (row) => row.actual!);
  const side = (gap: (row: CheckRow) => number, forecast: (row: CheckRow) => number): SideMeasures => ({
    mae: qtyText(sum(scope, gap) / m, unit),
    wape: sold > 0 ? pct(sum(scope, gap) / sold) : "—",
    bias: sold > 0 ? leanWords((sum(scope, forecast) - sold) / sold) : "—",
  });
  const notes = sold > 0
    ? ["Các tỷ lệ được tính trên số thực bán của các tuần so sánh.", `Tổng thực bán trong các tuần so sánh: ${qtyText(sold, unit)}.`]
    : ["Không tính được tỷ lệ vì tổng thực bán bằng 0."];
  const all = rows.filter((row) => row.state !== "MISSING");
  const allSold = sum(all, (row) => row.actual!);
  return {
    title: `Chỉ số trên ${m} tuần ${rule}`,
    maeName: m === 1 ? `Mức lệch (MAE trên 1 tuần, ${unit})` : `Mức lệch trung bình mỗi tuần (MAE, ${unit})`,
    before: side((row) => row.before!, (row) => row.base!),
    after: side((row) => row.after!, (row) => row.served!),
    notes,
    all: all.length > m ? {
      title: `Tính trên cả ${all.length} tuần có đủ số liệu so sánh (kể cả các tuần không thay đổi tổng dự báo)`,
      before: { mae: qtyText(sum(all, (row) => row.before!) / all.length, unit), total: qtyText(sum(all, (row) => row.base!), unit) },
      after: { mae: qtyText(sum(all, (row) => row.after!) / all.length, unit), total: qtyText(sum(all, (row) => row.served!), unit) },
      sold: qtyText(allSold, unit),
    } : null,
  };
}

/** Block B of Tab 3; null when the forecast has no checked week (the block is then left out). */
export function weeklyCheck(detail: ForecastDetail | null, unit: string): WeeklyCheck | null {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  const raw = details?.backtest?.weeks;
  if (!details || !raw?.length) return null;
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
    const common = { asOf: week.asOf, from, to, span: weekSpan(from, to, withYear), days, ...shown, mark: null };
    if (shown.base === null || shown.served === null || shown.actual === null) {
      return { ...common, state: "MISSING", before: null, after: null, change: null, result: "Chưa đủ số liệu so sánh", week: null, basis: false };
    }
    const before = Math.abs(shown.base - shown.actual), after = Math.abs(shown.served - shown.actual);
    const read = adjustWeek({ ...(week as BacktestWeek), served: shown.served, actual: shown.actual, model: byModel ? shown.base : week.model, mean28: byModel ? week.mean28 : shown.base }, byModel, past);
    const state: WeekState = totalChanged(shown.base, shown.served) ? "COMPARED" : totalHeld(shown.base, shown.served) ? "HELD" : "SMALL";
    const result = state === "COMPARED" ? rowResult(after - before) : state === "HELD" ? "Tổng không đổi" : "Thay đổi dưới 1%";
    return { ...common, state, before, after, change: after - before, result, week: read, basis: decisionCorrection(read.decision) !== null };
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
  const n = tRows.length, m = sRows.length, missing = rows.length - n;

  const notes: string[] = [];
  if (missing) notes.push(`Có ${missing} tuần chưa đủ số liệu để so sánh trước và sau điều chỉnh; các tuần này không được tính.`);
  if (sRows.some((row) => row.base === 0)) notes.push("Tuần có dự báo gốc bằng 0 không tính được tỷ lệ thay đổi. Tuần đó vẫn được so sánh vì dự báo sau điều chỉnh lớn hơn 0.");
  if (apart(rows)) notes.push("Các tuần được kiểm tra không liền nhau: không phải mọi tuần trong khoảng thời gian này đều được kiểm tra.");
  const noDays = rows.filter((row) => row.days === null).length;
  const pastKept = tRows.filter((row) => row.week?.decision).length;
  // Both missing for every week: one sentence.
  if (noDays === rows.length && n > 0 && pastKept === 0) notes.push("Kết quả này chưa lưu số ngày được tính và căn cứ điều chỉnh của từng tuần.");
  else {
    if (noDays) notes.push(noDays === rows.length ? NO_DAYS_NOTE : "Kết quả này chưa lưu số ngày được tính của một số tuần.");
    if (pastKept < n) notes.push(pastKept === 0 ? "Kết quả này chưa lưu căn cứ điều chỉnh của từng tuần." : "Một số tuần chưa lưu căn cứ điều chỉnh.");
  }

  const base: Omit<WeeklyCheck, "kind" | "scope" | "figures" | "verdict" | "limits" | "rounded" | "lines" | "table" | "chart" | "measures"> = { rows, withYear, n, m, missing, notes };
  const none = { figures: null, verdict: null, limits: [], rounded: null, chart: false, measures: null, scope: [] };

  if (m === 0) {
    if (n === 0) return { ...base, ...none, kind: "NONE", lines: [NONE_TEXT.NO_PAIR], table: "FULL" };
    const held = tRows.every((row) => row.state === "HELD");
    // Without the model nothing could have moved the days: with every decision known as not applied, nothing was adjusted.
    const notApplied = held && !missing && !byModel && tRows.every((row) => row.week?.scale === 1);
    if (notApplied) return { ...base, ...none, kind: "NONE", lines: [NONE_TEXT.APPLIED], table: "NONE" };
    if (held) {
      const lead = n === 1 ? "Tổng dự báo không thay đổi trong tuần được kiểm tra." : `Tổng dự báo không thay đổi trong cả ${n} tuần được kiểm tra.`;
      return { ...base, ...none, kind: "NONE", lines: byModel ? [lead, NONE_TEXT.DAYS_NOTE] : [lead], table: missing ? "FULL" : "HELD" };
    }
    return { ...base, ...none, kind: "NONE", lines: [NONE_TEXT.SMALL, NONE_TEXT.SMALL_NOTE], table: "FULL" };
  }

  const sold = sRows.reduce((total, row) => total + row.actual!, 0);
  // Weeks with a figure missing: the counts are of the weeks with all figures, said so, out of the weeks checked.
  const enough = missing ? " có đủ số liệu" : "";
  const checked = missing ? `, trong ${rows.length} tuần được kiểm tra` : "";
  // A week from a base of 0 has no share of change: the scope names it instead of claiming 1% for every week.
  const fromZero = sRows.some((row) => row.base === 0);
  const rule = fromZero ? "có tổng dự báo thay đổi từ 1% trở lên hoặc tăng từ 0" : "có tổng dự báo thay đổi từ 1% trở lên";
  const common = { lines: [], table: "FULL" as const, chart: n >= 2, measures: measures(rows, sRows, unit, m, rule) };
  if (m === 1) {
    const [week] = sRows;
    const change = week.change!;
    const counted = week.base === 0 ? `Tổng dự báo từ 0 lên ${qtyText(week.served!, unit)}` : "Tổng dự báo thay đổi từ 1% trở lên";
    return {
      ...base, ...common, kind: "ONE",
      scope: [missing ? `${n === 1 ? "So sánh 1 tuần" : `So sánh 1/${n} tuần`} có đủ số liệu${checked}.` : n === 1 ? "So sánh 1 tuần được kiểm tra" : `So sánh 1/${n} tuần được kiểm tra`, `Tuần ${week.span} · ${counted}`],
      figures: {
        base: qtyText(week.base!, unit), served: qtyText(week.served!, unit), actual: qtyText(week.actual!, unit),
        beforeGap: gapText(week.before!, unit), afterGap: gapText(week.after!, unit),
      },
      verdict: verdictText(change, unit, false),
      limits: [ONE_LIMIT, ...(week.actual === 0 ? ["Tuần này không ghi nhận số bán ở những ngày được tính."] : [])],
      rounded: needsRawNote(week.before!, week.after!, change) ? ROUNDED_TEXT : null,
    };
  }
  const meanBefore = sRows.reduce((total, row) => total + row.before!, 0) / m;
  const meanAfter = sRows.reduce((total, row) => total + row.after!, 0) / m;
  const change = meanAfter - meanBefore;
  return {
    ...base, ...common, kind: "MANY",
    scope: [missing
      ? `So sánh ${m === n ? `${n}` : `${m}/${n}`} tuần${enough} và ${rule}${checked}.`
      : `So sánh ${m === n ? `${n}` : `${m}/${n}`} tuần được kiểm tra ${rule}.`],
    figures: { base: qtyText(meanBefore, unit), served: qtyText(meanAfter, unit), actual: null, beforeGap: "", afterGap: "" },
    verdict: verdictText(change, unit, true),
    limits: sold === 0 ? ["Các tuần so sánh không ghi nhận số bán ở những ngày được tính."] : [],
    rounded: needsRawNote(meanBefore, meanAfter, change) ? ROUNDED_TEXT : null,
  };
}
