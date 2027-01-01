import type { FactorMeasurement, ForecastDetail } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { EVENT_NAMES } from "../charts/forecast-explain";
import { periodText } from "./demand-table";
import { adjustOverview, dayBreakdowns } from "./adjust-summary";
import { appliedScale } from "./applied-factors";
import { DEPTH_CLIPPED_TEXT, methodName } from "./forecast-summary";

/**
 * Tab 2, block 2 "Yếu tố ảnh hưởng đến dự báo" (round 3): the factors in the forecast's days, each with its days and its
 * facts beside the share abc-ml measured, then what the shop's own data adjusted, said short with the way to its basis in
 * tab 3. What abc-ml measures (engine._drivers), as read for these words:
 * - every share is worked out on the model's forecast with the shop's day factors on (the level correction, one scale on
 *   every day, comes after and leaves the shares as they are);
 * - promotion and events: each factor's share (split between the two on the days both move) over the forecast less it;
 *   promotion on the first 14 days, events on the 28, the events one with the shop's event factors switched off too;
 * - price: the 14 days against the same forecast with the price never changed;
 * - closure: the 28 days against the model's forecast with the shop open every day, taken before the shop's day factors,
 *   so its base is not said as "khi cửa hàng mở cửa cả kỳ".
 * No share is turned into units. A share never explains the whole forecast, nor its gap to past sales.
 */

export type FactorKey = FactorMeasurement["key"];

/** abc-ml's floor for a factor worth naming (DRIVER_MIN_EFFECT), on the unrounded share. */
export const SIGNIFICANT = 0.03;
const MEASURE_DAYS: Record<FactorKey, number> = { promotion: 14, events: 28, closure: 28, price: 14 };
const ORDER: FactorKey[] = ["promotion", "price", "events", "closure"];

const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const num = (value: number, digits = 1) => value.toLocaleString("vi-VN", { maximumFractionDigits: digits });
const money = (value: number) => `${Math.round(value).toLocaleString("vi-VN")} đ`;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * A share in words, neutral: "Tăng 21,2%", "Giảm 4,3%". One decimal at most; under 1% (not 0) "Tăng dưới 1%"; a share under
 * 3% that would round to 3% is "dưới 3%", so a small one never reads as significant; exactly 0 "Không đổi".
 */
export function effectWords(effect: number): string {
  if (effect === 0) return "Không đổi";
  const way = effect > 0 ? "Tăng" : "Giảm";
  const size = Math.abs(effect);
  if (size < 0.01) return `${way} dưới 1%`;
  const shown = Math.round(size * 1000) / 10;
  if (size < SIGNIFICANT && shown >= 3) return `${way} dưới 3%`;
  return `${way} ${num(shown)}%`;
}
const lowerEffect = (effect: number) => { const words = effectWords(effect); return words.charAt(0).toLowerCase() + words.slice(1); };

/** The days a share covers, "14 ngày đầu · 01/01–14/01" or "28 ngày · 01/01–28/01". */
export const scopeWords = (days: number, from: string, to: string) => `${days === 14 ? "14 ngày đầu" : `${days} ngày`} · ${dm(from)}–${dm(to)}`;

export const NO_FORECAST = "Chưa có dự báo để giải thích các yếu tố ảnh hưởng.";
export const NO_DETAILS = "Chưa có thông tin chi tiết về các yếu tố ảnh hưởng đến dự báo này.";
export const NOT_WHOLE = "Các mức ảnh hưởng này không giải thích toàn bộ dự báo; mô hình còn sử dụng lịch sử bán hàng và các thông tin khác.";
export const LEGACY_NOTE = "Kết quả đang xem chưa lưu đầy đủ thông tin về phép đo.";
export const NOT_ADDED = "Không cộng trực tiếp các tỷ lệ ảnh hưởng.";
export const DAYS_NOTE = "So với dự báo trước khi áp dụng điều chỉnh theo ngày.";
const ILLUSTRATION = "đã tính chung các yếu tố";

/** What one factor is in these days and what is known of its share: one row of the first part. */
export interface FactorItem {
  key: FactorKey;
  title: string;
  /** Its days or time, "01–02/01", "từ 05/01"; null when the forecast does not say. */
  when: string | null;
  /** What it is: "Giảm giá 30%.", "185.000 đ → 199.000 đ.", "3 ngày nghỉ trong kỳ." */
  facts: string[];
  /** The share with the days it covers, or what stands for it (small, none found, not measured, not stored). */
  effect: string;
  /** A share of 3% and more is said in the first part. */
  significant: boolean;
  /** The days' own forecast, all factors in: "Dự kiến bán (đã tính chung các yếu tố): 01/01 khoảng 3,1 chai · …". */
  illustration: string | null;
  /** The first forecast day the factor touches, to order the rows; null when not known. */
  first: string | null;
}

