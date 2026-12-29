import type { FactorMeasurement, ForecastDetail } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { EVENT_NAMES } from "../charts/forecast-explain";
import { periodText } from "./demand-table";
import { adjustOverview } from "./adjust-summary";
import { DEPTH_CLIPPED_TEXT, methodName } from "./forecast-summary";

/**
 * Tab 2, block 2 "Yếu tố ảnh hưởng đến dự báo": what the model measured (each factor taken out and the forecast asked again)
 * and what the adjustments really did to the forecast, kept apart, and nothing else. A measurement says how the forecast moves
 * against itself without the factor, over its own days; it never explains the whole forecast, nor its gap to past sales.
 * A factor without a measurement is said so, as the result in view stores it: never taken as 0 or as small.
 */

export type FactorKey = FactorMeasurement["key"];

/** A measured factor: its effect against the forecast without it, over the days it is measured on. */
export interface MeasuredRow {
  key: FactorKey;
  title: string;
  /** One line of what the factor is (the discount and its days, the prices, the events), or null. */
  context: string | null;
  effect: number;
  days: number;
  from: string;
  to: string;
  /** At least 3% either way: said in the first layer. */
  significant: boolean;
}

/**
 * A factor in the forecast's days without a share: why, as a short phrase (`state`), what stands for its period in the basis,
 * and its sentence for the first layer.
 */
export interface UnmeasuredRow { key: FactorKey; title: string; context: string | null; state: string; period: string; line: string }

export interface AdjustSummary {
  /** The 28 days before and after every adjustment; only when the total moved by 1% or more. */
  pair: { model: string; served: string } | null;
  /** "Giảm 7,8 cái (30%) so với dự báo gốc", or the one sentence when the total held or barely moved. */
  change: string;
  /** Which adjustments are applied, when the pair is shown. */
  source: string | null;
}

export interface FactorBlock {
  /** No forecast, or no details: the one sentence the block says. */
  note: string | null;
  /** Not the model: why the forecast is the 28-day mean, in one sentence. */
  fallback: string | null;
  byModel: boolean;
  /** The measured factors of 3% and more, the 14-day ones first. */
  significant: MeasuredRow[];
  /** Under them (or alone): the small, unmeasured or unknown factors, in short sentences. */
  status: string[];
  /** Two shares or more in the first layer: they are not added up. */
  apart: boolean;
  /** What the model could not read in full, beside the promotion. */
  limits: string[];
  adjust: AdjustSummary | null;
  /** The second layer: every measured factor (any size), then the ones without a measurement. */
  measured: MeasuredRow[];
  unmeasured: UnmeasuredRow[];
  /** The promotion days the events also moved, said once under the table. */
  overlap: string | null;
  /** The result stores no measurement states (made before they were sent). */
  legacy: boolean;
  /** The third layer: how the shares were measured; only with a real measurement. */
  how: string[];
}

/** abc-ml's floor for a factor worth naming (DRIVER_MIN_EFFECT), on the unrounded share. */
export const SIGNIFICANT = 0.03;
const MEASURE_DAYS: Record<FactorKey, number> = { promotion: 14, events: 28, closure: 28, price: 14 };
const ORDER: FactorKey[] = ["promotion", "price", "events", "closure"];

const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const num = (value: number, digits = 1) => value.toLocaleString("vi-VN", { maximumFractionDigits: digits });
const money = (value: number) => `${Math.round(value).toLocaleString("vi-VN")} đ`;

/**
 * A share in words, neutral: "Tăng 49,5%", "Giảm 4,3%". One decimal at most; under 1% (not 0) "Tăng dưới 1%"; a share under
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

/** The measured days, "14 ngày · 28/12–10/01". */
export const periodWords = (row: Pick<MeasuredRow, "days" | "from" | "to">) => `${row.days} ngày · ${dm(row.from)}–${dm(row.to)}`;

