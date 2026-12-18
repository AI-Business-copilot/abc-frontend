import type { ForecastDetail, InsightType, Insight, SupplyView } from "@/api/ai-insights";
import { HISTORY_DAYS, demandSummary } from "../charts/chart-utils";
import { readDay } from "../supply/supply-text";
import { shortDate, stockDates } from "./describe-finding";
import { TYPE_LABELS } from "./labels";
import type { EvidenceTone } from "./stock-evidence";
import type { ReasonLine } from "./summary-block";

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

/** Money as it is said: "1,2 triệu", "850 nghìn", "2,5 tỷ". */
export function spokenMoney(value: number): string {
  const round = (amount: number) => amount.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
  if (value >= 1e9) return `${round(value / 1e9)} tỷ`;
  if (value >= 1e6) return `${round(value / 1e6)} triệu`;
  if (value >= 1e3) return `${Math.round(value / 1e3).toLocaleString("vi-VN")} nghìn`;
  return `${Math.round(value).toLocaleString("vi-VN")}`;
}
const dong = (value: number) => `${spokenMoney(value)} đồng`;

/** The numbers every sentence below reads, live from the supply first and from the analysis otherwise. */
function facts(finding: Insight) {
  const m = finding.metrics;
  const { supply } = finding;
  const stock = supply?.stockAvailable ?? num(m, "stockAvailable");
  const rate = num(m, "dailyRate") ?? num(m, "avgDaily30") ?? supply?.dailyRate ?? null;
  const out = supply?.stockoutInDays ?? num(m, "stockoutInDays") ?? num(m, "daysOfCover");
  const gap = supply?.gapDays ?? num(m, "gapDays");
  const { stockoutDate, restockDate, restockDays } = stockDates(supply, m, num(m, "restockInDays") ?? num(m, "leadTimeDays"));
  // The stock-out rule walks the forecast; MEAN_28 is the forecast falling back on the last four weeks' average.
  const fromAverage = m.model === "MEAN_28";
  return { supply, stock, rate, out, gap, stockoutDate, restockDate, restockDays, fromAverage, unit: unitOf(finding) };
}

const byArrival = (supply: SupplyView) => [...supply.incoming].sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate));
const firstArrival = (supply: SupplyView) => byArrival(supply)[0] ?? null;
/** The earliest order whose date can be relied on: not overdue and not guessed from the usual lead time. */
const firstDated = (supply: SupplyView) => byArrival(supply).find((po) => !po.overdue && !po.estimatedArrival) ?? null;
const firstOverdue = (supply: SupplyView) => byArrival(supply).find((po) => po.overdue) ?? null;

/** "ngày 11/12", or "sau khoảng 8 ngày" when only the number of days is known. */
const arrivalWhen = (date: string | null, inDays: number | null) => (date ? `ngày ${shortDate(date)}` : inDays !== null ? `sau khoảng ${days(inDays)}` : null);
const coverSpan = (supply: SupplyView) => (supply.coverDays ? `trong ${days(supply.coverDays)} tới` : "trong thời gian tới");

