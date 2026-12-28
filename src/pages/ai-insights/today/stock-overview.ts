import type { Insight, SupplyView } from "@/api/ai-insights";
import { shortDate } from "./describe-finding";
import { orderRounding } from "./quantity-breakdown";
import { TIGHT_TEXT, actionStory, assumedLanding, firstDated, firstOverdue, orderBy, qtyText, markSentence, reasonLines, runDates, sellableNow, stockFacts, tooLate } from "./stock-summary";

/**
 * The opening of a stock alert (tab 1, part 1 of the layering in `abc-backend/tmp/ABC_Tab1_Canh_bao_va_xu_ly_Phan_tang_UI_Phan_1.md`):
 * the two figures to catch first, one line on the goods on the way and the shortage, the action, and the titles of the
 * rows that lead to the next layer. Every value comes from the same facts the other blocks read.
 */

const days = (value: number) => `${Math.round(value).toLocaleString("vi-VN")} ngày`;
const capital = (text: string) => text.charAt(0).toLocaleUpperCase("vi-VN") + text.slice(1);

export type OverviewFigure = { label: string; value: string; note: string | null };

/** "Tồn kho có thể bán" and, beside it, the day the stock is expected to sell out (or that it is enough, or already out). */
export function overviewFigures(finding: Insight): [OverviewFigure, OverviewFigure] {
  const { supply, stock, sellable, unit } = stockFacts(finding);
  const q = (value: number) => qtyText(value, unit);
  // Read live it is what can be sold now, the figure the day of running out and the order are worked from; the goods at
  // their handling mark are said in one line under it (`overviewMarkLine`). Otherwise it is the last analysis' figure.
  const now: OverviewFigure = !supply
    ? { label: "Tồn kho theo lần cập nhật gần nhất", value: stock === null ? "Chưa xác định" : q(stock), note: stock === null ? null : "Số lượng tồn kho có thể đã thay đổi." }
    : { label: "Tồn kho có thể bán", value: q(sellable ?? 0), note: null };

  if (supply?.state === "COVERED") {
    // When the orders on the way are part of what covers it, the owner must not read it as the stock alone.
    const withOrders = supply.coveredBy === "ORDER" && supply.onOrder > 0;
    return [now, {
      label: "Dự kiến đủ bán",
      value: supply.coverDays ? `Trong ${days(supply.coverDays)} tới` : "Trong thời gian tới",
      note: withOrders ? `Đã tính cả ${q(supply.onOrder)} dự kiến nhận` : null,
    }];
  }
  if (stock === 0) return [now, { label: "Tình trạng", value: "Đã hết hàng", note: null }];
  // Goods still on the shelf, none of which may be sold any more.
  if (sellable === 0) return [now, { label: "Tình trạng", value: "Không còn hàng có thể bán", note: null }];
  return [now, stockoutFigure(finding)];
}

/**
 * The day the stock is expected to run out, said by what it counts. The stock-out day of the walk counts the orders that
 * land before it: with goods on the way it is the day the shop runs out unless more is ordered. The days of cover of an
 * older read count the stock alone: then only the days are said, since the date sent beside them comes from the walk.
 */
export function stockoutFigure(finding: Insight): OverviewFigure {
  const { supply, stock, rate, out, outCountsOrders, stockoutDate } = stockFacts(finding);
  if (stock === null || rate === null || rate <= 0 || out === null) {
    return { label: "Dự kiến hết hàng", value: "Chưa xác định", note: "Chưa đủ số liệu để dự kiến ngày hết hàng" };
  }
  const ordered = (supply?.onOrder ?? 0) > 0;
  // Days of cover count the stock alone at the recent average: only the days, never the walk's date beside them.
  if (!outCountsOrders) {
    return ordered
      ? { label: "Dự kiến bán hết hàng hiện có", value: out === 0 ? "Hôm nay" : `Sau ${days(out)}`, note: "Chưa tính hàng đang về" }
      : { label: "Dự kiến hết hàng", value: out === 0 ? "Hôm nay" : `Sau ${days(out)}`, note: "Theo mức bán gần đây, nếu không nhập thêm" };
  }
  const condition = ordered ? "nếu không đặt thêm · Đã tính hàng đang về" : "nếu không nhập thêm";
  return {
    label: "Dự kiến hết hàng",
    value: stockoutDate ? shortDate(stockoutDate) : out === 0 ? "Hôm nay" : `Sau ${days(out)}`,
    note: stockoutDate && out > 0 ? `Sau ${days(out)}, ${condition}` : capital(condition),
  };
}

/** Under the figures: the goods already at their handling mark and those expected to reach it unsold; null for none. */
export function overviewMarkLine(finding: Insight): string | null {
  const { supply, unit } = stockFacts(finding);
  return supply ? markSentence(supply, unit) : null;
}

/** The red box of the opening: the risk in a few words, then, when it rests on an assumption, what it assumes. */
export type OverviewWarning = { title: string; lines: string[] };

