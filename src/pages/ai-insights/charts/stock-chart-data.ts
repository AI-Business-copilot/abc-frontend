import type { StockProjection, StockProjectionResult } from "@/api/ai-insights";
import { shopToday } from "../hide-utils";
import { addDays } from "./chart-utils";
import type { Milestone } from "./milestones";

export type StockMarker = { key: string; label: string; tone: "bad" | "good" | "info" };
export type StockRow = {
  /** Unique label of the point on the axis: "Hiện tại" for the stock now, then dd/mm. */
  label: string;
  /** Date of the point; the first point is today. */
  day: string;
  stock: number;
  withOrder: number | null;
  /** Sales expected that day; null for the point showing the stock now. */
  demand: number | null;
  /** The goods an order brings that day, said in full for the tooltip ("Dự kiến nhận 8 cái · đơn PO-1"). */
  arrivals: string[];
  /** Units taken out that day as their lot reaches its handling mark; null for none (or an older server). */
  writeOff: number | null;
  /** The stock at the start of the day (the day before's end, before anything arrives), without and with the order tried. */
  startOfDay: number | null;
  startWithOrder: number | null;
  /** The units arriving that day, without and with the order tried (that order lands on its own day). */
  received: number;
  receivedWithOrder: number | null;
  /** On the first point only: what it stands for, "Hôm nay" or "Ngày bắt đầu dd/mm" (a projection counted from another day). */
  origin?: string;
};
export interface StockChartModel {
  rows: StockRow[];
  markers: StockMarker[];
  /** Labels of the first and last point of the days without stock; null when stock lasts. */
  shortage: { from: string; to: string; days: number } | null;
  /** Later days without stock that the orders on the way leave uncovered (avoidable by ordering more). */
  laterShortages: Array<{ from: string; to: string }>;
  safetyStock: number | null;
  withOrderQty: number | null;
  /**
   * When the order of the line is placed: "hôm nay" for a projection counted from today, "ngày dd/mm" for one counted from
   * another day (never today's date put in its place), null without a first day.
   */
  orderWhen: string | null;
  /** The day (yyyy-mm-dd) the suggested order would arrive if placed today; from then the assumed stock applies. */
  withOrderFrom: string | null;
  stockoutDate: string | null;
  /** The dates that matter, in order, as short sentences (also what a screen reader hears). */
  keyDates: string[];
  /** The same dates as cards above the chart, with the stock then and what to do by when. */
  milestones: Milestone[];
  notes: string[];
}

export const NOW_LABEL = "Hôm nay";
/** The first point of a projection counted from another day: its own date, never said as today. */
export const originLabel = (start: string, today: string) => (start === today ? NOW_LABEL : `Ngày bắt đầu ${shortDay(start)}`);

/** "hôm nay" when the projection starts today, "ngày dd/mm" otherwise; null without a first day. */
export const orderWhenOf = (start: string | null | undefined, today: string) => (!start ? null : start === today ? "hôm nay" : `ngày ${shortDay(start)}`);

/** The line with the order: "Tồn kho có thể bán nếu đặt thêm 12 chai hôm nay" / "… ngày 28/12" / "… theo phương án đặt thêm 12 chai". */
export function orderLineLabel(qty: string, when: string | null): string {
  return when ? `Tồn kho có thể bán nếu đặt thêm ${qty} ${when}` : `Tồn kho có thể bán theo phương án đặt thêm ${qty}`;
}
/** Said where the projected stock drops for a lot reaching its handling mark within the projected days (an explanation, not a warning). */
export const MARK_NOTE = "Tồn kho dự kiến đã tính đến lượng hàng không còn được bán khi đến mốc xử lý.";

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
/** What the walk counts as sold that day: start + arrivals − taken out − end (below the demand when stock runs short). */
export function soldOn(start: number, received: number, writeOff: number, end: number): number {
  return Math.max(0, Math.round((start + received - writeOff - end) * 10) / 10);
}

