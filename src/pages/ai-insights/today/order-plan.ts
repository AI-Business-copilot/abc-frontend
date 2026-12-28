import type { StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { readDay } from "../supply/supply-text";
import { addDays } from "../charts/chart-utils";
import { shopToday } from "../hide-utils";
import { shortDate } from "./describe-finding";
import { nextOrderFromOrders, nextOrderIfOrdered, stockWithOrder, type NextOrder } from "./next-order";
import { amountOf } from "./quantity-breakdown";

/**
 * "Kế hoạch nhập hàng": a tool to try the quantity the owner means to buy and see what it leads to — what it costs, when it
 * lands, when the next order is due to keep the reserve and when the shelf runs empty if nothing more is ordered. Every
 * date is read from the projected stock: the server's line for the suggested quantity, the same walk redone here for
 * another one. No rule of the suggestion is worked out again here.
 */

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const EPS = 1e-6;
const num = (details: Record<string, unknown> | undefined, key: string) => {
  const value = details?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

type Suggestion = NonNullable<SupplyView["suggestion"]>;

/** "Đặt tối thiểu 10 cái · Bội số đặt hàng 5 cái": only the rules above 1. */
export function orderTerms(suggestion: Suggestion, unit = "cái"): string | null {
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const min = suggestion.minOrderQty;
  const multiple = suggestion.orderMultiple;
  const terms = [min !== null && min > 1 ? `Đặt tối thiểu ${q(min)}` : null, multiple !== null && multiple > 1 ? `Bội số đặt hàng ${q(multiple)}` : null].filter(Boolean);
  return terms.length ? terms.join(" · ") : null;
}

/** What is wrong with a valid quantity: the order rules (said together when both fail), then the gap it leaves. */
export function planWarnings(supply: SupplyView, qty: number, unit = "cái"): string[] {
  const suggestion = supply.suggestion;
  if (!suggestion) return [];
  const warnings: string[] = [];
  const min = suggestion.minOrderQty;
  const multiple = suggestion.orderMultiple;
  const short = min !== null && min > 1 && qty < min;
  const off = multiple !== null && multiple > 1 && qty % multiple !== 0;
  if (short && off) warnings.push(`Số lượng này chưa đáp ứng mức đặt tối thiểu ${fmt(min!)} và bội số ${fmt(multiple!)} ${unit}.`);
  else if (short) warnings.push(`Số lượng này thấp hơn mức đặt tối thiểu ${fmt(min!)} ${unit}.`);
  else if (off) warnings.push(`Số lượng đặt chưa đúng bội số ${fmt(multiple!)} ${unit}.`);
  // The gap is stored to a decimal: only below anything it could have been is the quantity surely short of it.
  const raw = num(suggestion.calculation, "rawNeed");
  if (raw !== null && qty < raw - 0.05) {
    // Said as "Vì sao đề xuất nhập X?" says the gap: "khoảng 2,3 cái", or "dưới 0,1 cái" for one rounded to 0.
    const need = amountOf(raw, unit);
    warnings.push(`Số lượng này thấp hơn lượng cần bổ sung để đáp ứng nhu cầu và duy trì dự phòng (${need.prefix.toLocaleLowerCase("vi-VN")} ${need.value} ${need.unit}).`);
  }
  return warnings;
}

export type PlanCost =
  | { kind: "amount"; amount: number; diff: number | null }
  | { kind: "hidden" | "noPrice" | "unknown" };

/**
 * The cost of the quantity: the server's amount for the suggested one, the quantity times the same unit cost for another.
 * Null is a price this person may not see; 0 is a price not set, never "free".
 */
export function planCost(suggestion: Suggestion, qty: number): PlanCost {
  if (suggestion.amount === null) return { kind: "hidden" };
  if (suggestion.amount === 0 || suggestion.unitCost === 0) return { kind: "noPrice" };
  if (qty === suggestion.qty) return { kind: "amount", amount: suggestion.amount, diff: null };
  if (suggestion.unitCost === null) return { kind: "unknown" };
  const amount = Math.round(qty * suggestion.unitCost);
  return { kind: "amount", amount, diff: amount - suggestion.amount };
}

/** The day the plan is counted from, and whether it can be read as today's. */
export type PlanDay = {
  /** The first day of the projected stock (its day 0); null without one. */
  origin: string | null;
  isToday: boolean;
  /** Counted from a day before today: to be read again before ordering. */
  stale: boolean;
  /** The suggestion and the projected stock were read on different days: not put together as one plan. */
  mismatch: { suggestion: string; projection: string } | null;
};

export function planDay(result: StockProjectionResult | null | undefined, supply: SupplyView, today = shopToday()): PlanDay {
  const origin = result?.startDate ?? null;
  const read = readDay(supply);
  return {
    origin,
    isToday: origin !== null && origin === today,
    stale: origin !== null && origin < today,
    mismatch: origin && read && origin !== read ? { suggestion: read, projection: origin } : null,
  };
}

export const STALE_PLAN = "Cần tính lại theo ngày hiện tại trước khi quyết định đặt.";

/** "Nếu đặt hôm nay (28/12) · Dự kiến nhận hàng 02/01", from the line's own first day and landing day. */
export function planWhen(day: PlanDay, landing: number | null): string {
  if (!day.origin) return "Chưa xác định ngày nhận hàng";
  const from = day.isToday ? `Nếu đặt hôm nay (${shortDate(day.origin)})` : `Theo phương án đặt ngày ${shortDate(day.origin)}`;
  return `${from} · ${landing === null ? "Chưa xác định ngày nhận hàng" : `Dự kiến nhận hàng ${shortDate(addDays(day.origin, landing))}`}`;
}

/** The days before the goods land with nothing left to sell and some demand: the same whatever the quantity. */
export function shortBeforeLanding(result: StockProjectionResult | null | undefined, landing: number): boolean {
  const projection = result?.projection;
  if (!projection) return false;
  return projection.stock.slice(0, landing).some((level, day) => level <= EPS && (projection.demand[day] ?? 0) > 0);
}

/**
 * The first day from the landing on with nothing left at its end while there is still demand: the day the shelf runs
 * empty if nothing more is ordered after this order (the orders already in the line still count). Null without one.
 */
export function stockoutAfter(series: readonly number[], demand: readonly number[], landing: number): number | null {
  for (let day = Math.max(0, landing); day < series.length; day++) if (series[day] <= EPS && (demand[day] ?? 0) > 0) return day;
  return null;
}

export type BoxLine = { text: string; strong?: boolean };
/**
 * One result: `known` has a day (or "now"); `none` has none in the whole projected stretch after the landing; `missing`
 * has too little to tell. `date` says the value is a date rather than words.
 */
export type PlanBox = { value: string; date: boolean; state: "known" | "none" | "missing"; lines: BoxLine[]; compare: string | null };

const KEEP_RESERVE = "Để duy trì mức dự phòng";

/**
 * "Nên đặt đợt tiếp theo", from the next order after the landing (`nextOrderAfter`). One sentence at most says what is
 * special about it; on a plan of another day no "now" is said as advice. `orders`: the next order from the orders on the
 * way, where "this order" means none.
 */
export function nextBox(next: NextOrder | null, day: PlanDay, orders = false): PlanBox {
  if (!next || !day.origin) return { value: "Chưa xác định", date: false, state: "missing", lines: [{ text: "Chưa đủ số liệu để tính lịch nhập tiếp." }], compare: null };
  if (!next.orderOn || !next.arriveBy) {
    return { value: "Chưa xác định", date: false, state: "none", lines: [{ text: `Chưa xác định ngày cần đặt tiếp trong kỳ dự báo đến ${shortDate(next.horizon)}.` }], compare: null };
  }
  const due = addDays(next.arriveBy, -next.leadTime);
  const arrive: BoxLine = { text: `Cần nhận chậm nhất ${shortDate(next.arriveBy)}`, strong: true };
  const current = day.isToday;
  let value = shortDate(next.orderOn);
  let date = true;
  if (current && due < day.origin) { value = "Cần đặt ngay"; date = false; }
  else if (current && due === day.origin) { value = "Hôm nay"; date = false; }
  // A day already gone comes first (it can only happen counting from the orders on the way, which may land before a
  // delivery time from now, or have landed).
  const special = current && due < day.origin ? `Đã quá ngày nên đặt ${shortDate(due)}.`
    : next.coverDays !== null && next.coverDays <= 0 ? "Ngay ngày nhận hàng, tồn dự kiến vẫn thấp hơn mức dự phòng."
      : orders || current && due === day.origin ? null
        : next.orderOn < next.landing ? "Theo phương án này, cần đặt tiếp trước khi nhận đợt hàng này."
          : next.orderOn === next.landing ? "Dự kiến cần đặt tiếp ngay ngày nhận đợt này."
            : null;
  return { value, date, state: "known", lines: [arrive, { text: special ?? KEEP_RESERVE }], compare: null };
}

/** "Dự kiến hết hàng": the first empty day from the landing on, or none in the projected days. */
export function outBox(line: { series: number[]; landing: number } | null, demand: readonly number[], day: PlanDay): PlanBox {
  if (!line || !day.origin || line.landing >= line.series.length) return { value: "Chưa xác định", date: false, state: "missing", lines: [{ text: "Chưa đủ số liệu sau ngày nhận hàng." }], compare: null };
  const out = stockoutAfter(line.series, demand, line.landing);
  const after: BoxLine = { text: "Nếu không đặt thêm sau đợt này" };
  if (out === null) {
    return { value: "Chưa hết hàng", date: false, state: "none", lines: [{ text: `Trong kỳ dự báo đến ${shortDate(addDays(day.origin, line.series.length - 1))}` }, after], compare: null };
  }
  return { value: shortDate(addDays(day.origin, out)), date: true, state: "known", lines: out === line.landing ? [{ text: "Ngay ngày nhận hàng" }, after] : [after], compare: null };
}

/**
 * One line under a box of a tried quantity, against the same box of the suggested one: the same day, the suggested one's
 * day, or that neither has one in the projected days. Without a reading on both sides, nothing.
 */
export function compareLine(tried: PlanBox, suggested: PlanBox, label: string, none: { both: string; one: string }): string | null {
  if (tried.state === "missing" || suggested.state === "missing") return null;
  if (tried.state === "known" && suggested.state === "known") return tried.value === suggested.value ? "Không đổi so với đề xuất" : `${label}: ${suggested.value}`;
  if (tried.state === "none" && suggested.state === "none") return `${label}: ${none.both}`;
  return `${label}: ${suggested.state === "known" ? suggested.value : none.one}`;
}

/** The reserve and the delivery time the screens count with (as `next-order.ts` reads them). */
function reserveOf(result: StockProjectionResult, supply: SupplyView) {
  const safety = result.projection?.safetyStock ?? num(supply.suggestion?.calculation, "safetyStock") ?? 0;
  const leadTime = supply.suggestion?.leadTimeDays ?? result.projection?.leadTimeDays ?? 0;
  return { safety, leadTime };
}

export type PlanBasis = { facts: Array<{ label: string; value: string }>; lines: string[]; mark: boolean };

/** Behind "Xem căn cứ lịch nhập tiếp theo": why the next order falls on its day. Null with nothing to explain. */
export function planBasis(next: NextOrder | null, result: StockProjectionResult | null | undefined, supply: SupplyView, unit = "cái", emptyOn: string | null = null): PlanBasis | null {
  if (!next || !result?.projection) return null;
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const { safety } = reserveOf(result, supply);
  const review = num(supply.suggestion?.calculation, "reviewPeriodDays");
  const facts: PlanBasis["facts"] = [];
  const lines: string[] = [];
  if (safety <= EPS) {
    lines.push("Mức dự phòng bằng 0, nên chưa xác định được ngày nên đặt tiếp dựa trên mức dự phòng.");
  } else {
    facts.push({ label: "Mức dự phòng đang dùng", value: q(safety) });
    if (!next.arriveBy || next.coverDays === null) {
      lines.push(`Chưa dự kiến xuống dưới mức dự phòng đến hết ${shortDate(next.horizon)}.`);
    } else if (next.coverDays <= 0) {
      lines.push("Ngay ngày nhận, tồn cuối ngày dự kiến thấp hơn mức dự phòng.");
    } else {
      facts.push({ label: "Dự kiến giữ mức dự phòng đến hết", value: shortDate(addDays(next.arriveBy, -1)) });
      facts.push({ label: "Thời gian duy trì kể từ khi nhận", value: `${fmt(next.coverDays)} ngày` });
    }
    if (review !== null) facts.push({ label: "Chu kỳ đặt hàng đang dùng", value: `${fmt(review)} ngày` });
    if (next.arriveBy && next.coverDays !== null && next.coverDays > 0) {
      const due = addDays(next.arriveBy, -next.leadTime);
      lines.push(`Từ ${shortDate(next.arriveBy)}, tồn cuối ngày có thể xuống dưới mức dự phòng.`);
      lines.push(`Với thời gian giao ${fmt(next.leadTime)} ngày, cần đặt đợt tiếp theo vào khoảng ${shortDate(due)} để hàng dự kiến về kịp.`);
      if (review !== null && next.coverDays < review) lines.push("Theo phương án này, cần nhập tiếp sớm hơn chu kỳ thông thường.");
    }
    if (next.arriveBy && emptyOn && emptyOn !== next.arriveBy) lines.push("Xuống dưới mức dự phòng không đồng nghĩa với hết hàng.");
  }
  return { facts, lines, mark: (result.projection.writeOff ?? []).some((units) => units > 0) };
}

/**
 * The guesses the line rests on, said only for orders in it: one past its day is counted from the day after the plan's
 * first day; one without the supplier's day lands on a day the system works out.
 */
export function planAssumptions(result: StockProjectionResult | null | undefined, supply: SupplyView): string[] {
  const projection = result?.projection;
  const origin = result?.startDate;
  if (!projection || !origin) return [];
  const inLine = projection.arrivals.filter((arrival) => arrival.qty > 0 && arrival.offset < projection.stock.length);
  const lines: string[] = [];
  const guess = (code: string) => supply.incoming.some((order) => order.poCode === code && order.estimatedArrival);
  if (inLine.some((arrival) => arrival.overdue && !guess(arrival.poCode))) lines.push(`Đơn quá ngày giao được tạm tính về sớm nhất ngày ${shortDate(addDays(origin, 1))}.`);
  // Past an estimate only: no day was promised, so it is not called overdue.
  if (inLine.some((arrival) => arrival.overdue && guess(arrival.poCode))) lines.push(`Đơn chưa có ngày giao đã qua ngày nhận ước tính; hệ thống tạm tính hàng về ngày ${shortDate(addDays(origin, 1))}.`);
  const guessed = new Set(inLine
    .filter((arrival) => !arrival.overdue && supply.incoming.some((order) => order.poCode === arrival.poCode && order.estimatedArrival))
    .map((arrival) => arrival.offset));
  if (guessed.size === 1) lines.push(`Đơn chưa có ngày giao được tạm tính nhận vào ngày ${shortDate(addDays(origin, [...guessed][0]))}.`);
  else if (guessed.size > 1) lines.push("Ngày nhận của các đơn chưa có lịch giao là ngày hệ thống ước tính.");
  return lines;
}

export type PlanResult = { next: PlanBox; out: PlanBox; nextOrder: NextOrder | null; emptyOn: string | null };

/** The two results of a quantity, on its own line. */
export function planResult(result: StockProjectionResult | null | undefined, supply: SupplyView, qty: number, day: PlanDay): PlanResult & { line: { series: number[]; landing: number } | null } {
  const line = stockWithOrder(result, supply, qty);
  const projection = result?.projection;
  const nextOrder = nextOrderIfOrdered(result, supply, qty);
  const out = outBox(line, projection?.demand ?? [], day);
  const empty = line ? stockoutAfter(line.series, projection?.demand ?? [], line.landing) : null;
  return { line, nextOrder, next: nextBox(nextOrder, day), out, emptyOn: empty !== null && day.origin ? addDays(day.origin, empty) : null };
}

/**
 * The tried quantity's results, each with one line against the suggested quantity's. The suggested side is the server's
 * own line only: without it, nothing is compared.
 */
export function comparePlans(tried: PlanResult, suggested: PlanResult | null, suggestedQty: number, unit = "cái"): PlanResult {
  if (!suggested) return tried;
  const label = `Theo đề xuất ${fmt(suggestedQty)} ${unit}`;
  return {
    ...tried,
    next: { ...tried.next, compare: compareLine(tried.next, suggested.next, label, { both: "cũng chưa xác định trong kỳ", one: "chưa xác định trong kỳ" }) },
    out: { ...tried.out, compare: compareLine(tried.out, suggested.out, label, { both: "cũng chưa hết trong kỳ", one: "chưa hết trong kỳ" }) },
  };
}

/** The suggested quantity's line is the server's only when the server drew it for that quantity. */
export const serverLineFor = (result: StockProjectionResult | null | undefined, qty: number) => result?.projection?.withOrder?.qty === qty;

/** The plan with nothing more to order: the next order from the orders on the way, and what it is counted from. */
export function planFromOrders(supply: SupplyView, result: StockProjectionResult | null | undefined): { next: NextOrder; basis: string } | null {
  const next = nextOrderFromOrders(result, supply);
  if (!next?.orderOn || !next.arriveBy) return null;
  const codes = [...new Set((result?.projection?.arrivals ?? []).filter((arrival) => arrival.qty > 0).map((arrival) => arrival.poCode))];
  return {
    next,
    basis: codes.length === 1 ? `Dựa trên tồn kho có thể bán và hàng dự kiến còn nhận từ đơn ${codes[0]}.`
      : codes.length > 1 ? "Dựa trên tồn kho có thể bán và các đơn đang về."
        : "Dựa trên tồn kho có thể bán sau lần nhận hàng gần nhất.",
  };
}

export { MARK_NOTE } from "../charts/stock-chart-data";
export const takesOutAtMark = (result: StockProjectionResult | null | undefined) => (result?.projection?.writeOff ?? []).some((units) => units > 0);
