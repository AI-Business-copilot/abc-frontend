import type { EventGroup, ForecastAdjustments, ForecastCorrection, ForecastDetail, IntervalStratum, PastDecision } from "@/api/ai-insights";
import { factorDetail, stateLabel, type FactorRow, type FactorState } from "../replenishment/forecast-factors";
import type { TraitCard } from "./forecast-summary";
import { addDays } from "../charts/chart-utils";
import { periodText } from "./demand-table";
import { LEVEL_RULE } from "./level-correction";
import { LEAN_SHARE } from "../replenishment/forecast-methods";
import { appliedFactors, appliedScale, daysText, GROUP_NAMES, HORIZON_DAYS, shareText, type AppliedFactors, type DayFactor } from "./applied-factors";

/**
 * The tab "Điều chỉnh theo cửa hàng": what the shop's own history changed in this forecast, apart from what the model
 * itself reads from the plan (promotions, events, closed days, price), which stays in the forecast tab.
 */

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The shop's factors this product can be adjusted by, in words: "thứ trong tuần", "trước và trong ngày hội mua sắm"… */
export function adjustmentNames(adjustments: ForecastAdjustments | undefined): string[] {
  if (!adjustments) return [];
  const names: string[] = [];
  if (adjustments.weekday) names.push("thứ trong tuần");
  if (adjustments.month_cycle) names.push("chu kỳ tháng");
  if (adjustments.promotion !== undefined) names.push("ngày khuyến mãi");
  const when = (entry: { buildup?: number; after?: number } | undefined) => {
    const buildup = entry?.buildup !== undefined, after = entry?.after !== undefined;
    return buildup && after ? "trước, trong và sau" : buildup ? "trước và trong" : after ? "sau" : null;
  };
  for (const [group, entry] of Object.entries(adjustments.events ?? {}) as Array<[EventGroup, { buildup?: number; after?: number }]>) {
    const phase = when(entry);
    if (phase) names.push(`${phase} ${GROUP_NAMES[group]}`);
  }
  for (const [group, entry] of Object.entries(adjustments.overlaps ?? {}) as Array<[EventGroup, { buildup?: number; after?: number }]>) {
    if (when(entry)) names.push(`khuyến mãi trùng ${GROUP_NAMES[group]}`);
  }
  return names;
}

type CountedState = FactorState | "CHECK";
const STATE_ORDER: CountedState[] = ["IN_USE", "NO_CHANGE", "NOT_HELPFUL", "CHECK", "WAITING"];
const STATE_WORDS: Record<CountedState, string> = {
  IN_USE: "đang dùng", NO_CHANGE: "không cần chỉnh", NOT_HELPFUL: "chưa dùng", CHECK: "đang chờ kiểm chứng", WAITING: "đang chờ dữ liệu",
};
const countedState = (row: FactorRow): CountedState => (row.state === "WAITING" && row.waitingFor === "CHECK" ? "CHECK" : row.state);

/** The factors the system keeps track of, counted by state: "Hệ thống theo dõi 9 điều chỉnh: 2 đang dùng, …". */
export function factorCountLine(rows: FactorRow[]): string | null {
  if (!rows.length) return null;
  const parts = STATE_ORDER.flatMap((state) => {
    const count = rows.filter((row) => countedState(row) === state).length;
    return count ? [state === "IN_USE" ? `**${count} ${STATE_WORDS[state]}**` : `${count} ${STATE_WORDS[state]}`] : [];
  });
  return `Hệ thống đang theo dõi ${rows.length} mục điều chỉnh: ${parts.join(", ")}.`;
}

/* ------------------------------------------------------------------ before and after */

const DAYS = HORIZON_DAYS;

/* ------------------------------------------------------------------ the days each factor moves */

export const NO_DAYS = "Không có ngày phù hợp trong kỳ này";
/** Some of a factor's days are confirmed and others cannot be told: never said as the whole count. */
export const PARTIAL_DAYS = "Chưa xác định đầy đủ ngày áp dụng";
const UNKNOWN_DAYS = "Chưa xác định";
const countText = (days: string[]) => (days.length >= DAYS ? `Cả ${DAYS} ngày` : days.length ? `${days.length} ngày: ${daysText(days, periodText)}` : NO_DAYS);
const isOne = (value: number) => Math.abs(value - 1) <= 1e-9;

/**
 * Whether each adjustment moves this product's next 28 days, by the row keys of the factor table: "Cả 28 ngày", "3 ngày:
 * 24–26/12", none in this period, some days only known, or unknown. Read from `appliedFactors`, the one source blocks A, C and
 * D share, so they never disagree. Null for a product forecast another way, or without a forecast.
 */
export function appliedDays(detail: ForecastDetail | null): Record<string, string> | null {
  if (!detail || detail.status !== "OK" || !detail.asOf) return null;
  const view = appliedFactors(detail);
  if (view.kind !== "model") return null;
  const result: Record<string, string> = {};
  const scale = appliedScale(detail);
  if (scale !== null && !isOne(scale)) result.LEVEL = countText(Array.from({ length: DAYS }, (_, index) => addDays(detail.asOf!, index + 1)));
  for (const { key, status } of view.factors) {
    result[key] = status.state === "applied" ? countText(status.days) : status.state === "none" ? NO_DAYS : status.state === "partial" ? PARTIAL_DAYS : UNKNOWN_DAYS;
  }
  for (const stratum of ["ORDINARY", "SPECIAL"] as const) result[`INTERVAL-${stratum}`] = "Chỉ đổi khoảng có thể bán";
  return result;
}

/** One past scored week with the forecast before and after the shop's adjustments of that time. */
export interface AdjustWeek {
  /** The days of the week scored; null when the result did not keep them (never taken as 7). */
  from: string; to: string; days: number | null; actual: number;
  /** The method in use alone: the AI model, or the 28-day mean. */
  base: number;
  /** The forecast as served that week: the base with the level correction and the shop's factors of that time. */
  served: number;
  /** The level correction that week, 1 when it was not applied; null when that decision is unknown. */
  scale: number | null;
  /** What the shop's factors changed beyond the level, as a share; null when it cannot be told apart. */
  shop: number | null;
  adjusted: boolean;
  /**
   * Whether the forecast was the AI model's, which the shop's factors may move. The weekday factor only moves units between
   * days and keeps the week's total, so a model week whose total did not change may still have been adjusted day by day.
   */
  byModel: boolean;
  /** The level decision that week's forecast got, with what it was read from when known; null when unknown. */
  decision: PastDecision | null;
}

