import type { Insight, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { assumedLanding, openingAction, readDay } from "../supply/supply-text";
import { shortDate } from "./describe-finding";
import { lateTodo, openRun } from "./order-decision";
import { orderProgress, type OpenRow, type OrderProgress } from "./order-progress";
import { ordersOutcome, scheduleView } from "./plan-schedule";
import { qtyText, sellableNow, shortageRuns } from "./stock-summary";

/**
 * Out of stock with goods already on the way (round 3, the last group of tab 1): the owner's question is no longer how much
 * to order but when there is something to sell again, what is off about the orders and what to do about them. So the
 * opening is the orders themselves — one order as one card, several as one list by the day they are counted on — the step
 * to take, and only then, apart, a further order when the server suggests one. Every day and figure is the server's (the
 * live supply, its walk and its shortage runs); nothing here says the goods on the way end the shortage unless the walk
 * shows it.
 */

export type Badge = { text: string; tone: "bad" | "warn" | "neutral" };
export type OneOrder = {
  poId: string; poCode: string; supplier: string | null; badge: Badge;
  facts: Array<{ label: string; value: string }>;
  /** What the day rests on, said where the day is read. */
  notes: string[];
};
export type OutOfStock = {
  /** "Đang chờ nhận 48 cái từ 3 đơn nhập hàng." — several orders only; one order's card says its quantity itself. */
  lead: string | null;
  /** One order: its card. Several: the list of the order progress, with what is off about them in a line. */
  one: OneOrder | null;
  many: OrderProgress | null;
  /** When there is something to sell again, or why that is not known. */
  back: string[];
  todo: { text: string; order: { poId: string; poCode: string } | null; closeShort: { poId: string; poCode: string } | null };
  /** The next order after these, in a line or two, when nothing more is suggested now. `cond`: the days rest on a delivery
   * day only assumed or estimated, said once over them so they do not read as a fixed schedule. */
  next: { cond: string | null; lines: string[] };
  /** A further order: the server's quantity and when it would land; or, without one, what the state says without making one up. */
  more: { qty: string; reason: string; landing: string } | { story: string } | null;
};

const BADGES: Record<OpenRow["status"], Badge> = {
  OVERDUE: { text: "Quá ngày giao", tone: "bad" },
  PAST_ESTIMATE: { text: "Đã qua ngày nhận ước tính", tone: "warn" },
  NO_DATE: { text: "Chưa ghi nhận ngày giao", tone: "warn" },
  PARTIAL: { text: "Đã nhận một phần", tone: "neutral" },
  WAITING: { text: "Chưa đến ngày giao", tone: "neutral" },
  DONE: { text: "Đã nhận đủ", tone: "neutral" },
  CLOSED_SHORT: { text: "Đã đóng", tone: "neutral" },
};
const LATER = "Nếu giao muộn hơn, thời gian thiếu hàng có thể kéo dài.";

/** Nothing can be sold and some order still has goods to come: this layout, not the one of ordering. */
export function isOutOfStockWithOrders(supply: SupplyView | null | undefined): supply is SupplyView {
  return Boolean(supply && supply.state !== "COVERED" && sellableNow(supply) <= 0 && supply.incoming.some((order) => order.qty > 0));
}

/** The day after the run short from today, when the walk ends it in the forecast. */
function backDay(supply: SupplyView): string | null {
  const run = supply.shortage?.now.periods[0] ?? null;
  if (!run || !readDay(supply) || run.fromOffset !== 0 || openRun(supply, run)) return null;
  return addDays(run.to.slice(0, 10), 1);
}

/** The order's day is not one the supplier gave: only assumed for the stock, or the system's estimate. */
const unsure = (row: OpenRow) => row.assumed || row.status === "NO_DATE" || row.status === "PAST_ESTIMATE";

function oneOrder(row: OpenRow, supply: SupplyView, unit: string, back: string | null): OneOrder {
  const q = (value: number) => qtyText(value, unit);
  const own = supply.incoming.find((order) => order.poId === row.poId)?.arrivalDate?.slice(0, 10) ?? null;
  const facts: OneOrder["facts"] = [];
  if (row.received !== null && row.received > 0) facts.push({ label: "Đã nhận", value: row.ordered !== null ? `${row.received.toLocaleString("vi-VN")}/${q(row.ordered)}` : q(row.received) });
  facts.push({ label: "Còn chờ nhận", value: q(row.remaining) });
  if (own) {
    const label = row.status === "OVERDUE" ? "Ngày hẹn giao" : row.status === "PAST_ESTIMATE" || row.status === "NO_DATE" ? "Ngày nhận ước tính"
      : row.status === "PARTIAL" ? "Dự kiến nhận phần còn lại" : "Dự kiến nhận";
    facts.push({ label, value: shortDate(own) });
  } else facts.push({ label: "Ngày nhận", value: "Chưa xác định" });
  const notes: string[] = [];
  // The walk has goods to sell again the very day the order is only assumed to land: say that, on its condition.
  const sellsAgain = back !== null && row.day === back && unsure(row)
    ? `Nếu hàng về ngày ${shortDate(back)} như hệ thống tạm tính, dự kiến có hàng bán trở lại từ ngày này. ${LATER}` : null;
  if (sellsAgain && row.status === "NO_DATE") {
    notes.push(`Ngày ${shortDate(back!)} do hệ thống ước tính, chưa phải ngày nhà cung cấp xác nhận.`, sellsAgain);
  } else if (sellsAgain) {
    notes.push(sellsAgain);
  } else if (row.assumed && row.day && (row.status === "OVERDUE" || row.status === "PAST_ESTIMATE")) {
    notes.push(`Hệ thống tạm tính nhận hàng ngày ${shortDate(row.day)}. ${LATER}`);
  } else if (row.status === "NO_DATE") {
    notes.push(row.assumed && row.day
      ? `Hệ thống tạm dùng ngày ${shortDate(row.day)} để tính tồn kho, chưa phải ngày nhà cung cấp xác nhận. ${LATER}`
      : `Ngày nhận do hệ thống ước tính theo thời gian giao thường lệ, chưa phải ngày nhà cung cấp xác nhận. ${LATER}`);
  } else if (row.assumed && row.day && own && row.day !== own) {
    notes.push(`Hàng giao ngày ${shortDate(own)} được tính có để bán từ ${shortDate(row.day)}.`);
  }
  // The badge for an order past its day stays "Quá ngày giao" even with part of it in: that is what asks to be dealt with.
  return { poId: row.poId, poCode: row.poCode, supplier: row.supplierName, badge: BADGES[row.status], facts, notes };
}

/** When the walk has something to sell again: the end of the run short from today, said with the day it rests on. */
function backLines(supply: SupplyView, said: boolean): string[] {
  const run = supply.shortage?.now.periods[0] ?? null;
  const today = readDay(supply);
  if (!run || !today || run.fromOffset !== 0) return [];
  if (openRun(supply, run)) return [`Chưa dự kiến có hàng bán trở lại trong kỳ dự báo (đến ${shortDate(run.to)}).`];
  const back = addDays(run.to.slice(0, 10), 1);
  // The card already said goods are to sell again that day, on its condition: nothing to add.
  if (said) return [];
  const landing = assumedLanding(supply);
  if (landing && landing.day === back) {
    const who = landing.orders.length > 1 ? "các đơn" : `đơn ${landing.orders[0].poCode}`;
    return [`Nếu ${who} về ngày ${shortDate(back)} như hệ thống tạm tính, dự kiến có hàng bán trở lại từ ngày này. ${LATER}`];
  }
  return [`Dự kiến có hàng bán trở lại từ ${shortDate(back)}.`];
}

/** The step to take about the orders: by what is off about the one order, or the step said for several. */
function todoOf(supply: SupplyView, progress: OrderProgress): OutOfStock["todo"] {
  const close = progress.open.find((row) => row.closeHint) ?? null;
  const closeShort = close ? { poId: close.poId, poCode: close.poCode } : null;
  if (progress.open.length === 1) {
    const row = progress.open[0];
    const text = row.status === "OVERDUE" ? "Liên hệ nhà cung cấp để xác nhận lại ngày giao."
      : row.status === "PAST_ESTIMATE" || row.status === "NO_DATE" ? "Liên hệ nhà cung cấp để xác nhận ngày giao."
        : "Liên hệ nhà cung cấp để hỏi khả năng giao sớm hơn.";
    return { text, order: { poId: row.poId, poCode: row.poCode }, closeShort };
  }
  const pick = openingAction(supply);
  return {
    text: supply.state === "ORDER_LATE" ? lateTodo(supply) : "Liên hệ nhà cung cấp để kiểm tra ngày giao của các đơn đang chờ.",
    order: pick ? { poId: pick.poId, poCode: pick.poCode } : null, closeShort,
  };
}

/** After these orders: when the stock runs short again and the day to order next, as the plan reads them. */
function nextLines(supply: SupplyView, result: StockProjectionResult | null | undefined, assumed: boolean): OutOfStock["next"] {
  const lines: string[] = [];
  const { laterRun } = shortageRuns(supply);
  if (laterRun) lines.push(`${assumed ? "Dự kiến" : "Sau khi nhận hàng, dự kiến"} thiếu hàng lại từ ${shortDate(laterRun.from)} nếu không nhập thêm.`);
  const today = readDay(supply);
  const pair = today ? scheduleView(ordersOutcome(result, supply, today), "cái", true).pair : null;
  // arriveNote is set when the mark is the day the shelf empties, not the reserve.
  if (pair) lines.push(`Nên đặt tiếp ngày ${pair.orderOn} để nhận chậm nhất ${pair.arriveBy}, ${pair.arriveNote ? "trước ngày dự kiến hết hàng" : "nhằm duy trì mức dự phòng"}.`);
  return { cond: assumed && lines.length > 0 ? "Theo lịch nhận hàng tạm tính:" : null, lines };
}

/** When goods ordered today land, as the server walks them (an older server: its rule, max(1, lead)). */
function newLanding(supply: SupplyView): string {
  const today = readDay(supply);
  const lead = supply.suggestion?.leadTimeDays ?? null;
  const lands = supply.shortage ? supply.shortage.orderArrivalOffset : lead === null ? null : Math.max(1, lead);
  return today && lands !== null ? `Nếu đặt hôm nay, dự kiến nhận đơn mới ngày ${shortDate(addDays(today, lands))}.` : "Chưa xác định ngày nhận đơn mới.";
}

export function outOfStock(finding: Insight, result: StockProjectionResult | null | undefined, unit: string): OutOfStock | null {
  const supply = finding.supply;
  if (!isOutOfStockWithOrders(supply)) return null;
  const progress = orderProgress(supply, unit, result);
  if (!progress.waiting) return null;
  const back = backDay(supply);
  const single = progress.open.length === 1 ? oneOrder(progress.open[0], supply, unit, back) : null;
  // The card already says when goods sell again (its day only assumed or estimated): the return to sale is not said again.
  const first = progress.open[0];
  const said = Boolean(single && back !== null && first.day === back && unsure(first));
  const suggestion = supply.suggestion && supply.suggestion.qty > 0 ? supply.suggestion : null;
  const more: OutOfStock["more"] = suggestion
    ? { qty: qtyText(suggestion.qty, unit), reason: "Lượng hàng đang về chưa đủ với nhu cầu và mức dự phòng sắp tới.", landing: newLanding(supply) }
    // A state that asks for more without a quantity: said as it is, no quantity made up from missing data.
    : supply.state === "ORDER_PARTIAL" ? { story: "Nên nhập thêm hàng, nhưng chưa đủ số liệu để xác định cần bổ sung bao nhiêu." } : null;
  return {
    lead: single ? null : `Đang chờ nhận ${progress.waiting.qty} từ ${progress.waiting.orders} đơn nhập hàng.`,
    one: single, many: single ? null : progress,
    back: backLines(supply, said),
    todo: todoOf(supply, progress),
    next: more ? { cond: null, lines: [] } : nextLines(supply, result, progress.open.some(unsure)),
    more,
  };
}