/** One measured share of the basis, any size. */
export interface BasisRow { key: FactorKey; title: string; context: string | null; value: string; small: boolean; scope: string }

export interface AdjustPart {
  /** What the level correction and the shop's day factors did, in one or two sentences. */
  lines: string[];
  /** The days the shop's factors moved most, "01/01: giảm 50% · 02/01: giảm 49,1%", with DAYS_NOTE; null when none. */
  days: string | null;
  /** Where tab 3 shows the basis: the level's, the days' calendar, or the block. */
  links: Array<{ target: "level" | "shop" | null; label: string }>;
}

export interface FactorView {
  /** No forecast or no details: the one sentence the block says. */
  note: string | null;
  /** The forecast's period, when it did not start today: "Trong kỳ dự báo …" or the ended line. */
  period: string | null;
  /** Not the model: why the simpler method is used, and what in the days it does not estimate. */
  fallback: string[];
  byModel: boolean;
  items: FactorItem[];
  /** Lines for what is not a row: the kinds checked and absent, a small events share with no event in the days, … */
  summary: string[];
  /** Under two shares and more: that they are not added, and the overlap of promotion and events. */
  apart: string[];
  limits: string[];
  adjust: AdjustPart | null;
  basis: { rows: BasisRow[]; notes: string[] } | null;
  /** The stored result has no measurement states: said once, in the basis or, without one, under the rows. */
  legacy: boolean;
}

const EMPTY: FactorView = { note: null, period: null, fallback: [], byModel: false, items: [], summary: [], apart: [], limits: [], adjust: null, basis: null, legacy: false };

/* ------------------------------------------------------------------ the facts of the days */

interface Run { from: string; to: string; pct: number }

/** The promotion days of this forecast as it was made (`plannedDiscounts`), in runs of consecutive days at one discount. */
function promotionRuns(detail: ForecastDetail, first: string): Run[] | null {
  const planned = detail.forecast.details?.plannedDiscounts;
  if (!Array.isArray(planned) || planned.length < 28) return null;
  const runs: Run[] = [];
  for (let index = 0; index < 28; index++) {
    const value = planned[index];
    if (!finite(value) || value <= 0) continue;
    const pct = Math.max(1, Math.round(value * 100));
    const day = addDays(first, index);
    const last = runs[runs.length - 1];
    if (last && last.pct === pct && addDays(last.to, 1) === day) last.to = day;
    else runs.push({ from: day, to: day, pct });
  }
  return runs;
}

interface EventDay { name: string; date: string }

function eventDays(detail: ForecastDetail, first: string, last: string): { inside: EventDay[]; near: EventDay[] } {
  const events = (detail.forecast.details?.events ?? []).filter((event) => event.date).sort((a, b) => a.date.localeCompare(b.date));
  const named = (event: { id: string; date: string }) => ({ name: EVENT_NAMES[event.id] ?? event.id, date: event.date });
  return {
    inside: events.filter((event) => event.date >= first && event.date <= last).map(named),
    near: events.filter((event) => event.date > last || event.date < first).map(named),
  };
}
const eventList = (events: EventDay[]) => events.map((event) => `${event.name} (${dm(event.date)})`).join(", ");

/** One state of a factor, the new measurement or, for an older result, its driver. */
interface Measure {
  status: FactorMeasurement["status"];
  reason?: FactorMeasurement["reason"];
  effect?: number;
  days: number; from: string; to: string;
  daysIn14?: number; daysIn28?: number; overlapDays?: number; closedDays?: number; maxDiscount?: number;
  priceChange?: { date: string; from: number; to: number };
}

