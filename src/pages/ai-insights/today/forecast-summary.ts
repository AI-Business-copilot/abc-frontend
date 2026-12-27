import type { BehaviourDimension, ForecastDetail, ForecastFactors, ForecastHistory, ProductSegment, Reaction } from "@/api/ai-insights";
import { HISTORY_DAYS, addDays } from "../charts/chart-utils";
import { EVENT_NAMES, priceChangeText } from "../charts/forecast-explain";
import { shopToday } from "../hide-utils";
import { checkWeeks, comparable } from "../replenishment/forecast-check";
import { LEAN_SHARE } from "../replenishment/forecast-methods";
import { buildDemandPlan, periodText, versusReference } from "./demand-table";
import type { Explanation, Fact } from "./forecast-model";
import { AVERAGE_REASON, checkVerdict, FEW_CHECKED_REASON, forecastTrust, FULL_CHECK_WEEKS, isLeanReason, LARGE_ERROR_REASON, LEAN_LARGE, leanVerdict, MIN_CHECK_WEEKS, qualityTone, SHORT_CHECK_REASON, TRUST_LABELS, type QualityTone } from "./stock-summary";
import { fromPairs, replayMetrics, type CheckMetrics } from "./check-metrics";
import { totalChangeWord } from "./adjust-summary";

export { replayMetrics, replayWeeks, type CheckMetrics, type ReplayWeek } from "./check-metrics";

/**
 * The "Dự báo & AI" tab, block by block (F1 sales forecast, F2 what moves it, F3 how far to trust it, F4 what the shop's
 * sales showed, F5 technical facts), as data for the view: plain sentences with the numbers to catch first marked `**…**`,
 * and the facts behind them. Only what the forecast, its checks and the shop's measured factors really give is said; a
 * missing figure is left out or called unknown, never taken as 0.
 */

const num = (value: number, digits = 1) => value.toLocaleString("vi-VN", { maximumFractionDigits: digits });
const qty = (value: number, unit: string) => `${num(value)} ${unit}`;
/** A figure as it is shown (one decimal), so a gap or a share worked from it matches the figures on screen. */
const shown = (value: number) => Math.round(value * 10) / 10;
/** A share as a percentage without sign: 0.119 → "12%" (or "11,9%" with one digit). */
const pct = (share: number, digits = 0) => `${num(Math.abs(share) * 100, digits)}%`;
const signedPct = (share: number, digits = 0) => `${share >= 0 ? "+" : "−"}${pct(share, digits)}`;
const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const dmy = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
const span = (from: string, to: string, days: number) => `${dmy(from)}–${dmy(to)} (${days} ngày)`;

/* ------------------------------------------------------------------ F1 */

export interface SalesPeriod { days: number; from: string; to: string; total: number; perDay: number }

/** The forecast against one base: more, less or about the same; null when no share can be worked out (a base of 0). */
export interface SalesComparison { kind: "MORE" | "LESS" | "EQUAL"; share: number | null; text: string }

export interface SalesOutlook {
  /** NONE: no forecast at all; NOT_ENOUGH: the service could not forecast for lack of sales; READY: a forecast. */
  state: "NONE" | "NOT_ENOUGH" | "READY";
  /** The sentence for a missing forecast or a missing history. */
  message: string | null;
  past: SalesPeriod | null;
  next: SalesPeriod | null;
  /** The forecast against what sold, only over as many days as it covers (28); null for a shorter history. */
  pastCompare: SalesComparison | null;
  /** The usual sales over the 28 days (each weekday's plain-day mean), when the forecast sends them. */
  usual: { total: number; compare: SalesComparison | null } | null;
  range: { low: number; high: number } | null;
  /** The range is only roughly worked out (the 28-day mean's). */
  approximate: boolean;
  /** The forecast is old and its period started before today: its figure is named for the period, not "the next 28 days". */
  pastStart: boolean;
  /** Notes that change how the figures read, said right under them. */
  stale: { title: string; text: string } | null;
  stockout: string | null;
  /** The closed days the forecast counts no sales on. */
  closed: { periods: string[]; text: string } | null;
}

/** The usual level as the overview names it, with what it is behind its question icon. */
export const USUAL_TERM = "Mức bán ngày thường";
export const USUAL_EXPLAIN: Explanation = {
  what: "Số lượng ước tính bán được theo mức bán quen thuộc của mặt hàng, nếu không khuyến mãi và có đủ hàng.",
  use: "Giúp so sánh dự báo với mức bán quen thuộc để biết nhu cầu sắp tới dự kiến cao hơn hay thấp hơn.",
  how: "Hệ thống tính số bán trung bình của từng thứ trong 8 tuần gần nhất, chỉ sử dụng những ngày không khuyến mãi và còn hàng. Sau đó cộng theo các ngày trong kỳ dự báo. Ngày cửa hàng nghỉ được tính là không bán.",
};

/** What the range of the 28 days is, behind its question icon; the 28-day mean's range is said to be rough. */
export function rangeExplain(approximate: boolean): Explanation {
  return {
    what: "Khoảng ước tính tổng số lượng có thể bán trong kỳ dự báo nếu có đủ hàng.",
    use: "Giúp hình dung nhu cầu có thể thấp hơn hoặc cao hơn số lượng dự kiến, thay vì chỉ dựa vào một con số. Số lượng cần nhập còn phụ thuộc vào lượng hàng hiện có và thời gian nhận hàng.",
    how: `Hệ thống ước tính mức dưới và mức trên với mục tiêu khoảng 8 trên 10 trường hợp, số bán thực tế nằm trong khoảng này. Số bán vẫn có thể nằm ngoài khoảng dự báo.${approximate ? " Với cách tính theo mức bán trung bình, khoảng này chỉ là ước lượng gần đúng." : ""}`,
    guide: "khoang-du-bao",
  };
}

/** How a comparison line is worked out, behind its question icon; `base` names what the forecast is held against. */
export function versusExplain(base: string, unit = "cái"): Explanation {
  return {
    what: `Cho biết số lượng dự kiến bán trong 28 ngày tới nhiều hơn hay ít hơn ${base}.`,
    how: `Lấy số lượng dự kiến bán trừ ${base}, rồi chia cho mức đó để tính phần trăm. Nếu chênh lệch không quá 10% hoặc không quá 1 ${unit}, hệ thống hiển thị là gần bằng.`,
  };
}

/** The forecast against a base, by the same rule as everywhere (within 10% or 1 unit is about the same). */
function compareWith(next: number, base: number): SalesComparison | null {
  const versus = versusReference(shown(next), shown(base));
  if (versus.kind === "EQUAL") return { kind: "EQUAL", share: null, text: "Dự kiến gần bằng" };
  if (versus.share === null) return null;
  const more = versus.kind === "HIGHER";
  return { kind: more ? "MORE" : "LESS", share: more ? versus.share : -versus.share, text: `Dự kiến ${more ? "nhiều" : "ít"} hơn ${pct(versus.share)}` };
}

