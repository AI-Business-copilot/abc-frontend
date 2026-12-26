import type { ForecastDetail, Insight, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { shortDay as shortDate } from "../charts/stock-chart-data";
import { explainReplenishment, type ReplenishmentExplanation } from "../replenishment/explain-replenishment";
import { stockWithOrder } from "./next-order";

export type EvidenceTone = "good" | "limited" | "missing";

/** One thing a stock-risk alert rests on: its main value, where it comes from and how complete it is. */
export interface EvidenceCard {
  key: string;
  title: string;
  headline: string;
  lines: string[];
  badge: { label: string; tone: EvidenceTone };
  /** Label–value pairs shown as a small table, one group per order. */
  facts?: Array<Array<{ label: string; value: string }>>;
}

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const num = (record: Record<string, unknown>, key: string) => {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

const CONFIDENCE_LABELS = { HIGH: "tương đối chắc", MEDIUM: "vừa phải", LOW: "còn thấp" } as const;

/**
 * How sure the forecast is, in one sentence. The level comes from how wide the range the sales are likely to fall in is,
 * so the width is given too ("±35%") instead of a bare label; null when there is no forecast to judge.
 */
export function confidenceSentence(forecast: ForecastDetail | null): string | null {
  if (!forecast || forecast.status !== "OK") return null;
  const level = forecast.forecast.confidence;
  if (!level) return "Chưa đủ dữ liệu để đánh giá độ chắc chắn của dự báo.";
  const band = forecast.forecast.details?.quantiles?.d14;
  const total = forecast.forecast.totals.d14;
  const spread = band && total > 0 ? Math.round(((band.p90 - band.p10) / 2 / total) * 100) : null;
  return `Độ chắc chắn của dự báo: ${CONFIDENCE_LABELS[level]}${spread === null ? "" : ` (14 ngày tới có thể lệch khoảng ±${spread}%)`}.`;
}

/** Where the sales pace comes from, in a few words: the forecast (of the next 14 days when the live view sends it) or the recent average. */
export function rateBasis(finding: Insight): string {
  const fromForecast = typeof finding.metrics.rateSource === "string" ? finding.metrics.rateSource === "FORECAST" : finding.type === "STOCKOUT_RISK";
  if (!fromForecast) return "Dựa trên mức bán trung bình 30 ngày gần nhất";
  return finding.supply?.dailyRate14 != null ? "Dựa trên dự báo 14 ngày tới" : "Dựa trên dự báo các ngày tới";
}

/** The check after the order lands, as figures: the days checked, the lowest and highest stock, the reserve and how they compare. */
export type AfterOrderFigures = {
  landsOn: string; lastOn: string; days: number; low: number; high: number; safety: number;
  verdict: "above" | "notBelow" | "below";
};

/**
 * What the stock does after `qty` ordered today lands, over one ordering cycle: the highest and the lowest it gets, against
 * the reserve. This is the check that the quantity neither leaves a gap nor piles up; null when there is nothing to check
 * (no projection, or fewer projected days than a cycle).
 */
export function afterOrderFigures(projection: StockProjectionResult | null | undefined, supply: SupplyView | null, qty = supply?.suggestion?.qty ?? 0): AfterOrderFigures | null {
  const suggestion = supply?.suggestion;
  const calculation = suggestion?.calculation;
  const line = stockWithOrder(projection, supply, qty);
  if (!projection?.startDate || !suggestion || !line || !calculation) return null;
  const lands = num(calculation, "landsInDays");
  const review = num(calculation, "reviewPeriodDays");
  const safety = num(calculation, "safetyStock");
  if (lands === null || review === null || safety === null || review < 1) return null;
  const window = line.series.slice(lands, lands + review);
  if (window.length < review) return null;
  const high = Math.max(...window);
  const low = Math.min(...window);
  return {
    landsOn: shortDate(addDays(projection.startDate, lands)),
    // The window holds `review` days, the landing day included: its last day is the one before lands + review.
    lastOn: shortDate(addDays(projection.startDate, lands + review - 1)),
    days: review, low, high, safety,
    verdict: low > safety ? "above" : low + 0.5 >= safety ? "notBelow" : "below",
  };
}

/** The same check said in one sentence, as the page of suggestions (Nhập hàng) shows it. */
export function afterOrderCheck(projection: StockProjectionResult | null | undefined, supply: SupplyView | null, unit = "cái", qty = supply?.suggestion?.qty ?? 0): string | null {
  const check = afterOrderFigures(projection, supply, qty);
  if (!check) return null;
  const level = `mức tồn kho dự phòng (${fmt(check.safety)} ${unit})`;
  const reserve = check.verdict === "above" ? `luôn cao hơn ${level}` : check.verdict === "notBelow" ? `không thấp hơn ${level}` : `có lúc thấp hơn ${level}`;
  return `Nếu đặt ${fmt(qty)} ${unit} hôm nay, dự kiến nhận hàng ngày ${check.landsOn}. Trong kỳ đánh giá ${fmt(check.days)} ngày kể từ khi nhận hàng (${check.landsOn}–${check.lastOn}), tồn kho cuối ngày dự kiến dao động từ ${fmt(check.low)} đến ${fmt(check.high)} ${unit}, ${reserve}.`;
}

/** The three steps behind the suggested quantity, from the live numbers; null without a quantity or the numbers to explain it. */
export function quantityExplanation(supply: SupplyView | null, unit = "cái"): ReplenishmentExplanation | null {
  const suggestion = supply?.suggestion;
  if (!supply || !suggestion || suggestion.qty <= 0 || !suggestion.calculation) return null;
  const details = {
    ...suggestion.calculation,
    stockAvailable: supply.stockAvailable,
    sellableStock: supply.sellableStock,
    onOrder: supply.onOrder,
    position: supply.sellableStock + supply.onOrder,
  };
  const explanation = explainReplenishment({ details, suggestedQty: suggestion.qty, stockoutDate: suggestion.stockoutDate, supply }, unit);
  return explanation.complete ? explanation : null;
}
