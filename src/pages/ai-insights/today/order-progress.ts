import type { IncomingOrder, OrderReceipt, RecentOrder, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { readDay } from "../supply/supply-text";
import { shortDate } from "./describe-finding";
import { firstOverdue, qtyText } from "./stock-summary";

/**
 * "Tình hình nhập hàng": the orders actually placed for the product (never one only being weighed, that is "Kế hoạch nhập
 * hàng"): what is still to come, what came in of what was ordered, and what kind of day each one is expected on — a
 * delivery day on the order, or only a day the system works out. What the stock does once they land is said once for all
 * of them, by the day the projected stock counts each delivery on.
 */

export type OrderStatus = "OVERDUE" | "PAST_ESTIMATE" | "NO_DATE" | "PARTIAL" | "WAITING" | "DONE" | "CLOSED_SHORT";
export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  OVERDUE: "Quá ngày giao",
  PAST_ESTIMATE: "Đã qua ngày ước tính",
  NO_DATE: "Chưa có ngày giao",
  PARTIAL: "Đã nhận một phần",
  WAITING: "Đang chờ hàng",
  DONE: "Đã nhận đủ",
  CLOSED_SHORT: "Đã đóng, nhận thiếu",
};

export const CLOSE_HINT = "Nếu nhà cung cấp xác nhận không giao phần còn lại, hãy xử lý phần giao thiếu tại đơn hàng để hệ thống tính lại nhu cầu nhập.";

/** One order still to come, as its card says it. */
export type OpenRow = {
  key: string;
  poId: string;
  poCode: string;
  supplierName: string | null;
  status: OrderStatus;
  /** The day it was placed (yyyy-mm-dd); null when the server does not send one. */
  orderDate: string | null;
  remaining: number;
  /** Null when the server sends no line progress (an older server): never worked out from what is left. */
  received: number | null;
  ordered: number | null;
  /** The day it is expected on (yyyy-mm-dd), to sort on; null without one. */
  arrival: string | null;
  /** The day cell: what kind of day it is, the day, and a word on where it comes from. */
  date: { label: string; value: string; note: string | null };
  /** What to do, when the action card above does not already say it for this order. */
  advice: string | null;
  /** Past its day with part of it in: the rest may have to be handled short on the order page. */
  closeHint: boolean;
  receipts: OrderReceipt[];
};

/** One order received in full or closed short lately. */
export type DoneRow = {
  key: string;
  poId: string;
  poCode: string;
  supplierName: string | null;
  status: "DONE" | "CLOSED_SHORT";
  orderDate: string | null;
  received: number;
  ordered: number;
  line: string;
  receipts: OrderReceipt[];
};

export type OrderProgress = {
  /** "1 đơn đang chờ nhận", "2 đơn đang chờ nhận · Còn chờ 23 cái"; null when there is no order to show at all. */
  lead: string | null;
  /** Under it, with several orders: what came in of what was ordered and the orders to look at. */
  sub: string | null;
  /** Orders still to come, the ones to deal with first. */
  open: OpenRow[];
  /** Orders received in full or closed short lately, kept apart. */
  done: DoneRow[];
  /** The folded line of the done orders, e.g. "2 đơn · Đã nhận 20 cái". */
  doneSummary: string | null;
};

const count = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const EPS = 1e-6;
const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const partlyIn = (order: IncomingOrder) => (order.receivedQty ?? 0) > 0 || Boolean(order.partlyReceived);
const known = (value: number | null | undefined): number | null => (typeof value === "number" && Number.isFinite(value) ? value : null);

/**
 * What kind of day the order is expected on, the estimate looked at first: an order with no delivery day of its own is
 * never said to be past a day it was promised for. The server's own `overdue` is kept as it is (it dates the stock).
 */
export function orderStatus(order: IncomingOrder): OrderStatus {
  if (order.estimatedArrival) return order.overdue ? "PAST_ESTIMATE" : "NO_DATE";
  if (order.overdue) return "OVERDUE";
  return partlyIn(order) ? "PARTIAL" : "WAITING";
}

/** The first order past its day with part of the goods already in: the one whose rest may have to be handled short. */
export const closeShortOrder = (supply: SupplyView | null | undefined): IncomingOrder | null =>
  supply?.incoming.find((order) => order.overdue && partlyIn(order)) ?? null;