/** Below this the before and after forecasts of a week read as the same. */
const SAME_WEEK = 0.01;

/**
 * The weeks the forecast was checked on, oldest first, with the forecast before and after the adjustments of each week's
 * time, so the owner sees how far it was off and from which week it was adjusted. Empty when the forecast as served was
 * not scored on every week (older forecasts).
 */
export function adjustWeeks(detail: ForecastDetail | null): AdjustWeek[] {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  const weeks = details?.backtest?.weeks;
  if (!details || !weeks?.length || !weeks.every((week) => typeof week.served === "number")) return [];
  const byModel = details.selectionReason === "MODEL";
  const past = details.correction?.past;
  return [...weeks].sort((a, b) => a.asOf.localeCompare(b.asOf)).map((week) => {
    const base = byModel ? week.model : week.mean28;
    const served = week.served!;
    const decision = past?.find((entry) => entry.asOf === week.asOf);
    const scale = decision ? (decision.reason === "APPLIED" ? decision.scale : 1) : null;
    const shop = scale !== null && base > 0 && byModel ? served / (base * scale) - 1 : null;
    const adjusted = base > 0 ? Math.abs(served / base - 1) >= SAME_WEEK : served > 0;
    return { from: addDays(week.asOf, 1), to: addDays(week.asOf, 7), days: week.days ?? null, actual: week.actual, base, served, scale, shop, adjusted, byModel, decision: decision ?? null };
  });
}

const share = (value: number) => `${value > 0 ? "+" : "−"}${Math.round(Math.abs(value) * 100)}%`;

/** Whether a week's total came out exactly as the base forecast, beyond rounding noise. */
const totalHeld = (week: AdjustWeek) => (week.base > 0 ? Math.abs(week.served / week.base - 1) < 1e-6 : week.served === 0);

const times = (value: number) => `×${value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}`;
const levelMoved = (week: AdjustWeek) => week.scale !== null && week.scale !== 1;
const shopMoved = (week: AdjustWeek) => week.shop !== null && Math.abs(week.shop) >= SAME_WEEK;

/**
 * Where a week's change came from, one line each, under its total: "Tự điều chỉnh mức bán ×0,7", "Yếu tố của cửa hàng", both
 * (then with the shop's share), or "Chưa rõ nguồn điều chỉnh" when the week's level decision is not known. Empty when not adjusted.
 */
export function weekSources(week: AdjustWeek): string[] {
  if (!week.adjusted) return [];
  if (week.scale === null) return ["Chưa rõ nguồn điều chỉnh"];
  const lines: string[] = [];
  if (levelMoved(week)) lines.push(`Tự điều chỉnh mức bán ${times(week.scale)}`);
  if (shopMoved(week)) lines.push(lines.length ? `Yếu tố của cửa hàng ${share(week.shop!)}` : "Yếu tố của cửa hàng");
  return lines.length ? lines : ["Chưa rõ nguồn điều chỉnh"];
}

/**
 * The mark under a week's dates, oldest first at `index`: the level correction starting or stopping when both weeks' decisions
 * are known, else the forecast starting to be adjusted; the oldest week, adjusted, was so from before the weeks checked.
 */
export function weekMark(weeks: readonly AdjustWeek[], index: number): string | null {
  const week = weeks[index], before = weeks[index - 1];
  if (!before) return week.adjusted ? "Đã điều chỉnh từ trước" : null;
  if (before.scale !== null && week.scale !== null) {
    if (!levelMoved(before) && levelMoved(week)) return "Bắt đầu tự điều chỉnh mức bán";
    if (levelMoved(before) && !levelMoved(week)) return "Dừng tự điều chỉnh mức bán";
  }
  return !before.adjusted && week.adjusted ? "Bắt đầu điều chỉnh" : null;
}

/** A past decision as the level correction it was, when it carries what it was read from; null for older analyses. */
export function decisionCorrection(decision: PastDecision | null): ForecastCorrection | null {
  if (!decision || decision.weeks === undefined || decision.windows === undefined) return null;
  return { ...decision, windows: decision.windows, medianRatio: decision.medianRatio ?? null };
}

/** The sentences that open a week's basis: its level decision, then where the rest of its change came from. */
export function weekBasisLines(week: AdjustWeek): string[] {
  const decision = week.decision;
  if (!decision) return [];
  const gap = Math.round(Math.abs(decision.scale - 1) * 100);
  const level = {
    APPLIED: decision.scale > 1
      ? `Số bán trong các tuần trước liên tục cao hơn dự báo và đạt đủ điều kiện để điều chỉnh. Dự báo tuần này được tăng thêm ${gap}% (${times(decision.scale)}) theo mức bán của mặt hàng.`
      : `Số bán trong các tuần trước liên tục thấp hơn dự báo và đạt đủ điều kiện để điều chỉnh. Dự báo tuần này được giảm ${gap}% (${times(decision.scale)}) theo mức bán của mặt hàng.`,
    NOT_ENOUGH_WINDOWS: `Chưa có đủ ${LEVEL_RULE.minWeeks} tuần hợp lệ để đối chiếu số bán với dự báo, nên chưa tự điều chỉnh mức bán.`,
    INCONSISTENT: `Các tuần gần nhất chưa cùng bán cao hơn hoặc cùng bán thấp hơn dự báo trên ${Math.round(LEVEL_RULE.deviation * 100)}%, nên chưa tự điều chỉnh mức bán.`,
    WITHIN_NOISE: "Mức lệch khi tính chung các tuần vẫn nằm trong mức dao động thường gặp của lượng bán, nên chưa tự điều chỉnh mức bán.",
    SMALL_DEVIATION: `Mức cần điều chỉnh dưới ${Math.round(LEVEL_RULE.deadband * 100)}%, nên không tự điều chỉnh mức bán.`,
  }[decision.reason];
  const applied = decision.reason === "APPLIED";
  const source = applied
    ? (shopMoved(week) ? "Tuần này dự báo được điều chỉnh theo mức bán của mặt hàng và các yếu tố của cửa hàng." : null)
    : shopMoved(week) ? "Tuần này không áp dụng tự điều chỉnh mức bán. Phần thay đổi so với dự báo gốc đến từ các yếu tố của cửa hàng."
      : !week.adjusted
        ? !totalHeld(week) ? "Tuần này không áp dụng tự điều chỉnh mức bán. Tổng dự báo của tuần thay đổi dưới 1%."
          : week.byModel ? "Tuần này không áp dụng tự điều chỉnh mức bán. Tổng dự báo của tuần không thay đổi sau điều chỉnh."
            : "Tuần này không áp dụng tự điều chỉnh mức bán hay điều chỉnh theo các yếu tố của cửa hàng."
        : null;
  return source ? [level, source] : [level];
}

