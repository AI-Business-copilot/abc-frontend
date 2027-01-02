import type { ForecastCorrection, ForecastDetail } from "@/api/ai-insights";
import { periodText } from "./demand-table";
import { appliedFactors, appliedScale, daysText, HORIZON_DAYS, shareText, weekdayOf, type AppliedFactors } from "./applied-factors";
import { shopItemLabel, type AdjustOverview } from "./adjust-summary";
import { LEVEL_RULE, levelCorrectionView, type LevelCorrectionView } from "./level-correction";

/**
 * Block A of the adjustment tab, as the view reads it: the 28 days before and after (a pair, or the steps when both kinds
 * move the total), the level correction with its direct basis, and the shop's factors day by day. Built on the same totals
 * as the forecast tab (`adjustOverview`) and the one source of which factors applied (`appliedFactors`); nothing is fitted.
 */

const SAME_SHARE = 1e-6;
const SMALL_SHARE = 0.01;
const isOne = (value: number) => Math.abs(value - 1) <= 1e-9;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** An amount as block A shows it, one decimal, "dưới 0,1" for a tiny one above 0: never made into 0. */
export const amountText = (value: number) => (value > 0 && value < 0.05 ? "dưới 0,1" : value.toLocaleString("vi-VN", { maximumFractionDigits: 1 }));
const shown = (value: number) => Math.round(value * 10) / 10;

/* ------------------------------------------------------------------ the total */

export interface AppliedStep { label: string; value: number }
export type AppliedTotal =
  /** One kind moved the total: before, after, and the change under both. */
  | { mode: "pair"; base: number; served: number; change: string; rounded: boolean }
  /** Both kinds moved the total: the forecast before, with the level alone, after all; each step's change and the whole. */
  | { mode: "chain"; steps: [AppliedStep, AppliedStep, AppliedStep]; moves: [string, string]; verdict: string; rounded: boolean }
  /** The total held (or moved under 1%) and the days may have been spread differently. */
  | { mode: "held"; served: number; text: string; spread: boolean }
  /** Nothing was adjusted. */
  | { mode: "kept"; text: string }
  /** The forecast as served is known, the forecast before is not. */
  | { mode: "noBase"; served: number; text: string }
  | { mode: "noServed"; text: string };

export const NO_BASE = "Chưa đủ thông tin để xác định mức thay đổi so với dự báo gốc.";
export const NO_SERVED = "Chưa đủ thông tin để xác định dự báo 28 ngày.";
export const KEPT_MODEL = "Dự báo 28 ngày giữ nguyên, chưa áp dụng điều chỉnh bổ sung theo dữ liệu cửa hàng.";
export const KEPT_OTHER = "Dự báo 28 ngày giữ nguyên, chưa có điều chỉnh nào được áp dụng.";
/** Said under a change shown with "khoảng": the amounts are rounded, the change is not. */
export const ROUNDED_NOTE = "Mức chênh được tính từ số liệu chưa làm tròn.";
export const SPREAD_TEXT = "Lượng dự báo được phân bổ lại giữa các ngày.";

/** "Giảm 4,4 cái", with "khoảng" when the amounts shown, each rounded, do not give the same difference. */
function moveText(from: number, to: number, unit: string, lead = ""): string {
  const gap = to - from;
  const way = gap > 0 ? "Tăng" : "Giảm";
  const rounded = Math.abs(shown(to) - shown(from));
  const about = Math.abs(rounded - shown(Math.abs(gap))) > 1e-9 ? "khoảng " : "";
  const word = lead ? `${lead} ${way.toLowerCase()}` : way;
  return `${word} ${about}${amountText(Math.abs(gap))} ${unit}`;
}

/**
 * The total of block A from the same totals as the forecast tab. The steps show only when the level and the shop's factors
 * each moved the total; the middle one is the forecast with the level alone (Σ served ÷ day multiplier), the same worked-out
 * figure the forecast tab's steps used, not a claim of the order the service applies them in.
 */
