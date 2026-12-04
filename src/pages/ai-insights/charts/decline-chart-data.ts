import type { SalesHistory } from "@/api/ai-insights";
import { shortDay } from "./stock-chart-data";

export type DeclineRow = {
  day: string;
  label: string;
  units: number;
  period: "previous" | "recent";
  outOfStock: boolean;
};

export interface PeriodFacts {
  from: string;
  to: string;
  units: number;
  perDay: number;
  outOfStockDays: number;
}

export interface DeclineChartModel {
  rows: DeclineRow[];
  periodDays: number;
  previous: PeriodFacts;
  recent: PeriodFacts;
  /** Percent the latest period fell below the one before it; null when the earlier one sold nothing. */
  dropPct: number | null;
  /** Ranges of consecutive days without stock, by their first and last day, for shading. */
  outOfStockRuns: Array<{ from: string; to: string }>;
  /** What the sales read now says against what the alert stored; true when they differ. */
  differsFromAlert: boolean;
}

const round1 = (value: number) => Math.round(value * 10) / 10;

function facts(days: SalesHistory["days"]): PeriodFacts {
  const units = days.reduce((sum, day) => sum + day.units, 0);
  return {
    from: days[0].day, to: days[days.length - 1].day, units, perDay: units / days.length,
    outOfStockDays: days.filter((day) => day.outOfStock).length,
  };
}

/**
 * The two periods an alert about falling sales compares: the latest `periodDays` days and the same number before them,
 * day by day, with the days that closed without stock. Both periods come from the same series the alert rule read, so
 * their totals are the alert's numbers when the alert is up to date.
 */
export function buildDeclineChart(history: SalesHistory | null | undefined, periodDays: number | null, stored?: { recentUnits: number | null; previousUnits: number | null }): DeclineChartModel | null {
  if (!history || !periodDays || periodDays < 1 || history.days.length < periodDays * 2) return null;
  const days = history.days.slice(-periodDays * 2);
  const previous = facts(days.slice(0, periodDays));
  const recent = facts(days.slice(periodDays));

  const rows: DeclineRow[] = days.map((day, index) => ({
    day: day.day, label: shortDay(day.day), units: day.units, period: index < periodDays ? "previous" : "recent", outOfStock: day.outOfStock,
  }));
  const outOfStockRuns: DeclineChartModel["outOfStockRuns"] = [];
  let runStart = -1;
  rows.forEach((row, index) => {
    if (row.outOfStock && runStart < 0) runStart = index;
    if (!row.outOfStock && runStart >= 0) { outOfStockRuns.push({ from: rows[runStart].label, to: rows[index - 1].label }); runStart = -1; }
  });
  if (runStart >= 0) outOfStockRuns.push({ from: rows[runStart].label, to: rows[rows.length - 1].label });
  const differsFromAlert = Boolean(stored && stored.recentUnits !== null && stored.previousUnits !== null
    && (stored.recentUnits !== recent.units || stored.previousUnits !== previous.units));
  return {
    rows, periodDays, previous, recent,
    dropPct: previous.units > 0 ? round1(((previous.units - recent.units) / previous.units) * 100) : null,
    outOfStockRuns, differsFromAlert,
  };
}