/** A week read for a decision, sold against the forecast before correction: "160% — Cao hơn 60%", "100% — Bằng dự báo". */
export function soldAgainstText(ratio: number | null): string {
  if (ratio === null) return "—";
  const gap = Math.round(Math.abs(ratio - 1) * 100);
  return `${Math.round(ratio * 100)}% — ${gap === 0 ? "Bằng dự báo" : `${ratio > 1 ? "Cao hơn" : "Thấp hơn"} ${gap}%`}`;
}

/** The share the forecasts were off by over the weeks, by units sold (WAPE); null without sales. */
function offShare(weeks: AdjustWeek[], pick: (week: AdjustWeek) => number): number | null {
  const sold = weeks.reduce((sum, week) => sum + week.actual, 0);
  return sold > 0 ? weeks.reduce((sum, week) => sum + Math.abs(pick(week) - week.actual), 0) / sold : null;
}

/**
 * The line above the weekly table: from which week the forecast was adjusted within the weeks checked. Whether that brought
 * it closer is said by `weeksCheck`, above the table. Empty when no week's total changed.
 */
export function adjustWeeksLead(weeks: AdjustWeek[]): string[] {
  if (!weeks.length) return [];
  const first = weeks.find((week) => week.adjusted);
  const span = (week: AdjustWeek) => periodText(week.from, week.to);
  if (!first) return [];
  const scored = weeks.filter((week) => week.adjusted);
  const fromFirst = weeks.slice(weeks.indexOf(first));
  // "From week X" only when every week since was adjusted; otherwise how many of them were.
  // The other weeks may still have moved by less than 1%: nothing is said of them.
  const since = scored.length === fromFirst.length ? "" : ` Từ đó, **${scored.length}/${fromFirst.length} tuần** có tổng dự báo thay đổi từ 1% trở lên.`;
  // The level correction is named when it is what started; the change is then known to be its.
  const byLevel = levelMoved(first);
  const lines = [first === weeks[0]
    ? byLevel
      ? `Mặt hàng này đã được tự điều chỉnh mức bán từ trước khoảng thời gian kiểm tra.${since}`
      : `Dự báo đã được điều chỉnh từ trước tuần **${span(first)}**. Căn cứ điều chỉnh nằm ở các tuần trước đó.${since}`
    : byLevel
      ? `Hệ thống bắt đầu tự điều chỉnh mức bán của mặt hàng này từ tuần **${span(first)}**.${since}`
      : `Trong các tuần được kiểm tra, dự báo bắt đầu được điều chỉnh từ tuần **${span(first)}**.${since}`];
  return lines;
}

/** The weeks counted by the check: those whose total the adjustments changed, and how they are named. */
function scoredWeeks(weeks: readonly AdjustWeek[]) {
  const scored = weeks.filter((week) => week.adjusted);
  // Named "có điều chỉnh" only when no other week can hide one: every week changed, or none could be moved day by day.
  const sure = scored.length === weeks.length || weeks.every((week) => !week.byModel);
  return { scored, noun: sure ? "có điều chỉnh" : "có thay đổi tổng dự báo" };
}

/** Units forecast over units sold, in words: "Thấp hơn 28%", "Cao hơn 12%", or near equal below Tab 2's 5%. */
function sideText(forecast: number, sold: number): string {
  const share = (forecast - sold) / sold;
  if (Math.abs(share) < LEAN_SHARE) return "Gần bằng (lệch dưới 5%)";
  return `${share > 0 ? "Cao hơn" : "Thấp hơn"} ${Math.round(Math.abs(share) * 100)}%`;
}

export interface WeeksCheck {
  /** "Kiểm tra trên 6 tuần có điều chỉnh"; null when no week's total changed. */
  title: string | null;
  /** The one sentence said instead of the figures: no week changed, or the changed weeks sold nothing. */
  text: string | null;
  /** The error shares before and after, in whole percent; null when they cannot be read. */
  before: number | null;
  after: number | null;
  verdict: string | null;
  change: string | null;
  /** That one week says little, when only one was counted. */
  single: string | null;
  /** The forecast's total against what sold, before and after. */
  side: { base: string; served: string } | null;
}

/**
 * The summary of the weekly check: on the weeks whose total the adjustments changed, the error share of the forecast before
 * and after (the same figures as the caution in layer 1), whether that came closer, and on which side of the sales each was.
 * It is the effect of all the adjustments together, not of the level correction alone.
 */
