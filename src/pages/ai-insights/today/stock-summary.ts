import type { ForecastDetail, Insight, ShortagePeriod, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { HISTORY_DAYS, addDays, demandSummary } from "../charts/chart-utils";
import { TIGHT_TEXT, assumedLanding, openingAction, readDay } from "../supply/supply-text";

export { assumedLanding };

export { TIGHT_TEXT };
import { shortDate, stockDates } from "./describe-finding";
import type { EvidenceTone } from "./stock-evidence";
import type { ReasonLine } from "./summary-block";
import { replayMetrics, type CheckMetrics } from "./check-metrics";

/**
 * The first layer of a stock alert, said the way a stock keeper would report to the owner: how much is left, when it runs
 * out, whether the goods come in time and what to do next. The wording follows the tab 1 spec (codes S1-xx, S2-xx, S3-xx,
 * R1-xx…, A-xx, K4-xx in `abc-backend/tmp/ux ui/ABC_Stockout_Alert_Tab1_Spec.md`). Numbers the owner should catch first
 * are marked `**…**`; the technical detail stays in the second layer.
 *
 * A value that is not known is never said as 0: the sentence that needs it is left out or says it is not known.
 */

const num = (record: Record<string, unknown>, key: string) => {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};
/** The product's base unit in a sentence ("chai", "tuýp"), "cái" when it has none. */
export const unitOf = (finding: Pick<Insight, "unitName">) => finding.unitName?.trim().toLocaleLowerCase("vi-VN") || "cái";
export const qtyText = (value: number, unit = "cái") => `${value.toLocaleString("vi-VN", { maximumFractionDigits: value < 1 ? 2 : 1 })} ${unit}`;
const days = (value: number) => `${Math.round(value).toLocaleString("vi-VN")} ngày`;

/** Money in a sentence, in full: "950.000 đ", "1.250.000 đ". */
export const dong = (value: number) => `${Math.round(value).toLocaleString("vi-VN")} đ`;

/**
 * The sales pace said everywhere on the alert: the next 14 days' average from the live view (the same days the forecast
 * tab totals), then the alert's own figures for older servers.
 */
export function salesPace(finding: Insight): number | null {
  const m = finding.metrics;
  return finding.supply?.dailyRate14 ?? num(m, "dailyRate") ?? num(m, "avgDaily30") ?? finding.supply?.dailyRate ?? null;
}

/** The numbers every sentence below reads, live from the supply first and from the analysis otherwise. */
export function stockFacts(finding: Insight) {
  const m = finding.metrics;
  const { supply } = finding;
  const stock = supply?.stockAvailable ?? num(m, "stockAvailable");
  // What can be sold now: lots at or past their handling mark are left out (older servers only send the stock).
  const sellable = supply ? supply.sellableNow ?? supply.stockAvailable : num(m, "sellableNow") ?? stock;
  const rate = salesPace(finding);
  const walked = supply?.stockoutInDays ?? num(m, "stockoutInDays");
  // The stock-out day of the walk counts the orders landing before it; the days of cover (stock ÷ average) count none.
  const outCountsOrders = walked !== null;
  const out = walked ?? num(m, "daysOfCover");
  const ruleGap = supply?.gapDays ?? num(m, "gapDays");
  const { gapRun, laterRun } = shortageRuns(supply);
  // The day-by-day walk gives the dates of the gap; the rule's day count stays the fallback for older servers.
  const gap = gapRun ? runSpan(gapRun) : ruleGap;
  const { stockoutDate, restockDate, restockDays } = stockDates(supply, m, num(m, "restockInDays") ?? num(m, "leadTimeDays"));
  return { supply, stock, sellable, rate, out, outCountsOrders, gap, gapRun, laterRun, stockoutDate, restockDate, restockDays, unit: unitOf(finding) };
}

const runSpan = (run: ShortagePeriod) => run.toOffset - run.fromOffset + 1;
/** "22/12" or "22/12–24/12". */
export const runDates = (run: ShortagePeriod) => (run.from === run.to ? shortDate(run.from) : `${shortDate(run.from)}–${shortDate(run.to)}`);

/**
 * The shortage runs a sentence talks about. Nothing on the way: the gap is the run before an order placed today lands.
 * Orders on the way: the gap is the run before they land (only when the rule sees one), and a later run is what the
 * goods on the way do not cover.
 */
export function shortageRuns(supply: SupplyView | null | undefined): { gapRun: ShortagePeriod | null; laterRun: ShortagePeriod | null } {
  const shortage = supply?.shortage;
  if (!supply || !shortage) return { gapRun: null, laterRun: null };
  if (supply.onOrder <= 0) return { gapRun: shortage.ifOrdered?.periods[0] ?? null, laterRun: null };
  const runs = shortage.now.periods;
  const gapRun = supply.gapDays !== null && supply.gapDays > 0 ? runs[0] ?? null : null;
  return { gapRun, laterRun: (gapRun ? runs[1] : runs[0]) ?? null };
}

const byArrival = (supply: SupplyView) => [...supply.incoming].sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate));
/** The earliest order whose date can be relied on: not overdue and not guessed from the usual lead time. */
export const firstDated = (supply: SupplyView) => byArrival(supply).find((po) => !po.overdue && !po.estimatedArrival) ?? null;
export const firstOverdue = (supply: SupplyView) => byArrival(supply).find((po) => po.overdue) ?? null;

