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

/** A factor in the forecast's days without an effect, and why, as one short phrase. */
export interface UnmeasuredRow { key: FactorKey; title: string; context: string | null; state: string }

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

function titleOf(key: FactorKey, events: string[]): string {
  if (key === "promotion") return "Khuyến mãi";
  if (key === "price") return "Đổi giá bán";
  if (key === "closure") return "Lịch nghỉ của cửa hàng";
  return events.length === 1 ? events[0] : events.length > 1 ? "Các dịp lễ" : "Dịp lễ";
}

function contextOf(key: FactorKey, facts: Facts, events: string[], closed: string[]): string | null {
  if (key === "promotion") {
    const parts: string[] = [];
    if (facts.maxDiscount) parts.push(`Giảm giá đến ${num(facts.maxDiscount * 100, 0)}%`);
    else if (facts.maxDiscount28) parts.push(`Giảm giá đến ${num(facts.maxDiscount28 * 100, 0)}% trong kỳ dự báo`);
    if (facts.daysIn14 !== undefined) {
      parts.push(facts.daysIn14 > 0 ? `${facts.daysIn14} ngày trong kỳ đo` : "Chương trình nằm sau 14 ngày đầu");
    }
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
  return events.length > 1 ? events.join(", ") : null;
}

const NONE: FactorBlock = {
  note: null, fallback: null, byModel: false, significant: [], status: [], apart: false, limits: [], adjust: null,
  measured: [], unmeasured: [], overlap: null, legacy: false, how: [],
};

/** Why the forecast is the 28-day mean, as the reason abc-ml gives. */
const FALLBACK_WHY: Record<string, string> = {
  LOW_VOLUME: "Mặt hàng bán không thường xuyên, nên dự báo được tính từ mức bán gần đây (28 ngày).",
  FEW_CLEAN_DAYS: "Gần đây có nhiều ngày hết hàng hoặc nghỉ bán, nên dự báo được tính từ mức bán gần đây (28 ngày).",
  BACKTEST_WORSE: "Khi kiểm chứng trên các tuần trước, mức bán trung bình có sai số thấp hơn mô hình AI, nên dự báo được tính từ mức bán gần đây (28 ngày).",
  CALENDAR_UNSUPPORTED: "Kỳ dự báo nằm ngoài lịch ngày lễ mà hệ thống hỗ trợ, nên dự báo được tính từ mức bán gần đây (28 ngày).",
};

export const NO_FORECAST = "Chưa có dự báo để giải thích các yếu tố ảnh hưởng.";
export const NO_DETAILS = "Chưa có thông tin chi tiết về các yếu tố ảnh hưởng đến dự báo này.";
export const NOT_WHOLE = "Các mức ảnh hưởng ở đây không giải thích toàn bộ kết quả dự báo. Mô hình còn sử dụng lịch sử bán hàng và những thông tin chưa được tách riêng thành mức ảnh hưởng.";
export const APART = "Các tỷ lệ là mức ảnh hưởng ước tính riêng, không cộng trực tiếp.";
export const LEGACY_NOTE = "Kết quả này chưa lưu đầy đủ thông tin về phép đo.";
const HOW: Record<FactorKey, string> = {
  promotion: "Khuyến mãi: so với dự báo khi không giảm giá, trên 14 ngày đầu của kỳ dự báo.",
  price: "Đổi giá bán: so với dự báo khi giá bán không thay đổi, trên 14 ngày đầu của kỳ dự báo.",
  events: "Dịp lễ: so với dự báo khi bỏ thông tin về các dịp lễ trong và gần kỳ dự báo, trên 28 ngày.",
  closure: "Lịch nghỉ: so với dự báo khi cửa hàng mở cửa cả 28 ngày.",
};

/** What the adjustments did to the 28 days, from the adjustment tab's own totals; null when nothing is applied. */
export function adjustSummary(detail: ForecastDetail | null, unit: string): AdjustSummary | null {
  const overview = adjustOverview(detail, unit);
  if (!overview) return null;
  const level = overview.level.on;
  const shop = overview.shop.on;
  const totals = overview.totals;
  if (!totals) {
    // No days to total: only what is known to be applied.
    return level ? { pair: null, change: "Đang áp dụng Tự điều chỉnh mức bán.", source: null } : null;
  }
  if (totals.change === "Giữ nguyên dự báo gốc") return null;
  if (totals.change === "Tổng không đổi") return { pair: null, change: "Phân bổ lại dự báo theo ngày; tổng 28 ngày không đổi.", source: null };
  if (totals.change === "Thay đổi dưới 1%") return { pair: null, change: "Tổng dự báo 28 ngày thay đổi dưới 1%.", source: null };
  const amount = (value: number) => `${num(value)} ${unit}`;
  const source = level && shop ? "Đang áp dụng Tự điều chỉnh mức bán và yếu tố của cửa hàng."
    : level ? "Có Tự điều chỉnh mức bán." : shop ? "Có điều chỉnh theo yếu tố của cửa hàng." : null;
  return { pair: { model: amount(totals.model), served: amount(totals.served) }, change: `${totals.change} so với dự báo gốc`, source };
}

/** Block 2 as data for the view: see the module's comment. */
export function factorBlock(detail: ForecastDetail | null, unit = "cái"): FactorBlock {
  if (!detail || detail.status !== "OK" || !detail.asOf) return { ...NONE, note: NO_FORECAST };
  const details = detail.forecast.details;
  const byModel = methodName(detail).startsWith("Mô hình AI");
  const fallback = byModel ? null : FALLBACK_WHY[details?.selectionReason ?? ""] ?? "Dự báo hiện sử dụng mức bán trung bình 28 ngày gần nhất.";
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
  const measuredRow = (key: FactorKey, effect: number, days: number, from: string, to: string, facts: Facts): MeasuredRow => ({
    key, title: titleOf(key, events), context: contextOf(key, facts, events, closed), effect, days, from, to, significant: Math.abs(effect) >= SIGNIFICANT,
  });

  if (states) {
    for (const state of states) {
      const facts: Facts = { ...state, maxDiscount: state.maxDiscount14 };
      if (state.status === "MEASURED" && typeof state.effect === "number" && Number.isFinite(state.effect)) {
        // Events are measured for every model forecast; with none in the days and a small share there is nothing to name.
        if (state.key === "events" && !events.length && Math.abs(state.effect) < SIGNIFICANT) continue;
        measured.push(measuredRow(state.key, state.effect, state.days, state.from, state.to, facts));
        if (state.key === "promotion" && state.overlapDays) overlapDays = state.overlapDays;
      } else if (state.status === "NOT_MEASURED") {
        if (state.key === "events" && !events.length) continue;
        unmeasured.push({
          key: state.key, title: titleOf(state.key, events), context: contextOf(state.key, facts, events, closed),
          state: state.reason === "METHOD" ? "Cách tính này chưa có ước tính riêng" : "Chưa có ước tính riêng",
        });
      }
    }
    // A kind the service could not check (left out) but known to be in the days: unknown, as for an older result.
    const listed = new Set(states.map((state) => state.key));
    if (!listed.has("events") && events.length) unmeasured.push({ key: "events", title: titleOf("events", events), context: contextOf("events", {}, events, closed), state: "Kết quả đang xem chưa có ước tính riêng" });
    if (!listed.has("closure") && closed.length) unmeasured.push({ key: "closure", title: titleOf("closure", events), context: contextOf("closure", {}, events, closed), state: "Kết quả đang xem chưa có ước tính riêng" });
  } else {
    // Stored before the states were sent: the drivers are real measurements (3% and more, any size for a promotion); any other
    // factor of the days has no share in this result, which says nothing of whether it was measured.
    for (const driver of details.drivers ?? []) {
      const key = driver.key as FactorKey;
      if (!(key in MEASURE_DAYS) || !Number.isFinite(driver.effect)) continue;
      const days = MEASURE_DAYS[key];
      measured.push(measuredRow(key, driver.effect, days, first, addDays(first, days - 1), { ...driver, maxDiscount: undefined, maxDiscount28: driver.maxDiscount }));
      if (key === "promotion" && driver.overlapDays) overlapDays = driver.overlapDays;
    }
    const has = (key: FactorKey) => measured.some((row) => row.key === key);
    const state = byModel ? "Kết quả đang xem chưa có ước tính riêng" : "Cách tính này chưa có ước tính riêng";
    if (events.length && !has("events")) unmeasured.push({ key: "events", title: titleOf("events", events), context: contextOf("events", {}, events, closed), state });
    if (closed.length && !has("closure")) unmeasured.push({ key: "closure", title: titleOf("closure", events), context: contextOf("closure", {}, events, closed), state });
  }
  // The 14-day measures first, then the 28-day ones; within a period the larger share first. Never ranked across periods.
  measured.sort((a, b) => a.days - b.days || Math.abs(b.effect) - Math.abs(a.effect) || ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
  unmeasured.sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
  const significant = byModel ? measured.filter((row) => row.significant) : [];
  const small = measured.filter((row) => !row.significant);

  const status: string[] = [];
  const named = (row: UnmeasuredRow) => row.key === "events" && row.context ? `${row.title} (${row.context})` : row.title;
  if (byModel) {
    if (!significant.length) {
      if (small.length === 1) {
        const row = small[0];
        status.push(row.effect === 0 ? `${row.title}: không làm thay đổi tổng dự báo theo phép đo.` : `${row.title}: ảnh hưởng ước tính dưới 3% trong kỳ ${row.days} ngày.`);
      } else if (small.length > 1) {
        status.push("Các yếu tố đã đo chỉ làm dự báo thay đổi nhẹ (dưới 3% với từng yếu tố).");
      }
    }
    if (unmeasured.length === 1) {
      const row = unmeasured[0];
      status.push(`${named(row)}: ${row.state.charAt(0).toLowerCase()}${row.state.slice(1)}.`);
    } else if (unmeasured.length > 1) {
      const lead = measured.length ? `Còn ${unmeasured.length} yếu tố chưa có ước tính riêng` : `Chưa có ước tính riêng cho ${unmeasured.length} yếu tố`;
      status.push(`${lead}: ${unmeasured.map(named).join(", ")}.`);
    }
    if (!measured.length && !unmeasured.length) {
      // Only with every kind checked and none in the days; a result that does not say is not taken as "none".
      const checked = states && ORDER.every((key) => states.some((state) => state.key === key));
      status.push(checked
        ? "Không có yếu tố khuyến mãi, dịp lễ, đổi giá hoặc lịch nghỉ cần ước tính riêng trong kỳ này."
        : "Chưa có kết quả ước tính riêng cho các yếu tố của dự báo này.");
    }
  } else {
    // The 28-day mean measures nothing: name what is in the days, without a share.
    const present = [
      unmeasured.some((row) => row.key === "promotion") && "khuyến mãi",
      events.length && (events.length > 1 ? `các dịp lễ ${events.join(", ")}` : events[0]),
      unmeasured.some((row) => row.key === "closure") && `lịch nghỉ ${closed.join(", ")}`,
    ].filter((item): item is string => !!item);
    if (present.length) {
      const what = present.length === 1 && events.length === 1 && present[0] === events[0] ? "dịp này" : present.length === 1 && events.length > 1 ? "các dịp này" : present.length === 1 ? "yếu tố này" : "các yếu tố này";
      status.push(`Kỳ dự báo có ${present.join(", ")}. Cách tính hiện tại chưa có ước tính riêng về ảnh hưởng của ${what}.`);
    }
  }
  const overlap = overlapDays > 0 ? `Có ${overlapDays} ngày khuyến mãi trùng dịp lễ. Hệ thống ước tính và phân chia phần ảnh hưởng của hai yếu tố.` : null;
  const how: string[] = [];
  if (byModel && measured.length) {
    how.push("Mỗi tỷ lệ là mức thay đổi của dự báo khi có yếu tố, so với dự báo được tính lại khi bỏ yếu tố đó ra:");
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
