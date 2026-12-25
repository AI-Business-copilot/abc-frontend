import type { BehaviourDimension, ForecastDetail, ForecastFactors, ForecastHistory, ProductSegment, Reaction } from "@/api/ai-insights";
import { HISTORY_DAYS, addDays } from "../charts/chart-utils";
import { EVENT_NAMES, priceChangeText } from "../charts/forecast-explain";
import { shopToday } from "../hide-utils";
import { checkWeeks, comparable } from "../replenishment/forecast-check";
import { LEAN_SHARE } from "../replenishment/forecast-methods";
import { buildDemandPlan, periodText, versusReference } from "./demand-table";
import type { Explanation, Fact } from "./forecast-model";
import { forecastTrust, FULL_CHECK_WEEKS, isLeanReason, LARGE_ERROR_REASON, SHORT_CHECK_REASON } from "./stock-summary";
import { fromPairs, replayMetrics, type CheckMetrics } from "./check-metrics";

export { replayMetrics, replayWeeks, type CheckMetrics, type ReplayWeek } from "./check-metrics";
import type { EvidenceTone } from "./stock-evidence";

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
const whole = (value: number, unit: string) => `${Math.round(value).toLocaleString("vi-VN")} ${unit}`;
/** A share as a percentage without sign: 0.119 → "12%" (or "11,9%" with one digit). */
const pct = (share: number, digits = 0) => `${num(Math.abs(share) * 100, digits)}%`;
const signedPct = (share: number, digits = 0) => `${share >= 0 ? "+" : "−"}${pct(share, digits)}`;
const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const dmy = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
const span = (from: string, to: string, days: number) => `${dmy(from)}–${dmy(to)} (${days} ngày)`;

/* ------------------------------------------------------------------ F1 */

export interface SalesPeriod { days: number; from: string; to: string; total: number; perDay: number }

export interface SalesOutlook {
  /** NONE: no forecast at all; NOT_ENOUGH: the service could not forecast for lack of sales; READY: a forecast. */
  state: "NONE" | "NOT_ENOUGH" | "READY";
  /** The sentence for a missing forecast or a missing history (F1-07, F1-08, F1-10). */
  message: string | null;
  past: SalesPeriod | null;
  next: SalesPeriod | null;
  /** What the forecast is compared with, over a period as long as the forecast. */
  base: { total: number; label: string; how: string } | null;
  /** The forecast against the base: signed share (null when about the same). Null when the base is missing or 0. */
  change: { kind: "UP" | "DOWN" | "FLAT"; share: number | null; text: string } | null;
  range: { low: number; high: number; text: string } | null;
  /** The closed days the forecast counts no sales on (F1-06). */
  closed: { periods: string[]; text: string } | null;
}

/** The usual level as F1's sentence names it; the view puts its explanation right after these words. */
export const USUAL_TERM = "mức bán ngày thường";
export const USUAL_EXPLAIN: Explanation = {
  what: "Số lượng ước tính bán được trong 28 ngày tới dựa trên mức bán quen thuộc của mặt hàng, khi không có khuyến mãi và có đủ hàng.",
  use: "Làm mốc để thấy dự báo đang cao hơn hay thấp hơn mức bán quen thuộc. Dự báo cao hơn mốc này thường do có khuyến mãi hay dịp lễ sắp tới; thấp hơn thường do có ngày nghỉ hoặc mặt hàng đang bán chậm lại.",
  how: "Hệ thống tính mức bán trung bình của từng thứ trong tuần dựa trên 8 tuần gần nhất, chỉ sử dụng những ngày không khuyến mãi và còn hàng. Sau đó cộng mức bán tương ứng với từng ngày trong 28 ngày tới. Những ngày cửa hàng dự kiến nghỉ được tính là không bán.",
};

/**
 * F1: what sold over the last 28 days, what is expected over the next 28 and whether that is more or less than the usual
 * sales over as many days. The usual sales are the forecast's own reference (each weekday's mean of plain days) when it
 * sends one, else the last 28 days when there are 28 of them; without either there is no comparison.
 */