export function appliedTotal(overview: AdjustOverview, detail: ForecastDetail, unit: string): AppliedTotal {
  const { totals } = overview;
  if (totals.served === null) return { mode: "noServed", text: NO_SERVED };
  if (totals.base === null) return { mode: "noBase", served: totals.served, text: NO_BASE };
  if (totals.kind === "kept") return { mode: "kept", text: appliedFactors(detail).kind === "other" ? KEPT_OTHER : KEPT_MODEL };
  const { base, served, afterLevel } = totals;
  const shopMovesTotal = afterLevel !== null && (afterLevel > 0 ? Math.abs(served / afterLevel - 1) >= SAME_SHARE : served > 0);
  const levelMovesTotal = afterLevel !== null && (base > 0 ? Math.abs(afterLevel / base - 1) >= SAME_SHARE : afterLevel > 0);
  if (afterLevel !== null && shopMovesTotal && levelMovesTotal) {
    const ratio = base > 0 ? served / base - 1 : null;
    const verdict = ratio !== null && Math.abs(ratio) < SAME_SHARE ? "Tổng dự báo không đổi"
      : ratio !== null && Math.abs(ratio) < SMALL_SHARE ? "Tổng thay đổi dưới 1%"
        : `${moveText(base, served, unit, "Tổng")}${ratio !== null ? ` (${Math.round(Math.abs(ratio) * 100)}%)` : ""}`;
    const moves: [string, string] = [moveText(base, afterLevel, unit), moveText(afterLevel, served, unit)];
    return {
      mode: "chain", moves, rounded: [...moves, verdict].some((text) => text.includes("khoảng")),
      steps: [{ label: "Dự báo gốc", value: base }, { label: "Chỉ tính tự điều chỉnh mức bán", value: afterLevel }, { label: "Sau tất cả điều chỉnh", value: served }],
      verdict,
    };
  }
  if (totals.kind === "same") return { mode: "held", served, spread: totals.dailyChanged, text: "Tổng dự báo 28 ngày giữ nguyên" };
  if (totals.kind === "small") return { mode: "held", served, spread: totals.dailyChanged, text: "Tổng dự báo 28 ngày thay đổi dưới 1%" };
  // The change from the figures before rounding, with "khoảng" when the pair shown would give another one.
  const change = base > 0 ? `${moveText(base, served, unit)} (${Math.round(Math.abs(served / base - 1) * 100)}%)` : moveText(base, served, unit);
  return { mode: "pair", base, served, change, rounded: change.includes("khoảng") };
}

/* ------------------------------------------------------------------ the weekday chart */

export const WEEKDAY_SHORT = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const WEEKDAY_WORDS = ["thứ Hai", "thứ Ba", "thứ Tư", "thứ Năm", "thứ Sáu", "thứ Bảy", "Chủ nhật"];

export interface WeekdayBar {
  /** 0 Monday … 6 Sunday. */
  weekday: number;
  short: string;
  name: string;
  /** Σ forecast after ÷ Σ forecast before the shop's factors − 1, over this weekday's days of the period; null when the days before sum to 0. */
  share: number | null;
  /** The least and most a single day of this weekday was moved, as a share. */
  min: number;
  max: number;
  days: number;
}

export interface WeekdayPattern { bars: WeekdayBar[]; uneven: boolean }

/** A weekday's share as the chart labels it: "−14%", "+7%", "+<1%", "0%"; never "+0%". */
export function weekdayLabel(share: number | null): string {
  if (share === null) return "—";
  if (Math.abs(share) < SAME_SHARE) return "0%";
  const figure = Math.round(Math.abs(share) * 100);
  return `${share > 0 ? "+" : "−"}${figure === 0 ? "<1" : figure}%`;
}

/**
 * The shop's factors by weekday, only when they are nothing but the weekday factor: every day of the 28 told apart
 * (`appliedFactors`), its only part that moves it the weekday's, none kept to the limits. Each bar is the change of the
 * forecast over that weekday's days, Σ after ÷ Σ before − 1, the before being each day as served ÷ its multiplier; the level
 * correction is the same on every day, so it drops out. Never the weekday factors sent (`adjustments.weekday`), which the
 * service rescales per product; never a plain mean of multipliers. Null when any of that cannot be confirmed.
 */