const RANK: Record<OrderStatus, number> = { OVERDUE: 0, PAST_ESTIMATE: 1, NO_DATE: 2, PARTIAL: 3, WAITING: 3, DONE: 4, CLOSED_SHORT: 4 };

function dateCell(order: IncomingOrder, status: OrderStatus): OpenRow["date"] {
  const day = order.arrivalDate ? shortDate(order.arrivalDate.slice(0, 10)) : null;
  switch (status) {
    case "OVERDUE": return { label: "Ngày hẹn giao", value: day ?? "Chưa xác định", note: null };
    case "PARTIAL": return { label: "Dự kiến nhận phần còn lại", value: day ?? "Chưa xác định", note: null };
    case "WAITING": return { label: "Dự kiến nhận", value: day ?? "Chưa xác định", note: null };
    case "PAST_ESTIMATE": return day ? { label: "Ngày nhận ước tính cũ", value: day, note: "Chưa ghi nhận ngày giao" } : { label: "Ngày nhận", value: "Chưa xác định", note: null };
    default: return day ? { label: "Ngày nhận ước tính", value: day, note: "Hệ thống ước tính" } : { label: "Ngày nhận", value: "Chưa xác định", note: null };
  }
}

function openRow(order: IncomingOrder, index: number, advised: string | null): OpenRow {
  const status = orderStatus(order);
  const said = advised !== null && advised === order.poCode;
  return {
    key: `${order.poId}-${index}`, poId: order.poId, poCode: order.poCode, supplierName: order.supplierName ?? null, status,
    orderDate: order.orderDate ? order.orderDate.slice(0, 10) : null,
    remaining: order.qty, received: known(order.receivedQty), ordered: known(order.orderedQty),
    arrival: order.arrivalDate ? order.arrivalDate.slice(0, 10) : null,
    date: dateCell(order, status),
    advice: said ? null
      : status === "OVERDUE" ? "Nên xác nhận lại ngày giao với nhà cung cấp."
        : status === "PAST_ESTIMATE" || status === "NO_DATE" ? "Nên xác nhận ngày giao với nhà cung cấp." : null,
    closeHint: order.overdue && partlyIn(order),
    receipts: byDate(order.receipts ?? []),
  };
}

/**
 * The lines of one order for the product as one order. Each line carries its own ordered and received quantities and the
 * receipt items booked against it (never the whole order's), so they add up without counting anything twice; a receipt
 * that booked goods on two lines is one receipt, its quantities added. The day is the order's own (the estimate, from
 * the same product's delivery time, is the same for every line).
 */
export function byOrder(incoming: readonly IncomingOrder[]): IncomingOrder[] {
  const orders = new Map<string, IncomingOrder[]>();
  for (const line of incoming) orders.set(line.poId, [...(orders.get(line.poId) ?? []), line]);
  return [...orders.values()].map((lines) => {
    if (lines.length === 1) return lines[0];
    const sum = (pick: (line: IncomingOrder) => number | null | undefined) =>
      lines.every((line) => known(pick(line)) !== null) ? lines.reduce((total, line) => total + pick(line)!, 0) : undefined;
    const receipts = new Map<string, OrderReceipt>();
    for (const receipt of lines.flatMap((line) => line.receipts ?? [])) {
      const key = `${receipt.date}|${receipt.code}`;
      const seen = receipts.get(key);
      receipts.set(key, seen ? { ...seen, qty: seen.qty + receipt.qty } : receipt);
    }
    const first = lines.reduce((earliest, line) => ((line.arrivalDate ?? "9999") < (earliest.arrivalDate ?? "9999") ? line : earliest));
    return {
      ...first, qty: lines.reduce((total, line) => total + line.qty, 0),
      orderedQty: sum((line) => line.orderedQty), receivedQty: sum((line) => line.receivedQty),
      partlyReceived: lines.some((line) => partlyIn(line)), overdue: lines.some((line) => line.overdue),
      receipts: [...receipts.values()],
    };
  });
}

