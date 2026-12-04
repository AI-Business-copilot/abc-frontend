import type { ReplenishmentItem } from "@/api/ai-insights";
import { formatDate } from "../today/describe-finding";

export interface IncomingOrder { poCode: string; qty: number; arrivalDate: string; overdue: boolean }
export interface ExplainStep { key: "demand" | "stock" | "need"; title: string; headline: string; lines: string[] }
export interface ReplenishmentExplanation {
  steps: ExplainStep[];
  /** Plain-number formula for the quantity, e.g. "24 + 6 − 8 = 22". */
  formula: string | null;
  whyNow: string | null;
  incoming: IncomingOrder[];
  complete: boolean;
}

export const LEAD_SOURCES: Record<string, string> = {
  SUPPLIER: "theo nhà cung cấp",
  HISTORY: "theo các lần nhập trước",
  VARIANT: "theo thông tin sản phẩm",
  DEFAULT: "theo giá trị mặc định",
};

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const num = (details: Record<string, unknown>, key: string) => {
  const value = details[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

/** One-sentence situation shown on the list card. */
export function replenishmentSituation(item: Pick<ReplenishmentItem, "details" | "stockoutDate" | "orderByDate">): string {
  const stock = num(item.details, "position");
  const onOrder = num(item.details, "onOrder") ?? 0;
  const rate = num(item.details, "dailyRate");
  const parts: string[] = [];
  if (stock !== null) parts.push(`Hiện có và đang về ${fmt(stock)} sản phẩm${onOrder > 0 ? ` (trong đó ${fmt(onOrder)} chưa về)` : ""}${rate !== null && rate > 0 ? `, dự kiến bán ${fmt(rate)}/ngày` : ""}.`);
  else parts.push("Cần xem xét lượng hàng còn lại.");
  if (item.stockoutDate) parts.push(`Có thể hết hàng ${formatDate(item.stockoutDate)}.`);
  if (item.orderByDate) parts.push(`Nên đặt trước ${formatDate(item.orderByDate)}.`);
  return parts.join(" ");
}

export function incomingOrders(details: Record<string, unknown>): IncomingOrder[] {
  if (!Array.isArray(details.incoming)) return [];
  return details.incoming.flatMap((entry): IncomingOrder[] => {
    if (!entry || typeof entry !== "object") return [];
    const po = entry as Record<string, unknown>;
    return typeof po.poCode === "string" && typeof po.qty === "number" && typeof po.arrivalDate === "string"
      ? [{ poCode: po.poCode, qty: po.qty, arrivalDate: po.arrivalDate, overdue: po.overdue === true }]
      : [];
  }).sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate));
}

function safetyLabel(details: Record<string, unknown>) {
  const source = details.safetyStockSource;
  if (source === "PRODUCT_SETTING") return "đặt riêng cho sản phẩm";
  if (typeof source === "string" && source.startsWith("AUTO_")) return `tự tính theo mức đảm bảo có hàng ${source.replace("AUTO_", "").replace("QUANTILE_", "").replace("PCT", "")}%`;
  return null;
}