/** "ngày 11/12", or "sau khoảng 8 ngày" when only the number of days is known. */
const arrivalWhen = (date: string | null, inDays: number | null) => (date ? `ngày ${shortDate(date)}` : inDays !== null ? `sau khoảng ${days(inDays)}` : null);
export const coverSpan = (supply: SupplyView) => (supply.coverDays ? `trong ${days(supply.coverDays)} tới` : "trong thời gian tới");

/** S-1 and S-2 (or S-3 once covered) as one sentence run, for the card. */
export function stockStory(finding: Insight): string {
  return stockStoryParts(finding).join(" ");
}

/**
 * K1 "Tình hình tồn kho": S-1 (what is in stock and the day it is expected to sell out) and S-2 (whether the goods come
 * in time, the gap and what it may cost), each its own paragraph. The pace of sales is left to K2 and the forecast tab.
 */
/** What can be sold now (lots at or past their handling mark left out); the stock itself from an older server. */
export const sellableNow = (supply: SupplyView) => supply.sellableNow ?? supply.stockAvailable;

/**
 * The stock split by whether it can be sold: on hand, what can be sold now, what is already at its handling mark and what
 * is expected to reach its mark unsold within the projected days (older servers send none of it: nothing is split).
 */
export function sellableSplit(supply: SupplyView): { stock: number; sellable: number; atMark: number; ahead: number } {
  const sellable = sellableNow(supply);
  const ahead = supply.sellableNow === undefined ? 0 : Math.max(0, Math.round((supply.sellableNow - supply.sellableStock) * 10) / 10);
  return { stock: supply.stockAvailable, sellable, atMark: supply.atMarkUnits ?? 0, ahead };
}

/** The goods that will not be sold because of their handling mark, already there and still to come; null for none. */
export function markSentence(supply: SupplyView, unit = "cái"): string | null {
  const { atMark, ahead } = sellableSplit(supply);
  return markText(atMark, ahead, unit);
}

/** The same sentence from the two figures (units already at the mark, units expected to reach it unsold). */
export function markText(atMark: number, ahead: number, unit = "cái"): string | null {
  const q = (value: number) => qtyText(value, unit);
  if (atMark > 0 && ahead > 0) return `Hiện có ${q(atMark)} không còn được bán do đã đến mốc xử lý. Trong kỳ dự báo, dự kiến có thêm ${q(ahead)} chưa bán hết khi đến mốc xử lý.`;
  if (atMark > 0) return `Có ${q(atMark)} đã đến mốc xử lý và không còn được bán.`;
  if (ahead > 0) return `Dự kiến còn ${q(ahead)} chưa bán hết khi đến mốc xử lý.`;
  return null;
}

