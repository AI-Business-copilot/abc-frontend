import type { Insight, ShortagePeriod, SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { assumedLanding, gapLanding, openingAction, readDay } from "../supply/supply-text";
import { shortDate } from "./describe-finding";
import { incomingSummary } from "./order-progress";
import { reorderPointCheck } from "./quantity-breakdown";
import { orderTermsNote, stockoutFigure } from "./stock-overview";
import { coverSpan, markSentence, orderBy, qtyText, sellableNow, shortageRuns, stockFacts } from "./stock-summary";
import { waitingWindow, type ProjectionState, type WaitWindow } from "./why-order";

/**
 * The decision to order, read once for the opening of a stock alert and for "Vì sao…" (tab 1, round 3, item 01:
 * `abc-backend/tmp/ABC_Dot3_Tab1_01_De_xuat_va_Vi_sao_can_nhap_Dac_ta_UX_UI.md`): what can be sold and what is on the way,
 * what to do, by when and why then, and what ordering today leads to. Every date and figure is one the server worked out
 * (the live supply and its day-by-day walk); nothing is re-simulated here, and two dates are put on one line only when the
 * server's own rule ties them (the latest day to order plus the delivery time is the first day short).
 */

export type DecisionCell = { label: string; value: string; note: string | null };
/** A red box: the risk in a few words, then what it rests on and what to do about it. */
export type DecisionRisk = { title: string; lines: string[] };
/** When to order and what ordering today leads to, inside the action card. */
export type DecisionTiming = {
  /** The latest day to order, the delivery time and the first day short without a new order, when the rule ties them. */
  timeline: [DecisionCell, DecisionCell, DecisionCell] | null;
  /** The same timeline in words, for a narrow card where three columns would stack apart. */
  compact: { order: string; line: string } | null;
  /** Without a timeline: the day to order, said as a heading ("Đặt ngay hôm nay (31/12)"); null when there is none. */
  order: string | null;
  /** Without a timeline: the day the stock runs out without a new order, or why to order without such a day. */
  lines: string[];
  /** "Nếu đặt hôm nay (31/12)" over what ordering today leads to; null when the landing line says it. */
  scenario: string | null;
  /** Without a timeline: the delivery time and the day goods ordered today land, in one line. */
  landing: string | null;
  /** Whether what can be sold lasts until goods ordered today land; may hold **bold** parts. */
  conclusion: string | null;
  risk: DecisionRisk | null;
};
export type DecisionOrder = { qty: string; supplier: string | null; cost: number | null; notes: string[]; timing: DecisionTiming };
export type DecisionCard =
  | ({ kind: "order"; title: string } & DecisionOrder)
  /** An order late or past its day: what to do about it first, then the quantity to order besides, if any. */
  | { kind: "todo"; title: string; todo: string; more: DecisionOrder | null }
  /** Nothing to order with a quantity: what to do instead, and the day the stock runs out when the walk says it. */
  | { kind: "story"; title: string; story: string; lines: string[] };
export type OrderDecision = {
  /** "11 cái có thể bán", or "Hiện không còn hàng có thể bán". */
  headline: string;
  /** The goods at their handling mark; null for none. */
  mark: string | null;
  /**
   * The goods on the way, never added to what can be sold: one order in one line (what is left and its day); several in
   * what is left in all and the orders to look at, the list itself in "Tình hình nhập hàng".
   */
  incoming: string[];
  /** Several orders on the way: the opening points to "Tình hình nhập hàng" for each one. */
  incomingMany: boolean;
  /** The risk an order late or past its day leaves, with the day it is only assumed to land. */
  warning: DecisionRisk | null;
  /** Covered: the one sentence that says so. */
  covered: string | null;
  card: DecisionCard | null;
  /** The waiting days of an order placed today, as "Vì sao…" and the forecast tab read them. */
  window: WaitWindow | "loading" | "failed" | "beyond" | null;
};

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const r1 = (value: number) => Math.round(value * 10) / 10;
const span = (run: ShortagePeriod) => run.toOffset - run.fromOffset + 1;
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

/** A run that reaches the last projected day: how long it lasts past it is not known. */
export const openRun = (supply: SupplyView, run: ShortagePeriod) => Boolean(supply.shortage?.now.beyondHorizon && supply.shortage.now.periods.at(-1) === run);

/** "trong ngày 31/12" or "từ 02/01 đến 04/01". */
export const runSpan = (run: Pick<ShortagePeriod, "from" | "to">) => (run.from === run.to ? `trong ngày ${shortDate(run.from)}` : `từ ${shortDate(run.from)} đến ${shortDate(run.to)}`);
/** The runs before goods land, said with their days; several runs keep apart, never one false stretch. */
export function runsText(runs: ShortagePeriod[]): string {
  if (runs.length === 1) return `Dự kiến thiếu hàng ${runSpan(runs[0])}.`;
  const dates = runs.map((run) => (run.from === run.to ? shortDate(run.from) : `${shortDate(run.from)}–${shortDate(run.to)}`)).join(", ");
  return `Dự kiến thiếu hàng ${fmt(sum(runs.map(span)))} ngày: ${dates}.`;
}

/**
 * The risk an order on the way leaves before it lands (only when there is one, or nothing can be sold now): with a day
 * only assumed, the shortage on that assumption; then what the goods on the way leave uncovered, when the walk has it.
 */
/** What is waiting, said so as not to point at one order when several are. */
const waiting = (supply: SupplyView) => (supply.incoming.length > 1 ? "hàng đang chờ" : "đơn đang chờ");

function lateWarning(finding: Insight): DecisionRisk | null {
  const { supply, gap, gapRun, laterRun, sellable, unit } = stockFacts(finding);
  if (!supply || supply.onOrder <= 0) return null;
  const short = gap !== null && gap > 0;
  const landing = assumedLanding(supply);
  if (!short && !(landing && sellable === 0)) return null;
  const lines: string[] = [];
  if (landing) {
    const day = shortDate(landing.day);
    // With other orders waiting, "the order" names none of them: the ones assumed to land that day are named.
    const named = supply.incoming.length > landing.orders.length;
    const codes = landing.orders.map((po) => po.poCode).join(", ");
    const who = landing.orders.length > 1 ? (named ? `các đơn ${codes}` : "các đơn đang chờ") : named ? `đơn ${codes}` : "đơn đang chờ";
    const assumption = landing.orders.length > 1 ? `Nếu ${who} về ngày ${day} theo lịch nhận hàng hệ thống tạm tính` : `Nếu ${who} về ngày ${day} như hệ thống tạm tính`;
    lines.push(gapRun
      ? `${assumption}, có thể thiếu hàng ${runSpan(gapRun)}. Nếu về muộn hơn, thời gian thiếu hàng có thể kéo dài.`
      : `Hệ thống tạm tính ${who} về ngày ${day}, nhưng chưa đủ căn cứ để xác định thời gian thiếu hàng.`);
  } else if (gapRun && openRun(supply, gapRun)) {
    // Short up to the last projected day: not said to end there, nor to last until the goods land past it.
    const next = gapLanding(supply);
    lines.push(`Dự kiến thiếu hàng từ ${shortDate(gapRun.from)} đến hết kỳ dự báo (${shortDate(gapRun.to)}).${next ? ` ${next.orders.length > 1 ? "Các đơn" : "Đơn"} đang chờ dự kiến về ngày ${shortDate(next.day)}, sau kỳ dự báo.` : ""}`);
  } else if (gapRun) {
    // The delivery the shortage runs up to, by its day and what it brings (an order landing before the shortage is not it).
    const next = gapLanding(supply);
    lines.push(next && next.day > gapRun.to
      ? `Dự kiến thiếu hàng ${runSpan(gapRun)}, trước khi nhận ${qtyText(next.qty, unit)} vào ngày ${shortDate(next.day)}.`
      : `Dự kiến thiếu hàng ${runSpan(gapRun)}, trước khi nhận ${waiting(supply)}.`);
  } else {
    lines.push(`Có thể thiếu hàng khoảng ${fmt(gap!)} ngày trước khi nhận ${waiting(supply)}.`);
  }
  // With several orders "this delivery" names none of them: the later run said on its own.
  if (laterRun) lines.push(supply.incoming.length > 1 ? `Nếu không đặt thêm, có thể thiếu hàng tiếp từ ${shortDate(laterRun.from)}.` : `Sau đợt nhận này, nếu không đặt thêm, có thể thiếu tiếp từ ${shortDate(laterRun.from)}.`);
  return { title: "Có nguy cơ thiếu hàng", lines };
}

/**
 * Whether what can be sold lasts until goods ordered today land (§3.1), from the runs the server found before they land and
 * the stock left the day before. `dated`: the landing day is said in the sentence (under a timeline); otherwise the line
 * above already gives it.
 */
function enoughText(runs: ShortagePeriod[] | null, landDay: string | null, before: number | null, equalsStockout: boolean, newOrder: boolean, dated: boolean, unit: string): string | null {
  if (!landDay) return "Chưa xác định ngày nhận hàng.";
  const day = `ngày nhận${newOrder ? " đơn mới" : ""}${dated ? ` **${shortDate(landDay)}**` : ""}`;
  // Without the server's runs nothing is said to be enough: only the day.
  if (runs === null) return dated ? `Dự kiến nhận hàng ngày **${shortDate(landDay)}**.` : null;
  if (runs.length > 0) return null;
  if (before !== null) {
    if (r1(before) > 0) return `Dự kiến đủ hàng đến ${day}, trước khi nhận còn khoảng **${fmt(r1(before))} ${unit}**.`;
    if (before > 0) return `Dự kiến đủ hàng đến ${day}, trước khi nhận còn **dưới 0,1 ${unit}**.`;
    if (equalsStockout) return `Dự kiến vừa đủ hàng đến ${day}. Trước khi nhận không còn hàng; nếu giao trễ, có nguy cơ thiếu hàng.`;
  }
  return `Dự kiến đủ hàng đến ${day}.`;
}

/** The horizon the walk covers, when it is this day's walk: its last day. */
function horizonEnd(projection: ProjectionState, today: string | null): string | null {
  const data = projection.data;
  const days = data?.projection?.demand.length ?? 0;
  return data?.startDate && today && data.startDate === today && days > 0 ? addDays(today, days - 1) : null;
}

/** What to order and when: the timeline when the rule ties its dates, otherwise the lines in its place. */
function orderTiming(finding: Insight, projection: ProjectionState, window: OrderDecision["window"], mode: "first" | "more" | "late"): DecisionTiming {
  const supply = finding.supply!;
  const suggestion = supply.suggestion!;
  const facts = stockFacts(finding);
  const unit = facts.unit;
  const today = readDay(supply);
  const lead = suggestion.leadTimeDays;
  // The day goods ordered today land, as the server walks them (an older server without the walk: its rule, max(1, lead)).
  const lands = supply.shortage ? supply.shortage.orderArrivalOffset : lead === null ? null : Math.max(1, lead);
  const landDay = today && lands !== null ? addDays(today, lands) : null;
  const runs = supply.shortage?.ifOrdered?.periods ?? null;
  const more = mode !== "first";
  const ready = typeof window === "object" && window !== null && lands !== null && window.lands === lands ? window : null;
  const before = ready && !ready.short ? ready.before : null;
  const scenario = `${more ? "Nếu đặt thêm hôm nay" : "Nếu đặt hôm nay"}${today ? ` (${shortDate(today)})` : ""}`;

  if (mode === "late") {
    // Beside a late order: no deadline of its own (the suggestion's is the late order's, clamped to today), only what a
    // further order placed today does about the shortage the late order leaves.
    let conclusion: string | null = null;
    if (runs && runs.length > 0) conclusion = lateRunsText(runs, supply, lands);
    else if (runs) conclusion = enoughText(runs, landDay, before, false, true, false, unit);
    return {
      timeline: null, compact: null, order: null, lines: [], scenario,
      landing: lead === null ? "Chưa xác định ngày nhận hàng." : `Giao hàng ${fmt(lead)} ngày${landDay ? ` · Dự kiến nhận đơn mới ${shortDate(landDay)}` : ""}`,
      conclusion, risk: null,
    };
  }

  const by = orderBy(supply);
  const deadline = suggestion.orderByDate?.slice(0, 10) ?? null;
  // The first day short without a new order, from the walk (counting the goods on the way), the same day the rule reads.
  const firstRun = supply.shortage?.now.periods[0] ?? null;
  const stockout = facts.outCountsOrders && supply.stockoutDate && supply.stockoutInDays !== null
    && (!supply.shortage || firstRun?.fromOffset === supply.stockoutInDays) ? supply.stockoutDate.slice(0, 10) : null;
  const condition = supply.onOrder > 0 ? "Nếu không đặt thêm · Đã tính hàng đang về" : "Nếu không đặt thêm";
  const tied = Boolean(today && deadline && stockout && lead !== null && lead >= 1 && lands === lead && deadline >= today
    && dayDiff(deadline, stockout) === lead && runs && runs.length === 0);

  if (tied) {
    const due = deadline! > today!;
    return {
      timeline: [
        due ? { label: "Đặt chậm nhất", value: shortDate(deadline!), note: null } : { label: "Đặt ngay hôm nay", value: shortDate(today!), note: null },
        { label: "Thời gian giao", value: `${fmt(lead!)} ngày`, note: null },
        { label: "Dự kiến hết hàng", value: shortDate(stockout!), note: condition },
      ],
      compact: {
        order: due ? `Đặt chậm nhất ngày ${shortDate(deadline!)}` : `Đặt ngay hôm nay (${shortDate(today!)})`,
        line: `Thời gian giao ${fmt(lead!)} ngày. Dự kiến hết hàng ngày ${shortDate(stockout!)} nếu không đặt thêm${supply.onOrder > 0 ? " (đã tính hàng đang về)" : ""}.`,
      },
      // Due today, the timeline already says today's date: the heading under it does not repeat it.
      order: null, lines: [], scenario: due ? scenario : more ? "Nếu đặt thêm hôm nay" : "Nếu đặt hôm nay", landing: null,
      conclusion: enoughText(runs, landDay, before, landDay === stockout, supply.onOrder > 0, true, unit), risk: null,
    };
  }

  // No timeline: the day to order as a heading, the stock-out day (or why to order without one), then the landing.
  const order = by === null ? null : by.kind === "date" ? `Đặt chậm nhất ngày ${by.day}` : `Đặt ngay hôm nay${today ? ` (${shortDate(today)})` : ""}`;
  const lines: string[] = [];
  const empty = sellableNow(supply) === 0;
  if (stockout) {
    // Out already: the heading of the opening says it, not a stock-out day of today.
    if (!(empty && supply.stockoutInDays === 0)) lines.push(`Dự kiến hết hàng **${shortDate(stockout)}** ${supply.onOrder > 0 ? "nếu không đặt thêm (đã tính hàng đang về)" : "nếu không đặt thêm"}.`);
  } else if (supply.shortage && supply.shortage.now.periods.length === 0) {
    // The walk finds no day short in its whole horizon: why order anyway, and how far that holds; nothing past it.
    const reorder = reorderPointCheck(supply, unit);
    if (reorder) lines.push(supply.onOrder > 0 ? "Hàng hiện có và hàng đang về đã chạm mức cần đặt hàng." : "Hàng hiện có đã chạm mức cần đặt hàng.");
    const end = horizonEnd(projection, today);
    if (end) lines.push(`Chưa dự kiến hết hàng trong kỳ đến ${shortDate(end)}.`);
  } else if (!supply.shortage && !facts.outCountsOrders && facts.out !== null) {
    // An older server with only days of cover at the recent pace: said as such, never as a date.
    const figure = stockoutFigure(finding);
    if (figure.value !== "Chưa xác định") lines.push(`${figure.label} ${figure.value.toLocaleLowerCase("vi-VN")} (${figure.note?.toLocaleLowerCase("vi-VN")}).`);
  }

  const landing = lead === null || !landDay ? "Chưa xác định ngày nhận hàng."
    : `Giao hàng ${fmt(lead)} ngày · Nếu đặt${more ? " thêm" : ""} hôm nay, dự kiến nhận${more ? " đơn mới" : ""} ${shortDate(landDay)}.`;
  let risk: DecisionRisk | null = null;
  let conclusion: string | null = null;
  const ask = suggestion.supplierName ? ["Hỏi nhà cung cấp xem có thể giao sớm hơn không."] : [];
  if (runs && runs.length > 0) risk = { title: "Có thể thiếu hàng trước khi nhận", lines: [runsText(runs), ...ask] };
  else if (!runs && supply.gapDays !== null && supply.gapDays > 0) risk = { title: "Có thể thiếu hàng trước khi nhận", lines: [`Có thể thiếu hàng khoảng ${fmt(supply.gapDays)} ngày trước khi nhận hàng.`, ...ask] };
  else if (landDay && lead !== null) conclusion = enoughText(runs, landDay, before, landDay === stockout, supply.onOrder > 0, false, unit);
  return { timeline: null, compact: null, order, lines, scenario: null, landing, conclusion, risk };
}

/**
 * What a further order placed today does about the runs short said above (beside a late order): when its runs are those
 * same runs, one sentence ties them; a run it ends earlier says when; runs of its own are said by their days.
 */
function lateRunsText(runs: ShortagePeriod[], supply: SupplyView, lands: number | null): string {
  const { gapRun, laterRun } = shortageRuns(supply);
  const landing = lands ?? 0;
  // The runs said above that start before the new order lands: the only ones it could change.
  const shown = [gapRun, laterRun].filter((run): run is ShortagePeriod => run !== null && run.fromOffset < landing);
  const said = runs.length === shown.length && runs.every((run, index) => run.fromOffset === shown[index].fromOffset
    // The same run, or the same run cut by the new order landing (it ends the day before).
    && (run.toOffset === shown[index].toOffset || (run.toOffset === landing - 1 && shown[index].toOffset >= landing)));
  if (said) {
    const cut = runs.find((run, index) => run.toOffset !== shown[index].toOffset);
    const lead = runs.length === 1 ? `Đợt hàng mới không về kịp để tránh đợt thiếu trước khi nhận ${waiting(supply)}.` : "Đơn mới không về kịp để tránh cả hai đợt thiếu hàng nêu trên.";
    if (!cut) return lead;
    const ends = `Đợt thiếu từ ${shortDate(cut.from)} dự kiến kết thúc khi nhận đơn mới ngày ${shortDate(addDays(cut.to, 1))}.`;
    // One run, cut short by the new order: it does help, so only when that run ends is said.
    return runs.length === 1 ? ends : `${lead} ${ends}`;
  }
  return `Trước khi nhận đơn mới, vẫn có thể thiếu hàng: ${runs.map((run) => (run.from === run.to ? shortDate(run.from) : `${shortDate(run.from)}–${shortDate(run.to)}`)).join(", ")}.`;
}

/** The quantity with its supplier, cost and terms; the deadline and the delivery are the timing's. */
function orderFacts(finding: Insight, projection: ProjectionState, window: OrderDecision["window"], mode: "first" | "more" | "late"): DecisionOrder {
  const supply = finding.supply!;
  const suggestion = supply.suggestion!;
  const unit = stockFacts(finding).unit;
  const notes: string[] = [];
  const terms = orderTermsNote(suggestion, unit);
  if (terms) notes.push(terms);
  if (!suggestion.supplierName) notes.push("Hãy chọn nhà cung cấp có thể giao trước ngày hết hàng.");
  else if (sellableNow(supply) === 0 && mode === "first") notes.push("Ưu tiên nhà cung cấp có thể giao sớm nhất.");
  if (suggestion.amount === 0) notes.push("Chưa có giá nhập để tính chi phí.");
  if (suggestion.leadTimeDays === null) notes.push("Hãy xác nhận thời gian giao với nhà cung cấp trước khi đặt.");
  return {
    qty: qtyText(suggestion.qty, unit), supplier: suggestion.supplierName,
    // A cost of null is not shown to this person; 0 means the price is not set (said in a note).
    cost: suggestion.amount !== null && suggestion.amount > 0 ? suggestion.amount : null,
    notes, timing: orderTiming(finding, projection, window, mode),
  };
}

/** The order to deal with beside a late one (`openingAction`, which the order list reads too so as not to say it twice). */
export function lateTodo(supply: SupplyView): string {
  const pick = openingAction(supply);
  const elsewhere = supply.supplierCount != null && supply.supplierCount >= 2 ? " Nếu không thể, có thể chọn nhà cung cấp khác ở trang Nhập hàng." : "";
  if (!pick) {
    // No single order to name: the step said for the delivery as a whole, never pinned on one order.
    const landing = gapLanding(supply);
    return landing ? `Liên hệ nhà cung cấp để kiểm tra khả năng giao sớm các đơn dự kiến về ngày ${shortDate(landing.day)}.${elsewhere}`
      : `Liên hệ nhà cung cấp để kiểm tra ngày giao của các đơn đang chờ.${elsewhere}`;
  }
  // An overdue order comes first as a task of its own (its reason said with it), never as the cause of a shortage that runs
  // up to another order's delivery: that delivery gets its own step.
  const overdue = supply.incoming.find((po) => po.poId === pick.poId)?.overdue === true;
  const landing = overdue ? gapLanding(supply) : null;
  const other = landing && new Set(landing.orders.map((po) => po.poId)).size === 1 && landing.orders[0].poId !== pick.poId ? landing.orders[0] : null;
  const what = pick.kind === "confirm" ? `Xác nhận ngày giao của đơn ${pick.poCode}${other ? " (đã quá ngày nhận ước tính)" : ""}.`
    : pick.kind === "reconfirm" ? `Xác nhận lại ngày giao của đơn ${pick.poCode}${other ? " (đã quá ngày giao)" : ""}.` : `Liên hệ nhà cung cấp để kiểm tra khả năng giao sớm đơn ${pick.poCode}.`;
  const then = other ? ` Liên hệ nhà cung cấp để kiểm tra khả năng giao sớm đơn ${other.poCode}.` : "";
  return `${what}${then}${elsewhere}`;
}

/** The stock-out day of the walk, said once beside a card with nothing to order (counting the goods on the way). */
function stockoutLine(finding: Insight): string[] {
  const { supply, outCountsOrders, stockoutDate, out } = stockFacts(finding);
  if (!supply || !outCountsOrders || !stockoutDate || out === null || sellableNow(supply) === 0) return [];
  return [`Dự kiến hết hàng ${shortDate(stockoutDate)} nếu không nhập thêm${supply.onOrder > 0 ? " (đã tính hàng đang về)" : ""}.`];
}

const incomingOf = (supply: SupplyView, unit: string) => {
  const { lines, many } = incomingSummary(supply, unit);
  return { incoming: lines, incomingMany: many };
};

export function orderDecision(finding: Insight, projection: ProjectionState): OrderDecision | null {
  const { supply } = finding;
  if (!supply) return null;
  const facts = stockFacts(finding);
  const unit = facts.unit;
  const q = (value: number) => qtyText(value, unit);
  const sellable = sellableNow(supply);
  const suggestion = supply.suggestion && supply.suggestion.qty > 0 ? supply.suggestion : null;
  const today = readDay(supply);
  const lead = suggestion?.leadTimeDays ?? null;
  const window = suggestion && supply.state !== "COVERED" && supply.state !== "ORDER_TIGHT" ? waitingWindow(projection, today, lead) : null;

  const base = {
    headline: sellable === 0 ? "Hiện không còn hàng có thể bán" : `${q(sellable)} có thể bán`,
    mark: markSentence(supply, unit), ...incomingOf(supply, unit), window,
  };
  if (supply.state === "COVERED") {
    return { ...base, warning: null, card: null, covered: `Chưa cần nhập thêm hàng ${coverSpan(supply)}${supply.coveredBy === "ORDER" && supply.onOrder > 0 ? ", đã tính hàng đang về" : ""}.` };
  }
  const warning = lateWarning(finding);
  if (supply.state === "ORDER_LATE") {
    return { ...base, warning, covered: null, card: { kind: "todo", title: "Việc cần làm", todo: lateTodo(supply), more: suggestion ? orderFacts(finding, projection, window, "late") : null } };
  }
  if (supply.state === "ORDER_TIGHT") {
    return { ...base, warning, covered: null, card: { kind: "story", title: "Việc cần làm", story: "Theo dõi kế hoạch nhập đợt tiếp theo.", lines: stockoutLine(finding) } };
  }
  const more = supply.state === "ORDER_PARTIAL";
  if (!suggestion) {
    const story = more ? "Nên nhập thêm hàng, nhưng chưa đủ số liệu để xác định cần bổ sung bao nhiêu."
      : "Nên nhập hàng, nhưng chưa đủ số liệu để gợi ý số lượng. Hãy kiểm tra số bán gần đây trước khi đặt.";
    return { ...base, warning, covered: null, card: { kind: "story", title: more ? "Đề xuất nhập thêm" : "Đề xuất nhập hàng", story, lines: stockoutLine(finding) } };
  }
  return { ...base, warning, covered: null, card: { kind: "order", title: more ? "Đề xuất nhập thêm" : "Đề xuất nhập hàng", ...orderFacts(finding, projection, window, more ? "more" : "first") } };
}
