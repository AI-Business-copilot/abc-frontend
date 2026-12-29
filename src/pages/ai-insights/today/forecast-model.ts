import type { ComparedMethod, ForecastDetail, ForecastDetails } from "@/api/ai-insights";
import type { GuideSection } from "./guide-link";
import { METHOD_LABELS, MODEL_ALONE, methodExplanation } from "../replenishment/forecast-methods";
import { addDays } from "../charts/chart-utils";
import { chanceError } from "./stock-summary";
import { buildDemandPlan, versusText } from "./demand-table";

/** Read pieces of one product's forecast for the "Dự báo & mô hình AI" tab and the one-line summary of the alert tab. */

type Backtest = NonNullable<ForecastDetails["backtest"]>;

const percent = (value: number) => `${Math.round(Math.abs(value) * 100)}%`;
const count = (value: number) => Math.round(value).toLocaleString("vi-VN");

export const CONFIDENCE_LABELS = { HIGH: "tương đối chắc", MEDIUM: "vừa phải", LOW: "còn thấp" } as const;

/** One line for the alert tab: the next 14 days against the usual sales, and how sure the forecast is. Null without one. */
export function forecastHeadline(detail: ForecastDetail | null): string | null {
  if (!detail || detail.status !== "OK") return null;
  const row = buildDemandPlan(detail)?.rows.find((item) => item.key === "d14");
  if (!row) return null;
  const usual = row.reference === null || !row.versus ? "" : ` (mức bán thường lệ ${count(row.reference)}, ${versusText(row.versus).replace("dự báo ", "")})`;
  const level = detail.forecast.confidence;
  return `Dự kiến bán ${count(row.expected)} sản phẩm trong 14 ngày tới${usual}. Độ chắc chắn: ${level ? CONFIDENCE_LABELS[level] : "chưa đánh giá được"}.`;
}

export interface MethodRow {
  method: ComparedMethod; label: string;
  /** A second line under the name: what the forecast in use is made of. */
  sub: string | null;
  wape: number; bias: number; inUse: boolean; best: boolean; explain: Explanation;
}

/**
 * Every method scored on the same past weeks of this product, best first. The row in use is the forecast as served when it
 * was scored, else the model or the 28-day mean, whichever the product is forecast with. Null without scores to compare.
 */
export function productMethodRows(backtest: Backtest | null | undefined, selectionReason: ForecastDetails["selectionReason"]): MethodRow[] | null {
  if (!backtest || backtest.count < 1 || !backtest.simple) return null;
  const served = backtest.served && backtest.served.wape !== null && backtest.served.bias !== null ? backtest.served : null;
  const candidates: Array<[ComparedMethod, { wape: number | null; bias?: number | null } | null | undefined]> = [
    ["SERVED", served], ["MODEL", backtest.model], ["MEAN_28", backtest.mean28 as { wape: number | null; bias?: number | null } | null],
    ["WEEKDAY_MEAN", backtest.simple.weekday], ["SES", backtest.simple.ses], ["CROSTON_SBA", backtest.simple.croston],
  ];
  const inUse: ComparedMethod = served ? "SERVED" : selectionReason === "MODEL" ? "MODEL" : "MEAN_28";
  const rows = candidates
    .filter((entry): entry is [ComparedMethod, { wape: number; bias?: number | null }] => !!entry[1] && typeof entry[1].wape === "number")
    .map(([method, score]) => ({
      method, wape: score.wape, bias: typeof score.bias === "number" ? score.bias : 0, inUse: method === inUse, best: false,
      label: method === "MODEL" && served ? MODEL_ALONE : METHOD_LABELS[method],
      sub: method === "SERVED" ? (selectionReason === "MODEL" ? "AI + tự điều chỉnh" : "Trung bình 28 ngày") : null,
      explain: methodExplanation(method, !!served, selectionReason === "MODEL"),
    }))
    .sort((a, b) => a.wape - b.wape);
  if (rows.length < 2) return null;
  rows[0].best = true;
  return rows;
}

