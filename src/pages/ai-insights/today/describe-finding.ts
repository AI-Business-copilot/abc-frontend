import type { InsightType, SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { shopToday } from "../hide-utils";
import { ACTION_LABELS, EXPIRY_STAGE_LABELS, METRIC_LABELS, type ExpiryStageKey } from "./labels";
import { canQuarantine, canReturnNow, handlingCounts, NEXT_ACTION, progressBrief, termsBrief, supplierPolicyLink } from "@/lib/lot-handling-text";
import type { LotHandling } from "@/types/scrap";

/** The lot's handling the analysis stored with the alert; older analyses have none. */
/** What can be done with the lot now: "trả NCC hoặc cách ly" · "trả nhà cung cấp" · "cách ly lô" · "đã xử lý xong". */
function lotChoice(h: LotHandling): string {
  const back = canReturnNow(h);
  const pull = canQuarantine(h);
  if (back && pull) return "trả NCC hoặc cách ly";
  if (back) return "trả nhà cung cấp";
  if (pull) return h.return.status === "NOT_YET" ? "cách ly, chờ trả NCC" : "cách ly lô";
  return h.quarantine === "FULL" ? "đã cách ly hết" : "cách ly lô";
}

export function handlingOf(value: unknown): LotHandling | null {
  return value && typeof value === "object" && "nextAction" in value && "return" in value ? (value as LotHandling) : null;
}

/** The fields of a finding that the plain-language description needs; both list rows and outlook signals fit. */
export interface FindingInput {
  type: InsightType;
  /** The product's base unit, when known; quantities are counted in it ("cái" otherwise). */
  unitName?: string | null;
  reasonCode: string;
  suggestedAction: string;
  metrics: Record<string, unknown>;
  variantId: string;
  sku?: string | null;
  lotNumber?: string | null;
  /** The lot item the finding is about; the lot list opens on it. */
  lotItemId?: string | null;
  expirationDate?: string | null;
  /** Where stock and orders stand now; gives the stock-risk wording real dates. */
  supply?: SupplyView | null;
}

export interface Fact { label: string; value: string }
export interface CompareBar {
  a: { label: string; days: number };
  b: { label: string; days: number };
  /** True when the situation is at risk and the first bar shows in red: shorter than the second for stock about to run out, longer for excess stock. */
  short: boolean;
  verdict: string;
}
export interface FindingAction { label: string; to: string }
/**
 * What happens to a lot at its handling mark, from the near-expiry terms it was bought on: returned to the supplier
 * for a refund, or quarantined (the supplier does not take it back, or nobody stated it yet).
 */
export interface ReturnInfo {
  tone: "return" | "quarantine" | "unknown";
  title: string;
  text: string;
  /** Where the owner states or changes the terms: the lot's receipt, else the supplier catalog. */
  link: FindingAction;
}
export interface FindingView {
  title: string;
  summary: string;
  /** A short statement for the card of a stock-risk alert, with the day the stock runs out. */
  conclusion?: string;
  /** The two periods an alert about falling sales compares, for the small bars on its card. */
  periods?: { days: number; recent: number; previous: number; dropPct: number | null };
  /** For a lot that may not sell in time: what happens to it at the handling mark. */
  returnInfo?: ReturnInfo;
  /** The stage of a lot alert (plan, discount, clearance, or handling an expired lot). */
  stage?: { key: ExpiryStageKey; label: string };
  notes: string[];
  todo: string;
  facts: Fact[];
  bar: CompareBar | null;
  primary: FindingAction;
  valueLabel: string | null;
}

const num = (metrics: Record<string, unknown>, key: string) => {
  const value = metrics[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const qty = (value: number | null) => (value === null ? "—" : fmt(value));
const dayText = (value: number | null) => (value === null ? "—" : value === 0 ? "Trong ngày" : `${fmt(value)} ngày`);
export const shortDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/**
 * The day the stock runs out and the day goods could arrive. The days in the metrics count from the day the alert was
 * worked out, so a restock date is only given when the live supply says which day it was read.
 */
export function stockDates(supply: SupplyView | null | undefined, metrics: Record<string, unknown>, restockFallback: number | null = null) {
  const evaluated = supply && !Number.isNaN(Date.parse(supply.evaluatedAt)) ? shopToday(new Date(supply.evaluatedAt)) : null;
  const stockoutDate = supply?.stockoutDate ?? (typeof metrics.stockoutDate === "string" ? metrics.stockoutDate : null);
  const restockDays = supply?.restockInDays ?? restockFallback;
  const restockDate = evaluated && restockDays !== null ? addDays(evaluated, restockDays) : null;
  return { stockoutDate, restockDate, restockDays };
}

export function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  const parsed = new Date(value.length === 10 ? `${value}T00:00:00Z` : value);
  return Number.isNaN(parsed.getTime()) ? value : new Intl.DateTimeFormat("vi-VN", { timeZone: "Asia/Ho_Chi_Minh", day: "2-digit", month: "2-digit", year: "numeric" }).format(parsed);
}

export function valueLabel(type: InsightType): string | null {
  switch (type) {
    case "STOCKOUT_RISK": return "Doanh thu có thể bỏ lỡ";
    case "SLOW_MOVING": return "Giá vốn hàng bán chậm";
    case "OVERSTOCK": return "Giá vốn hàng ước tính dư";
    case "EXPIRATION_RISK": return "Giá vốn hàng có nguy cơ";
    default: return null;
  }
}

export function valueNote(type: InsightType) {
  return type === "STOCKOUT_RISK"
    ? "Đây là doanh thu ước tính có thể bỏ lỡ, không phải tiền đã mất."
    : "Giá trị theo giá vốn đang lưu, không phải khoản lỗ đã xảy ra.";
}

export function formatMetric(key: string, value: unknown): string {
  if (value === null || value === undefined) return "—";
  if (key === "rateSource") return value === "FORECAST" ? "Dự báo" : value === "AVG_30" ? "Trung bình 30 ngày" : "Không rõ";
  if (key === "restockSource") return value === "OPEN_PO" ? "Đơn hàng đang đặt" : value === "LEAD_TIME" ? "Thời gian nhập ước tính" : "Không rõ";
  if (key === "lotStatus" && value === "UNUSABLE") return "Không thể bán";
  if (typeof value === "boolean") return value ? "Có" : "Không";
  if ((key === "expirationDate" || key === "stockoutDate") && typeof value === "string") return formatDate(value);
  if (key === "costPrice" && typeof value === "number") return `${fmt(value)} đ`;
  if (key === "dropPct" && typeof value === "number") return `${fmt(value)}%`;
  if (typeof value === "number") return fmt(value);
  return String(value);
}

export function metricRows(metrics: Record<string, unknown>) {
  return Object.entries(metrics)
    .filter(([key, value]) => key in METRIC_LABELS && (value === null || ["string", "number", "boolean"].includes(typeof value)))
    .map(([key, value]) => ({ key, label: METRIC_LABELS[key], value: formatMetric(key, value) }));
}

const replenishmentLink = (variantId: string): FindingAction => ({ label: "Nhập hàng", to: `/app/replenishment?variant=${variantId}` });
const scenarioLink = (variantId: string): FindingAction => ({ label: "Thử giảm giá", to: `/app/scenarios?variant=${variantId}` });
/** The simulation of a lot: which discount and start day leave it with the best result. */
export const lotSimulationLink = (lotItemId: string, label = "Mô phỏng khuyến mãi"): FindingAction => ({ label, to: `/app/scenarios?lot=${encodeURIComponent(lotItemId)}` });
const daysUntil = (day: string, from: string) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
/** A daily pace keeps two decimals when it is under one a day, so a slow seller does not read as 0. */
const paceText = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: value < 1 ? 2 : 1 });

