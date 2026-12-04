import type { SalesHistory } from "@/api/ai-insights";
import { money } from "@/pages/purchases/shared";
import { addDays } from "./chart-utils";
import type { Milestone } from "./milestones";
import { shortDay } from "./stock-chart-data";

export type SlowRow = { day: string; label: string; units: number; outOfStock: boolean };

export interface SlowChartModel {
  rows: SlowRow[];
  /** The last day in the window with a sale; null when nothing sold in it. */
  lastSale: { label: string; day: string; units: number } | null;
  /** Days from the last sale to the end of the window, or the whole window when nothing sold. */
  quietDays: number;
  /** The label of the first quiet day; null when the last day had a sale. */
  quietFrom: string | null;
  recent: { days: number; units: number; from: string };
  windowUnits: number;
  outOfStockRuns: Array<{ from: string; to: string }>;
}

/** Sales day by day for an alert about slow sales: when the last sale was, how long it has been quiet and what the last 30 days sold. */
export function buildSlowChart(history: SalesHistory | null | undefined): SlowChartModel | null {
  if (!history || history.days.length < 2) return null;
  const rows: SlowRow[] = history.days.map((day) => ({ day: day.day, label: shortDay(day.day), units: day.units, outOfStock: day.outOfStock }));
  let lastIndex = -1;
  rows.forEach((row, index) => { if (row.units > 0) lastIndex = index; });
  const recentDays = Math.min(30, rows.length);
  const recentRows = rows.slice(-recentDays);

  const outOfStockRuns: SlowChartModel["outOfStockRuns"] = [];
  let runStart = -1;
  rows.forEach((row, index) => {
    if (row.outOfStock && runStart < 0) runStart = index;
    if (!row.outOfStock && runStart >= 0) { outOfStockRuns.push({ from: rows[runStart].label, to: rows[index - 1].label }); runStart = -1; }
  });
  if (runStart >= 0) outOfStockRuns.push({ from: rows[runStart].label, to: rows[rows.length - 1].label });

  const quietDays = rows.length - 1 - lastIndex;
  return {
    rows,
    lastSale: lastIndex < 0 ? null : { label: rows[lastIndex].label, day: rows[lastIndex].day, units: rows[lastIndex].units },
    quietDays,
    quietFrom: lastIndex === rows.length - 1 ? null : rows[lastIndex + 1].label,
    recent: { days: recentDays, units: recentRows.reduce((sum, row) => sum + row.units, 0), from: recentRows[0].label },
    windowUnits: rows.reduce((sum, row) => sum + row.units, 0),
    outOfStockRuns,
  };
}

export interface SlowMilestoneInput {
  /** The day the dates are counted to: today. */
  today: string;
  neverSold: boolean;
  /** Days since the last sale, from the alert or the live read; null when it never sold. */
  daysWithoutSale: number | null;
  /** The day of the last sale when the sales read has it; otherwise it is worked out from the days without sale. */
  lastSale: { day: string; units: number } | null;
  /** Days with no sale from which the alert is raised, and the units sold in 30 days at or under which it is raised. */
  noSaleDays: number | null;
  maxUnits: number | null;
  sold30: number | null;
  ageDays: number | null;
  stock: number | null;
  cost: number | null;
}

export interface SlowMilestones {
  milestones: Milestone[];
  /** The day the quiet period reached the limit the alert uses; null when it has not, or the limit is unknown. */
  thresholdDay: string | null;
}

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

/**
 * The dates that matter for an alert about slow sales: the last sale, the day the quiet period reached the limit the alert
 * uses, and today with how long it has been quiet. A product that never sold has only when it was created and today.
 */
export function buildSlowMilestones(input: SlowMilestoneInput): SlowMilestones {
  const { today, neverSold, daysWithoutSale, noSaleDays, maxUnits, sold30, ageDays, stock, cost } = input;
  const held = stock !== null && cost !== null && stock > 0 ? `đang giữ ${money(stock * cost)} vốn` : stock !== null ? `tồn ${fmt(stock)}` : undefined;

  if (neverSold) {
    const milestones: Milestone[] = [];
    if (ageDays !== null) milestones.push({ key: "created", day: addDays(today, -ageDays), title: "Có trong hệ thống", value: "Chưa bán lần nào", tone: "info" });
    milestones.push({ key: "now", day: today, title: "Hôm nay", value: ageDays === null ? "Chưa bán lần nào" : `Chưa bán sau ${fmt(ageDays)} ngày`, note: held, tone: "bad" });
    return { milestones, thresholdDay: null };
  }

  const lastDay = input.lastSale?.day ?? (daysWithoutSale === null ? null : addDays(today, -daysWithoutSale));
  const crossed = daysWithoutSale !== null && noSaleDays !== null && daysWithoutSale >= noSaleDays;
  const thresholdDay = crossed && lastDay ? addDays(lastDay, noSaleDays) : null;
  const milestones: Milestone[] = [];
  if (lastDay) {
    milestones.push({ key: "last", day: lastDay, title: "Lần bán gần nhất", value: input.lastSale ? `Bán ${fmt(input.lastSale.units)}` : undefined, note: input.lastSale ? undefined : "trước 60 ngày gần nhất", tone: "info" });
  }
  if (thresholdDay && noSaleDays !== null) {
    milestones.push({ key: "threshold", day: thresholdDay, title: "Bắt đầu bị báo", value: `${fmt(noSaleDays)} ngày chưa bán`, note: "chạm ngưỡng báo", tone: "discount" });
  }
  milestones.push({
    key: "now", day: today, title: "Hôm nay",
    value: crossed || sold30 === null ? (daysWithoutSale === null ? "—" : `Đã ${fmt(daysWithoutSale)} ngày chưa bán`) : `30 ngày bán ${fmt(sold30)}`,
    note: crossed || maxUnits === null ? held : `báo khi bán từ ${fmt(maxUnits)} trở xuống`,
    tone: "bad",
  });
  return { milestones, thresholdDay };
}