export function weekdayPattern(detail: ForecastDetail | null, view: AppliedFactors = appliedFactors(detail)): WeekdayPattern | null {
  if (!detail || detail.status !== "OK" || view.kind !== "model" || !view.days || !view.separated) return null;
  const served = detail.forecast.dailyRates;
  if (!Array.isArray(served) || served.length < HORIZON_DAYS || !served.slice(0, HORIZON_DAYS).every((value) => finite(value) && value >= 0)) return null;
  const days = view.days;
  const weekdayOnly = days.every((day) => day.total !== null && day.parts !== null && day.limited === null
    && day.parts.some((part) => part.key === "weekday")
    && day.parts.every((part) => part.key === "weekday" || isOne(part.value)));
  if (!weekdayOnly || !days.some((day) => !isOne(day.total!))) return null;
  const bars: WeekdayBar[] = WEEKDAY_SHORT.map((short, weekday) => {
    const own = days.map((day, index) => ({ day, index })).filter(({ day }) => weekdayOf(day.date) === weekday);
    const after = own.reduce((sum, { index }) => sum + served[index], 0);
    const before = own.reduce((sum, { day, index }) => sum + served[index] / day.total!, 0);
    const shares = own.map(({ day }) => day.total! - 1);
    return {
      weekday, short, name: WEEKDAY_WORDS[weekday], days: own.length,
      share: before > 0 ? after / before - 1 : null,
      min: Math.min(...shares), max: Math.max(...shares),
    };
  });
  // Days of one weekday the factor moved the opposite ways, or over a point apart: the bar alone does not say it.
  const uneven = bars.some((bar) => (bar.min < -SAME_SHARE && bar.max > SAME_SHARE) || bar.max - bar.min > 0.01);
  return { bars, uneven };
}

/* ------------------------------------------------------------------ the shop's factors other than the weekday chart */

/** The factors confirmed to have applied, with their days: "Khuyến mãi · 05–06/01"; only when every day is told apart. */
export function appliedFactorLines(view: AppliedFactors): string[] {
  if (view.kind !== "model" || !view.separated) return [];
  const keys = view.factors.map(({ key }) => key);
  return view.factors.flatMap(({ key, status }) => {
    if (status.state !== "applied") return [];
    const label = shopItemLabel(key, keys);
    if (!label) return [];
    return [`${label} · ${status.days.length >= HORIZON_DAYS ? `cả ${HORIZON_DAYS} ngày` : daysText(status.days, periodText)}`];
  });
}

/* ------------------------------------------------------------------ the level correction */

export type LevelBasis =
  /** Applied, and the decision kept with the forecast is the scale it was served with. */
  | { state: "applied"; value: string; reason: string; pooled: string | null; limit: LevelLimit | null; view: LevelCorrectionView }
  /** Served with a scale the stored decision does not account for: its value only. */
  | { state: "unmatched"; value: string; note: string }
  /** Not applied, with the stored reason. */
  | { state: "off"; sentence: string; view: LevelCorrectionView | null }
  | { state: "unknown"; sentence: string };

/** The correction worked out and the one applied when the limits cut it: "Mức giảm tính được 59%", "Mức giảm được áp dụng 30%". */
export interface LevelLimit { way: "tăng" | "giảm"; needed: string; applied: string; note: string }

export const UNMATCHED_NOTE = "Chưa lưu đủ căn cứ của mức điều chỉnh đang dùng.";
const pct = (value: number) => `${Math.round(Math.abs(value) * 100)}%`;

