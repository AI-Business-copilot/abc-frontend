import type { IncomingOrder, OrderReceipt, RecentOrder, StockProjection, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { shortDate } from "./describe-finding";
import { nextOrderFromOrders, nextOrderIfOrdered, stockWithOrder } from "./next-order";
import { qtyText } from "./stock-summary";

/**
 * "Tình hình nhập hàng": every order for the product, how much was asked for, how much came in and how much is still
 * to come, what still has to be ordered, and a plan in date order with how long each delivery keeps the shelf full.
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
  /** What happens next with this order, in a few words. */
  when: string;
  orderDate: string | null;
  receipts: OrderReceipt[];
  /** Overdue after a partial delivery: the owner may stop waiting and close the rest short on the order page. */
  closeHint: boolean;
};

/** One row of the plan: a day, what happens (`text`), the order it belongs to (`sub`) and what it changes (`note`). */
export type PlanStep = { key: string; date: string; text: string; sub: string | null; note: string | null; kind: "order" | "arrival" | "next" };
const byDate = (a: PlanStep, b: PlanStep) => a.date.localeCompare(b.date);

export type OrderProgress = {
  /** Layer-1 sentence; `**…**` marks the numbers to catch first. */
  lead: string;
  rows: OrderRow[];
  /** "Lịch nhận hàng": the goods already ordered, by the day they are expected in. */
  receiving: PlanStep[];
  /** "Kế hoạch nhập hàng": what to order, today and next time. */
  ordering: PlanStep[];
};

const partlyIn = (order: IncomingOrder) => (order.receivedQty ?? 0) > 0 || Boolean(order.partlyReceived);

/** The first order past its date with part of the goods already in: the one to close short if the rest never comes. */
export const closeShortOrder = (supply: SupplyView | null | undefined): IncomingOrder | null =>
  supply?.incoming.find((order) => order.overdue && partlyIn(order)) ?? null;

const statusOf = (order: IncomingOrder): OrderStatus =>
  order.overdue ? "OVERDUE" : order.estimatedArrival ? "NO_DATE" : (order.receivedQty ?? 0) > 0 || order.partlyReceived ? "PARTIAL" : "WAITING";

function openRow(order: IncomingOrder, unit: string): OrderRow {
  const received = Math.max(0, order.receivedQty ?? 0);
  const ordered = Math.max(order.orderedQty ?? order.qty + received, received);
  const status = statusOf(order);
  const date = shortDate(order.arrivalDate);
  const left = `Còn **${qtyText(order.qty, unit)}**`;
  const when = status === "OVERDUE" ? `${left} chưa giao, đã quá ngày hẹn ${date}.`
    : status === "NO_DATE" ? `${left}, chưa có ngày giao (ước tính khoảng ngày **${date}**).`
      : `${left} dự kiến về ngày **${date}**.`;
  return {
    poId: order.poId, poCode: order.poCode, supplierName: order.supplierName ?? null, status,
    ordered, received, remaining: order.qty, progress: ordered > 0 ? received / ordered : 0, when,
    orderDate: order.orderDate ?? null, receipts: order.receipts ?? [],
    closeHint: status === "OVERDUE" && partlyIn(order),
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
      ? `Đã đóng đơn, **${qtyText(order.orderedQty - order.receivedQty, unit)}** còn thiếu sẽ không giao.`
      : `Đã nhận đủ${last ? ` ngày **${shortDate(last)}**` : ""}.`,
    orderDate: order.orderDate, receipts: order.receipts, closeHint: false,
  };
}

/**
 * How long the shelf stays stocked after goods land on day `from`: until the next delivery, until the day it runs out
 * again ("hết hàng", kept apart from the day it falls under the reserve that dates the next order), or past the projected weeks.
 * `out` is true when the text names the day it runs out.
 */
function coverAfter(stock: readonly number[], from: number, next: number | null, start: string): { text: string; out: boolean } | null {
  if (from < 0 || from >= stock.length) return null;
  let empty: number | null = null;
  for (let day = from; day < stock.length; day++) if (stock[day] <= 1e-6) { empty = day; break; }
  if (next !== null && (empty === null || next <= empty)) return { text: "đủ bán đến đợt hàng tiếp theo", out: false };
  if (empty === null) return { text: `đủ bán hơn ${stock.length} ngày tới`, out: false };
  return empty === from ? { text: "vẫn chưa đủ, hết ngay trong ngày", out: false } : { text: `hết hàng vào ngày **${shortDate(addDays(start, empty))}**`, out: true };
}