/**
 * The overview of the sales forecast: the 28 days ahead with their range first, then each base it is held against on its own
 * (what sold over the last 28 days, the usual sales over 28 days), and what changes how they read. Only what the forecast
 * gives is said: a base it lacks is left out, a share that cannot be worked out is not made up.
 */
export function salesOutlook(detail: ForecastDetail | null): SalesOutlook {
  const empty: SalesOutlook = {
    state: "NONE", message: "Chưa có dự báo bán hàng cho mặt hàng này.", past: null, next: null, pastCompare: null, usual: null, range: null,
    approximate: false, pastStart: false, stale: null, stockout: null, closed: null,
  };
  if (!detail) return empty;
  const recent = detail.history.slice(-HISTORY_DAYS);
  const sold = recent.reduce((sum, point) => sum + point.units, 0);
  const past: SalesPeriod | null = recent.length
    ? { days: recent.length, from: recent[0].day, to: recent[recent.length - 1].day, total: sold, perDay: sold / recent.length }
    : null;
  if (detail.status !== "OK" || !detail.asOf) {
    return { ...empty, state: "NOT_ENOUGH", message: "Chưa đủ số liệu bán hàng để dự báo cho mặt hàng này.", past };
  }

  const details = detail.forecast.details;
  const total = detail.forecast.totals.d28;
  const next: SalesPeriod = { days: 28, from: addDays(detail.asOf, 1), to: addDays(detail.asOf, 28), total, perDay: total / 28 };
  // A shorter history is shown as it is, never set against 28 days ahead.
  const pastCompare = past && past.days >= 28 ? compareWith(total, past.total) : null;
  const reference = details?.reference?.totals.d28;
  const usual = typeof reference === "number" ? { total: reference, compare: compareWith(total, reference) } : null;

  const band = details?.quantiles?.d28;
  const low = band ? Math.round(band.p10) : null;
  const high = band ? Math.round(band.p90) : null;
  const range = low !== null && high !== null && high > low ? { low, high } : null;

  const out = details?.stockoutDays28 ?? 0;
  const stockout = out > 0 && past
    ? `Trong ${Math.min(28, past.days)} ngày qua có ${out} ngày hết hàng, nên số bán ghi nhận có thể thấp hơn nhu cầu thực tế.` : null;
  const plan = buildDemandPlan(detail);
  const periods = (plan?.closed ?? []).map((period) => periodText(period.from, period.to));
  const closed = periods.length ? { periods, text: `Dự báo đã tính đến lịch nghỉ của cửa hàng: ${periods.join(", ")}.` } : null;

  return {
    state: "READY", message: past ? null : "Chưa đủ số liệu bán hàng thực tế để so sánh.", past, next, pastCompare, usual, range,
    approximate: !!details?.warnings?.includes("FALLBACK_INTERVALS_APPROXIMATE"),
    pastStart: !!detail.stale && next.from < shopToday(),
    stale: detail.stale ? { title: "Dự báo chưa cập nhật", text: "Nên phân tích lại trước khi quyết định nhập hàng." } : null,
    stockout, closed,
  };
}

/** The days of a period, short: "25/12–21/01". */
export const daySpan = (from: string, to: string) => `${dm(from)}–${dm(to)}`;

/* ------------------------------------------------------------------ F2 */

export interface FactorCard {
  key: string;
  title: string;
  /** Signed share of the forecast it accounts for; null when it is not measured. */
  effect: number | null;
  /**
   * In the forecast period but without a measure the view can trust: abc-ml sends an events share only from 3%, and nothing
   * tells "measured, under 3%" from "could not be measured", so neither is claimed (until abc-ml sends the state).
   */
  unmeasured?: boolean;
  points: string[];
  /** The days the share is measured on: the next 14 (promotion, price) or 28 (events, closed days). */
  days: 14 | 28 | null;
  source: string;
}

export interface FactorView {
  /** The factors that move the forecast by 3% or more, the biggest first (the view shows three). */
  cards: FactorCard[];
  /** Every factor the forecast has a figure for, small ones included, for the table. */
  rows: FactorCard[];
  note: string | null;
  method: string | null;
  byModel: boolean;
  reason: string | null;
  /** What the model could not read in full, said next to the promotion: a planned discount deeper than it learned. */
  limits: string[];
}

/** Effects this small are not called a factor, as on the forecast's earlier explanation (and abc-ml's own floor). */
const SMALL_EFFECT = 0.03;

/** Why the 28-day mean is used instead of the model, as the block says it when it leads with the method. */
const FALLBACK_TEXT: Record<string, string> = {
  FEW_CLEAN_DAYS: "Dữ liệu có nhiều ngày hết hàng hoặc nghỉ bán. Hệ thống hiện sử dụng mức bán trung bình gần đây để ước tính nhu cầu.",
  LOW_VOLUME: "Mặt hàng bán không thường xuyên. Hệ thống hiện sử dụng mức bán trung bình gần đây để ước tính nhu cầu.",
  CALENDAR_UNSUPPORTED: "Chưa đủ dữ liệu về các dịp lễ sắp tới. Hệ thống hiện sử dụng mức bán trung bình gần đây để ước tính nhu cầu.",
  BACKTEST_WORSE: "Phương pháp dự báo theo mức bán trung bình cho sai số thấp hơn khi kiểm chứng, nên được chọn cho lần dự báo này.",
};

/** Why the method in use was chosen, for the second layers. */
export const SELECTION_TEXT: Record<string, string> = {
  MODEL: "Mặt hàng có đủ số liệu bán hàng để dùng mô hình AI.",
  FEW_CLEAN_DAYS: "Có nhiều ngày hết hàng hoặc nghỉ bán gần đây nên số liệu chưa đủ ổn định cho mô hình AI.",
  LOW_VOLUME: "Mặt hàng bán rất chậm (dưới 1 sản phẩm mỗi 5 ngày) nên chưa đủ tín hiệu cho mô hình AI.",
  CALENDAR_UNSUPPORTED: "Kỳ dự báo nằm ngoài lịch ngày lễ mà hệ thống hỗ trợ.",
  BACKTEST_WORSE: "Trên các tuần gần đây của mặt hàng này, mức bán trung bình có sai số thấp hơn mô hình AI.",
};

export function methodName(detail: ForecastDetail): string {
  const reason = detail.forecast.details?.selectionReason;
  const byModel = reason ? reason === "MODEL" : detail.forecast.model !== "MEAN_28";
  return byModel ? "Mô hình AI (LightGBM)" : "Mức bán trung bình 28 ngày gần nhất";
}

/**
 * The events of the 28 days ahead, by date, named with their day: "Tết Dương lịch (01/01)". Read by date: abc-ml counts
 * `daysFromOrigin` from the first forecast day, and also lists Tết up to three weeks past the window.
 */