export function stockStoryParts(finding: Insight): string[] {
  // The story is about what can be sold; the stock on hand only tells apart "out" from "nothing left that can be sold".
  const { supply, stock: onHand, sellable: stock, rate, out, outCountsOrders, gap, gapRun, laterRun, stockoutDate, restockDate, restockDays, unit } = stockFacts(finding);
  const q = (value: number) => qtyText(value, unit);

  if (supply?.state === "COVERED") {
    // S3: K1 says the goods are enough; what (not) to do belongs to "Nên làm gì?".
    if (supply.coveredBy === "ORDER" && supply.onOrder > 0) {
      return stock !== null && stock > 0
        ? [`Hàng trong kho và **${q(supply.onOrder)}** đang về dự kiến đủ đáp ứng nhu cầu bán hàng ${coverSpan(supply)}.`]
        : [`Có **${q(supply.onOrder)}** đang về, dự kiến đủ đáp ứng nhu cầu bán hàng ${coverSpan(supply)}.`];
    }
    return [`Hàng hiện có trong kho dự kiến vẫn đủ bán ${coverSpan(supply)}.`];
  }

  const ordered = supply !== null && supply !== undefined && supply.onOrder > 0;
  const selling = rate !== null && rate > 0;
  // "Dự kiến bán hết" rather than "sẽ hết hàng": it is a forecast, not a certainty.
  const inStock = stock === null ? "" : onHand !== null && onHand !== stock ? `Hiện còn **${q(stock)}** có thể bán` : `Hiện còn **${q(stock)}** trong kho`;
  const empty = onHand !== null && onHand > 0 ? "**Không còn hàng có thể bán**" : "**Đã hết hàng**";
  let first: string;
  if (stock === null) first = "Chưa xác định được số hàng còn trong kho.";
  else if (stock === 0) {
    // With an order past its day the card is about that order and the gap, not the usual pace of sales.
    first = ordered && firstOverdue(supply!) ? `${empty}.` : selling
      ? `${empty}, trong khi mỗi ngày thường bán khoảng ${q(rate!)}.`
      : `${empty}, nhưng chưa đủ số liệu để đánh giá ảnh hưởng đến việc bán hàng.`;
  } else if (!selling || out === null) first = `${inStock}, nhưng chưa đủ số liệu để biết khi nào bán hết.`;
  else if (out === 0) first = `${inStock}, dự kiến **bán hết ngay hôm nay**.`;
  else if (!outCountsOrders) {
    // Days of cover (the stock ÷ the recent average): no date beside them, the one sent comes from the day-by-day walk.
    first = `${inStock}. Hàng có thể bán hiện tại ước tính đủ bán trong **${days(out)}**, theo mức bán gần đây.`;
  } else if (ordered) {
    // The walk's day counts the goods on the way landing before it.
    first = stockoutDate
      ? `${inStock}. Dự kiến hết hàng ngày **${shortDate(stockoutDate)}** nếu không đặt thêm. Đã tính hàng đang về.`
      : `${inStock}. Hàng có thể bán trong kho và hàng đang về dự kiến đủ bán trong **${days(out)}** tới.`;
  } else first = `${inStock}, dự kiến bán hết trong **${days(out)}**${stockoutDate ? `, tức vào ngày **${shortDate(stockoutDate)}**` : ""}.`;

  // How long the shelf stays empty and what it may cost; the money is left out when it is not known (or not to be shown).
  // Not beside days the forecast shows when the money spans more days than they do.
  const loss = finding.valueAtRisk !== null && finding.valueAtRisk > 0 && !revenueBeyondRun(finding) ? `, bỏ lỡ khoảng **${dong(finding.valueAtRisk)} doanh thu**` : "";
  const when = gapRun ? ` (${runDates(gapRun)})` : "";
  const short = gap !== null && gap > 0 ? `Cửa hàng có thể **thiếu hàng khoảng ${days(gap)}**${when}${loss}.` : null;
  // What the goods on the way leave uncovered later on: avoidable by ordering more.
  const later = laterRun ? ` Sau đó, nếu không đặt thêm, có thể tiếp tục thiếu hàng từ ${shortDate(laterRun.from)}.` : "";
  const noMoney = short && finding.valueAtRisk === 0 ? " Chưa đủ số liệu để ước tính doanh thu có thể bỏ lỡ." : "";

  let second = "";
  if (ordered) {
    const overdue = firstOverdue(supply!);
    const dated = firstDated(supply!);
    if (overdue) {
      // S2-06: an overdue date is not a date to plan on.
      // An order with no delivery day of its own was never promised for one: only its estimate is past.
      second = overdue.estimatedArrival
        ? ` Đơn ${overdue.poCode} chưa ghi nhận ngày giao và đã qua ngày nhận ước tính${overdue.partlyReceived ? ", chưa nhận đủ hàng" : ""}, kiểm tra lại với nhà cung cấp.`
        : ` Đơn ${overdue.poCode} đã quá ngày giao${overdue.partlyReceived ? " và chưa nhận đủ hàng" : ""}, kiểm tra lại với nhà cung cấp.`;
    } else if (supply!.state === "ORDER_PARTIAL") {
      second = short
        ? ` Hàng đang về chưa đủ đáp ứng số bán dự kiến. ${short}${noMoney}${later}`
        : laterRun
          ? ` Hàng đang về vẫn đủ bán trong thời gian gần, nhưng nếu không đặt thêm, có thể **thiếu hàng từ ${shortDate(laterRun.from)}**.`
          : " Hàng đang về vẫn đủ bán trong thời gian gần, nhưng chưa đủ cho nhu cầu dự kiến trong thời gian tiếp theo.";
    } else if (!dated) {
      second = " Chưa xác định được khi nào hàng có thể về nên chưa biết có kịp trước khi hết hàng hay không.";
    } else {
      const late = supply!.state === "ORDER_LATE" || (stockoutDate !== null && dated.arrivalDate.slice(0, 10) > stockoutDate.slice(0, 10));
      if (late) second = ` Hàng dự kiến về ngày ${shortDate(dated.arrivalDate)}, sau thời điểm hết hàng.${short ? ` ${short}${noMoney}` : ""}${later}`;
      else if (supply!.state === "ORDER_TIGHT") second = ` Hàng dự kiến về ngày ${shortDate(dated.arrivalDate)}. ${TIGHT_TEXT}`;
      else second = ` Hàng dự kiến về ngày ${shortDate(dated.arrivalDate)}.${short ? ` ${short}${noMoney}` : ""}${later}`;
    }
  } else if (stock === 0) {
    if (gap !== null && gap > 0) second = ` Nếu đặt hàng hôm nay, cửa hàng có thể phải chờ thêm **${days(gap)}**${when} mới có hàng bán${loss}.${noMoney}`;
  } else if (stock !== null) {
    const when = arrivalWhen(restockDate, restockDays);
    if (!when) second = " Chưa xác định được khi nào hàng có thể về nên chưa biết có kịp trước khi hết hàng hay không.";
    else second = short ? ` Nếu đặt hàng hôm nay, hàng dự kiến về ${when}. ${short}${noMoney}` : ` Nếu đặt hàng hôm nay, hàng dự kiến về ${when}, vẫn kịp trước khi hết hàng.`;
  }
  return second.trim() ? [first, second.trim()] : [first];
}

export type ShortageFact = { label: string; value: string };