/** Why the level was not corrected, in one sentence by the stored reason; only the reasons known are named. */
export function levelOffSentence(correction: ForecastCorrection): string {
  switch (correction.reason) {
    case "INCONSISTENT": return "Chưa tự điều chỉnh mức bán vì các tuần đối chiếu còn lệch khác nhau.";
    case "WITHIN_NOISE": return "Chưa tự điều chỉnh mức bán vì mức lệch còn trong phạm vi dao động thường gặp.";
    case "SMALL_DEVIATION": return `Chưa tự điều chỉnh mức bán vì mức cần điều chỉnh còn dưới ${pct(LEVEL_RULE.deadband)}.`;
    case "NOT_ENOUGH_WINDOWS": return correction.modelSince
      ? "Chưa đủ tuần đối chiếu theo phiên bản mô hình mới để tự điều chỉnh mức bán."
      : "Chưa đủ tuần đối chiếu để tự điều chỉnh mức bán.";
    default: return "Chưa tự điều chỉnh mức bán.";
  }
}

/**
 * Why an applied level decision was made, from that decision alone: "N tuần gần nhất" only from `recent` and only when those
 * weeks are all on its side; the pooled share from `noise.ratio`; the limit when the rule cut what was worked out. For block A
 * (today's decision) and for a checked week's own decision in block B.
 */
export function appliedReasons(correction: ForecastCorrection, view: LevelCorrectionView): { reason: string; pooled: string | null; limit: LevelLimit | null } {
  const used = correction.scale;
  const up = used > 1;
  const recent = view.weeks.filter((week) => week.recent);
  const sided = !!correction.recent && recent.length === correction.recent && recent.every((week) => week.ratio !== null && (up ? week.ratio > 1 : week.ratio < 1));
  const reason = sided
    ? `Trong ${correction.recent} tuần đối chiếu gần nhất, số bán đều ${up ? "cao" : "thấp"} hơn dự báo gốc.`
    : `Các tuần đối chiếu gần đây có số bán ở ngày thường ${up ? "cao" : "thấp"} hơn dự báo gốc.`;
  const noise = correction.noise;
  const pooled = noise && finite(noise.ratio) && view.weeks.length === correction.windows && correction.windows >= 1
    ? `Tính trên ${correction.windows} tuần đối chiếu, số bán ${noise.ratio < 1 ? "chỉ " : ""}bằng ${Math.round(noise.ratio * 100)}% dự báo gốc.`
    : null;
  const way = up ? "tăng" : "giảm";
  const limit: LevelLimit | null = view.limited && view.needed !== null && (view.needed > 1) === up
    ? { way, needed: pct(view.needed - 1), applied: pct(used - 1), note: `Hệ thống giới hạn mức ${way} tối đa ở ${pct(used - 1)}.` }
    : null;
  return { reason, pooled, limit };
}

/**
 * The level correction of block A. Its reason, the pooled weeks and the limit come from the stored decision, and only when
 * that decision is the scale the forecast was served with. "3 tuần" only from `recent`, and only when those weeks are all on
 * the side of the correction; the pooled share is the decision's own total sold ÷ total forecast over all its weeks
 * (`noise.ratio`, from the raw figures), never a sum of the rounded weeks.
 */
export function levelBasis(detail: ForecastDetail): LevelBasis {
  const details = detail.status === "OK" ? detail.forecast.details : undefined;
  const correction = details?.correction;
  const scale = appliedScale(detail);
  const view = levelCorrectionView(correction);
  if (correction?.reason === "APPLIED" && finite(correction.scale) && (scale === null || Math.abs(scale - correction.scale) <= 1e-6) && view) {
    return { state: "applied", value: shareText(correction.scale, true), ...appliedReasons(correction, view), view };
  }
  if (scale !== null && !isOne(scale)) return { state: "unmatched", value: shareText(scale, true), note: UNMATCHED_NOTE };
  if (correction) return { state: "off", sentence: levelOffSentence(correction), view };
  if (scale !== null) return { state: "off", sentence: "Chưa tự điều chỉnh mức bán.", view: null };
  return { state: "unknown", sentence: "Chưa đủ thông tin để xác định tự điều chỉnh mức bán." };
}