/**
 * The shortage that rests on a day only assumed for the goods on the way: what is so now, why the day is not sure, and the
 * shortage if the goods come on the day the projection counts them, never as if that day were promised.
 */
function assumedWarning(empty: boolean, landing: NonNullable<ReturnType<typeof assumedLanding>>, gapRun: ReturnType<typeof stockFacts>["gapRun"]): OverviewWarning {
  const [only] = landing.orders;
  const cause = landing.orders.length > 1 ? "Các đơn đang chờ chưa có ngày nhận chắc chắn."
    : only.overdue && !only.estimatedArrival ? "Đơn đang chờ đã quá ngày giao và chưa xác nhận ngày nhận mới."
      : only.overdue ? "Đơn đang chờ chưa có ngày giao và đã qua ngày nhận ước tính."
        : "Đơn đang chờ chưa có ngày giao; ngày nhận đang được ước tính.";
  const day = shortDate(landing.day);
  const assumption = landing.orders.length > 1 ? `Nếu hàng về ngày ${day} theo lịch nhận hàng hệ thống tạm tính` : `Nếu hàng về ngày ${day} như hệ thống tạm tính`;
  const outcome = gapRun
    ? `${assumption}, cửa hàng có thể thiếu hàng ${gapRun.from === gapRun.to ? `trong ngày ${shortDate(gapRun.from)}` : `từ ${shortDate(gapRun.from)} đến ${shortDate(gapRun.to)}`}. Nếu hàng về muộn hơn, thời gian thiếu hàng có thể kéo dài.`
    : `Hệ thống tạm tính hàng về ngày ${day}, nhưng chưa đủ căn cứ để xác định thời gian thiếu hàng.`;
  return { title: empty ? "Hiện không còn hàng có thể bán" : "Có nguy cơ thiếu hàng trước khi nhận hàng", lines: [cause, outcome] };
}

/** The shortage to flag (null when none), then the goods on the way and what they leave uncovered. */
export function overviewLines(finding: Insight): { warning: OverviewWarning | null; lines: string[] } {
  const { supply, gap, gapRun, laterRun, sellable } = stockFacts(finding);
  const short = gap !== null && gap > 0;
  const landing = supply && supply.onOrder > 0 ? assumedLanding(supply) : null;
  if (supply && landing && (short || sellable === 0)) {
    // The box says why the day is not sure; what the goods on the way leave uncovered later follows as before.
    return {
      warning: assumedWarning(sellable === 0, landing, gapRun),
      lines: laterRun ? [`Sau đó, nếu không đặt thêm, có thể tiếp tục thiếu hàng từ ${shortDate(laterRun.from)}.`] : [],
    };
  }
  const warning: OverviewWarning | null = short ? { title: `Có thể thiếu hàng khoảng ${days(gap!)}${gapRun ? ` (${runDates(gapRun)})` : ""}.`, lines: [] } : null;
  if (!supply) return { warning, lines: ["Chưa xác định được số hàng đang về."] };
  if (supply.onOrder <= 0) return { warning, lines: ["Chưa có hàng đang về."] };

  const lines: string[] = [];
  const dated = firstDated(supply);
  if (supply.state === "ORDER_LATE" && !firstOverdue(supply) && dated) lines.push(`Hàng đang về dự kiến nhận ngày ${shortDate(dated.arrivalDate)}, sau thời điểm hết hàng.`);
  else lines.push(reasonLines(finding, null).find((line) => line.key === "incoming")!.text);

  if (supply.state === "ORDER_TIGHT") lines.push(TIGHT_TEXT);
  else if (laterRun) lines.push(warning ? `Sau đó, nếu không đặt thêm, có thể tiếp tục thiếu hàng từ ${shortDate(laterRun.from)}.` : `Nếu không đặt thêm, có thể **thiếu hàng từ ${shortDate(laterRun.from)}**.`);
  else if (supply.state === "ORDER_PARTIAL" && !warning) lines.push("Hàng đang về vẫn đủ bán trong thời gian gần, nhưng chưa đủ cho nhu cầu dự kiến trong thời gian tiếp theo.");
  return { warning, lines };
}

type Suggestion = NonNullable<SupplyView["suggestion"]>;

/** The order rule that raised the quantity, in the words of "Vì sao đề xuất nhập X?"; null when none did or that cannot be told. */
export function orderTermsNote(suggestion: Suggestion, unit = "cái"): string | null {
  const rawNeed = suggestion.calculation?.rawNeed;
  if (typeof rawNeed !== "number" || !Number.isFinite(rawNeed)) return null;
  const rounding = orderRounding(rawNeed, suggestion.qty, suggestion.minOrderQty, suggestion.orderMultiple, unit);
  return rounding.kind === "steps" && rounding.byRules ? rounding.reason : null;
}

/** The action card: a quantity to order with its facts, or the sentence of what to do instead. */
export type OrderPart = { qty: string; by: string | null; supplier: string | null; cost: number | null; notes: string[] };
export type ActionCard =
  | ({ kind: "order"; title: string } & OrderPart)
  /** "more": an order past its day that falls short as well; the quantity to order besides is said after what to do about it. */
  | { kind: "story"; title: string; story: string; more: OrderPart | null };

