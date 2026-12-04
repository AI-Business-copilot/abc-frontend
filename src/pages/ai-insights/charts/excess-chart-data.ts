import type { SalesHistory } from "@/api/ai-insights";
import { addDays } from "./chart-utils";
import type { Milestone } from "./milestones";
import { shortDay } from "./stock-chart-data";

export const EXCESS_HORIZON_DAYS = 180;
/** The time frame the owner is shown a selling pace for: how fast it would have to sell to get back to the reasonable level in this many days. */
export const PACE_GOAL_DAYS = 60;

export type ExcessRow = { label: string; day: string; stock: number; arrivals: string[] };
/** An order on its day, drawn as a vertical line. */
export type ExcessMarker = { key: string; label: string };

export interface ExcessChartInput {
  stock: number;
  /** Units sold a day on average over the last 30 days, the pace the alert used. */
  dailyRate: number;
  targetDays: number | null;
  incoming: SalesHistory["incoming"];
  /** The first day drawn: today. */
  today: string;
}

export interface ExcessChartModel {
  rows: ExcessRow[];
  markers: ExcessMarker[];
  milestones: Milestone[];
  /** Stock held at the reasonable level, in units; null when the setting is not known. */
  targetQty: number | null;
  targetDays: number | null;
  /** What is held above the reasonable level today, in units. */
  excessNow: number | null;
  /** Highest stock drawn, where the band of the excess ends. */
  peak: number;
  /** The point where the line meets the reasonable level, when that is within what is drawn. */
  targetMark: { key: string; stock: number } | null;
  /** Days until the stock, with what is on order, falls to the reasonable level (0 when it is there already). */
  reachTargetDays: number | null;
  /** Days until everything, with what is on order, would be sold. */
  clearDays: number;
  /** How fast it would have to sell to reach the reasonable level within `PACE_GOAL_DAYS`, as a sentence; null when the recent pace gets there in time. */
  paceGoal: string | null;
  /** Sentences for the chart's text description. */
  keyDates: string[];
}

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const pace = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: value < 1 ? 2 : 1 });
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** How long a number of days is in plain words, adding years once it is long enough to feel unreal as days. */
export function longSpan(days: number) {
  return days >= 365 ? `${fmt(days)} ngày (khoảng ${fmt(days / 365)} năm)` : `${fmt(days)} ngày`;
}

/**
 * The stock of an alert about excess stock if sales go on at the recent pace, with the dates that matter: today, each order
 * on its way, when the stock falls to the reasonable level and when everything would be sold. The line is drawn until a little
 * after it reaches the reasonable level; the day everything sells is only given as a date, since it can be years away.
 * Nothing is drawn when there is no stock or no sales to base the pace on.
 */
export function buildExcessChart(input: ExcessChartInput): ExcessChartModel | null {
  const { stock, dailyRate, targetDays, incoming, today } = input;
  if (!(stock > 0) || !(dailyRate > 0)) return null;

  // An order past its date is counted as arriving tomorrow, as the stock chart does.
  const arrivals = incoming.map((order) => ({ ...order, offset: Math.max(1, daysBetween(today, order.arrivalDate)) }));
  const onOrder = arrivals.reduce((sum, order) => sum + order.qty, 0);
  const total = stock + onOrder;
  const targetQty = targetDays === null ? null : dailyRate * targetDays;
  const clearDays = total / dailyRate;
  const reachTargetDays = targetQty === null ? null : Math.max(0, (total - targetQty) / dailyRate);

  const basis = reachTargetDays !== null && reachTargetDays > 0 ? reachTargetDays : clearDays;
  const end = Math.min(EXCESS_HORIZON_DAYS, Math.max(14, Math.ceil(basis * 1.15) + 2));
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
    .map((order) => ({ key: shortDay(addDays(today, order.offset)), label: `${order.poCode} +${fmt(order.qty)}` }));
  const targetOffset = reachTargetDays === null ? null : Math.ceil(reachTargetDays);
  const targetMark = targetOffset !== null && targetOffset > 0 && targetOffset <= end ? { key: rows[targetOffset].label, stock: rows[targetOffset].stock } : null;

  const milestones: Milestone[] = [
    { key: "now", day: today, title: "Hôm nay", value: `Tồn ${fmt(stock)}`, note: `đủ bán khoảng ${fmt(Math.round(stock / dailyRate))} ngày`, tone: "now" },
    ...arrivals.map((order) => ({
      key: `arrival-${order.poCode}`, day: addDays(today, order.offset), title: "Hàng về", value: `+${fmt(order.qty)}`,
      note: `${order.poCode}${order.overdue ? " · quá ngày giao" : ""}`, tone: "discount" as const,
    })),
  ];
  if (targetQty !== null && targetOffset !== null && targetOffset > 0) {
    milestones.push({ key: "target", day: addDays(today, targetOffset), title: "Về mức hợp lý", value: `Còn khoảng ${fmt(targetQty)}`, note: `sau ${longSpan(targetOffset)}`, tone: "good" });
  }
  const clearOffset = Math.ceil(clearDays);
  milestones.push({ key: "clear", day: addDays(today, clearOffset), title: "Bán hết", value: "Hết hàng", note: `sau ${longSpan(clearOffset)}`, tone: "info" });
  milestones.sort((a, b) => (a.day === b.day ? (a.key === "now" ? -1 : b.key === "now" ? 1 : 0) : a.day.localeCompare(b.day)));

  const keyDates = [`Hiện còn ${fmt(stock)} sản phẩm, bán khoảng ${pace(dailyRate)}/ngày.`];
  if (targetQty !== null && targetDays !== null && reachTargetDays !== null) {
    keyDates.push(reachTargetDays === 0
      ? `Tồn cả hàng đang về đã ở mức hợp lý (${fmt(targetDays)} ngày bán).`
      : `Nếu bán đều như vậy, khoảng ${longSpan(Math.ceil(reachTargetDays))} nữa (khoảng ngày ${shortDay(addDays(today, Math.ceil(reachTargetDays)))}) tồn mới về mức hợp lý ${fmt(targetDays)} ngày bán, tức khoảng ${fmt(targetQty)} sản phẩm.`);
  }
  for (const order of arrivals) keyDates.push(`${order.poCode}: ${fmt(order.qty)} sản phẩm về ngày ${shortDay(addDays(today, order.offset))}${order.overdue ? " (đã quá ngày giao, tạm tính ngày mai)" : ""}.`);
  keyDates.push(`Bán hết toàn bộ cần khoảng ${longSpan(clearOffset)}.`);

  let paceGoal: string | null = null;
  if (targetQty !== null && reachTargetDays !== null && reachTargetDays > PACE_GOAL_DAYS) {
    const needed = (total - targetQty) / PACE_GOAL_DAYS;
    paceGoal = `Muốn về mức hợp lý trong ${PACE_GOAL_DAYS} ngày cần bán khoảng ${pace(needed)} sản phẩm/ngày, gấp ${fmt(needed / dailyRate)} lần hiện nay (${pace(dailyRate)}/ngày).`;
  }

  return {
    rows, markers, milestones, targetQty, targetDays,
    excessNow: targetQty === null ? null : Math.max(0, Math.round(stock - targetQty)),
    peak: Math.max(...rows.map((row) => row.stock)), targetMark, reachTargetDays, clearDays, paceGoal, keyDates,
  };
}
