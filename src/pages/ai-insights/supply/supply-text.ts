import type { IncomingOrder, SupplyState, SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { formatDate, type FindingAction } from "../today/describe-finding";

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

/**
 * ORDER_TIGHT: the goods on the way all land before the stock runs out, but that day (counting them) is not far past the
 * time a new order takes. Said wherever the state is explained, without claiming the order on the way lands late.
 */
export const TIGHT_TEXT = "Hàng đang về dự kiến đáp ứng nhu cầu trong thời gian gần, nhưng cửa hàng cần theo dõi kế hoạch nhập đợt tiếp theo.";

export const SUPPLY_STATE_LABELS: Record<SupplyState, string> = {
  NEEDS_ORDER: "Chưa đặt hàng",
  ORDER_LATE: "Đơn hàng về trễ",
  ORDER_PARTIAL: "Đơn hàng chưa đủ",
  ORDER_TIGHT: "Cần theo dõi kế hoạch nhập hàng",
  COVERED: "Đã đủ hàng",
};

/** Whether stock or the orders on the way already cover the product, so nothing is left to do. */
export const isCovered = (item: { supply: SupplyView | null }) => item.supply?.state === "COVERED";

/** Whether the owner still has to deal with the product: not covered (the stored status when it could not be re-read). */
export const needsAction = (item: { supply: SupplyView | null; status: string }) =>
  item.supply ? item.supply.state !== "COVERED" : item.status === "PENDING";

/** Whether there is a quantity left to order, so the product can go in an order. */
export const isOrderable = (item: { supply: SupplyView | null; status: string; suggestedQty: number }) =>
  needsAction(item) && item.suggestedQty > 0;

/**
 * One sentence on what the orders on the way mean for the product right now. The compact form is for a card that already
 * shows the gap in days and the quantity still to order, so it leaves those two out.
 */
export function supplyHeadline(supply: SupplyView, compact = false): string {
  const onOrder = fmt(supply.onOrder);
  const more = supply.suggestion ? fmt(supply.suggestion.qty) : null;
  switch (supply.state) {
    case "NEEDS_ORDER":
      return "Chưa có đơn nhập nào đang về.";
    case "ORDER_LATE":
    {
      // A gap that ends on a day only assumed is said with that assumption, never as a number of days that holds anyway.
      const assumed = compact ? null : assumedGap(supply);
      if (assumed) return `Đã đặt ${onOrder} sản phẩm nhưng chưa có ngày nhận chắc chắn; ${assumed}. Hãy xác nhận ngày giao với nhà cung cấp.`;
      return `Đã đặt ${onOrder} sản phẩm nhưng hàng về sau ngày dự kiến hết hàng${!compact && supply.gapDays ? `, có thể thiếu hàng khoảng ${fmt(supply.gapDays)} ngày` : ""}. Hãy xác nhận ngày giao với nhà cung cấp.`;
    }
    case "ORDER_PARTIAL":
      return `Đã đặt ${onOrder} sản phẩm nhưng chưa đủ${!compact && more ? `; nên nhập thêm ${more}` : ""}.`;
    case "ORDER_TIGHT":
      return TIGHT_TEXT;
    case "COVERED":
      return supply.coveredBy === "ORDER" ? `Hàng đang về (${onOrder} sản phẩm) đã đủ cho thời gian tới.` : "Tồn kho hiện đủ cho thời gian tới.";
  }
}

const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/**
 * The orders that end the first shortage, when their day is only assumed (past their day, or never given one), with the
 * day the server counts them landing (a late one tomorrow at the earliest). Null when the goods that end it have a day of
 * their own, or the server did not say which goods end it.
 */
export function assumedLanding(supply: SupplyView): { day: string; orders: SupplyView["incoming"] } | null {
  const today = readDay(supply);
  if (supply.restockSource !== "OPEN_PO" || supply.restockInDays === null || !today) return null;
  const orders = supply.incoming.filter((po) => po.qty > 0 && (po.overdue || po.estimatedArrival)
    && Math.max(1, dayDiff(today, po.arrivalDate.slice(0, 10))) === supply.restockInDays);
  return orders.length ? { day: addDays(today, supply.restockInDays), orders } : null;
}

/** The gap of an order on the way said with the day it is only assumed to land; null when that day is a real one. */
function assumedGap(supply: SupplyView): string | null {
  const landing = assumedLanding(supply);
  if (!landing) return null;
  const run = supply.gapDays !== null && supply.gapDays > 0 ? supply.shortage?.now.periods[0] ?? null : null;
  return run
    ? `nếu hàng về ngày ${dm(landing.day)} như hệ thống tạm tính, có thể thiếu hàng ${run.from === run.to ? `trong ngày ${dm(run.from)}` : `từ ${dm(run.from)} đến ${dm(run.to)}`}`
    : "ngày nhận hàng chỉ là tạm tính nên chưa xác định được thời gian thiếu hàng";
}

/** What to consider doing, by state. */
export function supplyTodo(state: SupplyState): string {
  switch (state) {
    case "NEEDS_ORDER": return "Kiểm tra tồn và cân nhắc nhập thêm";
    case "ORDER_LATE": return "Giục nhà cung cấp giao sớm hoặc cân nhắc nhập thêm từ nơi khác";
    case "ORDER_PARTIAL": return "Cân nhắc nhập thêm phần còn thiếu";
    case "ORDER_TIGHT": return "Theo dõi kế hoạch nhập đợt tiếp theo";
    case "COVERED": return "Chưa cần nhập thêm lúc này";
  }
}

/** The order to watch: one already past its date first, otherwise the one arriving first. */
function watchedOrder(supply: SupplyView): IncomingOrder | undefined {
  return [...supply.incoming].sort((a, b) => Number(b.overdue) - Number(a.overdue) || a.arrivalDate.localeCompare(b.arrivalDate))[0];
}

/**
 * The buttons that fit where the product stands, the main one first. Ordering is offered only where there is a quantity
 * left to order, so the replenishment page always has a suggestion to show; an order that is late or tight is watched first.
 */
export function supplyActions(supply: SupplyView, variantId: string): FindingAction[] {
  const order = watchedOrder(supply);
  const watch: FindingAction[] = order ? [{ label: `Xem đơn ${order.poCode}`, to: `/purchases/${order.poId}` }] : [];
  const orderMore: FindingAction[] = supply.suggestion && supply.suggestion.qty > 0
    ? [{ label: supply.onOrder > 0 ? "Nhập thêm" : "Nhập hàng", to: `/app/replenishment?variant=${variantId}` }]
    : [];
  switch (supply.state) {
    case "NEEDS_ORDER":
    case "ORDER_PARTIAL": return orderMore.length ? orderMore : watch;
    case "ORDER_LATE":
    case "ORDER_TIGHT": return [...watch, ...orderMore];
    case "COVERED": return watch;
  }
}

/** Why there is no order button on a product that still needs stock. */
export function noSuggestionNote(supply: SupplyView): string | null {
  return (supply.state === "NEEDS_ORDER" || supply.state === "ORDER_PARTIAL") && !(supply.suggestion && supply.suggestion.qty > 0)
    ? "Chưa đủ dữ liệu dự báo để gợi ý số lượng nhập."
    : null;
}

export function incomingLine(order: IncomingOrder): string {
  return `${order.poCode}: ${fmt(order.qty)} sản phẩm, dự kiến về ${formatDate(order.arrivalDate)}${order.overdue ? " (đã quá ngày giao)" : ""}`;
}

/** The clock time (shop time zone) the stock and the orders were read, or null when the stamp cannot be read. */
export function evaluatedTime(supply: SupplyView): string | null {
  const read = new Date(supply.evaluatedAt);
  return Number.isNaN(read.getTime()) ? null
    : new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" }).format(read);
}

/** The shop's calendar day (YYYY-MM-DD) on which the stock was read; null when the stamp cannot be read. */
export function readDay(supply: SupplyView): string | null {
  const read = new Date(supply.evaluatedAt);
  return Number.isNaN(read.getTime())
    ? null
    : new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit", day: "2-digit" }).format(read);
}

/** "nên đặt trước 05/12/2026", or "nên đặt ngay hôm nay" once that day is today or has passed. */
export function orderByPhrase(supply: SupplyView): string | null {
  const date = supply.suggestion?.orderByDate;
  if (!date) return null;
  const today = readDay(supply);
  return today !== null && date.slice(0, 10) <= today ? "nên đặt ngay hôm nay" : `nên đặt trước ${formatDate(date)}`;
}

/** When ordering today is already too late to avoid a gap: how long the stock lasts, when goods could come and the gap that is left. */
export function lateOrderNote(supply: SupplyView): string | null {
  const suggestion = supply.suggestion;
  const today = readDay(supply);
  if (!suggestion?.orderByDate || today === null || suggestion.orderByDate.slice(0, 10) > today) return null;
  const { gapDays, stockoutInDays } = supply;
  const lead = suggestion.leadTimeDays;
  if (gapDays === null || gapDays <= 0 || stockoutInDays === null || lead === null) return null;
  // The gap is the one before an order on the way whose day is only assumed: it is not the new order's, and not sure.
  if (assumedLanding(supply)) return null;
  return `Đã trễ: tồn chỉ đủ khoảng ${fmt(stockoutInDays)} ngày nhưng hàng mới về sau khoảng ${fmt(lead)} ngày, nên dù đặt hôm nay vẫn có thể thiếu hàng khoảng ${fmt(gapDays)} ngày. Hãy hỏi nhà cung cấp có giao nhanh hơn được không.`;
}

/** When the stock and orders were read, and how far the sales forecast goes, so the owner knows which part is live. */
export function supplyStamp(supply: SupplyView): string {
  const time = evaluatedTime(supply);
  const forecast = supply.forecastAsOf ? `Dự báo dựa trên số bán đến hết ${formatDate(supply.forecastAsOf)}` : null;
  return [time ? `Tồn kho và đơn đang về cập nhật lúc ${time}` : null, forecast].filter(Boolean).join(" · ");
}
