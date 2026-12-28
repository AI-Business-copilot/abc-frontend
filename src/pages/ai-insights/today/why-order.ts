import type { Insight, ShortagePeriod, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { readDay } from "../supply/supply-text";
import { shortDate } from "./describe-finding";
import { leadSourceOf, leadTimeOf, stockoutFigure } from "./stock-overview";
import { LARGE_ERROR_REASON, TIGHT_TEXT, orderBy, qtyText, runDates, sellableNow, shortageRuns, stockFacts } from "./stock-summary";

/**
 * "Vì sao cần nhập hàng?" (tab 1, round 2, `abc-backend/tmp/ABC_Dot2_Tab1_01_Vi_sao_can_nhap_hang_Thiet_ke.md`): whether
 * what can be sold lasts until goods ordered now arrive. Every figure is a slice of what the server already worked out (the
 * live supply and the day-by-day walk of the stock); nothing is re-simulated and no pace is multiplied by a number of days.
 */

export type WhyFigure = { label: string; value: string; note: string | null };
export type WhyAlert = { tone: "warn" | "danger"; text: string };
export type WhyRow = { label: string; value: string };
/** "Xem nhu cầu và lượng hàng trước khi nhận": the walk of the waiting days, cut from the projection. */
export type WhyWaiting = { range: string; rows: WhyRow[]; result: WhyRow; extra: WhyRow[]; notes: string[] };
/** One situation said in figures: its heading, the pair of figures, the days, the conclusion and its notes. */
export type WhyScenario = {
  scenario: string | null;
  figures: WhyFigure[];
  /** What the pair of figures is about, for assistive technology. */
  figuresLabel: string;
  dates: WhyFigure[];
  conclusion: { text: string; tone: "plain" | "danger" } | null;
  notes: string[];
  waiting: WhyWaiting | null;
  /** The demand of the waiting days could not be worked out; `retry` when reading it again may help. */
  failed: boolean;
  /** The waiting days whose demand the figures show, for the forecast tab to carry over. */
  wait?: WaitWindow | null;
};
export type WhyView = WhyScenario & {
  kind: "order" | "incoming" | "covered";
  /** "Hiện không còn hàng có thể bán." when nothing can be sold. */
  empty: string | null;
  /** The order the risk depends on (an order on the way), or null: a label over it, its figure, one line per status. */
  order: { label: string | null; title: string; lines: Array<{ text: string; late: boolean }> } | null;
  alerts: WhyAlert[];
  /** An order late or past its day with more to order: what a further order placed today would do, apart from it. */
  more: WhyScenario | null;
};

export type ProjectionState = { data: StockProjectionResult | null | undefined; loading: boolean; error: unknown };
/** What the forecast's trust adds here: its data is not fresh, or a doubt not already said on the action card. */
export type WhyTrust = { stale: boolean; doubt: string | null; average: boolean };

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
/** The day an order on the way is counted as arriving, as the server counts it: a late one lands tomorrow at the earliest. */
const arrivalOffset = (arrivalDate: string, today: string) => Math.max(1, dayDiff(today, arrivalDate.slice(0, 10)));
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);
const span = (run: ShortagePeriod) => run.toOffset - run.fromOffset + 1;
const range = (from: string, to: string) => (from === to ? shortDate(from) : `${shortDate(from)}–${shortDate(to)}`);

export const LARGE_ERROR_ALERT = "Dự báo bán hàng còn sai lệch lớn. Các mốc dự kiến có thể thay đổi.";

export const WAITING_NOTES = [
  "Hàng được tính là nhận vào đầu ngày; thời gian chờ tính từ hôm nay đến hết ngày trước ngày nhận.",
  "Hệ thống đang tính nhu cầu cho cả ngày hôm nay, chưa trừ số đã bán trong ngày.",
];
export const ROUNDING_NOTE = "Các số lượng đã được làm tròn để dễ theo dõi, nên tổng hiển thị có thể chênh lệch nhẹ.";
export const DEMAND_FAILED = "Chưa tính được nhu cầu trong thời gian chờ nhận hàng.";
export const DEMAND_BEYOND = "Chưa đủ phạm vi dự báo để tính nhu cầu đến ngày nhận hàng.";
export const STALE_TEXT = "Số liệu sử dụng để dự báo có thể chưa phản ánh tình hình bán hàng mới nhất.";

/** The waiting days of an order placed today, cut from the walk without it (before it lands the two walks are the same). */
export type WaitWindow = {
  lands: number; from: string; to: string; demand: number; sold: number; unmet: number;
  start: number; arrived: number; writtenOff: number; before: number; short: boolean;
};

