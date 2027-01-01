import type { StockProjection, StockProjectionResult } from "@/api/ai-insights";
import { shopToday } from "../hide-utils";
import { addDays } from "./chart-utils";
import type { Milestone } from "./milestones";
import type { PlanChart } from "../today/plan-schedule";

/** `label` null: the line is drawn bare, its name in the list of marks and the tooltip (too close to the one before to fit). */
export type StockMarker = { key: string; label: string | null; tone: "bad" | "good" | "info"; anchor?: "start" | "middle" | "end" };
export type StockRow = {
  /** Unique label of the point on the axis: "Hiện tại" for the stock now, then dd/mm. */
  label: string;
  /** Date of the point; the first point is today. */
  day: string;
  stock: number;
  withOrder: number | null;
  /** Sales expected that day; null for the point showing the stock now. */
  demand: number | null;
  /** The goods an order brings that day, said in full for the tooltip ("Dự kiến nhận 8 cái · đơn PO-1"). */
  arrivals: string[];
  /** Units taken out that day as their lot reaches its handling mark; null for none (or an older server). */
  writeOff: number | null;
  /** The stock at the start of the day (the day before's end, before anything arrives), without and with the order tried. */
  startOfDay: number | null;
  startWithOrder: number | null;
  /** The units arriving that day, without and with the order tried (that order lands on its own day). */
  received: number;
  receivedWithOrder: number | null;
  /** On the first point only: what it stands for, "Hôm nay" or "Ngày bắt đầu dd/mm" (a projection counted from another day). */
  origin?: string;
  /** On a plan's chart: the marks of that day in full, for the tooltip. */
  marks?: string[];
};
export interface StockChartModel {
  rows: StockRow[];
  markers: StockMarker[];
  /** Labels of the first and last point of the days without stock; null when stock lasts. */
  shortage: { from: string; to: string; days: number; open?: boolean } | null;
  /** Later days without stock that the orders on the way leave uncovered (avoidable by ordering more). */
  laterShortages: Array<{ from: string; to: string }>;
  /** The words on the two kinds of band (on the first later one); null where the band is too narrow to hold them. */
  shortageLabel: string | null;
  laterLabel: string | null;
  safetyStock: number | null;
  withOrderQty: number | null;
  /**
   * When the order of the line is placed: "hôm nay" for a projection counted from today, "ngày dd/mm" for one counted from
   * another day (never today's date put in its place), null without a first day.
   */
  orderWhen: string | null;
  /** The day (yyyy-mm-dd) the suggested order would arrive if placed today; from then the assumed stock applies. */
  withOrderFrom: string | null;
  stockoutDate: string | null;
  /** The dates that matter, in order, as short sentences (also what a screen reader hears). */
  keyDates: string[];
  /** The same dates as cards above the chart, with the stock then and what to do by when. */
  milestones: Milestone[];
  notes: string[];
  /** Labels of the two lines: the stock as it stands and with the order drawn. */
  stockLabel: string;
  orderLabel: string | null;
  /** Drawn for a plan of "Kế hoạch nhập hàng": its marks instead of those of ordering nothing. */
  plan: boolean;
  /** Whose days the red bands are: the plan's, or those of ordering nothing. */
  shortageLegend: string;
  /** What a screen reader hears first: which scenario the chart is. */
  title: string;
}

export const NOW_LABEL = "Hôm nay";
/** The first point of a projection counted from another day: its own date, never said as today. */
export const originLabel = (start: string, today: string) => (start === today ? NOW_LABEL : `Ngày bắt đầu ${shortDay(start)}`);

/** "hôm nay" when the projection starts today, "ngày dd/mm" otherwise; null without a first day. */
export const orderWhenOf = (start: string | null | undefined, today: string) => (!start ? null : start === today ? "hôm nay" : `ngày ${shortDay(start)}`);

/** The line with the order: "Tồn kho có thể bán nếu đặt thêm 12 chai hôm nay" / "… ngày 28/12" / "… theo phương án đặt thêm 12 chai". */
export function orderLineLabel(qty: string, when: string | null): string {
  return when ? `Tồn kho có thể bán nếu đặt thêm ${qty} ${when}` : `Tồn kho có thể bán theo phương án đặt thêm ${qty}`;
}
/** Said where the projected stock drops for a lot reaching its handling mark within the projected days (an explanation, not a warning). */
export const MARK_NOTE = "Tồn kho dự kiến đã tính đến lượng hàng không còn được bán khi đến mốc xử lý.";

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
/** What the walk counts as sold that day: start + arrivals − taken out − end (below the demand when stock runs short). */
export function soldOn(start: number, received: number, writeOff: number, end: number): number {
  return Math.max(0, Math.round((start + received - writeOff - end) * 10) / 10);
}