export function weeksCheck(weeks: AdjustWeek[]): WeeksCheck {
  const empty: WeeksCheck = { title: null, text: null, before: null, after: null, verdict: null, change: null, single: null, side: null };
  if (!weeks.length) return empty;
  const { scored, noun } = scoredWeeks(weeks);
  if (!scored.length) {
    // Without the model, nothing could have moved the days; with it, the weekday factor may have, unseen in the totals.
    const none = weeks.every((week) => !week.byModel && week.scale === 1);
    return { ...empty, text: none ? "Không có điều chỉnh nào được áp dụng trong các tuần được kiểm tra." : "Tổng dự báo theo tuần không thay đổi sau điều chỉnh." };
  }
  const title = scored.length === weeks.length
    ? `Kiểm tra trên ${scored.length} tuần ${noun}`
    : `Kiểm tra trên ${scored.length} tuần ${noun} (trong số ${weeks.length} tuần được kiểm tra)`;
  const before = offShare(scored, (week) => week.base), after = offShare(scored, (week) => week.served);
  if (before === null || after === null) return { ...empty, title, text: "Chưa tính được tỷ lệ sai số vì các tuần có điều chỉnh không có số bán." };
  const from = Math.round(before * 100), to = Math.round(after * 100);
  const verdict = Math.abs(after - before) < 1e-9 ? "Sai số không đổi sau điều chỉnh."
    : from === to ? "Sai số gần như không đổi sau điều chỉnh."
      : to < from ? "Dự báo sát thực tế hơn sau điều chỉnh." : "Dự báo lệch nhiều hơn sau điều chỉnh.";
  const where = scored.length === 1 ? `trong tuần ${noun}` : `khi tính chung các tuần ${noun}`;
  const change = from === to ? null : `Tỷ lệ sai số ${to > from ? "tăng" : "giảm"} ${Math.abs(to - from)} điểm phần trăm ${where}.`;
  const sold = scored.reduce((sum, week) => sum + week.actual, 0);
  const total = (pick: (week: AdjustWeek) => number) => scored.reduce((sum, week) => sum + pick(week), 0);
  return {
    title, text: null, before: from, after: to, verdict, change,
    single: scored.length === 1 ? `Kết quả mới phản ánh một tuần ${noun}, chưa đủ để đánh giá hiệu quả lâu dài.` : null,
    side: { base: sideText(total((week) => week.base), sold), served: sideText(total((week) => week.served), sold) },
  };
}

/**
 * The note in layer 1 when the checked weeks say the adjustments took the forecast further from what sold: "Trong 6 tuần được
 * kiểm tra, tỷ lệ sai số tăng từ 51% lên 62% sau điều chỉnh." Null when they did not, or the shares read the same rounded.
 */
export function adjustCaution(weeks: AdjustWeek[]): string | null {
  // The same weeks and shares as the weekly check below, so the two never disagree.
  const check = weeksCheck(weeks);
  if (check.before === null || check.after === null || check.after <= check.before) return null;
  const { scored, noun } = scoredWeeks(weeks);
  const span = scored.length === weeks.length ? `Trong ${weeks.length} tuần được kiểm tra` : `Tính chung ${scored.length} tuần ${noun} (trong số ${weeks.length} tuần được kiểm tra)`;
  return `${span}, tỷ lệ sai số tăng từ ${check.before}% lên ${check.after}% sau điều chỉnh.`;
}

/** A checked week, short: "18–24/12" or "27/11–03/12"; the year is added only when the weeks span more than one. */
export function weekSpan(from: string, to: string, withYear = false): string {
  const [fy, fm, fd] = from.split("-");
  const [ty, tm, td] = to.split("-");
  const end = `${td}/${tm}${withYear ? `/${ty}` : ""}`;
  if (withYear && fy !== ty) return `${fd}/${fm}/${fy}–${end}`;
  return fm === tm ? `${fd}–${end}` : `${fd}/${fm}–${end}`;
}

/** Whether every week lies in one calendar year, so their dates can go without it. */
export function weeksInOneYear(weeks: ReadonlyArray<{ from: string; to: string }>): boolean {
  return new Set(weeks.flatMap((week) => [week.from.slice(0, 4), week.to.slice(0, 4)])).size <= 1;
}

/** How the forecast of a week stood against what sold, for the line under its value: "Cao hơn 5%", "Sát thực tế". */
export function weekGapText(predicted: number, actual: number | null): string {
  if (actual === null || actual <= 0) return "—";
  const ratio = (predicted - actual) / actual;
  if (Math.abs(ratio) < 0.03) return "Sát thực tế";
  return `${ratio > 0 ? "Cao hơn" : "Thấp hơn"} ${Math.round(Math.abs(ratio) * 100)}%`;
}

/** What the adjustments changed a week's forecast by, all together: "+21%", or "Không chỉnh". */
export function weekChangeText(week: AdjustWeek): string {
  if (week.adjusted) return share(week.served / week.base - 1);
  // Under 1% the week is left out of the check, but its total did move: only a total that truly held is called unchanged.
  if (!totalHeld(week)) return "Thay đổi dưới 1%";
  // A model week may have been moved day by day with the same total: only that the total held is said.
  return week.byModel ? "Tổng không đổi" : "Không chỉnh";
}

/* ------------------------------------------------------------------ layout of the tab */

/** A kind of factor: its rows, its line, and the same line in parts, each with its state so it wears the state's colour. */
export interface FactorGroup { key: string; title: string; rows: FactorRow[]; summary: string; parts: Array<{ state: CountedState; text: string }> }

const GROUPS: Array<{ key: string; title: string; has: (key: string) => boolean }> = [
  { key: "level", title: "Tự điều chỉnh mức bán", has: (key) => key === "LEVEL" },
  { key: "cycle", title: "Đặc điểm theo chu kỳ", has: (key) => key === "WEEKDAY" || key === "MONTH_CYCLE" },
  { key: "promotion", title: "Khuyến mãi", has: (key) => key === "PROMOTION" },
  { key: "event", title: "Dịp lễ", has: (key) => key.startsWith("EVENT-") },
  { key: "promo-event", title: "Khuyến mãi trong dịp lễ", has: (key) => key.startsWith("PROMO_EVENT-") },
  { key: "interval", title: "Khoảng dự báo", has: (key) => key.startsWith("INTERVAL-") },
];

/** A row's state as counted and filtered: a factor that only awaits its check is apart from one awaiting data. */
export const rowState = countedState;

/** The states in the order the tab counts them, with their names. */
export const COUNTED_STATES = STATE_ORDER.map((state) => ({ state, label: STATE_WORDS[state].charAt(0).toUpperCase() + STATE_WORDS[state].slice(1) }));

/** How many of the rows stand in each state, the empty states left out. */
export function stateCounts(rows: FactorRow[]): Array<{ state: CountedState; label: string; count: number }> {
  return COUNTED_STATES.map((entry) => ({ ...entry, count: rows.filter((row) => countedState(row) === entry.state).length })).filter((entry) => entry.count > 0);
}

/**
 * The factors by kind, each with a line that sums it up: its state when it holds one row, its states counted when more.
 * Kinds without a row are left out.
 */