function measures(detail: ForecastDetail, first: string): { byKey: Partial<Record<FactorKey, Measure>>; legacy: boolean } {
  const details = detail.forecast.details!;
  const byKey: Partial<Record<FactorKey, Measure>> = {};
  const states = details.factorMeasurements;
  if (states) {
    for (const state of states) byKey[state.key] = { ...state, maxDiscount: state.maxDiscount14 };
    return { byKey, legacy: false };
  }
  // Stored before the states were sent: the drivers are real measurements; a kind without one is not known.
  for (const driver of details.drivers ?? []) {
    const key = driver.key as FactorKey;
    if (!(key in MEASURE_DAYS) || !finite(driver.effect) || byKey[key]) continue;
    const days = MEASURE_DAYS[key];
    byKey[key] = {
      status: "MEASURED", effect: driver.effect, days, from: first, to: addDays(first, days - 1),
      daysIn14: driver.daysIn14, overlapDays: driver.overlapDays, maxDiscount: driver.maxDiscount, priceChange: driver.priceChange,
    };
  }
  return { byKey, legacy: true };
}

/* ------------------------------------------------------------------ the rows */

const SMALL_TEXT: Record<FactorKey, string> = {
  promotion: "Ảnh hưởng ước tính nhỏ lên dự báo 14 ngày đầu.",
  price: "Ảnh hưởng ước tính nhỏ lên dự báo 14 ngày đầu.",
  events: "Ảnh hưởng ước tính nhỏ lên dự báo 28 ngày.",
  closure: "Ảnh hưởng ước tính nhỏ lên dự báo 28 ngày.",
};

function shareSentence(key: FactorKey, effect: number): string {
  const words = lowerEffect(effect);
  if (key === "promotion") return `Ước tính làm dự báo 14 ngày đầu ${words}.`;
  if (key === "events") return `Ước tính ảnh hưởng chung của các dịp lễ làm dự báo 28 ngày ${words}.`;
  if (key === "price") return `Ước tính làm dự báo 14 ngày đầu ${words} so với khi giá không đổi.`;
  return CLOSURE_APART;
}

const NO_BASE = "Chưa tính được mức ảnh hưởng.";
const NOT_STORED = "Chưa có ước tính riêng về ảnh hưởng.";
const UNKNOWN = "Chưa có thông tin để xác định ảnh hưởng của yếu tố này.";
const LATE_PROMOTION = "Chưa có ước tính riêng về mức ảnh hưởng.";
const LATE_PRICE = "Đổi giá sau 14 ngày đầu. Chưa có ước tính riêng về mức ảnh hưởng.";
/**
 * The closure "share" is the served forecast (the shop's day multipliers in) over the raw model's (none of them): more than
 * the closed days moved it, so it is never shown as their share (backlog: measure it on one base, abc-ml).
 */
const CLOSURE_APART = "Chưa tách được mức ảnh hưởng riêng của lịch nghỉ.";

/** What stands for the share in the first part, by the factor's state. */
function effectOf(key: FactorKey, measure: Measure | undefined, legacy: boolean): { text: string; significant: boolean } {
  if (!measure) return { text: legacy ? NOT_STORED : UNKNOWN, significant: false };
  if (measure.status === "NOT_MEASURED") return { text: measure.reason === "METHOD" ? "Phương pháp đang dùng chưa có ước tính riêng cho yếu tố này." : NO_BASE, significant: false };
  if (measure.status === "ABSENT" || !finite(measure.effect)) return { text: UNKNOWN, significant: false };
  const effect = measure.effect;
  if (effect === 0) return { text: "Hệ thống chưa ước tính thấy thay đổi trong kỳ đo.", significant: false };
  if (Math.abs(effect) < SIGNIFICANT) return { text: SMALL_TEXT[key], significant: false };
  return { text: shareSentence(key, effect), significant: true };
}

/**
 * The days' own forecast, all factors in, for 1–3 days in a row of one factor: never a gain, never a sum of rounded days.
 * Null when a day is missing or invalid.
 */
function illustration(detail: ForecastDetail, first: string, days: string[], unit: string): string | null {
  if (!days.length || days.length > 3) return null;
  const rates = detail.forecast.dailyRates;
  if (!Array.isArray(rates)) return null;
  const values = days.map((day) => rates[dayDiff(first, day)]);
  if (!values.every((value) => finite(value) && value >= 0)) return null;
  const amount = (value: number) => `khoảng ${value > 0 && value < 0.05 ? "dưới 0,1" : num(value)} ${unit}`;
  if (days.length === 1) return `Dự kiến bán ngày ${dm(days[0])}, ${ILLUSTRATION}: ${amount(values[0])}.`;
  return `Dự kiến bán trong ngày, ${ILLUSTRATION}: ${days.map((day, index) => `${dm(day)} ${amount(values[index])}`).join(" · ")}.`;
}