const byDate = (receipts: readonly OrderReceipt[]) => receipts.map((receipt, index) => ({ receipt, index }))
  .sort((a, b) => a.receipt.date.localeCompare(b.receipt.date) || a.index - b.index).map((entry) => entry.receipt);

function doneRow(order: RecentOrder, index: number, unit: string): DoneRow {
  const receipts = byDate(order.receipts);
  const last = receipts.at(-1)?.date ?? null;
  // Closed, yet everything came in: said as received in full, as it is.
  const short = order.status === "CLOSED_SHORT" && order.receivedQty < order.orderedQty;
  const got = `Đã nhận ${count(order.receivedQty)}/${qtyText(order.orderedQty, unit)}`;
  return {
    key: `${order.poId}-${index}`, poId: order.poId, poCode: order.poCode, supplierName: order.supplierName, status: short ? "CLOSED_SHORT" : "DONE",
    orderDate: order.orderDate ? order.orderDate.slice(0, 10) : null, received: order.receivedQty, ordered: order.orderedQty,
    line: short ? `${got} · ${qtyText(order.orderedQty - order.receivedQty, unit)} còn thiếu không chờ nhận nữa` : `${got}${last ? ` · Nhận đủ ngày ${shortDate(last)}` : ""}`,
    receipts,
  };
}

/** What the receipts add up to, said as the total only when they make up all that was received. */
export function receiptTotal(receipts: readonly OrderReceipt[], received: number | null): { label: string; value: number } {
  const sum = receipts.reduce((total, receipt) => total + receipt.qty, 0);
  return { label: received !== null && Math.abs(sum - received) < EPS ? "Tổng đã nhận" : "Đã nhận qua các phiếu hiển thị", value: sum };
}

/** The orders placed for the product: the ones still to come, the ones done lately, and the lines above them. */
export function orderProgress(supply: SupplyView, unit = "cái"): OrderProgress {
  const q = (value: number) => qtyText(value, unit);
  // The action card of a late order already says to confirm the day of this one.
  const advised = supply.state === "ORDER_LATE" ? firstOverdue(supply)?.poCode ?? null : null;
  const open = byOrder(supply.incoming).map((order, index) => openRow(order, index, advised))
    .sort((a, b) => RANK[a.status] - RANK[b.status] || (a.arrival ?? "9999").localeCompare(b.arrival ?? "9999")
      || (a.orderDate ?? "").localeCompare(b.orderDate ?? "") || a.poCode.localeCompare(b.poCode));
  const done = (supply.recentOrders ?? []).map((order, index) => doneRow(order, index, unit));

  let lead: string | null = null;
  let sub: string | null = null;
  const orders = new Set(open.map((row) => row.poId)).size;
  if (orders === 1) lead = "1 đơn đang chờ nhận";
  else if (orders > 1) {
    lead = `${orders} đơn đang chờ nhận · Còn chờ ${q(open.reduce((sum, row) => sum + row.remaining, 0))}`;
    const parts: string[] = [];
    // Only with every line's progress known: no total made up of guesses.
    if (open.every((row) => row.received !== null && row.ordered !== null)) {
      parts.push(`Đã nhận ${count(open.reduce((sum, row) => sum + row.received!, 0))}/${q(open.reduce((sum, row) => sum + row.ordered!, 0))}`);
    }
    const late = new Set(open.filter((row) => row.status === "OVERDUE").map((row) => row.poId)).size;
    const past = new Set(open.filter((row) => row.status === "PAST_ESTIMATE").map((row) => row.poId)).size;
    if (late) parts.push(`${late} đơn quá ngày giao`);
    if (past) parts.push(`${past} đơn đã qua ngày nhận ước tính`);
    sub = parts.length ? parts.join(" · ") : null;
  } else if (done.length) lead = "Không có đơn đang chờ nhận.";
  const doneSummary = done.length ? `${new Set(done.map((row) => row.poId)).size} đơn · Đã nhận ${q(done.reduce((sum, row) => sum + row.received, 0))}` : null;
  return { lead, sub, open, done, doneSummary };
}

// ——— "Xem tình hình sau khi nhận hàng" ———

