import type { StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { shortDate } from "./describe-finding";
import { stockWithOrder } from "./next-order";
import { planCost, planDay } from "./order-plan";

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
  empty: { label: string; sub: string; value: string | null; text: string | null } | null;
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
      lines.push(reserveBasis ? "Để duy trì mức tồn kho dự phòng." : "Để hàng về kịp trước ngày dự kiến hết hàng.");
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
    const again = outcome.empty.state === "known" && outcome.empty.again;
    const label = again ? "Lần đầu dự kiến hết hàng" : "Dự kiến hết hàng";
    const sub = again ? "Sau khi nhận đợt này, trước khi đơn đang về tới" : "Nếu không nhập thêm sau đợt này";
    if (outcome.empty.state === "known") {
      empty = { label, sub, value: day(outcome, outcome.empty.offset), text: outcome.empty.offset === outcome.landing ? "Tồn dự kiến về 0 cuối ngày nhận." : null };
    } else {
      empty = { label, sub, value: null, text: `Chưa hết hàng đến hết ${horizon} (hết kỳ dự báo).` };
    }
  }
  return { pair, lines, empty };
}

/** "Nếu đặt hôm nay (31/12), dự kiến nhận hàng 05/01." with the orders the line counts and the guesses it rests on. */
export function scenarioLines(outcome: Outcome, result: StockProjectionResult, supply: SupplyView, unit = "cái"): { main: string; orders: string[] } {
  const landing = day(outcome, outcome.landing);
  const main = outcome.isToday
    ? `Nếu đặt hôm nay (${shortDate(outcome.origin)}), dự kiến nhận hàng ${landing}.`
    : `Theo phương án đặt ngày ${shortDate(outcome.origin)}, dự kiến nhận hàng ${landing}.`;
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
/** The day a mark is compared by: the order day when both are plain pairs, else the day the next delivery is needed by. */
function compareDay(timing: Timing | null): { order: number | null; need: number } | null {
  if (!timing) return null;
  if (timing.kind === "pair") return { order: timing.orderOn, need: timing.arriveBy };
  if (timing.kind === "sameDay") return { order: timing.day, need: timing.day };
  if (timing.kind === "late" || timing.kind === "noLead") return { order: null, need: timing.arriveBy };
  return null;
}

/**
 * One figure of one option: a date (or amount) set large, or a sentence where there is none; small notes under it, and a
 * warning where the option asks for the next order before this one lands.
 */
export type PlanCell = { value: string; text?: boolean; note?: string | null; extra?: string; warn?: string };
export type PlanCompareRow = { key: "cost" | "next" | "empty"; label: string; sub: string | null; base: PlanCell; tried: PlanCell; diff: string | null };

const NO_DATA: PlanCell = { value: "Chưa đủ dữ liệu", text: true };
const shiftText = (shift: number) => shift === 0 ? "Không đổi" : `${shift > 0 ? "Muộn" : "Sớm"} hơn ${fmt(Math.abs(shift))} ngày`;

function costCell(cost: ReturnType<typeof planCost>): PlanCell {
  if (cost.kind === "amount") return { value: money(cost.amount) };
  return { value: cost.kind === "hidden" ? "Chỉ chủ cửa hàng xem được" : cost.kind === "noPrice" ? "Chưa có giá nhập" : "Chưa tính được", text: true };
}

function nextCell(outcome: Outcome): PlanCell {
  const horizon = shortDate(outcome.horizon);
  if (outcome.basis === null || outcome.mark.state === "missing") return NO_DATA;
  if (outcome.mark.state === "none") {
    return {
      value: "Chưa xác định", text: true, note: outcome.basis === "reserve" ? `Duy trì dự phòng đến hết ${horizon}.` : `Còn hàng đến hết ${horizon}.`,
      extra: "Dự báo chưa đủ xa để tính ngày đặt tiếp.",
    };
  }
  const timing = timingOf(outcome)!;
  if (timing.kind === "pair") {
    const warn = timing.before === "before" ? "Cần đặt đợt sau trước khi nhận đợt này." : timing.before === "on" ? "Cần đặt đợt sau ngay trong ngày nhận đợt này." : undefined;
    return { value: day(outcome, timing.orderOn), note: `${timing.today ? "Hôm nay · " : ""}Cần nhận ${day(outcome, timing.arriveBy)}`, ...(warn ? { warn } : {}) };
  }
  if (timing.kind === "sameDay") return { value: day(outcome, timing.day), note: "Cần nhận trong ngày" };
  if (timing.kind === "late") return { value: "Cần đặt ngay", text: true, note: `Cần nhận ${day(outcome, timing.arriveBy)}` };
  if (timing.kind === "noLead") return { value: `Cần nhận ${day(outcome, timing.arriveBy)}`, text: true, note: "Chưa có thời gian giao hàng" };
  return { value: "Ngay khi nhận", text: true, note: outcome.basis === "reserve" ? "Tồn vẫn dưới mức dự phòng" : "Tồn về 0 cuối ngày nhận" };
}

function emptyCell(outcome: Outcome): PlanCell {
  if (outcome.empty.state === "missing") return NO_DATA;
  if (outcome.empty.state === "none") return { value: `Chưa hết hàng đến ${shortDate(outcome.horizon)}`, text: true };
  const { offset, again } = outcome.empty;
  return { value: day(outcome, offset), note: offset === outcome.landing ? "Cuối ngày nhận" : again ? "Trước khi đơn đang về tới" : null };
}

/**
 * The tried quantity beside the suggested one, both on the same day, delivery time and projected line: the cost, the next
 * order and the empty day, each with how far it moves. Days apart are counted only between two real marks; a mark past the
 * last projected day is said as such, never counted.
 */
export function comparePlans(tried: Outcome, base: Outcome, triedQty: number, baseQty: number, supply: SupplyView): PlanCompareRow[] {
  const suggestion = supply.suggestion!;
  const baseCost = planCost(suggestion, baseQty);
  const triedCost = planCost(suggestion, triedQty);
  const costDiff = triedCost.kind === "amount" && triedCost.diff !== null && triedCost.diff !== 0
    ? `${triedCost.diff > 0 ? "Tăng" : "Giảm"} ${money(Math.abs(triedCost.diff))}` : null;
  const rows: PlanCompareRow[] = [{ key: "cost", label: "Chi phí nhập", sub: null, base: costCell(baseCost), tried: costCell(triedCost), diff: costDiff }];

  const sameBasis = tried.basis !== null && tried.basis === base.basis && tried.mark.state !== "missing" && base.mark.state !== "missing";
  let nextDiff: string | null = null;
  if (sameBasis && tried.mark.state === "known" && base.mark.state === "known") {
    const a = compareDay(timingOf(tried));
    const b = compareDay(timingOf(base));
    if (a && b) nextDiff = shiftText(a.order !== null && b.order !== null ? a.order - b.order : a.need - b.need);
  }
  // A mark on one side only: the cell past the forecast says why no days apart are counted.
  rows.push({
    key: "next", label: "Nên đặt đợt sau", sub: base.basis === "stockout" ? "Để kịp trước khi hết hàng" : "Để duy trì dự phòng",
    base: sameBasis ? nextCell(base) : NO_DATA, tried: sameBasis ? nextCell(tried) : NO_DATA, diff: nextDiff,
  });

  let emptyDiff: string | null = null;
  if (tried.empty.state === "known" && base.empty.state === "known") emptyDiff = shiftText(tried.empty.offset - base.empty.offset);
  else if (tried.empty.state === "none" && base.empty.state === "known") emptyDiff = "Duy trì hàng lâu hơn";
  else if (tried.empty.state === "known" && base.empty.state === "none") emptyDiff = "Hết hàng sớm hơn";
  rows.push({ key: "empty", label: "Dự kiến hết hàng", sub: "Nếu không nhập thêm", base: emptyCell(base), tried: emptyCell(tried), diff: emptyDiff });
  return rows;
}

/** "Nếu đặt hôm nay, ngày nhận vẫn là 05/01.": the quantity does not move the landing. */
export function sameLanding(outcome: Outcome): string {
  const landing = day(outcome, outcome.landing);
  return outcome.isToday ? `Nếu đặt hôm nay, ngày nhận vẫn là ${landing}.` : `Theo phương án đặt ngày ${shortDate(outcome.origin)}, ngày nhận vẫn là ${landing}.`;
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
