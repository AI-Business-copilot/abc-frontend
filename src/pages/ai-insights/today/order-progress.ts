import type { IncomingOrder, OrderReceipt, RecentOrder, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { shortDate } from "./describe-finding";
import { qtyText } from "./stock-summary";

/**
 * "Tình hình nhập hàng": every order placed for the product, how much was asked for, how much came in, how much is still
 * to come and how long the stock lasts once it lands. What is still to order is "Kế hoạch nhập hàng" (order-plan.ts).
 */

export type OrderStatus = "WAITING" | "PARTIAL" | "OVERDUE" | "NO_DATE" | "DONE" | "CLOSED_SHORT";
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  WAITING: "Đang chờ hàng",
  PARTIAL: "Đã nhận một phần",
  OVERDUE: "Quá ngày giao",
  NO_DATE: "Chưa có ngày giao",
  DONE: "Đã nhận đủ",
  CLOSED_SHORT: "Đã đóng, nhận thiếu",
};

export type OrderRow = {
  poId: string;
  poCode: string;
  supplierName: string | null;
  status: OrderStatus;
  ordered: number;
  received: number;
  remaining: number;
  /** Share received, 0..1. */
  progress: number;
  /** Where the order stands: what is left and when it is expected, or how it ended. */
  when: string;
  /** What the owner should do about it, as checking an overdue order with the supplier. */
  advice: string | null;
  /** The day the rest is expected (the supplier's day, or the estimate without one); null for an order that is done. */
  arrival: string | null;
  orderDate: string | null;
  receipts: OrderReceipt[];
  /** Overdue after a partial delivery: the owner may stop waiting and close the rest short on the order page. */
  closeHint: boolean;
  /** "Tình hình sau khi nhận hàng": how long the stock lasts once it lands, and the day the system assumes when it has to. */
  after: string[];
};

/** One row of the plan: a day, what happens (`text`), the order it belongs to (`sub`) and what it changes (`note`). */

export type OrderProgress = {
  /** Layer-1 line, e.g. "2 đơn đang chờ nhận · Còn **25 cái**"; null when there is no order to show at all. */
  lead: string | null;
  /** Orders still to come: overdue first, then by the day they are expected. */
  open: OrderRow[];
  /** Orders received in full or closed short lately, kept apart from the ones still to come. */
  done: OrderRow[];
  /** The folded line of the done orders, e.g. "2 đơn · Đã nhận 20 cái". */
  doneSummary: string | null;
  /** "Kế hoạch nhập hàng": what to order, today and next time. */
};

const partlyIn = (order: IncomingOrder) => (order.receivedQty ?? 0) > 0 || Boolean(order.partlyReceived);

/** The first order past its date with part of the goods already in: the one to close short if the rest never comes. */
export const closeShortOrder = (supply: SupplyView | null | undefined): IncomingOrder | null =>
  supply?.incoming.find((order) => order.overdue && partlyIn(order)) ?? null;

const statusOf = (order: IncomingOrder): OrderStatus =>
  order.overdue ? "OVERDUE" : order.estimatedArrival ? "NO_DATE" : (order.receivedQty ?? 0) > 0 || order.partlyReceived ? "PARTIAL" : "WAITING";

export const OVERDUE_ASSUMPTION = "Khi tính lượng tồn kho dự kiến, hệ thống tạm giả định đơn này có thể về sớm nhất vào ngày mai. Nhà cung cấp chưa xác nhận ngày nhận hàng này.";

/**
 * How long the stock lasts once this order lands, read from the projected stock of that day, so other orders landing the
 * same day are in it too (and named).
 */
function afterLanding(order: IncomingOrder, result: StockProjectionResult | null | undefined): string[] {
  const lines: string[] = [];
  const projection = result?.projection ?? null;
  const start = result?.startDate ?? null;
  const arrivals = projection ? [...projection.arrivals].sort((a, b) => a.offset - b.offset) : [];
  const arrival = arrivals.find((entry) => entry.poCode === order.poCode);
  if (projection && start && arrival) {
    const next = arrivals.find((entry) => entry.offset > arrival.offset)?.offset ?? null;
    const cover = coverAfter(projection.stock, arrival.offset, next, start);
    if (cover) lines.push(cover);
    const sameDay = arrivals.filter((entry) => entry.offset === arrival.offset && entry.poCode !== order.poCode).map((entry) => entry.poCode);
    // Only the orders the projection counted on that day.
    if (cover && sameDay.length) lines.push(`Dự kiến trên đã tính cả hàng từ ${sameDay.length > 1 ? `${sameDay.length} đơn khác` : `đơn ${sameDay[0]}`} dự kiến nhận cùng ngày.`);
  }
  if (order.overdue) lines.push(OVERDUE_ASSUMPTION);
  return lines;
}

function openRow(order: IncomingOrder, unit: string, result?: StockProjectionResult | null): OrderRow {
  const received = Math.max(0, order.receivedQty ?? 0);
  const ordered = Math.max(order.orderedQty ?? order.qty + received, received);
  const status = statusOf(order);
  const date = shortDate(order.arrivalDate);
  const left = `**${qtyText(order.qty, unit)}**`;
  const when = status === "OVERDUE" ? `Còn ${left} chưa nhận, đã quá ngày hẹn ${date}.`
    : status === "NO_DATE" ? `Còn ${left} chưa nhận. Hệ thống ước tính ngày nhận khoảng **${date}**.`
      : status === "PARTIAL" ? `Dự kiến nhận ${left} còn lại ngày **${date}**.`
        : `Dự kiến nhận ${left} ngày **${date}**.`;
  return {
    poId: order.poId, poCode: order.poCode, supplierName: order.supplierName ?? null, status,
    ordered, received, remaining: order.qty, progress: ordered > 0 ? received / ordered : 0, when,
    advice: status === "OVERDUE" ? "Nên xác nhận lại thời gian giao với nhà cung cấp." : null,
    arrival: order.arrivalDate.slice(0, 10),
    orderDate: order.orderDate ?? null, receipts: order.receipts ?? [],
    closeHint: status === "OVERDUE" && partlyIn(order),
    after: afterLanding(order, result),
  };
}