function orderPart(supply: SupplyView, suggestion: Suggestion, unit: string, more: boolean, options: { lowConfidence?: boolean }): OrderPart {
  const by = orderBy(supply);
  const late = tooLate(supply, by);
  const empty = sellableNow(supply) === 0;
  const when = late || (by === null ? empty : by.kind !== "date") ? "Đặt ngay hôm nay." : by?.kind === "date" ? `Đặt chậm nhất ngày ${by.day}.` : null;
  const notes: string[] = [];
  const terms = orderTermsNote(suggestion, unit);
  if (terms) notes.push(terms);
  if (!suggestion.supplierName) notes.push("Hãy chọn nhà cung cấp có thể giao trước ngày hết hàng.");
  else if (empty && !more) notes.push("Ưu tiên nhà cung cấp có thể giao sớm nhất.");
  if (late) notes.push("Hỏi nhà cung cấp xem có thể giao sớm hơn không.");
  if (suggestion.amount === 0) notes.push("Chưa có giá nhập để tính chi phí.");
  if (suggestion.leadTimeDays === null) notes.push("Hãy xác nhận thời gian giao với nhà cung cấp trước khi đặt.");
  if (options.lowConfidence) notes.push("Số lượng gợi ý dựa trên dự báo còn hạn chế. Nên kiểm tra lại nhu cầu thực tế trước khi nhập.");
  return {
    qty: more ? `Nhập thêm ${qtyText(suggestion.qty, unit)}` : qtyText(suggestion.qty, unit),
    by: when, supplier: suggestion.supplierName,
    // A cost of null is not shown to this person; 0 means the price is not set (said in a note).
    cost: suggestion.amount !== null && suggestion.amount > 0 ? suggestion.amount : null,
    notes,
  };
}

export function actionCard(supply: SupplyView | null, unit = "cái", options: { lowConfidence?: boolean } = {}): ActionCard {
  const suggestion = supply?.suggestion && supply.suggestion.qty > 0 ? supply.suggestion : null;
  const ordering = supply?.state === "NEEDS_ORDER" || supply?.state === "ORDER_PARTIAL";
  // An order past its day comes first; the quantity to order besides follows it, in figures, never in its place.
  if (supply && suggestion && supply.state === "ORDER_LATE") {
    const part = orderPart(supply, suggestion, unit, true, options);
    return { kind: "story", title: "Việc cần làm", story: actionStory({ ...supply, suggestion: null }, unit, options), more: { ...part, qty: qtyText(suggestion.qty, unit) } };
  }
  if (!supply || !suggestion || !ordering) {
    const title = !supply || ordering ? "Đề xuất nhập hàng" : "Việc cần làm";
    return { kind: "story", title, story: actionStory(supply, unit, options), more: null };
  }
  return { kind: "order", title: "Đề xuất nhập hàng", ...orderPart(supply, suggestion, unit, supply.state === "ORDER_PARTIAL", options) };
}

/** The first row leading on: its question follows where the product stands. */
export function whyRow(supply: SupplyView | null): { title: string; description: string } {
  switch (supply?.state) {
    case "ORDER_PARTIAL": return { title: "Vì sao cần nhập thêm?", description: "Xem căn cứ dự kiến hết hàng" };
    case "COVERED": return { title: "Vì sao chưa cần nhập thêm?", description: "Xem nhu cầu bán và lượng hàng dự kiến có" };
    case "ORDER_LATE": return { title: "Vì sao có nguy cơ thiếu hàng?", description: "Xem căn cứ dự kiến hết hàng" };
    case "ORDER_TIGHT": return { title: "Vì sao cần theo dõi kế hoạch nhập hàng?", description: "Xem căn cứ dự kiến hết hàng" };
    default: return { title: "Vì sao cần nhập hàng?", description: "Xem căn cứ dự kiến hết hàng" };
  }
}

const num = (record: Record<string, unknown> | undefined, key: string) => {
  const value = record?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

const LEAD_SOURCE_LABELS: Record<string, string> = {
  SUPPLIER: "Theo thông tin nhà cung cấp",
  HISTORY: "Theo các lần nhập hàng trước",
  VARIANT: "Theo thông tin mặt hàng",
  DEFAULT: "Theo giá trị mặc định của hệ thống",
};

/** Where the delivery time comes from, in a few words; null when it is not known. */
export function leadSourceOf(finding: Insight): string | null {
  const source = finding.supply?.suggestion?.calculation?.leadTimeSource ?? finding.metrics.leadTimeSource;
  return typeof source === "string" ? LEAD_SOURCE_LABELS[source] ?? null : null;
}

/** The delivery time the alert counts with: the supplier's for the suggestion, otherwise the one the analysis used. */
export function leadTimeOf(finding: Insight): number | null {
  const suggestion = finding.supply?.suggestion;
  return suggestion?.leadTimeDays ?? num(suggestion?.calculation, "leadTimeDays") ?? num(finding.metrics, "leadTimeDays");
}
