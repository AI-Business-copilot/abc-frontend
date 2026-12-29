import type { BacktestWeek, EventGroup, ForecastAdjustments, ForecastCorrection, ForecastDetail, IntervalStratum, PastDecision } from "@/api/ai-insights";
import { factorDetail, type FactorRow } from "../replenishment/forecast-factors";
import { trackedStatus, trackedStatusLabel, type TrackedStatus } from "./tracked-status";
import type { TraitCard } from "./forecast-summary";
import { addDays } from "../charts/chart-utils";
import { periodText } from "./demand-table";
import { LEVEL_RULE } from "./level-correction";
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
 * Whether the adjustments changed a week's total by 1% or more: the one rule of the weekly check. From a base of 0, any
 * forecast above 0 counts as changed (there is no share to read).
 */
export const totalChanged = (base: number, served: number) => (base > 0 ? Math.abs(served / base - 1) >= SAME_WEEK : served > 0);

/** Whether a week's total came out exactly as the base forecast, beyond rounding noise. */
export const totalHeld = (base: number, served: number) => (base > 0 ? Math.abs(served / base - 1) < 1e-6 : served === 0);

/** A checked week with all three figures, as `adjustWeeks` reads it; `past` are the level decisions kept with the forecast. */
export function adjustWeek(week: BacktestWeek & { served: number }, byModel: boolean, past: readonly PastDecision[] | undefined): AdjustWeek {
  const base = byModel ? week.model : week.mean28;
  const served = week.served;
  const decision = past?.find((entry) => entry.asOf === week.asOf);
  const scale = decision ? (decision.reason === "APPLIED" ? decision.scale : 1) : null;
  const shop = scale !== null && base > 0 && byModel ? served / (base * scale) - 1 : null;
  return {
    from: addDays(week.asOf, 1), to: addDays(week.asOf, 7), days: week.days ?? null, actual: week.actual, base, served, scale, shop,
    adjusted: totalChanged(base, served), byModel, decision: decision ?? null,
  };
}

/**
 * The weeks the forecast was checked on, oldest first, with the forecast before and after the adjustments of each week's
 * time. Empty when the forecast as served was not scored on every week (older forecasts).
 */
export function adjustWeeks(detail: ForecastDetail | null): AdjustWeek[] {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  const weeks = details?.backtest?.weeks;
  if (!details || !weeks?.length || !weeks.every((week) => typeof week.served === "number")) return [];
  const byModel = details.selectionReason === "MODEL";
  return [...weeks].sort((a, b) => a.asOf.localeCompare(b.asOf)).map((week) => adjustWeek(week as BacktestWeek & { served: number }, byModel, details.correction?.past));
}

const times = (value: number) => `×${value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}`;
const shopMoved = (week: AdjustWeek) => week.shop !== null && Math.abs(week.shop) >= SAME_WEEK;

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
        ? !totalHeld(week.base, week.served) ? "Tuần này không áp dụng tự điều chỉnh mức bán. Tổng dự báo của tuần thay đổi dưới 1%."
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

/* ------------------------------------------------------------------ the tracked adjustments */

/** The two purposes the tracked adjustments serve: the forecast's quantity, or only the range around it. */
export const isRangeRow = (row: Pick<FactorRow, "key">) => row.key.startsWith("INTERVAL-");

export const NO_FORECAST_TEXT = "Chưa có dự báo để xác định";
export const OTHER_METHOD_TEXT = "Không áp dụng với phương pháp đang dùng";

/** The windows of the forecast whose range the shop's calibration of one kind of week moved: "7 ngày", "14 ngày"; null when it cannot be told. */
export function movedWindows(detail: ForecastDetail | null, stratum: IntervalStratum): string[] | null {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  if (!details || details.selectionReason !== "MODEL") return null;
  const { quantiles, serviceQuantiles, intervalStrata } = details;
  if (!quantiles || !serviceQuantiles || !intervalStrata) return null;
  const sides = ["p05", "p10", "p25", "p75", "p90", "p95"] as const;
  return (["d7", "d14", "d28"] as const)
    .filter((key) => intervalStrata[key] === stratum && quantiles[key] && serviceQuantiles[key] && sides.some((side) => quantiles[key][side] !== serviceQuantiles[key][side]))
    .map((key) => `${key.slice(1)} ngày`);
}

/**
 * Whether a tracked adjustment moves this forecast, read off the forecast alone, never off the state of the newest measurement
 * (which may be of another analysis): its days ("Cả 28 ngày", "2 ngày (05–06/01)"), none in this period, unknown days, or not
 * sent at all. The range calibration has no days: it is said to apply only when the forecast keeps the range as the service
 * gave it, which it does only when the calibration moved it.
 */