/**
 * The window from today to the day before goods ordered today land. Null with the reason when it cannot be cut: still
 * loading, no walk, a walk of another day or another delivery time than the alert's, or a delivery past the projected days.
 */
export function waitingWindow(projection: ProjectionState, today: string | null, lead: number | null): WaitWindow | "loading" | "failed" | "beyond" {
  if (projection.loading) return "loading";
  const result = projection.data;
  const walk = result?.projection;
  if (projection.error || !walk || !result?.startDate || today === null || lead === null) return "failed";
  // Figures of another day, or counted with another delivery time, are not put together with the alert's.
  if (result.startDate !== today || walk.leadTimeDays !== lead || typeof walk.sellableStart !== "number") return "failed";
  const lands = Math.max(1, lead);
  if (lands > walk.demand.length || lands > walk.stock.length) return "beyond";
  const demand = sum(walk.demand.slice(0, lands));
  const arrived = sum(walk.arrivals.filter((arrival) => arrival.offset < lands).map((arrival) => arrival.qty));
  const writtenOff = sum((walk.writeOff ?? []).slice(0, lands));
  const start = walk.sellableStart;
  const before = walk.stock[lands - 1];
  const short = (walk.shortage?.periods ?? []).some((period) => period.fromOffset < lands);
  // What sold is what the stock went down by; without a shortage it is the whole demand.
  const sold = short ? Math.max(0, start + arrived - writtenOff - before) : demand;
  return {
    lands, from: result.startDate, to: addDays(result.startDate, lands - 1), demand, sold, unmet: short ? Math.max(0, demand - sold) : 0,
    start, arrived, writtenOff, before, short,
  };
}

const r1 = (value: number) => Math.round(value * 10) / 10;

function waitingDetail(window: WaitWindow, unit: string): WhyWaiting {
  const q = (value: number) => qtyText(r1(value), unit);
  const rows: WhyRow[] = [{ label: "Tồn kho có thể bán hôm nay", value: q(window.start) }];
  if (r1(window.arrived) > 0) rows.push({ label: "Hàng từ đơn đã đặt dự kiến nhận trong thời gian này", value: `+${q(window.arrived)}` });
  if (r1(window.writtenOff) > 0) rows.push({ label: "Hàng không còn bán được khi đến mốc xử lý", value: `−${q(window.writtenOff)}` });
  rows.push({ label: "Dự kiến bán được", value: `−${q(window.sold)}` });
  const extra: WhyRow[] = window.short && r1(window.unmet) > 0
    ? [{ label: "Nhu cầu dự kiến trong thời gian này", value: q(window.demand) }, { label: "Số lượng có thể thiếu", value: q(window.unmet) }]
    : [];
  const shown = r1(window.start) + r1(window.arrived) - r1(window.writtenOff) - r1(window.sold);
  const notes = [...WAITING_NOTES];
  if (Math.abs(shown - r1(window.before)) > 0.05) notes.push(ROUNDING_NOTE);
  return { range: `Trong thời gian ${range(window.from, window.to)}`, rows, result: { label: "Dự kiến còn trước khi nhận đơn mới", value: q(window.before) }, extra, notes };
}

function trustAlerts(trust: WhyTrust): WhyAlert[] {
  const alerts: WhyAlert[] = [];
  if (trust.stale) alerts.push({ tone: "warn", text: STALE_TEXT });
  // A large miss is said by what it means for the dates; its figure is the forecast tab's to explain.
  else if (trust.doubt?.startsWith(LARGE_ERROR_REASON)) alerts.push({ tone: "warn", text: LARGE_ERROR_ALERT });
  else if (trust.doubt) alerts.push({ tone: "warn", text: `Dự báo nhu cầu còn hạn chế. ${trust.doubt}` });
  return alerts;
}

/** The shortage runs before goods ordered today land, as the server worked them out; null when it did not. */
function shortBeforeLanding(supply: SupplyView | null, projection: ProjectionState, lands: number | null): ShortagePeriod[] | null {
  const ifOrdered = supply?.shortage?.ifOrdered;
  if (ifOrdered) return ifOrdered.periods;
  // The walk without the new order: its runs go on past the day the order would land, so they are cut there, and their units
  // (which count the days after it too) are not said.
  const walk = projection.data?.projection;
  if (walk?.shortage && lands !== null && projection.data?.startDate) {
    return walk.shortage.periods.filter((period) => period.fromOffset < lands).map((period) => {
      if (period.toOffset < lands) return { ...period, units: 0 };
      return { ...period, toOffset: lands - 1, to: addDays(projection.data!.startDate!, lands - 1), days: lands - period.fromOffset, units: 0 };
    });
  }
  return null;
}

