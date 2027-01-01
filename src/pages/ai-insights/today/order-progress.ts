import type { IncomingOrder, OrderReceipt, RecentOrder, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { openingAction, readDay, type OrderAction } from "../supply/supply-text";

export { openingAction, type OrderAction };
import { shortDate } from "./describe-finding";
import { qtyText, shortageRuns } from "./stock-summary";

/**
 * "Tình hình nhập hàng" (round 3, item 04): the orders actually placed for the product (never a quantity only being tried
 * in "Kế hoạch nhập hàng"), as one short list in the order the projected stock counts them in: what is still to come in
 * all, the orders to look at, then one row per order — the day it is counted on and where that day comes from (a delivery
 * day on the order, the system's estimate, or a day only assumed to work the stock out), what is left, and what is off
 * about it. The rest of each order (supplier, ordered, received, what to do, the receipts) sits behind its row. What the
 * stock does then belongs to the opening (the risk), "Kế hoạch nhập hàng" (the next order) and the chart.
 */

export type OrderStatus = "OVERDUE" | "PAST_ESTIMATE" | "NO_DATE" | "PARTIAL" | "WAITING" | "DONE" | "CLOSED_SHORT";

export const CLOSE_HINT = "Nếu nhà cung cấp xác nhận không giao phần còn lại, hãy xử lý phần giao thiếu tại đơn hàng để hệ thống tính lại nhu cầu nhập.";
export const ASSUMED_NOTE = "Ngày tạm tính chỉ dùng trong dự báo tồn kho, không phải lịch giao đã xác nhận.";

const ADVICE: Record<OrderAction["kind"], string> = {
  confirm: "Nên xác nhận ngày giao với nhà cung cấp.",
  reconfirm: "Nên xác nhận lại ngày giao với nhà cung cấp.",
  expedite: "Nên liên hệ nhà cung cấp để giao sớm hơn.",
};

/** A short word on a row, with how much it asks to be looked at. */
export type RowNote = { text: string; tone: "bad" | "warn" | "neutral" };

/** One order still to come, as its row and its detail say it. */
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
  /** The day the row stands on (yyyy-mm-dd): the one the projected stock counts it on, else its own; null without any. */
  day: string | null;
  /** What that day is: "Dự kiến nhận", "Tạm tính về", "Ước tính nhận", "Ngày tạm dùng để tính"… */
  dayLabel: string;
  /** The day is the one the projected stock counts it on (else the order's own, or none). */
  counted: boolean;
  /** The day is only assumed for the projected stock, not a day the supplier gave. */
  assumed: boolean;
  /** What is off about the order beside its day: past its day, no delivery day, part of it received… */
  notes: RowNote[];
  /** The days the projected stock counts its goods on, when more than one. */
  legs: Array<{ day: string; qty: number }>;
  /** What to do about this order that the opening does not already say. */
  advice: string[];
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
  /** The row's line: "Đã nhận đủ 24 chai · Nhận đủ ngày 19/12" / "Đã đóng, nhận thiếu · Đã nhận 15/20 chai". */
  line: string;
  /** Under it for one closed short: what will not come any more (never counted as still to come). */
  sub: string | null;
  receipts: OrderReceipt[];
};

