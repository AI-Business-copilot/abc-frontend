import type { EventGroup, ForecastAdjustments, ForecastCorrection, ForecastDetail, IntervalStratum, PastDecision } from "@/api/ai-insights";
import { factorDetail, stateLabel, type FactorRow, type FactorState } from "../replenishment/forecast-factors";
import type { TraitCard } from "./forecast-summary";
import { addDays } from "../charts/chart-utils";
import { periodText } from "./demand-table";
import { LEVEL_RULE } from "./level-correction";
import { LEAN_SHARE } from "../replenishment/forecast-methods";
import type { Explanation } from "./forecast-model";

/**
 * The tab "Điều chỉnh theo cửa hàng": what the shop's own history changed in this forecast, apart from what the model
 * itself reads from the plan (promotions, events, closed days, price), which stays in the forecast tab.
 */

const GROUP_NAMES: Record<EventGroup, string> = { tet: "dịp Tết", gift: "dịp tặng quà", shopping_day: "ngày hội mua sắm", school: "mùa tựu trường" };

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

const DAYS = 28;
const moved = (value: number) => Math.abs(value - 1) > 0.005;

/** The level correction the forecast was multiplied by; 1 when none. */
const levelScale = (detail: ForecastDetail) => {
  const correction = detail.forecast.details?.correction;
  return correction?.reason === "APPLIED" && correction.scale > 0 ? correction.scale : 1;
};

/* ------------------------------------------------------------------ the days each factor moves */

/**
 * The days around each event its factors apply to, as abc-backend `EVENT_SPECS` sets them: `pre` days before it through its
 * `during` days are its build-up, the `post` days after are its after-phase.
 */
const EVENT_WINDOWS: Record<string, { group: EventGroup; pre: number; during: number; post: number }> = {
  tet: { group: "tet", pre: 21, during: 7, post: 14 },
  valentine: { group: "gift", pre: 5, during: 1, post: 2 },
  womens_day_intl: { group: "gift", pre: 5, during: 1, post: 2 },
  womens_day_vn: { group: "gift", pre: 5, during: 1, post: 2 },
  mothers_day: { group: "gift", pre: 5, during: 1, post: 2 },
  teachers_day: { group: "gift", pre: 4, during: 1, post: 1 },
  trung_thu: { group: "gift", pre: 7, during: 1, post: 3 },
  christmas: { group: "gift", pre: 10, during: 3, post: 7 },
  double_9_9: { group: "shopping_day", pre: 2, during: 1, post: 2 },
  double_10_10: { group: "shopping_day", pre: 2, during: 1, post: 2 },
  singles_day: { group: "shopping_day", pre: 2, during: 1, post: 2 },
  double_12_12: { group: "shopping_day", pre: 2, during: 1, post: 2 },
  black_friday: { group: "shopping_day", pre: 3, during: 3, post: 3 },
  back_to_school: { group: "school", pre: 14, during: 1, post: 5 },
};

const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;
const weekdayOf = (day: string) => (new Date(`${day}T00:00:00Z`).getUTCDay() + 6) % 7;
const monthPhaseOf = (day: string) => { const date = Number(day.slice(8, 10)); return date <= 10 ? 0 : date <= 20 ? 1 : 2; };
type Phase = "buildup" | "after";

/** A day's weekday factor: as the service rescaled it for this product so the week keeps its total, else the shop's own. */
function weekdayPart(details: NonNullable<ForecastDetail["forecast"]["details"]>, asOf: string, index: number): number {
  return details.weekdayMultipliers?.[index] ?? details.adjustments?.weekday?.[weekdayOf(addDays(asOf, index + 1))] ?? 1;
}

/** The days as periods: "24–26/12, 31/12". */
function daysText(days: string[]): string {
  const runs: Array<[string, string]> = [];
  for (const day of days) {
    const last = runs[runs.length - 1];
    if (last && dayNumber(day) - dayNumber(last[1]) === 1) last[1] = day;
    else runs.push([day, day]);
  }
  return runs.map(([from, to]) => periodText(from, to)).join(", ");
}

export const NO_DAYS = "Không có ngày phù hợp trong kỳ này";
const countText = (days: string[]) => (days.length >= DAYS ? `Cả ${DAYS} ngày` : days.length ? `${days.length} ngày: ${daysText(days)}` : NO_DAYS);