function eventNames(detail: ForecastDetail, limit = 28): string[] {
  const details = detail.forecast.details;
  if (!details || !detail.asOf) return [];
  const first = addDays(detail.asOf, 1), last = addDays(detail.asOf, 28);
  return (details.events ?? [])
    .filter((event) => event.date && event.date >= first && event.date <= last)
    .sort((a, b) => a.date.localeCompare(b.date))
    .slice(0, limit)
    .map((event) => `${EVENT_NAMES[event.id] ?? event.id} (${dm(event.date)})`);
}

/** The closed periods that fall in the 28 days ahead. */
function closedPeriods(detail: ForecastDetail): string[] {
  if (!detail.asOf) return [];
  const first = addDays(detail.asOf, 1), last = addDays(detail.asOf, 28);
  return (detail.closedRanges ?? []).filter((range) => range.to >= first && range.from <= last).map((range) => periodText(range.from, range.to));
}

/**
 * F2: what the model weighed in this forecast, measured by taking each factor out and asking again (abc-ml: promotions and a
 * price change over the next 14 days, events and closed days over 28). The shop's adjustments and the method are said apart.
 */
export function forecastFactors(detail: ForecastDetail | null): FactorView {
  if (!detail || detail.status !== "OK" || !detail.asOf) return { cards: [], rows: [], note: "Chưa có dự báo để giải thích.", method: null, byModel: false, reason: null, limits: [] };
  const details = detail.forecast.details;
  const method = methodName(detail);
  const byModel = method.startsWith("Mô hình AI");
  if (!details) return { cards: [], rows: [], note: "Chưa có thông tin chi tiết về các yếu tố ảnh hưởng đến dự báo này.", method, byModel, reason: null, limits: [] };
  const reason = byModel ? SELECTION_TEXT.MODEL : FALLBACK_TEXT[details.selectionReason] ?? SELECTION_TEXT[details.selectionReason] ?? null;
  const rows: FactorCard[] = [];

  // Results stored before abc-ml sent its measures have none: nothing was measured then.
  for (const driver of details.drivers ?? []) {
    if (driver.key === "promotion") {
      const points: string[] = [];
      if (driver.maxDiscount && driver.daysIn14) points.push(`Có chương trình giảm giá đến **${pct(driver.maxDiscount)}** trong ${driver.daysIn14} ngày của kỳ dự báo.`);
      if (driver.overlapDays) points.push(`Có ${driver.overlapDays} ngày khuyến mãi trùng dịp lễ. Mức ảnh hưởng của hai yếu tố được phân chia theo ước tính của hệ thống.`);
      rows.push({ key: "promotion", title: "Khuyến mãi", effect: driver.effect, points, days: 14, source: "Mô hình AI" });
    } else if (driver.key === "events") {
      const names = eventNames(detail);
      rows.push({
        key: "events", title: names.length ? names.join(", ") : "Dịp lễ", effect: driver.effect,
        points: [`Khi tính đến dịp lễ, mô hình dự báo lượng bán ${driver.effect > 0 ? "nhiều" : "ít"} hơn.`], days: 28, source: "Mô hình AI",
      });
    } else if (driver.key === "price") {
      rows.push({
        key: "price", title: "Đổi giá bán", effect: driver.effect,
        points: [driver.priceChange ? `${priceChangeText(driver.priceChange, shopToday())}.` : "Giá bán của mặt hàng vừa thay đổi."], days: 14, source: "Mô hình AI",
      });
    } else if (driver.key === "closure") {
      const periods = closedPeriods(detail);
      rows.push({
        key: "closure", title: "Lịch nghỉ của cửa hàng", effect: driver.effect,
        points: [periods.length ? `Cửa hàng dự kiến nghỉ vào ${periods.join(", ")}. Những ngày này không tính số bán.` : "Những ngày cửa hàng nghỉ không tính số bán."],
        days: 28, source: "Lịch nghỉ đã khai báo, mức ảnh hưởng do mô hình ước tính",
      });
    }
  }
  // Events of the 28 days without a share: not estimated, whatever the method (see `unmeasured`).
  const names = eventNames(detail);
  if (names.length && !rows.some((row) => row.key === "events")) {
    rows.push({ key: "events", title: names.join(", "), effect: null, unmeasured: true, points: [], days: null, source: "—" });
  }
  rows.sort((a, b) => Math.abs(b.effect ?? 0) - Math.abs(a.effect ?? 0));
  const cards = rows.filter((row) => row.effect !== null && Math.abs(row.effect) >= SMALL_EFFECT);
  const limits = (details.warnings ?? []).includes("PROMOTION_DEPTH_CLIPPED") ? [DEPTH_CLIPPED_TEXT] : [];
  return { cards, rows, note: null, method, byModel, reason, limits };
}

/** The base words the remark names: when both go the same way they are named together, short. */
const BASE_WORD = { EQUAL: "gần bằng", MORE: "cao hơn", LESS: "thấp hơn" } as const;

/**
 * F2's remark: what the two comparisons of the overview mean together, in words (no figures, they are above), and, for the
 * model, that it also reads the product's past sales in ways not measured apart. Null without a comparison.
 */
export function forecastRemark(outlook: SalesOutlook, byModel: boolean): { text: string; limit: string | null } | null {
  const past = outlook.pastCompare, usual = outlook.usual?.compare ?? null;
  let text: string;
  if (past && usual) {
    if (past.kind === usual.kind) text = `Dự báo ${BASE_WORD[past.kind]} số bán gần đây và mức bán ngày thường.`;
    else {
      const opposite = past.kind !== "EQUAL" && usual.kind !== "EQUAL";
      text = `Dự báo ${BASE_WORD[past.kind]} số bán trong 28 ngày qua nhưng ${opposite ? "vẫn " : ""}${BASE_WORD[usual.kind]} mức bán ngày thường.`;
    }
  } else if (past) text = `Dự báo ${BASE_WORD[past.kind]} số bán trong 28 ngày qua.`;
  else if (usual) text = `Dự báo ${BASE_WORD[usual.kind]} mức bán ngày thường.`;
  else return null;
  const apart = [past, usual].some((compare) => compare && compare.kind !== "EQUAL");
  return { text, limit: byModel && apart ? "Mô hình còn dựa trên diễn biến bán hàng trước đây. Hệ thống chưa xác định riêng được mức ảnh hưởng của các thông tin này." : null };
}

/** Recent sales this far from the usual level are said in the first layer; any gap is in the detail. */
const RECENT_GAP = 0.1;

export interface RecentLevel { recent: number; usual: number; share: number; significant: boolean; text: string }

/** The last 28 days on the days in stock against the usual level, a day each; null without 28 days or a usual level. */
export function recentLevel(detail: ForecastDetail | null, unit = "cái"): RecentLevel | null {
  const usualTotal = detail?.forecast.details?.reference?.totals.d28;
  const past = salesOutlook(detail).past;
  if (typeof usualTotal !== "number" || usualTotal <= 0 || !past || past.days < 28) return null;
  const inStock = past.days - (detail?.forecast.details?.stockoutDays28 ?? 0);
  if (inStock <= 0) return null;
  const recent = past.total / inStock;
  const usual = usualTotal / 28;
  const share = recent / usual - 1;
  return {
    recent, usual, share, significant: Math.abs(share) >= RECENT_GAP,
    text: `Những ngày còn hàng trong 28 ngày qua, mặt hàng bán trung bình **${qty(recent, unit)}/ngày**, ${recent > usual ? "cao" : "thấp"} hơn mức bán ngày thường là **${qty(usual, unit)}/ngày**.`,
  };
}