/** The events dated in the 28 days, named with their day; abc-ml also lists Tết ahead of the window, left out here. */
function eventNames(detail: ForecastDetail): string[] {
  const details = detail.forecast.details;
  if (!details || !detail.asOf) return [];
  const first = addDays(detail.asOf, 1), last = addDays(detail.asOf, 28);
  return (details.events ?? [])
    .filter((event) => event.date && event.date >= first && event.date <= last)
    .sort((a, b) => a.date.localeCompare(b.date))
    .map((event) => `${EVENT_NAMES[event.id] ?? event.id} (${dm(event.date)})`);
}

/** The closed periods of the 28 days, as the shop declared them. */
function closedPeriods(detail: ForecastDetail): string[] {
  if (!detail.asOf) return [];
  const first = addDays(detail.asOf, 1), last = addDays(detail.asOf, 28);
  return (detail.closedRanges ?? []).filter((range) => range.to >= first && range.from <= last).map((range) => periodText(range.from, range.to));
}

interface Facts {
  /** The deepest discount of the 14 measured days; `maxDiscount28` of all 28 (older results only send that one). */
  maxDiscount?: number; maxDiscount28?: number; daysIn14?: number; daysIn28?: number; overlapDays?: number; closedDays?: number;
  priceChange?: { date: string; from: number; to: number };
}

/** The measured events row is the effect of all event information in and near the days, never of one event alone. */
export const EVENTS_TITLE = "Ảnh hưởng của dịp lễ";
const eventsIn = (events: string[]) => (events.length ? `Trong kỳ có ${events.join(", ")}` : "Các dịp lễ gần kỳ dự báo");

function titleOf(key: FactorKey): string {
  if (key === "promotion") return "Khuyến mãi";
  if (key === "price") return "Đổi giá bán";
  if (key === "closure") return "Lịch nghỉ của cửa hàng";
  return EVENTS_TITLE;
}

/** How a factor is named in a sentence of the first layer. */
const labelOf = (key: FactorKey) => (key === "events" ? "Dịp lễ" : titleOf(key));

function contextOf(key: FactorKey, facts: Facts, events: string[], closed: string[]): string | null {
  if (key === "promotion") {
    const parts: string[] = [];
    if (facts.maxDiscount) parts.push(`Giảm giá đến ${num(facts.maxDiscount * 100, 0)}%`);
    else if (facts.maxDiscount28) parts.push(`Giảm giá đến ${num(facts.maxDiscount28 * 100, 0)}% trong kỳ dự báo`);
    if (facts.daysIn14) parts.push(`${facts.daysIn14} ngày trong kỳ đo`);
    return parts.length ? parts.join(" · ") : null;
  }
  if (key === "price") {
    const change = facts.priceChange;
    return change ? `${money(change.from)} → ${money(change.to)} · Từ ${dm(change.date)}` : null;
  }
  if (key === "closure") {
    if (closed.length) return `Nghỉ ${closed.join(", ")}`;
    return facts.closedDays ? `${facts.closedDays} ngày nghỉ trong kỳ` : null;
  }
  return eventsIn(events);
}

const NONE: FactorBlock = {
  note: null, fallback: null, byModel: false, significant: [], status: [], apart: false, limits: [], adjust: null,
  measured: [], unmeasured: [], overlap: null, legacy: false, how: [],
};

/** Why the forecast uses the other method, as the reason abc-ml gives; abc-ml's other method is always the 28-day mean. */
function fallbackWhy(reason: string | undefined, method: string): string {
  const name = method.charAt(0).toLowerCase() + method.slice(1);
  switch (reason) {
    case "LOW_VOLUME": return "Mặt hàng bán không thường xuyên, nên dự báo được tính từ mức bán gần đây (28 ngày).";
    case "FEW_CLEAN_DAYS": return "Chưa đủ ngày bán hàng phù hợp để sử dụng mô hình, nên hệ thống dự báo theo mức bán gần đây (28 ngày).";
    case "BACKTEST_WORSE": return `Trong kỳ kiểm tra, mô hình có sai số lớn hơn cách tính thay thế, nên hệ thống sử dụng ${name}.`;
    case "CALENDAR_UNSUPPORTED": return `Kỳ dự báo nằm ngoài phạm vi lịch dịp lễ được hỗ trợ, nên hệ thống sử dụng ${name}.`;
    default: return `Dự báo hiện sử dụng ${name}.`;
  }
}