/**
 * The sales analysis opened on the products tab, on the two periods an alert about falling sales compares (the latest
 * `periodDays` days ending yesterday, and the same number before them), with the product marked.
 */
export function salesResultsLink(variantId: string, periodDays: number | null, today: string = shopToday()): string {
  const params = new URLSearchParams({ tab: "products" });
  if (periodDays !== null && periodDays >= 1) {
    const to = addDays(today, -1);
    params.set("from", addDays(to, -(periodDays - 1)));
    params.set("to", to);
  }
  params.set("variant", variantId);
  return `/app/sales-results?${params}`;
}

export function describeFinding(input: FindingInput): FindingView {
  const view = describeBase(input);
  const stage = input.type === "EXPIRATION_RISK" ? expiryStageOf(input) : null;
  return stage ? { ...view, stage } : view;
}

/** Where a lot stands as its expiry nears; null for an alert saved before the stages existed. */
export function expiryStageOf(input: Pick<FindingInput, "reasonCode" | "metrics">): { key: ExpiryStageKey; label: string } | null {
  if (input.reasonCode === "EXPIRED_IN_STOCK" || input.reasonCode === "UNSELLABLE_NEAR_EXPIRY") return { key: "HANDLE", label: EXPIRY_STAGE_LABELS.HANDLE };
  const stage = input.metrics.stage;
  return stage === "PLAN" || stage === "DISCOUNT" || stage === "CLEARANCE" ? { key: stage, label: EXPIRY_STAGE_LABELS[stage] } : null;
}