export type AfterOrder = { poCode: string; qty: number; source: string };
export type AfterGroup = {
  /** The day the projected stock counts these deliveries on (yyyy-mm-dd). */
  day: string;
  total: number;
  orders: AfterOrder[];
  /** For one order: where its day comes from, as a sentence. */
  sentence: string | null;
  conclusion: string;
};
/** `mismatch`: "day" when the two were read on different days, "data" when they only do not agree (the cause unknown). */
export type AfterView = { kind: "groups"; groups: AfterGroup[]; outside: string | null } | { kind: "mismatch"; reason: "day" | "data" };

/**
 * Where the day of a delivery in the projected stock comes from: a day past on the order (counted from the day after the
 * line's first day), an estimate already past (the same), an estimate, or the day on the order.
 */
function sourceOf(order: IncomingOrder | undefined, arrival: { overdue: boolean }, day: string): { short: string; sentence: string } {
  const estimated = Boolean(order?.estimatedArrival);
  const counted = shortDate(day);
  if (arrival.overdue && estimated) return { short: "Đã qua ngày nhận ước tính, ngày nhận tạm tính", sentence: `Đã qua ngày nhận ước tính; hệ thống tạm tính hàng về ngày ${counted}.` };
  if (arrival.overdue) return { short: "Đơn quá ngày giao, ngày nhận tạm tính", sentence: `Đơn quá ngày giao được tạm tính về sớm nhất ngày ${counted}.` };
  // Not past its day, yet counted on another (a day of today lands tomorrow in the projected stock): both days said.
  const dated = order?.arrivalDate?.slice(0, 10);
  const moved = dated && dated !== day ? shortDate(dated) : null;
  if (estimated) {
    return moved
      ? { short: `Ngày nhận ước tính ${moved}, tạm tính nhận ${counted}`, sentence: `Đơn có ngày nhận ước tính ${moved}. Khi tính tồn kho dự kiến, hệ thống tạm tính hàng về ngày ${counted}.` }
      : { short: "Chưa có ngày giao, hệ thống ước tính", sentence: "Chưa có ngày giao; hệ thống ước tính ngày nhận." };
  }
  if (moved) return { short: `Ngày giao ${moved}, tạm tính nhận ${counted}`, sentence: `Đơn có ngày giao ${moved}. Khi tính tồn kho dự kiến, hệ thống tạm tính hàng về ngày ${counted}.` };
  return { short: "Ngày giao đã ghi nhận", sentence: "Ngày giao đã ghi nhận." };
}

/**
 * What the stock does after each day goods land, on the projected stock with the orders already placed (never a quantity
 * only being tried): from that day up to the day before the next delivery, or to the end of the projected days. The shelf
 * runs out on a day it ends empty with demand on it; that very day of landing, a shortage is said only when the server
 * counted demand it could not meet. Null with nothing to say.
 */