export const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** A per-day forecast that is flat inside each of the ranges 1–7, 8–14 and 15–28 is a range average, not a day-by-day forecast. */
function isRangeAverage(demand: number[]) {
  if (demand.length < 28) return false;
  const flat = (from: number, to: number) => demand.slice(from, to).every((value) => value === demand[from]);
  return flat(0, 7) && flat(7, 14) && flat(14, 28);
}

/**
 * Turns the projection of a stock-risk alert into what the chart draws: the stock now, then each day's stock at its end,
 * the days without stock, and the dates of the stockout, of each order and of a restock if an order were placed today.
 * The stock now comes from the live supply because the projection only holds the end of each day.
 */
/**
 * `estimated`: codes of the orders with no delivery date recorded (their day is the system's estimate), so one past that
 * estimate is not called late.
 */
export function buildStockChart(result: StockProjectionResult | null | undefined, currentStock: number | null, unit = "cái", today = shopToday(), estimated: ReadonlySet<string> = new Set()): StockChartModel | null {
  const sent: StockProjection | null | undefined = result?.projection;
  if (!result || !sent || !result.startDate || sent.stock.length === 0) return null;
  // The lines of one order landing the same day are one delivery: one mark, one card, their quantities added.
  const landing = new Map<string, StockProjection["arrivals"][number]>();
  for (const arrival of sent.arrivals) {
    const key = `${arrival.poCode}|${arrival.offset}`;
    const seen = landing.get(key);
    landing.set(key, seen ? { ...seen, qty: seen.qty + arrival.qty, overdue: seen.overdue || arrival.overdue } : arrival);
  }
  const projection: StockProjection = { ...sent, arrivals: [...landing.values()] };
  const start = result.startDate;
  // The walk starts from what can be sold now (the server's own start; the stock given, or worked back, from an older one).
  const first = projection.sellableStart ?? currentStock ?? projection.stock[0] + (projection.demand[0] ?? 0);
  const dayOf = (offset: number) => addDays(start, offset);
  const labelOf = (offset: number) => shortDay(dayOf(offset));
  const last = projection.stock.length - 1;
  const inRange = (offset: number) => offset >= 0 && offset <= last;
  const orderWhen = orderWhenOf(start, today);
  const ifOrdered = orderWhen ? `nếu đặt ${orderWhen}` : "theo phương án đặt thêm";

  const isToday = start === today;
  const origin = originLabel(start, today);
  const rows: StockRow[] = [{ label: origin, origin, day: start, stock: Math.max(0, first), withOrder: projection.withOrder ? Math.max(0, first) : null, demand: null, arrivals: [], writeOff: null, startOfDay: null, startWithOrder: null, received: 0, receivedWithOrder: null }];
  const withOrder = projection.withOrder;
  projection.stock.forEach((stock, offset) => {
    const arriving = projection.arrivals.filter((arrival) => arrival.offset === offset);
    const came = arriving.reduce((sum, arrival) => sum + arrival.qty, 0);
    const before = offset === 0 ? Math.max(0, first) : projection.stock[offset - 1];
    const beforeWithOrder = !withOrder ? null : offset === 0 ? Math.max(0, first) : withOrder.stock[offset - 1];
    const writeOff = projection.writeOff?.[offset] ?? 0;
    rows.push({
      label: labelOf(offset), day: dayOf(offset), stock,
      withOrder: withOrder?.stock[offset] ?? null,
      demand: projection.demand[offset] ?? null,
      arrivals: arriving.map((arrival) => `Dự kiến nhận ${fmt(arrival.qty)} ${unit} · đơn ${arrival.poCode}`),
      writeOff: writeOff > 0 ? writeOff : null,
      startOfDay: before,
      startWithOrder: beforeWithOrder,
      received: came,
      receivedWithOrder: !withOrder ? null : came + (withOrder.arrivalOffset === offset ? withOrder.qty : 0),
    });
  });

  const markers: StockMarker[] = [];
  const out = projection.stockoutOffset;
  const rescue = out === null ? undefined : projection.arrivals.find((arrival) => arrival.offset > out);
  const restockOffset = out === null ? null : rescue ? rescue.offset : projection.leadTimeDays;
  const keyDates: string[] = [isToday ? `Hôm nay còn ${fmt(first)} ${unit} có thể bán.` : `Tồn kho có thể bán tại ngày bắt đầu ${shortDay(start)}: ${fmt(first)} ${unit}.`];
  // How the day of an order is counted: past the agreed day, past the system's estimate, or the estimate itself.
  type Said = { due: string; estimate: string; guess: string; none: string };
  const sayDay = (arrival: { poCode: string; overdue: boolean }, said: Said) => {
    const guess = estimated.has(arrival.poCode);
    return arrival.overdue ? (guess ? said.estimate : said.due) : guess ? said.guess : said.none;
  };

  if (out !== null) {
    if (inRange(out)) markers.push({ key: labelOf(out), label: `Dự kiến hết hàng ${labelOf(out)}`, tone: "bad" });
    keyDates.push(out === 0 ? (isToday ? "Có thể hết hàng ngay hôm nay." : `Có thể hết hàng ngay ngày bắt đầu ${shortDay(start)}.`) : `Dự kiến hết hàng ngày ${shortDay(dayOf(out))}.`);
  } else {
    keyDates.push(`Tồn đủ bán ít nhất ${projection.stock.length} ngày tới, còn khoảng ${fmt(projection.stock[last])} ${unit} vào ngày ${labelOf(last)}.`);
  }
  for (const arrival of projection.arrivals) {
    // The order code is long: it is in the tooltip of the day, not on the chart.
    if (inRange(arrival.offset)) markers.push({ key: labelOf(arrival.offset), label: `Dự kiến nhận ${fmt(arrival.qty)} ${unit} từ đơn đã đặt${sayDay(arrival, { due: " (quá ngày giao)", estimate: " (đã qua ngày ước tính)", guess: "", none: "" })}`, tone: "good" });
    const why = sayDay(arrival, { due: " (đã quá ngày giao, ngày về được tạm tính)", estimate: " (chưa ghi nhận ngày giao, đã qua ngày nhận ước tính; ngày về được tạm tính)", guess: " (ngày nhận ước tính)", none: "" });
    keyDates.push(`${arrival.poCode}: ${fmt(arrival.qty)} ${unit} về ngày ${shortDay(dayOf(arrival.offset))}${why}.`);
  }
  // With no order that could still save the product, show when goods would come if one were placed today.
  if (!rescue && (out !== null || projection.withOrder)) {
    const offset = projection.withOrder?.arrivalOffset ?? projection.leadTimeDays;
    if (inRange(offset)) markers.push({ key: labelOf(offset), label: `Dự kiến hàng về ${labelOf(offset)} (${ifOrdered})`, tone: "info" });
    const ifCap = ifOrdered[0].toUpperCase() + ifOrdered.slice(1);
    keyDates.push(inRange(offset) ? `${ifCap}, hàng về khoảng ngày ${shortDay(dayOf(offset))} (ước tính).` : `${ifCap}, hàng về sau ngày thứ ${projection.stock.length}.`);
  }

  let shortage: StockChartModel["shortage"] = null;
  if (out !== null && restockOffset !== null && restockOffset > out) {
    const toOffset = Math.min(last, restockOffset - 1);
    shortage = { from: labelOf(out), to: labelOf(toOffset), days: restockOffset - out };
    keyDates.push(`Có thể thiếu hàng khoảng ${shortage.days} ngày.`);
  }
  // With orders on the way, a run after the one they rescue is what they do not cover.
  const laterShortages = projection.arrivals.length
    ? (projection.shortage?.periods ?? []).filter((period) => restockOffset === null || period.fromOffset >= restockOffset).filter((period) => inRange(period.fromOffset))
      .map((period) => ({ from: labelOf(period.fromOffset), to: labelOf(Math.min(last, period.toOffset)) }))
    : [];
  if (laterShortages.length) keyDates.push(`Nếu không đặt thêm, có thể thiếu hàng tiếp từ ngày ${laterShortages[0].from}.`);

  // The last day an order can still be placed for the goods to arrive before the stock runs out; only when no order is on its way.
  const orderByOffset = out !== null && !rescue ? out - projection.leadTimeDays : null;
  const milestones: Milestone[] = [
    { key: "now", day: start, title: isToday ? "Hôm nay" : "Ngày bắt đầu", value: `Còn ${fmt(Math.max(0, first))} ${unit}`, note: orderByOffset !== null && orderByOffset <= 0 ? "Nên đặt hàng ngay" : undefined, tone: "now" },
  ];
  if (orderByOffset !== null && orderByOffset > 0 && inRange(orderByOffset)) {
    milestones.push({ key: "order-by", day: dayOf(orderByOffset), title: "Hạn đặt hàng", note: "để hàng về kịp trước khi hết hàng", tone: "info" });
  }
  if (out !== null && out > 0 && inRange(out)) {
    milestones.push({ key: "stockout", day: dayOf(out), title: "Dự kiến hết hàng", value: `Sau ${out} ngày`, note: shortage ? `thiếu hàng khoảng ${shortage.days} ngày` : undefined, tone: "bad" });
  } else if (out === 0) {
    milestones[0] = { ...milestones[0], value: `Còn ${fmt(Math.max(0, first))} ${unit} · hết hàng`, note: shortage ? `thiếu hàng khoảng ${shortage.days} ngày` : milestones[0].note, tone: "bad" };
  }
  for (const arrival of projection.arrivals) {
    if (!inRange(arrival.offset)) continue;
    milestones.push({ key: `arrival-${arrival.poCode}`, day: dayOf(arrival.offset), title: "Hàng đang về", value: `${fmt(arrival.qty)} ${unit}`, note: sayDay(arrival, { due: "đơn đã quá ngày giao", estimate: "đã qua ngày nhận ước tính", guess: "ngày nhận ước tính", none: "theo đơn đã đặt" }), hint: `Đơn ${arrival.poCode}`, tone: "good" });
  }
  if (!rescue && (out !== null || projection.withOrder)) {
    const offset = projection.withOrder?.arrivalOffset ?? projection.leadTimeDays;
    if (inRange(offset)) milestones.push({ key: "estimate", day: dayOf(offset), title: "Dự kiến hàng về", note: ifOrdered, tone: "info" });
  }
  milestones.sort((a, b) => (a.day === b.day ? (a.key === "now" ? -1 : b.key === "now" ? 1 : 0) : a.day.localeCompare(b.day)));

  const notes: string[] = [];
  if ((projection.writeOff ?? []).some((units) => units > 0)) notes.push(MARK_NOTE);
  if (projection.basis === "AVERAGE") notes.push("Chưa có dự báo cho mặt hàng này nên tính theo mức bán trung bình 30 ngày gần nhất.");
  else if (isRangeAverage(projection.demand)) notes.push("Dự báo theo từng đoạn ngày (1–7, 8–14, 15–28), không phải dự báo từng ngày, nên đường tồn thẳng hơn thực tế.");

  return {
    rows, markers, shortage, laterShortages,
    safetyStock: projection.safetyStock,
    withOrderQty: projection.withOrder?.qty ?? null,
    orderWhen,
    withOrderFrom: projection.withOrder ? dayOf(projection.withOrder.arrivalOffset) : null,
    stockoutDate: out === null || !inRange(out) ? null : dayOf(out),
    keyDates, milestones, notes,
  };
}
