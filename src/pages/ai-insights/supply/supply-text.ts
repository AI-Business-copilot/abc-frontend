import type { IncomingOrder, SupplyState, SupplyView } from "@/api/ai-insights";
import { formatDate } from "../today/describe-finding";

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

export const SUPPLY_STATE_LABELS: Record<SupplyState, string> = {
  NEEDS_ORDER: "Chưa có đơn nhập",
  ORDER_LATE: "Đơn nhập về trễ",
  ORDER_PARTIAL: "Đã đặt, còn thiếu",
  ORDER_TIGHT: "Đã đặt, về sát ngày hết",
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

/** One sentence on what the orders on the way mean for the product right now. */
export function supplyHeadline(supply: SupplyView): string {
  const onOrder = fmt(supply.onOrder);
  const more = supply.suggestion ? fmt(supply.suggestion.qty) : null;
  switch (supply.state) {
    case "NEEDS_ORDER":
      return "Chưa có đơn nhập nào đang về.";
    case "ORDER_LATE":
      return `Đã đặt ${onOrder} sản phẩm nhưng hàng về sau ngày dự kiến hết hàng${supply.gapDays ? `, có thể thiếu hàng khoảng ${fmt(supply.gapDays)} ngày` : ""}. Hãy xác nhận ngày giao với nhà cung cấp.`;
    case "ORDER_PARTIAL":
      return `Đã đặt ${onOrder} sản phẩm nhưng chưa đủ${more ? `; nên nhập thêm ${more}` : ""}.`;
    case "ORDER_TIGHT":
      return `Đã đặt ${onOrder} sản phẩm; hàng về trước ngày hết nhưng còn sát. Hãy theo dõi ngày giao.`;
    case "COVERED":
      return supply.coveredBy === "ORDER" ? `Hàng đang về (${onOrder} sản phẩm) đã đủ cho thời gian tới.` : "Tồn kho hiện đủ cho thời gian tới.";
  }
}

/** What to consider doing, by state. */
export function supplyTodo(state: SupplyState): string {
  switch (state) {
    case "NEEDS_ORDER": return "Kiểm tra tồn và cân nhắc nhập thêm";
    case "ORDER_LATE": return "Giục nhà cung cấp giao sớm hoặc cân nhắc nhập thêm từ nơi khác";
    case "ORDER_PARTIAL": return "Cân nhắc nhập thêm phần còn thiếu";
    case "ORDER_TIGHT": return "Theo dõi ngày giao hàng của đơn đang về";
    case "COVERED": return "Chưa cần nhập thêm lúc này";
  }
}

export function incomingLine(order: IncomingOrder): string {
  return `${order.poCode}: ${fmt(order.qty)} sản phẩm, dự kiến về ${formatDate(order.arrivalDate)}${order.overdue ? " (đã quá ngày giao)" : ""}`;
}

/** When the stock and orders were read, and how far the sales forecast goes, so the owner knows which part is live. */
export function supplyStamp(supply: SupplyView): string {
  const read = new Date(supply.evaluatedAt);
  const time = Number.isNaN(read.getTime()) ? null
    : new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", hour: "2-digit", minute: "2-digit" }).format(read);
  const forecast = supply.forecastAsOf ? `Dự báo bán tính đến hết ${formatDate(supply.forecastAsOf)}` : null;
  return [time ? `Tồn kho và đơn đang về cập nhật lúc ${time}` : null, forecast].filter(Boolean).join(" · ");
}