const daysOf = (from: string, to: string) => { const out: string[] = []; for (let day = from; day <= to; day = addDays(day, 1)) out.push(day); return out; };

/** The first run of consecutive event days inside the window, at most 3 days. */
function eventRun(inside: EventDay[]): string[] {
  if (!inside.length) return [];
  const run = [inside[0].date];
  for (const event of inside.slice(1)) {
    if (event.date === run[run.length - 1]) continue;
    if (event.date !== addDays(run[run.length - 1], 1)) break;
    run.push(event.date);
  }
  return run.length <= 3 ? run : [];
}

/* ------------------------------------------------------------------ what the shop's own data adjusted */

const pctWords = (ratio: number) => `${ratio > 0 ? "tăng" : "giảm"} ${num(Math.round(Math.abs(ratio) * 1000) / 10)}%`;

/** The shop's day factors worth showing on their own: 1–2 days moved by 20% and more, the largest first, then by day. */
function notableDays(detail: ForecastDetail): string | null {
  const days = dayBreakdowns(detail).filter((day) => day.total !== null) as Array<{ date: string; total: number }>;
  if (days.length < 28) return null;
  // All days moved alike: the total already says it.
  if (days.every((day) => Math.abs(day.total - days[0].total) <= 1e-9)) return null;
  const picked = days
    .filter((day) => Math.abs(day.total - 1) >= 0.2)
    .sort((a, b) => Math.abs(b.total - 1) - Math.abs(a.total - 1) || a.date.localeCompare(b.date))
    .slice(0, 2)
    .sort((a, b) => a.date.localeCompare(b.date));
  return picked.length ? picked.map((day) => `${dm(day.date)}: ${pctWords(day.total - 1)}`).join(" · ") : null;
}

/**
 * Block 2's second part, from the same totals as tab 3's block A (the stored forecast, never the shop's factors measured
 * today): the level correction and what the day factors did, the notable days, and the way to the basis.
 */
export function adjustPart(detail: ForecastDetail | null, unit: string): AdjustPart | null {
  const overview = adjustOverview(detail, unit);
  if (!detail || !overview) return null;
  const { totals, level, shop } = overview;
  const scale = appliedScale(detail);
  const levelOn = level.on && scale !== null && Math.abs(scale - 1) > 1e-9;
  const shopMoves = shop.on;
  if (!levelOn && !shopMoves) return null;
  const lines: string[] = [];
  if (levelOn) {
    lines.push(`Tự điều chỉnh mức bán: ${pctWords(scale! - 1)} trên toàn kỳ.`);
    // A reason only when the decision kept with the forecast is the scale it was served with.
    const correction = detail.forecast.details?.correction;
    if (correction?.reason === "APPLIED" && finite(correction.scale) && Math.abs(correction.scale - scale!) <= 1e-6) {
      lines.push(`Các tuần đối chiếu gần đây có số bán ngày thường ${scale! > 1 ? "cao" : "thấp"} hơn dự báo gốc.`);
    }
  }
  const amount = (value: number) => `${value > 0 && value < 0.05 ? "dưới 0,1" : num(value)} ${unit}`;
  const gap = totals.served !== null && totals.base !== null ? totals.served - totals.base : null;
  const levelOnly = levelOn && totals.afterLevel === null;
  if (shopMoves && shop.value === "Phân bổ lại theo ngày") {
    lines.push(levelOn ? "Yếu tố của cửa hàng chỉ phân bổ lại lượng dự báo giữa các ngày, không thay đổi tổng." : "Phân bổ lại lượng dự báo giữa các ngày, không thay đổi tổng 28 ngày.");
  } else if (totals.kind === "small") {
    lines.push(totals.dailyChanged ? "Tổng dự báo 28 ngày thay đổi dưới 1%; lượng dự báo từng ngày có thay đổi." : "Tổng dự báo 28 ngày thay đổi dưới 1%.");
  } else if (totals.kind === "moved" && gap !== null && totals.base !== null && !levelOnly) {
    const share = totals.base > 0 ? ` (khoảng ${Math.round(Math.abs(gap / totals.base) * 100)}%)` : "";
    lines.push(`Sau điều chỉnh, tổng dự báo 28 ngày ${gap > 0 ? "tăng" : "giảm"} ${amount(Math.abs(gap))}${share} so với dự báo gốc.`);
  } else if (totals.kind === "noBase" || totals.kind === "noServed") {
    if (shopMoves) lines.push("Có điều chỉnh theo yếu tố của cửa hàng; chưa đủ thông tin để xác định mức thay đổi tổng 28 ngày.");
  } else if (shopMoves && !levelOn && shop.value === "Chưa xác định") {
    lines.push("Có điều chỉnh theo yếu tố của cửa hàng; chưa đủ thông tin để xác định mức điều chỉnh theo ngày.");
  }
  const days = shopMoves ? notableDays(detail) : null;
  const links: AdjustPart["links"] = [];
  if (days && shop.open) links.push({ target: "shop", label: "Xem lịch điều chỉnh từng ngày" });
  if (levelOn && level.open) links.push({ target: "level", label: "Xem căn cứ tự điều chỉnh mức bán" });
  if (!links.length && shopMoves && shop.open) links.push({ target: "shop", label: "Xem lịch điều chỉnh từng ngày" });
  if (!links.length) links.push({ target: null, label: "Xem phần điều chỉnh" });
  return { lines, days, links };
}

