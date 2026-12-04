import type { ReplenishmentItem } from "@/api/ai-insights";
import { shopToday } from "../hide-utils";
import { formatDate } from "../today/describe-finding";

export interface IncomingOrder { poCode: string; qty: number; arrivalDate: string; overdue: boolean }
export interface ExplainStep { key: "demand" | "stock" | "need"; title: string; headline: string; lines: string[] }
export interface ReplenishmentExplanation {
  steps: ExplainStep[];
  /** Plain-number formula for the quantity, e.g. "24 + 6 − 8 = 22". */
  formula: string | null;
  /** What the numbers of the formula are, in the order they appear. */
  formulaNote: string;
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
  if (item.orderByDate) parts.push(item.orderByDate.slice(0, 10) <= shopToday() ? "Nên đặt ngay hôm nay." : `Nên đặt trước ${formatDate(item.orderByDate)}.`);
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

/** Why the reserve is the size it is, in one sentence: the owner's minimum, or what the system worked out and for whom. */
function safetySentence(d: Record<string, unknown>, review: number | null): string | null {
  const value = num(d, "safetyStock");
  if (value === null) return null;
  const auto = num(d, "safetyAuto");
  const window = num(d, "safetyWindowDays");
  const demandPart = num(d, "safetyDemandPart");
  if (auto === null || window === null || demandPart === null) return `Tồn dự phòng ${fmt(value)}.`;
  if (d.safetyUsedManual === true) return `Tồn dự phòng ${fmt(value)}: bạn đặt mức tối thiểu ${fmt(num(d, "safetyManualMin") ?? value)}, cao hơn mức hệ thống tự tính (${fmt(auto)}).`;
  const reasons = [`mức bán trong ${fmt(window)} ngày (thời gian chờ hàng${review === null ? "" : ` và ${fmt(review)} ngày đến lần đặt kế tiếp`}) có thể cao hơn dự báo khoảng ${fmt(demandPart)} sản phẩm`];
  const late = num(d, "safetyLeadTimePart") ?? 0;
  if (late > 0) reasons.push(`nhà cung cấp từng giao trễ nên giữ thêm khoảng ${fmt(late)}`);
  const who = d.importance === "A" ? ", sản phẩm bán chạy" : d.importance === "C" ? ", sản phẩm ít quan trọng" : "";
  const level = num(d, "serviceLevelPct");
  return `Tồn dự phòng ${fmt(value)}: ${reasons.join("; ")}${level === null ? "" : ` (mức đảm bảo ${level}%${who})`}.`;
}

/** The three steps for a suggestion counted from the day the order would land. */
function explainFromLanding(item: Pick<ReplenishmentItem, "details" | "suggestedQty" | "stockoutDate" | "supply">): ReplenishmentExplanation {
  const d = item.details;
  const when = item.supply ? "hiện tại" : "lúc phân tích";
  const lands = num(d, "landsInDays") ?? 0;
  const review = num(d, "reviewPeriodDays");
  const demand = num(d, "demandAfterLanding");
  const whenLands = num(d, "stockWhenLands") ?? 0;
  const landing = num(d, "landingInPeriod") ?? 0;
  const safety = num(d, "safetyStock");
  const stock = num(d, "stockAvailable");
  const unsellable = num(d, "unsellableLotUnits") ?? 0;
  const sellable = num(d, "sellableStock");
  const onOrder = num(d, "onOrder") ?? 0;
  const position = num(d, "position");
  const rawNeed = num(d, "rawNeed");
  const reorderPoint = num(d, "reorderPoint");
  const minOrder = num(d, "minOrderQty");
  const multiple = num(d, "orderMultiple");
  const source = typeof d.leadTimeSource === "string" && LEAD_SOURCES[d.leadTimeSource] ? ` (${LEAD_SOURCES[d.leadTimeSource]})` : "";

  const demandLines = [`Đặt hôm nay, hàng về sau khoảng ${fmt(lands)} ngày${source}. Sau đó khoảng ${review === null ? "vài" : fmt(review)} ngày nữa mới đến lần đặt tiếp theo, nên hàng nhập lần này phải đủ bán trong khoảng thời gian đó.`];

  const stockLines: string[] = [];
  if (stock !== null) {
    stockLines.push(unsellable > 0 && sellable !== null
      ? `Tồn có thể bán ${when} ${fmt(stock)}, trừ ${fmt(unsellable)} có thể không bán kịp trước hạn = ${fmt(sellable)}.`
      : `Tồn có thể bán ${when}: ${fmt(stock)}.`);
  }
  if (whenLands <= 0 && (sellable ?? 0) > 0) stockLines.push("Tồn hiện tại dự kiến bán hết trước khi hàng về. Khách mua trong những ngày hết hàng coi như không bán được nên không nhập bù phần đó.");
  stockLines.push(onOrder > 0 ? `Hàng đã đặt, chưa về: ${fmt(onOrder)}${landing > 0 ? `, trong đó ${fmt(landing)} về đúng giai đoạn này` : ""}.` : "Chưa có hàng nào đang về.");

  const rounded = rawNeed !== null && item.suggestedQty !== Math.ceil(rawNeed);
  const needLines: string[] = [];
  const reserve = safetySentence(d, review);
  if (reserve) needLines.push(reserve);
  if (rounded) needLines.push(`Cần ${fmt(rawNeed ?? 0)} nên làm tròn lên ${fmt(item.suggestedQty)} theo điều kiện đặt hàng${minOrder !== null ? ` (tối thiểu ${fmt(minOrder)}${multiple !== null && multiple > 1 ? `, bán theo bội số ${fmt(multiple)}` : ""})` : ""}.`);

  const have = whenLands + landing;
  const formula = demand !== null && safety !== null && rawNeed !== null ? `${fmt(demand)} + ${fmt(safety)} − ${fmt(have)} = ${fmt(rawNeed)}` : null;
  let whyNow: string | null = null;
  if (position !== null && reorderPoint !== null && position <= reorderPoint) {
    whyNow = `Hàng hiện có và đang về (${fmt(position)}) không còn đủ cho thời gian chờ hàng cộng tồn dự phòng (${fmt(reorderPoint)}), nên cần đặt thêm.`;
  } else if (item.stockoutDate) {
    whyNow = `Dù tính cả hàng đang đặt, mặt hàng vẫn có thể hết vào ${formatDate(item.stockoutDate)}.`;
  }

  return {
    steps: [
      { key: "demand", title: "1. Hàng mới phải đủ bán bao nhiêu?", headline: demand === null ? "Chưa đủ dữ liệu để tính nhu cầu" : `Dự kiến bán ${fmt(demand)} sản phẩm trong ${review === null ? "giai đoạn sau khi hàng về" : `${fmt(review)} ngày sau khi hàng về`}`, lines: demandLines },
      { key: "stock", title: "2. Còn bao nhiêu khi hàng về?", headline: `Dự kiến còn ${fmt(whenLands)} sản phẩm${landing > 0 ? `, cộng ${fmt(landing)} đang về` : ""} khi hàng mới về`, lines: stockLines },
      { key: "need", title: "3. Cần nhập bao nhiêu?", headline: `Nên nhập ${fmt(item.suggestedQty)} sản phẩm`, lines: needLines },
    ],
    formula,
    formulaNote: "(nhu cầu sau khi hàng về + tồn dự phòng − hàng còn lại khi hàng về)",
    whyNow,
    incoming: incomingOrders(d),
    complete: demand !== null && rawNeed !== null,
  };
}

/** Turns the stored calculation inputs of a suggestion into three owner-readable steps; every number comes from the stored details. */
export function explainReplenishment(item: Pick<ReplenishmentItem, "details" | "suggestedQty" | "stockoutDate" | "supply">): ReplenishmentExplanation {
  // Suggestions stored before the quantity was counted from the day the order lands keep their own explanation.
  if (num(item.details, "landsInDays") !== null && num(item.details, "stockWhenLands") !== null) return explainFromLanding(item);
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
    formulaNote: "(nhu cầu + tồn dự phòng − hàng có sẵn và đang về)",
    whyNow,
    incoming,
    complete: demand !== null && position !== null && rawNeed !== null,
  };
}
