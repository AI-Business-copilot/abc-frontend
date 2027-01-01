import type { ForecastDetail } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";

/** How far the forecasts of this product were from what sold, week by week (7-day totals). */
export interface CheckMetrics {
  /** PUBLISHED: forecasts that were given, against what sold after; BACKTEST: the method re-run on past weeks. */
  kind: "PUBLISHED" | "BACKTEST";
  weeks: number;
  from: string | null;
  to: string | null;
  /** Units a week; null when the weeks themselves are not known. */
  mae: number | null;
  /** Share of the units sold; may be above 1. */
  wape: number | null;
  /** Units a week, positive when the forecasts ran above what sold. */
  bias: number | null;
  biasShare: number | null;
  /** Units sold a week on average over the weeks checked; null when the weeks themselves are not known. */
  soldPerWeek: number | null;
  /** Weeks that missed on the same side as the total lean (above or below what sold); null when the weeks are not known. */
  sameSide?: number | null;
}

/** MAE, WAPE and lean of 7-day forecasts against what sold. */
export function fromPairs(kind: CheckMetrics["kind"], pairs: Array<{ predicted: number; actual: number }>, from: string | null, to: string | null): CheckMetrics | null {
  if (!pairs.length) return null;
  const sold = pairs.reduce((sum, pair) => sum + pair.actual, 0);
  const miss = pairs.reduce((sum, pair) => sum + Math.abs(pair.predicted - pair.actual), 0);
  const lean = pairs.reduce((sum, pair) => sum + pair.predicted - pair.actual, 0);
  const sameSide = lean === 0 ? 0 : pairs.filter((pair) => Math.sign(pair.predicted - pair.actual) === Math.sign(lean)).length;
  return {
    kind, weeks: pairs.length, from, to, mae: miss / pairs.length, bias: lean / pairs.length, soldPerWeek: sold / pairs.length, sameSide,
    wape: sold > 0 ? miss / sold : null, biasShare: sold > 0 ? lean / sold : null,
  };
}

/** One re-run week: the forecast and what sold, both over its `days` scored days (out of stock days left out). */
export interface ReplayWeek { from: string; to: string; days: number | null; predicted: number; actual: number }

function servedScore(detail: ForecastDetail | null) {
  const served = detail?.status === "OK" ? detail.forecast.details?.backtest?.served : undefined;
  return served && typeof served.wape === "number" && typeof served.bias === "number" ? served : null;
}

/**
 * The weeks the reliability cards rest on, oldest first: the forecast as served when it was scored on every week, else the
 * method in use (the AI model, or the 28-day mean). Empty for forecasts made before the weeks were kept.
 */
export function replayWeeks(detail: ForecastDetail | null): ReplayWeek[] {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  const weeks = details?.backtest?.weeks;
  if (!details || !weeks?.length) return [];
  const byModel = details.selectionReason === "MODEL";
  const sorted = [...weeks].sort((a, b) => a.asOf.localeCompare(b.asOf));
  const asServed = !!servedScore(detail) && sorted.every((week) => typeof week.served === "number");
  return sorted.map((week) => ({
    from: addDays(week.asOf, 1), to: addDays(week.asOf, 7), days: week.days ?? null, actual: week.actual,
    predicted: asServed ? week.served! : byModel ? week.model : week.mean28,
  }));
}

/** Whether the re-run weeks are the forecast as served (the shop's adjustments in), the same test replayWeeks makes. */
export function replayServed(detail: ForecastDetail | null): boolean {
  const weeks = detail?.status === "OK" ? detail.forecast.details?.backtest?.weeks : undefined;
  return !!weeks?.length && !!servedScore(detail) && weeks.every((week) => typeof week.served === "number");
}

/**
 * The method in use re-run on the product's past weeks, each with only what was known before it: the same weeks and the
 * same forecast as the "đang dùng" row of the method table, so the MAE, WAPE and bias cards read the same as that row.
 * The forecast as served is used only when it was scored on every week, as the table does.
 */
export function replayMetrics(detail: ForecastDetail | null, minWeeks = 1): CheckMetrics | null {
  const details = detail?.status === "OK" ? detail.forecast.details : undefined;
  const backtest = details?.backtest;
  if (!details || !backtest || backtest.count < minWeeks) return null;
  const byModel = details.selectionReason === "MODEL";
  const served = servedScore(detail);
  const weeks = replayWeeks(detail);
  if (weeks.length) return fromPairs("BACKTEST", weeks, weeks[0].from, weeks[weeks.length - 1].to);
  const score: { wape: number | null; bias?: number | null } | null = served ?? (byModel ? backtest.model : backtest.mean28);
  if (!score || typeof score.wape !== "number") return null;
  return { kind: "BACKTEST", weeks: backtest.count, from: null, to: null, mae: null, wape: score.wape, bias: null, soldPerWeek: null, biasShare: typeof score.bias === "number" ? score.bias : null };
}