/* ------------------------------------------------------------------ the block */

/** Why the simpler method is used, by the reason abc-ml gives; none without one. */
function fallbackWhy(reason: string | undefined): string | null {
  switch (reason) {
    case "LOW_VOLUME": return "Mặt hàng bán không thường xuyên, nên hệ thống sử dụng cách tính đơn giản hơn.";
    case "FEW_CLEAN_DAYS": return "Chưa đủ ngày bán hàng phù hợp để dùng mô hình, nên hệ thống sử dụng cách tính đơn giản hơn.";
    case "BACKTEST_WORSE": return "Trong kỳ kiểm tra, mô hình có sai số lớn hơn cách tính đơn giản, nên hệ thống sử dụng cách tính đơn giản.";
    case "CALENDAR_UNSUPPORTED": return "Kỳ dự báo nằm ngoài phạm vi lịch dịp lễ được hỗ trợ, nên hệ thống sử dụng cách tính đơn giản hơn.";
    default: return null;
  }
}

const joinOr = (names: string[]) => (names.length <= 1 ? names.join("") : `${names.slice(0, -1).join(", ")} hay ${names[names.length - 1]}`);
const runsText = (runs: Run[]) => (runs.length <= 3 ? runs.map((run) => periodText(run.from, run.to)).join(", ") : `${runs.slice(0, 3).map((run) => periodText(run.from, run.to)).join(", ")} và ${runs.length - 3} đợt khác`);