export function factorGroups(rows: FactorRow[]): FactorGroup[] {
  return GROUPS.flatMap((group) => {
    const own = rows.filter((row) => group.has(row.key));
    if (!own.length) return [];
    const counts = stateCounts(own);
    const parts = own.length === 1 ? [{ state: counts[0].state, text: counts[0].label }]
      : counts.map((entry) => ({ state: entry.state, text: `${entry.count} ${STATE_WORDS[entry.state]}` }));
    return [{ key: group.key, title: group.title, rows: own, summary: parts.map((part) => part.text).join(" · "), parts }];
  });
}

/** The two purposes the tracked adjustments serve: the forecast's quantity, or only the range around it. */
export const isRangeRow = (row: Pick<FactorRow, "key">) => row.key.startsWith("INTERVAL-");

/** The groups of one purpose, in the order of `factorGroups`. */
export const purposeGroups = (rows: FactorRow[], range: boolean) => factorGroups(rows.filter((row) => isRangeRow(row) === range));


export const NO_FORECAST_TEXT = "Chưa có dự báo để xác định";
export const OTHER_METHOD_TEXT = "Không áp dụng với phương pháp đang dùng";

/**
 * Whether a tracked adjustment moves this forecast, read off the forecast alone: its days ("Cả 28 ngày", "2 ngày (05–06/01)"),
 * none in this period, unknown days, or not at all. The range calibration has no days: it is said to apply only when the
 * forecast keeps the range as the service gave it, which it does only when the calibration moved it.
 */
export function appliedText(row: FactorRow, detail: ForecastDetail | null): string {
  if (!detail || detail.status !== "OK") return NO_FORECAST_TEXT;
  if (row.state !== "IN_USE") return "Không áp dụng";
  const details = detail.forecast.details;
  // The level is multiplied onto every day, whichever way the forecast was made.
  if (row.key === "LEVEL") { const scale = appliedScale(detail); return scale !== null && !isOne(scale) ? `Cả ${DAYS} ngày` : "Chưa xác định"; }
  if (!details) return "Chưa xác định";
  if (details.selectionReason !== "MODEL") return OTHER_METHOD_TEXT;
  if (isRangeRow(row)) {
    const { quantiles, serviceQuantiles, intervalStrata } = details;
    if (!quantiles || !serviceQuantiles || !intervalStrata) return "Chưa xác định";
    const stratum = row.key.slice("INTERVAL-".length) as IntervalStratum;
    // The windows of this kind of week, and among them one whose range the calibration really moved.
    const windows = (Object.keys(intervalStrata) as Array<keyof typeof intervalStrata>).filter((key) => intervalStrata[key] === stratum);
    if (!windows.length) return "Không áp dụng trong kỳ này";
    const sides = ["p05", "p10", "p25", "p75", "p90", "p95"] as const;
    const moved = windows.some((key) => quantiles[key] && serviceQuantiles[key] && sides.some((side) => quantiles[key][side] !== serviceQuantiles[key][side]));
    // Same range: skipped or applied without a change, the forecast cannot tell which.
    return moved ? "Đã điều chỉnh khoảng có thể bán" : "Khoảng không thay đổi trong kỳ này";
  }
  const days = appliedDays(detail)?.[row.key];
  if (days === undefined) return "Chưa xác định";
  if (days === NO_DAYS) return NO_DAYS_SHORT;
  if (days === UNKNOWN_DAYS) return "Chưa xác định ngày áp dụng";
  if (days === PARTIAL_DAYS) return PARTIAL_DAYS;
  return days.startsWith("Cả ") ? days : shopItemDays(days);
}

/** One tracked adjustment of the same days as a trait of the sales history, as block D shows it under the trait. */
export interface TraitAdjustment {
  /** The tracked row's key, for the link to its place in block C; null when no such adjustment is tracked. */
  key: string | null;
  label: string;
  /** The state as block C names it ("Đang dùng", "Đang chờ kiểm chứng"…), or "Chưa có thông tin điều chỉnh tương ứng". */
  state: string;
  stateClass: string;
  value: { label: string; main: string } | null;
  /** Whether it moves this forecast, as block C's column says it; null when not in use and the forecast is there. */
  period: string | null;
  /** Why the history's figure and the adjustment's may differ, even in direction; only beside the phase the trait measured. */
  compare: string | null;
  note: string | null;
  link: string | null;
}

/**
 * What the adjustment's figure is, by its state, so a figure worked out but not used never reads as applied: applied to this
 * forecast, eligible without a day in it, under the 5% worth adjusting, or not good enough on its check.
 */
function adjustmentRole(row: FactorRow, figure: string, applies: boolean, period: string): string {
  if (row.state === "IN_USE") {
    if (applies) return `${figure} là điều chỉnh bổ sung được áp dụng vào dự báo.`;
    if (period === NO_DAYS_SHORT) return `${figure} là mức điều chỉnh đã đủ điều kiện sử dụng, nhưng chưa áp dụng trong kỳ này.`;
    return `${figure} là mức điều chỉnh đã đủ điều kiện sử dụng.`;
  }
  if (row.state === "NO_CHANGE") return `${figure} là mức điều chỉnh hệ thống tính được, nhưng không được áp dụng vì chưa đạt ngưỡng điều chỉnh.`;
  return "Mức điều chỉnh này đã được tính nhưng chưa đạt yêu cầu sử dụng.";
}

export const NO_ADJUSTMENT_TEXT = "Chưa có thông tin điều chỉnh tương ứng";
export const AFTER_NOTE = "Đặc điểm lịch sử ở trên chỉ phản ánh giai đoạn trước và trong dịp. Điều chỉnh sau dịp được đánh giá riêng.";

/**
 * The adjustments of a trait's days, read from block C's own rows and its "Áp dụng trong kỳ" text, nothing guessed: a
 * promotion's, or an event's phase before and during it (the days the trait was measured on) then its phase after, said
 * apart. A promotion on an event's days is adjusted on its own and is not a trait's.
 */