export const NO_FORECAST = "Chưa có dự báo để giải thích các yếu tố ảnh hưởng.";
export const NO_DETAILS = "Chưa có thông tin chi tiết về các yếu tố ảnh hưởng đến dự báo này.";
export const NOT_WHOLE = "Các mức ảnh hưởng ở đây không giải thích toàn bộ kết quả dự báo. Mô hình còn sử dụng lịch sử bán hàng và những thông tin chưa được tách riêng thành mức ảnh hưởng.";
export const APART = "Các tỷ lệ là mức ảnh hưởng ước tính riêng, không cộng trực tiếp.";
export const LEGACY_NOTE = "Kết quả này chưa lưu đầy đủ thông tin về phép đo.";
export const HOW_LEAD = "Hệ thống thay đổi thông tin của từng yếu tố rồi tính lại dự báo để ước tính mức ảnh hưởng trong kỳ tương ứng.";
const HOW: Record<FactorKey, string> = {
  promotion: "Khuyến mãi: dự báo được tính lại như khi không giảm giá, trên 14 ngày đầu của kỳ dự báo.",
  price: "Đổi giá bán: dự báo được tính lại như khi giá bán không thay đổi, trên 14 ngày đầu của kỳ dự báo.",
  events: "Dịp lễ: mô hình được tính lại khi bỏ thông tin về các dịp lễ trong và gần kỳ dự báo, trên 28 ngày. Kết quả phản ánh ảnh hưởng chung của những thông tin này, không tách riêng cho từng dịp lễ.",
  closure: "Lịch nghỉ: dự báo được tính lại như khi cửa hàng mở cửa cả 28 ngày.",
};

/** Why a factor in the days has no share, each said in its own words. */
const STATE = {
  NO_BASE: "Chưa tính được mức ảnh hưởng",
  METHOD: "Phương pháp này chưa có ước tính riêng",
  LEGACY: "Kết quả đang xem chưa có ước tính riêng",
} as const;
const lower = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** What the adjustments did to the 28 days, from the adjustment tab's own totals; null when nothing is applied. */
export function adjustSummary(detail: ForecastDetail | null, unit: string): AdjustSummary | null {
  const overview = adjustOverview(detail, unit);
  if (!overview) return null;
  const { totals, level, shop } = overview;
  if (totals.kind === "noServed" || totals.kind === "noBase") {
    // No days to total: only what is known to be applied.
    return level.on ? { pair: null, change: "Đang áp dụng Tự điều chỉnh mức bán.", source: null } : null;
  }
  if (totals.kind === "kept") return null;
  if (totals.kind === "same") return { pair: null, change: totals.dailyChanged ? "Phân bổ lại dự báo theo ngày; tổng 28 ngày không đổi." : "Tổng dự báo 28 ngày không đổi.", source: null };
  if (totals.kind === "small") return { pair: null, change: "Tổng dự báo 28 ngày thay đổi dưới 1%.", source: null };
  const amount = (value: number) => `${num(value)} ${unit}`;
  const source = level.on && shop.on ? "Đang áp dụng Tự điều chỉnh mức bán và yếu tố của cửa hàng."
    : level.on ? "Có Tự điều chỉnh mức bán." : shop.on ? "Có điều chỉnh theo yếu tố của cửa hàng." : null;
  return { pair: { model: amount(totals.base!), served: amount(totals.served!) }, change: `${totals.change} so với dự báo gốc`, source };
}