/** Turns the stored calculation inputs of a suggestion into three owner-readable steps; every number comes from the stored details. */
export function explainReplenishment(item: Pick<ReplenishmentItem, "details" | "suggestedQty" | "stockoutDate" | "supply">): ReplenishmentExplanation {
  // With a live state the stock is the current one; otherwise it is the stock when the analysis ran.
  const when = item.supply ? "hiện tại" : "lúc phân tích";
  const d = item.details;
  const rate = num(d, "dailyRate");
  const forecast14 = num(d, "forecast14");
  const lead = num(d, "leadTimeDays");
  const review = num(d, "reviewPeriodDays");
  const protection = num(d, "protectionDays");
  const safety = num(d, "safetyStock");
  const target = num(d, "target");
  const stock = num(d, "stockAvailable");
  const unsellable = num(d, "unsellableLotUnits") ?? 0;
  const sellable = num(d, "sellableStock");
  const onOrder = num(d, "onOrder") ?? 0;
  const position = num(d, "position");
  const rawNeed = num(d, "rawNeed");
  const reorderPoint = num(d, "reorderPoint");
  const minOrder = num(d, "minOrderQty");
  const multiple = num(d, "orderMultiple");
  const demand = target !== null && safety !== null ? target - safety : null;
  const incoming = incomingOrders(d);

  const demandLines: string[] = [];
  if (lead !== null && review !== null && protection !== null) {
    demandLines.push(`Hàng cần đủ bán trong ${fmt(protection)} ngày: giao hàng ${fmt(lead)} ngày${typeof d.leadTimeSource === "string" && LEAD_SOURCES[d.leadTimeSource] ? ` (${LEAD_SOURCES[d.leadTimeSource]})` : ""} + chu kỳ đặt ${fmt(review)} ngày.`);
  }
  if (rate !== null) demandLines.push(`Nhu cầu dự kiến khoảng ${fmt(rate)} sản phẩm/ngày${forecast14 !== null ? `; 14 ngày tới khoảng ${fmt(forecast14)}` : ""}.`);

  const stockLines: string[] = [];
  if (stock !== null) {
    stockLines.push(unsellable > 0 && sellable !== null
      ? `Tồn có thể bán ${when} ${fmt(stock)}, trừ ${fmt(unsellable)} có thể không bán kịp trước hạn = ${fmt(sellable)}.`
      : `Tồn có thể bán ${when}: ${fmt(stock)}.`);
  }
  stockLines.push(onOrder > 0 ? `Hàng đã đặt, chưa về: ${fmt(onOrder)}.` : "Chưa có hàng nào đang về.");

  const rounded = rawNeed !== null && item.suggestedQty !== Math.ceil(rawNeed);
  const safetyText = safetyLabel(d);
  const needLines: string[] = [];
  if (safety !== null) needLines.push(`Tồn dự phòng ${fmt(safety)}${safetyText ? ` (${safetyText})` : ""}.`);
  if (rounded) needLines.push(`Làm tròn lên theo điều kiện đặt hàng${minOrder !== null ? ` (tối thiểu ${fmt(minOrder)}${multiple !== null && multiple > 1 ? `, bội số ${fmt(multiple)}` : ""})` : ""}: ${fmt(rawNeed ?? 0)} → ${fmt(item.suggestedQty)}.`);

  const formula = demand !== null && safety !== null && position !== null && rawNeed !== null
    ? `${fmt(demand)} + ${fmt(safety)} − ${fmt(position)} = ${fmt(rawNeed)}`
    : null;

  let whyNow: string | null = null;
  if (position !== null && reorderPoint !== null && position <= reorderPoint) {
    whyNow = `Lượng hàng hiện có và đang về (${fmt(position)}) đã chạm mức cần đặt thêm (${fmt(reorderPoint)}).`;
  } else if (item.stockoutDate) {
    whyNow = `Dù tính cả hàng đang đặt, mặt hàng vẫn có thể hết vào ${formatDate(item.stockoutDate)}.`;
  }

  return {
    steps: [
      { key: "demand", title: "1. Sẽ bán bao nhiêu?", headline: demand === null ? "Chưa đủ dữ liệu để tính nhu cầu" : `Dự kiến bán ${fmt(demand)} sản phẩm trong ${protection === null ? "khoảng cần giữ hàng" : `${fmt(protection)} ngày tới`}`, lines: demandLines },
      { key: "stock", title: "2. Đang có bao nhiêu?", headline: position === null ? "Chưa đủ dữ liệu về tồn kho" : `Đang có ${fmt(position)} sản phẩm (kể cả hàng đang về)`, lines: stockLines },
      { key: "need", title: "3. Cần nhập bao nhiêu?", headline: `Nên nhập ${fmt(item.suggestedQty)} sản phẩm`, lines: needLines },
    ],
    formula,
    whyNow,
    incoming,
    complete: demand !== null && position !== null && rawNeed !== null,
  };
}