function buildPlan(supply: SupplyView, unit: string, result: StockProjectionResult | null | undefined, planQty?: number): { receiving: PlanStep[]; ordering: PlanStep[] } {
  const ordering: PlanStep[] = [];
  const receiving: PlanStep[] = [];
  const projection: StockProjection | null = result?.projection ?? null;
  const start = result?.startDate ?? null;
  const suggestion = supply.suggestion && supply.suggestion.qty > 0 ? supply.suggestion : null;
  const qty = planQty ?? suggestion?.qty ?? 0;
  const arrivals = projection ? [...projection.arrivals].sort((a, b) => a.offset - b.offset) : [];

  if (suggestion) {
    const by = suggestion.orderByDate?.slice(0, 10) ?? null;
    const today = start ?? supply.evaluatedAt.slice(0, 10);
    const late = by !== null && by <= today;
    let note: string | null = null;
    const line = stockWithOrder(result, supply, qty);
    if (line && start) {
      const landing = line.landing;
      const next = arrivals.find((arrival) => arrival.offset > landing)?.offset ?? null;
      const cover = coverAfter(line.series, landing, next, start);
      const lands = `Nếu đặt hôm nay, dự kiến nhận hàng ngày **${shortDate(addDays(start, landing))}**`;
      note = !cover ? `${lands}.` : cover.out ? `${lands} và ${cover.text} nếu không nhập thêm.` : `${lands}, ${cover.text}.`;
    }
    // A plan is what to do: the order is planned for today, with the latest day it can still wait as a side note.
    ordering.push({
      key: "order", kind: "order", date: today,
      text: `Đặt ${supply.incoming.length ? "thêm " : ""}${qtyText(qty, unit)}${suggestion.supplierName ? ` từ ${suggestion.supplierName}` : ""}`,
      sub: late || !by ? "Nên đặt ngay hôm nay" : `Nên đặt hôm nay, chậm nhất ngày ${shortDate(by)}.`,
      note,
    });
  }

  for (const order of [...supply.incoming].sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate))) {
    const arrival = arrivals.find((entry) => entry.poCode === order.poCode);
    const caveat = order.overdue ? "Đơn nhập đã quá ngày giao dự kiến. Hệ thống tạm tính ngày nhận hàng sớm nhất là ngày mai. Nên liên hệ nhà cung cấp để xác nhận lại ngày giao." : order.estimatedArrival ? "Chưa có ngày giao, ngày này là ước tính." : null;
    let cover: string | null = null;
    if (projection && start && arrival) {
      const next = arrivals.find((entry) => entry.offset > arrival.offset)?.offset ?? null;
      const after = coverAfter(projection.stock, arrival.offset, next, start);
      if (after) cover = `Sau khi nhận hàng, ${after.out ? `dự kiến ${after.text}${suggestion ? " nếu không nhập thêm" : ""}` : after.text}.`;
    }
    const date = order.overdue && start ? addDays(start, 1) : order.arrivalDate.slice(0, 10);
    receiving.push({
      key: order.poId, kind: "arrival", date,
      text: `Dự kiến nhận ${qtyText(order.qty, unit)}`,
      sub: order.poCode,
      note: [caveat, cover].filter(Boolean).join(" ") || null,
    });
  }
  // The next order, from the stock the deliveries above are expected to leave (after the suggested one, if any).
  const next = suggestion ? nextOrderIfOrdered(result, supply, qty) : nextOrderFromOrders(result, supply);
  if (next?.orderOn && next.arriveBy) {
    const lastOrder = [...supply.incoming].sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate)).at(-1);
    ordering.push({
      key: "next", kind: "next", date: next.orderOn,
      text: suggestion ? "Dự kiến đặt hàng đợt sau" : "Dự kiến đặt hàng đợt tiếp theo",
      sub: suggestion ? (qty === suggestion.qty ? "Nếu đặt đơn đề xuất hôm nay" : `Nếu đặt ${qtyText(qty, unit)} hôm nay`)
        : lastOrder ? `Dựa trên số lượng hàng dự kiến còn nhận từ đơn ${lastOrder.poCode} và tồn kho hiện tại.`
          : "Dựa trên tồn kho hiện tại sau lần nhận hàng gần nhất.",
      note: `Cần nhận hàng đợt sau chậm nhất ngày **${shortDate(next.arriveBy)}** để hạn chế nguy cơ tồn kho xuống dưới mức dự phòng. Lịch đặt hàng sẽ được tính lại khi nhận hàng.`,
    });
  }
  return { receiving: receiving.sort(byDate), ordering: ordering.sort(byDate) };
}

/** `planQty`: a quantity the owner is trying instead of the suggested one; the plan follows it. */
export function orderProgress(supply: SupplyView, unit = "cái", result?: StockProjectionResult | null, planQty?: number): OrderProgress {
  const q = (value: number) => qtyText(value, unit);
  const open = supply.incoming.map((order) => openRow(order, unit));
  const done = (supply.recentOrders ?? []).map((order) => doneRow(order, unit));
  const suggestion = supply.suggestion && supply.suggestion.qty > 0 ? supply.suggestion : null;

  const parts: string[] = [];
  if (open.length) {
    const ordered = open.reduce((sum, row) => sum + row.ordered, 0);
    const received = open.reduce((sum, row) => sum + row.received, 0);
    const remaining = open.reduce((sum, row) => sum + row.remaining, 0);
    parts.push(received > 0
      ? `Đã đặt **${q(ordered)}**${open.length > 1 ? ` qua ${open.length} đơn` : ""}, đã nhận **${q(received)}**, còn **${q(remaining)}** đang chờ về.`
      : `Đã đặt **${q(ordered)}**${open.length > 1 ? ` qua ${open.length} đơn` : ""}, chưa nhận được hàng.`);
  } else parts.push("Hiện chưa có hàng đang về.");
  if (done.length) {
    const total = done.reduce((sum, row) => sum + row.received, 0);
    parts.push(`14 ngày qua đã nhận xong ${done.length > 1 ? `${done.length} đơn` : `đơn ${done[0].poCode}`} (${q(total)}).`);
  }
  if (suggestion) parts.push(open.length ? `Nên **đặt thêm ${q(suggestion.qty)}** ngoài các đơn trên.` : `Nên **đặt ${q(suggestion.qty)}**.`);
  else if (supply.state === "ORDER_LATE" || supply.state === "ORDER_TIGHT") parts.push("Số lượng đã đặt là đủ, chỉ cần hàng về đúng hẹn.");
  else if (supply.state === "COVERED") parts.push("**Chưa cần nhập thêm hàng.**");

  return { lead: parts.join(" "), rows: [...open, ...done], ...buildPlan(supply, unit, result, planQty) };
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
