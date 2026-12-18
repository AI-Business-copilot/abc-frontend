import type { ForecastDetail, Insight, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { addDays, demandSummary, HISTORY_DAYS } from "../charts/chart-utils";
import { shortDay as shortDate } from "../charts/stock-chart-data";
import { LEAD_SOURCES, explainReplenishment, type ReplenishmentExplanation } from "../replenishment/explain-replenishment";
import { evaluatedTime, incomingLine } from "../supply/supply-text";
import { formatDate, stockDates } from "./describe-finding";

export type EvidenceTone = "good" | "limited" | "missing";

/** One thing a stock-risk alert rests on: its main value, where it comes from and how complete it is. */
export interface EvidenceCard {
  key: string;
  title: string;
  headline: string;
  lines: string[];
  badge: { label: string; tone: EvidenceTone };
}

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const num = (record: Record<string, unknown>, key: string) => {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

/**
 * The stock the alert was worked out from. The alert counts all stock; the quantity to order leaves out what may not
 * sell before its date, so when the two differ both are said, and the owner is not left with two unexplained numbers.
 */
export function stockCard(finding: Insight): EvidenceCard {
  const { supply } = finding;
  const total = num(finding.metrics, "stockAvailable") ?? supply?.stockAvailable ?? null;
  const lines: string[] = [];
  if (supply && total !== null && supply.sellableStock < total) {
    lines.push(`Khi tính số lượng cần nhập, hệ thống chỉ tính ${fmt(supply.sellableStock)} vì khoảng ${fmt(total - supply.sellableStock)} sản phẩm có thể không bán kịp trước hạn dùng.`);
  }
  const time = supply ? evaluatedTime(supply) : null;
  lines.push(supply ? (time ? `Đọc từ kho lúc ${time}.` : "Đọc trực tiếp từ kho.") : `Số liệu tại lần phân tích ngày ${formatDate(finding.lastDetectedAt)}.`);
  return {
    key: "stock",
    title: "Tồn kho",
    headline: total === null ? "Chưa rõ tồn kho" : total === 0 ? "Đã hết hàng" : `${fmt(total)} sản phẩm có thể bán`,
    lines,
    badge: supply ? { label: "Số liệu trực tiếp", tone: "good" } : { label: "Có thể đã cũ", tone: "limited" },
  };
}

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

/**
 * The pace of sales. The label says how far to trust it: without a forecast it is only the recent average; with one it
 * is "limited" when the forecast is old, the model could not be used, the confidence is low or unknown, the history is
 * short, or the product ran out lately (so sales understate the demand).
 */
export function rateCard(finding: Insight, forecast: ForecastDetail | null, loading = false, withRange = true): EvidenceCard {
  const m = finding.metrics;
  const rate = num(m, "dailyRate") ?? num(m, "avgDaily30") ?? finding.supply?.dailyRate ?? null;
  const ready = forecast?.status === "OK";
  const fromForecast = typeof m.rateSource === "string" ? m.rateSource === "FORECAST" : finding.type === "STOCKOUT_RISK";
  const lines: string[] = [fromForecast ? "Lấy từ dự báo bán các ngày tới." : "Lấy từ mức bán trung bình 30 ngày gần nhất."];

  const history = forecast ? demandSummary(forecast.history, null) : null;
  if (history && history.days > 0) lines.push(`${history.days} ngày gần nhất bán ${fmt(history.total)} sản phẩm.`);
  const band = ready && withRange ? forecast.forecast.details?.quantiles?.d7 : null;
  if (band) lines.push(`Khả năng cao (khoảng 80%) bán ${Math.round(band.p10).toLocaleString("vi-VN")}–${Math.round(band.p90).toLocaleString("vi-VN")} sản phẩm trong 7 ngày tới.`);

  const reasons: string[] = [];
  if (ready) {
    if (forecast.stale) reasons.push("Dự báo đã cũ hoặc chưa được cập nhật.");
    const level = forecast.forecast.confidence;
    if (level === "LOW") reasons.push("Độ tin cậy của dự báo còn thấp.");
    else if (level === null) reasons.push("Chưa đánh giá được độ tin cậy của dự báo.");
    const selection = forecast.forecast.details?.selectionReason;
    if (selection && selection !== "MODEL") reasons.push("Hệ thống dùng mức bán trung bình gần đây thay cho mô hình dự báo.");
    if (history && history.days < HISTORY_DAYS) reasons.push(`Mới có ${history.days} ngày số liệu bán gần đây.`);
  }
  if (m.possibleStockoutBias === true) reasons.push("Sản phẩm từng hết hàng gần đây nên nhu cầu thực có thể cao hơn số liệu bán.");
  lines.push(...reasons);

  const badge: EvidenceCard["badge"] = loading ? { label: "Đang kiểm tra dự báo", tone: "limited" }
    : !ready ? { label: "Chưa có dự báo", tone: "missing" }
      : reasons.length > 0 ? { label: "Còn hạn chế", tone: "limited" }
        : { label: "Khá tốt", tone: "good" };
  return {
    key: "rate",
    title: "Tốc độ bán",
    headline: rate !== null && rate > 0 ? `Khoảng ${fmt(rate)} sản phẩm/ngày` : "Chưa có tốc độ bán",
    lines,
    badge,
  };
}

/** The goods on the way, or when goods could come if an order were placed today. */
export function incomingCard(finding: Insight): EvidenceCard {
  const { supply } = finding;
  const m = finding.metrics;
  if (supply && supply.incoming.length > 0) {
    const lines = [...supply.incoming].sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate)).map(incomingLine);
    if (supply.hasOverdueOrder) lines.push("Đơn đã quá ngày giao: khi tính, hệ thống tạm giả định hàng về sớm nhất vào ngày mai.");
    return {
      key: "incoming", title: "Hàng đang về", headline: `${fmt(supply.onOrder)} sản phẩm đang về`, lines,
      badge: supply.hasOverdueOrder ? { label: "Đã quá ngày giao", tone: "limited" } : { label: "Đã đặt", tone: "good" },
    };
  }
  const restock = num(m, "restockInDays");
  if (supply) {
    const { restockDate, restockDays } = stockDates(supply, m, restock);
    const calculation = supply.suggestion?.calculation ?? {};
    const lead = num(calculation, "leadTimeDays") ?? supply.suggestion?.leadTimeDays ?? restockDays;
    const source = typeof calculation.leadTimeSource === "string" ? LEAD_SOURCES[calculation.leadTimeSource] : undefined;
    const lines = restockDays === null
      ? ["Chưa rõ thời gian nhập hàng."]
      : [`Nếu đặt hôm nay, hàng về khoảng ${restockDate ? shortDate(restockDate) : `${fmt(restockDays)} ngày nữa`}${lead !== null ? ` (thời gian nhập khoảng ${fmt(lead)} ngày${source ? `, ${source}` : ""})` : ""}.`,
        "Thời gian nhập chỉ là ước tính, chưa có nghĩa là đã đặt hàng."];
    return { key: "incoming", title: "Hàng đang về", headline: "Chưa có đơn nhập nào đang về", lines, badge: { label: "Ước tính", tone: "limited" } };
  }
  const lines = restock === null ? ["Chưa rõ thời gian nhập hàng."]
    : m.restockSource === "OPEN_PO" ? [`Lúc phân tích có đơn đang đặt, hàng về khoảng ${fmt(restock)} ngày nữa.`]
      : [`Thời gian nhập hàng ước tính khoảng ${fmt(restock)} ngày; chưa có nghĩa là đã đặt hàng.`];
  return { key: "incoming", title: "Hàng đang về", headline: "Chưa rõ đơn đang về", lines, badge: { label: "Có thể đã cũ", tone: "limited" } };
}