export function traitAdjustments(card: Pick<TraitCard, "key" | "change">, rows: FactorRow[], detail: ForecastDetail | null): TraitAdjustment[] {
  const promotion = card.key === "PROMOTION";
  const wanted = promotion
    ? [{ key: "PROMOTION", measured: true, link: "Xem căn cứ điều chỉnh khuyến mãi →" }]
    : [{ key: `EVENT-${card.key}-BUILDUP`, measured: true, link: "Xem căn cứ điều chỉnh trước và trong dịp →" },
      { key: `EVENT-${card.key}-AFTER`, measured: false, link: "Xem căn cứ điều chỉnh sau dịp →" }];
  const ready = detail?.status === "OK";
  const out: TraitAdjustment[] = [];
  for (const want of wanted) {
    const row = rows.find((entry) => entry.key === want.key);
    if (!row) continue;
    const period = appliedText(row, detail);
    const applies = row.state === "IN_USE" && (period.startsWith("Cả ") || /^\d+ ngày/.test(period));
    const value = factorDetail(row, applies)?.value ?? null;
    const shown = value && value.main !== "Không đổi" ? { label: value.label, main: value.sub ? `${value.main} · ${value.sub}` : value.main } : null;
    const compare = want.measured && card.change !== null && value && value.main !== "Không đổi"
      ? [
        `Mức ${card.change >= 0 ? "tăng" : "giảm"} ${Math.round(Math.abs(card.change) * 100)}% là ước tính số bán trong lịch sử so với ngày thường.`,
        adjustmentRole(row, `Mức ${value.main.charAt(0).toLowerCase()}${value.main.slice(1)}`, applies, period),
        (card.change >= 0) === value.main.startsWith("Tăng")
          ? "Hai mức này có mốc so sánh khác nhau nên không so sánh trực tiếp với nhau."
          : "Hai mức này có mốc so sánh khác nhau nên có thể ngược chiều.",
      ].join(" ")
      : null;
    out.push({
      key: row.key, label: row.label, state: stateLabel(row), stateClass: rowState(row).toLowerCase(), value: shown,
      period: row.state === "IN_USE" || !ready ? period : null, compare, note: want.measured ? null : AFTER_NOTE, link: want.link,
    });
  }
  if (!out.length) out.push({ key: null, label: promotion ? "Khuyến mãi" : "Điều chỉnh của dịp này", state: NO_ADJUSTMENT_TEXT, stateClass: "none", value: null, period: null, compare: null, note: null, link: null });
  return out;
}

/** Why the forecast's level was or was not corrected, short, for block C's row: the status beside it already says whether. */
interface LevelCard { on: boolean; result: string | null; text: string | null }
function levelCard(correction: ForecastCorrection | undefined): LevelCard {
  if (!correction) return { on: false, result: null, text: "Chưa có số liệu đối chiếu để xác định mức điều chỉnh phù hợp." };
  if (correction.reason === "APPLIED") {
    const up = correction.scale > 1;
    // The weeks the direction was judged on are the newest valid ones, not the last weeks of the calendar.
    return {
      on: true, result: `${up ? "Tăng" : "Giảm"} ${Math.round(Math.abs(correction.scale - 1) * 100)}%`,
      // The weeks judged on one side are `recent`; `windows` only counts the valid weeks, never that all of them leaned alike.
      text: `${correction.recent ? `Trong ${correction.recent} tuần đối chiếu gần nhất, số bán ở những ngày thường đều` : "Các tuần đối chiếu gần đây có số bán ở ngày thường"} ${up ? "cao" : "thấp"} hơn dự báo gốc, nên hệ thống ${up ? "tăng" : "giảm"} mức dự báo của mặt hàng.`,
    };
  }
  const text = {
    NOT_ENOUGH_WINDOWS: correction.modelSince
      ? `Mô hình dự báo vừa được cập nhật. Cần ít nhất ${LEVEL_RULE.minWeeks} tuần đối chiếu theo phiên bản mới.`
      : `Chưa có đủ ${LEVEL_RULE.minWeeks} tuần hợp lệ để đối chiếu số bán với dự báo.`,
    INCONSISTENT: `Các tuần đối chiếu gần nhất chưa cùng bán cao hơn hoặc cùng bán thấp hơn dự báo trên ${Math.round(LEVEL_RULE.deviation * 100)}%.`,
    WITHIN_NOISE: "Mức lệch chung vẫn nằm trong mức dao động thường gặp của số bán.",
    SMALL_DEVIATION: `Mức cần điều chỉnh dưới ${Math.round(LEVEL_RULE.deadband * 100)}%, nên hệ thống chưa thay đổi mức dự báo.`,
  }[correction.reason];
  return { on: false, result: null, text };
}

/** The level's row in Tab 3, short: its value when applied and why; its basis is in the first block. */
export function levelDetail(correction: ForecastCorrection | undefined): { value: string | null; text: string } {
  const card = levelCard(correction);
  return { value: card.result && correction ? `${card.result} · ×${correction.scale.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}` : null, text: card.text ?? "" };
}

/* ------------------------------------------------------------------ one day of the calendar */

export interface DayBreakdown extends DayFactor {
  /** The day's forecast before any adjustment, worked out from the stored forecast; null when it cannot be. */
  base: number | null;
  /** The day's forecast as served, after every adjustment, as the system sent it; null without the days. */
  served: number | null;
  /** The level correction every day got, 1 when none; null when not known. */
  scale: number | null;
}

/** The 28 days' forecasts as served, when all are there and valid. */
function servedDays(detail: ForecastDetail): number[] | null {
  const daily = detail.forecast.dailyRates;
  if (!Array.isArray(daily) || daily.length < DAYS) return null;
  const days = daily.slice(0, DAYS);
  return days.every((value) => typeof value === "number" && Number.isFinite(value) && value >= 0) ? days : null;
}

/**
 * Each of the next 28 days with what the shop's factors made of it: the multiplier as served, its parts when the stored
 * forecast accounts for them (`appliedFactors`), and the day's forecast before and after. Empty without the day multipliers.
 */
export function dayBreakdowns(detail: ForecastDetail | null, eventNames: Record<string, string> = {}): DayBreakdown[] {
  const view = appliedFactors(detail, eventNames);
  if (!detail || !view.days) return [];
  const daily = servedDays(detail);
  const scale = appliedScale(detail);
  return view.days.map((day, index) => {
    const served = daily ? daily[index] : null;
    return { ...day, served, scale, base: served !== null && scale !== null && day.total !== null ? served / scale / day.total : null };
  });
}

/* ------------------------------------------------------------------ layer 1: the total and the two kinds */

/** Below this share two totals are the same (only the arithmetic's own error); below SMALL_SHARE they changed under 1%. */
const SAME_SHARE = 1e-6;
const SMALL_SHARE = 0.01;

