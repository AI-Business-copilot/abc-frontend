import type { SalesHistory } from "@/api/ai-insights";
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
