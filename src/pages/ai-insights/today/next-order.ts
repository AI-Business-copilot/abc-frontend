import type { StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";

/**
 * When the next order is due, worked out from the stock the shelf is expected to hold, not by adding the ordering cycle:
 * the goods actually ordered (rounded up to the supplier's minimum and multiple) or actually received can last longer or
 * shorter than one cycle. The next delivery has to land by the first day the stock falls under the reserve, and so has
 * to be ordered one delivery time before that. The stock is read again on every view, so the dates follow an early,
 * late or short delivery by themselves.
 */
export interface NextOrder {
  /** The day the goods being counted on land (yyyy-mm-dd); today or earlier once they are in. */
  landing: string;
  /** The day the next order should be placed; null when the stock stays above the reserve past the projected days. */
  orderOn: string | null;
  /** The day the next delivery has to land by; null like `orderOn`. */
  arriveBy: string | null;
  /** The last projected day, for "past dd/mm" when the dates are beyond it. */
  horizon: string;
  /** Days from landing to `arriveBy`: how long this delivery keeps the shelf above the reserve. */
  coverDays: number | null;
  /** The next order is already due today (or overdue). */
  now: boolean;
  /** Delivery time used, in days. */
  leadTime: number;
}

/** Below this the stock is taken as having reached the reserve. */
const EPS = 1e-6;

/** The next order after goods landing on day `landingOffset` of `series` (stock at the end of each day from `start`). */
export function nextOrderAfter(series: readonly number[], landingOffset: number, safety: number, leadTime: number, start: string): NextOrder | null {
  const from = Math.max(0, landingOffset);
  if (series.length === 0 || from >= series.length) return null;
  const horizon = addDays(start, series.length - 1);
  const landing = addDays(start, landingOffset);
  let under: number | null = null;
  for (let day = from; day < series.length; day++) if (series[day] < safety - EPS) { under = day; break; }
  if (under === null) return { landing, orderOn: null, arriveBy: null, horizon, coverDays: null, now: false, leadTime };
  const order = under - leadTime;
  return {
    landing,
    orderOn: addDays(start, Math.max(0, order)),
    arriveBy: addDays(start, under),
    horizon,
    coverDays: under - landingOffset,
    now: order <= 0,
    leadTime,
  };
}

const num = (record: Record<string, unknown> | undefined, key: string) => {
  const value = record?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

/** The reserve and the delivery time the screens count with. */
function inputs(result: StockProjectionResult, supply: SupplyView) {
  const projection = result.projection!;
  const safety = projection.safetyStock ?? num(supply.suggestion?.calculation, "safetyStock") ?? 0;
  const leadTime = supply.suggestion?.leadTimeDays ?? projection.leadTimeDays;
  return { safety, leadTime };
}

/**
 * The stock day by day if `qty` were ordered today and landed after the delivery time: the server's line for the suggested
 * quantity, or the same walk redone here for another one (what is on the way arrives on its day, sales the shelf cannot
 * meet are lost). Null without a suggestion or a projection.
 */
export function stockWithOrder(result: StockProjectionResult | null | undefined, supply: SupplyView | null, qty: number): { series: number[]; landing: number } | null {
  const projection = result?.projection;
  const suggestion = supply?.suggestion;
  if (!result?.startDate || !projection || !supply || !suggestion || suggestion.qty <= 0) return null;
  const withOrder = projection.withOrder;
  const landing = withOrder?.arrivalOffset ?? Math.max(1, suggestion.leadTimeDays ?? projection.leadTimeDays);
  if (withOrder && qty === withOrder.qty) return { series: withOrder.stock, landing };
  const arrivals = [...projection.arrivals.map((arrival) => ({ offset: arrival.offset, qty: arrival.qty })), { offset: landing, qty: Math.max(0, qty) }];
  // The server's start and the lots it takes out at their handling mark: goods ordered now have no known date and sell
  // after the lots, so what is taken out is the same whatever the quantity (an older server sends neither).
  let level = Math.max(0, projection.sellableStart ?? supply.stockAvailable);
  const writeOff = projection.writeOff ?? [];
  const series = projection.demand.map((rate, day) => {
    for (const arrival of arrivals) if (arrival.offset === day) level += arrival.qty;
    level = Math.max(0, level - (writeOff[day] ?? 0));
    level = Math.max(0, level - rate);
    return level;
  });
  return { series, landing };
}

/**
 * The projection with its "if ordered today" line drawn for `qty` instead of the suggested quantity, for the chart.
 * `null`: the quantity typed is not a valid one, so no line of a new order is drawn at all (never the last valid one).
 */
export function withPlannedOrder(result: StockProjectionResult | null | undefined, supply: SupplyView | null, qty: number | null | undefined): StockProjectionResult | null | undefined {
  const projection = result?.projection;
  if (qty === null) return projection?.withOrder ? { ...result!, projection: { ...projection, withOrder: null } } : result;
  if (qty === undefined || !projection || projection.withOrder?.qty === qty) return result;
  const line = stockWithOrder(result, supply, qty);
  if (!line) return result;
  return { ...result!, projection: { ...projection, withOrder: { qty, arrivalOffset: line.landing, stock: line.series } } };
}

/** After ordering `qty` today (the suggested quantity unless the owner tries another); null without a suggestion or a projection. */
export function nextOrderIfOrdered(result: StockProjectionResult | null | undefined, supply: SupplyView | null, qty = supply?.suggestion?.qty ?? 0): NextOrder | null {
  const line = stockWithOrder(result, supply, qty);
  if (!line || !result?.startDate || !supply) return null;
  const { safety, leadTime } = inputs(result, supply);
  return nextOrderAfter(line.series, line.landing, safety, leadTime, result.startDate);
}

/**
 * With nothing more to order: after the last order on the way lands, or, with none, from the stock on the shelf now
 * (which already holds what came in lately). Null when there is neither an order on the way nor one received lately.
 */
export function nextOrderFromOrders(result: StockProjectionResult | null | undefined, supply: SupplyView | null): NextOrder | null {
  const projection = result?.projection;
  if (!result?.startDate || !projection || !supply) return null;
  const last = projection.arrivals.reduce<number | null>((max, arrival) => (max === null || arrival.offset > max ? arrival.offset : max), null);
  if (last === null && !(supply.recentOrders?.length)) return null;
  const { safety, leadTime } = inputs(result, supply);
  return nextOrderAfter(projection.stock, last ?? 0, safety, leadTime, result.startDate);
}