/** S-1 and S-2 (or S-3 once covered): how long the stock lasts, whether goods come in time, the gap and what it may cost. */
export function stockStory(finding: Insight): string {
  const { supply, stock, rate, out, gap, stockoutDate, restockDate, restockDays, fromAverage, unit } = facts(finding);
  const q = (value: number) => qtyText(value, unit);

  if (supply?.state === "COVERED") {
    // S3: K1 says the goods are enough; what (not) to do belongs to "Nên làm gì?".
    if (supply.coveredBy === "ORDER" && supply.onOrder > 0) {
      return stock !== null && stock > 0
        ? `Hàng trong kho và **${q(supply.onOrder)}** đang về dự kiến đủ đáp ứng nhu cầu bán hàng ${coverSpan(supply)}.`
        : `Có **${q(supply.onOrder)}** đang về, dự kiến đủ đáp ứng nhu cầu bán hàng ${coverSpan(supply)}.`;
    }
    return `Hàng hiện có trong kho dự kiến vẫn đủ bán ${coverSpan(supply)}.`;
  }

  const ordered = supply !== null && supply !== undefined && supply.onOrder > 0;
  const pace = rate !== null && rate > 0 ? (fromAverage ? `gần đây bán trung bình khoảng ${q(rate)} mỗi ngày` : `mỗi ngày dự kiến bán khoảng ${q(rate)}`) : null;
  let first: string;
  if (stock === null) first = "Chưa xác định được số hàng còn trong kho.";
  else if (stock === 0) {
    first = rate !== null && rate > 0
      ? `**Đã hết hàng**, trong khi mỗi ngày thường bán khoảng ${q(rate)}.`
      : "**Đã hết hàng**, nhưng chưa đủ số liệu để đánh giá ảnh hưởng đến việc bán hàng.";
  } else if (!pace || out === null) first = `Còn **${q(stock)}**, nhưng chưa đủ số liệu để biết khi nào sẽ hết hàng.`;
  else if (out === 0) first = `Còn **${q(stock)}**, ${pace} nên **có thể hết ngay hôm nay**.`;
  else if (stockoutDate) {
    // With goods on the way the day is only when today's stock runs out, not when the shop runs out.
    first = ordered
      ? `Còn **${q(stock)}**, ${pace} nên lượng hàng hiện có dự kiến **đủ bán đến ${shortDate(stockoutDate)}**.`
      : `Còn **${q(stock)}**, ${pace} nên dự kiến **hết hàng vào ${shortDate(stockoutDate)}**.`;
  } else first = `Còn **${q(stock)}**, ${pace} nên dự kiến **hết hàng sau khoảng ${days(out)}**.`;

  // How long the shelf stays empty and what it may cost; the money is left out when it is not known (or not to be shown).
  const loss = finding.valueAtRisk !== null && finding.valueAtRisk > 0 ? `, bỏ lỡ khoảng **${dong(finding.valueAtRisk)} doanh thu**` : "";
  const short = gap !== null && gap > 0 ? `Cửa hàng có thể **thiếu hàng khoảng ${days(gap)}**${loss}.` : null;
  const noMoney = short && finding.valueAtRisk === 0 ? " Chưa đủ số liệu để ước tính doanh thu có thể bỏ lỡ." : "";

  let second = "";
  if (ordered) {
    const overdue = firstOverdue(supply!);
    const dated = firstDated(supply!);
    if (overdue) {
      // S2-06: an overdue date is not a date to plan on.
      second = ` Đơn ${overdue.poCode} đã quá ngày giao${overdue.partlyReceived ? " và chưa nhận đủ hàng" : ""}. Thời gian thiếu hàng có thể kéo dài hơn dự kiến.`;
    } else if (supply!.state === "ORDER_PARTIAL") {
      second = short
        ? ` Hàng đang về chưa đủ đáp ứng số bán dự kiến. ${short}${noMoney}`
        : " Hàng đang về vẫn đủ bán trong thời gian gần, nhưng chưa đủ cho nhu cầu dự kiến trong thời gian tiếp theo.";
    } else if (!dated) {
      second = " Chưa xác định được khi nào hàng có thể về nên chưa biết có kịp trước khi hết hàng hay không.";
    } else {
      const late = supply!.state === "ORDER_LATE" || (stockoutDate !== null && dated.arrivalDate.slice(0, 10) > stockoutDate.slice(0, 10));
      if (late) second = ` Hàng dự kiến về ngày ${shortDate(dated.arrivalDate)}, sau thời điểm hết hàng.${short ? ` ${short}${noMoney}` : ""}`;
      else if (supply!.state === "ORDER_TIGHT") second = ` Hàng dự kiến về ngày ${shortDate(dated.arrivalDate)}, sát thời điểm hết hàng. Nếu giao trễ, cửa hàng có thể không còn hàng để bán.`;
      else second = ` Hàng dự kiến về ngày ${shortDate(dated.arrivalDate)}.${short ? ` ${short}${noMoney}` : ""}`;
    }
  } else if (stock === 0) {
    if (gap !== null && gap > 0) second = ` Nếu đặt hôm nay, cửa hàng có thể phải chờ thêm **${days(gap)}** mới có hàng bán${loss}.${noMoney}`;
  } else if (stock !== null) {
    const when = arrivalWhen(restockDate, restockDays);
    if (!when) second = " Chưa xác định được khi nào hàng có thể về nên chưa biết có kịp trước khi hết hàng hay không.";
    else second = short ? ` Nếu đặt hôm nay, hàng dự kiến về ${when}. ${short}${noMoney}` : ` Nếu đặt hôm nay, hàng dự kiến về ${when}, vẫn kịp trước khi hết hàng.`;
  }
  return first + second;
}

type OrderBy = { kind: "date"; day: string } | { kind: "today" } | { kind: "past" };

