import type { BehaviourDimension, ForecastDetail, ForecastFactors, ForecastHistory, ProductSegment, Reaction } from "@/api/ai-insights";
import { HISTORY_DAYS, addDays } from "../charts/chart-utils";
import { EVENT_NAMES } from "../charts/forecast-explain";
import { checkWeeks, comparable } from "../replenishment/forecast-check";
import { LEAN_SHARE } from "../replenishment/forecast-methods";
import { buildDemandPlan, periodText, versusReference } from "./demand-table";
import type { Explanation, Fact } from "./forecast-model";
import { forecastTrust } from "./stock-summary";
import type { EvidenceTone } from "./stock-evidence";

/**
 * The "Dự báo & AI" tab, block by block (F1 sales forecast, F2 what moves it, F3 how far to trust it, F4 what the shop's
 * sales showed, F5 technical facts), as data for the view: plain sentences with the numbers to catch first marked `**…**`,
 * and the facts behind them. Only what the forecast, its checks and the shop's measured factors really give is said; a
 * missing figure is left out or called unknown, never taken as 0.
 */

const num = (value: number, digits = 1) => value.toLocaleString("vi-VN", { maximumFractionDigits: digits });
const qty = (value: number, unit: string) => `${num(value)} ${unit}`;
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
    const versus = versusReference(total, base.total);
    if (versus.kind === "EQUAL") change = { kind: "FLAT", share: null, text: `Gần bằng ${base.label}.` };
    else if (versus.share !== null) {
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
        value: `${qty(base.total, unit)}, nếu 28 ngày tới đều không khuyến mãi và luôn có hàng`,
        explain: {
          what: `Số lượng ước tính bán được trong 28 ngày tới nếu đó đều là ngày bình thường: không khuyến mãi và luôn có hàng.`,
          use: "Làm mốc để thấy dự báo đang cao hơn hay thấp hơn mức bán quen thuộc. Dự báo cao hơn mốc này thường do có khuyến mãi hay dịp lễ sắp tới; thấp hơn thường do có ngày nghỉ hoặc mặt hàng đang bán chậm lại.",
          how: "Lấy số bán trung bình của từng thứ trong tuần (thứ Hai, thứ Ba, …) trong 8 tuần gần nhất, chỉ tính những ngày không khuyến mãi và còn hàng, rồi cộng theo đúng các thứ của 28 ngày tới. Ngày cửa hàng nghỉ tính là không bán.",
        },
      });
    }
    const gap = next.total - base.total;
    const share = base.total > 0 ? gap / base.total : null;
    const versus = versusReference(next.total, base.total);
    const amount = `${qty(Math.abs(gap), unit)}${share === null ? "" : ` (${pct(share)})`}`;
    const against = usual ? "mức ngày thường" : "28 ngày qua";
    facts.push({
      label: `So với ${against}`,
      value: versus.kind === "EQUAL"
        ? `Gần bằng: dự kiến ${gap >= 0 ? "cao" : "thấp"} hơn ${amount}`
        : `Dự kiến ${versus.kind === "HIGHER" ? "cao" : "thấp"} hơn ${amount}`,
      explain: {
        what: `Số lượng dự kiến bán (${qty(next.total, unit)}) chênh bao nhiêu so với ${usual ? "mức bán ngày thường" : "số lượng đã bán trong 28 ngày qua"} (${qty(base.total, unit)}).`,
        use: "Cho biết 28 ngày tới nhiều khả năng bán chạy hơn hay chậm hơn bình thường, để nhập nhiều hơn hay ít hơn mọi khi.",
        how: `Lấy số lượng dự kiến trừ ${usual ? "mức ngày thường" : "số lượng đã bán"}, rồi chia cho ${usual ? "mức ngày thường" : "số lượng đã bán"} để ra phần trăm. Chênh lệch không quá 10% (hoặc không quá 1 ${unit}) được coi là gần bằng, vì nằm trong mức dao động thường gặp của dự báo.`,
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
        what: `Số lượng bán thực tế khó trùng đúng ${qty(next.total, unit)}. Đây là khoảng mà số lượng bán của 28 ngày tới nhiều khả năng sẽ rơi vào, nếu có đủ hàng để bán.`,
        use: `Cho biết dự báo chắc chắn đến đâu: khoảng càng hẹp thì càng chắc. Muốn hạn chế hết hàng thì nhập gần mức trên (${whole(range.high, unit)}); muốn hạn chế tồn kho thì nhập gần mức dưới (${whole(range.low, unit)}).`,
        how: `Hệ thống ước tính mức dưới và mức trên sao cho cứ 10 lần thì khoảng 8 lần số lượng bán thực tế nằm trong khoảng này, 1 lần thấp hơn ${whole(range.low, unit)} và 1 lần cao hơn ${whole(range.high, unit)}. Con số 8 trên 10 nói về độ rộng của khoảng, không phải khả năng bán được đúng ${qty(next.total, unit)}.${approximate}`,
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
  const flat = salesOutlook(detail).change?.kind === "FLAT";
  return {
    cards, method, reason,
    note: flat
      ? "Chưa ghi nhận yếu tố ảnh hưởng đáng kể. Số lượng bán dự kiến gần bằng mức bán ngày thường."
      : "Chưa ghi nhận khuyến mãi, dịp lễ hay lịch nghỉ ảnh hưởng đáng kể. Dự báo dựa trên diễn biến bán hàng gần đây của mặt hàng.",
  };
}

export const effectText = (effect: number) => signedPct(effect);

/* ------------------------------------------------------------------ F3 */

/** How far the forecasts of this product were from what sold, week by week (7-day totals). */
export interface CheckMetrics {
  /** PUBLISHED: forecasts that were given, against what sold after; BACKTEST: the method re-run on past weeks. */
  kind: "PUBLISHED" | "BACKTEST";
  weeks: number;
  from: string | null;
  to: string | null;
  /** Units a week; null when the weeks themselves are not known. */
  mae: number | null;
  /** Share of the units sold; may be above 1. */
  wape: number | null;
  /** Units a week, positive when the forecasts ran above what sold. */
  bias: number | null;
  biasShare: number | null;
  /** Units sold a week on average over the weeks checked; null when the weeks themselves are not known. */
  soldPerWeek: number | null;
}

function fromPairs(kind: CheckMetrics["kind"], pairs: Array<{ predicted: number; actual: number }>, from: string | null, to: string | null): CheckMetrics | null {
  if (!pairs.length) return null;
  const sold = pairs.reduce((sum, pair) => sum + pair.actual, 0);
  const miss = pairs.reduce((sum, pair) => sum + Math.abs(pair.predicted - pair.actual), 0);
  const lean = pairs.reduce((sum, pair) => sum + pair.predicted - pair.actual, 0);
  return {
    kind, weeks: pairs.length, from, to, mae: miss / pairs.length, bias: lean / pairs.length, soldPerWeek: sold / pairs.length,
    wape: sold > 0 ? miss / sold : null, biasShare: sold > 0 ? lean / sold : null,
  };
}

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

/** One past week the method in use was re-run on: the 7 days after its last known day, its forecast and what sold. */
/** One re-run week: the forecast and what sold, both over its `days` scored days (out of stock days left out). */
export interface ReplayWeek { from: string; to: string; days: number; predicted: number; actual: number }

function servedScore(detail: ForecastDetail | null) {
  const served = detail?.status === "OK" ? detail.forecast.details?.backtest?.served : undefined;
  return served && typeof served.wape === "number" && typeof served.bias === "number" ? served : null;
}

/**
 * The weeks the reliability cards rest on, oldest first: the forecast as served when it was scored on every week, else the
 * method in use (the AI model, or the 28-day mean). Empty for forecasts made before the weeks were kept.
 */
export function replayWeeks(detail: ForecastDetail | null): ReplayWeek[] {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  const weeks = details?.backtest?.weeks;
  if (!details || !weeks?.length) return [];
  const byModel = details.selectionReason === "MODEL";
  const sorted = [...weeks].sort((a, b) => a.asOf.localeCompare(b.asOf));
  const asServed = !!servedScore(detail) && sorted.every((week) => typeof week.served === "number");
  return sorted.map((week) => ({
    from: addDays(week.asOf, 1), to: addDays(week.asOf, 7), days: week.days ?? 7, actual: week.actual,
    predicted: asServed ? week.served! : byModel ? week.model : week.mean28,
  }));
}

/**
 * The method in use re-run on the product's past weeks, each with only what was known before it: the same weeks and the
 * same forecast as the "đang dùng" row of the method table, so the MAE, WAPE and bias cards read the same as that row.
 * The forecast as served is used only when it was scored on every week, as the table does.
 */
export function replayMetrics(detail: ForecastDetail | null, minWeeks = 1): CheckMetrics | null {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  const backtest = details?.backtest;
  if (!details || !backtest || backtest.count < minWeeks) return null;
  const byModel = details.selectionReason === "MODEL";
  const served = servedScore(detail);
  const weeks = replayWeeks(detail);
  if (weeks.length) return fromPairs("BACKTEST", weeks, weeks[0].from, weeks[weeks.length - 1].to);
  const score: { wape: number | null; bias?: number | null } | null = served ?? (byModel ? backtest.model : backtest.mean28);
  if (!score || typeof score.wape !== "number") return null;
  return { kind: "BACKTEST", weeks: backtest.count, from: null, to: null, mae: null, wape: score.wape, bias: null, soldPerWeek: null, biasShare: typeof score.bias === "number" ? score.bias : null };
}

export interface TrustView {
  label: string;
  tone: EvidenceTone;
  /** The result of the check, and which way the forecasts lean when they clearly do. */
  lines: string[];
  /** The forecast is old (F3-08). */
  stale: string | null;
  /** At most two things that hold it back; the rest are in `more`. */
  notes: string[];
  more: string[];
}

const NO_CHECK_REASON = "Chưa có đủ số liệu để đánh giá độ chính xác của dự báo.";
const STALE_REASON = "Dự báo chưa được cập nhật gần đây.";

/** F3: the trust label (the same rule and words as the alert tab), what the check found and what holds the forecast back. */
export function trustView(detail: ForecastDetail | null, metrics: CheckMetrics | null, loading = false, unit = "cái"): TrustView {
  const trust = forecastTrust(detail, {}, loading);
  if (loading) return { label: trust.label, tone: trust.tone, lines: ["Đang kiểm tra dự báo…"], stale: null, notes: [], more: [] };
  if (trust.tone === "missing") return { label: trust.label, tone: "missing", lines: ["Chưa có dự báo cho mặt hàng này nên chưa thể đánh giá."], stale: null, notes: [], more: [] };
  const lines: string[] = [];
  const careful = trust.tone === "limited" ? " Nên cân nhắc khi nhập hàng dựa trên dự báo này." : "";
  if (metrics) {
    const lead = metrics.kind === "PUBLISHED" ? `Kết quả kiểm chứng trong ${metrics.weeks} tuần gần đây`
      : metrics.from && metrics.to ? `Kiểm chứng trên dữ liệu từ ${dm(metrics.from)} đến ${dm(metrics.to)}`
        : `Kiểm chứng trên ${metrics.weeks} tuần dữ liệu gần đây`;
    if (metrics.wape !== null) lines.push(`${lead}: sai số dự báo khoảng **${pct(metrics.wape)}** so với số lượng bán thực tế.${careful}`);
    else if (metrics.mae !== null) lines.push(`${lead}: mỗi tuần, dự báo lệch trung bình khoảng **${qty(metrics.mae, unit)}** so với số lượng bán thực tế.${careful}`);
    if (metrics.biasShare !== null && Math.abs(metrics.biasShare) >= LEAN_SHARE) {
      lines.push(metrics.biasShare > 0 ? "Hệ thống thường dự báo **cao** hơn số bán thực tế." : "Hệ thống thường dự báo **thấp** hơn số bán thực tế.");
    }
  }
  if (!lines.length) lines.push("Chưa có đủ số bán thực tế để đánh giá độ chính xác của dự báo.");
  const stale = trust.basis === "STALE" ? "Dự báo chưa được cập nhật gần đây. Nên phân tích lại trước khi quyết định nhập hàng." : null;
  const reasons = trust.reasons.filter((reason) => reason !== STALE_REASON && !(reason === NO_CHECK_REASON && !metrics));
  return { label: trust.label, tone: trust.tone, lines, stale, notes: reasons.slice(0, 2), more: reasons.slice(2) };
}

export interface MetricCard { key: "mae" | "wape" | "bias"; title: string; value: string; note: string; explain: Explanation }

/** F3's second layer: MAE, WAPE and bias in plain words, each unknown one said so. */
export function metricCards(metrics: CheckMetrics | null, unit = "cái"): MetricCard[] {
  const unknown = "Chưa xác định";
  const mae = metrics?.mae ?? null;
  const wape = metrics?.wape ?? null;
  const lean = metrics?.biasShare ?? null;
  return [
    {
      key: "mae", title: "Sai số trung bình (MAE)",
      value: mae === null ? unknown : `${qty(mae, unit)}/tuần`,
      note: mae === null ? "Chưa có số liệu từng tuần để tính."
        : metrics?.soldPerWeek ? `Mỗi tuần bán trung bình ${qty(metrics.soldPerWeek, unit)}, dự báo thường lệch khoảng ${qty(mae, unit)}.`
          : `Mỗi tuần dự báo thường lệch khoảng ${qty(mae, unit)}.`,
      explain: {
        what: `Trung bình mỗi tuần, dự báo lệch bao nhiêu ${unit} so với số lượng bán thực tế, không phân biệt dự báo cao hay thấp.`,
        use: `Cho biết sai số bằng chính số lượng hàng, để hình dung khi nhập hàng mỗi tuần có thể thừa hoặc thiếu khoảng bao nhiêu ${unit}. Đặt cạnh số bán trung bình mỗi tuần để thấy mức lệch đó lớn hay nhỏ.`,
        how: "Với mỗi tuần được kiểm chứng, lấy tổng dự báo 7 ngày trừ số lượng bán thực tế của tuần đó, bỏ dấu âm, rồi lấy trung bình các tuần.",
      },
    },
    {
      key: "wape", title: "Tỷ lệ sai số (WAPE)",
      value: wape === null ? unknown : pct(wape, 1),
      note: wape === null ? "Chưa có số lượng bán thực tế để so sánh." : `Cứ bán 100 ${unit}, dự báo lệch tổng cộng khoảng ${num(wape * 100, 0)} ${unit}.`,
      explain: {
        what: "Tổng phần dự báo bị lệch so với tổng số lượng bán thực tế, tính bằng phần trăm. Càng thấp thì dự báo càng sát.",
        use: "Là thước đo chính để đánh giá độ chính xác: so sánh được giữa các mặt hàng hay giữa các phương pháp dự báo, vì không phụ thuộc mặt hàng bán nhiều hay ít. Cột tỷ lệ sai số trong bảng so sánh phương pháp cũng là chỉ số này.",
        how: `Cộng phần lệch (bỏ dấu âm) của tất cả các tuần được kiểm chứng, rồi chia cho tổng số lượng bán thực tế của các tuần đó. Ví dụ bán 100 ${unit}, tổng lệch 20 ${unit} thì tỷ lệ sai số là 20%. Với mặt hàng bán rất ít, tỷ lệ này có thể vượt 100%.`,
      },
    },
    {
      key: "bias", title: "Xu hướng sai lệch (Bias)",
      value: lean === null ? unknown : signedPct(lean),
      note: lean === null ? "Chưa có số liệu để tính."
        : Math.abs(lean) < LEAN_SHARE ? "Dưới 5%: dự báo không lệch hẳn về phía cao hay thấp."
          : lean > 0 ? `Dự báo thường cao hơn thực tế khoảng ${pct(lean)}, nhập theo dự báo dễ bị dư hàng.`
            : `Dự báo thường thấp hơn thực tế khoảng ${pct(lean)}, nhập theo dự báo dễ bị thiếu hàng.`,
      explain: {
        what: "Dự báo thường cao hơn hay thấp hơn số lượng bán thực tế, tính bằng phần trăm số lượng bán. Dấu + là dự báo cao hơn, dấu − là dự báo thấp hơn.",
        use: "Nếu dự báo thường cao hơn, nhập hàng theo dự báo dễ bị tồn kho; nếu thường thấp hơn, dễ bị hết hàng. Tỷ lệ sai số lớn nhưng xu hướng gần 0% nghĩa là dự báo lúc cao lúc thấp, không lệch hẳn về một phía.",
        how: "Cộng phần chênh (dự báo trừ số lượng bán thực tế, giữ nguyên dấu) của tất cả các tuần, rồi chia cho tổng số lượng bán thực tế. Lệch dưới 5% được coi là không lệch hẳn về phía nào.",
      },
    },
  ];
}

/** F3's second layer: what kind of check it is, on what and over which weeks. */
export function checkFacts(metrics: CheckMetrics | null, product?: { name: string; sku: string } | null): Fact[] {
  if (!metrics) return [{ label: "Kết quả kiểm chứng", value: "Chưa có đủ tuần để so sánh dự báo với số bán thực tế." }];
  const facts: Fact[] = [
    { label: "Loại kiểm chứng", value: metrics.kind === "PUBLISHED" ? "So sánh dự báo đã đưa ra với số lượng bán thực tế sau đó" : "Kiểm chứng trên dữ liệu quá khứ: mỗi tuần chỉ dùng số liệu có trước tuần đó" },
    { label: "Phạm vi", value: product ? `Chỉ mặt hàng ${product.name} (mã ${product.sku})` : "Mặt hàng đang xem" },
  ];
  if (metrics.from && metrics.to) facts.push({ label: "Khoảng thời gian", value: `${dmy(metrics.from)}–${dmy(metrics.to)}` });
  facts.push({ label: "Số tuần kiểm chứng", value: `${metrics.weeks} tuần (không tính tuần có ngày hết hàng)` });
  facts.push({ label: "Kỳ dự báo dùng để đánh giá", value: "Tổng số lượng bán 7 ngày" });
  return facts;
}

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

export interface TechView { line: string; facts: Fact[]; warnings: string[] }

/** F5: when the forecast in use was made and from which sales, then how. Every fact comes from that same forecast. */
export function technicalView(detail: ForecastDetail | null): TechView {
  if (!detail) return { line: "Chưa có thông tin kỹ thuật vì mặt hàng này chưa có dự báo.", facts: [], warnings: [] };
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
  if (ready) facts.push({ label: "Phương pháp", value: methodName(detail) });
  if (forecast.modelVersion) facts.push({ label: "Phiên bản mô hình", value: forecast.modelVersion });
  if (forecast.datasetKind) facts.push({ label: "Dữ liệu huấn luyện", value: forecast.datasetKind.startsWith("synthetic") ? "Dữ liệu bán hàng mô phỏng, không phải dữ liệu của cửa hàng" : forecast.datasetKind });
  const match = details?.modelCategory;
  if (match?.category) facts.push({ label: "Nhóm hàng mô hình nhận diện", value: CATEGORY_NAMES[match.category] ?? match.category });
  facts.push({ label: "Cấp dự báo", value: "Từng mặt hàng (SKU)" });
  facts.push({ label: "Kỳ dữ liệu lịch sử", value: `${forecast.seriesDays.toLocaleString("vi-VN")} ngày` });
  if (cutoff) facts.push({ label: "Ngày chốt dữ liệu", value: cutoff });
  if (ready && detail.asOf) facts.push({ label: "Kỳ dự báo", value: span(addDays(detail.asOf, 1), addDays(detail.asOf, 28), 28) });
  if (made) facts.push({ label: "Thời điểm tạo", value: `${made.date}, ${made.time}` });
  if (details) {
    const fallback = details.selectionReason !== "MODEL";
    facts.push({ label: "Phương pháp thay thế", value: fallback ? "Có: mức bán trung bình 28 ngày gần nhất" : "Không" });
    if (fallback) facts.push({ label: "Lý do dùng phương pháp thay thế", value: SELECTION_TEXT[details.selectionReason] });
    const steps: string[] = [];
    if (details.correction?.reason === "APPLIED") steps.push("theo sai lệch trước đây");
    if (details.adjustments && details.factorMultipliers?.some((value) => Math.abs(value - 1) > 0.005)) steps.push("theo đặc điểm bán hàng của cửa hàng");
    if ((detail.closedRanges ?? []).length) steps.push("theo lịch nghỉ");
    facts.push({ label: "Điều chỉnh", value: steps.length ? `Có: ${steps.join(", ")}` : "Không" });
  }
  if (detail.run?.id) facts.push({ label: "Mã lần dự báo", value: detail.run.id });
  const warnings = (details?.warnings ?? []).map((code) => WARNING_TEXT[code] ?? code);
  return { line, facts, warnings };
}