/** The methods the forecast can be made with; the others are only compared. */
/** Fewer checked weeks than this (the check's full run) and a gap between methods is not taken as settled. */
const FULL_WEEKS = 6;

/**
 * What the rows say: the error of the forecast in use over the weeks checked, with their span when known, and whether it is the
 * lowest. A lower method is not named here: why the forecast keeps its own is said under it, by methodChoiceNote.
 */
export function productMethodSummary(rows: MethodRow[], weeks: number, span?: { from: string; to: string } | null): string {
  const used = rows.find((row) => row.inUse);
  if (!used) return `Kiểm tra trên ${weeks} tuần của mặt hàng này.`;
  const period = span ? ` (${dayMonthYear(span.from)}–${dayMonthYear(span.to)})` : "";
  const lead = `Trong ${weeks} tuần được kiểm tra${period}, dự báo đang dùng có tỷ lệ sai số khoảng ${percent(used.wape)}.`;
  const best = rows.find((row) => row.best);
  if (!best || best === used || best.wape >= used.wape) return `${lead} Đây là sai số thấp nhất trong các phương pháp được so sánh.`;
  return lead;
}

/** Over the method table: how many weeks, when, and that they are weeks of 7-day forecasts. */
export function methodPeriod(weeks: number, span?: { from: string; to: string } | null): string {
  return `${weeks} tuần kiểm tra${span ? ` · ${dayMonth(span.from)}–${dayMonthYear(span.to)}` : ""} · Kỳ dự báo 7 ngày`;
}

/**
 * Which method scored lowest on these weeks, and that this does not say it will keep doing so. Null without a lowest one.
 */
export function bestMethodLine(rows: MethodRow[]): string | null {
  const best = rows.find((row) => row.best);
  if (!best) return null;
  // Ties as shown (whole percents): no one method is said to beat the others it equals. The rows keep their own order.
  const shown = (row: MethodRow) => Math.round(row.wape * 100);
  const top = rows.filter((row) => shown(row) === shown(best));
  if (top.some((row) => row.inUse)) {
    return top.length > 1 ? "Dự báo đang dùng nằm trong nhóm có tỷ lệ sai số thấp nhất trong kỳ này." : "Dự báo đang dùng có tỷ lệ sai số thấp nhất trong kỳ này.";
  }
  if (top.length === 1) return `${best.label} có tỷ lệ sai số thấp nhất trong kỳ này.`;
  const names = top.map((row) => row.label);
  return `${names.slice(0, -1).join(", ")} và ${names[names.length - 1]} cùng có tỷ lệ sai số hiển thị thấp nhất trong kỳ này (${shown(best)}%).`;
}

/** Said once, at the end of the comparison: whatever the gap, the weeks checked are all it rests on. */
export const METHOD_CAUTION = "Kết quả chỉ phản ánh các tuần đã kiểm tra, không bảo đảm phương pháp có sai số thấp nhất sẽ tiếp tục dự báo tốt hơn.";

/** The first and last day of the weeks checked, from their last known days. Null without weeks. */
export function checkedSpan(weeks: ReadonlyArray<{ asOf: string }> | undefined): { from: string; to: string } | null {
  if (!weeks?.length) return null;
  const days = weeks.map((week) => week.asOf).sort();
  return { from: addDays(days[0], 1), to: addDays(days[days.length - 1], 7) };
}

const dayMonthYear = (day: string) => day.split("-").reverse().join("/");
const dayMonth = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/**
 * Why the forecast keeps its method when another scored lower on the checked weeks, told as the system really chooses:
 * SES, Croston-SBA and the weekday mean are only compared, never forecast with; the 28-day mean replaces the model only for a
 * product short of data or selling too little, never for its error. Then whether the gap could be chance alone, and what the
 * model weighs that the other does not. Null when the method in use scored lowest, or when the lower one is the model itself
 * (what the shop's adjustments did is told by adjustmentComment).
 */