export function afterLanding(supply: SupplyView, result: StockProjectionResult | null | undefined): AfterView | null {
  const projection = result?.projection;
  const start = result?.startDate;
  if (!projection || !start || projection.stock.length === 0) return null;
  const read = readDay(supply);
  const last = projection.stock.length;
  // The orders and the line read on different days: not put together.
  if (read && read !== start) return { kind: "mismatch", reason: "day" };
  const codes = new Set(supply.incoming.map((order) => order.poCode));
  const arrivals = projection.arrivals.filter((arrival) => arrival.qty > 0);
  const counted = new Set(arrivals.map((arrival) => arrival.poCode));
  // The day the line would count an order on: from the day after its first day at the earliest.
  const offsetOf = (order: IncomingOrder) => (order.arrivalDate ? Math.max(1, dayDiff(start, order.arrivalDate.slice(0, 10))) : null);
  const missing = supply.incoming.filter((order) => order.qty > 0 && !counted.has(order.poCode));
  // The line counting an order the list does not have, or leaving out one due within its days: they do not agree.
  if (arrivals.some((arrival) => !codes.has(arrival.poCode)) || missing.some((order) => { const at = offsetOf(order); return at === null || at < last; })) {
    return { kind: "mismatch", reason: "data" };
  }
  const inside = arrivals.filter((arrival) => arrival.offset >= 0 && arrival.offset < last);
  // Past the projected days: counted there by the server, or left out by one that does not send them.
  const outsideCodes = [...new Set([...arrivals.filter((arrival) => arrival.offset >= last).map((arrival) => arrival.poCode), ...missing.map((order) => order.poCode)])];
  const offsets = [...new Set(inside.map((arrival) => arrival.offset))].sort((a, b) => a - b);
  const shortOn = (day: number) => (projection.shortage?.periods ?? []).some((period) => period.fromOffset <= day && day <= period.toOffset && period.units > 0);
  const groups: AfterGroup[] = offsets.map((offset, index) => {
    const day = addDays(start, offset);
    const next = offsets[index + 1] ?? null;
    const end = next ?? last;
    // The lines of one order landing that day: one order, their quantities added.
    const landing = new Map<string, { poCode: string; qty: number; overdue: boolean }>();
    for (const arrival of inside.filter((entry) => entry.offset === offset)) {
      const seen = landing.get(arrival.poCode);
      landing.set(arrival.poCode, seen ? { ...seen, qty: seen.qty + arrival.qty, overdue: seen.overdue || arrival.overdue } : { poCode: arrival.poCode, qty: arrival.qty, overdue: arrival.overdue });
    }
    const orders = [...landing.values()].map((arrival) => {
      const order = supply.incoming.find((entry) => entry.poCode === arrival.poCode);
      return { poCode: arrival.poCode, qty: arrival.qty, source: sourceOf(order, arrival, day) };
    });
    let out: number | null = null;
    for (let at = offset; at < end; at++) if (projection.stock[at] <= EPS && (projection.demand[at] ?? 0) > 0) { out = at; break; }
    const nextDay = next !== null ? shortDate(addDays(start, next)) : null;
    const conclusion = out === offset
      ? shortOn(offset) ? "Lượng nhận vẫn chưa đủ đáp ứng nhu cầu trong ngày." : "Ngay ngày nhận, tồn có thể bán dự kiến về 0 vào cuối ngày."
      : out !== null
        ? nextDay ? `Dự kiến hết hàng ngày **${shortDate(addDays(start, out))}**, trước đợt nhận tiếp theo ngày ${nextDay}.` : `Dự kiến hết hàng ngày **${shortDate(addDays(start, out))}** nếu không đặt thêm.`
        : nextDay ? `Chưa dự kiến hết hàng trước đợt nhận tiếp theo ngày ${nextDay}.` : `Chưa dự kiến hết hàng đến hết ngày **${shortDate(addDays(start, last - 1))}** (hết kỳ dự báo).`;
    return {
      day, total: orders.reduce((sum, order) => sum + order.qty, 0),
      orders: orders.map((order) => ({ poCode: order.poCode, qty: order.qty, source: order.source.short })),
      sentence: orders.length === 1 ? orders[0].source.sentence : null,
      conclusion,
    };
  });
  const outside = outsideCodes.length === 0 ? null
    : outsideCodes.length === 1 ? `Ngày nhận của đơn ${outsideCodes[0]} nằm ngoài kỳ dự báo, chưa tính được tình hình sau nhận.`
      : `Ngày nhận của ${outsideCodes.length} đơn nằm ngoài kỳ dự báo, chưa tính được tình hình sau nhận.`;
  if (!groups.length && !outside) return null;
  return { kind: "groups", groups, outside };
}

/** The card's one line about the orders in the list; null when nothing is on the way. */
export function orderProgressLine(supply: SupplyView | null | undefined, unit = "cái"): string | null {
  if (!supply || !supply.incoming.length) return null;
  const rows = supply.incoming.map((order) => {
    const received = Math.max(0, order.receivedQty ?? 0);
    return { received, ordered: Math.max(order.orderedQty ?? order.qty + received, received), remaining: order.qty };
  });
  const ordered = rows.reduce((sum, row) => sum + row.ordered, 0);
  const received = rows.reduce((sum, row) => sum + row.received, 0);
  const remaining = rows.reduce((sum, row) => sum + row.remaining, 0);
  return received > 0
    ? `Nhập hàng: đã nhận ${received.toLocaleString("vi-VN")}/${qtyText(ordered, unit)}, còn ${qtyText(remaining, unit)} chờ về`
    : `Nhập hàng: ${qtyText(remaining, unit)} đang chờ về`;
}
