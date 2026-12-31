import type { Insight, SupplyView } from "@/api/ai-insights";
import { shortDate } from "./describe-finding";
import { orderRounding } from "./quantity-breakdown";
import { qtyText, markSentence, runDates, stockFacts } from "./stock-summary";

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

/** The red box of the opening: the risk in a few words, then what it rests on. */
export type OverviewWarning = { title: string; lines: string[] };

/**
 * Without a live read (the supply could not be read now): the shortage the last analysis saw, and that the goods on the
 * way are not known. With a live read the opening is the decision's (`order-decision.ts`).
 */
export function overviewLines(finding: Insight): { warning: OverviewWarning | null; lines: string[] } {
  const { gap, gapRun } = stockFacts(finding);
  const warning: OverviewWarning | null = gap !== null && gap > 0 ? { title: `Có thể thiếu hàng khoảng ${days(gap)}${gapRun ? ` (${runDates(gapRun)})` : ""}.`, lines: [] } : null;
  return { warning, lines: ["Chưa xác định được số hàng đang về."] };
}

type Suggestion = NonNullable<SupplyView["suggestion"]>;

/** The order rule that raised the quantity, in the words of "Vì sao đề xuất nhập X?"; null when none did or that cannot be told. */
export function orderTermsNote(suggestion: Suggestion, unit = "cái"): string | null {
  const rawNeed = suggestion.calculation?.rawNeed;
  if (typeof rawNeed !== "number" || !Number.isFinite(rawNeed)) return null;
  const rounding = orderRounding(rawNeed, suggestion.qty, suggestion.minOrderQty, suggestion.orderMultiple, unit);
  if (rounding.kind !== "steps" || !rounding.byRules || !rounding.reason) return null;
  // Whether the minimum is the supplier's or the product's own is not known here: it is the terms of ordering, never "the
  // supplier's". The multiple keeps its sentence (round 2).
  const min = suggestion.minOrderQty ?? 1;
  const step = suggestion.orderMultiple ?? 1;
  const minimum = `Mức đặt tối thiểu theo quy cách nhập hàng: ${qtyText(min, unit)}`;
  if (rounding.reason.startsWith("Đặt tối thiểu")) return `${minimum}; số lượng đặt theo bội số ${qtyText(step, unit)}.`;
  if (rounding.reason.startsWith("Số lượng đặt tối thiểu")) return `${minimum}.`;
  return rounding.reason;
}

/** The first row leading on: its question follows where the product stands. */
export function whyRow(supply: SupplyView | null): { title: string; description: string } {
  switch (supply?.state) {
    case "ORDER_PARTIAL": return { title: "Vì sao cần nhập thêm?", description: "Căn cứ về thời điểm nhập và nguy cơ thiếu hàng" };
    case "COVERED": return { title: "Vì sao chưa cần nhập thêm?", description: "Xem nhu cầu bán và lượng hàng dự kiến có" };
    case "ORDER_LATE": return { title: "Vì sao có nguy cơ thiếu hàng?", description: "Căn cứ về nguy cơ thiếu hàng" };
    case "ORDER_TIGHT": return { title: "Vì sao cần theo dõi kế hoạch nhập hàng?", description: "Xem căn cứ dự kiến hết hàng" };
    default: return { title: "Vì sao cần nhập hàng?", description: "Căn cứ về thời điểm nhập và nguy cơ thiếu hàng" };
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