export type OrderProgress = {
  /** What is still to come in all; null without an order on the way. */
  waiting: { qty: string; orders: number } | null;
  /** "Không có đơn đang chờ nhận." with only orders done lately; null otherwise. */
  none: string | null;
  /** The orders to look at, e.g. "1 đơn quá ngày giao · 1 đơn chưa có ngày giao"; null when none is off. */
  issues: string | null;
  open: OpenRow[];
  done: DoneRow[];
  /** Said once under the list when some day is only assumed. */
  assumedNote: string | null;
  /** The projected stock read on another day or not agreeing with the orders: none of its days is used. */
  mismatch: string | null;
  /** Runs of missed sales between two deliveries that the opening does not tell. */
  between: string[];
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

/** What the receipts add up to, said as the total only when they make up all that was received. */
export function receiptTotal(receipts: readonly OrderReceipt[], received: number | null): { label: string; value: number } {
  const sum = receipts.reduce((total, receipt) => total + receipt.qty, 0);
  return { label: received !== null && Math.abs(sum - received) < EPS ? "Tổng đã nhận" : "Đã nhận qua các phiếu hiển thị", value: sum };
}

/** The days the projected stock counts each order on, when it was read with the orders (the same day, the same orders). */
type Counted = { kind: "ok"; start: string; last: number; days: Map<string, Array<{ offset: number; qty: number }>> } | { kind: "mismatch"; reason: "day" | "data" } | null;

function countedDays(supply: SupplyView, result: StockProjectionResult | null | undefined): Counted {
  const projection = result?.projection;
  const start = result?.startDate;
  if (!projection || !start || projection.stock.length === 0) return null;
  const read = readDay(supply);
  const last = projection.stock.length;
  if (read && read !== start) return { kind: "mismatch", reason: "day" };
  const codes = new Set(supply.incoming.map((order) => order.poCode));
  const arrivals = projection.arrivals.filter((arrival) => arrival.qty > 0);
  const seen = new Set(arrivals.map((arrival) => arrival.poCode));
  // The day the line would count an order on: from the day after its first day at the earliest.
  const offsetOf = (order: IncomingOrder) => (order.arrivalDate ? Math.max(1, dayDiff(start, order.arrivalDate.slice(0, 10))) : null);
  const missing = supply.incoming.filter((order) => order.qty > 0 && !seen.has(order.poCode));
  // The line counting an order the list does not have, or leaving out one due within its days: they do not agree.
  if (arrivals.some((arrival) => !codes.has(arrival.poCode)) || missing.some((order) => { const at = offsetOf(order); return at === null || at < last; })) {
    return { kind: "mismatch", reason: "data" };
  }
  const days = new Map<string, Array<{ offset: number; qty: number }>>();
  for (const arrival of arrivals) {
    const legs = days.get(arrival.poCode) ?? [];
    const same = legs.find((leg) => leg.offset === arrival.offset);
    if (same) same.qty += arrival.qty; else legs.push({ offset: arrival.offset, qty: arrival.qty });
    days.set(arrival.poCode, legs.sort((a, b) => a.offset - b.offset));
  }
  return { kind: "ok", start, last, days };
}

/** The row's day and what it is, and what is off about the order, from its own day and the day the stock counts it on. */
function dayOf(order: IncomingOrder, status: OrderStatus, counted: Counted, unit: string): Pick<OpenRow, "day" | "dayLabel" | "counted" | "assumed" | "notes" | "legs"> {
  const own = order.arrivalDate ? order.arrivalDate.slice(0, 10) : null;
  const ok = counted?.kind === "ok" ? counted : null;
  const inside = ok ? (ok.days.get(order.poCode) ?? []).filter((leg) => leg.offset < ok.last) : [];
  const at = ok && inside.length ? addDays(ok.start, inside[0].offset) : null;
  const notes: RowNote[] = [];
  let day = own;
  let dayLabel = own ? "Dự kiến nhận" : "Chưa xác định ngày nhận";
  let assumed = false;
  if (status === "OVERDUE") {
    if (at) { day = at; dayLabel = "Tạm tính về"; assumed = true; notes.push({ text: `Quá ngày giao ${shortDate(own!)}`, tone: "bad" }); }
    else { dayLabel = own ? "Hẹn giao" : dayLabel; notes.push({ text: "Quá ngày giao", tone: "bad" }); if (counted === null) notes.push({ text: "Chưa xác định ngày dùng trong dự báo", tone: "neutral" }); }
  } else if (status === "PAST_ESTIMATE") {
    if (at) { day = at; dayLabel = "Tạm tính về"; assumed = true; notes.push({ text: `Đã qua ngày nhận ước tính ${shortDate(own!)} · Chưa ghi nhận ngày giao`, tone: "warn" }); }
    else { dayLabel = own ? "Ước tính nhận" : dayLabel; notes.push({ text: "Đã qua ngày nhận ước tính · Chưa ghi nhận ngày giao", tone: "warn" }); if (counted === null) notes.push({ text: "Chưa xác định ngày dùng trong dự báo", tone: "neutral" }); }
  } else if (status === "NO_DATE") {
    if (at && own && at !== own) { day = at; dayLabel = "Ngày tạm dùng để tính"; assumed = true; notes.push({ text: `Chưa ghi nhận ngày giao · Ngày nhận ước tính ${shortDate(own)}`, tone: "warn" }); }
    else { dayLabel = own ? "Ước tính nhận" : dayLabel; notes.push({ text: "Chưa ghi nhận ngày giao", tone: "warn" }); }
  } else {
    if (own) dayLabel = status === "PARTIAL" ? "Dự kiến nhận phần còn lại" : "Dự kiến nhận";
    // A day of today lands tomorrow in the projected stock: both days said, neither called late nor moved by the supplier.
    if (at && own && at !== own) { day = at; dayLabel = "Ngày tạm dùng để tính"; assumed = true; notes.push({ text: `Ngày giao ghi nhận ${shortDate(own)}`, tone: "neutral" }); }
  }
  const received = known(order.receivedQty);
  if (received !== null && received > 0) notes.push({ text: `Đã nhận ${qtyText(received, unit)}`, tone: "neutral" });
  else if (received === null && partlyIn(order)) notes.push({ text: "Đã nhận một phần", tone: "neutral" });
  if (inside.length > 1) notes.push({ text: `Có ${inside.length} đợt nhận`, tone: "neutral" });
  if (ok && own !== null && inside.length === 0) notes.push({ text: "Ngoài kỳ dự báo đang xem", tone: "neutral" });
  return {
    day, dayLabel, counted: at !== null, assumed, notes,
    legs: ok && inside.length > 1 ? inside.map((leg) => ({ day: addDays(ok.start, leg.offset), qty: leg.qty })) : [],
  };
}

function openRow(order: IncomingOrder, index: number, action: OrderAction | null, counted: Counted, unit: string): OpenRow {
  const status = orderStatus(order);
  // The step for this order, unless the opening already asks that very step for this very order.
  const kind: OrderAction["kind"] | null = order.estimatedArrival ? "confirm" : order.overdue ? "reconfirm" : null;
  const said = action !== null && kind !== null && action.poCode === order.poCode && action.kind === kind;
  return {
    key: `${order.poId}-${index}`, poId: order.poId, poCode: order.poCode, supplierName: order.supplierName ?? null, status,
    orderDate: order.orderDate ? order.orderDate.slice(0, 10) : null,
    remaining: order.qty, received: known(order.receivedQty), ordered: known(order.orderedQty),
    ...dayOf(order, status, counted, unit),
    advice: kind && !said ? [ADVICE[kind]] : [],
    closeHint: order.overdue && partlyIn(order),
    receipts: byDate(order.receipts ?? []),
  };
}

function doneRow(order: RecentOrder, index: number, unit: string): DoneRow {
  const receipts = byDate(order.receipts);
  const last = receipts.at(-1)?.date ?? null;
  // Closed, yet everything came in: said as received in full, as it is.
  const short = order.status === "CLOSED_SHORT" && order.receivedQty < order.orderedQty;
  return {
    key: `${order.poId}-${index}`, poId: order.poId, poCode: order.poCode, supplierName: order.supplierName, status: short ? "CLOSED_SHORT" : "DONE",
    orderDate: order.orderDate ? order.orderDate.slice(0, 10) : null, received: order.receivedQty, ordered: order.orderedQty,
    line: short ? `Đã đóng, nhận thiếu · Đã nhận ${count(order.receivedQty)}/${qtyText(order.orderedQty, unit)}` : `Đã nhận đủ ${qtyText(order.receivedQty, unit)}${last ? ` · Nhận đủ ngày ${shortDate(last)}` : ""}`,
    sub: short ? `${qtyText(order.orderedQty - order.receivedQty, unit)} còn thiếu không chờ nhận nữa.` : null,
    receipts,
  };
}

/**
 * The runs of missed sales that end before a later delivery, on the projected stock with the orders placed, other than
 * the runs the opening already tells (before the goods land, and the next one after): "Có thể thiếu hàng 05/01–06/01
 * trước đợt nhận 07/01." A delivery only assumed says so. Several orders on one day are one delivery: none is singled out.
 */
function betweenRuns(supply: SupplyView, result: StockProjectionResult | null | undefined, counted: Counted, assumedDays: ReadonlySet<string>): string[] {
  if (counted?.kind !== "ok") return [];
  const projection = result!.projection!;
  const { gapRun, laterRun } = shortageRuns(supply);
  const told = new Set([gapRun, laterRun].filter((run) => run !== null).map((run) => `${run!.fromOffset}-${run!.toOffset}`));
  const landings = [...new Set(projection.arrivals.filter((arrival) => arrival.qty > 0 && arrival.offset < counted.last).map((arrival) => arrival.offset))].sort((a, b) => a - b);
  const lines: string[] = [];
  for (const run of projection.shortage?.periods ?? []) {
    if (told.has(`${run.fromOffset}-${run.toOffset}`)) continue;
    const next = landings.find((offset) => offset > run.toOffset);
    if (next === undefined) continue;
    const day = addDays(counted.start, next);
    const from = shortDate(addDays(counted.start, run.fromOffset));
    const dates = run.fromOffset === run.toOffset ? from : `${from}–${shortDate(addDays(counted.start, run.toOffset))}`;
    lines.push(assumedDays.has(day) ? `Có thể thiếu hàng ${dates} trước đợt nhận ${shortDate(day)} (nếu nhận ngày ${shortDate(day)} như tạm tính).` : `Có thể thiếu hàng ${dates} trước đợt nhận ${shortDate(day)}.`);
  }
  return lines;
}

/** Counted days first, then days only of the orders' own (none counted), then orders without any day. */
const rank = (row: OpenRow) => (row.day === null ? 2 : row.counted ? 0 : 1);

/**
 * The orders placed for the product: what is still to come and the orders to look at, the rows in the order the projected
 * stock counts them in (`result`: the projection of the same reading, never one with a quantity only being tried), the
 * orders done lately.
 */
export function orderProgress(supply: SupplyView, unit = "cái", result?: StockProjectionResult | null): OrderProgress {
  const counted = countedDays(supply, result);
  const action = openingAction(supply);
  const open = byOrder(supply.incoming).map((order, index) => openRow(order, index, action, counted, unit))
    .sort((a, b) => rank(a) - rank(b) || (a.day ?? "").localeCompare(b.day ?? "") || a.poCode.localeCompare(b.poCode));
  const done = (supply.recentOrders ?? []).map((order, index) => doneRow(order, index, unit));
  const orders = new Set(open.map((row) => row.poId)).size;
  const of = (status: OrderStatus) => new Set(open.filter((row) => row.status === status).map((row) => row.poId)).size;
  // An order past only the system's estimate is its own group, never counted again as one without a day, nor as late.
  const issues = ([[of("OVERDUE"), "quá ngày giao"], [of("PAST_ESTIMATE"), "đã qua ngày nhận ước tính"], [of("NO_DATE"), "chưa có ngày giao"]] as const)
    .filter(([n]) => n > 0).map(([n, what]) => `${n} đơn ${what}`).join(" · ") || null;
  const assumedDays = new Set(open.filter((row) => row.assumed && row.day).map((row) => row.day!));
  return {
    waiting: orders ? { qty: qtyText(open.reduce((sum, row) => sum + row.remaining, 0), unit), orders } : null,
    none: !orders && done.length ? "Không có đơn đang chờ nhận." : null,
    issues, open, done,
    assumedNote: open.some((row) => row.assumed) ? ASSUMED_NOTE : null,
    mismatch: orders && counted?.kind === "mismatch"
      ? counted.reason === "day"
        ? "Chưa xác định ngày dùng trong dự báo vì danh sách đơn và tồn kho dự kiến không cùng lần tính."
        : "Danh sách đơn đang về chưa khớp với dữ liệu dùng để tính tồn kho dự kiến; ngày nhận hiển thị theo đơn hàng."
      : null,
    between: betweenRuns(supply, result, counted, assumedDays),
  };
}

/**
 * The opening's words on the orders on the way: one order in one line (how much is left and its day, said by what kind of
 * day it is); several in one line of what is left in all and one of the orders to look at, the list itself below.
 */
export function incomingSummary(supply: SupplyView, unit = "cái"): { lines: string[]; many: boolean } {
  const orders = byOrder(supply.incoming).filter((order) => order.qty > 0);
  if (orders.length === 0) return { lines: [], many: false };
  if (orders.length === 1) {
    const po = orders[0];
    const day = po.arrivalDate ? shortDate(po.arrivalDate.slice(0, 10)) : null;
    const status = orderStatus(po);
    const when = !day ? "Chưa xác định ngày nhận"
      : status === "OVERDUE" ? `Đã quá ngày giao ${day}`
        : status === "PAST_ESTIMATE" ? `Đã qua ngày nhận ước tính ${day}`
          : status === "NO_DATE" ? `Chưa ghi nhận ngày giao, ước tính nhận ${day}`
            : status === "PARTIAL" ? `Dự kiến nhận phần còn lại ${day}` : `Dự kiến nhận ${day}`;
    // A delivery day of today is counted from tomorrow in the projected stock (goods not in by the reading): both days
    // said, as the list below says them, so the opening's day is not read against the forecast's.
    const today = readDay(supply);
    if (today && po.arrivalDate?.slice(0, 10) === today && (status === "WAITING" || status === "PARTIAL")) {
      return { lines: [`Còn chờ ${qtyText(po.qty, unit)} · Ngày giao ghi nhận ${day} · Ngày tạm dùng để tính ${shortDate(addDays(today, 1))}`], many: false };
    }
    return { lines: [`Còn chờ ${qtyText(po.qty, unit)} · ${when}`], many: false };
  }
  const progress = orderProgress({ ...supply, incoming: orders }, unit);
  return { lines: [`Còn chờ ${progress.waiting!.qty} từ ${progress.waiting!.orders} đơn`, ...(progress.issues ? [progress.issues] : [])], many: true };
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