/** §5.4: the day to order by, or that it is today or already past; null when it is not known. */
function orderBy(supply: SupplyView): OrderBy | null {
  const date = supply.suggestion?.orderByDate?.slice(0, 10);
  if (!date) return null;
  const today = readDay(supply);
  if (today === null || date > today) return { kind: "date", day: shortDate(date) };
  return date === today ? { kind: "today" } : { kind: "past" };
}

/** Whether ordering today still leaves a gap: the suggestion's date has come and a shortage is expected. */
const tooLate = (supply: SupplyView, by: OrderBy | null) => by !== null && by.kind !== "date" && supply.gapDays !== null && supply.gapDays > 0;

/** The one line a card gives about what to do, after the chip that names the state; null when nothing is left to do. */
export function cardTodo(supply: SupplyView | null, unit = "cái"): string | null {
  if (!supply || supply.state === "COVERED") return null;
  const suggestion = supply.suggestion && supply.suggestion.qty > 0 ? supply.suggestion : null;
  const by = orderBy(supply);
  const when = by === null ? "" : by.kind === "date" ? ` · chậm nhất ${by.day}` : " · ngay hôm nay";
  const overdue = firstOverdue(supply);
  const order = overdue ?? firstArrival(supply);
  const name = order ? `đơn ${order.poCode}` : "đơn đã đặt";
  switch (supply.state) {
    case "NEEDS_ORDER":
      return suggestion ? `Nên đặt **${qtyText(suggestion.qty, unit)}**${when}` : "Chưa đủ số liệu để gợi ý số lượng";
    case "ORDER_PARTIAL":
      return suggestion ? `Nên đặt thêm **${qtyText(suggestion.qty, unit)}**${when}` : "Chưa đủ số liệu để gợi ý lượng bổ sung";
    case "ORDER_LATE":
      return overdue ? `Xác nhận lại ngày giao ${name}` : `Liên hệ nhà cung cấp để ${name} giao sớm hơn`;
    case "ORDER_TIGHT":
      return `Theo dõi tiến độ giao ${name}`;
  }
}

/** K3 "Nên làm gì?", tier 1: the action first, then what is missing to act on it. */
export function actionStory(supply: SupplyView | null, unit = "cái", options: { lowConfidence?: boolean } = {}): string {
  if (!supply) return "Chưa đủ thông tin để gợi ý nhập hàng. Hãy kiểm tra tồn kho và các đơn nhập đang chờ nhận.";
  const q = (value: number) => qtyText(value, unit);
  const suggestion = supply.suggestion && supply.suggestion.qty > 0 ? supply.suggestion : null;
  const by = orderBy(supply);
  const late = tooLate(supply, by);
  const overdue = firstOverdue(supply);
  const order = overdue ?? firstArrival(supply);

  /** A-NEEDS / A-PARTIAL with the variants for a missing supplier, price or lead time; "more" says "đặt thêm". */
  const orderLine = (more: boolean): string => {
    const s = suggestion!;
    const verb = `${more ? "đặt thêm" : "đặt"}${late || supply.stockAvailable === 0 ? " ngay" : ""}`;
    // A cost of null means it is not shown to this person; 0 means the price is not set.
    const cost = s.amount !== null && s.amount > 0 ? ` (khoảng ${dong(s.amount)})` : "";
    const when = late || by === null ? "" : by.kind === "date" ? `, **chậm nhất ngày ${by.day}**` : ", **ngay hôm nay**";
    let line: string;
    if (!s.supplierName) line = `Nên **${verb} ${q(s.qty)}**${when}. Hãy chọn nhà cung cấp có thể giao trước ngày hết hàng.`;
    else if (supply.stockAvailable === 0 && !more) line = `Nên **${verb} ${q(s.qty)}** và ưu tiên nhà cung cấp có thể giao sớm nhất.`;
    else line = `Nên **${verb} ${q(s.qty)}** từ ${s.supplierName}${cost}${when}${!late && !more && by !== null ? " để hạn chế nguy cơ hết hàng" : ""}.`;
    if (late) line += " Hỏi nhà cung cấp xem có thể giao sớm hơn không.";
    if (s.amount === 0) line += " Chưa có giá nhập để tính chi phí.";
    if (s.leadTimeDays === null) line += " Hãy xác nhận thời gian giao với nhà cung cấp trước khi đặt.";
    return line;
  };
  const caution = suggestion && options.lowConfidence ? " Số lượng gợi ý dựa trên dự báo còn hạn chế. Nên kiểm tra lại nhu cầu thực tế trước khi nhập." : "";

  switch (supply.state) {
    case "COVERED":
      return `**Chưa cần nhập thêm hàng** ${coverSpan(supply)}.`;
    case "NEEDS_ORDER":
      return suggestion
        ? orderLine(false) + caution
        : "Nên nhập hàng, nhưng chưa đủ số liệu để gợi ý số lượng. Hãy kiểm tra số bán gần đây trước khi đặt.";
    case "ORDER_PARTIAL":
      return suggestion
        ? orderLine(true) + caution
        : "Nên nhập thêm hàng, nhưng chưa đủ số liệu để xác định cần bổ sung bao nhiêu.";
    case "ORDER_LATE": {
      const name = order ? `đơn ${order.poCode}` : "đơn đã đặt";
      const first = overdue
        ? `Nên **liên hệ nhà cung cấp để xác nhận lại ngày giao** của ${name}.`
        : `Nên **liên hệ nhà cung cấp để ${name} được giao sớm hơn**.`;
      if (!suggestion) return first;
      // Late and short at once: both actions, so neither is lost.
      const more = orderLine(true);
      return `${first} Ngoài ra, ${more.charAt(0).toLowerCase()}${more.slice(1)}${caution}`;
    }
    case "ORDER_TIGHT":
      return `Nên **theo dõi tiến độ giao của ${order ? `đơn ${order.poCode}` : "đơn đã đặt"}** để đảm bảo hàng về đúng hẹn.`;
  }
}