/**
 * What happens if the (further) order is placed today. `first`: nothing on the way; `more`: more to order besides the goods
 * on the way; `late`: beside an order late or past its day, whose own shortage (and the rule's gap) is not this order's, so
 * only the walk with the new order says whether the shelf goes empty before it lands.
 */
function newOrder(finding: Insight, projection: ProjectionState, trust: WhyTrust, mode: "first" | "more" | "late"): WhyScenario {
  const { supply } = finding;
  const facts = stockFacts(finding);
  const unit = facts.unit;
  const q = (value: number) => qtyText(r1(value), unit);
  const today = (supply ? readDay(supply) : null) ?? projection.data?.startDate ?? null;
  const lead = leadTimeOf(finding);
  const lands = supply?.shortage?.orderArrivalOffset ?? (lead === null ? null : Math.max(1, lead));
  const more = mode !== "first";
  const sellable = facts.sellable;
  const window = waitingWindow(projection, today, lead);
  const ready = typeof window === "object" ? window : null;

  const demand: WhyFigure = ready
    ? { label: "Nhu cầu trong thời gian chờ", value: `Khoảng ${q(ready.demand)}`, note: range(ready.from, ready.to) }
    : window === "loading" ? { label: "Nhu cầu trong thời gian chờ", value: "Đang tính…", note: null }
      : { label: "Nhu cầu trong thời gian chờ", value: "Chưa tính được", note: window === "beyond" ? DEMAND_BEYOND : DEMAND_FAILED };
  const figures: WhyFigure[] = [
    { label: "Thời gian giao hàng", value: lead === null ? "Chưa rõ" : `${fmt(lead)} ngày`, note: lead === null ? null : leadSourceOf(finding) },
    demand,
  ];

  const dates: WhyFigure[] = [{ label: mode === "late" ? "Dự kiến nhận đơn mới" : "Dự kiến nhận hàng", value: today && lands !== null ? shortDate(addDays(today, lands)) : "Chưa xác định", note: null }];
  // Beside a late order its own block says the shortage; the stock-out day is not this order's.
  if (sellable !== 0 && mode !== "late") dates.push(stockoutFigure(finding));

  const notes: string[] = [];
  // The goods on the way that land before the new order are part of what there is meanwhile.
  if (more && supply && today && lands !== null) {
    const before = sum(supply.incoming.filter((po) => arrivalOffset(po.arrivalDate, today) < lands).map((po) => po.qty));
    if (before > 0) notes.push(`Đã tính ${q(before)} dự kiến nhận từ các đơn đang về.`);
  }

  const runs = shortBeforeLanding(supply, projection, lands);
  // The rule's gap is the late order's; it says nothing of a new one.
  const gap = mode === "late" ? null : supply?.gapDays ?? null;
  const by = supply ? orderBy(supply) : null;
  const late = by?.kind === "past" ? "Đã quá thời điểm nên đặt hàng. " : "";
  let conclusion: WhyView["conclusion"] = null;
  if (runs && runs.length > 0) {
    const units = supply?.shortage?.ifOrdered ? supply.shortage.ifOrdered.units : r1(sum(runs.map((run) => run.units)));
    const lost = units > 0 ? ` Nhu cầu có thể bỏ lỡ: khoảng ${q(units)}.` : "";
    conclusion = { tone: "danger", text: `${late}Có thể thiếu hàng trong ${fmt(sum(runs.map(span)))} ngày trước khi nhận hàng (${runs.map(runDates).join(", ")}).${lost}` };
  } else if (!runs && gap !== null && gap > 0) {
    conclusion = { tone: "danger", text: `${late}Có thể thiếu hàng khoảng ${fmt(gap)} ngày trước khi nhận hàng.` };
  } else if (runs || gap === 0) {
    // Only when the server found no shortage before the goods land; without that, nothing is said to be enough.
    conclusion = {
      tone: "plain",
      text: ready ? `Dự kiến đủ hàng bán đến khi nhận đơn mới, còn khoảng **${q(ready.before)}** trước khi nhận hàng.` : "Dự kiến đủ hàng bán đến khi nhận đơn mới.",
    };
    // The latest day to order: ordering then, the goods land on the day it names (the delivery time is on the card above).
    const deadline = supply?.suggestion?.orderByDate?.slice(0, 10);
    if (by?.kind === "date" && deadline && lead !== null && lead >= 1) {
      notes.push(`Cần đặt chậm nhất ngày ${by.day} để dự kiến nhận hàng vào ngày ${shortDate(addDays(deadline, Math.max(1, lead)))}.`);
    }
  }
  if (trust.average) notes.push("Nhu cầu được tính theo mức bán trung bình gần đây.");

  return {
    scenario: `${more ? "Nếu đặt thêm hôm nay" : "Nếu đặt hàng hôm nay"}${today ? ` (${shortDate(today)})` : ""}`,
    figures, figuresLabel: mode === "late" ? "Thời gian chờ nhận đơn mới" : "Thời gian chờ nhận hàng", dates, conclusion, notes,
    waiting: ready ? waitingDetail(ready, unit) : null, failed: window === "failed", wait: ready,
  };
}