export const shortDay = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** A per-day forecast that is flat inside each of the ranges 1–7, 8–14 and 15–28 is a range average, not a day-by-day forecast. */
/**
 * Turns the projection of a stock-risk alert into what the chart draws: the stock now, then each day's stock at its end,
 * the days without stock, and the dates of the stockout, of each order and of a restock if an order were placed today.
 * The stock now comes from the live supply because the projection only holds the end of each day.
 */
/**
 * `estimated`: codes of the orders with no delivery date recorded (their day is the system's estimate), so one past that
 * estimate is not called late.
 */
/**
 * `plan`: the chart opened from a plan of "Kế hoạch nhập hàng" — the line with the order is the plan's quantity, the marks
 * are the plan's own (this landing, the next order, the day it is needed by, the empty day after it) from the same reading
 * as the plan, and the marks of ordering nothing (its order day, its empty day, its later runs) are left out.
 */
export function buildStockChart(result: StockProjectionResult | null | undefined, currentStock: number | null, unit = "cái", today = shopToday(), estimated: ReadonlySet<string> = new Set(), plan: PlanChart | null = null): StockChartModel | null {
  const sent: StockProjection | null | undefined = result?.projection;
  if (!result || !sent || !result.startDate || sent.stock.length === 0) return null;
  // The lines of one order landing the same day are one delivery: one mark, one card, their quantities added.
  const landing = new Map<string, StockProjection["arrivals"][number]>();
  for (const arrival of sent.arrivals) {
    const key = `${arrival.poCode}|${arrival.offset}`;
    const seen = landing.get(key);
    landing.set(key, seen ? { ...seen, qty: seen.qty + arrival.qty, overdue: seen.overdue || arrival.overdue } : arrival);
  }
  const projection: StockProjection = { ...sent, arrivals: [...landing.values()] };
  const start = result.startDate;
  // The walk starts from what can be sold now (the server's own start; the stock given, or worked back, from an older one).
  const first = projection.sellableStart ?? currentStock ?? projection.stock[0] + (projection.demand[0] ?? 0);
  const dayOf = (offset: number) => addDays(start, offset);
  const labelOf = (offset: number) => shortDay(dayOf(offset));
  const last = projection.stock.length - 1;
  const inRange = (offset: number) => offset >= 0 && offset <= last;
  const orderWhen = orderWhenOf(start, today);
  const ifOrdered = orderWhen ? `nếu đặt ${orderWhen}` : "theo phương án đặt thêm";

  const isToday = start === today;
  const origin = originLabel(start, today);
  const rows: StockRow[] = [{ label: origin, origin, day: start, stock: Math.max(0, first), withOrder: projection.withOrder ? Math.max(0, first) : null, demand: null, arrivals: [], writeOff: null, startOfDay: null, startWithOrder: null, received: 0, receivedWithOrder: null }];
  const withOrder = projection.withOrder;
  projection.stock.forEach((stock, offset) => {
    const arriving = projection.arrivals.filter((arrival) => arrival.offset === offset);
    const came = arriving.reduce((sum, arrival) => sum + arrival.qty, 0);
    const before = offset === 0 ? Math.max(0, first) : projection.stock[offset - 1];
    const beforeWithOrder = !withOrder ? null : offset === 0 ? Math.max(0, first) : withOrder.stock[offset - 1];
    const writeOff = projection.writeOff?.[offset] ?? 0;
    rows.push({
      label: labelOf(offset), day: dayOf(offset), stock,
      withOrder: withOrder?.stock[offset] ?? null,
      demand: projection.demand[offset] ?? null,
      arrivals: arriving.map((arrival) => `Dự kiến nhận ${fmt(arrival.qty)} ${unit} · đơn ${arrival.poCode}`),
      writeOff: writeOff > 0 ? writeOff : null,
      startOfDay: before,
      startWithOrder: beforeWithOrder,
      received: came,
      receivedWithOrder: !withOrder ? null : came + (withOrder.arrivalOffset === offset ? withOrder.qty : 0),
    });
  });

  const markers: StockMarker[] = [];
  const out = projection.stockoutOffset;
  const rescue = out === null ? undefined : projection.arrivals.find((arrival) => arrival.offset > out);
  const restockOffset = out === null ? null : rescue ? rescue.offset : projection.leadTimeDays;
  const keyDates: string[] = [isToday ? `Hôm nay còn ${fmt(first)} ${unit} có thể bán.` : `Tồn kho có thể bán tại ngày bắt đầu ${shortDay(start)}: ${fmt(first)} ${unit}.`];
  // How the day of an order is counted: past the agreed day, past the system's estimate, or the estimate itself.
  type Said = { due: string; estimate: string; guess: string; none: string };
  const sayDay = (arrival: { poCode: string; overdue: boolean }, said: Said) => {
    const guess = estimated.has(arrival.poCode);
    return arrival.overdue ? (guess ? said.estimate : said.due) : guess ? said.guess : said.none;
  };

  // On the chart only short names; the day and what it means in full are in the cards and the tooltip of that day.
  const mark = (offset: number, short: string, full: string, tone: StockMarker["tone"]) => {
    markers.push({ key: labelOf(offset), label: short, tone });
    rows[offset + 1].marks = [...(rows[offset + 1].marks ?? []), full];
  };
  if (out !== null) {
    if (inRange(out) && !plan) mark(out, "Hết hàng", "Dự kiến hết hàng: ngày đầu tiên không đủ hàng để bán", "bad");
    if (!plan) keyDates.push(out === 0 ? (isToday ? "Có thể hết hàng ngay hôm nay." : `Có thể hết hàng ngay ngày bắt đầu ${shortDay(start)}.`) : `Dự kiến hết hàng ngày ${shortDay(dayOf(out))}.`);
  } else if (!plan) {
    keyDates.push(`Tồn đủ bán ít nhất ${projection.stock.length} ngày tới, còn khoảng ${fmt(projection.stock[last])} ${unit} vào ngày ${labelOf(last)}.`);
  }
  for (const arrival of projection.arrivals) {
    // The order code is long: it is in the tooltip of the day, not on the chart.
    if (inRange(arrival.offset)) {
      if (plan) markers.push({ key: labelOf(arrival.offset), label: "Hàng về", tone: "good" });
      else {
        const source = sayDay(arrival, { due: "đơn đã quá ngày giao, ngày về được tạm tính", estimate: "đã qua ngày nhận ước tính, ngày về được tạm tính", guess: "ngày nhận ước tính", none: "" });
        markers.push({ key: labelOf(arrival.offset), label: "Hàng về", tone: "good" });
        if (source) rows[arrival.offset + 1].marks = [...(rows[arrival.offset + 1].marks ?? []), `${arrival.poCode}: ${source}`];
      }
    }
    const why = sayDay(arrival, { due: " (đã quá ngày giao, ngày về được tạm tính)", estimate: " (chưa ghi nhận ngày giao, đã qua ngày nhận ước tính; ngày về được tạm tính)", guess: " (ngày nhận ước tính)", none: "" });
    keyDates.push(`${arrival.poCode}: ${fmt(arrival.qty)} ${unit} về ngày ${shortDay(dayOf(arrival.offset))}${why}.`);
  }
  // With no order that could still save the product, show when goods would come if one were placed today.
  if (!plan && !rescue && (out !== null || projection.withOrder)) {
    const offset = projection.withOrder?.arrivalOffset ?? projection.leadTimeDays;
    if (inRange(offset)) mark(offset, ifOrdered[0].toUpperCase() + ifOrdered.slice(1), `Dự kiến hàng về ${ifOrdered} (ước tính)`, "info");
    const ifCap = ifOrdered[0].toUpperCase() + ifOrdered.slice(1);
    keyDates.push(inRange(offset) ? `${ifCap}, hàng về khoảng ngày ${shortDay(dayOf(offset))} (ước tính).` : `${ifCap}, hàng về sau ngày thứ ${projection.stock.length}.`);
  }

  let shortage: StockChartModel["shortage"] = null;
  let laterShortages: StockChartModel["laterShortages"] = [];
  const risk = plan?.risk ?? null;
  if (plan) {
    // A plan's bands are the runs of its own line (never those of ordering nothing): before it lands, and after it if nothing more is ordered.
    if (risk?.before && inRange(risk.before.from)) shortage = { from: labelOf(risk.before.from), to: labelOf(Math.min(last, risk.before.to)), days: risk.before.days };
    laterShortages = (risk?.after ?? []).filter((run) => inRange(run.from)).map((run) => ({ from: labelOf(run.from), to: labelOf(Math.min(last, run.to)) }));
  } else {
    if (out !== null && restockOffset !== null && restockOffset > out) {
      // Only the projected days: a delivery past the last one does not stretch the run into days not forecast. The days
      // short are the server's runs within it when it sent them (an empty day without sales is not short).
      const end = Math.min(last, restockOffset - 1);
      const runs = (projection.shortage?.periods ?? []).filter((period) => period.fromOffset <= end && period.toOffset >= out);
      const from = runs.length ? Math.max(out, runs[0].fromOffset) : out;
      const to = runs.length ? Math.min(end, runs.at(-1)!.toOffset) : end;
      const days = runs.length ? runs.reduce((sum, period) => sum + Math.min(to, period.toOffset) - Math.max(from, period.fromOffset) + 1, 0) : end - out + 1;
      const open = to === last && restockOffset - 1 > last;
      shortage = { from: labelOf(from), to: labelOf(to), days, open };
      keyDates.push(open ? `Có thể thiếu hàng từ ngày ${labelOf(from)} đến hết kỳ dự báo (${labelOf(last)}).` : `Có thể thiếu hàng khoảng ${days} ngày.`);
    }
    // With orders on the way, a run after the one they rescue is what they do not cover.
    laterShortages = projection.arrivals.length
      ? (projection.shortage?.periods ?? []).filter((period) => restockOffset === null || period.fromOffset >= restockOffset).filter((period) => inRange(period.fromOffset))
        .map((period) => ({ from: labelOf(period.fromOffset), to: labelOf(Math.min(last, period.toOffset)) }))
      : [];
    if (laterShortages.length) keyDates.push(`Nếu không đặt thêm, có thể thiếu hàng tiếp từ ngày ${laterShortages[0].from}.`);
  }

  // The last day an order can still be placed for the goods to arrive before the stock runs out; only when no order is on its way.
  const orderByOffset = out !== null && !rescue && !plan ? out - projection.leadTimeDays : null;
  const notes: string[] = [];
  const shortNote = !shortage || plan ? null : shortage.open ? `thiếu hàng đến hết kỳ dự báo (${labelOf(last)})` : `thiếu hàng khoảng ${shortage.days} ngày`;
  const milestones: Milestone[] = [
    { key: "now", day: start, title: isToday ? "Hôm nay" : "Ngày bắt đầu", value: `Còn ${fmt(Math.max(0, first))} ${unit}`, note: orderByOffset !== null && orderByOffset <= 0 ? "Nên đặt hàng ngay" : undefined, tone: "now" },
  ];
  if (orderByOffset !== null && orderByOffset > 0 && inRange(orderByOffset)) {
    milestones.push({ key: "order-by", day: dayOf(orderByOffset), title: "Hạn đặt hàng", note: `Dự kiến nhận hàng ngày ${shortDay(dayOf(orderByOffset + projection.leadTimeDays))} nếu đặt ngày này`, tone: "info" });
  }
  if (plan) {
    // Marks on the same day are one card and one line, their titles together.
    const byDay = new Map<number, PlanChart["marks"]>();
    for (const mark of plan.marks) if (inRange(mark.offset)) byDay.set(mark.offset, [...(byDay.get(mark.offset) ?? []), mark]);
    for (const [offset, marks] of byDay) {
      const title = marks.map((mark) => mark.title).join(" · ");
      const tone = marks.some((mark) => mark.tone === "bad") ? "bad" : marks.some((mark) => mark.tone === "info") ? "info" : "good";
      milestones.push({ key: marks[0].key, day: dayOf(offset), title, note: marks.map((mark) => mark.note).filter(Boolean).join(" · ") || undefined, tone });
      markers.push({ key: labelOf(offset), label: marks.map((mark) => mark.short).join(" · "), tone });
      rows[offset + 1].marks = [...(rows[offset + 1].marks ?? []), ...marks.map((mark) => (mark.note ? `${mark.title} (${mark.note})` : mark.title))];
    }
    keyDates.push(...plan.sentences);
    if (risk?.before) keyDates.push(risk.before.to < risk.landing ? `Có thể thiếu hàng khoảng ${risk.before.days} ngày trước khi nhận, từ ngày ${labelOf(risk.before.from)}.` : `Có thể thiếu hàng khoảng ${risk.before.days} ngày, bắt đầu từ ngày ${labelOf(risk.before.from)} trước khi nhận.`);
    if (risk?.after.length) keyDates.push(risk.after[0].open ? `Nếu không đặt thêm sau đợt này, có thể thiếu hàng từ ngày ${labelOf(risk.after[0].from)} đến hết kỳ dự báo (${labelOf(last)}).` : `Nếu không đặt thêm sau đợt này, có thể thiếu hàng từ ngày ${labelOf(risk.after[0].from)} đến ${labelOf(risk.after[0].to)}.`);
    if (risk && !risk.before && !risk.after.length) keyDates.push(`Theo phương án này, chưa dự kiến thiếu hàng đến hết ${labelOf(last)}.`);
  } else if (out !== null && out > 0 && inRange(out)) {
    // The stockout is the first day sales are not met; when the day before ends at exactly 0, the line reaches 0 a day
    // earlier than the mark, so the card says so instead of leaving the two to read as different results.
    const soldOutBefore = projection.stock[out - 1] !== undefined && projection.stock[out - 1] <= 1e-6;
    milestones.push({ key: "stockout", day: dayOf(out), title: "Dự kiến hết hàng", value: soldOutBefore ? `Tồn cuối ngày ${shortDay(dayOf(out - 1))} về 0` : `Sau ${out} ngày`, note: shortNote ?? undefined, tone: "bad" });
  } else if (out === 0 && !plan) {
    // What there is now and what the day is expected to end with are two things, said apart.
    const now = Math.max(0, first);
    milestones[0] = {
      ...milestones[0], value: now > 0 ? `Hiện còn ${fmt(now)} ${unit}` : "Hiện không còn hàng có thể bán",
      note: [now > 0 ? (isToday ? "Dự kiến hết hàng trong hôm nay" : `Dự kiến hết hàng trong ngày ${shortDay(start)}`) : null, shortNote].filter(Boolean).join(" · ") || milestones[0].note,
      tone: "bad",
    };
  }
  for (const arrival of projection.arrivals) {
    if (!inRange(arrival.offset)) continue;
    milestones.push({ key: `arrival-${arrival.poCode}`, day: dayOf(arrival.offset), title: "Hàng đang về", value: `${fmt(arrival.qty)} ${unit}`, note: sayDay(arrival, { due: "đơn đã quá ngày giao", estimate: "đã qua ngày nhận ước tính", guess: "ngày nhận ước tính", none: "theo đơn đã đặt" }), hint: `Đơn ${arrival.poCode}`, tone: "good" });
  }
  if (!plan && !rescue && (out !== null || projection.withOrder)) {
    const offset = projection.withOrder?.arrivalOffset ?? projection.leadTimeDays;
    if (inRange(offset)) milestones.push({ key: "estimate", day: dayOf(offset), title: "Dự kiến hàng về", note: ifOrdered, tone: "info" });
  }
  if (plan?.status) notes.unshift(plan.status);
  milestones.sort((a, b) => (a.day === b.day ? (a.key === "now" ? -1 : b.key === "now" ? 1 : 0) : a.day.localeCompare(b.day)));

  spaceLabels(markers, rows, last, !plan);
  if ((projection.writeOff ?? []).some((units) => units > 0)) notes.push(MARK_NOTE);
  if (projection.basis === "AVERAGE") notes.push("Chưa có dự báo cho mặt hàng này nên tính theo mức bán trung bình 30 ngày gần nhất.");

  return {
    rows, markers, shortage, laterShortages,
    safetyStock: projection.safetyStock,
    withOrderQty: projection.withOrder?.qty ?? null,
    orderWhen,
    withOrderFrom: projection.withOrder ? dayOf(projection.withOrder.arrivalOffset) : null,
    stockoutDate: out === null || !inRange(out) ? null : dayOf(out),
    keyDates, milestones, notes,
    // On a plan's chart a band names itself only where it is wide enough; a narrow one is told by the legend and the table under it.
    // A band names itself only where it is wide enough; a narrow one is told by the legend, the cards and the table under it.
    shortageLabel: !shortage ? null : plan ? (!risk?.before || risk.before.to - risk.before.from + 1 < BAND_LABEL_DAYS ? null : risk.before.to < risk.landing ? `Thiếu ~${fmt(shortage.days)} ngày trước khi nhận` : `Thiếu ~${fmt(shortage.days)} ngày`)
      : bandDays(shortage) < BAND_LABEL_DAYS ? null : shortage.open ? "Thiếu đến hết kỳ dự báo" : `Thiếu hàng ~${fmt(shortage.days)} ngày`,
    laterLabel: !plan ? (laterShortages[0] && bandDays(laterShortages[0]) >= BAND_LABEL_DAYS ? "Thiếu tiếp nếu không nhập thêm" : null) : risk?.after[0] && Math.min(last, risk.after[0].to) - risk.after[0].from + 1 >= BAND_LABEL_DAYS ? "Thiếu nếu không đặt tiếp" : null,
    shortageLegend: plan ? "Thiếu hàng theo phương án này" : "Thiếu hàng nếu không đặt thêm",
    title: plan ? `Biểu đồ ${plan.heading.charAt(0).toLocaleLowerCase("vi-VN")}${plan.heading.slice(1)}.` : "Biểu đồ tồn kho có thể bán dự kiến.",
    stockLabel: plan ? "Nếu không đặt thêm đợt này" : "Tồn kho có thể bán nếu không nhập thêm",
    orderLabel: !projection.withOrder ? null : plan ? `Nếu nhập ${fmt(projection.withOrder.qty)} ${unit} trong đợt này` : orderLineLabel(`${fmt(projection.withOrder.qty)} ${unit}`, orderWhen),
    plan: Boolean(plan),
  };
}