/** The forecast's trust as the alert tab shows it (R-2), and the same level for the forecast tab. */
export type RateTrust = { tone: EvidenceTone; label: string; reasons: string[]; basis: "FORECAST" | "AVERAGE" | "STALE" | "NONE" | "LOADING" };

/**
 * How far the sales pace can be trusted (R2-01…R2-07) and, in plain words, why it is not better (R2-L01…L07), the most
 * important reason first. A plain method is not marked as weak by itself; it is said to follow the recent sales.
 */
export function forecastTrust(detail: ForecastDetail | null, metrics: Record<string, unknown> = {}, loading = false): RateTrust {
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
  if (selection === "LOW_VOLUME") reasons.push("Mặt hàng không bán đều mỗi ngày nên khó dự báo chính xác.");
  else if (average) reasons.push("Hệ thống đang tính theo mức bán trung bình gần đây.");
  const history = demandSummary(detail.history, null);
  if (history.days > 0 && history.days < HISTORY_DAYS) reasons.push(`Mặt hàng mới có số liệu bán của ${days(history.days)}.`);
  const level = detail.forecast.confidence;
  if (level === "LOW") reasons.push("Số bán gần đây tăng giảm thất thường.");
  if (bias) reasons.push(bias);
  if (average) return { tone: "limited", label: "Theo số bán gần đây", reasons, basis: "AVERAGE" };
  if (level === null) return { tone: "limited", label: "Chưa đủ căn cứ", reasons: ["Chưa có đủ số liệu để đánh giá độ chính xác của dự báo.", ...reasons], basis: "FORECAST" };
  return { tone: reasons.length ? "limited" : "good", label: reasons.length ? "Còn hạn chế" : "Khá đáng tin", reasons, basis: "FORECAST" };
}

