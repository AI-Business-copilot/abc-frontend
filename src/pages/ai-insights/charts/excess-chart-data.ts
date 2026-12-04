import type { SalesHistory } from "@/api/ai-insights";
import { addDays } from "./chart-utils";
import { shortDay } from "./stock-chart-data";

export const EXCESS_HORIZON_DAYS = 180;

export type ExcessRow = { label: string; day: string; stock: number; arrivals: string[] };
export type ExcessMarker = { key: string; label: string; tone: "good" | "info" };

export interface ExcessChartInput {
  stock: number;
  /** Units sold a day on average over the last 30 days, the pace the alert used. */
  dailyRate: number;
  targetDays: number | null;
  thresholdDays: number | null;
  incoming: SalesHistory["incoming"];
  /** The first day drawn: today. */
  today: string;
}

export interface ExcessChartModel {
  rows: ExcessRow[];
  markers: ExcessMarker[];
  /** Stock held at the reasonable level and at the alert threshold, in units; null when the setting is not known. */
  targetQty: number | null;
  thresholdQty: number | null;
  targetDays: number | null;
  thresholdDays: number | null;
  /** Days until the stock, with what is on order, falls to the reasonable level (0 when it is there already). */
  reachTargetDays: number | null;
  /** Days until everything, with what is on order, would be sold. */
  clearDays: number;
  /** The chart ends before the stock does. */
  cut: boolean;
  keyDates: string[];
  notes: string[];
}

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const pace = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: value < 1 ? 2 : 1 });
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** How long a number of days is in plain words, adding years once it is long enough to feel unreal as days. */
export function longSpan(days: number) {
  return days >= 365 ? `${fmt(days)} ngày (khoảng ${fmt(days / 365)} năm)` : `${fmt(days)} ngày`;
}

/**
 * The stock of an alert about excess stock if sales go on at the recent pace: it falls a little every day, goods already
 * on order add to it, and the lines mark the reasonable level and the alert threshold. Nothing is drawn when there is no
 * stock or no sales to base the pace on.
 */
export function buildExcessChart(input: ExcessChartInput): ExcessChartModel | null {
  const { stock, dailyRate, targetDays, thresholdDays, incoming, today } = input;
  if (!(stock > 0) || !(dailyRate > 0)) return null;

  // An order past its date is counted as arriving tomorrow, as the stock chart does.
  const arrivals = incoming.map((order) => ({ ...order, offset: Math.max(1, daysBetween(today, order.arrivalDate)) }));
  const onOrder = arrivals.reduce((sum, order) => sum + order.qty, 0);
  const total = stock + onOrder;
  const targetQty = targetDays === null ? null : dailyRate * targetDays;
  const thresholdQty = thresholdDays === null ? null : dailyRate * thresholdDays;
  const clearDays = total / dailyRate;
  const reachTargetDays = targetQty === null ? null : Math.max(0, (total - targetQty) / dailyRate);

  const end = Math.min(EXCESS_HORIZON_DAYS, Math.max(14, Math.ceil(clearDays) + 3));
  const rows: ExcessRow[] = [];
  let level = stock;
  for (let offset = 0; offset <= end; offset += 1) {
    const here = arrivals.filter((order) => order.offset === offset);
    if (offset > 0) level = Math.max(0, level + here.reduce((sum, order) => sum + order.qty, 0) - dailyRate);
    const day = addDays(today, offset);
    rows.push({ label: shortDay(day), day, stock: Math.round(level * 10) / 10, arrivals: here.map((order) => `${order.poCode} +${fmt(order.qty)}`) });
  }

  const markers: ExcessMarker[] = arrivals
    .filter((order) => order.offset <= end)
    .map((order) => ({ key: shortDay(addDays(today, order.offset)), label: `${order.poCode} +${fmt(order.qty)}`, tone: "good" as const }));
  const targetOffset = reachTargetDays === null ? null : Math.ceil(reachTargetDays);
  if (targetOffset !== null && targetOffset > 0 && targetOffset <= end) {
    markers.push({ key: shortDay(addDays(today, targetOffset)), label: `Về mức hợp lý ${shortDay(addDays(today, targetOffset))}`, tone: "info" });
  }

  const keyDates = [`Hiện còn ${fmt(stock)} sản phẩm, bán khoảng ${pace(dailyRate)}/ngày.`];
  if (targetQty !== null && targetDays !== null && reachTargetDays !== null) {
    keyDates.push(reachTargetDays === 0
      ? `Tồn cả hàng đang về đã ở mức hợp lý (${fmt(targetDays)} ngày bán).`
      : `Nếu bán đều như vậy, khoảng ${longSpan(Math.ceil(reachTargetDays))} nữa (khoảng ngày ${shortDay(addDays(today, Math.ceil(reachTargetDays)))}) tồn mới về mức hợp lý ${fmt(targetDays)} ngày bán, tức khoảng ${fmt(targetQty)} sản phẩm.`);
  }
  for (const order of arrivals) {
    keyDates.push(`${order.poCode}: ${fmt(order.qty)} sản phẩm về ngày ${shortDay(addDays(today, order.offset))}${order.overdue ? " (đã quá ngày giao, tạm tính ngày mai)" : ""}.`);
  }
  keyDates.push(`Bán hết toàn bộ cần khoảng ${longSpan(Math.ceil(clearDays))}.`);

  const cut = clearDays > end;
  const notes = [
    "Giả định bán đều đúng bằng mức trung bình 30 ngày gần nhất. Nhu cầu thật có thể thay đổi theo mùa hoặc khuyến mãi.",
    ...(cut ? [`Biểu đồ chỉ vẽ ${fmt(EXCESS_HORIZON_DAYS)} ngày đầu; tồn còn nhiều hơn thế.`] : []),
  ];
  return { rows, markers, targetQty, thresholdQty, targetDays, thresholdDays, reachTargetDays, clearDays, cut, keyDates, notes };
}
