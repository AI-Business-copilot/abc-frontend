import type { StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { readDay } from "../supply/supply-text";
import { addDays } from "../charts/chart-utils";
import { shopToday } from "../hide-utils";
import { shortDate } from "./describe-finding";
import { nextOrderFromOrders, stockWithOrder, type NextOrder } from "./next-order";
import { roundingOf } from "./quantity-breakdown";

/**
 * "Kế hoạch nhập hàng": a quantity the owner weighs (the suggested one unless another is tried) and what it leads to: the
 * warnings about it, how long the stock stays above the reserve once it lands, and the two orders of the plan, this one and
 * the next. Every figure comes from the projected stock (no rule of the plan is worked out again here); it is worked out
 * from the quantity on the screen, so it always follows the latest one.
 */

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const EPS = 1e-6;
const num = (details: Record<string, unknown> | undefined, key: string) => {
  const value = details?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

/** What is wrong with a quantity: the supplier's rules, then the demand (independently of when the goods land). */
export function planWarnings(supply: SupplyView, qty: number, result: StockProjectionResult | null | undefined, unit = "cái"): string[] {
  const suggestion = supply.suggestion;
  if (!suggestion) return [];
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const warnings: string[] = [];
  const min = suggestion.minOrderQty;
  const multiple = suggestion.orderMultiple;
  if (min !== null && min > 1 && qty < min) warnings.push(`Số lượng này thấp hơn mức đặt tối thiểu ${q(min)}.`);
  if (multiple !== null && multiple > 1 && qty % multiple !== 0) warnings.push(`Số lượng đặt chưa đúng bội số ${fmt(multiple)}.`);
  // The gap is stored to a decimal: only below anything it could have been is the quantity surely short of it.
  const raw = num(suggestion.calculation, "rawNeed");
  if (raw !== null && qty < raw - 0.05) warnings.push("Số lượng này thấp hơn lượng cần bổ sung để đáp ứng nhu cầu và duy trì tồn kho dự phòng.");
  // More goods landing the same day do not help the days before it: said apart from the quantity.
  const line = stockWithOrder(result, supply, qty);
  const demand = result?.projection?.demand ?? [];
  if (line && line.series.slice(0, line.landing).some((level, day) => level <= EPS && (demand[day] ?? 0) > 0)) {
    warnings.push("Dù đặt số lượng này, cửa hàng vẫn có thể thiếu hàng trước ngày nhận hàng.");
  }
  return warnings;
}

export type PlanOutcome =
  | { kind: "days"; days: number; text: string; compare: string; notes: string[] }
  | { kind: "under" | "beyond"; text: string };

/**
 * How long the stock stays at or above the reserve after the goods land: the days to the first day under it, against the
 * ordering cycle. The cause of a longer stretch is named only for the suggested quantity, when the supplier's rules raised it.
 */
export function planOutcome(next: NextOrder | null, supply: SupplyView, qty: number, unit = "cái"): PlanOutcome | null {
  if (!next) return null;
  if (!next.arriveBy || next.coverDays === null) {
    return { kind: "beyond", text: `Dự kiến duy trì mức dự phòng đến hết ngày ${shortDate(next.horizon)} (hết kỳ dự báo). Chưa xác định được thời điểm cần nhận đợt hàng tiếp theo.` };
  }
  if (next.coverDays <= 0) return { kind: "under", text: "Ngay sau khi nhận hàng, tồn kho dự kiến vẫn thấp hơn mức dự phòng." };
  const suggestion = supply.suggestion;
  const review = num(suggestion?.calculation, "reviewPeriodDays");
  const notes: string[] = [];
  if (review !== null && next.coverDays < review) notes.push("Cần đặt đợt tiếp theo sớm hơn chu kỳ thông thường.");
  const raw = num(suggestion?.calculation, "rawNeed");
  if (review !== null && next.coverDays > review && suggestion && qty === suggestion.qty && raw !== null) {
    const rules = roundingOf(raw, suggestion.qty, suggestion.minOrderQty, suggestion.orderMultiple, unit).steps
      .some((step) => step.label.startsWith("Áp dụng số lượng tối thiểu") || step.label.startsWith("Làm tròn lên theo bội số"));
    if (rules) notes.push(`Thời gian này dài hơn chu kỳ đặt hàng thông thường. Số lượng đề xuất đã được tăng từ ${fmt(raw)} ${unit} lên ${fmt(qty)} ${unit} theo quy định đặt hàng của nhà cung cấp.`);
  }
  return {
    kind: "days", days: next.coverDays,
    text: `Dự kiến duy trì tồn kho không thấp hơn mức dự phòng từ ${shortDate(next.landing)} đến ${shortDate(addDays(next.arriveBy, -1))}.`,
    compare: review !== null ? `So với chu kỳ đặt hàng thông thường: ${fmt(review)} ngày.` : "",
    notes,
  };
}

export type Batch = { facts: Array<{ label: string; value: string }>; note: string | null };

/** This order: today, the day it lands and the delivery time. */
export function thisBatch(supply: SupplyView, next: NextOrder | null): Batch | null {
  const suggestion = supply.suggestion;
  if (!suggestion || suggestion.qty <= 0) return null;
  const today = readDay(supply) ?? shopToday();
  const lead = suggestion.leadTimeDays;
  const landing = next?.landing ?? (lead !== null ? addDays(today, Math.max(1, lead)) : null);
  return {
    facts: [{ label: "Nếu đặt hôm nay", value: shortDate(today) }, ...(landing ? [{ label: "Dự kiến nhận hàng", value: shortDate(landing) }] : [])],
    note: lead !== null ? `Thời gian giao hàng: ${fmt(lead)} ngày.` : null,
  };
}

/**
 * The next order: when to place it and when it has to land, with what is special about the day. A day to order already
 * gone (the latest delivery minus the delivery time falls before today) is said with its own date, not folded into today.
 * Without a day in the projected weeks, no day is made up.
 */
export function nextBatch(next: NextOrder | null, today: string): Batch | null {
  if (!next) return null;
  if (!next.orderOn || !next.arriveBy) {
    return { facts: [{ label: "Dự kiến nên đặt", value: "Chưa xác định" }], note: "Chưa xác định ngày cần đặt đợt tiếp theo trong phạm vi dự báo." };
  }
  const due = addDays(next.arriveBy, -next.leadTime);
  const value = due < today ? "Cần đặt ngay" : due === today ? "Hôm nay" : shortDate(next.orderOn);
  const note = due < today ? `Đã quá ngày nên đặt ${shortDate(due)}.`
    : next.now ? "Cần đặt thêm ngay hôm nay."
      : next.orderOn < next.landing ? "Theo phương án này, cần đặt thêm trước khi nhận đợt hàng hiện tại."
        : next.orderOn === next.landing ? "Dự kiến cần đặt tiếp ngay trong ngày nhận đợt này."
          : "Để hạn chế nguy cơ tồn kho xuống dưới mức dự phòng.";
  return { facts: [{ label: "Dự kiến nên đặt", value }, { label: "Cần nhận chậm nhất", value: shortDate(next.arriveBy) }], note };
}

/** The plan with nothing more to order: the next order from the orders on the way, and what it is counted from. */
export function planFromOrders(supply: SupplyView, result: StockProjectionResult | null | undefined): { next: NextOrder; basis: string } | null {
  const next = nextOrderFromOrders(result, supply);
  if (!next?.orderOn || !next.arriveBy) return null;
  const last = [...supply.incoming].sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate)).at(-1);
  return {
    next,
    basis: last ? `Dựa trên số lượng hàng dự kiến còn nhận từ đơn ${last.poCode} và tồn kho hiện tại.` : "Dựa trên tồn kho hiện tại sau lần nhận hàng gần nhất.",
  };
}


/** The projection counts all the stock while the suggestion leaves out what will not sell before it expires. */
export const LOT_NOTE = "Kế hoạch tồn kho hiện đang tính trên toàn bộ hàng trong kho, trong khi đề xuất nhập hàng đã tính đến lượng hàng có thể không bán kịp trước hạn dùng.";
export const countsUnsellable = (supply: SupplyView) => supply.stockAvailable > supply.sellableStock;