export function appliedText(row: FactorRow, detail: ForecastDetail | null): string {
  if (!detail || detail.status !== "OK") return NO_FORECAST_TEXT;
  const details = detail.forecast.details;
  // The level is multiplied onto every day, whichever way the forecast was made.
  if (row.key === "LEVEL") { const scale = appliedScale(detail); return scale === null ? UNKNOWN_DAYS : isOne(scale) ? "Chưa áp dụng" : `Cả ${DAYS} ngày`; }
  if (!details) return UNKNOWN_DAYS;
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
  // Not among the factors this forecast was sent. `adjustments` is the request abc-ml got, kept whole (after any resend), so a
  // factor missing from it was not sent and cannot have applied. The day multipliers alone are a product of every part and
  // never tell a factor was left out; without `adjustments` it is not known.
  if (days === undefined) return details.adjustments !== undefined ? "Không áp dụng" : UNKNOWN_DAYS;
  if (days === NO_DAYS) return NO_DAYS_SHORT;
  if (days === UNKNOWN_DAYS) return "Chưa xác định ngày áp dụng";
  if (days === PARTIAL_DAYS) return PARTIAL_DAYS;
  return days.startsWith("Cả ") ? days : shopItemDays(days);
}

/**
 * What this forecast's own request to abc-ml carried for a factor row (`adjustments`, kept whole), for a model forecast;
 * undefined when it carried nothing for it or the record is not there.
 */
export function sentValue(key: string, detail: ForecastDetail | null): number | number[] | undefined {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  const sent = details?.selectionReason === "MODEL" ? details.adjustments : undefined;
  if (!sent) return undefined;
  if (key === "WEEKDAY") return sent.weekday;
  if (key === "MONTH_CYCLE") return sent.month_cycle;
  if (key === "PROMOTION") return sent.promotion;
  const match = /^(EVENT|PROMO_EVENT)-(\w+)-(BUILDUP|AFTER)$/.exec(key);
  if (!match) return undefined;
  return (match[1] === "EVENT" ? sent.events : sent.overlaps)?.[match[2] as EventGroup]?.[match[3] === "BUILDUP" ? "buildup" : "after"];
}

/** One tracked adjustment of the same days as a trait of the sales history, as block D shows it under the trait. */
export interface TraitAdjustment {
  /** The tracked row's key, for the link to its place in block C; null when no such adjustment is tracked. */
  key: string | null;
  label: string;
  /** The state as block C names it ("Đủ điều kiện sử dụng", "Chờ kiểm chứng"…), or "Chưa có thông tin điều chỉnh tương ứng". */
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

/** Block D's state badges keep their colours. */
const STATE_CLASSES: Record<TrackedStatus, string> = { READY: "in_use", NO_CHANGE: "no_change", NOT_USED: "not_helpful", DATA: "waiting", CHECK: "waiting", UNKNOWN: "none" };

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
    // Applied with the figure shown only when this forecast was sent that same figure; another one is not called applied.
    const sent = sentValue(row.key, detail);
    const applies = row.state === "IN_USE" && (period.startsWith("Cả ") || /^\d+ ngày/.test(period))
      && typeof sent === "number" && typeof row.factor?.value === "number" && Math.abs(sent - row.factor.value) <= 1e-6;
    // Named as block C names it: the figure accepted, not taken for what this forecast's days were multiplied by.
    const value = factorDetail(row, false)?.value ?? null;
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
      key: row.key, label: row.label, state: trackedStatusLabel(row), stateClass: STATE_CLASSES[trackedStatus(row)], value: shown,
      period: row.state === "IN_USE" || !ready ? period : null, compare, note: want.measured ? null : AFTER_NOTE, link: want.link,
    });
  }
  if (!out.length) out.push({ key: null, label: promotion ? "Khuyến mãi" : "Điều chỉnh của dịp này", state: NO_ADJUSTMENT_TEXT, stateClass: "none", value: null, period: null, compare: null, note: null, link: null });
  return out;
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

/** Why the level was or was not corrected, by the decision kept with the forecast: the words of block A, for block C too. */
export function levelReason(correction: ForecastCorrection): string {
  if (correction.reason === "APPLIED") return `Ở ngày thường, số bán các tuần đối chiếu gần đây ${correction.scale > 1 ? "cao" : "thấp"} hơn dự báo gốc.`;
  if (correction.reason === "NOT_ENOUGH_WINDOWS" && correction.modelSince) return "Cần thêm tuần đối chiếu theo phiên bản mô hình mới.";
  return LEVEL_REASONS[correction.reason] ?? "Chưa đủ thông tin để xác định mức điều chỉnh.";
}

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