function describeBase(input: FindingInput): FindingView {
  const m = input.metrics;
  const stock = num(m, "stockAvailable");
  const avg = num(m, "avgDaily30");
  const cover = num(m, "daysOfCover");
  const lot = input.lotNumber ? `Lô ${input.lotNumber}` : "Lô hàng";
  const fallbackTodo = (value: string) => ACTION_LABELS[input.suggestedAction] ?? value;

  switch (input.type) {
    case "STOCKOUT_RISK": {
      // What can be sold (lots at their handling mark left out); older alerts only know the stock.
      const stock = num(m, "sellableNow") ?? num(m, "stockAvailable");
      const emptyTitle = (num(m, "stockAvailable") ?? 0) > 0 ? "Không còn hàng có thể bán" : "Đã hết hàng";
      const rate = num(m, "dailyRate") ?? avg;
      const out = num(m, "stockoutInDays");
      const restock = num(m, "restockInDays");
      const gap = num(m, "gapDays");
      const high = input.reasonCode === "STOCKOUT_IF_DEMAND_HIGH";
      const parts = [stock === 0 ? "Tồn có thể bán đã hết."
        : stock === null ? "Cần kiểm tra lại lượng tồn."
          : `Còn ${qty(stock)} sản phẩm có thể bán${rate !== null && rate > 0 ? `, dự kiến bán khoảng ${qty(rate)}/ngày` : ""}.`];
      if (stock !== 0 && out !== null) parts.push(out === 0 ? "Có thể hết hàng ngay trong ngày phân tích." : `Có thể hết hàng sau khoảng ${qty(out)} ngày.`);
      if (restock !== null) {
        parts.push(`Hàng bổ sung ${m.restockSource === "OPEN_PO" ? "từ đơn đang đặt" : "ước tính theo thời gian nhập"} về sau khoảng ${qty(restock)} ngày${gap !== null && gap > 0 ? `, nên có thể thiếu hàng khoảng ${qty(gap)} ngày` : ""}.`);
      }
      const notes: string[] = [];
      if (m.restockSource === "OPEN_PO") notes.push("Hãy xác nhận ngày giao với nhà cung cấp.");
      if (m.restockSource === "LEAD_TIME") notes.push("Thời gian nhập chỉ là ước tính, chưa có nghĩa là đã đặt hàng.");
      if (m.possibleStockoutBias === true) notes.push("Sản phẩm từng hết hàng gần đây nên nhu cầu thực có thể cao hơn số liệu bán.");
      // Dates only come from the live supply: the days in the metrics count from the day the alert was worked out.
      const { stockoutDate, restockDate } = stockDates(input.supply, m, restock);
      const rateText = rate !== null && rate > 0 ? qty(rate) : null;
      const lead = `Còn ${qty(stock)} sản phẩm có thể bán${rateText ? `, bán khoảng ${rateText}/ngày` : ""}`;
      const conclusion = stock === 0 ? `${emptyTitle}.${rateText ? ` Nhu cầu khoảng ${rateText}/ngày.` : ""}`
        : stock === null ? "Cần kiểm tra lại lượng tồn."
          : out === 0 ? `${lead} → có thể hết hàng ngay hôm nay.`
            : out !== null ? `${lead} → dự kiến hết hàng${stockoutDate ? ` ngày ${shortDate(stockoutDate)}` : ""} (sau ${qty(out)} ngày).`
              : `${lead}.`;
      return {
        title: stock === 0 ? emptyTitle : high ? "Có thể hết hàng nếu bán tốt hơn dự kiến" : "Sắp hết hàng",
        summary: parts.join(" "),
        conclusion,
        notes,
        todo: fallbackTodo("Kiểm tra tồn và cân nhắc nhập thêm"),
        facts: [
          { label: "Tồn có thể bán", value: qty(stock) },
          { label: "Hết hàng sau", value: dayText(out) },
          { label: "Hàng về sau", value: dayText(restock) },
        ],
        bar: out !== null && restock !== null ? {
          // "Dự kiến" rather than "tồn đủ bán đến": the owner should not read the first date as a promise. The second
          // mark tells a real order apart from the guess "if ordered today" (tab 1 spec §3.4).
          a: { label: stockoutDate && out > 0 ? `Dự kiến hết hàng: ${shortDate(stockoutDate)}` : "Dự kiến hết hàng", days: out },
          b: {
            label: input.supply?.hasOverdueOrder && m.restockSource === "OPEN_PO" ? "Chưa rõ ngày hàng về"
              : m.restockSource === "OPEN_PO" ? `Ngày giao hàng dự kiến${restockDate ? `: ${shortDate(restockDate)}` : ""}`
                : `Hàng về nếu đặt hôm nay${restockDate ? `: ${shortDate(restockDate)}` : ""}`,
            days: restock,
          },
          short: out < restock,
          verdict: out < restock ? `Có thể thiếu hàng khoảng ${qty(gap ?? restock - out)} ngày` : "Hàng kịp về trước khi hết",
        } : null,
        primary: replenishmentLink(input.variantId),
        valueLabel: valueLabel(input.type),
      };
    }
    case "LOW_STOCK": {
      // What can be sold (lots at their handling mark left out); older alerts only know the stock.
      const stock = num(m, "sellableNow") ?? num(m, "stockAvailable");
      const emptyTitle = (num(m, "stockAvailable") ?? 0) > 0 ? "Không còn hàng có thể bán" : "Đã hết hàng";
      const lead = num(m, "leadTimeDays");
      const onOrder = num(m, "onOrderQty");
      const reorder = num(m, "reorderPoint");
      const parts = [stock === 0 ? `${emptyTitle} nhưng vẫn có nhu cầu.`
        : stock === null ? "Cần kiểm tra lại lượng tồn."
          : `Còn ${qty(stock)} sản phẩm có thể bán${avg !== null && avg > 0 ? `, bán trung bình ${qty(avg)}/ngày` : ""}${cover !== null && stock !== 0 ? ` → đủ bán khoảng ${qty(cover)} ngày` : ""}.`];
      if (onOrder !== null && onOrder > 0) parts.push(`Đang đặt ${qty(onOrder)} sản phẩm, chưa về.`);
      if (reorder !== null) parts.push(`Tồn (cộng hàng đang đặt) đã chạm mức cần đặt thêm: ${qty(reorder)} sản phẩm.`);
      return {
        title: stock === 0 ? emptyTitle : "Sắp hết hàng",
        summary: parts.join(" "),
        conclusion: parts[0],
        notes: m.possibleStockoutBias === true ? ["Sản phẩm từng hết hàng gần đây nên nhu cầu thực có thể cao hơn số liệu bán."] : [],
        todo: "Kiểm tra tồn và hàng đang đặt trước khi cân nhắc nhập thêm",
        facts: [
          { label: "Tồn có thể bán", value: qty(stock) },
          { label: "Bán TB/ngày (30 ngày)", value: avg === null ? "—" : qty(avg) },
          { label: "Đang đặt, chưa về", value: qty(onOrder ?? 0) },
        ],
        bar: cover !== null && lead !== null && lead > 0 ? {
          a: { label: "Tồn đủ bán", days: cover }, b: { label: "Thời gian nhập hàng", days: lead }, short: cover < lead,
          verdict: cover < lead ? "Tồn có thể hết trước khi hàng mới về" : "Tồn còn đủ cho đến khi hàng về",
        } : null,
        primary: replenishmentLink(input.variantId),
        valueLabel: null,
      };
    }
    case "SLOW_MOVING": {
      const days = num(m, "daysWithoutSale");
      const sold = num(m, "sold30");
      const never = m.neverSold === true;
      const summary = never ? "Chưa ghi nhận lần bán nào." : days === null ? "Sản phẩm đang bán chậm." : `Đã ${qty(days)} ngày chưa bán được.`;
      const noSaleDays = num(m, "noSaleDays");
      const maxUnits = num(m, "maxUnitsInWindow");
      const age = num(m, "ageDays");
      const stockText = stock === null ? "" : ` Còn ${qty(stock)} sản phẩm có thể bán.`;
      const overLimit = !never && days !== null && (noSaleDays === null || days >= noSaleDays);
      const conclusion = never ? `Sản phẩm đã có trong hệ thống${age === null ? "" : ` ${qty(age)} ngày`} nhưng chưa ghi nhận lần bán nào.${stockText}`
        : overLimit ? `Đã ${qty(days)} ngày chưa bán được${noSaleDays === null ? "" : ` (ngưỡng báo ${qty(noSaleDays)} ngày)`}.${sold === null ? "" : ` 30 ngày gần nhất bán ${qty(sold)} sản phẩm.`}${stockText}`
          : `${sold === null ? "Lượng bán 30 ngày gần nhất rất thấp" : `30 ngày gần nhất chỉ bán ${qty(sold)} sản phẩm`}${maxUnits === null ? "" : ` (ngưỡng báo: từ ${qty(maxUnits)} sản phẩm trở xuống)`}.${stockText}`;
      return {
        title: never ? "Chưa ghi nhận lần bán" : "Bán chậm",
        summary: `${summary}${sold === null ? "" : ` 30 ngày gần nhất bán được ${qty(sold)} sản phẩm (đã trừ hàng trả).`}${stock === null ? "" : ` Còn ${qty(stock)} sản phẩm có thể bán.`}`,
        conclusion,
        notes: [],
        todo: fallbackTodo("Giảm giá hoặc chạy khuyến mãi"),
        facts: [
          never ? { label: "Lần bán", value: "Chưa từng" } : { label: "Số ngày chưa bán", value: days === null ? "—" : qty(days) },
          { label: "Bán 30 ngày", value: qty(sold) },
          { label: "Tồn có thể bán", value: qty(stock) },
        ],
        bar: overLimit && days !== null && noSaleDays !== null ? {
          a: { label: "Số ngày chưa bán", days }, b: { label: "Ngưỡng báo", days: noSaleDays }, short: true,
          verdict: days > noSaleDays ? `Vượt ngưỡng báo ${qty(days - noSaleDays)} ngày` : "Vừa chạm ngưỡng báo",
        } : null,
        primary: scenarioLink(input.variantId),
        valueLabel: valueLabel(input.type),
      };
    }
    case "DECLINING_SALES": {
      const unit = input.unitName?.trim().toLocaleLowerCase("vi-VN") || "cái";
      const period = num(m, "periodDays");
      const recent = num(m, "recentUnits");
      const previous = num(m, "previousUnits");
      const drop = num(m, "dropPct");
      const known = period !== null && recent !== null && previous !== null;
      // The limits the alert was raised against; alerts from before they were stored just leave this out.
      const mediumPct = num(m, "mediumPct");
      const highPct = num(m, "highPct");
      const limit = drop === null ? "" : highPct !== null && drop >= highPct ? `, vượt ngưỡng Cao ${qty(highPct)}%`
        : mediumPct !== null && drop >= mediumPct ? `, vượt ngưỡng Trung bình ${qty(mediumPct)}%` : "";
      return {
        title: "Số lượng bán giảm",
        summary: known
          ? `Trong ${qty(period)} ngày qua bán được ${qty(recent)} ${unit}, ${drop === null ? "" : `giảm ${qty(drop)}% `}so với ${qty(period)} ngày trước đó (${qty(previous)} ${unit}). Số lượng bán đã trừ số lượng hàng trả lại.`
          : "Lượng bán gần đây giảm so với kỳ trước.",
        conclusion: known
          ? `${qty(period)} ngày gần đây bán ${qty(recent)}, so với ${qty(previous)} ở kỳ trước${drop === null ? "" : ` (giảm ${qty(drop)}%${limit})`}.`
          : "Lượng bán gần đây giảm so với kỳ trước.",
        periods: known ? { days: period, recent, previous, dropPct: drop } : undefined,
        notes: input.reasonCode === "DECLINE_POSSIBLY_STOCKOUT" ? ["Việc hết hàng có thể ảnh hưởng đến kết quả này."] : [],
        todo: fallbackTodo("Tìm hiểu nguyên nhân"),
        facts: [
          { label: "Kỳ này", value: qty(recent) },
          { label: "Kỳ trước", value: qty(previous) },
          { label: "Mức giảm", value: drop === null ? "—" : `${qty(drop)}%` },
        ],
        bar: null,
        primary: { label: "Xem phân tích bán hàng", to: salesResultsLink(input.variantId, period) },
        valueLabel: null,
      };
    }
    case "OVERSTOCK": {
      const excess = num(m, "excessQty");
      const threshold = num(m, "thresholdDays");
      const target = num(m, "targetDays");
      const conclusion = stock === null ? "Lượng tồn cao so với tốc độ bán gần đây."
        : `Còn ${qty(stock)} sản phẩm${avg !== null && avg > 0 ? `, bán khoảng ${paceText(avg)}/ngày` : ""}${cover !== null ? ` → đủ bán khoảng ${qty(cover)} ngày${threshold === null ? "" : ` (ngưỡng báo ${qty(threshold)} ngày)`}` : ""}.${excess !== null && target !== null ? ` Dư khoảng ${qty(excess)} sản phẩm so với mức hợp lý ${qty(target)} ngày bán.` : ""}`;
      return {
        title: "Tồn kho quá nhiều",
        conclusion,
        summary: `Lượng tồn cao so với tốc độ bán gần đây.${stock === null ? "" : ` Còn ${qty(stock)} sản phẩm.`}${cover === null ? "" : ` Ước tính đủ bán khoảng ${qty(cover)} ngày.`}${excess === null ? "" : ` So với mức tồn mục tiêu, dư khoảng ${qty(excess)} sản phẩm.`}`,
        notes: m.possibleStockoutBias === true ? ["Sản phẩm từng hết hàng gần đây nên nhu cầu thực có thể cao hơn số liệu bán."] : [],
        todo: fallbackTodo("Cân nhắc tạm dừng nhập thêm hoặc khuyến mãi"),
        facts: [
          { label: "Tồn có thể bán", value: qty(stock) },
          { label: "Đủ bán", value: dayText(cover) },
          { label: "Dư so với mục tiêu", value: qty(excess) },
        ],
        bar: cover !== null && target !== null ? {
          a: { label: "Tồn đủ bán", days: cover }, b: { label: "Mức hợp lý", days: target }, short: cover > target,
          verdict: cover > target ? `Nhiều hơn mức hợp lý khoảng ${qty(cover - target)} ngày bán` : "Trong mức hợp lý",
        } : null,
        primary: scenarioLink(input.variantId),
        valueLabel: valueLabel(input.type),
      };
    }
    case "EXPIRATION_RISK": {
      const lotQty = num(m, "lotQuantity");
      const daysLeft = num(m, "daysToExpiry");
      const risk = num(m, "atRiskQty");
      const projected = num(m, "projectedSellableQty");
      const rate = num(m, "avgDaily30");
      const expiry = formatDate(input.expirationDate ?? (typeof m.expirationDate === "string" ? m.expirationDate : null));
      const lotsLink: FindingAction = { label: "Xem lô hàng", to: input.lotItemId ? `/inventory/lots?focus=${encodeURIComponent(input.lotItemId)}` : "/inventory/lots" };
      // An expired or unsellable lot has no forecast behind it, so the days are counted from today; a lot that may not
      // sell in time keeps the days of the analysis, which its sales figures were worked out for.
      const expiryDay = (input.expirationDate ?? (typeof m.expirationDate === "string" ? m.expirationDate : null))?.slice(0, 10) ?? null;
      const liveDays = expiryDay ? daysUntil(expiryDay, shopToday()) : daysLeft;
      // Who the lot came from, for every lot card: from the analysis' handling, or the name older analyses kept.
      const lotSupplier = handlingOf(m.lotHandling)?.return;
      const supplierFact: Fact[] = lotSupplier
        ? [{ label: "Nhà cung cấp", value: lotSupplier.supplier ? `${lotSupplier.supplier.name}${lotSupplier.supplierFrom === "CATALOG" ? " (NCC ưu tiên của SKU)" : ""}` : "Chưa rõ" }]
        : typeof m.supplierName === "string" && m.supplierName ? [{ label: "Nhà cung cấp", value: m.supplierName }] : [];
      if (input.reasonCode === "EXPIRED_IN_STOCK") {
        const over = liveDays === null ? null : Math.abs(liveDays);
        return {
          title: "Đã hết hạn nhưng còn tồn",
          summary: `${lot} đã hết hạn (${expiry}). Còn ${qty(lotQty)} sản phẩm trong lô.`,
          conclusion: `${lot} đã hết hạn ngày ${expiry}${over ? ` (quá ${qty(over)} ngày)` : ""}, còn ${qty(lotQty)} sản phẩm trong kho.`,
          notes: [],
          todo: "Ngừng bán, kiểm tra và xử lý lô hàng",
          facts: [
            { label: "Số lượng trong lô", value: qty(lotQty) },
            { label: "Hạn dùng", value: expiry },
            { label: "Tình trạng", value: daysLeft === null ? "Đã quá hạn" : `Quá hạn ${qty(Math.abs(daysLeft))} ngày` },
            ...supplierFact,
          ],
          bar: null, primary: lotsLink, valueLabel: valueLabel(input.type),
        };
      }
      if (input.reasonCode === "UNSELLABLE_NEAR_EXPIRY") {
        return {
          title: "Lô hàng không thể bán",
          summary: `${lot} được ghi nhận không thể bán. Còn ${qty(lotQty)} sản phẩm trong lô.`,
          conclusion: `${lot} được ghi nhận không thể bán, còn ${qty(lotQty)} sản phẩm. Hạn dùng ${expiry}${liveDays !== null && liveDays > 0 ? ` (còn ${qty(liveDays)} ngày)` : ""}.`,
          notes: [],
          todo: "Kiểm tra và xử lý lô hàng",
          facts: [
            { label: "Số lượng trong lô", value: qty(lotQty) },
            { label: "Hạn dùng", value: expiry },
            { label: "Tình trạng", value: "Không thể bán" },
            ...supplierFact,
          ],
          bar: null, primary: lotsLink, valueLabel: valueLabel(input.type),
        };
      }
      const needDays = rate !== null && rate > 0 && lotQty !== null ? Math.ceil(lotQty / rate) : null;
      const handling = m.stage === "CLEARANCE";
      // At the mark, the lot's handling is read as it is now: what returns and quarantines left of it.
      const liveStock = handling ? handlingOf(m.lotHandling)?.stock ?? null : null;
      const lead = `${lot} hết hạn ngày ${expiry}${daysLeft === null ? "" : ` (còn ${qty(daysLeft)} ngày)`}, còn ${qty(liveStock ?? lotQty)} sản phẩm.`;
      const clearanceDays = num(m, "clearanceDays");
      // Selling stops at the handling mark; older analyses did not store the days to it, so they are worked out.
      const sellDays = num(m, "sellDays") ?? (daysLeft !== null && clearanceDays !== null ? Math.max(0, daysLeft - clearanceDays) : null);
      // What happens to the lot at the handling mark, from the return terms it was bought on.
      const h = handlingOf(m.lotHandling);
      const returns = h ? h.handling === "RETURN" : m.returnable === true;
      const refundPct = h ? h.return.refundPct : num(m, "refundPct");
      const atMark = returns
        ? `trả nhà cung cấp${refundPct === null ? "" : ` (hoàn ${qty(refundPct)}% giá vốn)`}`
        : `cách ly lô, hủy khi hết hạn${(h ? h.return.status !== "NOT_STATED" : m.returnable === false) ? "" : " (chưa khai điều kiện đổi trả với nhà cung cấp)"}`;
      const sale = rate !== null && rate > 0 && projected !== null && risk !== null
        ? `${lead} Bán khoảng ${paceText(rate)}/ngày thì đến mốc xử lý chỉ bán được khoảng ${qty(projected)}, còn khoảng ${qty(risk)} sẽ phải ${atMark}.`
        : `${lead} Gần đây chưa có nhu cầu bán${risk === null ? "" : `, khoảng ${qty(risk)} sẽ phải ${atMark}`}.`;
      const conclusion = handling
        ? `${lead} Đã đến mốc xử lý${clearanceDays === null ? "" : ` (còn ${qty(clearanceDays)} ngày trở xuống)`}: ngừng bán và ${atMark}.`
        : sale;
      // The mark is `clearanceDays` before expiry; a lot at it is handled now.
      const markDay = h?.markDate ?? (expiryDay && clearanceDays !== null ? new Date(Date.parse(`${expiryDay}T00:00:00Z`) - clearanceDays * 86_400_000).toISOString().slice(0, 10) : null);
      const supplier = typeof m.supplierName === "string" && m.supplierName ? `Nhà cung cấp ${m.supplierName}` : "Nhà cung cấp";
      const where = m.returnSource === "CATALOG" ? " (theo điều kiện trong danh mục của nhà cung cấp)" : m.returnSource === "RECEIPT" ? " (theo phiếu nhập của lô)" : "";
      const termsLink: FindingAction = {
        label: m.returnable === true || m.returnable === false ? "Xem hoặc sửa điều kiện đổi trả" : "Khai điều kiện đổi trả",
        to: typeof m.receiptId === "string" && m.receiptId ? `/purchases/receipts/${m.receiptId}` : "/purchases/suppliers",
      };
      const when = handling ? `Đã đến mốc xử lý${markDay ? ` (${shortDate(markDay)})` : ""}` : `Tại mốc xử lý${markDay ? ` (${shortDate(markDay)})` : ""}`;
      const returnInfo: ReturnInfo = returns
        ? { tone: "return", title: `${when}: trả nhà cung cấp`, text: `${supplier} nhận trả hàng cận date, hoàn ${qty(refundPct ?? 0)}% giá vốn${where}.`, link: termsLink }
        : m.returnable === false
          ? { tone: "quarantine", title: `${when}: cách ly lô`, text: `${supplier} không nhận trả hàng cận date${where}, nên phần còn lại sẽ cách ly và hủy khi hết hạn.`, link: termsLink }
          : { tone: "unknown", title: `${when}: cách ly lô`, text: "Chưa khai điều kiện đổi trả cận date với nhà cung cấp, nên đang tính như không trả được: phần còn lại sẽ cách ly và mất toàn bộ vốn.", link: termsLink };
      const returnSlip: FindingAction = { label: "Lập phiếu trả nhà cung cấp", to: `/purchases/returns?${new URLSearchParams({ lotItemId: input.lotItemId ?? "" })}` };
      const handleAction: FindingAction = h
        ? h.nextAction === "RETURN" ? returnSlip : { ...lotsLink, label: h.nextAction === "QUARANTINE" ? "Cách ly lô" : "Xem lô hàng" }
        : returns ? returnSlip : { ...lotsLink, label: "Cách ly lô" };
      // With the lot's handling, in a few words: the supplier's terms, and what went back, what is off the shelf and what
      // is left. The whole of it is in the evidence ("Xem căn cứ").
      const choice = h ? lotChoice(h) : null;
      const counts = h ? handlingCounts(h) : null;
      const capShort = h?.return.cap && counts && h.return.status === "ELIGIBLE" && h.return.cap.remaining < counts.stock - counts.defective
        ? ` Hạn mức trả kỳ này chỉ còn ${qty(h.return.cap.remaining)}.` : "";
      const handlingInfo: ReturnInfo | null = h ? {
        tone: h.handling === "RETURN" ? "return" : h.return.status === "NOT_STATED" ? "unknown" : "quarantine",
        title: `${when}: ${choice}`,
        text: `${termsBrief(h.return)}.${capShort} ${progressBrief(h)}.`,
        link: {
          label: h.return.status === "NOT_STATED" ? "Khai chính sách đổi trả" : "Xem chính sách đổi trả",
          to: supplierPolicyLink(h.return.supplier?.id),
        },
      } : null;
      const handlingTitle = h
        ? h.nextAction === "WAIT_RETURN" ? "Đã cách ly, chờ trả nhà cung cấp"
          : h.nextAction === "WAIT_EXPIRY" ? "Đã cách ly, chờ hết hạn để hủy" : `Đã đến mốc xử lý: ${choice}`
        : returns ? "Đã đến mốc xử lý: trả nhà cung cấp" : "Đã đến mốc xử lý: cách ly lô";
      return {
        title: handling ? handlingTitle : "Có thể không bán hết trước mốc xử lý",
        conclusion,
        returnInfo: handlingInfo ?? returnInfo,
        summary: handling
          ? `${lot}${daysLeft === null ? "" : ` còn ${qty(daysLeft)} ngày đến hạn`}${(liveStock ?? lotQty) === null ? "" : `, còn ${qty(liveStock ?? lotQty)} sản phẩm`}${(h?.returned?.quantity ?? 0) > 0 ? ` (đã trả NCC ${qty(h!.returned!.quantity)})` : ""}. Đã đến mốc xử lý: ${atMark}.`
          : `${lot}${daysLeft === null ? "" : ` còn ${qty(daysLeft)} ngày đến hạn`}${lotQty === null ? "" : `, còn ${qty(lotQty)} sản phẩm`}.${projected === null ? "" : ` Dự kiến bán được khoảng ${qty(projected)} trước mốc xử lý.`}${risk === null ? "" : ` Ước tính ${qty(risk)} sản phẩm sẽ phải ${atMark}.`}`,
        notes: [],
        todo: handling ? (h ? NEXT_ACTION[h.nextAction] : returns ? "Trả nhà cung cấp phần còn lại" : "Cách ly lô, hủy khi hết hạn") : fallbackTodo("Giảm giá để bán trước mốc xử lý"),
        facts: [
          ...(handling && h && (h.returned?.quantity ?? 0) > 0
            ? [
              { label: "Đã trả NCC", value: `${qty(h.returned!.quantity)} (${qty(h.returned!.slips)} phiếu)` },
              { label: "Còn lại trong lô", value: qty(h.stock) },
            ]
            : [{ label: "Số lượng trong lô", value: qty(handling && h ? h.stock : lotQty) }]),
          { label: "Hạn dùng", value: expiry },
          { label: handling ? "Cần xử lý" : "Còn lại tại mốc xử lý", value: qty(handling && h ? h.stock : risk) },
          ...(handling && h?.defective ? [{ label: "Hàng lỗi đã cách ly", value: qty(h.defective) }] : []),
          ...supplierFact,
        ],
        bar: sellDays !== null && needDays !== null && !handling ? {
          a: { label: "Còn đến mốc xử lý", days: sellDays }, b: { label: "Cần để bán hết lô", days: needDays }, short: sellDays < needDays,
          verdict: sellDays < needDays ? "Với tốc độ bán hiện tại, lô này không bán hết trước mốc xử lý" : "Tốc độ bán hiện tại đủ để bán hết lô trước mốc xử lý",
        } : null,
        primary: handling && input.lotItemId ? handleAction : input.lotItemId ? lotSimulationLink(input.lotItemId) : scenarioLink(input.variantId),
        valueLabel: valueLabel(input.type),
      };
    }
  }
}