/**
 * Whether each adjustment moves this product's next 28 days, by the row keys of the factor table: "Cả 28 ngày", "3 ngày:
 * 24–26/12", "Không có ngày nào". A factor in use is not always one that applies: a promotion factor moves only promotion
 * days, an event factor only the days around the event. Promotion days are read off the days' multipliers: a day the
 * weekday, month and event factors do not account for. Null for a product forecast another way, or without the days.
 */
export function appliedDays(detail: ForecastDetail | null): Record<string, string> | null {
  if (!detail || detail.status !== "OK" || !detail.asOf) return null;
  const details = detail.forecast.details;
  if (!details || details.selectionReason !== "MODEL") return null;
  const adjustments = details.adjustments ?? {};
  const multipliers = details.factorMultipliers?.slice(0, DAYS);
  const days = Array.from({ length: DAYS }, (_, index) => addDays(detail.asOf!, index + 1));
  const result: Record<string, string> = {};
  if (levelScale(detail) !== 1) result.LEVEL = countText(days);
  if (adjustments.weekday?.some(moved)) result.WEEKDAY = countText(days.filter((day) => moved(adjustments.weekday![weekdayOf(day)])));
  if (adjustments.month_cycle?.some(moved)) result.MONTH_CYCLE = countText(days.filter((day) => moved(adjustments.month_cycle![monthPhaseOf(day)])));

  const events = details.events.flatMap((event) => (EVENT_WINDOWS[event.id] && event.date ? [{ ...EVENT_WINDOWS[event.id], at: dayNumber(event.date) }] : []));
  const phasesOn = (day: string) => events.flatMap((event): Array<{ group: EventGroup; phase: Phase }> => {
    const offset = dayNumber(day) - event.at;
    if (offset >= -event.pre && offset < event.during) return [{ group: event.group, phase: "buildup" }];
    if (offset >= event.during && offset < event.during + event.post) return [{ group: event.group, phase: "after" }];
    return [];
  });
  for (const [group, entry] of Object.entries(adjustments.events ?? {}) as Array<[EventGroup, { buildup?: number; after?: number }]>) {
    for (const phase of ["buildup", "after"] as const) {
      if (entry[phase] === undefined) continue;
      result[`EVENT-${group}-${phase === "buildup" ? "BUILDUP" : "AFTER"}`] = countText(days.filter((day) => phasesOn(day).some((item) => item.group === group && item.phase === phase)));
    }
  }

  // A promotion day: the served multiplier is not what the weekday, month and event factors make on their own.
  const promoted = multipliers?.length === DAYS ? days.filter((day, index) => {
    let plain = weekdayPart(details, detail.asOf!, index) * (adjustments.month_cycle?.[monthPhaseOf(day)] ?? 1);
    for (const item of phasesOn(day)) plain *= adjustments.events?.[item.group]?.[item.phase] ?? 1;
    return Math.abs(multipliers[index] - Math.min(2, Math.max(0.5, plain))) > 0.005;
  }) : null;
  if (adjustments.promotion !== undefined) result.PROMOTION = promoted ? countText(promoted) : "Chưa xác định";
  for (const [group, entry] of Object.entries(adjustments.overlaps ?? {}) as Array<[EventGroup, { buildup?: number; after?: number }]>) {
    for (const phase of ["buildup", "after"] as const) {
      if (entry[phase] === undefined) continue;
      result[`PROMO_EVENT-${group}-${phase === "buildup" ? "BUILDUP" : "AFTER"}`] = promoted
        ? countText(promoted.filter((day) => phasesOn(day).some((item) => item.group === group && item.phase === phase)))
        : "Chưa xác định";
    }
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

const WEEKDAY_NAMES = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ Nhật"];

export interface WeekdayGroup { label: string; value: number; text: string }

/**
 * The shop's weekday factors as the owner reads them: weekdays side by side with the same multiplier (to two decimals) go
 * together, "Thứ Ba – Thứ Năm ×1,09 Tăng 9%". Empty when the factors move no weekday.
 */
export function weekdayGroups(weekday: readonly number[] | undefined): WeekdayGroup[] {
  if (!weekday || weekday.length !== 7 || !weekday.some(moved)) return [];
  const groups: Array<{ from: number; to: number; value: number }> = [];
  weekday.forEach((value, index) => {
    const last = groups[groups.length - 1];
    if (last && Math.round(last.value * 100) === Math.round(value * 100)) last.to = index;
    else groups.push({ from: index, to: index, value });
  });
  return groups.map(({ from, to, value }) => {
    const gap = Math.round(Math.abs(value - 1) * 100);
    return {
      label: from === to ? WEEKDAY_NAMES[from] : `${WEEKDAY_NAMES[from]} – ${WEEKDAY_NAMES[to]}`,
      value, text: gap === 0 ? "Không đổi" : `${value > 1 ? "Tăng" : "Giảm"} ${gap}%`,
    };
  });
}

/**
 * The weekday factors this forecast applies, when it is the model's and they move a day: as the service rescaled them for
 * this product so each week keeps its total (each weekday's mean over the 28 days), else the shop's own.
 */
export function appliedWeekdays(detail: ForecastDetail | null): WeekdayGroup[] {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  if (!details || details.selectionReason !== "MODEL") return [];
  const applied = details.weekdayMultipliers;
  if (applied?.length && detail!.asOf) {
    const sums = Array.from({ length: 7 }, () => ({ total: 0, days: 0 }));
    applied.forEach((value, index) => {
      const entry = sums[weekdayOf(addDays(detail!.asOf!, index + 1))];
      entry.total += value;
      entry.days += 1;
    });
    if (sums.every((entry) => entry.days > 0)) return weekdayGroups(sums.map((entry) => entry.total / entry.days));
  }
  return weekdayGroups(details.adjustments?.weekday);
}

/** How a day's multiplier is shaded in the calendar: up or down by 5% or more as shown (rounded), or a small change. */
export function dayTone(value: number): "up" | "down" | "flat" {
  const gap = Math.round((value - 1) * 100);
  return gap >= 5 ? "up" : gap <= -5 ? "down" : "flat";
}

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
  if (row.key === "LEVEL") return levelScale(detail) !== 1 ? `Cả ${DAYS} ngày` : "Chưa xác định";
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

/** The level's row in Tab 3, short: its value when applied and why; its basis is in the first block. */
export function levelDetail(correction: ForecastCorrection | undefined): { value: string | null; text: string } {
  const card = levelCard(correction);
  return { value: card.result && correction ? `${card.result} · ×${correction.scale.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}` : null, text: card.text ?? "" };
}

/* ------------------------------------------------------------------ one day of the calendar, part by part */

/** One factor of the shop on one day: its name, the phase or event it is for, and its multiplier. */
export interface DayPart { key: string; label: string; sub: string | null; value: number }

export interface DayBreakdown {
  date: string;
  /** The multiplier the day got from the shop's factors, as served. */
  total: number;
  parts: DayPart[];
  /** Marks on the day's cell for the factors of some days only: "KM", "Lễ", "KM · Lễ · Trùng". */
  tag: string | null;
  /** The factors together before the limits (×0,5–×2), when they went past one. */
  limited: number | null;
  /** The day's forecast before any adjustment (the model's, or the recent average); null without the days. */
  base: number | null;
  /** The day's forecast as served, after every adjustment, as the system sent it; null without the days. */
  served: number | null;
  /** The level correction the day got, 1 when none. */
  scale: number;
}

const LIMITS = { min: 0.5, max: 2 } as const;
const WEEKDAY_WORDS = ["Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy", "Chủ Nhật"];
const MONTH_PHASES = ["Ngày 1–10", "Ngày 11–20", "Ngày 21 đến cuối tháng"];
const PHASE_WORDS: Record<Phase, string> = { buildup: "Trước và trong dịp", after: "Sau dịp" };
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);
const clampDay = (value: number) => Math.min(LIMITS.max, Math.max(LIMITS.min, value));

/**
 * Each of the next 28 days with what the shop's factors made of it, part by part: the weekday (as rescaled for this
 * product), the month's phase, the event phases it falls in, and a promotion when the day's multiplier shows one. What the
 * parts leave unexplained is kept as "Yếu tố khác" so the parts always meet the day's total. Empty when no day was moved.
 */
export function dayBreakdowns(detail: ForecastDetail | null, eventNames: Record<string, string> = {}): DayBreakdown[] {
  if (!detail || detail.status !== "OK" || !detail.asOf) return [];
  const details = detail.forecast.details;
  const multipliers = details?.factorMultipliers?.slice(0, DAYS);
  if (!details || !multipliers || multipliers.length < DAYS || !multipliers.some(moved)) return [];
  const adjustments = details.adjustments ?? {};
  const daily = detail.forecast.dailyRates?.slice(0, DAYS);
  const scale = levelScale(detail);
  const events = details.events.flatMap((event) => (EVENT_WINDOWS[event.id] && event.date ? [{ id: event.id, ...EVENT_WINDOWS[event.id], at: dayNumber(event.date) }] : []));
  return multipliers.map((total, index) => {
    const date = addDays(detail.asOf!, index + 1);
    const parts: DayPart[] = [];
    if (adjustments.weekday || details.weekdayMultipliers) {
      parts.push({ key: "weekday", label: "Thứ trong tuần", sub: WEEKDAY_WORDS[weekdayOf(date)], value: weekdayPart(details, detail.asOf!, index) });
    }
    if (adjustments.month_cycle) parts.push({ key: "month", label: "Chu kỳ tháng", sub: MONTH_PHASES[monthPhaseOf(date)], value: adjustments.month_cycle[monthPhaseOf(date)] });
    const phases = events.flatMap((event) => {
      const offset = dayNumber(date) - event.at;
      const phase: Phase | null = offset >= -event.pre && offset < event.during ? "buildup" : offset >= event.during && offset < event.during + event.post ? "after" : null;
      return phase ? [{ ...event, phase }] : [];
    });
    const eventParts: DayPart[] = [];
    const overlapParts: DayPart[] = [];
    const seen = new Set<string>();
    for (const item of phases) {
      const key = `${item.group}-${item.phase}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const names = phases.filter((other) => other.group === item.group && other.phase === item.phase).map((other) => eventNames[other.id] ?? other.id);
      const value = adjustments.events?.[item.group]?.[item.phase];
      if (value !== undefined) eventParts.push({ key: `event-${key}`, label: `${capital(GROUP_NAMES[item.group])} — ${PHASE_WORDS[item.phase]}`, sub: names.join(", "), value });
      const overlap = adjustments.overlaps?.[item.group]?.[item.phase];
      if (overlap !== undefined) overlapParts.push({ key: `overlap-${key}`, label: "Điều chỉnh thêm khi khuyến mãi trùng dịp lễ", sub: names.join(", "), value: overlap });
    }
    parts.push(...eventParts);
    const product = (list: DayPart[]) => list.reduce((value, part) => value * part.value, 1);
    // A promotion day is told by the day's multiplier: closer to the factors with the promotion than without it.
    const plain = product(parts);
    const promotion = adjustments.promotion;
    const promoted = promotion !== undefined && Math.abs(clampDay(plain * promotion * product(overlapParts)) - total) < Math.abs(clampDay(plain) - total);
    if (promoted) parts.push({ key: "promotion", label: "Khuyến mãi", sub: null, value: promotion! }, ...overlapParts);
    const raw = product(parts);
    const limited = raw > LIMITS.max + 1e-9 || raw < LIMITS.min - 1e-9 ? raw : null;
    // What the parts do not account for (an event this screen does not know, a rounding of the service) is said, not hidden.
    const rest = total / clampDay(raw);
    if (Math.abs(rest - 1) >= 0.005) parts.push({ key: "other", label: "Yếu tố khác", sub: null, value: rest });
    // Only the factors of some days are marked: the ones of every day are named once, above the calendar.
    const marks = [
      promoted ? "KM" : null,
      eventParts.some((part) => moved(part.value)) ? "Lễ" : null,
      promoted && overlapParts.some((part) => moved(part.value)) ? "Trùng" : null,
    ].filter((mark): mark is string => mark !== null);
    const tag = marks.length ? marks.join(" · ") : null;
    const served = daily && daily.length === DAYS ? daily[index] : null;
    return { date, total, parts, tag, limited, served, scale, base: served !== null && total > 0 ? served / scale / total : null };
  });
}

/** The day's share as shown, rounded: "+9%", "−5%", "0%". */
export const dayChange = (value: number) => {
  const gap = Math.round((value - 1) * 100);
  return gap === 0 ? "0%" : `${gap > 0 ? "+" : "−"}${Math.abs(gap)}%`;
};

/** What the calendar is made of, named once above it: the factors of every day, then those of some days with their days. */
export interface CalendarSources { lead: string; marks: string[]; combined: boolean }

const MARK_WORDS: Record<string, string> = { KM: "KM: Khuyến mãi", "Lễ": "Lễ: Dịp lễ", "Trùng": "Trùng: Khuyến mãi trùng dịp lễ" };

export function calendarSources(days: readonly DayBreakdown[]): CalendarSources | null {
  if (!days.length) return null;
  const all = days.flatMap((day) => day.parts.filter((part) => moved(part.value)).map((part) => ({ part, date: day.date })));
  const daily = [
    all.some((entry) => entry.part.key === "weekday") ? "Thứ trong tuần" : null,
    all.some((entry) => entry.part.key === "month") ? "Chu kỳ tháng" : null,
  ].filter((name): name is string => name !== null);
  // The factors of some days, each with the days it moves: "Khuyến mãi (03/01)", "Dịp Tết (16–22/01)".
  const some = new Map<string, Set<string>>();
  const add = (name: string, date: string) => some.set(name, (some.get(name) ?? new Set()).add(date));
  for (const { part, date } of all) {
    if (part.key === "promotion") add("Khuyến mãi", date);
    else if (part.key.startsWith("event-")) add(capital(GROUP_NAMES[part.key.split("-")[1] as EventGroup] ?? part.key), date);
    else if (part.key.startsWith("overlap-")) add("Khuyến mãi trùng dịp lễ", date);
    else if (part.key === "other") add("Yếu tố khác", date);
  }
  const extra = [...some].map(([name, dates]) => `${name} (${daysText([...dates].sort())})`);
  const lead = !extra.length && daily.length === 1
    ? `Mức điều chỉnh của mỗi ngày được tính theo ${daily[0].toLowerCase()}.`
    : [daily.length ? `Áp dụng hằng ngày: ${daily.join(", ")}.` : null, extra.length ? `${daily.length ? "Áp dụng thêm" : "Áp dụng vào một số ngày"}: ${extra.join(", ")}.` : null]
      .filter(Boolean).join(" ");
  const marks = Object.keys(MARK_WORDS).filter((mark) => days.some((day) => day.tag?.split(" · ").includes(mark))).map((mark) => MARK_WORDS[mark]);
  return { lead, marks, combined: daily.length + extra.length > 1 };
}

/** The one line a day's detail needs above its factors: only when nothing moved it, or what moved it cancels out. */
export function dayNote(day: DayBreakdown): string | null {
  if (!day.parts.some((part) => moved(part.value))) return "Không có yếu tố nào của cửa hàng làm thay đổi dự báo ngày này.";
  if (Math.round((day.total - 1) * 100) === 0) return "Các yếu tố của cửa hàng làm tăng và giảm dự báo, nhưng khi tính chung, dự báo ngày này không thay đổi.";
  return null;
}

/* ------------------------------------------------------------------ layer 1: the total and the two kinds */

/** One kind of adjustment in layer 1: in use or not, what it did to the 28 days, and why or what it is made of. */
export interface LevelCard { on: boolean; result: string | null; text: string | null }
export interface ShopItem { key: string; label: string; days: string; note: string | null }
export interface ShopCard {
  on: boolean; result: string | null; text: string | null;
  /** The factors that move at least one of the next 28 days. */
  items: ShopItem[];
  /** Eligible, but no day of the window fits them. */
  idle: ShopItem[];
  /** Sent with the forecast, but their days cannot be told (no daily multipliers). */
  unknown: ShopItem[];
  /** The 28 days' total before and after the shop's factors alone, the level correction left out. */
  sums: { with: number; without: number } | null;
}
export interface AdjustOverview {
  /** The next 28 days before and after every adjustment, and the change in words; null without the days. */
  totals: {
    model: number; served: number; change: string;
    /** The 28 days, "27/12–23/01". */
    period: string;
    /** The total after the level correction alone, for the steps; only when both kinds of adjustment apply. */
    afterLevel: number | null;
  } | null;
  level: LevelCard;
  shop: ShopCard;
}

/** The next 28 days' total with the shop's factors and without them (each day's forecast over its multiplier); null without the days. */
function factorSums(detail: ForecastDetail): { with: number; without: number } | null {
  const daily = detail.forecast.dailyRates?.slice(0, DAYS);
  const multipliers = detail.forecast.details?.factorMultipliers?.slice(0, DAYS);
  if (!daily || !multipliers || daily.length !== multipliers.length || multipliers.some((value) => !(value > 0))) return null;
  return { with: daily.reduce((sum, value) => sum + value, 0), without: daily.reduce((sum, value, index) => sum + value / multipliers[index], 0) };
}

/** Below this share two totals are the same; below SMALL_SHARE they changed under 1%. Both read off unrounded totals. */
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
const resultOf = totalChangeWord;

/** Why the forecast's level was or was not corrected, short: the status beside it already says whether. */
function levelCard(correction: ForecastCorrection | undefined): LevelCard {
  if (!correction) return { on: false, result: null, text: "Chưa có số liệu đối chiếu để xác định mức điều chỉnh phù hợp." };
  if (correction.reason === "APPLIED") {
    const up = correction.scale > 1;
    // The weeks the direction was judged on are the newest valid ones, not the last weeks of the calendar.
    const weeks = correction.recent ?? correction.windows;
    return {
      on: true, result: `${up ? "Tăng" : "Giảm"} ${Math.round(Math.abs(correction.scale - 1) * 100)}%`,
      text: `Trong ${weeks} tuần đối chiếu gần nhất, số bán ở những ngày thường đều ${up ? "cao" : "thấp"} hơn dự báo gốc, nên hệ thống ${up ? "tăng" : "giảm"} mức dự báo của mặt hàng.`,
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
const UNKNOWN_DAYS = "Chưa xác định";
export const UNKNOWN_TEXT = "Chưa xác định được ngày áp dụng của điều chỉnh này trong kỳ dự báo.";

/** The shop's factors in layer 1: the ones that move one of the next 28 days, with their days, and what they did together. */
function shopCard(detail: ForecastDetail): ShopCard {
  const details = detail.forecast.details;
  const none = { result: null, items: [], idle: [], unknown: [], sums: null };
  if (details && details.selectionReason !== "MODEL") {
    return { ...none, on: false, text: "Mặt hàng đang được dự báo theo mức bán gần đây, chưa áp dụng điều chỉnh theo các yếu tố của cửa hàng." };
  }
  const applied = appliedDays(detail) ?? {};
  const keys = Object.keys(applied).filter((key) => key !== "LEVEL" && !key.startsWith("INTERVAL-"));
  const label = (key: string) => shopItemLabel(key, keys);
  const named = keys.filter((key) => label(key));
  // Eligible with no day in the window, and days that cannot be told (no daily multipliers): two different states.
  const idle = named.filter((key) => applied[key] === NO_DAYS).map((key) => ({ key, label: shopItemLabel(key, keys, true)!, days: NO_DAYS_SHORT, note: null }));
  const unknown = named.filter((key) => applied[key] === UNKNOWN_DAYS).map((key) => ({ key, label: shopItemLabel(key, keys, true)!, days: UNKNOWN_DAYS, note: null }));
  const items = named.filter((key) => applied[key] !== NO_DAYS && applied[key] !== UNKNOWN_DAYS).map((key) => ({
    key, label: label(key)!, days: shopItemDays(applied[key]), note: key === "WEEKDAY" ? "Phân bổ lại số bán giữa các thứ, không làm thay đổi tổng dự báo của mỗi tuần." : null,
  }));
  if (!items.length) {
    const text = unknown.length ? UNKNOWN_TEXT
      : idle.length ? "Không có ngày phù hợp để áp dụng các điều chỉnh của cửa hàng trong kỳ dự báo này."
        : "Không có yếu tố nào của cửa hàng được áp dụng trong kỳ dự báo này.";
    return { ...none, on: false, idle, unknown, text };
  }
  const sums = factorSums(detail);
  return { on: true, result: sums && sums.without > 0 ? resultOf(sums.with / sums.without - 1) : null, text: null, items, idle, unknown, sums: sums && sums.without > 0 ? sums : null };
}

/**
 * Layer 1 of the adjustment tab, alike for every product: the 28 days before and after, then the two kinds of adjustment
 * (the level correction and the shop's factors), each always shown with its status, what it did and why.
 */
export function adjustOverview(detail: ForecastDetail | null, unit: string): AdjustOverview | null {
  if (!detail || detail.status !== "OK") return null;
  const daily = detail.forecast.dailyRates?.slice(0, DAYS);
  const multipliers = detail.forecast.details?.factorMultipliers?.slice(0, DAYS);
  const usable = multipliers && multipliers.length === DAYS && multipliers.every((value) => value > 0) ? multipliers : null;
  const scale = levelScale(detail);
  let totals: AdjustOverview["totals"] = null;
  if (detail.asOf && daily && daily.length === DAYS) {
    const served = daily.reduce((sum, value) => sum + value, 0);
    const model = daily.reduce((sum, value, index) => sum + value / scale / (usable?.[index] ?? 1), 0);
    const amount = (value: number) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ${unit}`;
    const shopMoves = !!usable?.some(moved);
    const gap = served - model;
    const way = gap > 0 ? "Tăng" : "Giảm";
    const change = scale === 1 && !shopMoves ? "Giữ nguyên dự báo gốc"
      // Without a base the share cannot be told: the units alone.
      : model <= 0 ? (Math.abs(gap) < 0.05 ? "Tổng không đổi" : `${way} ${amount(Math.abs(gap))}`)
        : Math.abs(gap / model) < SMALL_SHARE ? totalChangeWord(gap / model)
          : `${way} ${amount(Math.abs(gap))} (${Math.round(Math.abs(gap / model) * 100)}%)`;
    const afterLevel = scale !== 1 && shopMoves ? daily.reduce((sum, value, index) => sum + value / usable![index], 0) : null;
    totals = { model, served, change, period: weekSpan(addDays(detail.asOf, 1), addDays(detail.asOf, DAYS)), afterLevel };
  }
  return { totals, level: levelCard(detail.forecast.details?.correction), shop: shopCard(detail) };
}

/**
 * What "Tổng không đổi", "Thay đổi dưới 1%" or "Tăng 12%" of the shop's factors stands for, with the 28 days' totals before
 * and after them, for the explanation beside the result.
 */
export function shopResultExplain(card: ShopCard, unit: string): Explanation | null {
  if (!card.on || !card.sums || !card.result) return null;
  const { with: after, without: before } = card.sums;
  const amount = (value: number) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} ${unit}`;
  const gap = after - before;
  const ratio = gap / before;
  const what = `Khi chỉ tính các yếu tố của cửa hàng, tổng dự báo 28 ngày tới là ${amount(before)} trước và ${amount(after)} sau điều chỉnh` +
    (Math.abs(ratio) < SAME_SHARE ? "." : ` (chênh lệch ${gap > 0 ? "+" : "−"}${amount(Math.abs(gap))}, ${gap > 0 ? "+" : "−"}${(Math.abs(ratio) * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%).`);
  const use = Math.abs(ratio) < SAME_SHARE
    ? "Tổng không đổi: ngày được tăng bù đúng ngày được giảm, các yếu tố chỉ chia lại số bán giữa các ngày."
    : Math.abs(ratio) < SMALL_SHARE
      ? "Thay đổi dưới 1%: các yếu tố làm tổng thay đổi dưới 1%. Thứ trong tuần chỉ chia lại số bán trong mỗi tuần; phần chênh nhỏ đến từ các yếu tố khác như chu kỳ tháng, khuyến mãi hoặc dịp lễ."
      : `${card.result}: mức thay đổi của tổng 28 ngày khi tính chung các yếu tố đang áp dụng.`;
  return { what, use, how: "Không gồm phần Tự điều chỉnh mức bán.", guide: "yeu-to-cua-hang" };
}