export function salesOutlook(detail: ForecastDetail | null, unit = "cái"): SalesOutlook {
  const empty: SalesOutlook = { state: "NONE", message: "Chưa có dự báo bán hàng cho mặt hàng này.", past: null, next: null, base: null, change: null, range: null, closed: null };
  if (!detail) return empty;
  const recent = detail.history.slice(-HISTORY_DAYS);
  const sold = recent.reduce((sum, point) => sum + point.units, 0);
  const past: SalesPeriod | null = recent.length
    ? { days: recent.length, from: recent[0].day, to: recent[recent.length - 1].day, total: sold, perDay: sold / recent.length }
    : null;
  if (detail.status !== "OK" || !detail.asOf) {
    return { ...empty, state: "NOT_ENOUGH", message: "Chưa đủ số liệu bán hàng để dự báo cho mặt hàng này.", past };
  }

  const total = detail.forecast.totals.d28;
  const next: SalesPeriod = { days: 28, from: addDays(detail.asOf, 1), to: addDays(detail.asOf, 28), total, perDay: total / 28 };
  const reference = detail.forecast.details?.reference?.totals.d28;
  const base = typeof reference === "number"
    ? { total: reference, label: "mức bán ngày thường trong 28 ngày", how: "trung bình theo từng thứ trong tuần của những ngày không khuyến mãi và còn hàng, cộng cho 28 ngày tới." }
    : past && past.days >= 28
      ? { total: past.total, label: "số lượng bán trong 28 ngày qua", how: "tổng số lượng đã bán trong 28 ngày qua." }
      : null;

  let change: SalesOutlook["change"] = null;
  if (base) {
    const versus = versusReference(shown(total), shown(base.total));
    const usual = typeof reference === "number";
    if (versus.kind === "EQUAL") change = { kind: "FLAT", share: null, text: `Gần bằng ${base.label}.` };
    else if (versus.share !== null && usual) {
      // The usual days are named with their total, and when fewer were sold than that because the product ran out, so a
      // forecast above what was sold is not read as a fall.
      const up = versus.kind === "HIGHER";
      const out = detail.forecast.details?.stockoutDays28 ?? 0;
      const why = out > 0 && past && past.total < base.total
        ? ` Số đã bán ${whole(past.total, unit)} thấp hơn mức này vì có **${out} ngày hết hàng**.` : "";
      // The last 28 days the other way (sold 22, 13,2 ahead, yet above the usual 10,9): both are said, so the share is
      // not read against what was just sold.
      const pastVersus = past && past.days >= 28 && past.total > 0 ? versusReference(shown(total), past.total) : null;
      const against = pastVersus && pastVersus.kind !== "EQUAL" && pastVersus.share !== null && (pastVersus.kind === "HIGHER") !== up ? pastVersus : null;
      change = {
        kind: up ? "UP" : "DOWN", share: up ? versus.share : -versus.share,
        text: against
          ? `Dự kiến bán **${up ? "ít" : "nhiều"} hơn ${pct(against.share!)}** so với 28 ngày qua, nhưng vẫn **${up ? "cao" : "thấp"} hơn ${pct(versus.share)}** so với ${USUAL_TERM} (khoảng **${qty(base.total, unit)}**).${why}`
          : `Dự kiến bán **${up ? "cao" : "thấp"} hơn ${pct(versus.share)}** so với ${USUAL_TERM} (khoảng **${qty(base.total, unit)}** cho 28 ngày, nếu không khuyến mãi và luôn có hàng).${why}`,
      };
    } else if (versus.share !== null) {
      const up = versus.kind === "HIGHER";
      change = { kind: up ? "UP" : "DOWN", share: up ? versus.share : -versus.share, text: `${up ? "Tăng" : "Giảm"} **${pct(versus.share)}** so với ${base.label}.` };
    }
  }

  const band = detail.forecast.details?.quantiles?.d28;
  const low = band ? Math.round(band.p10) : null;
  const high = band ? Math.round(band.p90) : null;
  const range = low !== null && high !== null && high > low
    ? { low, high, text: `Số lượng bán có thể dao động trong khoảng **${low.toLocaleString("vi-VN")}–${whole(high, unit)}**, nếu có đủ hàng để bán.` }
    : null;

  const plan = buildDemandPlan(detail);
  const periods = (plan?.closed ?? []).map((period) => periodText(period.from, period.to));
  const closed = periods.length ? { periods, text: `Dự báo đã tính đến lịch nghỉ của cửa hàng: ${periods.join(", ")}.` } : null;

  return { state: "READY", message: past ? null : "Chưa đủ số liệu bán hàng thực tế để so sánh.", past, next, base, change, range, closed };
}

/** Two days as a period, the year said once when both fall in it. */
const shortSpan = (from: string, to: string) => from.slice(0, 4) === to.slice(0, 4) ? `${dm(from)}–${dmy(to)}` : `${dmy(from)}–${dmy(to)}`;

const withMean = (period: SalesPeriod, unit: string) => `${qty(period.total, unit)} (trung bình ${qty(period.perDay, unit)}/ngày)`;

export interface SalesColumn { key: "past" | "next"; title: string; period: string }
export interface SalesCompare {
  columns: SalesColumn[];
  /** One value per column, in the columns' order. */
  rows: Array<{ label: string; values: string[] }>;
}
export interface SalesDetail { compare: SalesCompare | null; facts: Fact[] }

/**
 * F1's second layer: the period sold and the period ahead side by side, then the figures that need a word on what they are
 * (the usual sales the forecast is held against, how far it is from them, the range), each with its explanation folded
 * behind it, and the closed days.
 */