/** The days a band spans on the chart, from its dd/mm ends (bands never cross a year in a 28-day window but a year's turn). */
const bandDays = (band: { from: string; to: string }) => {
  const at = (label: string) => Date.UTC(2000, Number(label.slice(3, 5)) - 1, Number(label.slice(0, 2)));
  const span = Math.round((at(band.to) - at(band.from)) / 86_400_000);
  return (span < 0 ? span + 365 : span) + 1;
};
/** A band narrower than this many days holds no words (they would run past it). */
export const BAND_LABEL_DAYS = 10;
/** Below this many days apart two names on the chart's lines would run into each other; one is left bare. */
export const LABEL_GAP_DAYS = 4;

/**
 * On a plan's chart: one name per line, short, and only where it fits — a line closer than LABEL_GAP_DAYS to the last named
 * one keeps its line and its name in the list of marks and the tooltip. Names near an edge are anchored inside the chart.
 */
function spaceLabels(markers: StockMarker[], rows: StockRow[], last: number, badFirst: boolean) {
  const offsetOf = (key: string) => rows.findIndex((row, index) => index > 0 && row.label === key) - 1;
  // One line per day: the names of a day put together.
  const byKey = new Map<string, StockMarker>();
  for (const marker of markers) {
    const seen = byKey.get(marker.key);
    byKey.set(marker.key, seen ? { ...seen, label: [seen.label, marker.label].filter(Boolean).join(" · "), tone: seen.tone === "bad" || marker.tone === "bad" ? "bad" : seen.tone } : marker);
  }
  const merged = [...byKey.values()].sort((a, b) => offsetOf(a.key) - offsetOf(b.key));
  // On the chart as it stands the running out keeps its name first (a plan's marks go by day, as approved for item 03),
  // then the rest by day: a name too close to one kept is left bare.
  const rank = (marker: StockMarker) => (badFirst && marker.tone === "bad" ? 0 : 1);
  const named: number[] = [];
  for (const marker of [...merged].sort((a, b) => rank(a) - rank(b) || offsetOf(a.key) - offsetOf(b.key))) {
    const offset = offsetOf(marker.key);
    if (named.some((other) => Math.abs(offset - other) < LABEL_GAP_DAYS)) marker.label = null;
    else {
      named.push(offset);
      marker.anchor = offset <= 1 ? "start" : offset >= last - 2 ? "end" : "middle";
    }
  }
  markers.splice(0, markers.length, ...merged);
}