/**
 * What the stock does after the suggested order lands, up to the day the next order would land: the highest and the lowest it gets,
 * against the reserve. This is the check that the quantity neither leaves a gap nor piles up; null when there is nothing to check.
 */
export function afterOrderCheck(projection: StockProjectionResult | null | undefined, supply: SupplyView | null): string | null {
  const suggestion = supply?.suggestion;
  const withOrder = projection?.projection?.withOrder;
  const calculation = suggestion?.calculation;
  if (!projection?.startDate || !suggestion || !withOrder || !calculation) return null;
  const lands = num(calculation, "landsInDays");
  const review = num(calculation, "reviewPeriodDays");
  const safety = num(calculation, "safetyStock");
  if (lands === null || review === null || safety === null || review < 1) return null;
  const window = withOrder.stock.slice(lands, lands + review);
  if (window.length < review) return null;
  const high = Math.max(...window);
  const low = Math.min(...window);
  const landsOn = shortDate(addDays(projection.startDate, lands));
  const nextOn = shortDate(addDays(projection.startDate, lands + review));
  const reserve = low + 0.5 >= safety ? `không thấp hơn tồn dự phòng ${fmt(safety)}` : `thấp hơn tồn dự phòng ${fmt(safety)}`;
  return `Nếu nhập ${fmt(suggestion.qty)} sản phẩm hôm nay, hàng về ${landsOn}; từ đó đến ${nextOn} (lần đặt kế tiếp) tồn cuối ngày cao nhất khoảng ${fmt(high)} và thấp nhất khoảng ${fmt(low)}, ${reserve}.`;
}

/** The three steps behind the suggested quantity, from the live numbers; null without a quantity or the numbers to explain it. */
export function quantityExplanation(supply: SupplyView | null): ReplenishmentExplanation | null {
  const suggestion = supply?.suggestion;
  if (!supply || !suggestion || suggestion.qty <= 0 || !suggestion.calculation) return null;
  const details = {
    ...suggestion.calculation,
    stockAvailable: supply.stockAvailable,
    sellableStock: supply.sellableStock,
    onOrder: supply.onOrder,
    position: supply.sellableStock + supply.onOrder,
  };
  const explanation = explainReplenishment({ details, suggestedQty: suggestion.qty, stockoutDate: suggestion.stockoutDate, supply });
  return explanation.complete ? explanation : null;
}