/**
 * Layer 2 of "Tình hình tồn kho": the shortage in figures, from the day-by-day walk. The money comes in already
 * formatted (it is hidden from staff upstream). Empty when no shortage is expected.
 */
/**
 * Whether the alert's money spans more days than the shortage the forecast shows: the first run goes on to the last
 * projected day and the goods come after it, so the server counted past the forecast at the average pace.
 */
export function revenueBeyondRun(finding: Insight): boolean {
  const { supply } = finding;
  const { gapRun } = shortageRuns(supply);
  if (!gapRun || !supply?.shortage?.now.beyondHorizon || supply.shortage.now.periods.at(-1) !== gapRun) return false;
  const read = readDay(supply);
  const restock = read && supply.restockInDays != null ? addDays(read, supply.restockInDays) : null;
  return restock === null || restock > gapRun.to;
}

export function shortageFacts(finding: Insight, result: StockProjectionResult | null | undefined, money: (value: number) => string): ShortageFact[] {
  const { supply } = finding;
  const unit = unitOf(finding);
  const { gapRun, laterRun } = shortageRuns(supply);
  const facts: ShortageFact[] = [];
  if (gapRun) {
    facts.push({ label: "Bắt đầu thiếu hàng", value: shortDate(gapRun.from) });
    // A run up to the last projected day is said as at least that long, never as ending there.
    const open = Boolean(supply?.shortage?.now.beyondHorizon && supply.shortage.now.periods.at(-1) === gapRun);
    facts.push({ label: "Thời gian thiếu hàng", value: open ? `${days(runSpan(gapRun))} trong kỳ dự báo (${runDates(gapRun)})` : `${days(runSpan(gapRun))} (${runDates(gapRun)})` });
    if (gapRun.units > 0) facts.push({ label: "Số bán có thể bỏ lỡ", value: `khoảng ${qtyText(Math.round(gapRun.units * 10) / 10, unit)}${open ? " trong kỳ dự báo" : ""}` });
  }
  // The server counts the money up to the day goods come, at the average pace past the projected days: with a run up to
  // the last day and the goods after it, the money spans more days than the units above, so it is not set beside them.
  if (finding.valueAtRisk !== null && finding.valueAtRisk > 0 && !revenueBeyondRun(finding)) facts.push({ label: "Doanh thu có thể bỏ lỡ", value: money(finding.valueAtRisk) });
  if (laterRun) {
    const open = supply?.shortage?.now.beyondHorizon && supply.shortage.now.periods.at(-1) === laterRun;
    facts.push({ label: "Ngày dự kiến thiếu hàng tiếp nếu không đặt thêm", value: open ? shortDate(laterRun.from) : runDates(laterRun) });
  }
  const projection = result?.projection;
  if (facts.length && projection && result?.startDate && projection.stock.length) {
    const last = projection.stock.length - 1;
    facts.push({ label: `Tồn kho dự kiến ngày ${shortDate(addDays(result.startDate, last))}`, value: `${qtyText(Math.round(projection.stock[last] * 10) / 10, unit)} (nếu không nhập thêm)` });
  }
  return facts;
}

export type OrderBy = { kind: "date"; day: string } | { kind: "today" } | { kind: "past" };

/** §5.4: the day to order by, or that it is today or already past; null when it is not known. */
export function orderBy(supply: SupplyView): OrderBy | null {
  const date = supply.suggestion?.orderByDate?.slice(0, 10);
  if (!date) return null;
  const today = readDay(supply);
  if (today === null || date > today) return { kind: "date", day: shortDate(date) };
  return date === today ? { kind: "today" } : { kind: "past" };
}

/** Whether ordering today still leaves a gap: the suggestion's date has come and a shortage is expected. */
export const tooLate = (supply: SupplyView, by: OrderBy | null) => by !== null && by.kind !== "date" && supply.gapDays !== null && supply.gapDays > 0;

/** The one line a card gives about what to do, after the chip that names the state; null when nothing is left to do. */
export function cardTodo(supply: SupplyView | null, unit = "cái"): string | null {
  if (!supply || supply.state === "COVERED") return null;
  const suggestion = supply.suggestion && supply.suggestion.qty > 0 ? supply.suggestion : null;
  const by = orderBy(supply);
  const when = by === null ? "" : by.kind === "date" ? ` · chậm nhất ${by.day}` : " · ngay hôm nay";
  switch (supply.state) {
    case "NEEDS_ORDER":
      return suggestion ? `Nên đặt **${qtyText(suggestion.qty, unit)}**${when}` : "Chưa đủ số liệu để gợi ý số lượng";
    case "ORDER_PARTIAL":
      return suggestion ? `Nên đặt thêm **${qtyText(suggestion.qty, unit)}**${when}` : "Chưa đủ số liệu để gợi ý lượng bổ sung";
    case "ORDER_LATE":
    {
      // The order the step is about, as the opening reads it: never simply the first to land.
      const action = openingAction(supply);
      if (!action) return "Liên hệ nhà cung cấp để kiểm tra ngày giao của các đơn đang chờ";
      return action.kind === "expedite" ? `Liên hệ nhà cung cấp để đơn ${action.poCode} giao sớm hơn` : `Xác nhận ${action.kind === "confirm" ? "" : "lại "}ngày giao của đơn ${action.poCode}`;
    }
    case "ORDER_TIGHT":
      return "Theo dõi kế hoạch nhập đợt tiếp theo";
  }
}