export function salesDetail(detail: ForecastDetail | null, outlook: SalesOutlook, unit = "cái"): SalesDetail {
  const { past, next, base, range, closed } = outlook;
  const columns: SalesColumn[] = [];
  if (past) columns.push({ key: "past", title: `Đã bán ${past.days} ngày qua`, period: shortSpan(past.from, past.to) });
  if (next && detail) columns.push({ key: "next", title: `Dự kiến bán ${next.days} ngày tới`, period: shortSpan(next.from, next.to) });
  const pick = (pastValue: string, nextValue: string) => columns.map((column) => column.key === "past" ? pastValue : nextValue);
  const compare: SalesCompare | null = columns.length ? {
    columns,
    rows: [
      { label: "Tổng số lượng", values: pick(past ? withMean(past, unit) : "", next ? withMean(next, unit) : "") },
    ],
  } : null;

  const facts: Fact[] = [];
  if (next && base) {
    const usual = base.label.startsWith("mức bán ngày thường");
    if (usual) {
      facts.push({
        label: "Mức bán ngày thường",
        value: `Khoảng ${qty(base.total, unit)} trong 28 ngày, nếu không khuyến mãi và có đủ hàng.`,
        explain: USUAL_EXPLAIN,
      });
    }
    const gap = shown(next.total) - shown(base.total);
    const share = base.total > 0 ? gap / shown(base.total) : null;
    const versus = versusReference(shown(next.total), shown(base.total));
    const amount = `${qty(Math.abs(gap), unit)}${share === null ? "" : ` (${pct(share)})`}`;
    const against = usual ? "mức bán ngày thường" : "28 ngày qua";
    facts.push({
      label: `So với ${against}`,
      value: versus.kind === "EQUAL"
        ? `Gần bằng: dự kiến ${gap >= 0 ? "cao" : "thấp"} hơn ${amount}`
        : `Dự kiến ${versus.kind === "HIGHER" ? "cao" : "thấp"} hơn ${amount}`,
      explain: {
        what: `Số lượng dự kiến bán (${qty(next.total, unit)}) chênh bao nhiêu so với ${usual ? "mức bán ngày thường" : "số lượng đã bán trong 28 ngày qua"} (${qty(base.total, unit)}).`,
        use: "Cho biết 28 ngày tới nhiều khả năng bán chạy hơn hay chậm hơn bình thường, để nhập nhiều hơn hay ít hơn mọi khi.",
        how: `Lấy số lượng dự kiến bán trừ ${usual ? "mức bán ngày thường" : "số lượng đã bán"} để biết chênh lệch bao nhiêu ${unit}, sau đó chia cho ${usual ? "mức bán ngày thường" : "số lượng đã bán"} để tính phần trăm. Nếu chênh lệch không quá 10% hoặc không quá 1 ${unit}, hệ thống xem hai mức bán là gần bằng nhau vì nằm trong mức dao động thường gặp của dự báo.`,
      },
    });
  }
  if (next) {
    const approximate = detail?.forecast.details?.warnings?.includes("FALLBACK_INTERVALS_APPROXIMATE")
      ? " Với cách tính theo mức bán trung bình, khoảng này chỉ là ước lượng gần đúng." : "";
    facts.push(range ? {
      label: "Khoảng có thể bán",
      value: `${range.low.toLocaleString("vi-VN")}–${whole(range.high, unit)}`,
      explain: {
        what: `Mức dự kiến ${qty(next.total, unit)} là một giá trị ước tính. Khoảng ${range.low.toLocaleString("vi-VN")}–${whole(range.high, unit)} cho biết số lượng có thể bán được trong 28 ngày tới nếu có đủ hàng.`,
        use: `Giúp hình dung những mức bán có thể xảy ra, thay vì chỉ dựa vào một con số dự kiến. Muốn hạn chế hết hàng thì nhập gần mức trên (${whole(range.high, unit)}); muốn hạn chế tồn kho thì nhập gần mức dưới (${whole(range.low, unit)}).`,
        how: `Hệ thống ước tính mức dưới và mức trên với mục tiêu khoảng 8 trong 10 lần dự báo, số bán thực tế sẽ nằm trong khoảng đó. Số bán vẫn có thể thấp hơn ${whole(range.low, unit)} hoặc cao hơn ${whole(range.high, unit)}.${approximate}`,
        guide: "khoang-du-bao",
      },
    } : { label: "Khoảng có thể bán", value: "Chưa có" });
    facts.push({ label: "Ngày nghỉ trong kỳ dự báo", value: closed ? `${closed.periods.join(", ")}, không tính số lượng bán những ngày này` : "Không có" });
  }
  return { compare, facts };
}

/* ------------------------------------------------------------------ F2 */

export interface FactorCard {
  key: string;
  title: string;
  /** Signed share of the forecast it accounts for; null when it is not measured (a method, or a factor without a share). */
  effect: number | null;
  points: string[];
  /** The days the share is measured on. */
  scope: string | null;
  source: string;
}

export interface FactorView { cards: FactorCard[]; note: string | null; method: string | null; reason: string | null }

/** Effects this small are not called a factor, as on the forecast's earlier explanation. */
const SMALL_EFFECT = 0.03;