/** Block 2 as data for the view: see the module's comment. */
export function factorBlock(detail: ForecastDetail | null, unit = "cái"): FactorBlock {
  if (!detail || detail.status !== "OK" || !detail.asOf) return { ...NONE, note: NO_FORECAST };
  const details = detail.forecast.details;
  const method = methodName(detail);
  const byModel = method.startsWith("Mô hình AI");
  const fallback = byModel ? null : fallbackWhy(details?.selectionReason, method);
  const adjust = adjustSummary(detail, unit);
  if (!details) return { ...NONE, note: NO_DETAILS, byModel, fallback, adjust };

  const events = eventNames(detail);
  const closed = closedPeriods(detail);
  const first = addDays(detail.asOf, 1);
  const states = details.factorMeasurements;
  const legacy = !states;
  const measured: MeasuredRow[] = [];
  const unmeasured: UnmeasuredRow[] = [];
  let overlapDays = 0;
  const unmeasuredRow = (key: FactorKey, facts: Facts, state: string, period: string, line?: string): UnmeasuredRow => {
    const context = contextOf(key, facts, events, closed);
    return {
      key, title: titleOf(key), context, state, period,
      line: line ?? `${labelOf(key)}: ${lower(state)}.${key === "events" && events.length ? ` ${eventsIn(events)}.` : ""}`,
    };
  };
  /**
   * A measured promotion or price change that lies after the 14 days it is measured on: the share is of those 14 days, not of
   * it, so it is said as not estimated for its own days. Only when its days confirm it.
   */
  const later = (key: FactorKey, facts: Facts, to: string): UnmeasuredRow | null => {
    if (key === "promotion" && facts.daysIn14 === 0 && (facts.daysIn28 ?? 0) > 0) {
      return unmeasuredRow(key, facts, "Chỉ diễn ra sau 14 ngày đầu", "Sau 14 ngày đầu",
        "Khuyến mãi chỉ diễn ra sau 14 ngày đầu của kỳ dự báo. Hệ thống chưa có mức ảnh hưởng riêng cho giai đoạn này.");
    }
    if (key === "price" && facts.priceChange && facts.priceChange.date > to) {
      return unmeasuredRow(key, facts, "Đổi giá sau 14 ngày đầu", "Sau 14 ngày đầu",
        `Giá bán đổi từ ${dm(facts.priceChange.date)}, sau 14 ngày đầu của kỳ dự báo. Hệ thống chưa có mức ảnh hưởng riêng cho giai đoạn này.`);
    }
    return null;
  };
  const addMeasured = (key: FactorKey, effect: number, days: number, from: string, to: string, facts: Facts) => {
    const after = later(key, facts, to);
    if (after) { unmeasured.push(after); return; }
    measured.push({ key, title: titleOf(key), context: contextOf(key, facts, events, closed), effect, days, from, to, significant: Math.abs(effect) >= SIGNIFICANT });
    if (key === "promotion" && facts.overlapDays) overlapDays = facts.overlapDays;
  };

  if (states) {
    for (const state of states) {
      const facts: Facts = { ...state, maxDiscount: state.maxDiscount14 };
      if (state.status === "MEASURED" && typeof state.effect === "number" && Number.isFinite(state.effect)) {
        // Events are measured for every model forecast; with none in the days and a small share there is nothing to name.
        if (state.key === "events" && !events.length && Math.abs(state.effect) < SIGNIFICANT) continue;
        addMeasured(state.key, state.effect, state.days, state.from, state.to, facts);
      } else if (state.status === "NOT_MEASURED") {
        if (state.key === "events" && !events.length) continue;
        const method = state.reason === "METHOD";
        unmeasured.push(unmeasuredRow(state.key, facts, method ? STATE.METHOD : STATE.NO_BASE, method ? "Không áp dụng" : periodWords(state)));
      }
    }
    // A kind the service could not check (left out) but known to be in the days: unknown, as for an older result.
    const listed = new Set(states.map((state) => state.key));
    if (!listed.has("events") && events.length) unmeasured.push(unmeasuredRow("events", {}, STATE.LEGACY, "Chưa lưu"));
    if (!listed.has("closure") && closed.length) unmeasured.push(unmeasuredRow("closure", {}, STATE.LEGACY, "Chưa lưu"));
  } else {
    // Stored before the states were sent: the drivers are real measurements (3% and more, any size for a promotion); any other
    // factor of the days has no share in this result, which says nothing of whether it was measured.
    for (const driver of details.drivers ?? []) {
      const key = driver.key as FactorKey;
      if (!(key in MEASURE_DAYS) || !Number.isFinite(driver.effect)) continue;
      const days = MEASURE_DAYS[key];
      addMeasured(key, driver.effect, days, first, addDays(first, days - 1), { ...driver, maxDiscount: undefined, maxDiscount28: driver.maxDiscount });
    }
    const has = (key: FactorKey) => measured.some((row) => row.key === key) || unmeasured.some((row) => row.key === key);
    const state = byModel ? STATE.LEGACY : STATE.METHOD;
    const period = byModel ? "Chưa lưu" : "Không áp dụng";
    if (events.length && !has("events")) unmeasured.push(unmeasuredRow("events", {}, state, period));
    if (closed.length && !has("closure")) unmeasured.push(unmeasuredRow("closure", {}, state, period));
  }
  // The 14-day measures first, then the 28-day ones; within a period the larger share first. Never ranked across periods.
  measured.sort((a, b) => a.days - b.days || Math.abs(b.effect) - Math.abs(a.effect) || ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
  unmeasured.sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
  const significant = byModel ? measured.filter((row) => row.significant) : [];
  const small = measured.filter((row) => !row.significant);

  const status: string[] = [];
  const withEvents = (row: MeasuredRow) => (row.key === "events" && events.length ? ` ${eventsIn(events)}.` : "");
  if (byModel) {
    if (!significant.length) {
      if (small.length === 1) {
        const row = small[0];
        status.push(row.effect === 0
          ? `${labelOf(row.key)}: không làm thay đổi tổng dự báo theo phép đo.${withEvents(row)}`
          : `${labelOf(row.key)}: ảnh hưởng ước tính dưới 3% trong kỳ ${row.days} ngày.${withEvents(row)}`);
      } else if (small.length > 1) {
        status.push("Các yếu tố đã đo chỉ làm dự báo thay đổi nhẹ (dưới 3% với từng yếu tố).");
      }
    }
    // Each factor without a share in its own words: the reasons differ, so they are not counted together.
    for (const row of unmeasured) status.push(row.line);
    if (!measured.length && !unmeasured.length) {
      // Only with every kind checked and none in the 28 days; a result that does not say is not taken as "none".
      const checked = states && ORDER.every((key) => states.some((state) => state.key === key));
      status.push(checked
        ? "Không có yếu tố khuyến mãi, dịp lễ, đổi giá hoặc lịch nghỉ cần ước tính riêng trong kỳ này."
        : "Chưa có kết quả ước tính riêng cho các yếu tố của dự báo này.");
    }
  } else {
    // The other method measures nothing: name what is in the days, without a share.
    const present = [
      unmeasured.some((row) => row.key === "promotion") && "khuyến mãi",
      events.length && (events.length > 1 ? `các dịp lễ ${events.join(", ")}` : events[0]),
      unmeasured.some((row) => row.key === "closure") && `lịch nghỉ ${closed.join(", ")}`,
    ].filter((item): item is string => !!item);
    if (present.length) {
      const what = present.length === 1 && events.length === 1 && present[0] === events[0] ? "dịp này" : present.length === 1 && events.length > 1 ? "các dịp này" : present.length === 1 ? "yếu tố này" : "các yếu tố này";
      status.push(`Kỳ dự báo có ${present.join(", ")}. Phương pháp này chưa có ước tính riêng về ảnh hưởng của ${what}.`);
    }
  }
  const overlap = overlapDays > 0 ? `Có ${overlapDays} ngày khuyến mãi trùng dịp lễ.` : null;
  const how: string[] = [];
  if (byModel && measured.length) {
    how.push(HOW_LEAD);
    for (const key of ORDER) if (measured.some((row) => row.key === key)) how.push(HOW[key]);
    if (overlap) how.push("Với những ngày khuyến mãi trùng dịp lễ, phần thay đổi do cả hai yếu tố cùng tạo ra được chia cho từng yếu tố theo ước tính của hệ thống.");
    if (measured.length > 1 && significant.length < 2) how.push("Các tỷ lệ không cộng trực tiếp với nhau.");
    how.push(NOT_WHOLE);
  }
  const limits = (details.warnings ?? []).includes("PROMOTION_DEPTH_CLIPPED") ? [DEPTH_CLIPPED_TEXT] : [];
  return {
    note: null, fallback, byModel, significant, status, apart: significant.length > 1, limits, adjust,
    measured: byModel ? measured : [], unmeasured, overlap, legacy, how,
  };
}
