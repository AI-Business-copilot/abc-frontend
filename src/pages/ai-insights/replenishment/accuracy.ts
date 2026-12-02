import type { ForecastHistory } from "@/api/ai-insights";

export interface AccuracySummary {
  /** Number of comparable forecast windows used. */
  count: number;
  horizonDays: 7 | 14 | 28;
  /** Share of actual sales that the forecast missed by, in percent. */
  errorPct: number;
  /** Positive when the forecast was higher than what sold. */
  biasPct: number;
}

/**
 * Looks back at past forecasts of a product and compares them with what really sold.
 * Only windows without stockouts, unknown stock or a late-published forecast count, and the shortest horizon with data is used.
 */
export function summarizeAccuracy(history: ForecastHistory | null | undefined): AccuracySummary | null {
  if (!history) return null;
  for (const horizonDays of [7, 14, 28] as const) {
    const windows = history.items.flatMap((entry) => entry.evaluations)
      .filter((evaluation) => evaluation.days === horizonDays && evaluation.status === "COMPARABLE" && evaluation.actual !== null);
    const actual = windows.reduce((sum, evaluation) => sum + (evaluation.actual ?? 0), 0);
    if (!windows.length || actual <= 0) continue;
    const predicted = windows.reduce((sum, evaluation) => sum + evaluation.predicted, 0);
    const error = windows.reduce((sum, evaluation) => sum + Math.abs(evaluation.predicted - (evaluation.actual ?? 0)), 0);
    return { count: windows.length, horizonDays, errorPct: (error / actual) * 100, biasPct: ((predicted - actual) / actual) * 100 };
  }
  return null;
}

export function accuracySentence(summary: AccuracySummary | null) {
  if (!summary) return "Chưa có đủ lần dự báo đã kết thúc để so sánh với thực tế.";
  const direction = Math.abs(summary.biasPct) < 5 ? "không lệch hẳn về phía nào" : summary.biasPct > 0 ? "thường cao hơn thực tế" : "thường thấp hơn thực tế";
  return `Trong ${summary.count} lần dự báo ${summary.horizonDays} ngày gần đây đã kết thúc, dự báo lệch trung bình ${Math.round(summary.errorPct)}% so với số thực bán và ${direction}.`;
}
