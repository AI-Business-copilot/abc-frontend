import type { StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { shortDate } from "./describe-finding";
import { stockWithOrder } from "./next-order";
import { planCost, planDay } from "./order-plan";
import { orderRounding } from "./quantity-breakdown";

/**
 * "Kế hoạch nhập hàng" (round 3, item 03): what ordering a quantity leads to, read from the projected stock of that
 * quantity — the server's line for the suggested one, the same walk (stockWithOrder) for another. One reading, the outcome,
 * serves the plan, its comparison and the chart alike:
 *   the day this order lands;
 *   the mark the next order is timed by — the first day from the landing on whose end-of-day stock is under the reserve
 *     (S > 0), or, with a reserve of 0, the first day the shelf is empty with demand on it — and that mark less the delivery
 *     time, the day to order the next delivery;
 *   apart from it, the first empty day after this order if nothing more is ordered.
 * Each mark is known, absent from a complete line ("none"), or not to be told ("missing"); absent is never read from a
 * line that is cut short or missing. Nothing is projected past the last day, and no rule of the suggestion is redone.
 */

const EPS = 1e-6;
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const money = (value: number) => `${Math.round(value).toLocaleString("vi-VN")} đ`;
const num = (details: Record<string, unknown> | undefined, key: string) => {
  const value = details?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

export type Mark = { state: "known"; offset: number } | { state: "none" } | { state: "missing" };

export type Outcome = {
  /** Day 0 of the line (yyyy-mm-dd) and whether it is today. */
  origin: string;
  isToday: boolean;
  /** The offset this order (or, for the orders on the way, the last of them) lands on. */
  landing: number;
  /** Delivery time in days; null when not known (not the same as 0). */
  lead: number | null;
  /** The reserve the screens count with; null when not known (never taken as 0). */
  reserve: number | null;
  /** What the next order is timed by: the reserve, or with a reserve of 0 the empty shelf; null without a reserve. */
  basis: "reserve" | "stockout" | null;
  /** The last projected day. */
  horizon: string;
  /** The first day under the reserve (or empty, for "stockout") from the landing on. */
  mark: Mark;
  /** The first empty day with demand from the landing on, and whether the shelf fills again after it (an order on the way). */
  empty: Mark & { again?: boolean };
  /** Orders already counted in the line (landing within the projected days). */
  withOrders: boolean;
  /** Units taken out at a lot's handling mark within the line. */
  writeOff: boolean;
};

/** The day the next order is due, and the special cases of that day. */
export type Timing =
  | { kind: "pair"; orderOn: number; arriveBy: number; today: boolean; before: "before" | "on" | null }
  | { kind: "sameDay"; day: number }
  | { kind: "late"; due: number; arriveBy: number }
  | { kind: "atLanding" }
  | { kind: "noLead"; arriveBy: number };

/** The reserve and the delivery time the screens count with (as next-order.ts reads them), without making up either. */
function inputsOf(result: StockProjectionResult, supply: SupplyView) {
  const projection = result.projection!;
  const reserve = projection.safetyStock ?? num(supply.suggestion?.calculation, "safetyStock");
  const lead = supply.suggestion ? supply.suggestion.leadTimeDays ?? projection.leadTimeDays ?? null : projection.leadTimeDays ?? null;
  return { reserve: reserve !== null && Number.isFinite(reserve) && reserve >= 0 ? reserve : null, lead: lead !== null && Number.isFinite(lead) && lead >= 0 ? lead : null };
}

function firstFrom(series: readonly number[], from: number, test: (level: number, day: number) => boolean): number | null {
  for (let day = Math.max(0, from); day < series.length; day++) if (test(series[day], day)) return day;
  return null;
}

/** The outcome of one line of stock landing on `landing`. */
export function outcomeOf(series: readonly number[], landing: number, result: StockProjectionResult, supply: SupplyView, today: string): Outcome | null {
  const projection = result.projection;
  const origin = result.startDate;
  if (!projection || !origin) return null;
  const demand = projection.demand;
  const { reserve, lead } = inputsOf(result, supply);
  const complete = series.length > 0 && series.length === demand.length && series.every(Number.isFinite) && demand.every(Number.isFinite) && landing >= 0 && landing < series.length;
  const horizon = addDays(origin, Math.max(0, demand.length - 1));
  const basis = reserve === null ? null : reserve > EPS ? "reserve" : "stockout";
  const emptyAt = (level: number, day: number) => level <= EPS && (demand[day] ?? 0) > 0;
  const emptyDay = complete ? firstFrom(series, landing, emptyAt) : null;
  const empty: Outcome["empty"] = !complete ? { state: "missing" } : emptyDay === null ? { state: "none" }
    : { state: "known", offset: emptyDay, again: series.slice(emptyDay + 1).some((level) => level > EPS) };
  let mark: Mark = { state: "missing" };
  if (complete && basis === "reserve") {
    const under = firstFrom(series, landing, (level) => level < reserve! - EPS);
    mark = under === null ? { state: "none" } : { state: "known", offset: under };
  } else if (complete && basis === "stockout") {
    mark = emptyDay === null ? { state: "none" } : { state: "known", offset: emptyDay };
  }
  const withOrders = projection.arrivals.some((arrival) => arrival.qty > 0 && arrival.offset < series.length);
  return {
    origin, isToday: origin === today, landing, lead, reserve, basis, horizon, mark, empty, withOrders,
    writeOff: (projection.writeOff ?? []).some((units) => units > 0),
  };
}

/** The outcome of ordering `qty` (the plan's own line), or null without one. */
export function planOutcome(result: StockProjectionResult | null | undefined, supply: SupplyView, qty: number, today: string): Outcome | null {
  const line = result ? stockWithOrder(result, supply, qty) : null;
  if (!line || !result?.projection) return null;
  // Without a delivery time the day this order lands is not known (only the server's own line carries one): none made up.
  if (inputsOf(result, supply).lead === null && result.projection.withOrder?.qty !== qty) return null;
  return outcomeOf(line.series, line.landing, result, supply, today);
}

/** With nothing to order: after the last order on the way lands, or from today's stock after a recent delivery. */
export function ordersOutcome(result: StockProjectionResult | null | undefined, supply: SupplyView, today: string): Outcome | null {
  const projection = result?.projection;
  if (!result || !projection) return null;
  const last = projection.arrivals.reduce<number | null>((max, arrival) => (max === null || arrival.offset > max ? arrival.offset : max), null);
  if (last === null && !(supply.recentOrders?.length)) return null;
  return outcomeOf(projection.stock, last ?? 0, result, supply, today);
}

/** When the next order is due, from a known mark. */
export function timingOf(outcome: Outcome): Timing | null {
  if (outcome.mark.state !== "known") return null;
  const at = outcome.mark.offset;
  if (outcome.lead === null) return { kind: "noLead", arriveBy: at };
  if (at <= outcome.landing) return { kind: "atLanding" };
  if (outcome.lead === 0) return { kind: "sameDay", day: at };
  const due = at - outcome.lead;
  if (due < 0) return { kind: "late", due, arriveBy: at };
  return { kind: "pair", orderOn: due, arriveBy: at, today: outcome.isToday && due === 0, before: due < outcome.landing ? "before" : due === outcome.landing ? "on" : null };
}

const day = (outcome: Outcome, offset: number) => shortDate(addDays(outcome.origin, offset));

export type ScheduleView = {
  pair: { orderOn: string; orderNote: string | null; arriveBy: string; arriveNote: string | null; lead: string } | null;
  lines: string[];
  /** The first empty day after this order, apart from the next order's mark; null when it is that mark (reserve 0). */
  empty: { label: string; value: string | null; text: string | null } | null;
};

/**
 * The next order as it is read on the plan. `orders`: the outcome is counted from the orders on the way (no "this order"
 * to order before, and no empty day of its own — the opening says it).
 */
export function scheduleView(outcome: Outcome | null, unit = "cái", orders = false): ScheduleView {
  const q = (value: number) => `${fmt(value)} ${unit}`;
  if (!outcome || outcome.mark.state === "missing" && outcome.basis !== null) return { pair: null, lines: ["Chưa đủ dữ liệu để tính lịch nhập tiếp."], empty: null };
  const lines: string[] = [];
  let pair: ScheduleView["pair"] = null;
  const reserveBasis = outcome.basis === "reserve";
  const horizon = shortDate(outcome.horizon);
  const timing = timingOf(outcome);
  const lead = outcome.lead;
  const under = outcome.reserve !== null ? q(outcome.reserve) : "";
  // Why the next delivery is due on that day: the reserve reached, or with none the shelf empty.
  const why = (at: number) => reserveBasis ? `Từ ${day(outcome, at)}, tồn dự kiến xuống dưới mức dự phòng ${under}.` : "Để hàng dự kiến về kịp ngày hết hàng.";

  if (outcome.basis === null) {
    lines.push("Chưa có mức dự phòng để tính lịch nhập tiếp.");
  } else if (outcome.mark.state === "none") {
    lines.push(reserveBasis ? `Dự kiến giữ được mức dự phòng đến hết ${horizon} (hết kỳ dự báo).` : `Dự kiến còn hàng đến hết ${horizon} (hết kỳ dự báo).`);
    lines.push(`Chưa xác định ngày cần đặt tiếp vì dự báo chỉ đến ${horizon}.`);
  } else if (timing) {
    if (timing.kind === "pair") {
      pair = {
        orderOn: day(outcome, timing.orderOn), orderNote: timing.today ? "Hôm nay" : null,
        arriveBy: day(outcome, timing.arriveBy), arriveNote: reserveBasis ? null : "Ngày dự kiến hết hàng", lead: `Giao ${fmt(lead!)} ngày`,
      };
      lines.push(why(timing.arriveBy));
      if (!orders && timing.before === "before") lines.push("Theo phương án này, cần đặt đợt sau trước khi nhận đợt đang xem.");
      if (!orders && timing.before === "on") lines.push("Theo phương án này, cần đặt đợt sau ngay trong ngày nhận đợt này.");
    } else if (timing.kind === "sameDay") {
      lines.push(`Đặt và cần nhận trong ngày ${day(outcome, timing.day)} (thời gian giao 0 ngày).`, why(timing.day));
    } else if (timing.kind === "late") {
      const keep = reserveBasis ? "duy trì mức dự phòng" : "tránh hết hàng";
      lines.push(`Để nhận chậm nhất ${day(outcome, timing.arriveBy)}, theo thời gian giao ${fmt(lead!)} ngày cần đặt từ ngày ${day(outcome, timing.due)}.${outcome.isToday ? ` Nếu đặt ngay vẫn có thể không kịp ${keep}.` : ""}`);
      lines.push(why(timing.arriveBy));
    } else if (timing.kind === "atLanding") {
      lines.push(reserveBasis ? `Ngay cuối ngày nhận ${orders ? "hàng" : "đợt này"}, tồn dự kiến vẫn dưới mức dự phòng ${under}.` : `Tồn dự kiến về 0 cuối ngày nhận ${orders ? "hàng" : "đợt này"}.`);
    } else {
      lines.push(`Cần nhận chậm nhất ${day(outcome, timing.arriveBy)}. Chưa có thời gian giao hàng để tính ngày đặt.`, why(timing.arriveBy));
    }
  }
  if (outcome.basis === "stockout") lines.push("Mặt hàng không có lượng dự phòng trong phép tính này.");

  // The empty day apart from the mark, only where the mark is the reserve (or unknown) and the plan is of this order.
  let empty: ScheduleView["empty"] = null;
  if (!orders && outcome.basis !== "stockout" && outcome.empty.state !== "missing") {
    const label = outcome.empty.state === "known" && outcome.empty.again ? "Lần đầu dự kiến hết hàng sau khi nhận đợt này"
      : outcome.withOrders ? "Dự kiến hết hàng nếu không đặt thêm sau đợt này" : "Hết hàng nếu chỉ nhập đợt này";
    if (outcome.empty.state === "known") {
      empty = { label, value: day(outcome, outcome.empty.offset), text: outcome.empty.offset === outcome.landing ? "Tồn dự kiến về 0 cuối ngày nhận." : null };
    } else {
      empty = { label, value: null, text: outcome.mark.state === "none" ? "Chưa dự kiến hết hàng trong khoảng dự báo sau khi nhận." : `Chưa dự kiến hết hàng đến hết ${horizon} (hết kỳ dự báo).` };
    }
  }
  return { pair, lines, empty };
}

/** "Nếu đặt hôm nay (31/12), dự kiến nhận 15 cái ngày 05/01." with the orders the line counts and the guesses it rests on. */
export function scenarioLines(outcome: Outcome, result: StockProjectionResult, supply: SupplyView, qty: number, unit = "cái"): { main: string; orders: string[] } {
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const landing = day(outcome, outcome.landing);
  const main = outcome.isToday
    ? `Nếu đặt hôm nay (${shortDate(outcome.origin)}), dự kiến nhận ${q(qty)} ngày ${landing}.`
    : `Theo phương án đặt ngày ${shortDate(outcome.origin)}, dự kiến nhận ${q(qty)} ngày ${landing}.`;
  return { main, orders: ordersLines(outcome, result, supply, unit) };
}

type Delivery = { code: string; qty: number; offset: number; overdue: boolean; guess: boolean };

/** The deliveries of the orders in the line, one per order and day (as the chart groups them). */
function deliveries(result: StockProjectionResult, supply: SupplyView): Delivery[] {
  const projection = result.projection!;
  const length = projection.stock.length;
  const map = new Map<string, Delivery>();
  for (const arrival of projection.arrivals) {
    if (!(arrival.qty > 0) || arrival.offset >= length) continue;
    const key = `${arrival.poCode}|${arrival.offset}`;
    const seen = map.get(key);
    const guess = supply.incoming.some((order) => order.poCode === arrival.poCode && order.estimatedArrival);
    map.set(key, seen ? { ...seen, qty: seen.qty + arrival.qty, overdue: seen.overdue || arrival.overdue } : { code: arrival.poCode, qty: arrival.qty, offset: arrival.offset, overdue: arrival.overdue, guess });
  }
  return [...map.values()].sort((a, b) => a.offset - b.offset);
}

/** Why a day of an order is only the system's: past the agreed day, past the estimate, or the estimate itself. */
const guessWhy = (delivery: Delivery) => delivery.overdue ? (delivery.guess ? "đã qua ngày nhận ước tính" : "đã quá ngày giao") : delivery.guess ? "chưa có ngày giao" : null;

function ordersLines(outcome: Outcome, result: StockProjectionResult, supply: SupplyView, unit: string): string[] {
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const list = deliveries(result, supply);
  if (list.length === 0) return [];
  const lines: string[] = [];
  if (list.length === 1) {
    const [only] = list;
    const why = guessWhy(only);
    lines.push(why
      ? `Đã tính hàng đang về từ đơn ${only.code} (${q(only.qty)}). Đơn ${why}, được tạm tính về ngày ${day(outcome, only.offset)}; các mốc bên dưới phụ thuộc ngày nhận này.`
      : `Đã tính hàng đang về từ đơn ${only.code} (${q(only.qty)}, về ${day(outcome, only.offset)}).`);
    return lines;
  }
  const codes = [...new Set(list.map((delivery) => delivery.code))];
  lines.push(`Đã tính hàng đang về từ ${codes.length} đơn (${codes.join(", ")}).`);
  const guessed = list.filter((delivery) => guessWhy(delivery));
  if (guessed.length === 1) lines.push(`Đơn ${guessed[0].code} ${guessWhy(guessed[0])}, được tạm tính về ngày ${day(outcome, guessed[0].offset)}; các mốc bên dưới phụ thuộc ngày nhận này.`);
  else if (guessed.length > 1) lines.push(`Ngày nhận của các đơn ${[...new Set(guessed.map((delivery) => delivery.code))].join(", ")} là ngày hệ thống tạm tính; các mốc bên dưới phụ thuộc các ngày này.`);
  return lines;
}

/** With nothing to order: what the plan is counted from. */
export function ordersScenario(outcome: Outcome, result: StockProjectionResult, supply: SupplyView, unit = "cái"): string[] {
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const list = deliveries(result, supply);
  if (list.length === 0) return ["Dựa trên tồn kho có thể bán sau lần nhận hàng gần nhất."];
  if (list.length === 1) {
    const [only] = list;
    return [`Nếu nhận ${q(only.qty)} từ đơn ${only.code} ngày ${day(outcome, only.offset)}${guessWhy(only) ? " như hệ thống tạm tính" : ""}:`];
  }
  const lines = [`Sau khi nhận hàng từ các đơn đang về (lần nhận cuối dự kiến ${day(outcome, outcome.landing)}):`];
  if (list.some((delivery) => guessWhy(delivery))) lines.push("Ngày nhận của một số đơn là ngày hệ thống tạm tính.");
  return lines;
}

/** The grounds behind "Xem căn cứ lịch nhập tiếp theo": how the day is found, the range, and the lots, nothing said above. */
export function scheduleBasis(outcome: Outcome | null, unit = "cái", orders = false): { description: string; lines: string[] } | null {
  if (!outcome || outcome.basis === null || outcome.mark.state === "missing") return null;
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const from = orders ? "kể từ ngày nhận hàng" : "kể từ ngày nhận đợt này";
  const lead = outcome.lead !== null ? ` (${fmt(outcome.lead)} ngày)` : "";
  const lines = outcome.basis === "reserve"
    ? [`Hệ thống tìm ngày đầu tiên ${from} mà tồn cuối ngày thấp hơn mức dự phòng (${q(outcome.reserve!)}). Thời điểm đặt được tính lùi theo thời gian giao${lead}.`]
    : [`Mức dự phòng bằng 0, nên lịch đặt đợt sau dựa trên ngày dự kiến hết hàng, tính lùi theo thời gian giao${lead}.`];
  if (outcome.basis === "reserve" && outcome.mark.state === "known") lines.push("Xuống dưới mức dự phòng không đồng nghĩa với hết hàng.");
  lines.push(`Tồn kho dự kiến tính đến hết ${shortDate(outcome.horizon)}.`);
  return { description: outcome.basis === "reserve" ? "Mức dự phòng và cách xác định ngày đặt" : "Cách xác định ngày đặt theo mốc hết hàng", lines };
}

/** The day a mark is compared by: the order day when both are plain pairs, else the day the next delivery is needed by. */
function compareDay(timing: Timing | null): { order: number | null; need: number } | null {
  if (!timing) return null;
  if (timing.kind === "pair") return { order: timing.orderOn, need: timing.arriveBy };
  if (timing.kind === "sameDay") return { order: timing.day, need: timing.day };
  if (timing.kind === "late" || timing.kind === "noLead") return { order: null, need: timing.arriveBy };
  return null;
}

const daysWord = (value: number) => `**${fmt(Math.abs(value))} ngày**`;

/**
 * "Nhập thêm 5 cái (+475.000 đ), dự kiến đặt đợt sau muộn hơn 6 ngày (so với 14/01 của đề xuất)." The tried quantity
 * against the suggested one, both on the same day, delivery time and range; days apart only between two real marks.
 */
export function compareLines(tried: Outcome | null, base: Outcome | null, triedQty: number, baseQty: number, supply: SupplyView, unit = "cái"): string[] {
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const more = triedQty > baseQty;
  const cost = supply.suggestion ? planCost(supply.suggestion, triedQty) : null;
  const money0 = cost?.kind === "amount" && cost.diff !== null && cost.diff !== 0 ? (cost.diff > 0 ? ` (+**${money(cost.diff)}**)` : ` (giảm **${money(-cost.diff)}**)`) : "";
  const lead = `${more ? "Nhập thêm" : "Nhập ít hơn"} **${q(Math.abs(triedQty - baseQty))}**${money0}`;
  if (!tried || !base || tried.mark.state === "missing" || base.mark.state === "missing" || tried.basis !== base.basis || tried.basis === null) {
    return [`${lead}.`, "Chưa đủ dữ liệu để đối chiếu lịch nhập tiếp theo."];
  }
  const reserveBasis = tried.basis === "reserve";
  const label = `Đề xuất ${q(baseQty)}`;
  const horizon = shortDate(tried.horizon);
  const lines: string[] = [];
  let orderShift: number | null = null;
  if (tried.mark.state === "known" && base.mark.state === "known") {
    const a = compareDay(timingOf(tried));
    const b = compareDay(timingOf(base));
    if (a && b && a.order !== null && b.order !== null) {
      orderShift = a.order - b.order;
      const was = day(base, b.order);
      lines.push(orderShift === 0 ? `${lead}. Ngày đặt đợt sau không đổi theo dự báo.`
        : orderShift > 0 ? `${lead}, dự kiến đặt đợt sau muộn hơn ${daysWord(orderShift)} (so với ${was} của đề xuất).`
          : `${lead}, dự kiến cần đặt đợt sau sớm hơn ${daysWord(orderShift)} (so với ${was} của đề xuất).`);
    } else if (a && b) {
      // A day to order held at today or already gone is no gain to count: the day the delivery is needed by is compared.
      orderShift = a.need - b.need;
      const was = day(base, b.need);
      lines.push(orderShift === 0 ? `${lead}. Mốc cần nhận đợt sau không đổi theo dự báo.`
        : orderShift > 0 ? `${lead}, dự kiến lùi mốc cần nhận đợt sau ${daysWord(orderShift)} (so với ${was} của đề xuất).`
          : `${lead}, mốc cần nhận đợt sau sớm hơn ${daysWord(orderShift)} (so với ${was} của đề xuất).`);
    } else {
      lines.push(`${lead}.`, "Chưa đủ dữ liệu để đối chiếu lịch nhập tiếp theo.");
      return lines;
    }
  } else if (tried.mark.state === "none" && base.mark.state === "known") {
    // The group names the suggestion's mark to set against; what this quantity keeps to the horizon is said once, below.
    lines.push(reserveBasis
      ? `${lead}. Theo đề xuất ${q(baseQty)}, cần nhận đợt sau chậm nhất ngày ${day(base, base.mark.offset)} để giữ mức dự phòng.`
      : `${lead}. Theo đề xuất ${q(baseQty)}, dự kiến hết hàng ngày ${day(base, base.mark.offset)}.`);
  } else if (tried.mark.state === "known" && base.mark.state === "none") {
    lines.push(`${lead}.`, reserveBasis ? `${label} chưa xuống dưới mức dự phòng trong kỳ đến ${horizon}.` : `${label} chưa dự kiến hết hàng trong kỳ đến ${horizon}.`);
  } else {
    lines.push(`${lead}.`, reserveBasis ? "Cả hai phương án chưa xuống dưới mức dự phòng trong kỳ dự báo." : "Cả hai phương án chưa dự kiến hết hàng trong kỳ dự báo.");
  }
  // The empty day, apart from the reserve: only where it says something the order day does not.
  if (reserveBasis && tried.empty.state !== "missing" && base.empty.state !== "missing") {
    if (tried.empty.state === "known" && base.empty.state === "known") {
      const shift = tried.empty.offset - base.empty.offset;
      if (shift === 0) { if (orderShift !== 0) lines.push("Ngày dự kiến hết hàng không đổi."); }
      else if (shift === orderShift) lines.push(`Ngày dự kiến hết hàng cũng ${shift > 0 ? "muộn" : "sớm"} hơn ${daysWord(shift)}.`);
      else lines.push(`Ngày dự kiến hết hàng ${shift > 0 ? "muộn" : "sớm"} hơn ${daysWord(shift)} (so với ${day(base, base.empty.offset)}).`);
    } else if (tried.empty.state === "none" && base.empty.state === "known") {
      lines.push(`Theo ${label.toLocaleLowerCase("vi-VN")}, dự kiến hết hàng ngày ${day(base, base.empty.offset)}.`);
    } else if (tried.empty.state === "known" && base.empty.state === "none") {
      lines.push(`Theo ${label.toLocaleLowerCase("vi-VN")}, chưa dự kiến hết hàng trong kỳ dự báo.`);
    }
  }
  return lines;
}

/**
 * "Xem ảnh hưởng của quy cách đặt hàng": the suggested quantity against the gap rounded up to a whole number before the
 * minimum and the multiple (q0), only when those rules really raised it, q0 is known for sure, and the two schedules
 * differ in a way that can be told. A comparison only: q0 is not an order that can be placed.
 */
export function termsEffect(result: StockProjectionResult | null | undefined, supply: SupplyView, today: string, unit = "cái"): string[] | null {
  const suggestion = supply.suggestion;
  if (!result?.projection || !suggestion || !(suggestion.qty > 0) || result.projection.withOrder?.qty !== suggestion.qty) return null;
  const raw = num(suggestion.calculation, "rawNeed");
  if (raw === null || !(raw > 0)) return null;
  const rounding = orderRounding(raw, suggestion.qty, suggestion.minOrderQty ?? num(suggestion.calculation, "minOrderQty"), suggestion.orderMultiple ?? num(suggestion.calculation, "orderMultiple"), unit);
  if (rounding.kind !== "steps") return null;
  const { whole, byMin, byMultiple, wholeKnown } = rounding.path;
  const Q = suggestion.qty;
  if (!(byMin || byMultiple) || !wholeKnown || !(whole > 0) || !(Q > whole)) return null;
  const base = planOutcome(result, supply, Q, today);
  const lower = planOutcome(result, supply, whole, today);
  if (!base || !lower || base.basis === null || base.basis !== lower.basis || base.mark.state === "missing" || lower.mark.state === "missing") return null;
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const cost = planCost(suggestion, whole);
  const extra = cost.kind === "amount" && cost.diff !== null && cost.diff < 0 ? ` (${money(-cost.diff)})` : "";
  const lines = [`Trước khi áp dụng quy cách đặt hàng, lượng cần bổ sung làm tròn là ${q(whole)}. Đề xuất ${q(Q)} cần thêm ${q(Q - whole)}${extra}.`];
  const reserveBasis = base.basis === "reserve";
  if (base.mark.state === "known" && lower.mark.state === "known") {
    const a = compareDay(timingOf(lower));
    const b = compareDay(timingOf(base));
    if (!a || !b) return null;
    const useOrder = a.order !== null && b.order !== null;
    const from = useOrder ? a.order! : a.need;
    const to = useOrder ? b.order! : b.need;
    if (from === to) return null;
    const what = useOrder ? "dự kiến đặt đợt sau" : "cần nhận đợt sau chậm nhất";
    lines.push(`Theo kịch bản ${q(whole)}, ${what} ${day(base, from)}; với ${q(Q)} là ${day(base, to)} (${to > from ? "muộn" : "sớm"} hơn ${fmt(Math.abs(to - from))} ngày).`);
  } else if (lower.mark.state === "known" && base.mark.state === "none") {
    lines.push(reserveBasis
      ? `Theo kịch bản ${q(whole)}, cần nhận đợt sau chậm nhất ${day(base, lower.mark.offset)}; với ${q(Q)}, dự kiến giữ được mức dự phòng đến hết ${shortDate(base.horizon)}.`
      : `Theo kịch bản ${q(whole)}, dự kiến hết hàng ngày ${day(base, lower.mark.offset)}; với ${q(Q)}, dự kiến còn hàng đến hết ${shortDate(base.horizon)}.`);
  } else return null;
  lines.push(`Phương án ${q(whole)} chỉ dùng để so sánh, chưa phù hợp quy cách đặt hàng.`);
  return lines;
}

/** The marks of the plan for the chart, from the same outcome: this landing, the next order, the day it is needed by, the empty day. */
/** `short`: the few words on the chart's own line, where the full title would run into the next one. */
export type PlanChartMark = { key: string; offset: number; title: string; short: string; note?: string; tone: "good" | "info" | "bad" };
export type PlanChart = { qty: number; heading: string; when: string; marks: PlanChartMark[]; sentences: string[]; status: string | null; risk: PlanRisk | null };

/** A run of days the plan's line cannot meet the sales (offsets, inclusive); `open`: it runs to the last projected day. */
export type PlanRun = { from: number; to: number; days: number; open: boolean };
/**
 * The shortage of the plan's own line, never that of ordering nothing: the run before this order lands (the same days
 * whatever the quantity, as nothing differs until then) and the runs after it if nothing more is ordered, and the stock
 * on the last day. Units and money only where the server counted them for exactly those days — the run before the landing
 * that the alert's own figures cover; after the landing none is made up here.
 */
export type PlanRisk = {
  landing: number;
  before: (PlanRun & { units: number | null; value: number | null }) | null;
  after: PlanRun[];
  end: { offset: number; level: number };
};

const SHORT = 0.05;

/** The plan's shortage runs, walked from its own line with the rule of the server (a closed day on an empty shelf does not break a run). */
export function planRisk(result: StockProjectionResult | null | undefined, supply: SupplyView, qty: number, valueAtRisk: number | null = null): PlanRisk | null {
  const projection = result?.projection;
  const line = result ? stockWithOrder(result, supply, qty) : null;
  if (!projection || !line || line.series.length === 0 || line.series.length !== projection.demand.length) return null;
  const { series, landing } = line;
  const demand = projection.demand;
  const writeOff = projection.writeOff ?? [];
  let level = Math.max(0, projection.sellableStart ?? supply.stockAvailable);
  const runs: PlanRun[] = [];
  /** The sales the line cannot meet, by run (index as in runs), to check the server's count against. */
  const missed: number[] = [];
  let open: PlanRun | null = null;
  series.forEach((end, offset) => {
    const received = projection.arrivals.filter((arrival) => arrival.offset === offset).reduce((sum, arrival) => sum + arrival.qty, 0) + (offset === landing ? Math.max(0, qty) : 0);
    const sold = Math.max(0, level + received - (writeOff[offset] ?? 0) - end);
    const want = demand[offset] ?? 0;
    const short = end <= SHORT && want - sold > SHORT;
    if (short) {
      if (!open) { open = { from: offset, to: offset, days: 0, open: false }; runs.push(open); missed.push(0); }
      open.to = offset;
      open.days += 1;
      missed[missed.length - 1] += want - sold;
    } else if (!(open && want <= EPS && end <= SHORT)) open = null;
    level = end;
  });
  const last = series.length - 1;
  for (const run of runs) run.open = run.to === last;
  const first = runs[0] && runs[0].from < landing ? runs[0] : null;
  let before: PlanRisk["before"] = null;
  if (first) {
    // The alert's own figures hold for this run only when they come from the same reading as this line (the same day and
    // forecast) and count the very same days and units — the same days alone could be another reading's — and the run
    // ends before this landing (the alert counts to the first delivery after the stock runs out).
    const { gapRun } = shortageRunsOf(supply);
    const sameReading = !planDay(result, supply).mismatch && ((supply.forecastAsOf ?? null) === null || (result!.forecastAsOf ?? null) === null || supply.forecastAsOf === result!.forecastAsOf);
    const same = sameReading && gapRun !== null && gapRun.fromOffset === first.from && gapRun.toOffset === first.to && first.to < landing
      && Math.abs(gapRun.units - missed[0]) <= 0.1 * first.days + 0.05;
    before = { ...first, units: same && gapRun!.units > 0 ? gapRun!.units : null, value: same && valueAtRisk !== null && valueAtRisk > 0 ? valueAtRisk : null };
  }
  return { landing, before, after: runs.filter((run) => run.from >= landing), end: { offset: last, level: series[last] } };
}

/** As stock-summary's shortageRuns: the run the alert counts its loss on. */
function shortageRunsOf(supply: SupplyView): { gapRun: { fromOffset: number; toOffset: number; units: number } | null } {
  const shortage = supply.shortage;
  if (!shortage) return { gapRun: null };
  if (supply.onOrder <= 0) return { gapRun: shortage.ifOrdered?.periods[0] ?? null };
  return { gapRun: supply.gapDays !== null && supply.gapDays > 0 ? shortage.now.periods[0] ?? null : null };
}

export type RiskFact = { label: string; value: string };

/** "Nguy cơ thiếu hàng" of the plan's chart: only what holds for this quantity, the rest left to the scenario of ordering nothing. */
export function planRiskFacts(risk: PlanRisk, outcome: Outcome, qty: number, unit: string, money: (value: number) => string): { facts: RiskFact[]; note: string | null } {
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const dates = (run: PlanRun) => (run.from === run.to ? day(outcome, run.from) : `${day(outcome, run.from)}–${day(outcome, run.to)}`);
  const facts: RiskFact[] = [];
  // A run to the last projected day is said to that day: nothing is claimed past the forecast.
  const span = (run: PlanRun) => (run.open ? `${dates(run)} (hết kỳ dự báo)` : `${fmt(run.days)} ngày (${dates(run)})`);
  let beforeUnknown = false;
  if (risk.before) {
    const run = risk.before;
    facts.push({ label: run.to < risk.landing ? "Thiếu hàng trước khi nhận đợt này" : "Thiếu hàng từ trước khi nhận đợt này", value: span(run) });
    if (run.units !== null) facts.push({ label: "Số bán có thể bỏ lỡ trước khi nhận", value: `khoảng ${q(Math.round(run.units * 10) / 10)}` });
    if (run.value !== null) facts.push({ label: "Doanh thu có thể bỏ lỡ trước khi nhận", value: money(run.value) });
    if (run.units === null) beforeUnknown = true;
  }
  const after = risk.after[0];
  if (after) {
    const more = risk.after.length > 1 ? `; sau đó thêm ${risk.after.length - 1} đợt` : "";
    facts.push({ label: "Thiếu hàng sau khi nhận đợt này, nếu không đặt thêm", value: `${span(after)}${more}` });
  }
  if (!risk.before && !after) facts.push({ label: "Thiếu hàng", value: `Chưa dự kiến thiếu hàng đến hết ${shortDate(outcome.horizon)}` });
  facts.push({ label: `Tồn kho dự kiến ngày ${day(outcome, risk.end.offset)}`, value: `${q(Math.round(risk.end.level * 10) / 10)} (nếu nhập ${q(qty)} trong đợt này, không đặt thêm)` });
  // Said of exactly the runs whose figures are not shown, never of those shown above it.
  const when = beforeUnknown && after ? "trước và sau khi nhận đợt này" : beforeUnknown ? "trước khi nhận đợt này" : after ? "sau khi nhận đợt này" : null;
  return { facts, note: when ? `Chưa có ước tính số bán và doanh thu có thể bỏ lỡ trong thời gian thiếu hàng ${when}.` : null };
}

export function planChart(outcome: Outcome | null, qty: number, unit = "cái", risk: PlanRisk | null = null): PlanChart | null {
  if (!outcome) return null;
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const landing = day(outcome, outcome.landing);
  const when = outcome.isToday ? `Theo phương án đặt hôm nay (${shortDate(outcome.origin)}) · dự kiến nhận ${landing}` : `Theo phương án đặt ngày ${shortDate(outcome.origin)} · dự kiến nhận ${landing}`;
  const marks: PlanChartMark[] = [{ key: "plan-landing", offset: outcome.landing, title: "Nhận đợt này", short: "Nhận", note: q(qty), tone: "good" }];
  const sentences = [`${outcome.isToday ? `Nếu đặt ${q(qty)} hôm nay` : `Theo phương án đặt ${q(qty)} ngày ${shortDate(outcome.origin)}`}, dự kiến nhận ngày ${landing}.`];
  let status: string | null = null;
  const timing = timingOf(outcome);
  const reserveBasis = outcome.basis === "reserve";
  if (outcome.mark.state === "known" && timing) {
    const need = outcome.mark.offset;
    if (timing.kind === "pair" || timing.kind === "sameDay") {
      const orderOn = timing.kind === "pair" ? timing.orderOn : timing.day;
      marks.push({ key: "plan-order", offset: orderOn, title: "Nên đặt đợt sau", short: "Đặt tiếp", note: outcome.lead !== null ? `giao ${fmt(outcome.lead)} ngày` : undefined, tone: "info" });
      sentences.push(`Nên đặt đợt sau ngày ${day(outcome, orderOn)} để nhận chậm nhất ${day(outcome, need)}.`);
    }
    if (timing.kind !== "atLanding") {
      marks.push({ key: "plan-need", offset: need, title: "Cần nhận đợt sau chậm nhất", short: "Cần nhận", note: reserveBasis ? "bắt đầu dưới mức dự phòng" : "ngày dự kiến hết hàng", tone: reserveBasis ? "info" : "bad" });
      if (timing.kind !== "pair" && timing.kind !== "sameDay") sentences.push(`Cần nhận đợt sau chậm nhất ${day(outcome, need)}.`);
    }
    sentences.push(reserveBasis ? `Từ ${day(outcome, need)}, tồn dự kiến xuống dưới mức dự phòng.` : "Mặt hàng không có lượng dự phòng; mốc này là ngày dự kiến hết hàng.");
  } else if (outcome.mark.state === "none") {
    status = reserveBasis ? `Theo phương án này, tồn dự kiến chưa xuống dưới mức dự phòng đến hết ${shortDate(outcome.horizon)}.` : `Theo phương án này, chưa dự kiến hết hàng đến hết ${shortDate(outcome.horizon)}.`;
    sentences.push(status);
  }
  if (outcome.basis !== "stockout" && outcome.empty.state === "known" && !(outcome.mark.state === "known" && outcome.mark.offset === outcome.empty.offset)) {
    marks.push({ key: "plan-empty", offset: outcome.empty.offset, title: outcome.empty.again ? "Lần đầu hết hàng sau đợt này" : "Dự kiến hết hàng sau đợt này", short: "Hết hàng", note: "nếu không đặt thêm", tone: "bad" });
    sentences.push(`Nếu không đặt thêm, dự kiến hết hàng ngày ${day(outcome, outcome.empty.offset)}.`);
  } else if (outcome.basis === "reserve" && outcome.empty.state === "none" && outcome.mark.state === "known") {
    sentences.push(`Chưa dự kiến hết hàng đến hết ${shortDate(outcome.horizon)}.`);
  }
  return { qty, heading: `Tồn kho dự kiến nếu nhập ${q(qty)}`, when, marks, sentences, status, risk };
}
