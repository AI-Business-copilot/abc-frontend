import type { ForecastDetail } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";

export interface DemandRow {
  key: "d7" | "d14" | "d28";
  label: string;
  from: string;
  to: string;
  /** Expected sales over the window, in whole units. */
  expected: number;
  /** The range the sales are 80% likely to fall in; null when the forecast has no range. */
  low: number | null;
  high: number | null;
  /** Days of the window the shop is closed, when the forecast counts no sales. */
  closedDays: number;
}

export interface ClosedPeriod { from: string; to: string; note: string | null; days: number }

export interface DemandPlan {
  rows: DemandRow[];
  closed: ClosedPeriod[];
  closedDays: number;
  /** Units a day expected on the days the shop is open; only given when it is closed on some of the 28 days. */
  openPerDay: number | null;
}

const WINDOWS = [["d7", 7], ["d14", 14], ["d28", 28]] as const;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** Days of `period` that fall between `from` and `to`, inclusive. */
function overlap(period: { from: string; to: string }, from: string, to: string): number {
  const start = period.from > from ? period.from : from;
  const end = period.to < to ? period.to : to;
  return end < start ? 0 : daysBetween(start, end) + 1;
}

/**
 * The expected sales over the next 7, 14 and 28 days, each with the range they are likely to fall in, and which of those days
 * the shop is closed. Everything is counted from the day after the last day of sales the forecast knows, as the forecast is.
 * Null when there is no forecast to read.
 */
export function buildDemandPlan(detail: ForecastDetail | null): DemandPlan | null {
  if (!detail || detail.status !== "OK" || !detail.asOf) return null;
  const { forecast, asOf } = detail;
  const first = addDays(asOf, 1);
  const last = addDays(asOf, 28);
  const closed: ClosedPeriod[] = (detail.closedRanges ?? [])
    .filter((range) => range.to >= first && range.from <= last)
    .map((range) => ({ from: range.from, to: range.to, note: range.note, days: overlap(range, first, last) }));
  const quantiles = forecast.details?.quantiles ?? null;

  const rows = WINDOWS.map(([key, days]): DemandRow => {
    const to = addDays(asOf, days);
    return {
      key, label: `${days} ngày tới`, from: first, to,
      expected: Math.round(forecast.totals[key]),
      low: quantiles ? Math.round(quantiles[key].p10) : null,
      high: quantiles ? Math.round(quantiles[key].p90) : null,
      closedDays: closed.reduce((sum, period) => sum + overlap(period, first, to), 0),
    };
  });

  const closedDays = rows[2].closedDays;
  const daily = forecast.dailyRates;
  const open = 28 - closedDays;
  const openPerDay = closedDays > 0 && open > 0 && daily && daily.length >= 28 ? daily.slice(0, 28).reduce((sum, value) => sum + value, 0) / open : null;
  return { rows, closed, closedDays, openPerDay };
}

const shortDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** "15–18/12" within a month, "28/12 – 02/01" across months, "15/12" for a single day. */
export function periodText(from: string, to: string): string {
  if (from === to) return shortDate(from);
  return from.slice(5, 7) === to.slice(5, 7) ? `${from.slice(8, 10)}–${shortDate(to)}` : `${shortDate(from)} – ${shortDate(to)}`;
}