/** K2's three lines (R-1 stock, R-2 pace of sales, R-3 goods to come), each with its own status label. */
export function reasonLines(finding: Insight, detail: ForecastDetail | null, loading = false): ReasonLine[] {
  const { supply, stock, rate, restockDays, restockDate, unit } = facts(finding);
  const q = (value: number) => qtyText(value, unit);
  const lines: ReasonLine[] = [];

  // R-1: live stock when it could be read now, otherwise what the last analysis saw.
  if (stock === null) lines.push({ key: "stock", icon: "📦", text: "Chưa xác định được số hàng có thể bán.", trust: { label: "Chưa có dữ liệu", tone: "missing" } });
  else if (!supply) lines.push({ key: "stock", icon: "📦", text: `Theo lần cập nhật gần nhất, còn **${q(stock)}** có thể bán.`, trust: { label: "Có thể đã thay đổi", tone: "limited" } });
  else lines.push({ key: "stock", icon: "📦", text: stock === 0 ? "Hiện **không còn hàng** để bán." : `Hiện còn **${q(stock)}** có thể bán.`, trust: { label: "Đã cập nhật", tone: "good" } });

  // R-2
  const trust = forecastTrust(detail, finding.metrics, loading);
  const known = rate !== null && rate > 0;
  const rateText = trust.basis === "LOADING" ? "Đang phân tích số liệu bán hàng."
    : !known ? "Chưa đủ số liệu để biết mỗi ngày có thể bán bao nhiêu."
      : trust.basis === "STALE" ? `Theo dự báo gần nhất, mỗi ngày có thể bán khoảng **${q(rate!)}**.`
        : trust.basis === "AVERAGE" || (trust.basis === "NONE" && finding.metrics.model === "MEAN_28") ? `Gần đây bán trung bình khoảng **${q(rate!)} mỗi ngày**.`
          // The forecast could not be read now, but the alert kept the pace its analysis used.
          : trust.basis === "NONE" ? `Theo lần phân tích gần nhất, mỗi ngày có thể bán khoảng **${q(rate!)}**.`
            : `Sắp tới dự kiến bán khoảng **${q(rate!)} mỗi ngày**.`;
  const label = trust.basis === "LOADING" ? trust : !known ? { label: "Chưa có dự báo", tone: "missing" as const }
    : trust.basis === "NONE" ? { label: "Chưa cập nhật", tone: "limited" as const } : trust;
  lines.push({
    key: "rate", icon: "📈", text: rateText,
    trust: { label: label.label, tone: label.tone },
    // One reason at most here; F3 on the forecast tab gives them all.
    note: trust.basis === "STALE" ? null : trust.reasons[0] ?? null,
  });

  // R-3
  if (!supply) lines.push({ key: "incoming", icon: "🚚", text: "Chưa xác định được số hàng đang về.", trust: { label: "Chưa có dữ liệu", tone: "missing" } });
  else if (supply.onOrder > 0) {
    const overdue = firstOverdue(supply);
    const dated = firstDated(supply);
    if (overdue) {
      lines.push({ key: "incoming", icon: "🚚", text: `Đơn ${overdue.poCode} đã quá ngày giao, chưa nhận đủ hàng.`, trust: { label: "Quá hẹn", tone: "limited" } });
    } else if (!dated) {
      lines.push({ key: "incoming", icon: "🚚", text: `Đã đặt **${q(supply.onOrder)}** còn chờ nhận, nhưng chưa có ngày giao hàng dự kiến.`, trust: { label: "Chưa có lịch giao", tone: "limited" } });
    } else {
      lines.push({
        key: "incoming", icon: "🚚",
        text: supply.incoming.length > 1
          ? `Có tổng cộng **${q(supply.onOrder)}** đang về. Đợt gần nhất dự kiến nhận ngày ${shortDate(dated.arrivalDate)}.`
          : `Có **${q(supply.onOrder)}** đang về, dự kiến nhận ngày ${shortDate(dated.arrivalDate)}.`,
        trust: { label: "Đã đặt", tone: "good" },
      });
    }
  } else {
    const when = arrivalWhen(restockDate, restockDays);
    lines.push(when
      ? { key: "incoming", icon: "🚚", text: `Chưa có hàng đang về. Nếu đặt hôm nay, dự kiến nhận ${when}.`, trust: { label: "Ước tính", tone: "limited" } }
      : { key: "incoming", icon: "🚚", text: "Chưa có hàng đang về và chưa rõ thời gian giao hàng.", trust: { label: "Chưa xác định", tone: "missing" } });
  }
  return lines;
}

/** What another alert on the product means for ordering (K4-03…K4-05); kinds without advice have none. */
const OTHER_HINTS: Partial<Record<InsightType, string>> = {
  EXPIRATION_RISK: "Một phần hàng trong kho sắp hết hạn. Nên kiểm tra số hàng này trước khi nhập thêm.",
  SLOW_MOVING: "Mặt hàng có dấu hiệu bán chậm. Nên cân nhắc số lượng nhập để tránh tồn hàng lâu.",
  DECLINING_SALES: "Số bán gần đây đang giảm. Nên xem xét nhu cầu trước khi nhập thêm.",
};

/** K4: the other active alerts of the product (K4-01/K4-02) and what each means for ordering. */
export function otherProblems(types: InsightType[]): { lead: string; hints: string[] } {
  const kinds = [...new Set(types)];
  const names = kinds.map((type) => TYPE_LABELS[type].toLocaleLowerCase("vi-VN"));
  const lead = types.length === 1 ? `Mặt hàng này còn cảnh báo **${names[0]}**.` : `Mặt hàng này còn **${types.length} cảnh báo khác**: ${names.join(", ")}.`;
  return { lead, hints: kinds.flatMap((type) => OTHER_HINTS[type] ?? []) };
}
