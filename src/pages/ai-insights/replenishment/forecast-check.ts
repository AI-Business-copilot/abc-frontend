import type { ForecastCorrection, ForecastHistory } from "@/api/ai-insights";

type Evaluation = ForecastHistory["items"][number]["evaluations"][number];

export interface CheckWeek {
  key: string;
  from: string;
  to: string;
  /** The forecast that was made, with its correction when it had one. */
  predicted: number;
  /** What the model said before the correction. */
  raw: number;
  actual: number | null;
  status: Evaluation["status"];
  /** The level correction that was applied to this forecast; 1 when none. */
  scale: number;
}

export interface CheckSummary {
  count: number;
  /** Share of the sales the forecasts missed by, as made, and without any correction. */
  errorPct: number;
  rawErrorPct: number;
  /** Positive when the forecasts ran above what sold. */
  biasPct: number;
  corrected: boolean;
}

const MAX_WEEKS = 6;
const dayNumber = (day: string) => Date.parse(`${day}T00:00:00Z`) / 86_400_000;

/**
 * The forecasts of the last weeks, oldest first, one per week: of the forecasts made every night only the ones a week apart
 * are kept so the same days are not counted twice, and the first 7 days of each are the ones compared with what sold.
 */
export function checkWeeks(history: ForecastHistory | null | undefined): CheckWeek[] {
  if (!history) return [];
  const sorted = [...history.items].sort((a, b) => b.asOf.localeCompare(a.asOf));
  const kept: CheckWeek[] = [];
  let lastAsOf: string | null = null;
  for (const item of sorted) {
    const week = item.evaluations.find((evaluation) => evaluation.days === 7);
    if (!week) continue;
    if (lastAsOf !== null && dayNumber(lastAsOf) - dayNumber(item.asOf) < 7) continue;
    lastAsOf = item.asOf;
    kept.push({
      key: item.id, from: week.start, to: week.end, predicted: week.predicted, raw: week.rawPredicted ?? week.predicted,
      actual: week.actual, status: week.status, scale: item.calibrationScale ?? 1,
    });
    if (kept.length === MAX_WEEKS) break;
  }
  return kept.reverse();
}

/**
 * The weeks that really measure the forecast: finished, with stock that did not run out, and not already started when it was made.
 * A week whose sales are not known is never one of them: it is not taken as a week that sold nothing.
 */
export const comparable = (weeks: readonly CheckWeek[]) => weeks.filter((week): week is CheckWeek & { actual: number } => week.status === "COMPARABLE" && week.actual !== null);

export function summarizeCheck(weeks: readonly CheckWeek[]): CheckSummary | null {
  const used = comparable(weeks);
  const actual = used.reduce((sum, week) => sum + week.actual, 0);
  if (!used.length || actual <= 0) return null;
  const miss = (pick: (week: CheckWeek) => number) => used.reduce((sum, week) => sum + Math.abs(pick(week) - week.actual), 0) / actual * 100;
  const predicted = used.reduce((sum, week) => sum + week.predicted, 0);
  return {
    count: used.length, errorPct: miss((week) => week.predicted), rawErrorPct: miss((week) => week.raw),
    biasPct: ((predicted - actual) / actual) * 100, corrected: used.some((week) => week.scale !== 1),
  };
}

export function checkSentence(summary: CheckSummary | null): string {
  if (!summary) return "Chưa có đủ tuần dự báo đã kết thúc để so sánh với số thực bán.";
  const direction = Math.abs(summary.biasPct) < 5 ? "không lệch hẳn về phía nào" : summary.biasPct > 0 ? "thường cao hơn thực tế" : "thường thấp hơn thực tế";
  const base = `Trong ${summary.count} tuần gần đây đã kết thúc, dự báo 7 ngày lệch trung bình ${Math.round(summary.errorPct)}% so với số thực bán và ${direction}.`;
  return summary.corrected && Math.round(summary.rawErrorPct) > Math.round(summary.errorPct)
    ? `${base} Nếu chưa điều chỉnh, sẽ lệch khoảng ${Math.round(summary.rawErrorPct)}%.`
    : base;
}

const percent = (value: number) => `${Math.round(Math.abs(value) * 100)}%`;

/** Whether, and why, the forecast of the next days was moved from what the model said. */
export function correctionSentence(correction: ForecastCorrection | undefined, weeksCompared: number): string | null {
  if (!correction) return null;
  if (correction.reason === "APPLIED") {
    const up = correction.scale > 1;
    const ratio = correction.medianRatio === null ? "" : ` (thực bán trung bình bằng ${correction.medianRatio.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} lần dự báo gốc)`;
    return `Dự báo hiện tại đã được điều chỉnh ${up ? "tăng" : "giảm"} khoảng ${percent(correction.scale - 1)} vì ${correction.recent ? `${correction.recent} tuần gần đây liên tiếp` : "các tuần đối chiếu gần đây"} ${up ? "bán cao hơn" : "bán thấp hơn"} dự báo gốc vào những ngày không khuyến mãi, không dịp lễ${ratio}. Ngày khuyến mãi và dịp lễ không tính vào mức này vì đã có hệ số riêng.`;
  }
  if (correction.reason === "INCONSISTENT") return "Chưa điều chỉnh dự báo: các tuần gần đây lệch không cùng một chiều nên chưa đủ chắc để thay đổi mức dự báo.";
  if (correction.reason === "WITHIN_NOISE") return "Chưa điều chỉnh dự báo: với lượng bán của sản phẩm này, độ lệch các tuần gần đây vẫn nằm trong mức dao động ngẫu nhiên.";
  if (correction.reason === "SMALL_DEVIATION") return "Chưa điều chỉnh dự báo vì độ lệch còn nhỏ.";
  if (correction.modelSince) return "Chưa điều chỉnh dự báo: mô hình dự báo vừa được cập nhật, đang chờ đủ 2 tuần so sánh của mô hình mới.";
  return weeksCompared > 0 ? "Chưa điều chỉnh dự báo: cần ít nhất 2 tuần so sánh được." : null;
}

export function weekNote(week: CheckWeek): string {
  switch (week.status) {
    case "COMPARABLE": return week.scale !== 1 ? `Đã điều chỉnh ${week.scale > 1 ? "+" : "−"}${percent(week.scale - 1)}` : "";
    case "PENDING": return "Chưa kết thúc";
    case "STOCKOUT": return "Có ngày hết hàng nên không so sánh";
    case "UNKNOWN_STOCK": return "Chưa rõ tồn kho nên không so sánh";
    case "PARTIAL_START": return "Công bố muộn, sau 6 giờ sáng ngày đầu kỳ";
    default: return "Không so sánh được";
  }
}

/** How far a forecast was from what sold, in words. */
export function deviationText(predicted: number, actual: number | null): string {
  if (actual === null || actual <= 0) return "—";
  const ratio = (predicted - actual) / actual;
  if (Math.abs(ratio) < 0.03) return "sát thực tế";
  return `${ratio > 0 ? "cao hơn" : "thấp hơn"} ${Math.round(Math.abs(ratio) * 100)}%`;
}