/** Nothing on the way, or more to order besides it. */
function orderView(finding: Insight, projection: ProjectionState, trust: WhyTrust): WhyView {
  const sellable = stockFacts(finding).sellable;
  return {
    kind: "order", empty: sellable === 0 ? "Hiện không còn hàng có thể bán." : null, order: null, alerts: trustAlerts(trust), more: null,
    ...newOrder(finding, projection, trust, finding.supply?.state === "ORDER_PARTIAL" ? "more" : "first"),
  };
}

/** The status of an order on the way: past its day, without a day, or due on its day. */
function orderStatus(po: SupplyView["incoming"][number]): { text: string; late: boolean } {
  if (po.overdue && po.estimatedArrival) return { text: `Đã qua ngày nhận ước tính ${shortDate(po.arrivalDate)} · Chưa ghi nhận ngày giao`, late: true };
  if (po.overdue) return { text: `Đã quá ngày giao ${shortDate(po.arrivalDate)} · Chưa xác nhận ngày nhận mới`, late: true };
  if (po.estimatedArrival) return { text: `Chưa ghi nhận ngày giao hàng · Hệ thống ước tính nhận hàng ngày ${shortDate(po.arrivalDate)}`, late: true };
  return { text: `Dự kiến nhận ngày ${shortDate(po.arrivalDate)}`, late: false };
}

/**
 * Orders counted as landing on one day can stand differently (past their day and only assumed for tomorrow, due that day,
 * or without a day of their own): one line per status with its quantity, so none reads as dated like the others.
 */
function statusLines(orders: SupplyView["incoming"], q: (value: number) => string): Array<{ text: string; late: boolean }> {
  const groups = new Map<string, { text: string; late: boolean; qty: number }>();
  for (const po of [...orders].sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate))) {
    const status = orderStatus(po);
    const group = groups.get(status.text) ?? { ...status, qty: 0 };
    group.qty += po.qty;
    groups.set(status.text, group);
  }
  const all = [...groups.values()];
  return all.length === 1 ? [{ text: all[0].text, late: all[0].late }] : all.map((group) => ({ text: `${q(group.qty)} · ${group.text}`, late: group.late }));
}

/** The goods on the way land after the stock runs out (or are past their day): the shortage meanwhile, by that order. */
function lateView(finding: Insight, projection: ProjectionState, trust: WhyTrust): WhyView {
  const supply = finding.supply!;
  const unit = stockFacts(finding).unit;
  const q = (value: number) => qtyText(r1(value), unit);
  const today = readDay(supply);
  // The orders the risk depends on land first after the stock runs out, on the day the server counted.
  const rescue = supply.restockSource === "OPEN_PO" && supply.restockInDays !== null && today
    ? supply.incoming.filter((po) => po.qty > 0 && arrivalOffset(po.arrivalDate, today) === supply.restockInDays)
    : [];
  const order: WhyView["order"] = rescue.length
    ? { label: "Đơn đang chờ nhận", title: q(sum(rescue.map((po) => po.qty))), lines: statusLines(rescue, q) }
    : { label: null, title: "Chưa xác định được đơn hàng liên quan đến nguy cơ thiếu hàng.", lines: [] };
  const assumed = rescue.some((po) => po.overdue) && today ? shortDate(addDays(today, supply.restockInDays!)) : null;
  const guessed = rescue.some((po) => po.overdue || po.estimatedArrival);

  const { gapRun, laterRun } = shortageRuns(supply);
  const figures: WhyFigure[] = [];
  if (gapRun) {
    figures.push({ label: "Dự kiến thiếu hàng", value: `${fmt(span(gapRun))} ngày (${runDates(gapRun)})`, note: null });
    figures.push({ label: "Nhu cầu có thể bỏ lỡ", value: gapRun.units > 0 ? `Khoảng ${q(gapRun.units)}` : "Chưa xác định", note: null });
  } else if (supply.gapDays !== null && supply.gapDays > 0) {
    figures.push({ label: "Dự kiến thiếu hàng", value: `Khoảng ${fmt(supply.gapDays)} ngày`, note: null });
    figures.push({ label: "Nhu cầu có thể bỏ lỡ", value: "Chưa xác định", note: null });
  }
  const notes: string[] = [];
  if (guessed) notes.push("Hệ thống chỉ tạm tính ngày nhận để ước lượng nguy cơ.");
  if (laterRun) notes.push(`Nếu không đặt thêm, dự kiến có thể thiếu tiếp từ ${shortDate(laterRun.from)}.`);
  return {
    kind: "incoming", empty: sellableNow(supply) === 0 ? "Hiện không còn hàng có thể bán." : null, order,
    scenario: assumed ? `Theo giả định hàng về sớm nhất ngày ${assumed}:` : null,
    figures, figuresLabel: "Nguy cơ thiếu hàng trước khi nhận", dates: sellableNow(supply) === 0 ? [] : [stockoutFigure(finding)],
    conclusion: null, notes, alerts: trustAlerts(trust), waiting: null, failed: false,
    // Only with a quantity the system suggests ordering besides the late one.
    more: supply.suggestion && supply.suggestion.qty > 0 ? newOrder(finding, projection, trust, "late") : null,
  };
}