/** Block 2 as data for the view: see the module's comment. */
export function factorView(detail: ForecastDetail | null, unit = "cái", today?: string): FactorView {
  if (!detail || detail.status !== "OK" || !detail.asOf) return { ...EMPTY, note: NO_FORECAST };
  const details = detail.forecast.details;
  const byModel = methodName(detail).startsWith("Mô hình AI");
  const adjust = adjustPart(detail, unit);
  const first = addDays(detail.asOf, 1), last = addDays(detail.asOf, 28), day14 = addDays(detail.asOf, 14);
  const period = today && last < today ? `Các yếu tố dưới đây thuộc kỳ dự báo ${dm(first)}–${dm(last)} đã kết thúc.`
    : today && first < today ? `Trong kỳ dự báo ${dm(first)}–${dm(last)}.` : null;
  if (!details) return { ...EMPTY, note: NO_DETAILS, byModel, adjust, period };

  const { byKey, legacy } = measures(detail, first);
  const runs = promotionRuns(detail, first);
  const { inside, near } = eventDays(detail, first, last);
  const limits = (details.warnings ?? []).includes("PROMOTION_DEPTH_CLIPPED") ? [DEPTH_CLIPPED_TEXT] : [];

  if (!byModel) {
    const present: string[] = [];
    if (runs?.length || byKey.promotion?.status === "NOT_MEASURED") present.push(runs?.length ? `khuyến mãi (${runsText(runs)})` : "khuyến mãi");
    if (inside.length) present.push(eventList(inside));
    if (byKey.closure?.status === "NOT_MEASURED") present.push("lịch nghỉ");
    const onlyEvents = present.length === 1 && inside.length > 0;
    const what = onlyEvents ? (inside.length > 1 ? "các dịp này" : "dịp này") : present.length > 1 ? "các yếu tố này" : "yếu tố này";
    const fallback = [fallbackWhy(details.selectionReason), present.length ? `Kỳ có ${present.join(", ")}, nhưng phương pháp này chưa có ước tính riêng về ảnh hưởng của ${what}.` : null]
      .filter((line): line is string => !!line);
    return { ...EMPTY, byModel, fallback, adjust, period, limits };
  }

  const items: FactorItem[] = [];
  const summary: string[] = [];
  /** Kinds only after the 14 days measured: no share of theirs, in the rows or the basis. */
  const lateKeys = new Set<FactorKey>();

  // Promotion: its days and discounts as the forecast was made with them.
  const promo = byKey.promotion;
  if (runs?.length || (promo && promo.status !== "ABSENT")) {
    const facts: string[] = [];
    let when: string | null = null;
    if (runs?.length) {
      when = runsText(runs);
      const pcts = runs.map((run) => run.pct);
      const low = Math.min(...pcts), high = Math.max(...pcts);
      facts.push(low === high ? `Giảm giá ${low}%.` : `Giảm giá từ ${low}% đến ${high}%.`);
    } else if (promo) {
      // The days counted, where they are: none in the first 14 days is said by the days after them, never as "0 days".
      const after = finite(promo.daysIn14) && finite(promo.daysIn28) ? promo.daysIn28 - promo.daysIn14 : 0;
      const days = finite(promo.daysIn14) && promo.daysIn14 > 0 ? `${promo.daysIn14} ngày trong 14 ngày đầu` : after > 0 ? `Có ${after} ngày khuyến mãi sau 14 ngày đầu` : null;
      const parts = [promo.maxDiscount ? `Giảm đến ${num(promo.maxDiscount * 100, 0)}% trong kỳ` : null, days].filter(Boolean);
      if (parts.length) facts.push(`${parts.join("; ")}.`);
    }
    const late = (runs?.length ? runs.every((run) => run.from > day14) : false) || (promo?.daysIn14 === 0 && (promo.daysIn28 ?? 0) > 0);
    if (late && runs?.length) facts.push("Sau 14 ngày đầu.");
    if (late) lateKeys.add("promotion");
    const state = late ? { text: LATE_PROMOTION, significant: false } : effectOf("promotion", promo?.status === "ABSENT" ? undefined : promo, legacy);
    const run = runs?.find((item) => item.from <= day14) ?? null;
    items.push({
      key: "promotion", title: "Khuyến mãi", when, facts, effect: state.text, significant: state.significant, first: runs?.[0]?.from ?? null,
      illustration: state.significant && run && runs![0] === run ? illustration(detail, first, daysOf(run.from, run.to), unit) : null,
    });
  }

  // Price: the change kept with the measurement.
  const price = byKey.price;
  if (price && price.status !== "ABSENT") {
    const change = price.priceChange;
    const late = !!change && change.date > day14;
    if (late) lateKeys.add("price");
    const state = late ? { text: LATE_PRICE, significant: false } : effectOf("price", price, legacy);
    items.push({
      key: "price", title: "Đổi giá bán", when: change ? `từ ${dm(change.date)}` : null,
      facts: change ? [`${money(change.from)} → ${money(change.to)}.`] : [], effect: state.text, significant: state.significant,
      illustration: null, first: change ? (change.date < first ? first : change.date) : null,
    });
  }

  // Events: every event measured together; a small share with no event in the days is a line, not a row.
  const events = byKey.events;
  const eventsMeasured = events?.status === "MEASURED" && finite(events.effect);
  const eventsBig = eventsMeasured && Math.abs(events!.effect!) >= SIGNIFICANT;
  if (inside.length || (eventsBig && near.length) || (events?.status === "NOT_MEASURED" && (inside.length || near.length))) {
    const state = effectOf("events", events?.status === "ABSENT" ? undefined : events, legacy);
    const run = eventRun(inside);
    items.push({
      key: "events", title: "Dịp lễ", when: inside.length ? eventList(inside) : `gần kỳ: ${eventList(near)}`, facts: [],
      effect: state.text, significant: state.significant, first: inside[0]?.date ?? null,
      illustration: state.significant ? illustration(detail, first, run, unit) : null,
    });
  } else if (eventsMeasured && events!.effect !== 0) {
    summary.push(eventsBig ? shareSentence("events", events!.effect!) : "Ảnh hưởng ước tính của các dịp lễ nhỏ.");
  }

  // Closure: the days kept with the measurement, never the shop's list today (block 1 says the days).
  const closure = byKey.closure;
  if (closure && closure.status !== "ABSENT") {
    items.push({
      key: "closure", title: "Lịch nghỉ của cửa hàng", when: null,
      facts: finite(closure.closedDays) && closure.closedDays > 0 ? [`Bản dự báo ghi nhận ${closure.closedDays} ngày nghỉ.`] : [],
      effect: CLOSURE_APART, significant: false, illustration: null, first: null,
    });
  }

  // By the first day each touches; the ones without a day after, in the usual order.
  items.sort((a, b) => (a.first && b.first ? a.first.localeCompare(b.first) : a.first ? -1 : b.first ? 1 : 0) || ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
  // One illustration in the block: the first row that has one.
  let shown = false;
  for (const item of items) { if (item.illustration && shown) item.illustration = null; if (item.illustration) shown = true; }

  if (!items.length) {
    if (legacy) {
      if (!summary.length) summary.push("Chưa có kết quả ước tính riêng cho các yếu tố của dự báo này.");
    } else {
      const absent = (["promotion", "price", "closure"] as const).filter((key) => byKey[key]?.status === "ABSENT");
      const names = { promotion: "khuyến mãi", price: "đổi giá", closure: "lịch nghỉ" };
      const eventsNone = !inside.length && !near.length && (!eventsMeasured || events!.effect === 0);
      if (absent.length === 3 && eventsNone) summary.unshift("Không có yếu tố nào trong 4 loại (khuyến mãi, dịp lễ, đổi giá, lịch nghỉ) cần ước tính riêng cho kỳ này.");
      else if (absent.length) summary.unshift(`Không có ${joinOr(absent.map((key) => names[key]))} trong kỳ.`);
      if (absent.length < 3 && !summary.length) summary.push("Chưa có thông tin để xác định ảnh hưởng của các yếu tố trong kỳ này.");
    }
  }

  const significant = items.filter((item) => item.significant);
  // The first layer says only that they are not added; why, and the overlap, are the basis's.
  const apart: string[] = significant.length > 1 ? [NOT_ADDED] : [];
  const apartNotes: string[] = [];
  if (significant.length > 1) {
    const periods = new Set(significant.map((item) => MEASURE_DAYS[item.key]));
    apartNotes.push(`Mỗi tỷ lệ được ước tính riêng${periods.size > 1 ? ", trên các kỳ khác nhau" : ""}, và các yếu tố có thể tác động chồng lên nhau, nên không cộng trực tiếp.`);
  }
  // The overlap is the forecast's own (kept with its measurement), said only with an event of its own days and a promotion in them.
  const overlap = promo?.overlapDays ?? 0;
  const promoIn = runs?.length ? runs.some((run) => run.from <= day14) : (promo?.daysIn14 ?? 0) > 0;
  if (overlap > 0 && inside.length && promoIn && significant.some((item) => item.key === "promotion") && significant.some((item) => item.key === "events")) {
    apartNotes.push(`Khuyến mãi và dịp lễ có ${overlap} ngày trùng nhau; phần ảnh hưởng chung của những ngày đó đã được chia cho hai yếu tố.`);
  }

  // The basis: every measured share, any size, with the exact days it covers; then the rows with no share.
  const rows: BasisRow[] = [];
  for (const key of ORDER) {
    const measure = byKey[key];
    if (measure?.status !== "MEASURED" || !finite(measure.effect)) continue;
    const item = items.find((row) => row.key === key);
    if (key === "closure" || lateKeys.has(key)) continue;
    rows.push({
      key, title: item?.title ?? (key === "events" ? "Dịp lễ" : key), context: item?.when ?? null,
      value: effectWords(measure.effect), small: measure.effect !== 0 && Math.abs(measure.effect) < SIGNIFICANT,
      scope: scopeWords(measure.days, measure.from, measure.to),
    });
  }
  const notes: string[] = [];
  if (runs && runs.length > 3) notes.push(`Các ngày khuyến mãi: ${runs.map((run) => `${periodText(run.from, run.to)} (giảm ${run.pct}%)`).join(", ")}.`);
  notes.push(...apartNotes);
  if (legacy) notes.push(LEGACY_NOTE);
  notes.push(NOT_WHOLE);
  const basis = rows.length ? { rows, notes } : null;
  return { note: null, period, fallback: [], byModel, items, summary, apart, limits, adjust, basis, legacy };
}