export function methodChoiceNote(rows: MethodRow[], weeks: number, byModel: boolean, soldPerWeek: number | null): { title: string; text: string } | null {
  const used = rows.find((row) => row.inUse);
  const best = rows.find((row) => row.best);
  if (!used || !best || best === used || best.wape >= used.wape || best.method === "MODEL" || best.method === "SERVED") return null;
  if (best.method === "MEAN_28" && !byModel) return null;
  const parts = [best.method === "MEAN_28"
    ? `Trung bình 28 ngày có sai số thấp hơn trong ${weeks} tuần được kiểm tra, nhưng hệ thống chỉ chuyển sang trung bình 28 ngày khi mặt hàng thiếu dữ liệu hoặc bán quá ít, không chuyển chỉ vì sai số của các tuần kiểm tra.`
    : `${best.label} có sai số thấp hơn trong ${weeks} tuần được kiểm tra, nhưng hệ thống chỉ dùng phương pháp này để đối chiếu, chưa dùng để dự báo.`];
  if (soldPerWeek && soldPerWeek > 0 && used.wape - best.wape < chanceError(soldPerWeek)) parts.push("Chênh lệch sai số trong các tuần kiểm tra còn nằm trong mức dao động mà hệ thống ước tính, nên chưa đủ căn cứ để kết luận phương pháp có sai số thấp hơn sẽ tiếp tục tốt hơn.");
  else if (weeks < FULL_WEEKS) parts.push(`Mới kiểm tra ${weeks} tuần nên chưa đủ để kết luận phương pháp này sẽ tiếp tục dự báo tốt hơn.`);
  if (byModel) parts.push("Mô hình AI còn tính được khuyến mãi, dịp lễ, ngày nghỉ, thay đổi giá bán và các điều chỉnh riêng của cửa hàng; phương pháp này không xét các yếu tố đó.");
  return { title: byModel ? "Vì sao vẫn dùng mô hình AI?" : `Vì sao không dùng ${best.label}?`, text: parts.join(" ") };
}

/** What the shop's own adjustments did to the model's error, when both rows are there; null otherwise. */
export function adjustmentComment(rows: MethodRow[]): string | null {
  const served = rows.find((row) => row.method === "SERVED");
  const model = rows.find((row) => row.method === "MODEL");
  if (!served || !model) return null;
  const [before, after] = [Math.round(model.wape * 100), Math.round(served.wape * 100)];
  if (before === after) return `Trong các tuần được kiểm tra, dự báo sau điều chỉnh có tỷ lệ sai số gần bằng mô hình AI gốc (khoảng ${after}%).`;
  return `Trong các tuần được kiểm tra, dự báo sau điều chỉnh có tỷ lệ sai số ${before > after ? "thấp" : "cao"} hơn mô hình AI gốc, từ ${before}% ${before > after ? "xuống" : "lên"} ${after}%.`;
}

const DRIVER_NAMES: Record<string, string> = { promotion: "Khuyến mãi sắp tới (14 ngày)", events: "Ngày lễ, sự kiện (28 ngày)", closure: "Ngày cửa hàng nghỉ (28 ngày)", price: "Đổi giá bán (14 ngày)" };

/** How much each factor moved the forecast, for bars: positive pushes it up. */
export function driverBars(details: ForecastDetails | undefined): Array<{ key: string; label: string; effect: number }> {
  return (details?.drivers ?? []).filter((driver) => DRIVER_NAMES[driver.key]).map((driver) => ({ key: driver.key, label: DRIVER_NAMES[driver.key], effect: driver.effect }));
}

/** A third layer under a hard figure, folded until asked for: what it is, what it is for and how it is worked out. */
export interface Explanation {
  what: string; use?: string; how?: string;
  /** The section of the guide that tells more (layer 4), linked under the explanation. */
  guide?: GuideSection;
}

export interface Fact { label: string; value: string; explain?: Explanation }