/** What the recent level says, in the detail, kept apart from any effect of a trend on the forecast. */
export const RECENT_NOTE = "Đây là các mức bán dùng để tham khảo, không phải mức ảnh hưởng riêng của xu hướng bán hàng đối với dự báo.";

const joinOr = (items: string[]) => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} hay ${items[items.length - 1]}`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * The plan of the 28 days ahead when nothing in it moves the forecast by 3%: what is not there, then what is there — a share
 * the model sent under 3% said as small, anything without a share as not estimated (never taken as small). Null without the
 * forecast's details.
 */
export function planText(detail: ForecastDetail | null): string | null {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  if (!detail?.asOf || !details) return null;
  const byModel = methodName(detail).startsWith("Mô hình AI");
  const drivers = details.drivers ?? [];
  const sent = (key: string) => drivers.some((driver) => driver.key === key);
  const promotion = sent("promotion");
  const events = eventNames(detail);
  const closed = closedPeriods(detail);
  const absent = [!promotion && "khuyến mãi", !events.length && "dịp lễ", !closed.length && "ngày nghỉ"].filter((item): item is string => !!item);
  // The events are measured together, so several are one item.
  const eventItem = events.length > 1 ? `các dịp lễ ${events.join(", ")}` : events[0];
  const closure = closed.length ? `lịch nghỉ ${closed.join(", ")}` : null;
  const present = [promotion && "khuyến mãi", eventItem, closure].filter((item): item is string => !!item);
  const lines: string[] = [];
  if (absent.length) lines.push(`Không có ${joinOr(absent)} trong kỳ dự báo.`);
  // Which of them the model sent a share for (under 3% here, else they would be cards); the rest are not estimated.
  const measured = byModel ? [promotion && "khuyến mãi", sent("events") && eventItem, sent("closure") && closure].filter((item): item is string => !!item) : [];
  const unmeasured = present.filter((item) => !measured.includes(item));
  const of = (list: string[]) => list.length === 1 ? (list[0] === eventItem && events.length === 1 ? "dịp này" : list[0] === eventItem ? "các dịp này" : "yếu tố này")
    : list.every((item) => item === eventItem) ? "các dịp này" : "các yếu tố này";
  if (unmeasured.length && !byModel) lines.push(`Kỳ dự báo có ${unmeasured.join(", ")}. Hệ thống chưa có ước tính riêng về mức ảnh hưởng của ${of(unmeasured)}.`);
  if (measured.length === 1) lines.push(`${capital(measured[0])} chỉ ảnh hưởng nhẹ đến dự báo (dưới 3%).`);
  else if (measured.length) lines.push(`Trong các yếu tố đã đo được (${measured.join(", ")}), chưa có yếu tố nào ảnh hưởng từ 3% trở lên.`);
  if (unmeasured.length && byModel) lines.push(`Kỳ dự báo có ${unmeasured.join(", ")}, nhưng hệ thống chưa có ước tính riêng về mức ảnh hưởng của ${of(unmeasured)}.`);
  return lines.join(" ");
}

export interface AdjustView {
  /** The total change on the right of the title; null when nothing is applied or it is not known. */
  badge: string | null;
  lines: string[];
  /** Each kind's own change, when both are applied. */
  parts: Array<{ label: string; value: string }>;
}

const changeWord = (share: number) => Math.abs(share) < 0.01 ? "Thay đổi dưới 1%" : `${share > 0 ? "Tăng" : "Giảm"} ${pct(share)}`;

/**
 * F2's adjustments, apart from the model's factors: which of the level correction and the shop's factors are applied, what they
 * change the 28 days by together (each one's too when both are), and whether the level is corrected. The detail is the next tab.
 */
export function adjustView(detail: ForecastDetail | null): AdjustView | null {
  if (!detail || detail.status !== "OK" || !detail.asOf) return null;
  const details = detail.forecast.details;
  if (!details) return { badge: null, lines: ["Chưa có thông tin về điều chỉnh dự báo."], parts: [] };
  const scale = details.correction?.reason === "APPLIED" && details.correction.scale !== 1 ? details.correction.scale : null;
  const multipliers = details.factorMultipliers?.slice(0, 28);
  const shopApplied = !!details.adjustments && !!multipliers?.some((value) => Math.abs(value - 1) > 0.005);
  if (scale === null && !shopApplied) return { badge: null, lines: ["Chưa áp dụng điều chỉnh nào trong kỳ dự báo này."], parts: [] };
  // The 28 days with the shop's factors against without them, as the forecast was served.
  let shop: number | null = null;
  if (shopApplied) {
    const daily = detail.forecast.dailyRates?.slice(0, 28);
    if (daily && daily.length === multipliers!.length && multipliers!.every((value) => value > 0)) {
      const without = daily.reduce((sum, value, index) => sum + value / multipliers![index], 0);
      shop = without > 0 ? daily.reduce((sum, value) => sum + value, 0) / without - 1 : null;
    }
  }
  const names = [scale !== null && "Tự điều chỉnh mức bán", shopApplied && "Yếu tố của cửa hàng"].filter((name): name is string => !!name);
  const lines = [`${names.join(" và ")} đang được áp dụng.`];
  const total = shopApplied && shop === null ? null : (scale ?? 1) * (1 + (shop ?? 0)) - 1;
  let badge: string | null = null;
  if (total !== null) {
    // The same words, on the same limits, as the adjustment tab's: "Tổng không đổi", "Thay đổi dưới 1%", "Tăng 12%".
    badge = totalChangeWord(total);
    if (badge === "Tổng không đổi") {
      lines.push("Dự báo được điều chỉnh theo từng ngày, nhưng tổng số lượng dự kiến bán trong 28 ngày không đổi.");
    } else if (badge === "Thay đổi dưới 1%") {
      lines.push("Tổng số lượng dự kiến bán thay đổi không đáng kể (dưới 1%).");
    } else {
      lines.push(`Sau điều chỉnh, lượng bán dự kiến trong 28 ngày ${total > 0 ? "tăng" : "giảm"} ${pct(total)} so với dự báo gốc.`);
    }
  }
  if (scale === null) lines.push("Chưa áp dụng Tự điều chỉnh mức bán.");
  const parts = scale !== null && shopApplied && shop !== null
    ? [{ label: "Tự điều chỉnh mức bán", value: changeWord(scale - 1) }, { label: "Yếu tố của cửa hàng", value: changeWord(shop) }] : [];
  if (parts.length) lines.push("Tổng mức điều chỉnh là kết quả kết hợp hai nhóm, không cộng trực tiếp hai tỷ lệ.");
  return { badge, lines, parts };
}

export const effectText = (effect: number) => signedPct(effect);

/* ------------------------------------------------------------------ F3 */



/**
 * The check F3 rests on: the forecasts that were given and can be compared (finished weeks the product did not run out in)
 * first; else the method in use re-run on the product's past weeks when there are at least two of them. Null without either.
 */
export function checkMetrics(detail: ForecastDetail | null, history: ForecastHistory | null | undefined): CheckMetrics | null {
  const weeks = comparable(checkWeeks(history));
  const published = fromPairs("PUBLISHED", weeks.map((week) => ({ predicted: week.predicted, actual: week.actual ?? 0 })), weeks[0]?.from ?? null, weeks[weeks.length - 1]?.to ?? null);
  if (published && published.wape !== null) return published;
  return replayMetrics(detail, 2);
}


export interface TrustView {
  /** The verdict of the check; null when the method in use has no verdict of its own (the recent average, judged by nothing). */
  label: string | null;
  tone: QualityTone;
  /** What was checked: "Kiểm tra dự báo 7 ngày trên 6 tuần · 15/11–26/12/2026"; null without a check that sold something. */
  period: string | null;
  /** Units sold a week and missed by a week, the two figures of the first layer; null when not both known or nothing sold. */
  figures: { sold: string; miss: string } | null;
  /** The lean: a heading only when it is the warning of the label, then its lines. Null without one. */
  lean: { title: string | null; lines: string[] } | null;
  /** Under the lean: the large error, few sales, too few units, a short check, or why there is nothing to judge. */
  lines: string[];
  /** The method, when it is the recent average: said as such, never as a verdict. */
  method: string | null;
  /** The forecast is old (F3-08): a warning apart from the verdict. */
  stale: string | null;
  /** At most two things that hold it back; the rest are in `more`. */
  notes: string[];
  more: string[];
  /** The few-sales note when a warning leaves it out of the first layer: said under the measures instead. */
  detailNote: string | null;
}

const NO_CHECK_REASON = "Chưa có đủ số liệu để đánh giá độ chính xác của dự báo.";
const STALE_REASON = "Dự báo chưa được cập nhật gần đây.";
const NOTHING_SOLD = "Mặt hàng không phát sinh số bán trong các tuần được kiểm tra, nên chưa đủ căn cứ để đánh giá độ chính xác của dự báo.";

/** A product selling up to this many units a week swings by chance alone by about a third of that, so a large error there says little about the forecast. */
const FEW_SOLD_PER_WEEK = 10;
const NOTABLE_ERROR = 0.3;

/** When the error share is high on a product that sells little: the share said, and that a few units make it. Null otherwise. */
export function fewSalesNote(metrics: CheckMetrics | null, unit = "cái"): string | null {
  if (!metrics || metrics.wape === null || metrics.mae === null || !metrics.soldPerWeek) return null;
  if (metrics.wape < NOTABLE_ERROR || metrics.soldPerWeek > FEW_SOLD_PER_WEEK) return null;
  return `Tỷ lệ sai số là ${pct(metrics.wape)}. Do mặt hàng bán ít, chênh lệch vài ${unit} cũng có thể tạo ra tỷ lệ sai số cao. Nên xem thêm mức lệch mỗi tuần và xu hướng sai lệch.`;
}

/**
 * The lean of the checked weeks in words. `judged`: the label's rule applies (the model, enough units). A lean that meets the
 * rule (from 20%, on the same side in 3/4 of the weeks) is the warning, headed; one from 20% that does not is said with its
 * weeks and that it falls short; the recent average gets the plain total only.
 */
function leanOf(metrics: CheckMetrics, judged: boolean): TrustView["lean"] {
  const share = metrics.biasShare;
  if (share === null) return null;
  if (Math.abs(share) < LEAN_SHARE) return { title: null, lines: ["Tổng lượng dự báo gần bằng tổng số bán thực tế (lệch dưới 5%) trong các tuần được kiểm tra."] };
  const side = share > 0 ? "cao" : "thấp";
  const total = `Tổng lượng dự báo ${side} hơn số bán thực tế khoảng **${pct(share)}**`;
  const weeks = metrics.sameSide != null ? `Dự báo ${side} hơn thực tế ở ${metrics.sameSide} trong ${metrics.weeks} tuần` : null;
  if (judged && weeks && leanVerdict(metrics)) {
    return { title: `Có xu hướng dự báo ${side} hơn thực tế`, lines: [`${weeks}. ${total}.`, `Cần lưu ý nguy cơ đánh giá nhu cầu quá ${side} nếu tình trạng này tiếp diễn.`] };
  }
  if (judged && weeks && Math.abs(share) >= LEAN_LARGE) return { title: null, lines: [`${total}. ${weeks}, chưa đạt điều kiện cảnh báo sai lệch kéo dài.`] };
  return { title: null, lines: [`${total} trong các tuần được kiểm tra.`] };
}

/**
 * F3: the verdict (the alert tab's rule and words; an old forecast is warned apart, and the recent average gets none of its
 * own), the two figures of the check in units, the lean, and what holds the forecast back. Nothing unknown is said as 0.
 */
export function trustView(detail: ForecastDetail | null, metrics: CheckMetrics | null, loading = false, unit = "cái"): TrustView {
  const empty = { period: null, figures: null, lean: null, method: null, stale: null, notes: [], more: [], detailNote: null };
  if (loading) return { ...empty, label: "Đang kiểm tra", tone: "neutral", lines: ["Đang kiểm tra dự báo…"] };
  // The check is of past weeks, so an old forecast still has one: its age is warned apart.
  const trust = forecastTrust(detail?.stale ? { ...detail, stale: false } : detail, {}, false, metrics);
  if (trust.tone === "missing") return { ...empty, label: trust.label, tone: "neutral", lines: ["Chưa có dự báo cho mặt hàng này nên chưa thể đánh giá."] };
  const average = trust.basis === "AVERAGE";
  const verdict = checkVerdict(metrics);
  const sold = metrics !== null && metrics.wape !== null;
  const counted = sold && metrics!.weeks >= MIN_CHECK_WEEKS && verdict !== "FEW_UNITS";
  const label = average ? (counted ? null : TRUST_LABELS.FEW) : trust.label;
  const lines: string[] = [];
  let period: string | null = null;
  let figures: TrustView["figures"] = null;
  let lean: TrustView["lean"] = null;
  let detailNote: string | null = null;
  if (metrics && sold) {
    period = `Kiểm tra dự báo 7 ngày trên ${metrics.weeks} tuần${metrics.from && metrics.to ? ` · ${dm(metrics.from)}–${dmy(metrics.to)}` : ""}`;
    if (metrics.mae !== null && metrics.soldPerWeek) figures = { sold: qty(metrics.soldPerWeek, unit), miss: qty(metrics.mae, unit) };
    else lines.push(`Tỷ lệ sai số khoảng **${pct(metrics.wape!)}** so với số bán thực tế.`);
    lean = leanOf(metrics, !average && counted);
    if (!average && verdict === "LARGE") lines.push(`${LARGE_ERROR_REASON} (khoảng ${pct(metrics.wape!)}).`);
    if (verdict === "FEW_UNITS") lines.push(FEW_CHECKED_REASON);
    else {
      // A warning comes first on the first layer; the few sales behind a high share are still said, under the measures.
      const few = fewSalesNote(metrics, unit);
      if (few && label === TRUST_LABELS.OFF) detailNote = few;
      else if (few) lines.push(few);
    }
    if (metrics.weeks < FULL_CHECK_WEEKS) lines.push(`Kết quả mới được kiểm tra trên ${metrics.weeks} tuần nên chỉ mang tính tham khảo.`);
  } else lines.push(metrics ? NOTHING_SOLD : "Chưa có đủ số bán thực tế để đánh giá độ chính xác của dự báo.");
  const stale = detail?.stale ? "Dự báo chưa được cập nhật gần đây. Nên phân tích lại trước khi quyết định nhập hàng." : null;
  // What the lines above say already (the large error, the lean, the short check, the method) is not said twice among the notes.
  const reasons = trust.reasons.filter((reason) => reason !== STALE_REASON && reason !== NO_CHECK_REASON && reason !== AVERAGE_REASON && reason !== FEW_CHECKED_REASON
    && !reason.startsWith(LARGE_ERROR_REASON) && !reason.startsWith(SHORT_CHECK_REASON) && !isLeanReason(reason));
  return {
    label, tone: qualityTone(label), period, figures, lean, lines, stale, notes: reasons.slice(0, 2), more: reasons.slice(2), detailNote,
    method: average ? "Phương pháp đang dùng: Mức bán trung bình gần đây." : null,
  };
}

export interface MetricCard {
  key: "mae" | "wape" | "bias";
  /** The plain name on the card; `term` adds the technical one where the explanation opens. */
  title: string;
  term: string;
  value: string;
  note: string;
  explain: Explanation;
}

/** F3: the three measures in plain words, each unknown one said so. */
export function metricCards(metrics: CheckMetrics | null, unit = "cái"): MetricCard[] {
  const unknown = "Chưa xác định";
  const mae = metrics?.mae ?? null;
  const wape = metrics?.wape ?? null;
  const lean = metrics?.biasShare ?? null;
  // Nothing sold over the weeks: the shares have nothing to be a share of, and the miss is only what was forecast.
  const nothingSold = metrics !== null && metrics.wape === null && metrics.mae !== null;
  const noShare = "Không xác định được vì các tuần kiểm tra không có số bán thực tế.";
  return [
    {
      key: "mae", title: "Mức lệch trung bình", term: "Mức lệch trung bình (MAE)",
      value: mae === null ? unknown : `${qty(mae, unit)}/tuần`,
      note: mae === null ? "Chưa có số liệu từng tuần để tính."
        : nothingSold ? "Các tuần kiểm tra không phát sinh số bán. Mức lệch này phản ánh chênh lệch giữa lượng dự báo và số bán bằng 0, nhưng chưa đủ căn cứ để đánh giá độ chính xác của dự báo."
        : metrics?.soldPerWeek ? `Mỗi tuần bán trung bình ${qty(metrics.soldPerWeek, unit)}, dự báo thường lệch khoảng ${qty(mae, unit)}.`
          : `Mỗi tuần dự báo thường lệch khoảng ${qty(mae, unit)}.`,
      explain: {
        what: `Trung bình mỗi tuần, số lượng dự báo lệch bao nhiêu ${unit} so với số bán thực tế, không phân biệt dự báo cao hay thấp.`,
        use: "Giúp hình dung mức lệch bằng số lượng hàng. So sánh với số bán trung bình mỗi tuần để biết mức lệch đó lớn hay nhỏ.",
        how: "Với mỗi tuần được kiểm tra, lấy chênh lệch giữa số lượng dự báo và số bán thực tế, bỏ dấu âm, rồi tính trung bình của tất cả các tuần.",
        guide: "cach-do-sai-so",
      },
    },
    {
      key: "wape", title: "Tỷ lệ sai số", term: "Tỷ lệ sai số (WAPE)",
      value: wape === null ? unknown : pct(wape, 1),
      note: wape === null ? (nothingSold ? noShare : "Chưa có số lượng bán thực tế để so sánh.") : `Tổng mức lệch của các tuần kiểm tra bằng khoảng ${pct(wape)} tổng số bán thực tế.`,
      explain: {
        what: "Cho biết tổng mức lệch của các tuần kiểm tra chiếm bao nhiêu phần trăm tổng số bán thực tế. Khi so sánh trên cùng dữ liệu, tỷ lệ càng thấp thì dự báo càng sát thực tế.",
        use: "Giúp so sánh các phương pháp dự báo trên cùng mặt hàng. Với mặt hàng bán ít, tỷ lệ sai số có thể cao dù số lượng lệch không nhiều, nên cần xem thêm mức lệch trung bình mỗi tuần.",
        how: `Cộng mức lệch của tất cả các tuần được kiểm tra, không để phần dự báo cao và thấp bù trừ cho nhau, rồi chia cho tổng số bán thực tế. Ví dụ, tổng bán 100 ${unit} và tổng mức lệch 20 ${unit} thì tỷ lệ sai số là 20%. Tỷ lệ sai số có thể vượt 100%, đặc biệt khi số bán thực tế rất ít.`,
        guide: "cach-do-sai-so",
      },
    },
    {
      key: "bias", title: "Xu hướng sai lệch", term: "Xu hướng sai lệch (Bias)",
      value: lean === null ? unknown : signedPct(lean),
      note: lean === null ? (nothingSold ? noShare : "Chưa có số liệu để tính.")
        : Math.abs(lean) < LEAN_SHARE ? "Dưới 5%: dự báo không lệch hẳn về phía cao hay thấp."
          : `Tổng lượng dự báo ${lean > 0 ? "cao" : "thấp"} hơn tổng số bán thực tế khoảng ${pct(lean)}. Cần lưu ý nguy cơ dự báo ${lean > 0 ? "thừa" : "thiếu"} nếu tình trạng này tiếp diễn.`,
      explain: {
        what: "Cho biết khi tính gộp các tuần đã kiểm tra, hệ thống dự báo nhiều hơn hay ít hơn số bán thực tế. Dấu cộng là dự báo thừa, dấu trừ là dự báo thiếu.",
        use: "Giúp nhận biết dự báo có lệch về một phía hay không. Nếu tình trạng dự báo thừa tiếp diễn, cửa hàng có thể đánh giá nhu cầu quá cao. Ngược lại, dự báo thiếu có thể khiến cửa hàng đánh giá nhu cầu quá thấp. Tỷ lệ sai số cao nhưng xu hướng sai lệch gần 0% nghĩa là các phần dự báo thừa và thiếu đang bù trừ nhau, không có nghĩa là dự báo đã chính xác.",
        how: "Cộng các phần chênh lệch giữa dự báo và số bán thực tế của từng tuần, giữ nguyên dấu cộng hoặc trừ, rồi chia cho tổng số bán thực tế. Hệ thống xem mức lệch nằm trong khoảng −5% đến +5% là không lệch rõ rệt về một phía.",
        guide: "cach-do-sai-so",
      },
    },
  ];
}

/** F3's second layer: what kind of check it is, on what and over which weeks. */
export function checkFacts(metrics: CheckMetrics | null, product?: { name: string; sku: string } | null): Fact[] {
  if (!metrics) return [{ label: "Kết quả kiểm tra", value: "Chưa có đủ tuần để so sánh dự báo với số bán thực tế." }];
  const facts: Fact[] = [
    { label: "Cách kiểm tra", value: metrics.kind === "PUBLISHED" ? "So sánh dự báo đã đưa ra với số lượng bán thực tế sau đó." : "Dự báo lại từng tuần bằng dữ liệu có trước tuần đó." },
    { label: "Mặt hàng được kiểm tra", value: product ? `${product.name} (${product.sku})` : "Mặt hàng đang xem" },
  ];
  if (metrics.from && metrics.to) facts.push({ label: "Thời gian kiểm tra", value: `${dmy(metrics.from)}–${dmy(metrics.to)}` });
  facts.push({ label: "Số tuần đã kiểm tra", value: `${metrics.weeks} tuần hợp lệ` });
  facts.push({ label: "Kỳ dự báo được kiểm tra", value: "7 ngày" });
  return facts;
}

/** Under the facts of the check: what it covers, and which days and weeks it counts (the rule of abc-ml's backtest). */
export const CHECK_SCOPE_NOTE = "Kết quả này chỉ cho biết dự báo 7 ngày của riêng mặt hàng đang xem sát với thực tế đến đâu. Đây không phải đánh giá chức năng dự báo của cả cửa hàng, và cũng không áp dụng cho dự báo 14 ngày hay 28 ngày.";
export const CHECK_DAYS_NOTE = "Không tính những ngày hết hàng hoặc chưa rõ tồn kho. Chỉ kiểm tra những tuần có ít nhất 4 ngày đủ điều kiện.";
/** What a day fit to be counted is, behind the question icon of CHECK_DAYS_NOTE. */
export const CHECK_DAYS_EXPLAIN: Explanation = {
  what: "Ngày đủ điều kiện là ngày mà cuối ngày mặt hàng vẫn còn hàng và hệ thống xác định được số tồn kho đó.",
  use: "Vào ngày hết hàng, số bán thấp vì không có hàng để bán chứ không phải vì khách mua ít. Nếu tính cả những ngày này, dự báo sẽ bị xem là lệch dù nhu cầu thực tế vẫn có.",
  how: "Mỗi tuần kiểm tra có 7 ngày. Ngày hết hàng hoặc chưa rõ tồn kho cuối ngày được bỏ ra khỏi cả dự báo lẫn số bán. Tuần còn từ 4 ngày đủ điều kiện trở lên mới được dùng để kiểm tra; tuần ít hơn 4 ngày bị bỏ qua vì còn quá ít ngày để so sánh. Cột \"Số ngày\" trong bảng từng tuần cho biết mỗi tuần được tính bao nhiêu ngày.",
};

/* ------------------------------------------------------------------ F4 */

export interface TraitCard {
  /** The dimension: "PROMOTION", or the event group ("gift", "shopping_day"…). */
  key: BehaviourDimension;
  title: string;
  reaction: Reaction;
  /** Sold on those days against ordinary days, minus 1; null when the reaction is "about the same". */
  change: number | null;
  /** Under the figure on the card: "Bán nhiều hơn ngày thường" / "Bán ít hơn ngày thường"; null when about the same. */
  direction: string | null;
  /** The product's own sales, or its category's (a product without enough of its own). */
  own: boolean;
  source: string;
  /** The detail's sentence, said as an estimate: the figure is pulled towards "no change" and read against an estimated level. */
  estimate: string;
  scope: "Mặt hàng" | "Danh mục";
  scopeText: string;
  observations: string;
  /** The days the figure was read on. */
  counted: string;
}

export interface TraitView { intro: string; cards: TraitCard[]; measuredAt: string | null }

const TRAIT_TITLES: Record<BehaviourDimension, string> = {
  PROMOTION: "Khuyến mãi", tet: "Dịp Tết", gift: "Dịp tặng quà", shopping_day: "Ngày hội mua sắm", school: "Mùa tựu trường",
};
const TRAIT_WHEN: Record<BehaviourDimension, string> = {
  PROMOTION: "khi có khuyến mãi", tet: "vào dịp Tết", gift: "vào các dịp tặng quà", shopping_day: "vào các ngày hội mua sắm", school: "vào mùa tựu trường",
};
export const TRAITS_EMPTY = "Chưa đủ dữ liệu bán hàng để xác định đặc điểm bán hàng trong lịch sử.";
export const TRAITS_UNKNOWN = "Chưa có thông tin về đặc điểm bán hàng.";

function traitEstimate(dimension: BehaviourDimension, own: boolean, change: number | null): string {
  if (change === null) return "Chưa ghi nhận sự thay đổi đáng kể của mức bán so với ngày thường.";
  const who = own ? "của mặt hàng này" : "của các mặt hàng cùng loại";
  return `Ước tính mức bán ${who} ${TRAIT_WHEN[dimension]} ${change >= 0 ? "cao hơn" : "thấp hơn"} ngày thường khoảng ${Math.round(Math.abs(change) * 100)}%.`;
}

/**
 * F4: how this product's sales reacted to promotions and occasions in the shop's own history (its own sales first, its
 * category's otherwise), as backend `forecast-behaviour.ts` measured it: no figure is worked out here. These are not the
 * forecast's adjustments; the adjustments of the same days are found apart, from the tracked rows (`traitAdjustments`).
 */
export function shopTraits(factors: ForecastFactors | null | undefined, variantId: string): TraitView {
  if (!factors) return { intro: TRAITS_UNKNOWN, cards: [], measuredAt: null };
  const behaviour = factors.behaviour?.[variantId] as Partial<Record<BehaviourDimension, ProductSegment>> | undefined;
  const cards: TraitCard[] = [];
  for (const dimension of ["PROMOTION", "gift", "shopping_day", "tet", "school"] as const) {
    const item = behaviour?.[dimension];
    if (!item?.reaction || item.source === "NONE" || item.lift === null) continue;
    const own = item.source === "OWN_HISTORY";
    const change = item.reaction === "FLAT" ? null : item.lift - 1;
    cards.push({
      key: dimension, title: TRAIT_TITLES[dimension], reaction: item.reaction, change,
      direction: change === null ? null : change >= 0 ? "Bán nhiều hơn ngày thường" : "Bán ít hơn ngày thường",
      own, source: own ? "Dữ liệu của mặt hàng này" : "Dữ liệu các mặt hàng cùng loại",
      estimate: traitEstimate(dimension, own, change),
      scope: own ? "Mặt hàng" : "Danh mục",
      scopeText: own ? "Lịch sử bán hàng của riêng mặt hàng đang xem." : "Ước tính từ lịch sử bán hàng của các mặt hàng thuộc danh mục phù hợp tại cửa hàng.",
      observations: own ? `${item.occasions} ${dimension === "PROMOTION" ? "đợt khuyến mãi" : "dịp"}` : "Chưa xác định",
      counted: dimension === "PROMOTION" ? "Ngày khuyến mãi không trùng dịp lễ, còn hàng và mở cửa" : "Ngày trước và trong dịp, không có khuyến mãi, còn hàng và mở cửa",
    });
  }
  return { intro: cards.length ? "" : TRAITS_EMPTY, cards, measuredAt: factors.measuredAt ?? null };
}

/* ------------------------------------------------------------------ F5 */

/** Hour and day of a moment in the shop's time zone. */
export function shopClock(iso: string): { time: string; date: string } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return { time: `${get("hour")}:${get("minute")}`, date: `${get("day")}/${get("month")}/${get("year")}` };
}

/** Service warnings said elsewhere: the promotion depth next to the promotion (F2), the average's range in its explanation (F1). */
export const DEPTH_CLIPPED_TEXT = "Mức giảm giá dự kiến vượt quá mức mô hình từng học. Dự báo chỉ tính đến mức giảm giá sâu nhất mà mô hình đã học.";
const SAID_ELSEWHERE = new Set(["PROMOTION_DEPTH_CLIPPED", "FALLBACK_INTERVALS_APPROXIMATE"]);
const CATEGORY_NAMES: Record<string, string> = {
  ao_thun: "Áo thun", ao_khoac: "Áo khoác", quan_jean: "Quần jean", vay_dam: "Váy, đầm", phu_kien: "Phụ kiện",
  cham_soc_da: "Chăm sóc da", trang_diem: "Trang điểm", nuoc_hoa_qua_tang: "Nước hoa, quà tặng",
};

export interface TechView {
  /** "02:03 ngày 25/12/2026"; null when the run's time is not known. */
  made: string | null;
  /** The last sales day the forecast read, as the forecast gives it (never worked out from `made`); null when not known. */
  cutoff: string | null;
  /** What the forecast was made with: the model trained on simulated sales from the shop's own, or the recent average. */
  note: string | null;
  /** Said instead of everything when the product has no forecast. */
  empty: string | null;
  /** The detail, in three groups: method and model, data and scope, this run. */
  groups: Array<{ title: string; facts: Fact[] }>;
  runId: string | null;
  /** Warnings of the service not said in another block (unknown codes, as they come). */
  warnings: string[];
}

/**
 * F5: when the forecast in use was made and from which sales first, then how, grouped. Every fact comes from that same forecast.
 * The model's version and training data come with every run of the service, so for a product on the recent average they are
 * said as the system's model, not the one that made this forecast.
 */
export function technicalView(detail: ForecastDetail | null): TechView {
  if (!detail) return { made: null, cutoff: null, note: null, empty: "Chưa có thông tin kỹ thuật vì mặt hàng này chưa có dự báo.", groups: [], runId: null, warnings: [] };
  const clock = detail.run?.madeAt ? shopClock(detail.run.madeAt) : null;
  const cutoff = detail.asOf ? dmy(detail.asOf) : null;
  const { forecast } = detail;
  const details = forecast.details;
  const ready = detail.status === "OK";
  const byModel = ready && methodName(detail).startsWith("Mô hình AI");
  const synthetic = !!forecast.datasetKind?.startsWith("synthetic");
  const training = forecast.datasetKind ? (synthetic ? "Dữ liệu bán hàng mô phỏng" : forecast.datasetKind) : null;
  const unused = " (không dùng cho dự báo này)";

  const model: Fact[] = [];
  if (ready) model.push({ label: "Phương pháp dự báo", value: methodName(detail) });
  if (byModel) {
    model.push({ label: "Phiên bản mô hình", value: forecast.modelVersion ?? "Chưa xác định" });
    if (training) model.push({ label: "Dữ liệu huấn luyện mô hình", value: training });
    const match = details?.modelCategory;
    if (match?.category) model.push({ label: "Nhóm hàng dùng để dự báo", value: CATEGORY_NAMES[match.category] ?? match.category });
  } else {
    model.push({ label: "Phiên bản mô hình AI của hệ thống", value: forecast.modelVersion ? `${forecast.modelVersion}${unused}` : "Không sử dụng" });
    if (training) model.push({ label: "Dữ liệu huấn luyện của mô hình AI", value: `${training}${unused}` });
  }
  if (details) {
    const fallback = details.selectionReason !== "MODEL";
    model.push({ label: "Phương pháp thay thế", value: fallback ? "Có: mức bán trung bình 28 ngày gần nhất" : "Không sử dụng" });
    if (fallback) model.push({ label: "Lý do dùng phương pháp thay thế", value: SELECTION_TEXT[details.selectionReason] });
  }

  const data: Fact[] = [{ label: "Phạm vi dự báo", value: "Từng mặt hàng (SKU)" }];
  // abc-ml reports the days of history it was sent; its features read at most a fixed window of them.
  data.push({ label: "Lịch sử bán hàng được cung cấp", value: `${forecast.seriesDays.toLocaleString("vi-VN")} ngày` });
  if (ready && detail.asOf) data.push({ label: "Kỳ dự báo", value: span(addDays(detail.asOf, 1), addDays(detail.asOf, 28), 28) });

  const run: Fact[] = [];
  if (details) {
    const steps: string[] = [];
    if (details.correction?.reason === "APPLIED") steps.push("tự điều chỉnh mức bán");
    if (details.adjustments && details.factorMultipliers?.some((value) => Math.abs(value - 1) > 0.005)) steps.push("theo yếu tố của cửa hàng");
    if ((detail.closedRanges ?? []).length) steps.push("theo lịch nghỉ");
    run.push({ label: "Điều chỉnh dự báo", value: steps.length ? `Có: ${steps.join(", ")}` : "Không sử dụng" });
  }

  const note = !ready ? null
    : !byModel ? "Dự báo hiện tại được tính từ mức bán gần đây của mặt hàng, không sử dụng mô hình AI."
      : synthetic ? "Mô hình AI được huấn luyện bằng dữ liệu bán hàng mô phỏng. Khi dự báo, hệ thống sử dụng số liệu bán hàng đã ghi nhận của cửa hàng làm dữ liệu đầu vào." : null;
  return {
    made: clock ? `${clock.time} ngày ${clock.date}` : null, cutoff, note, empty: null,
    groups: [{ title: "Phương pháp và mô hình", facts: model }, { title: "Dữ liệu và phạm vi dự báo", facts: data }, { title: "Thông tin lần dự báo", facts: run }],
    runId: detail.run?.id ?? null,
    warnings: (details?.warnings ?? []).filter((code) => !SAID_ELSEWHERE.has(code)),
  };
}