/** K3 "Nên làm gì?", tier 1: the action first, then what is missing to act on it. */
const NO_CHECK_REASON = "Chưa có đủ số liệu để đánh giá độ chính xác của dự báo.";

/**
 * Whether the suggested quantity should carry a caution: a forecast that missed, or one with a doubt of its own (sales that
 * swing, a new product, too few units checked). A check that is only short, or not run yet, is no reason to doubt the quantity.
 */
export function doubtsQuantity(trust: RateTrust): boolean {
  if (trust.tone === "good") return false;
  if (trust.basis !== "FORECAST" || trust.label === TRUST_LABELS.OFF) return true;
  return trust.reasons.some((reason: string) => reason !== NO_CHECK_REASON && !reason.startsWith(SHORT_CHECK_REASON));
}

export function actionStory(supply: SupplyView | null, unit = "cái"): string {
  if (!supply) return "Chưa đủ thông tin để gợi ý nhập hàng. Hãy kiểm tra tồn kho và các đơn nhập đang chờ nhận.";
  const q = (value: number) => qtyText(value, unit);
  const suggestion = supply.suggestion && supply.suggestion.qty > 0 ? supply.suggestion : null;
  const by = orderBy(supply);
  const late = tooLate(supply, by);

  /** A-NEEDS / A-PARTIAL with the variants for a missing supplier, price or lead time; "more" says "đặt thêm". */
  const orderLine = (more: boolean): string => {
    const s = suggestion!;
    const verb = `${more ? "đặt thêm" : "đặt"}${late || sellableNow(supply) === 0 ? " ngay" : ""}`;
    // A cost of null means it is not shown to this person; 0 means the price is not set.
    const cost = s.amount !== null && s.amount > 0 ? `, chi phí dự kiến ${dong(s.amount)}` : "";
    const when = (why: boolean) => late || by === null ? ""
      : ` Đặt ${by.kind === "date" ? `**chậm nhất ngày ${by.day}**` : "**ngay hôm nay**"}${why ? " để hạn chế nguy cơ hết hàng" : ""}.`;
    let line: string;
    if (!s.supplierName) line = `Nên **${verb} ${q(s.qty)}**.${when(false)} Hãy chọn nhà cung cấp có thể giao trước ngày hết hàng.`;
    else if (sellableNow(supply) === 0 && !more) line = `Nên **${verb} ${q(s.qty)}** và ưu tiên nhà cung cấp có thể giao sớm nhất.`;
    else line = `Nên **${verb} ${q(s.qty)}** từ ${s.supplierName}${cost}.${when(!more)}`;
    if (late) line += " Hỏi nhà cung cấp xem có thể giao sớm hơn không.";
    if (s.amount === 0) line += " Chưa có giá nhập để tính chi phí.";
    if (s.leadTimeDays === null) line += " Hãy xác nhận thời gian giao với nhà cung cấp trước khi đặt.";
    return line;
  };

  switch (supply.state) {
    case "COVERED":
      return `**Chưa cần nhập thêm hàng** ${coverSpan(supply)}.`;
    case "NEEDS_ORDER":
      return suggestion
        ? orderLine(false)
        : "Nên nhập hàng, nhưng chưa đủ số liệu để gợi ý số lượng. Hãy kiểm tra số bán gần đây trước khi đặt.";
    case "ORDER_PARTIAL":
      return suggestion
        ? orderLine(true)
        : "Nên nhập thêm hàng, nhưng chưa đủ số liệu để xác định cần bổ sung bao nhiêu.";
    case "ORDER_LATE": {
      // The order the step is about, as the opening reads it: never simply the first to land.
      const action = openingAction(supply);
      const first = !action ? "Nên **liên hệ nhà cung cấp để kiểm tra ngày giao** của các đơn đang chờ."
        : action.kind === "expedite" ? `Nên **liên hệ nhà cung cấp để đơn ${action.poCode} được giao sớm hơn**.`
          : `Nên **liên hệ nhà cung cấp để xác nhận ${action.kind === "confirm" ? "" : "lại "}ngày giao** của đơn ${action.poCode}.`;
      // With another supplier for the product, buying the gap elsewhere is a real option (A-LATE-02, cheap form).
      const elsewhere = supply.supplierCount != null && supply.supplierCount >= 2 ? " Nếu không thể, có thể chọn nhà cung cấp khác ở trang Nhập hàng." : "";
      if (!suggestion) return `${first}${elsewhere}`;
      // Late and short at once: both actions, so neither is lost.
      const more = orderLine(true);
      return `${first}${elsewhere} Ngoài ra, ${more.charAt(0).toLowerCase()}${more.slice(1)}`;
    }
    case "ORDER_TIGHT":
      return "Nên **theo dõi kế hoạch nhập đợt tiếp theo**.";
  }
}