function doneRow(order: RecentOrder, unit: string): OrderRow {
  const last = order.receipts.at(-1)?.date ?? null;
  const short = order.status === "CLOSED_SHORT" && order.receivedQty < order.orderedQty;
  return {
    poId: order.poId, poCode: order.poCode, supplierName: order.supplierName, status: short ? "CLOSED_SHORT" : "DONE",
    ordered: order.orderedQty, received: order.receivedQty, remaining: 0,
    progress: order.orderedQty > 0 ? Math.min(1, order.receivedQty / order.orderedQty) : 1,
    when: short
      ? `Đã đóng đơn. **${qtyText(order.orderedQty - order.receivedQty, unit)}** còn thiếu sẽ không được giao.`
      : `Đã nhận đủ${last ? ` ngày **${shortDate(last)}**` : ""}.`,
    advice: null, arrival: null,
    orderDate: order.orderDate, receipts: order.receipts, closeHint: false, after: [],
  };
}

/**
 * After goods land on day `from`, said as the sentence of "Tình hình sau khi nhận hàng": enough until the next delivery,
 * the day it runs out again, enough past the projected days, or still short that very day.
 */
function coverAfter(stock: readonly number[], from: number, next: number | null, start: string): string | null {
  const cover = coverOf(stock, from, next, start);
  if (!cover) return null;
  return cover.kind === "next" ? "Sau khi nhận hàng, dự kiến đủ bán đến đợt hàng tiếp theo."
    // Past the projected days nothing is known: the last day projected is named, not a number of days from the delivery.
    : cover.kind === "beyond" ? `Sau khi nhận hàng, dự kiến đủ bán đến hết ngày **${shortDate(addDays(start, stock.length - 1))}** (hết kỳ dự báo).`
      : cover.kind === "same" ? "Lượng hàng nhận thêm vẫn chưa đủ đáp ứng nhu cầu bán trong ngày."
        : `Sau khi nhận hàng, dự kiến hết hàng ngày **${cover.date}** nếu không nhập thêm.`;
}

/**
 * How long the shelf stays stocked after goods land on day `from`: until the next delivery, until the day it runs out
 * again ("hết hàng", kept apart from the day it falls under the reserve that dates the next order), or past the projected weeks.
 */
function coverOf(stock: readonly number[], from: number, next: number | null, start: string): { kind: "next" | "beyond" | "same" | "out"; date?: string } | null {
  if (from < 0 || from >= stock.length) return null;
  let empty: number | null = null;
  for (let day = from; day < stock.length; day++) if (stock[day] <= 1e-6) { empty = day; break; }
  if (next !== null && (empty === null || next <= empty)) return { kind: "next" };
  if (empty === null) return { kind: "beyond" };
  return empty === from ? { kind: "same" } : { kind: "out", date: shortDate(addDays(start, empty)) };
}

/**
 * The orders placed for the product: the ones still to come, the ones done lately, and the line above them.
 */
export function orderProgress(supply: SupplyView, unit = "cái", result?: StockProjectionResult | null): OrderProgress {
  const q = (value: number) => qtyText(value, unit);
  const open = supply.incoming.map((order) => openRow(order, unit, result))
    .sort((a, b) => Number(b.status === "OVERDUE") - Number(a.status === "OVERDUE") || (a.arrival ?? "").localeCompare(b.arrival ?? ""));
  const done = (supply.recentOrders ?? []).map((order) => doneRow(order, unit));

  let lead: string | null = null;
  if (open.length) {
    const remaining = open.reduce((sum, row) => sum + row.remaining, 0);
    const overdue = open.filter((row) => row.status === "OVERDUE").length;
    lead = `${open.length} đơn đang chờ nhận · Còn **${q(remaining)}**${overdue ? `, trong đó ${overdue} đơn quá ngày giao.` : ""}`;
  } else if (done.length) lead = "Không có đơn đang chờ nhận.";
  const doneSummary = done.length ? `${done.length} đơn · Đã nhận ${q(done.reduce((sum, row) => sum + row.received, 0))}` : null;

  return { lead, open, done, doneSummary };
}

/** The card's one line about the orders; null when nothing is on the way. */
export function orderProgressLine(supply: SupplyView | null | undefined, unit = "cái"): string | null {
  if (!supply || !supply.incoming.length) return null;
  const rows = supply.incoming.map((order) => openRow(order, unit));
  const ordered = rows.reduce((sum, row) => sum + row.ordered, 0);
  const received = rows.reduce((sum, row) => sum + row.received, 0);
  const remaining = rows.reduce((sum, row) => sum + row.remaining, 0);
  return received > 0
    ? `Nhập hàng: đã nhận ${received.toLocaleString("vi-VN")}/${qtyText(ordered, unit)}, còn ${qtyText(remaining, unit)} chờ về`
    : `Nhập hàng: ${qtyText(remaining, unit)} đang chờ về`;
}
