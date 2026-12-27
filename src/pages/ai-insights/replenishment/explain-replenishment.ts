import type { ReplenishmentItem } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { shopToday } from "../hide-utils";
import { formatDate } from "../today/describe-finding";
import { markText } from "../today/stock-summary";

export interface IncomingOrder { poCode: string; qty: number; arrivalDate: string; overdue: boolean }
export interface ExplainStep { key: "demand" | "stock" | "need"; title: string; headline: string; lines: string[] }
export interface ReplenishmentExplanation {
  steps: ExplainStep[];
  /** Plain-number formula for the quantity, e.g. "24 + 6 − 8 = 22". */
  formula: string | null;
  /** What the numbers of the formula are, in the order they appear. */
  formulaNote: string;
  /** The same formula as numbers, for a laid-out sum; null when it cannot be worked out. */
  sum: { demand: number; safety: number; have: number; need: number } | null;
  /** The service level the reserve aims at, and why it differs from the shop's; said under the cards, not in them. */
  levelNote: string | null;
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

/** The reserve, said for the owner: how big, why it is kept and how much demand it aims to cover. */
function reserveLines(d: Record<string, unknown>, unit: string): string[] {
  const value = num(d, "safetyStock");
  if (value === null) return [];
  const head = `**Tồn kho dự phòng: ${fmt(value)} ${unit}**`;
  const auto = num(d, "safetyAuto");
  if (d.safetyUsedManual === true) {
    return [`${head}, theo mức tối thiểu bạn đã đặt (${fmt(num(d, "safetyManualMin") ?? value)} ${unit})${auto === null ? "" : `, cao hơn mức hệ thống tự tính (${fmt(auto)} ${unit})`}.`];
  }
  const late = (num(d, "safetyLeadTimePart") ?? 0) > 0;
  const lead = num(d, "leadTimeDays");
  const review = num(d, "reviewPeriodDays");
  const window = num(d, "safetyWindowDays");
  // Each fact on its own bullet: what the reserve is for and the days it covers (the service level is said under the cards).
  const lines = [`${head}, giúp hạn chế nguy cơ thiếu hàng khi nhu cầu bán cao hơn dự báo hoặc nhà cung cấp giao hàng trễ${late ? " (nhà cung cấp từng giao trễ)" : ""}.`];
  if (window !== null) lines.push(`Mức dự phòng được tính cho ${fmt(window)} ngày${lead !== null && review !== null ? ` (thời gian giao hàng ${fmt(lead)} ngày + chu kỳ đặt hàng ${fmt(review)} ngày)` : ""}, không bao gồm nhu cầu bán dự kiến.`);
  return lines;
}

/** The service level the reserve aims at; the shop's level moves one step up for a class-A product and one down for class C. */
function levelNote(d: Record<string, unknown>): string | null {
  const level = num(d, "serviceLevelPct");
  if (level === null || d.safetyUsedManual === true) return null;
  const base = num(d, "baseServiceLevelPct");
  const why = base === null ? ""
    : base === level ? " (mức chung của cửa hàng)"
      : d.importance === "A" ? `, cao hơn mức chung ${base}% của cửa hàng vì đây là mặt hàng mang lại nhiều lợi nhuận`
        : d.importance === "C" ? `, thấp hơn mức chung ${base}% của cửa hàng vì đây là mặt hàng mang lại ít lợi nhuận`
          : ` (mức chung của cửa hàng: ${base}%)`;
  return `Tồn kho dự phòng được tính với mức độ đáp ứng nhu cầu mục tiêu ${level}%${why}.`;
}

/** The three steps for a suggestion counted from the day the order would land. */
function explainFromLanding(item: Pick<ReplenishmentItem, "details" | "suggestedQty" | "stockoutDate" | "supply">, unit: string): ReplenishmentExplanation {
  const d = item.details;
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
  const leadTime = num(d, "leadTimeDays") ?? lands;
  const q = (value: number) => `${fmt(value)} ${unit}`;

  const demandLines = [`Thời gian giao hàng dự kiến: ${fmt(leadTime)} ngày.`];
  if (review !== null) demandLines.push(`Chu kỳ đặt hàng: ${fmt(review)} ngày.`);
  demandLines.push("Nhu cầu bán dự kiến đã bao gồm số lượng bán trong thời gian chờ nhận hàng đợt sau.");

  const stockLines: string[] = [];
  // What can be sold now: lots at or past their handling mark are left out; an older calculation has neither figure.
  const sellableNow = num(d, "sellableNow");
  const atMark = num(d, "atMarkUnits") ?? 0;
  const lotOut = num(d, "lotWriteOffInPeriod") ?? 0;
  // Same names as the detail on the alert; a calculation saved before sellableNow existed keeps its own wording.
  if (stock !== null && sellableNow === null) stockLines.push(`Tồn kho hiện tại: ${q(stock)}.`);
  else if (sellableNow !== null) {
    if (atMark > 0 && stock !== null) stockLines.push(`Tồn kho chưa trừ hàng đến mốc xử lý: ${q(stock)}.`);
    const mark = markText(atMark, unsellable, unit);
    if (mark) stockLines.push(mark);
    stockLines.push(`Có thể bán hiện tại: ${q(sellableNow)}.`);
  }
  if (lotOut > 0) stockLines.push(`Trong kỳ cần đáp ứng nhu cầu bán, dự kiến còn ${q(lotOut)} chưa bán hết khi đến mốc xử lý. Hệ thống không tính số hàng này vào lượng hàng có thể bán trong kỳ.`);
  if (whenLands <= 0 && (sellableNow ?? sellable ?? 0) > 0) stockLines.push("Tồn hiện tại dự kiến bán hết trước khi hàng về. Khách mua trong những ngày hết hàng coi như không bán được nên không nhập bù phần đó.");
  stockLines.push(onOrder > 0 ? `Hàng đã đặt, chưa về: ${q(onOrder)}${landing > 0 ? `, trong đó ${q(landing)} về đúng giai đoạn này` : ""}.` : "Chưa có hàng nào đang về.");

  const rounded = rawNeed !== null && item.suggestedQty !== Math.ceil(rawNeed);
  const needLines: string[] = [];
  needLines.push(...reserveLines(d, unit));
  if (rawNeed !== null && !rounded) needLines.push(`**Số lượng cần bổ sung: ${q(rawNeed)}**${item.suggestedQty !== rawNeed ? `, làm tròn lên **${q(item.suggestedQty)}**` : ""}.`);
  if (rounded) needLines.push(`**Số lượng cần bổ sung: ${q(rawNeed ?? 0)}**. Điều chỉnh lên **${q(item.suggestedQty)}** theo quy định đặt hàng của nhà cung cấp${minOrder !== null ? ` (tối thiểu ${fmt(minOrder)}${multiple !== null && multiple > 1 ? `, đặt theo bội số ${fmt(multiple)}` : ""})` : ""}.`);

  // Lots still on hand when the order lands but reaching their handling mark before the next one do not meet that demand.
  const have = whenLands - lotOut + landing;
  const sum = demand !== null && safety !== null && rawNeed !== null ? { demand, safety, have, need: rawNeed } : null;
  const formula = sum ? `${fmt(sum.demand)} + ${fmt(sum.safety)} − ${fmt(sum.have)} = ${fmt(sum.need)}` : null;
  let whyNow: string | null = null;
  if (position !== null && reorderPoint !== null && position <= reorderPoint) {
    whyNow = `Hàng hiện có và đang về (${fmt(position)}) không còn đủ cho thời gian chờ hàng cộng tồn dự phòng (${fmt(reorderPoint)}), nên cần đặt thêm.`;
  } else if (item.stockoutDate) {
    whyNow = `Nếu không đặt đơn này, dự kiến hết hàng vào ngày ${formatDate(item.stockoutDate).slice(0, 5)}${onOrder > 0 ? " (đã tính cả hàng đang chờ nhận)" : ""}.`;
  }
  // The stock the order meets is the stock at the end of the day before it lands.
  const eve = lands >= 1 ? formatDate(addDays(shopToday(), lands - 1)).slice(0, 5) : null;

  return {
    steps: [
      { key: "demand", title: "Nhu cầu bán dự kiến", headline: demand === null ? "Chưa đủ dữ liệu để tính nhu cầu." : `Dự kiến bán **${q(demand)}** ${review === null ? "trong giai đoạn sau khi nhận hàng" : `**trong ${fmt(review)} ngày** sau khi nhận hàng`}.`, lines: demandLines },
      { key: "stock", title: "Tồn kho khi hàng về", headline: `Dự kiến còn **${q(whenLands)}** **trong kho trước khi nhận hàng**${eve ? ` (tồn kho cuối ngày ${eve})` : ""}${landing > 0 ? `, cộng thêm ${q(landing)} từ đơn đang về` : ""}.`, lines: stockLines },
      { key: "need", title: "Số lượng đề xuất nhập", headline: `Nên nhập **${q(item.suggestedQty)}**.`, lines: needLines },
    ],
    formula,
    formulaNote: "(nhu cầu bán dự kiến + tồn kho dự phòng − tồn kho khi hàng về)",
    sum,
    levelNote: levelNote(d),
    whyNow,
    incoming: incomingOrders(d),
    complete: demand !== null && rawNeed !== null,
  };
}

/** Turns the stored calculation inputs of a suggestion into three owner-readable steps; every number comes from the stored details. */
export function explainReplenishment(item: Pick<ReplenishmentItem, "details" | "suggestedQty" | "stockoutDate" | "supply">, unit = "cái"): ReplenishmentExplanation {
  // Suggestions stored before the quantity was counted from the day the order lands keep their own explanation.
  if (num(item.details, "landsInDays") !== null && num(item.details, "stockWhenLands") !== null) return explainFromLanding(item, unit);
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
    sum: null,
    levelNote: null,
    whyNow,
    incoming,
    complete: demand !== null && position !== null && rawNeed !== null,
  };
}