/** The forecast's trust as the alert tab shows it (R-2), and the same level for the forecast tab. */
export type RateTrust = { tone: EvidenceTone; label: string; reasons: string[]; basis: "FORECAST" | "AVERAGE" | "STALE" | "NONE" | "LOADING" };

/**
 * How far the sales pace can be trusted (R2-01…R2-07) and, in plain words, why it is not better (R2-L01…L07), the most
 * important reason first. A plain method is not marked as weak by itself; it is said to follow the recent sales.
 */
/** A forecast whose checked weeks were off by this share of what sold or more is not called reliable. */
export const LARGE_ERROR = 0.5;
export const LARGE_ERROR_REASON = "Các tuần gần đây dự báo còn lệch nhiều so với số bán thực tế";
/** Fewer units than this sold over the checked weeks and their error says nothing either way. */
export const FEW_CHECKED_UNITS = 10;
export const FEW_CHECKED_REASON = "Số bán trong các tuần kiểm chứng còn quá ít để đánh giá độ chính xác.";
/** An error counts as large only this many times above what chance alone gives at the product's weekly sales. */
const CHANCE_MARGIN = 1.5;

/**
 * The error a forecast that knew the true weekly mean would still make, from chance alone: for sales drawn at random
 * around `perWeek` units a week, the average miss is about √(2 / (π · perWeek)) of what sold. Real sales swing more, so
 * this is the least error to expect, never the most.
 */
export const chanceError = (perWeek: number) => Math.sqrt(2 / (Math.PI * perWeek));

/**
 * What the check says about the forecast: too few units to judge, an error clearly beyond what the product's own weekly
 * sales swing by, or nothing to say. Without the weeks (only a WAPE) the error alone is read, as before.
 */
export function checkVerdict(check: Pick<CheckMetrics, "wape" | "weeks" | "soldPerWeek"> | null): "FEW_UNITS" | "LARGE" | null {
  if (!check || check.wape === null) return null;
  if (check.soldPerWeek !== null) {
    if (check.soldPerWeek * check.weeks < FEW_CHECKED_UNITS) return "FEW_UNITS";
    if (check.wape < CHANCE_MARGIN * chanceError(check.soldPerWeek)) return null;
  }
  return check.wape >= LARGE_ERROR ? "LARGE" : null;
}

/**
 * `check`: what the forecast tab's check found; left out, the method in use re-run on the product's past weeks gives it,
 * so the alert tab and the forecast tab say the same.
 */
export function forecastTrust(detail: ForecastDetail | null, metrics: Record<string, unknown> = {}, loading = false, check?: CheckMetrics | null): RateTrust {
  if (loading) return { tone: "limited", label: "Đang kiểm tra", reasons: [], basis: "LOADING" };
  const reasons: string[] = [];
  const bias = metrics.possibleStockoutBias === true ? "Mặt hàng từng hết hàng nên nhu cầu thực tế có thể cao hơn số bán ghi nhận." : null;
  if (detail?.status !== "OK") {
    if (bias) reasons.push(bias);
    return { tone: "missing", label: "Chưa có dự báo", reasons, basis: "NONE" };
  }
  if (detail.stale) {
    reasons.push("Dự báo chưa được cập nhật gần đây.");
    if (bias) reasons.push(bias);
    return { tone: "limited", label: "Chưa cập nhật", reasons, basis: "STALE" };
  }
  const selection = detail.forecast.details?.selectionReason;
  const average = (selection !== undefined && selection !== "MODEL") || detail.forecast.model === "MEAN_28";
  if (selection === "LOW_VOLUME") reasons.push(LOW_VOLUME_REASON);
  else if (average) reasons.push("Hệ thống đang tính theo mức bán trung bình gần đây.");
  const history = demandSummary(detail.history, null);
  if (history.days > 0 && history.days < HISTORY_DAYS) reasons.push(`Mặt hàng mới có số liệu bán của ${days(history.days)}.`);
  const level = detail.forecast.confidence;
  if (level === "LOW") reasons.push("Số bán gần đây tăng giảm thất thường.");
  const checked = check !== undefined ? check : replayMetrics(detail, 2);
  const verdict = checkVerdict(checked);
  if (verdict === "FEW_UNITS") reasons.push(FEW_CHECKED_REASON);
  else if (verdict === "LARGE") reasons.push(`${LARGE_ERROR_REASON} (khoảng ${Math.round(checked!.wape! * 100)}%).`);
  // Too few units to judge the error are too few to judge its lean too.
  const leaning = verdict === "FEW_UNITS" ? null : leanVerdict(checked);
  if (leaning) reasons.push(leaning);
  const weeks = checked && checked.wape !== null ? checked.weeks : 0;
  if (weeks >= MIN_CHECK_WEEKS && weeks < FULL_CHECK_WEEKS) reasons.push(`${SHORT_CHECK_REASON} ${weeks} tuần.`);
  if (bias) reasons.push(bias);
  if (average) return { tone: "limited", label: "Theo số bán gần đây", reasons, basis: "AVERAGE" };
  // The check decides the label, the most serious state first.
  if (level === null || weeks < MIN_CHECK_WEEKS || verdict === "FEW_UNITS") {
    const why = level === null || weeks < MIN_CHECK_WEEKS ? [NO_CHECK_REASON] : [];
    return { tone: "limited", label: TRUST_LABELS.FEW, reasons: [...why, ...reasons], basis: "FORECAST" };
  }
  if (verdict === "LARGE" || leaning) return { tone: "limited", label: TRUST_LABELS.OFF, reasons, basis: "FORECAST" };
  if (reasons.length) return { tone: "limited", label: TRUST_LABELS.WATCH, reasons, basis: "FORECAST" };
  return { tone: "good", label: TRUST_LABELS.GOOD, reasons, basis: "FORECAST" };
}

