import type { ReplenishmentItem } from "@/api/ai-insights";
import type { ChartMarker } from "../charts/chart-utils";
import { incomingOrders } from "./explain-replenishment";

/** Vertical markers for the sales chart: when the product may run out, when to order by, and when open orders arrive. */
export function replenishmentMarkers(item: Pick<ReplenishmentItem, "stockoutDate" | "orderByDate" | "details">): ChartMarker[] {
  const markers: ChartMarker[] = [];
  if (item.orderByDate) markers.push({ day: item.orderByDate, label: "Hạn đặt hàng", tone: "info" });
  if (item.stockoutDate) markers.push({ day: item.stockoutDate, label: "Dự kiến hết hàng", tone: "bad" });
  for (const order of incomingOrders(item.details)) markers.push({ day: order.arrivalDate, label: `Hàng về · ${order.poCode}`, tone: order.overdue ? "bad" : "good" });
  return markers;
}