const FALLBACK_TEXT: Record<string, string> = {
  FEW_CLEAN_DAYS: "Dữ liệu có nhiều ngày hết hàng hoặc nghỉ bán. Dự báo hiện dựa trên mức bán trung bình gần đây.",
  LOW_VOLUME: "Mặt hàng bán không thường xuyên. Dự báo hiện dựa trên mức bán trung bình gần đây.",
  CALENDAR_UNSUPPORTED: "Chưa đủ dữ liệu về các dịp lễ sắp tới. Dự báo hiện dựa trên mức bán trung bình gần đây.",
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

const ADJUSTMENT_NAMES: Record<string, string> = { tet: "dịp Tết", gift: "các dịp tặng quà", shopping_day: "các ngày hội mua sắm", school: "mùa tựu trường" };

/**
 * F2: what moves this forecast, the biggest first. The model's own drivers are measured by taking each out and asking it
 * again (promotions over the next 14 days, events and closed days over 28); the level correction and the shop's factors
 * are the analysis's own steps. A method chosen instead of the model leads, without a share.
 */
export function forecastFactors(detail: ForecastDetail | null): FactorView {
  if (!detail || detail.status !== "OK" || !detail.asOf) return { cards: [], note: "Chưa có dự báo để giải thích.", method: null, reason: null };
  const details = detail.forecast.details;
  const method = methodName(detail);
  if (!details) return { cards: [], note: "Chưa có thông tin chi tiết về các yếu tố ảnh hưởng đến dự báo này.", method, reason: null };
  const reason = SELECTION_TEXT[details.selectionReason] ?? null;
  const first = addDays(detail.asOf, 1);
  const last = addDays(detail.asOf, 28);
  const cards: FactorCard[] = [];

  if (details.selectionReason !== "MODEL") {
    cards.push({ key: "method", title: "Phương pháp dự báo", effect: null, points: [FALLBACK_TEXT[details.selectionReason]], scope: null, source: "Số liệu bán hàng của mặt hàng này" });
  }

  for (const driver of details.drivers) {
    if (Math.abs(driver.effect) < SMALL_EFFECT) continue;
    if (driver.key === "promotion") {
      const points: string[] = [];
      if (driver.maxDiscount && driver.daysIn14) points.push(`Giảm giá đến **${pct(driver.maxDiscount)}** trong ${driver.daysIn14} ngày tới.`);
      if (driver.overlapDays) points.push(`Có ${driver.overlapDays} ngày khuyến mãi trùng dịp lễ, mức ảnh hưởng của hai yếu tố được chia theo ước tính.`);
      cards.push({ key: "promotion", title: "Khuyến mãi", effect: driver.effect, points, scope: "Số lượng bán dự kiến 14 ngày tới", source: "Mô hình AI, học từ dữ liệu huấn luyện" });
    } else if (driver.key === "events") {
      const names = details.events
        .filter((event) => event.date && event.date >= first && event.date <= last)
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(0, 2)
        .map((event) => `${EVENT_NAMES[event.id] ?? event.id} (${dm(event.date)})`);
      cards.push({
        key: "events", title: names.length ? names.join(", ") : "Dịp lễ, sự kiện", effect: driver.effect,
        points: [`Nhu cầu mua dự kiến ${driver.effect > 0 ? "tăng" : "giảm"} trong thời gian diễn ra dịp lễ.`],
        scope: "Số lượng bán dự kiến 28 ngày tới", source: "Mô hình AI, học từ dữ liệu huấn luyện",
      });
    } else if (driver.key === "price") {
      cards.push({
        key: "price", title: "Đổi giá bán", effect: driver.effect,
        points: [driver.priceChange ? `${priceChangeText(driver.priceChange, shopToday())}.` : "Giá bán của mặt hàng vừa thay đổi."],
        scope: "Số lượng bán dự kiến 14 ngày tới", source: "Mô hình AI, học từ dữ liệu huấn luyện",
      });
    } else if (driver.key === "closure") {
      const periods = (detail.closedRanges ?? []).map((range) => periodText(range.from, range.to));
      cards.push({
        key: "closure", title: "Lịch nghỉ của cửa hàng", effect: driver.effect,
        points: [periods.length ? `Cửa hàng nghỉ ${periods.join(", ")}, không tính số bán những ngày này.` : "Không tính số bán những ngày cửa hàng nghỉ."],
        scope: "Số lượng bán dự kiến 28 ngày tới", source: "Lịch nghỉ cửa hàng đã khai báo",
      });
    }
  }

  const correction = details.correction;
  if (correction?.reason === "APPLIED" && Math.abs(correction.scale - 1) >= SMALL_EFFECT) {
    const up = correction.scale > 1;
    cards.push({
      key: "correction", title: "Điều chỉnh theo sai lệch trước đây", effect: correction.scale - 1,
      points: [`Số lượng bán thực tế ${up ? "cao" : "thấp"} hơn dự báo trước đây trong ${correction.windows} tuần gần đây.`],
      scope: null, source: "Số liệu bán hàng của mặt hàng này",
    });
  }

  const multipliers = details.factorMultipliers?.slice(0, 28);
  if (details.adjustments && multipliers?.some((value) => Math.abs(value - 1) > 0.005)) {
    // The 28 days with the shop's factors against without them: the share they account for.
    const daily = detail.forecast.dailyRates?.slice(0, 28);
    const comparable = daily && daily.length === multipliers.length && multipliers.every((value) => value > 0);
    const withThem = comparable ? daily.reduce((sum, value) => sum + value, 0) : 0;
    const without = comparable ? daily.reduce((sum, value, index) => sum + value / multipliers[index], 0) : 0;
    const effect = without > 0 ? withThem / without - 1 : null;
    const kinds: string[] = [];
    if (details.adjustments.weekday) kinds.push("thói quen mua theo thứ trong tuần");
    if (details.adjustments.promotion !== undefined) kinds.push("ngày khuyến mãi");
    for (const group of Object.keys(details.adjustments.events ?? {})) kinds.push(ADJUSTMENT_NAMES[group] ?? group);
    const points = ["Dự báo đã được điều chỉnh theo đặc điểm bán hàng ghi nhận tại cửa hàng."];
    if (kinds.length) points.push(`Gồm: ${kinds.join(", ")}.`);
    if (effect === null) points.push("Chưa xác định được mức ảnh hưởng riêng của yếu tố này.");
    cards.push({ key: "shop", title: "Đặc điểm bán hàng của cửa hàng", effect, points, scope: effect === null ? null : "Số lượng bán dự kiến 28 ngày tới", source: "Số liệu bán hàng của cửa hàng" });
  }

  cards.sort((a, b) => Number(b.key === "method") - Number(a.key === "method") || Math.abs(b.effect ?? 0) - Math.abs(a.effect ?? 0));
  if (cards.length) return { cards, note: null, method, reason };
  return { cards, method, reason, note: null };
}

/** Recent sales this far from the usual level count as worth saying. */
const RECENT_GAP = 0.1;

export interface FactorSection { key: "recent" | "plan" | "adjust"; title: string; text: string }

const joinOr = (items: string[]) => items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} hay ${items[items.length - 1]}`;
const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** The last 28 days on the days in stock against the usual level, when they are at least 10% apart; null otherwise. */
export function recentLevelText(detail: ForecastDetail | null, unit = "cái"): string | null {
  const usualTotal = detail?.forecast.details?.reference?.totals.d28;
  const past = salesOutlook(detail, unit).past;
  if (typeof usualTotal !== "number" || usualTotal <= 0 || !past || past.days < 28) return null;
  const inStock = past.days - (detail?.forecast.details?.stockoutDays28 ?? 0);
  if (inStock <= 0) return null;
  const recent = past.total / inStock;
  const usual = usualTotal / 28;
  if (Math.abs(recent - usual) < usual * RECENT_GAP) return null;
  return `Trong 28 ngày qua, những ngày còn hàng bán trung bình **${qty(recent, unit)}/ngày**, ${recent > usual ? "cao" : "thấp"} hơn mức bán ngày thường là **${qty(usual, unit)}/ngày** (tính trên 8 tuần).`;
}

/**
 * The plan of the 28 days ahead when none of it moves the forecast enough to be a factor: what is not there, and what is
 * there but moves it by less than 3%.
 */
export function planText(detail: ForecastDetail | null): string | null {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  if (!detail?.asOf || !details) return null;
  const first = addDays(detail.asOf, 1);
  const last = addDays(detail.asOf, 28);
  const promotion = details.drivers.some((driver) => driver.key === "promotion");
  const events = details.events
    .filter((event) => event.date && event.daysFromOrigin >= 1 && event.daysFromOrigin <= 28)
    .map((event) => `${EVENT_NAMES[event.id] ?? event.id} (${dm(event.date)})`);
  const closed = (detail.closedRanges ?? []).filter((range) => range.to >= first && range.from <= last).map((range) => periodText(range.from, range.to));
  const absent = [!promotion && "khuyến mãi", !events.length && "dịp lễ", !closed.length && "ngày nghỉ"].filter((item): item is string => !!item);
  const present = [promotion && "khuyến mãi", ...events, ...(closed.length ? [`lịch nghỉ ${closed.join(", ")}`] : [])].filter((item): item is string => !!item);
  const lines: string[] = [];
  if (absent.length) lines.push(`Không có ${joinOr(absent)} trong 28 ngày tới.`);
  if (present.length) lines.push(`${capital(present.join(" và "))} chỉ ảnh hưởng nhỏ đến dự báo (dưới 3%).`);
  return lines.join(" ");
}

/**
 * F2's first layer under the factor cards, the most telling first: the recent sales against the usual level, the plan
 * ahead when nothing in it is a factor (`planFactors` false), and what the shop's own history adjusted (`shopLine`).
 */
export function factorSections(detail: ForecastDetail | null, unit: string, { planFactors, shopLine }: { planFactors: boolean; shopLine: string | null }): FactorSection[] {
  if (detail?.status !== "OK") return [];
  const sections: FactorSection[] = [];
  const recent = recentLevelText(detail, unit);
  if (recent) sections.push({ key: "recent", title: "Mức bán gần đây", text: recent });
  const plan = planFactors ? null : planText(detail);
  if (plan) sections.push({ key: "plan", title: "Khuyến mãi, dịp lễ và ngày nghỉ", text: plan });
  if (shopLine) sections.push({ key: "adjust", title: "Tự điều chỉnh dự báo", text: shopLine });
  return sections;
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
  label: string;
  tone: EvidenceTone;
  /** What was checked: "Kiểm tra 4 tuần · 27/11–24/12/2026"; null without a check. */
  period: string | null;
  /** The result of the check in units first, then the lean, why a high share may come from few sales, and how short it is. */
  lines: string[];
  /** The forecast is old (F3-08). */
  stale: string | null;
  /** At most two things that hold it back; the rest are in `more`. */
  notes: string[];
  more: string[];
}

const NO_CHECK_REASON = "Chưa có đủ số liệu để đánh giá độ chính xác của dự báo.";
const STALE_REASON = "Dự báo chưa được cập nhật gần đây.";

/** A product selling up to this many units a week swings by chance alone by about a third of that, so a large error there says little about the forecast. */
const FEW_SOLD_PER_WEEK = 10;
const NOTABLE_ERROR = 0.3;

/** When the error is high only because the checked weeks sold a handful of units: said right under the three cards. Null otherwise. */
export function fewSalesNote(metrics: CheckMetrics | null, unit = "cái"): string | null {
  if (!metrics || metrics.wape === null || metrics.mae === null || !metrics.soldPerWeek) return null;
  if (metrics.wape < NOTABLE_ERROR || metrics.soldPerWeek > FEW_SOLD_PER_WEEK) return null;
  return `Do số bán ít, chênh lệch vài ${unit} cũng có thể tạo ra tỷ lệ sai số cao, chưa hẳn do dự báo kém. Nên xem thêm mức lệch mỗi tuần thay vì chỉ nhìn vào phần trăm.`;
}

/** The total lean in words: above or below what sold, or about even. */
function leanLine(share: number): string {
  return Math.abs(share) < LEAN_SHARE
    ? "Tổng lượng dự báo gần bằng tổng số bán thực tế (lệch dưới 5%)."
    : `Tổng lượng dự báo ${share > 0 ? "cao" : "thấp"} hơn số bán thực tế khoảng **${pct(share)}**.`;
}

/** F3: the label (the same rule and words as the alert tab), what the check found and what holds the forecast back. */
export function trustView(detail: ForecastDetail | null, metrics: CheckMetrics | null, loading = false, unit = "cái"): TrustView {
  const trust = forecastTrust(detail, {}, loading, metrics);
  if (loading) return { label: trust.label, tone: trust.tone, period: null, lines: ["Đang kiểm tra dự báo…"], stale: null, notes: [], more: [] };
  if (trust.tone === "missing") return { label: trust.label, tone: "missing", period: null, lines: ["Chưa có dự báo cho mặt hàng này nên chưa thể đánh giá."], stale: null, notes: [], more: [] };
  const lines: string[] = [];
  let period: string | null = null;
  if (metrics && (metrics.wape !== null || metrics.mae !== null)) {
    period = `Kiểm tra ${metrics.weeks} tuần${metrics.from && metrics.to ? ` · ${dm(metrics.from)}–${dmy(metrics.to)}` : ""}`;
    const lean = metrics.biasShare !== null ? ` ${leanLine(metrics.biasShare)}` : "";
    if (metrics.mae !== null && metrics.soldPerWeek) {
      lines.push(`Mặt hàng bán trung bình **${qty(metrics.soldPerWeek, unit)}** mỗi tuần và dự báo lệch khoảng **${qty(metrics.mae, unit)}** mỗi tuần.${lean}`);
    } else if (metrics.wape !== null) {
      lines.push(`Tỷ lệ sai số khoảng **${pct(metrics.wape)}** so với số bán thực tế.${lean}`);
    } else lines.push(`Mỗi tuần, dự báo lệch trung bình khoảng **${qty(metrics.mae!, unit)}** so với số bán thực tế.`);
    const few = fewSalesNote(metrics, unit);
    if (few) lines.push(few);
    if (metrics.weeks < FULL_CHECK_WEEKS) lines.push(`Kết quả mới được kiểm tra trên ${metrics.weeks} tuần nên chỉ mang tính tham khảo.`);
  }
  if (!lines.length) lines.push("Chưa có đủ số bán thực tế để đánh giá độ chính xác của dự báo.");
  const stale = trust.basis === "STALE" ? "Dự báo chưa được cập nhật gần đây. Nên phân tích lại trước khi quyết định nhập hàng." : null;
  // What the lines above say already (the large error, the lean, the short check) is not said twice among the notes.
  const reasons = trust.reasons.filter((reason) => reason !== STALE_REASON && !(reason === NO_CHECK_REASON && !metrics)
    && !reason.startsWith(LARGE_ERROR_REASON) && !reason.startsWith(SHORT_CHECK_REASON) && !isLeanReason(reason));
  return { label: trust.label, tone: trust.tone, period, lines, stale, notes: reasons.slice(0, 2), more: reasons.slice(2) };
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
  return [
    {
      key: "mae", title: "Mức lệch trung bình", term: "Mức lệch trung bình (MAE)",
      value: mae === null ? unknown : `${qty(mae, unit)}/tuần`,
      note: mae === null ? "Chưa có số liệu từng tuần để tính."
        : metrics?.soldPerWeek ? `Mỗi tuần bán trung bình ${qty(metrics.soldPerWeek, unit)}, dự báo thường lệch khoảng ${qty(mae, unit)}.`
          : `Mỗi tuần dự báo thường lệch khoảng ${qty(mae, unit)}.`,
      explain: {
        what: `Trung bình mỗi tuần, số lượng dự báo lệch bao nhiêu ${unit} so với số bán thực tế, không phân biệt dự báo cao hay thấp.`,
        use: "Giúp hình dung mức lệch bằng số lượng hàng. So sánh với số bán trung bình mỗi tuần để biết mức lệch đó lớn hay nhỏ.",
        how: "Với mỗi tuần được kiểm tra, lấy chênh lệch giữa số lượng dự báo và số bán thực tế, bỏ dấu âm, rồi tính trung bình của tất cả các tuần.",
        guide: "sai-so",
      },
    },
    {
      key: "wape", title: "Tỷ lệ sai số", term: "Tỷ lệ sai số (WAPE)",
      value: wape === null ? unknown : pct(wape, 1),
      note: wape === null ? "Chưa có số lượng bán thực tế để so sánh." : `Tổng mức lệch của các tuần kiểm tra bằng khoảng ${pct(wape)} tổng số bán thực tế.`,
      explain: {
        what: "Cho biết tổng mức lệch của các tuần kiểm tra chiếm bao nhiêu phần trăm tổng số bán thực tế. Khi so sánh trên cùng dữ liệu, tỷ lệ càng thấp thì dự báo càng sát thực tế.",
        use: "Giúp so sánh các phương pháp dự báo trên cùng mặt hàng. Với mặt hàng bán ít, tỷ lệ sai số có thể cao dù số lượng lệch không nhiều, nên cần xem thêm mức lệch trung bình mỗi tuần.",
        how: `Cộng mức lệch của tất cả các tuần được kiểm tra, không để phần dự báo cao và thấp bù trừ cho nhau, rồi chia cho tổng số bán thực tế. Ví dụ, tổng bán 100 ${unit} và tổng mức lệch 20 ${unit} thì tỷ lệ sai số là 20%. Tỷ lệ sai số có thể vượt 100%, đặc biệt khi số bán thực tế rất ít.`,
        guide: "sai-so",
      },
    },
    {
      key: "bias", title: "Xu hướng sai lệch", term: "Xu hướng sai lệch (Bias)",
      value: lean === null ? unknown : signedPct(lean),
      note: lean === null ? "Chưa có số liệu để tính."
        : Math.abs(lean) < LEAN_SHARE ? "Dưới 5%: dự báo không lệch hẳn về phía cao hay thấp."
          : `Tổng lượng dự báo ${lean > 0 ? "cao" : "thấp"} hơn tổng số bán thực tế khoảng ${pct(lean)}. Cần lưu ý nguy cơ dự báo ${lean > 0 ? "thừa" : "thiếu"} nếu tình trạng này tiếp diễn.`,
      explain: {
        what: "Cho biết khi tính gộp các tuần đã kiểm tra, hệ thống dự báo nhiều hơn hay ít hơn số bán thực tế. Dấu cộng là dự báo thừa, dấu trừ là dự báo thiếu.",
        use: "Giúp nhận biết dự báo có lệch về một phía hay không. Nếu tình trạng dự báo thừa tiếp diễn, cửa hàng có thể đánh giá nhu cầu quá cao. Ngược lại, dự báo thiếu có thể khiến cửa hàng đánh giá nhu cầu quá thấp. Tỷ lệ sai số cao nhưng xu hướng sai lệch gần 0% nghĩa là các phần dự báo thừa và thiếu đang bù trừ nhau, không có nghĩa là dự báo đã chính xác.",
        how: "Cộng các phần chênh lệch giữa dự báo và số bán thực tế của từng tuần, giữ nguyên dấu cộng hoặc trừ, rồi chia cho tổng số bán thực tế. Hệ thống xem mức lệch nằm trong khoảng −5% đến +5% là không lệch rõ rệt về một phía.",
        guide: "sai-so",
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
  key: string;
  title: string;
  reaction: Reaction;
  /** Sold on those days against ordinary days, minus 1; null when the reaction is "about the same". */
  change: number | null;
  /** The full sentence (F4-01…06), for the second layer. */
  text: string;
  source: string;
  scope: "Mặt hàng" | "Danh mục";
  observations: string;
  /** Whether the forecast in use was made with the shop's factor for these days. */
  applied: boolean;
}

export interface TraitView { intro: string; cards: TraitCard[]; measuredAt: string | null }

const TRAIT_TITLES: Record<BehaviourDimension, string> = {
  PROMOTION: "Khuyến mãi", tet: "Dịp Tết", gift: "Dịp tặng quà", shopping_day: "Ngày hội mua sắm", school: "Mùa tựu trường",
};
const TRAIT_WHEN: Record<BehaviourDimension, string> = {
  PROMOTION: "Khi có khuyến mãi", tet: "Vào dịp Tết", gift: "Vào các dịp tặng quà", shopping_day: "Vào các ngày hội mua sắm", school: "Vào mùa tựu trường",
};

function traitText(dimension: BehaviourDimension, source: ProductSegment["source"], reaction: Reaction, change: number): string {
  const when = TRAIT_WHEN[dimension];
  const who = source === "OWN_HISTORY" ? "mặt hàng này" : "các mặt hàng cùng loại tại cửa hàng";
  switch (reaction) {
    case "STRONG_UP": return source === "OWN_HISTORY" && dimension !== "PROMOTION"
      ? `${when}, ${who} thường bán nhiều hơn đáng kể, khoảng **${pct(change)}**.`
      : `${when}, ${who} thường bán nhiều hơn khoảng **${pct(change)}**.`;
    case "UP": return `${when}, ${who} thường bán nhiều hơn khoảng **${pct(change)}**.`;
    case "DOWN": return `${when}, ${who} thường bán ít hơn khoảng **${pct(change)}**.`;
    default: return `${when}, số bán của ${who} thường không thay đổi nhiều.`;
  }
}

/**
 * F4: how this product's sales reacted to promotions and occasions in the shop's own history (its own sales first, its
 * category's otherwise). Whether a trait is applied is read from the factors the forecast was made with. The model's
 * training data and preset rules are not traits of the shop and are not listed here.
 */
export function shopTraits(factors: ForecastFactors | null | undefined, variantId: string, detail: ForecastDetail | null): TraitView {
  if (!factors) return { intro: "Chưa có thông tin về đặc điểm bán hàng được ghi nhận từ cửa hàng.", cards: [], measuredAt: null };
  const behaviour = factors.behaviour?.[variantId] as Partial<Record<BehaviourDimension, ProductSegment>> | undefined;
  const adjustments = detail?.status === "OK" ? detail.forecast.details?.adjustments : undefined;
  const cards: TraitCard[] = [];
  for (const dimension of ["PROMOTION", "gift", "shopping_day", "tet", "school"] as const) {
    const item = behaviour?.[dimension];
    if (!item?.reaction || item.source === "NONE" || item.lift === null) continue;
    const own = item.source === "OWN_HISTORY";
    cards.push({
      key: dimension, title: TRAIT_TITLES[dimension], reaction: item.reaction, change: item.reaction === "FLAT" ? null : item.lift - 1,
      text: traitText(dimension, item.source, item.reaction, item.lift - 1),
      source: own ? "Dữ liệu của mặt hàng này" : "Dữ liệu các mặt hàng cùng loại tại cửa hàng",
      scope: own ? "Mặt hàng" : "Danh mục",
      observations: own ? `${item.occasions} ${dimension === "PROMOTION" ? "đợt khuyến mãi" : "dịp"}` : "Chưa xác định",
      applied: dimension === "PROMOTION" ? adjustments?.promotion !== undefined : !!adjustments?.events?.[dimension],
    });
  }
  const intro = cards.length
    ? `Đã ghi nhận **${cards.length} đặc điểm bán hàng** từ dữ liệu của cửa hàng.`
    : "Chưa đủ dữ liệu bán hàng để xác định đặc điểm bán hàng của cửa hàng.";
  return { intro, cards, measuredAt: factors.measuredAt ?? null };
}

/* ------------------------------------------------------------------ F5 */

/** Hour and day of a moment in the shop's time zone. */
export function shopClock(iso: string): { time: string; date: string } {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return { time: `${get("hour")}:${get("minute")}`, date: `${get("day")}/${get("month")}/${get("year")}` };
}

const WARNING_TEXT: Record<string, string> = {
  PROMOTION_DEPTH_CLIPPED: "Mức giảm giá dự kiến sâu hơn mức mô hình từng học; dự báo tính ở mức sâu nhất đã học.",
  FALLBACK_INTERVALS_APPROXIMATE: "Khoảng dự báo của phương pháp trung bình chỉ là ước lượng gần đúng.",
};
const CATEGORY_NAMES: Record<string, string> = {
  ao_thun: "Áo thun", ao_khoac: "Áo khoác", quan_jean: "Quần jean", vay_dam: "Váy, đầm", phu_kien: "Phụ kiện",
  cham_soc_da: "Chăm sóc da", trang_diem: "Trang điểm", nuoc_hoa_qua_tang: "Nước hoa, quà tặng",
};

export interface TechView { line: string; facts: Fact[]; warnings: string[]; note: string | null }

/** F5: when the forecast in use was made and from which sales, then how. Every fact comes from that same forecast. */
export function technicalView(detail: ForecastDetail | null): TechView {
  if (!detail) return { line: "Chưa có thông tin kỹ thuật vì mặt hàng này chưa có dự báo.", facts: [], warnings: [], note: null };
  const made = detail.run?.madeAt ? shopClock(detail.run.madeAt) : null;
  const cutoff = detail.asOf ? dmy(detail.asOf) : null;
  const line = detail.stale && made ? `Cập nhật dự báo ngày **${made.date}**. Dự báo chưa sử dụng số liệu bán hàng mới nhất.`
    : made && cutoff ? `Cập nhật dự báo lúc **${made.time} ngày ${made.date}**. Sử dụng số liệu bán hàng đến hết ngày **${cutoff}**.`
      : cutoff ? `Sử dụng số liệu bán hàng đến hết ngày **${cutoff}**.`
        : "Chưa xác định ngày chốt dữ liệu.";
  const { forecast } = detail;
  const details = forecast.details;
  const ready = detail.status === "OK";
  const facts: Fact[] = [];
  if (ready) facts.push({ label: "Phương pháp dự báo", value: methodName(detail) });
  if (forecast.modelVersion) facts.push({ label: "Phiên bản mô hình", value: forecast.modelVersion });
  const synthetic = !!forecast.datasetKind?.startsWith("synthetic");
  if (forecast.datasetKind) facts.push({ label: "Dữ liệu huấn luyện mô hình", value: synthetic ? "Mô hình được huấn luyện bằng dữ liệu bán hàng mô phỏng." : forecast.datasetKind });
  const match = details?.modelCategory;
  if (match?.category) facts.push({ label: "Nhóm hàng dùng để dự báo", value: CATEGORY_NAMES[match.category] ?? match.category });
  facts.push({ label: "Phạm vi dự báo", value: "Từng mặt hàng (SKU)" });
  facts.push({ label: "Lịch sử bán hàng sử dụng", value: `${forecast.seriesDays.toLocaleString("vi-VN")} ngày` });
  if (cutoff) facts.push({ label: "Ngày chốt dữ liệu", value: cutoff });
  if (ready && detail.asOf) facts.push({ label: "Kỳ dự báo", value: span(addDays(detail.asOf, 1), addDays(detail.asOf, 28), 28) });
  if (made) facts.push({ label: "Thời điểm tạo dự báo", value: `${made.date}, ${made.time}` });
  if (details) {
    const fallback = details.selectionReason !== "MODEL";
    facts.push({ label: "Phương pháp thay thế", value: fallback ? "Có: mức bán trung bình 28 ngày gần nhất" : "Không sử dụng" });
    if (fallback) facts.push({ label: "Lý do dùng phương pháp thay thế", value: SELECTION_TEXT[details.selectionReason] });
    const steps: string[] = [];
    if (details.correction?.reason === "APPLIED") steps.push("theo sai lệch trước đây");
    if (details.adjustments && details.factorMultipliers?.some((value) => Math.abs(value - 1) > 0.005)) steps.push("theo đặc điểm bán hàng của cửa hàng");
    if ((detail.closedRanges ?? []).length) steps.push("theo lịch nghỉ");
    facts.push({ label: "Tự điều chỉnh dự báo", value: steps.length ? `Có: ${steps.join(", ")}` : "Không sử dụng" });
  }
  if (detail.run?.id) facts.push({ label: "Mã lần dự báo", value: detail.run.id });
  const warnings = (details?.warnings ?? []).map((code) => WARNING_TEXT[code] ?? code);
  // Trained on simulated sales, yet forecasting from the shop's own: said so the owner does not read the forecast as made up.
  const note = synthetic ? "Mô hình được huấn luyện trước bằng dữ liệu bán hàng mô phỏng. Khi tạo dự báo cho mặt hàng này, hệ thống sử dụng số liệu bán hàng đã ghi nhận của cửa hàng làm dữ liệu đầu vào." : null;
  return { line, facts, warnings, note };
}