/**
 * The four states of a checked forecast: too little to check, a clear miss, a short or held-back check, and none of these.
 * The last says only that no warning applies, not that the forecast is accurate.
 */
export const TRUST_LABELS = { FEW: "Chưa đủ dữ liệu kiểm chứng", OFF: "Cần lưu ý sai lệch", WATCH: "Cần theo dõi thêm", GOOD: "Chưa có cảnh báo sai lệch" } as const;
/** Fewer checked weeks than this and nothing is said of the check. */
export const MIN_CHECK_WEEKS = 2;
/** The weeks the check re-runs each product on (abc-ml backtest); fewer and the result is only a hint. */
export const FULL_CHECK_WEEKS = 6;
export const SHORT_CHECK_REASON = "Mới kiểm tra trên";
/** A lean this large, on the same side in this share of the weeks or more, is a miss to point out. */
export const LEAN_LARGE = 0.2;
const LEAN_WEEKS = 0.75;

/** The forecasts ran clearly above or below what sold, week after week: said with the weeks and the total share; null otherwise. */
export function leanVerdict(check: Pick<CheckMetrics, "weeks" | "biasShare" | "sameSide"> | null): string | null {
  if (!check || check.biasShare === null || check.sameSide == null || check.weeks < MIN_CHECK_WEEKS) return null;
  if (Math.abs(check.biasShare) < LEAN_LARGE || check.sameSide < LEAN_WEEKS * check.weeks) return null;
  return `Dự báo ${check.biasShare > 0 ? "cao" : "thấp"} hơn số bán thực tế ở ${check.sameSide}/${check.weeks} tuần đã kiểm tra (tổng cộng khoảng ${Math.round(Math.abs(check.biasShare) * 100)}%).`;
}

/** Whether a reason is the lean of leanVerdict, which the quality block says in its own line already. */
export const isLeanReason = (reason: string) => /^Dự báo (cao|thấp) hơn số bán thực tế ở \d+\/\d+ tuần/.test(reason);

/** What a label of the pace says: how far to trust the forecast, that the data is not fresh, how the pace is counted, or that there is none. */
export type RateTrustKind = "quality" | "status" | "method" | "none";
/** The colour of a quality label: no warning (plain), worth watching, a clear miss, or not judged (yet, gray). */
export type QualityTone = "clear" | "watch" | "off" | "neutral";
const QUALITY_TONES: Record<string, QualityTone> = { [TRUST_LABELS.GOOD]: "clear", [TRUST_LABELS.WATCH]: "watch", [TRUST_LABELS.OFF]: "off" };
/** The colour of a label; gray for any other (not checked enough, loading, no forecast). */
export const qualityTone = (label: string | null): QualityTone => (label && QUALITY_TONES[label]) || "neutral";
/** The reason a pace counted from the recent average gives; said as the method under the figure instead. */
/** Why a slow seller is hard to forecast: the reason its 28-day mean is used, already said by block 2 beside the method. */
export const LOW_VOLUME_REASON = "Mặt hàng không bán đều mỗi ngày nên khó dự báo chính xác.";
export const AVERAGE_REASON = "Hệ thống đang tính theo mức bán trung bình gần đây.";

/**
 * The label the pace of sales carries wherever it is shown, with its one reason to say beside it (`note`) and the rest
 * (`others`). The label comes from forecastTrust; only a pace with no forecast behind it is labelled apart. `kind` tells
 * the three natures apart so they are not shown on one scale: the quality of the forecast, the state of the data, the method.
 */
export function rateTrust(finding: Insight, detail: ForecastDetail | null, loading = false): {
  trust: { label: string; tone: EvidenceTone }; note: string | null; others: string[]; kind: RateTrustKind; quality: QualityTone;
} {
  const rate = salesPace(finding);
  const trust = forecastTrust(detail, finding.metrics, loading);
  const known = rate !== null && rate > 0;
  const label = trust.basis === "LOADING" ? trust : !known ? { label: "Chưa có dự báo", tone: "missing" as const }
    : trust.basis === "NONE" ? { label: "Chưa cập nhật", tone: "limited" as const } : trust;
  // One reason at most beside the label; an old forecast is already said by its label.
  const note = trust.basis === "STALE" ? null : trust.reasons[0] ?? null;
  const kind: RateTrustKind = trust.basis === "LOADING" || trust.basis === "FORECAST" ? (known || trust.basis === "LOADING" ? "quality" : "none")
    : !known ? "none" : trust.basis === "AVERAGE" ? "method" : "status";
  return {
    trust: { label: label.label, tone: label.tone }, note, others: trust.reasons.filter((reason) => reason !== note), kind,
    quality: QUALITY_TONES[label.label] ?? "neutral",
  };
}