/**
 * The goods on the way all land before the stock runs out, and that day (already counting them) is not far past the time a
 * new order would take: the next delivery, the day the stock runs out with it, and when a new order would land.
 */
function tightView(finding: Insight, trust: WhyTrust): WhyView {
  const supply = finding.supply!;
  const unit = stockFacts(finding).unit;
  const q = (value: number) => qtyText(r1(value), unit);
  const today = readDay(supply);
  const orders = supply.incoming.filter((po) => po.qty > 0);
  const next = today ? Math.min(...orders.map((po) => arrivalOffset(po.arrivalDate, today))) : null;
  const first = next !== null && Number.isFinite(next) ? orders.filter((po) => arrivalOffset(po.arrivalDate, today!) === next) : [];
  const order: WhyView["order"] = first.length
    ? {
      label: "Đợt hàng tiếp theo", title: `${shortDate(addDays(today!, next!))} · ${q(sum(first.map((po) => po.qty)))}`,
      // Its day is said in the figure; only a day that is not the supplier's own is said again, as such.
      lines: statusLines(first, q).filter((line) => line.late),
    }
    : { label: null, title: "Chưa xác định được đơn hàng đang về.", lines: [] };
  const out = stockoutFigure(finding);
  const lead = leadTimeOf(finding);
  const figures: WhyFigure[] = [
    out.label === "Dự kiến hết hàng" ? { label: out.label, value: out.value, note: supply.onOrder > 0 ? "Đã tính hàng đang về" : null } : out,
    {
      label: "Thời gian giao nếu đặt mới", value: lead === null ? "Chưa rõ" : `${fmt(lead)} ngày`,
      note: today && lead !== null ? `Nếu đặt hôm nay, dự kiến nhận ${shortDate(addDays(today, Math.max(1, lead)))}` : null,
    },
  ];
  return {
    kind: "incoming", empty: sellableNow(supply) === 0 ? "Hiện không còn hàng có thể bán." : null, order, scenario: null,
    figures, figuresLabel: "Hết hàng và đặt mới", dates: [], conclusion: { tone: "plain", text: TIGHT_TEXT }, notes: [], alerts: trustAlerts(trust),
    waiting: null, failed: false, more: null,
  };
}

function coveredView(finding: Insight, trust: WhyTrust): WhyView {
  const supply = finding.supply!;
  const within = supply.coverDays ? `trong ${fmt(supply.coverDays)} ngày tới` : "trong thời gian tới";
  const text = supply.onOrder > 0
    ? `Hàng có thể bán trong kho và hàng đang về dự kiến đủ đáp ứng nhu cầu ${within}.`
    : `Hàng có thể bán trong kho dự kiến đủ đáp ứng nhu cầu ${within}.`;
  return {
    kind: "covered", empty: null, order: null, scenario: null, figures: [], figuresLabel: "", dates: [],
    conclusion: { tone: "plain", text }, notes: [], alerts: trustAlerts(trust), waiting: null, failed: false, more: null,
  };
}

export function whyOrderView(finding: Insight, projection: ProjectionState, trust: WhyTrust): WhyView {
  switch (finding.supply?.state) {
    case "COVERED": return coveredView(finding, trust);
    case "ORDER_LATE": return lateView(finding, projection, trust);
    case "ORDER_TIGHT": return tightView(finding, trust);
    default: return orderView(finding, projection, trust);
  }
}