/**
 * What adjustments did to a total, in the words both forecast tabs use: "Tổng không đổi", "Thay đổi dưới 1%", "Tăng 12%".
 * Only for a total that was adjusted: one left alone is "Giữ nguyên dự báo gốc", said by the caller.
 */
export function totalChangeWord(ratio: number): string {
  if (Math.abs(ratio) < SAME_SHARE) return "Tổng không đổi";
  if (Math.abs(ratio) < SMALL_SHARE) return "Thay đổi dưới 1%";
  return `${ratio > 0 ? "Tăng" : "Giảm"} ${Math.round(Math.abs(ratio) * 100)}%`;
}

const amountText = (value: number, unit: string) =>
  `${value > 0 && value < 0.05 ? "dưới 0,1" : value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ${unit}`;

export const KEPT_TEXT = "Giữ nguyên dự báo gốc.";
export const SAME_DAYS_TEXT = "Tổng 28 ngày không đổi; lượng dự báo từng ngày thay đổi.";
export const SAME_TEXT = "Tổng 28 ngày không đổi.";
export const NO_BASE_TEXT = "Chưa đủ thông tin để xác định mức thay đổi so với dự báo gốc.";
export const NO_SERVED_TEXT = "Chưa đủ thông tin để xác định dự báo 28 ngày.";
export const DERIVED_NOTE = "Dự báo gốc được xác định từ dự báo sau điều chỉnh và các hệ số đã lưu.";

/** The 28 days before and after every adjustment, read the same way by block A and the forecast tab's block 2. */
export interface AdjustTotals {
  /** The 28 days, "29/12–25/01"; null without the forecast's day. */
  period: string | null;
  served: number | null;
  /** Before both kinds of adjustment, worked out from the stored forecast; null when it cannot be. */
  base: number | null;
  /** After the level correction alone, for the steps: only when both kinds move the days. */
  afterLevel: number | null;
  kind: "kept" | "same" | "small" | "moved" | "noBase" | "noServed";
  /** "Giảm 4 cái (30%)", "Thay đổi dưới 1%", or one of the sentences above. */
  change: string;
  /** A day's forecast is not what it was before, whatever the total. */
  dailyChanged: boolean;
}

/** One kind of adjustment as a row of layer 1: the short value at its end and at most one line under it. */
export interface AdjustRow { value: string; text: string | null; on: boolean; open: boolean }

export interface AdjustOverview {
  totals: AdjustTotals;
  level: AdjustRow;
  shop: AdjustRow;
  /** The factors in use confirmed to have no day in this period: layer 1 points to block C, without naming them. */
  idle: string[];
}

const LEVEL_REASONS: Record<Exclude<ForecastCorrection["reason"], "APPLIED">, string> = {
  NOT_ENOUGH_WINDOWS: `Chưa đủ ${LEVEL_RULE.minWeeks} tuần hợp lệ để đối chiếu.`,
  INCONSISTENT: "Sai lệch giữa các tuần chưa đủ nhất quán để tự điều chỉnh.",
  WITHIN_NOISE: "Sai lệch vẫn nằm trong mức dao động thường gặp của số bán.",
  SMALL_DEVIATION: "Mức cần điều chỉnh còn nhỏ.",
};

/** The level correction as a row: its share when applied and the side the weeks sold on, else why not, by the stored reason. */
function levelRow(correction: ForecastCorrection | undefined, scale: number | null): AdjustRow {
  if (!correction) return { value: "Chưa xác định", text: "Chưa đủ thông tin để xác định mức điều chỉnh.", on: false, open: false };
  // The forecast as served was moved by a scale the stored decision does not account for: its value, no reason made up.
  if (correction.reason !== "APPLIED" && scale !== null && !isOne(scale)) return { value: shareText(scale, true), text: null, on: true, open: false };
  if (correction.reason === "APPLIED") {
    const applied = scale ?? correction.scale;
    return {
      value: shareText(applied, true), on: true, open: true,
      text: `Ở ngày thường, số bán các tuần đối chiếu gần đây ${applied > 1 ? "cao" : "thấp"} hơn dự báo gốc.`,
    };
  }
  const text = correction.reason === "NOT_ENOUGH_WINDOWS" && correction.modelSince
    ? "Cần thêm tuần đối chiếu theo phiên bản mô hình mới."
    : LEVEL_REASONS[correction.reason];
  return { value: "Chưa áp dụng", text, on: false, open: true };
}

/** The shop's factor a row key of `appliedDays` stands for, by name. */
function shopItemLabel(key: string, keys: string[], withPhase = false): string | null {
  if (key === "WEEKDAY") return "Thứ trong tuần";
  if (key === "MONTH_CYCLE") return "Chu kỳ tháng";
  if (key === "PROMOTION") return "Khuyến mãi";
  const event = /^(EVENT|PROMO_EVENT)-(\w+)-(BUILDUP|AFTER)$/.exec(key);
  if (!event) return null;
  const group = GROUP_NAMES[event[2] as EventGroup] ?? event[2];
  if (event[1] === "PROMO_EVENT") return `Khuyến mãi trùng ${group}`;
  // A group with both phases in the window names the phase; with one, the group is enough.
  const both = keys.includes(`EVENT-${event[2]}-BUILDUP`) && keys.includes(`EVENT-${event[2]}-AFTER`);
  return both || withPhase ? `${capital(group)} — ${event[3] === "BUILDUP" ? "trước và trong dịp" : "sau dịp"}` : capital(group);
}

/** "Cả 28 ngày" → "28 ngày"; "2 ngày: 05–06/12" → "2 ngày (05–06/12)". */
const shopItemDays = (text: string) => {
  if (text.startsWith("Cả ")) return text.slice(3);
  const [count, days] = text.split(": ");
  return days ? `${count} (${days})` : text;
};

const NO_DAYS_SHORT = "Không có ngày phù hợp";
export const NO_SHOP_DATA = "Kết quả đang xem chưa lưu đủ thông tin về điều chỉnh theo ngày.";
export const NOT_SPLIT = "Kết quả đang xem chưa lưu đủ thông tin để tách mức điều chỉnh theo từng yếu tố.";

