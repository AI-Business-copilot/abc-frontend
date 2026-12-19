import type { StockProjection, StockProjectionResult } from "@/api/ai-insights";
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

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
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
export function buildStockChart(result: StockProjectionResult | null | undefined, currentStock: number | null, unit = "cái"): StockChartModel | null {
  const projection: StockProjection | null | undefined = result?.projection;
  if (!result || !projection || !result.startDate || projection.stock.length === 0) return null;
  const start = result.startDate;
  const first = currentStock ?? projection.stock[0] + (projection.demand[0] ?? 0);
  const dayOf = (offset: number) => addDays(start, offset);
  const labelOf = (offset: number) => shortDay(dayOf(offset));
  const last = projection.stock.length - 1;
  const inRange = (offset: number) => offset >= 0 && offset <= last;

  const rows: StockRow[] = [{ label: NOW_LABEL, day: start, stock: Math.max(0, first), withOrder: projection.withOrder ? Math.max(0, first) : null, demand: null, arrivals: [] }];
  projection.stock.forEach((stock, offset) => {
    rows.push({
      label: labelOf(offset), day: dayOf(offset), stock,
      withOrder: projection.withOrder?.stock[offset] ?? null,
      demand: projection.demand[offset] ?? null,
      arrivals: projection.arrivals.filter((arrival) => arrival.offset === offset).map((arrival) => `Dự kiến nhận ${fmt(arrival.qty)} ${unit} · đơn ${arrival.poCode}`),
    });
  });

  const markers: StockMarker[] = [];
  const out = projection.stockoutOffset;
  const rescue = out === null ? undefined : projection.arrivals.find((arrival) => arrival.offset > out);
  const restockOffset = out === null ? null : rescue ? rescue.offset : projection.leadTimeDays;
  const keyDates: string[] = [`Hôm nay còn ${fmt(first)} ${unit}.`];

  if (out !== null) {
    if (inRange(out)) markers.push({ key: labelOf(out), label: `Dự kiến hết hàng ${labelOf(out)}`, tone: "bad" });
    keyDates.push(out === 0 ? "Có thể hết hàng ngay hôm nay." : `Dự kiến hết hàng ngày ${shortDay(dayOf(out))}.`);
  } else {
    keyDates.push(`Tồn đủ bán ít nhất ${projection.stock.length} ngày tới, còn khoảng ${fmt(projection.stock[last])} ${unit} vào ngày ${labelOf(last)}.`);
  }
  for (const arrival of projection.arrivals) {
    // The order code is long: it is in the tooltip of the day, not on the chart.
    if (inRange(arrival.offset)) markers.push({ key: labelOf(arrival.offset), label: `Dự kiến nhận ${fmt(arrival.qty)} ${unit} từ đơn đã đặt${arrival.overdue ? " (quá hẹn)" : ""}`, tone: "good" });
    keyDates.push(`${arrival.poCode}: ${fmt(arrival.qty)} ${unit} về ngày ${shortDay(dayOf(arrival.offset))}${arrival.overdue ? " (đã quá ngày giao, tạm tính ngày mai)" : ""}.`);
  }
  // With no order that could still save the product, show when goods would come if one were placed today.
  if (!rescue && (out !== null || projection.withOrder)) {
    const offset = projection.withOrder?.arrivalOffset ?? projection.leadTimeDays;
    if (inRange(offset)) markers.push({ key: labelOf(offset), label: `Dự kiến hàng về ${labelOf(offset)} (nếu đặt hôm nay)`, tone: "info" });
    keyDates.push(inRange(offset) ? `Nếu đặt hôm nay, hàng về khoảng ngày ${shortDay(dayOf(offset))} (ước tính).` : `Nếu đặt hôm nay, hàng về sau ngày thứ ${projection.stock.length}.`);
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
    { key: "now", day: start, title: "Hôm nay", value: `Còn ${fmt(Math.max(0, first))} ${unit}`, note: orderByOffset !== null && orderByOffset <= 0 ? "Nên đặt hàng ngay" : undefined, tone: "now" },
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
    milestones.push({ key: `arrival-${arrival.poCode}`, day: dayOf(arrival.offset), title: "Hàng đang về", value: `${fmt(arrival.qty)} ${unit}`, note: arrival.overdue ? "đơn đã quá ngày hẹn" : "theo đơn đã đặt", hint: `Đơn ${arrival.poCode}`, tone: "good" });
  }
  if (!rescue && (out !== null || projection.withOrder)) {
    const offset = projection.withOrder?.arrivalOffset ?? projection.leadTimeDays;
    if (inRange(offset)) milestones.push({ key: "estimate", day: dayOf(offset), title: "Dự kiến hàng về", note: "nếu đặt hôm nay", tone: "info" });
  }
  milestones.sort((a, b) => (a.day === b.day ? (a.key === "now" ? -1 : b.key === "now" ? 1 : 0) : a.day.localeCompare(b.day)));

  const notes: string[] = [];
  if (projection.basis === "AVERAGE") notes.push("Chưa có dự báo cho mặt hàng này nên tính theo mức bán trung bình 30 ngày gần nhất.");
  else if (isRangeAverage(projection.demand)) notes.push("Dự báo theo từng đoạn ngày (1–7, 8–14, 15–28), không phải dự báo từng ngày, nên đường tồn thẳng hơn thực tế.");

  return {
    rows, markers, shortage, laterShortages,
    safetyStock: projection.safetyStock,
    withOrderQty: projection.withOrder?.qty ?? null,
    withOrderFrom: projection.withOrder ? dayOf(projection.withOrder.arrivalOffset) : null,
    stockoutDate: out === null || !inRange(out) ? null : dayOf(out),
    keyDates, milestones, notes,
  };
}