/** K2's three lines (R-1 stock, R-2 pace of sales, R-3 goods to come), each with its own status label. */
export function reasonLines(finding: Insight, detail: ForecastDetail | null, loading = false): ReasonLine[] {
  const { supply, sellable: stock, rate, restockDays, restockDate, unit } = stockFacts(finding);
  const q = (value: number) => qtyText(value, unit);
  const lines: ReasonLine[] = [];

  // R-1 (the goods at their handling mark are already said under the opening figures, not again here): live stock when it could be read now, otherwise what the last analysis saw.
  if (stock === null) lines.push({ key: "stock", icon: "stock", text: "Chưa xác định được số hàng có thể bán.", trust: { label: "Chưa có dữ liệu", tone: "missing" } });
  else if (!supply) lines.push({ key: "stock", icon: "stock", text: `Theo lần cập nhật gần nhất, còn **${q(stock)}** có thể bán.`, trust: { label: "Có thể đã thay đổi", tone: "limited" } });
  else lines.push({ key: "stock", icon: "stock", text: `${stock === 0 ? "Hiện **không còn hàng** để bán." : `Hiện còn **${q(stock)}** có thể bán.`}`, trust: { label: "Đã cập nhật", tone: "good" } });

  // R-2
  const trust = forecastTrust(detail, finding.metrics, loading);
  const known = rate !== null && rate > 0;
  const rateText = trust.basis === "LOADING" ? "Đang phân tích số liệu bán hàng."
    : !known ? "Chưa đủ số liệu để biết mỗi ngày có thể bán bao nhiêu."
      : trust.basis === "STALE" ? `Theo dự báo gần nhất, mỗi ngày có thể bán khoảng **${q(rate!)}**.`
        : trust.basis === "AVERAGE" || (trust.basis === "NONE" && finding.metrics.model === "MEAN_28") ? `Gần đây bán trung bình khoảng **${q(rate!)} mỗi ngày**.`
          // The forecast could not be read now, but the alert kept the pace its analysis used.
          : trust.basis === "NONE" ? `Theo lần phân tích gần nhất, mỗi ngày có thể bán khoảng **${q(rate!)}**.`
            : `Dự kiến bán trung bình **${q(rate!)}/ngày** trong thời gian tới.`;
  const shown = rateTrust(finding, detail, loading);
  lines.push({ key: "rate", icon: "rate", text: rateText, trust: shown.trust, note: shown.note });

  // R-3
  if (!supply) lines.push({ key: "incoming", icon: "incoming", text: "Chưa xác định được số hàng đang về.", trust: { label: "Chưa có dữ liệu", tone: "missing" } });
  else if (supply.onOrder > 0) {
    const overdue = firstOverdue(supply);
    const dated = firstDated(supply);
    if (overdue) {
      const received = overdue.receivedQty ?? (overdue.partlyReceived ? 1 : null);
      lines.push(overdue.estimatedArrival
        ? { key: "incoming", icon: "incoming", text: `Đơn ${overdue.poCode} chưa ghi nhận ngày giao; ngày nhận ước tính ${shortDate(overdue.arrivalDate)} đã qua.`, trust: { label: "Chưa có lịch giao", tone: "limited" } }
        : {
          key: "incoming", icon: "incoming",
          // Nothing in yet is not "not all in"; without the line's progress, only what is left is said.
          text: received === null ? `Đơn ${overdue.poCode} đã quá ngày giao, còn ${q(overdue.qty)} chưa nhận.`
            : received > 0 ? `Đơn ${overdue.poCode} đã quá ngày giao, chưa nhận đủ hàng.` : `Đơn ${overdue.poCode} đã quá ngày giao, chưa nhận được hàng.`,
          trust: { label: "Quá ngày giao", tone: "limited" },
        });
    } else if (!dated) {
      lines.push({ key: "incoming", icon: "incoming", text: `Đã đặt **${q(supply.onOrder)}** còn chờ nhận, nhưng chưa có ngày giao hàng dự kiến.`, trust: { label: "Chưa có lịch giao", tone: "limited" } });
    } else {
      lines.push({
        key: "incoming", icon: "incoming",
        text: supply.incoming.length > 1
          ? `Có tổng cộng **${q(supply.onOrder)}** đang về. Đợt gần nhất dự kiến nhận ngày ${shortDate(dated.arrivalDate)}.`
          : `Có **${q(supply.onOrder)}** đang về, dự kiến nhận ngày ${shortDate(dated.arrivalDate)}.`,
        trust: { label: "Đã đặt", tone: "good" },
      });
    }
  } else {
    const when = arrivalWhen(restockDate, restockDays);
    lines.push(when
      ? { key: "incoming", icon: "incoming", text: `Chưa có hàng đang về. Nếu đặt hôm nay, dự kiến hàng về ${when}.`, trust: { label: "Ước tính", tone: "limited" } }
      : { key: "incoming", icon: "incoming", text: "Chưa có hàng đang về và chưa rõ thời gian giao hàng.", trust: { label: "Chưa xác định", tone: "missing" } });
  }
  return lines;
}