/** The shop's factors as a row: what they did to the total on their own (the level kept), from what can be checked. */
function shopRow(view: AppliedFactors, daily: number[] | null, levelOn: boolean): AdjustRow {
  if (view.kind === "other") return { value: "Không áp dụng", text: OTHER_METHOD_TEXT + ".", on: false, open: false };
  if (view.kind === "unknown") return { value: "Chưa xác định", text: NO_SHOP_DATA, on: false, open: false };
  const days = view.days;
  const anyApplied = view.factors.some(({ status }) => status.state === "applied" || status.state === "partial");
  const anyUnknown = view.factors.some(({ status }) => status.state === "unknown" || status.state === "partial");
  const valid = days?.filter((day) => day.total !== null) ?? [];
  const movesDay = valid.some((day) => !isOne(day.total!));
  const open = valid.length > 0 && (movesDay || anyApplied);
  if (!days || valid.length < days.length) return { value: "Chưa xác định", text: NO_SHOP_DATA, on: movesDay, open };
  if (!movesDay) {
    if (anyApplied) return { value: "Có điều chỉnh", text: "Lượng dự báo không thay đổi.", on: false, open };
    if (anyUnknown) return { value: "Chưa xác định", text: NO_SHOP_DATA, on: false, open };
    return view.factors.length
      ? { value: "Chưa áp dụng", text: "Không có ngày phù hợp trong kỳ dự báo này.", on: false, open: false }
      : { value: "Chưa áp dụng", text: "Không sử dụng điều chỉnh theo yếu tố của cửa hàng trong kỳ này.", on: false, open: false };
  }
  if (!daily) return { value: "Có điều chỉnh", text: "Chưa xác định được mức thay đổi lượng dự báo.", on: true, open };
  const after = daily.reduce((sum, value) => sum + value, 0);
  const before = daily.reduce((sum, value, index) => sum + value / days[index].total!, 0);
  const changed = daily.some((value, index) => value > 0 && !isOne(days[index].total!));
  if (before <= 0 || !changed) return { value: "Có điều chỉnh", text: "Lượng dự báo không thay đổi.", on: true, open };
  const ratio = after / before - 1;
  // Alone, the line above already says the total held and the days moved; beside the level, it says this part kept the total.
  if (Math.abs(ratio) < SAME_SHARE) return { value: "Phân bổ lại theo ngày", text: levelOn ? "Điều chỉnh lượng dự báo giữa các ngày, không làm thay đổi tổng." : null, on: true, open };
  if (Math.abs(ratio) < SMALL_SHARE) return { value: "Thay đổi dưới 1%", text: "Có điều chỉnh lượng dự báo theo từng ngày.", on: true, open };
  const keys = view.factors.map(({ key }) => key);
  const names = view.factors.filter(({ status }) => status.state === "applied").map(({ key }) => shopItemLabel(key, keys)).filter((name): name is string => !!name);
  return {
    value: `${ratio > 0 ? "Tăng" : "Giảm"} ${Math.round(Math.abs(ratio) * 100)}%`, on: true, open,
    text: names.length ? `Có điều chỉnh theo ${names.map((name) => name.charAt(0).toLowerCase() + name.slice(1)).join(", ")}.` : null,
  };
}

/**
 * Layer 1 of block A, and the totals the forecast tab's block 2 reads: the 28 days before and after (only what the stored
 * forecast lets be worked out), then the level correction and the shop's factors as two rows.
 */
export function adjustOverview(detail: ForecastDetail | null, unit: string): AdjustOverview | null {
  if (!detail || detail.status !== "OK") return null;
  const view = appliedFactors(detail);
  const scale = appliedScale(detail);
  const daily = servedDays(detail);
  // The days' multipliers: all ×1 for another method (abc-ml never moves its days), else as stored when every day has one.
  const multipliers = view.kind === "other" ? Array<number>(DAYS).fill(1)
    : view.days && view.days.every((day) => day.total !== null) ? view.days.map((day) => day.total!) : null;
  const levelOn = scale !== null && !isOne(scale);
  const shopMoves = !!multipliers?.some((value) => !isOne(value));
  const served = daily ? daily.reduce((sum, value) => sum + value, 0) : null;
  const base = daily && scale !== null && multipliers ? daily.reduce((sum, value, index) => sum + value / multipliers[index] / scale, 0) : null;
  const dailyChanged = !!daily && scale !== null && !!multipliers && daily.some((value, index) => value > 0 && !isOne(multipliers[index] * scale));
  const anyApplied = view.factors.some(({ status }) => status.state === "applied" || status.state === "partial");
  const period = detail.asOf ? weekSpan(addDays(detail.asOf, 1), addDays(detail.asOf, DAYS)) : null;

  let kind: AdjustTotals["kind"];
  let change: string;
  if (served === null) { kind = "noServed"; change = NO_SERVED_TEXT; }
  else if (base === null) { kind = "noBase"; change = NO_BASE_TEXT; }
  else if (!levelOn && !shopMoves && !anyApplied) { kind = "kept"; change = KEPT_TEXT; }
  else {
    const gap = served - base;
    const way = gap > 0 ? "Tăng" : "Giảm";
    if (base > 0 ? Math.abs(gap / base) < SAME_SHARE : Math.abs(gap) < 1e-9) { kind = "same"; change = dailyChanged ? SAME_DAYS_TEXT : SAME_TEXT; }
    else if (base > 0 && Math.abs(gap / base) < SMALL_SHARE) { kind = "small"; change = "Thay đổi dưới 1%"; }
    // Without a base the share cannot be told: the units alone.
    else { kind = "moved"; change = base > 0 ? `${way} ${amountText(Math.abs(gap), unit)} (${Math.round(Math.abs(gap / base) * 100)}%)` : `${way} ${amountText(Math.abs(gap), unit)}`; }
  }
  const afterLevel = levelOn && shopMoves && base !== null && daily && multipliers ? daily.reduce((sum, value, index) => sum + value / multipliers[index], 0) : null;
  return {
    totals: { period, served, base, afterLevel, kind, change, dailyChanged },
    level: levelRow(detail.forecast.details?.correction, scale),
    shop: shopRow(view, daily, levelOn),
    idle: view.kind === "model" ? view.factors.filter(({ status }) => status.state === "none").map(({ key }) => key) : [],
  };
}
