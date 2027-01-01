import type { StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { readDay } from "../supply/supply-text";
import { shopToday } from "../hide-utils";
import { amountOf } from "./quantity-breakdown";

/**
 * "Kế hoạch nhập hàng": the quantity tried, its cost and the order rules it breaks, and the day the plan is counted from.
 * What the quantity leads to (the next order, the empty day, the comparison) is read in plan-schedule.ts.
 */

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const EPS = 1e-6;
const num = (details: Record<string, unknown> | undefined, key: string) => {
  const value = details?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

type Suggestion = NonNullable<SupplyView["suggestion"]>;

/** "Đặt tối thiểu 10 cái · Bội số đặt hàng 5 cái": only the rules above 1. */
export function orderTerms(suggestion: Suggestion, unit = "cái"): string | null {
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const min = suggestion.minOrderQty;
  const multiple = suggestion.orderMultiple;
  const terms = [min !== null && min > 1 ? `Đặt tối thiểu ${q(min)}` : null, multiple !== null && multiple > 1 ? `Bội số đặt hàng ${q(multiple)}` : null].filter(Boolean);
  return terms.length ? terms.join(" · ") : null;
}

export const TERMS_ONLY = "Chỉ để tham khảo, chưa phù hợp quy cách đặt hàng.";

/** What is wrong with a valid quantity: the order rules (said together when both fail), then the gap it leaves. */
export function planWarnings(supply: SupplyView, qty: number, unit = "cái"): string[] {
  const suggestion = supply.suggestion;
  if (!suggestion) return [];
  const warnings: string[] = [];
  const min = suggestion.minOrderQty;
  const multiple = suggestion.orderMultiple;
  const short = min !== null && min > 1 && qty < min;
  const off = multiple !== null && multiple > 1 && qty % multiple !== 0;
  if (short && off) warnings.push(`Số lượng này chưa đáp ứng mức đặt tối thiểu ${fmt(min!)} và bội số ${fmt(multiple!)} ${unit}.`);
  else if (short) warnings.push(`Số lượng này thấp hơn mức đặt tối thiểu ${fmt(min!)} ${unit}.`);
  else if (off) warnings.push(`Số lượng đặt chưa đúng bội số ${fmt(multiple!)} ${unit}.`);
  if (short || off) warnings.push(TERMS_ONLY);
  // The gap is stored to a decimal: only below anything it could have been is the quantity surely short of it.
  const raw = num(suggestion.calculation, "rawNeed");
  if (raw !== null && qty < raw - 0.05) {
    // Said as "Vì sao đề xuất nhập X?" says the gap: "khoảng 2,3 cái", or "dưới 0,1 cái" for one rounded to 0.
    const need = amountOf(raw, unit);
    warnings.push(`Số lượng này thấp hơn lượng cần bổ sung để đáp ứng nhu cầu và duy trì dự phòng (${need.prefix.toLocaleLowerCase("vi-VN")} ${need.value} ${need.unit}).`);
  }
  return warnings;
}

export type PlanCost =
  | { kind: "amount"; amount: number; diff: number | null }
  | { kind: "hidden" | "noPrice" | "unknown" };

/**
 * The cost of the quantity: the server's amount for the suggested one, the quantity times the same unit cost for another.
 * Null is a price this person may not see; 0 is a price not set, never "free".
 */
export function planCost(suggestion: Suggestion, qty: number): PlanCost {
  if (suggestion.amount === null) return { kind: "hidden" };
  if (suggestion.amount === 0 || suggestion.unitCost === 0) return { kind: "noPrice" };
  if (qty === suggestion.qty) return { kind: "amount", amount: suggestion.amount, diff: null };
  if (suggestion.unitCost === null) return { kind: "unknown" };
  const amount = Math.round(qty * suggestion.unitCost);
  return { kind: "amount", amount, diff: amount - suggestion.amount };
}

/** The day the plan is counted from, and whether it can be read as today's. */
export type PlanDay = {
  /** The first day of the projected stock (its day 0); null without one. */
  origin: string | null;
  isToday: boolean;
  /** Counted from a day before today: to be read again before ordering. */
  stale: boolean;
  /** The suggestion and the projected stock were read on different days: not put together as one plan. */
  mismatch: { suggestion: string; projection: string } | null;
};

export function planDay(result: StockProjectionResult | null | undefined, supply: SupplyView, today = shopToday()): PlanDay {
  const origin = result?.startDate ?? null;
  const read = readDay(supply);
  return {
    origin,
    isToday: origin !== null && origin === today,
    stale: origin !== null && origin < today,
    mismatch: origin && read && origin !== read ? { suggestion: read, projection: origin } : null,
  };
}

export const STALE_PLAN = "Cần tính lại theo ngày hiện tại trước khi quyết định đặt.";

/**
 * A shortage before the goods land, the same whatever the quantity. Read from the server's own count for ordering today,
 * the one "Vì sao cần nhập hàng?" says; only without it, from the projected line by the server's rule: a day short is one
 * whose demand the stock cannot meet, not one that merely ends on an empty shelf after selling all it had.
 */
export function shortBeforeLanding(result: StockProjectionResult | null | undefined, supply: SupplyView, landing: number): boolean {
  const counted = supply.shortage?.ifOrdered;
  if (counted) return counted.periods.some((run) => run.fromOffset < landing);
  const projection = result?.projection;
  if (!projection) return false;
  const SHORT = 0.05;
  let level = Math.max(0, projection.sellableStart ?? supply.stockAvailable);
  for (let day = 0; day < Math.min(landing, projection.stock.length); day++) {
    const end = projection.stock[day];
    const received = projection.arrivals.filter((arrival) => arrival.offset === day).reduce((sum, arrival) => sum + arrival.qty, 0);
    const sold = Math.max(0, level + received - (projection.writeOff?.[day] ?? 0) - end);
    if (end <= SHORT && (projection.demand[day] ?? 0) - sold > SHORT) return true;
    level = end;
  }
  return false;
}

/**
 * The first day from the landing on with nothing left at its end while there is still demand: the day the shelf runs
 * empty if nothing more is ordered after this order (the orders already in the line still count). Null without one.
 */
export function stockoutAfter(series: readonly number[], demand: readonly number[], landing: number): number | null {
  for (let day = Math.max(0, landing); day < series.length; day++) if (series[day] <= EPS && (demand[day] ?? 0) > 0) return day;
  return null;
}

/** The suggested quantity's line is the server's only when the server drew it for that quantity. */
export const serverLineFor = (result: StockProjectionResult | null | undefined, qty: number) => result?.projection?.withOrder?.qty === qty;

export { MARK_NOTE } from "../charts/stock-chart-data";
export const takesOutAtMark = (result: StockProjectionResult | null | undefined) => (result?.projection?.writeOff ?? []).some((units) => units > 0);
