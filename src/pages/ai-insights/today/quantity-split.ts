import type { IncomingOrder, SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { daysBetween, shopToday } from "../hide-utils";
import { readDay } from "../supply/supply-text";
import { shortDate } from "./describe-finding";
import { orderRounding, outOf, type Fact } from "./quantity-breakdown";
import { sellableSplit } from "./stock-summary";

/**
 * "Vì sao đề xuất nhập X?" (round 3, item 02): the suggested quantity said as three parts, each with its purpose:
 *   B, for the sales of the period: what the goods there will be fall short of the demand after the order lands;
 *   U, to reach the reserve: the rest of the gap the server worked out (the reserve, less what the goods left over cover);
 *   K, from rounding and the ordering terms: the suggested quantity less that gap.
 * Read from the numbers the server worked the suggestion with; nothing of the suggestion is worked out again. The split is
 * of the period's totals only, an explanation, never which unit goes where: it says nothing of the shelf day by day.
 *
 * The server's fields (replenishment.ts): demandAfterLanding (D), stockWhenLands (P, the sellable stock the day before the
 * order lands: orders landing before it and lots reaching their mark before it are already in it), landingInPeriod (I),
 * lotWriteOffInPeriod (E), safetyStock (S), rawNeed (R = D + S − (P − E + I)), and the quantity (Q).
 */

const tenth = (value: number) => Math.round(value * 10) / 10;
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const num = (details: Record<string, unknown> | null | undefined, key: string) => {
  const value = details?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

/**
 * D, P, E and R are each stored rounded to one decimal (±0.05 each); S is the reserve the server used, rounded before it
 * was used (safety-stock.ts), and I a sum of order quantities, both exact: the stored figures can miss
 * R = D + S − (P − E + I) by up to 0.2. Past that they do not belong to one calculation, and are not split.
 */
export const SOURCE_TOLERANCE = 0.2;
/** D − H is three fields rounded to a decimal (D, P, E; I is exact): its true value lies within ±0.15 of what is read. */
const SHORTFALL_PRECISION = 0.15;
/** The service levels the shop can choose (SERVICE_LEVEL_Z on the server): a target is said in words only for one of them. */
const SERVICE_LEVELS = [80, 85, 90, 95, 97, 99];

export const ROUNDING_NOTE = "Các số lượng được làm tròn nên phần phân bổ có thể chênh nhẹ.";
export const MISSED_BEFORE = "Lượng nhập được tính cho nhu cầu sau khi nhận hàng, không cộng bù lượng bán có thể bỏ lỡ trước đó.";
export const NOT_SPLIT = "Chưa đủ thông tin chi tiết để tách lượng nhập theo nhu cầu bán và dự phòng.";
export const DAY_NOTE = "Số lượng có thể thay đổi nếu đặt vào ngày khác.";

/** A line of a small table; `level` 1 sits under the line above it, `result` closes the table. */
export type SplitLine = { label: string; value: string; level?: 0 | 1; notes?: string[]; result?: boolean };

export type SalesPart = {
  value: string;
  sub: string[];
  lines: SplitLine[];
  conclusion: string;
  notes: string[];
  /** Where what can be sold now comes from, when lots at their mark are left out of it. */
  source: Fact[];
};

export type ReservePart = {
  value: string;
  sub: string;
  /** The owner's minimum decided the reserve. */
  manual: boolean;
  lines: SplitLine[];
  text: string[];
  /**
   * One step further: the level aimed at with what it means right under it, then the days and the parts the calculated
   * reserve is worked out with.
   */
  basis: { lead: string[]; level: Fact | null; target: string | null; facts: Fact[]; lines: string[] } | null;
};

export type TermsPart = {
  value: string;
  label: string;
  sub: string | null;
  /** The steps from the gap to the quantity, and what the rules that did not raise it are; null: nothing more to say. */
  detail: { steps: SplitLine[]; notes: string[] } | null;
  /** The ordering terms raised the quantity (or may have): the plan shows what the larger order does. */
  byTerms: boolean;
};

export type QuantitySplit = {
  qty: number;
  /** "Kỳ tính nhu cầu: 05/01–11/01 (7 ngày sau khi nhận hàng)". */
  period: string | null;
  /** Null when the numbers cannot be split (missing, or not of one calculation): `partial` says what is known. */
  sales: SalesPart | null;
  reserve: ReservePart | null;
  terms: TermsPart | null;
  partial: { facts: Fact[]; line: string } | null;
  /** The plan of ordering today has a shortage before the goods land; what goes unsold then is not ordered again. */
  missedBefore: boolean;
  rounding: boolean;
  /** "Tính cho phương án đặt ngày 03/12." only for a suggestion counted for another day than today; then the day note. */
  day: string[];
  planLink: boolean;
};

/** A part said to one decimal: a positive part that rounds to nothing is "dưới 0,1", not 0. */
function amount(value: number, unit: string): string {
  const shown = tenth(value);
  if (shown === 0 && value > 1e-9) return `dưới ${fmt(0.1)} ${unit}`;
  return `${fmt(shown)} ${unit}`;
}

/** The day the server counts an order to land on (stockout.ts arrivalOffset): never before tomorrow. */
const offsetOf = (order: IncomingOrder, today: string) => Math.max(1, daysBetween(today, order.arrivalDate.slice(0, 10)));

/** An order the split names, with the day the server counts it on and whether that day is its own or a guess. */
function orderNote(order: IncomingOrder, today: string, unit: string, before: boolean): string {
  const day = shortDate(addDays(today, offsetOf(order, today)));
  const qty = `${fmt(order.qty)} ${unit}`;
  if (order.overdue && !order.estimatedArrival) return `Đã tính đơn ${order.poCode} (${qty}) quá ngày giao, tạm tính về sớm nhất ${day}.`;
  if (order.overdue) return `Đã tính đơn ${order.poCode} (${qty}): đã qua ngày nhận ước tính, hệ thống tạm tính về ${day}.`;
  if (order.estimatedArrival) return `Đã tính đơn ${order.poCode} (${qty}): chưa có ngày giao, hệ thống tạm tính về ${day}.`;
  return before ? `Đã tính đơn ${order.poCode} dự kiến về ${day} (${qty}).` : `Đơn ${order.poCode} · ${day}`;
}

export function quantitySplit(supply: SupplyView | null | undefined, unit = "cái", now = shopToday()): QuantitySplit | null {
  const suggestion = supply?.suggestion;
  if (!supply || !suggestion || !(suggestion.qty > 0)) return null;
  const d = suggestion.calculation ?? null;
  const Q = suggestion.qty;
  const R = num(d, "rawNeed");
  const today = readDay(supply);
  const lands = num(d, "landsInDays");
  const review = num(d, "reviewPeriodDays");
  const minOrder = suggestion.minOrderQty ?? num(d, "minOrderQty");
  const multiple = suggestion.orderMultiple ?? num(d, "orderMultiple");

  const day = today !== null && today !== now ? [`Tính cho phương án đặt ngày ${shortDate(today)}.`, DAY_NOTE] : [DAY_NOTE];
  let period: string | null = null;
  if (lands !== null && review !== null && review >= 1) {
    if (today !== null) {
      const first = addDays(today, lands);
      period = `Tính cho ${fmt(review)} ngày kể từ ngày nhận hàng (${shortDate(first)}–${shortDate(addDays(first, review - 1))}).`;
    } else period = `Tính cho ${fmt(review)} ngày kể từ ngày nhận hàng.`;
  }

  const terms = R !== null && R >= 0 && Q >= R - 0.05 ? termsOf(R, Q, minOrder, multiple, unit) : null;
  const missedBefore = lands !== null && (supply.shortage?.ifOrdered?.periods ?? []).some((run) => run.fromOffset < lands);
  const base = { qty: Q, period, terms, missedBefore, day };

  const D = num(d, "demandAfterLanding");
  const P = num(d, "stockWhenLands");
  const I = num(d, "landingInPeriod");
  const E = num(d, "lotWriteOffInPeriod");
  const S = num(d, "safetyStock");
  const H = P !== null && I !== null && E !== null ? P - E + I : null;
  const valid = R !== null && R > 0 && Q >= R - 0.05 && D !== null && D >= 0 && P !== null && P >= 0 && I !== null && I >= 0 && E !== null && E >= 0
    && S !== null && S >= 0 && H !== null && H >= -1e-9 && lands !== null && review !== null && review >= 1
    && Math.abs(D + S - H - R) <= SOURCE_TOLERANCE + 1e-9;
  if (!valid) {
    if (R === null || !(R >= 0)) return { ...base, sales: null, reserve: null, partial: null, rounding: false, planLink: false, terms: null };
    return {
      ...base, sales: null, reserve: null, rounding: false, planLink: Boolean(terms?.byTerms),
      partial: { facts: [{ label: "Lượng cần bổ sung trước quy cách", value: amount(R, unit) }, { label: "Số đề xuất", value: `${fmt(Q)} ${unit}` }], line: NOT_SPLIT },
    };
  }

  let B = Math.max(0, Math.min(R, D - H));
  let U = R - B;
  const left = H - D;
  // The part for the reserve is the reserve less what the goods left over cover: never more than the reserve itself. When
  // the stored figures put it a little above (rounding), the whole reserve is that part and the rest of the gap goes to the
  // sales, but only if a shortfall of that size fits what D − H can truly be: the true values of R − S (±0.05, S exact) and
  // of D − H (±0.15) must share some positive amount. Goods at or above the sales by more than the rounding never get a
  // made-up shortfall; what cannot be said consistently is not split.
  let moved = false;
  if (tenth(U) > tenth(S) + 1e-9) {
    const shortfall = R - S;
    const low = Math.max(0, shortfall - 0.05, D - H - SHORTFALL_PRECISION);
    const high = Math.min(shortfall + 0.05, D - H + SHORTFALL_PRECISION);
    if (shortfall > 0 && high - low > 1e-9) {
      B = shortfall;
      U = S;
      moved = true;
    }
  }
  if (tenth(U) > tenth(S) + 1e-9) {
    return {
      ...base, sales: null, reserve: null, rounding: false, planLink: Boolean(terms?.byTerms),
      partial: { facts: [{ label: "Lượng cần bổ sung trước quy cách", value: amount(R, unit) }, { label: "Số đề xuất", value: `${fmt(Q)} ${unit}` }], line: NOT_SPLIT },
    };
  }
  const sales = salesOf(supply, { D, P, I, E, H, B, lands, review, today }, unit);
  const reserve = reserveOf(d!, { S, U, left }, unit);
  return {
    ...base, sales, reserve, partial: null,
    // The figures shown, each from a field rounded to a decimal, do not add up exactly to the gap the server worked out.
    rounding: moved || Math.abs(tenth(D) + tenth(S) - tenth(H) - tenth(R)) > 1e-6,
    planLink: Boolean(terms?.byTerms) || reserve.manual,
  };
}

function salesOf(
  supply: SupplyView,
  n: { D: number; P: number; I: number; E: number; H: number; B: number; lands: number; review: number; today: string | null },
  unit: string,
): SalesPart {
  const { D, P, I, E, H, B, lands, review, today } = n;
  const q = (value: number) => amount(value, unit);
  const orders = supply.incoming.filter((order) => order.qty > 0);
  // The orders the server counted before the order lands (in P) and within the period (I), by its own day rule. They are
  // named only when those in the period add up to I: otherwise the orders read here are not the ones it counted.
  const before = today ? orders.filter((order) => offsetOf(order, today) < lands) : [];
  const within = today ? orders.filter((order) => { const at = offsetOf(order, today); return at >= lands && at < lands + review; }) : [];
  const known = today !== null && Math.abs(within.reduce((sum, order) => sum + order.qty, 0) - I) < 1e-6;
  const beforeNotes = known ? before.map((order) => orderNote(order, today!, unit, true)) : [];
  const withinNotes = known ? within.map((order) => orderNote(order, today!, unit, false)) : [];
  const ordersCounted = I > 0 || (known && before.length > 0);

  const sub = [`Dự kiến bán ${q(D)}; lượng hàng dự kiến có để bán là ${q(H)}${ordersCounted ? " (đã tính hàng đang về)" : ""}.`];
  if (E > 0) sub.push("Đã tính phần hàng dự kiến không còn được bán khi đến mốc xử lý.");

  const lines: SplitLine[] = [{ label: "Dự kiến bán trong kỳ", value: q(D) }];
  if (I === 0 && E === 0) {
    lines.push({ label: "Còn trước khi nhận đơn mới", value: q(P), notes: beforeNotes });
  } else {
    lines.push({ label: "Hàng dự kiến có để bán", value: q(H) });
    lines.push({ label: "Còn trước khi nhận đơn mới", value: q(P), level: 1, notes: beforeNotes });
    if (I > 0) lines.push({ label: "Hàng dự kiến nhận trong kỳ", value: q(I), level: 1, notes: withinNotes });
    if (E > 0) lines.push({ label: "Trừ lượng dự kiến không còn được bán khi đến mốc xử lý trong kỳ", value: q(E), level: 1 });
  }
  const notes = ["Không tính đơn đang đề xuất."];
  if (!known && orders.length > 0 && today !== null) notes.push("Đã tính các đơn đang về theo ngày nhận hệ thống đang dùng.");
  if (I > 0 || E > 0) notes.push("So sánh theo tổng lượng của kỳ; xem thời điểm hàng về và nguy cơ thiếu hàng ở Kế hoạch nhập hàng.");

  const { stock, sellable, atMark } = sellableSplit(supply);
  const source: Fact[] = atMark > 0
    ? [{ label: "Tồn kho chưa trừ hàng đến mốc xử lý", value: q(stock) }, { label: "Đã đến mốc xử lý", value: `−${q(atMark)}` }, { label: "Có thể bán hiện tại", value: q(sellable) }]
    : [];
  return {
    value: q(B), sub, lines,
    conclusion: B > 0 ? `Cần bổ sung cho tổng nhu cầu bán: ${q(B)}` : "Không cần bổ sung cho tổng nhu cầu bán.",
    notes, source,
  };
}

function reserveOf(d: Record<string, unknown>, n: { S: number; U: number; left: number }, unit: string): ReservePart {
  const { S, U, left } = n;
  const q = (value: number) => amount(value, unit);
  const manual = d.safetyUsedManual === true;
  const manualMin = num(d, "safetyManualMin");
  const auto = num(d, "safetyAuto");
  const leadPart = num(d, "safetyLeadTimePart");
  const measured = d.leadTimeMeasured === true;
  // What the goods left over after the period's sales cover of the reserve (only with a gap still to fill).
  const covers = left > 0 && U > 0;

  let sub: string;
  const met = covers ? `, trong đó ${q(left)} đã được đáp ứng từ lượng hàng còn lại sau khi tính nhu cầu bán` : "";
  if (manual) sub = `Theo mức dự phòng tối thiểu của mặt hàng: ${q(S)}${met}.`;
  else if (S <= 0) sub = "Không cộng thêm lượng dự phòng trong phép tính này.";
  else if (U <= 1e-9) sub = "Đã đủ lượng dự phòng theo phép tính của kỳ này.";
  else if (covers) sub = `Cần dự phòng ${q(S)}${met}.`;
  else sub = measured && (leadPart ?? 0) > 0 ? "Dự phòng cho nhu cầu biến động và giao hàng chậm." : "Hàng giữ thêm để hạn chế thiếu khi bán nhiều hơn dự kiến.";

  const lines: SplitLine[] = [];
  const text: string[] = [];
  if (manual) {
    if (auto !== null) lines.push({ label: "Mức hệ thống tự tính", value: q(auto) });
    lines.push({ label: "Mức dự phòng tối thiểu của mặt hàng", value: q(manualMin ?? S) });
    text.push(`Hệ thống dùng mức cao hơn, nên áp dụng mức ${q(S)}.`);
    if (covers) lines.push({ label: "Phần hàng còn lại sau khi tính nhu cầu", value: q(left) }, { label: "Cần bổ sung để đạt mức dự phòng", value: q(U), result: true });
    text.push("Mức tối thiểu lấy từ “Tồn tối thiểu muốn giữ” trong thiết lập sản phẩm.");
    text.push("Mức dự phòng này cũng được dùng để xác định thời điểm cần đặt hàng.");
  } else {
    if (S <= 0) text.push("Mức dự phòng tính được bằng 0.");
    else if (U <= 1e-9) text.push(`Theo tổng lượng của kỳ, hàng còn lại đã đủ cho mức dự phòng ${q(S)}.`);
    else if (covers) lines.push(
      { label: "Mức dự phòng cần giữ", value: q(S) },
      { label: "Phần hàng còn lại sau khi tính nhu cầu", value: q(left) },
      { label: "Cần bổ sung để đạt mức dự phòng", value: q(U), result: true },
    );
    else if (fmt(tenth(U)) !== fmt(tenth(S))) lines.push({ label: "Mức dự phòng cần giữ", value: q(S) });
    // An owner's minimum set but not used: said only as the server compared them.
    if (manualMin !== null && manualMin > 0 && auto !== null) {
      text.push(fmt(tenth(auto)) === fmt(tenth(manualMin))
        ? `Mức tự tính và mức tối thiểu của mặt hàng bằng nhau (${q(S)}).`
        : `Mức tự tính (${q(auto)}) cao hơn mức tối thiểu của mặt hàng (${q(manualMin)}), nên áp dụng mức tự tính.`);
    }
  }
  // One sentence of what the reserve is for, by what the calculated one really took into account.
  if (!manual && S > 0) {
    text.push(measured && (leadPart ?? 0) > 0
      ? "Lượng hàng này được giữ thêm để hạn chế thiếu hàng khi bán nhiều hơn dự kiến hoặc hàng về trễ."
      : "Lượng hàng này được giữ thêm để hạn chế thiếu hàng khi bán nhiều hơn dự kiến.");
  }
  return { value: q(U), sub, manual, lines, text, basis: basisOf(d, { S, manual, auto }, unit) };
}

/** The calculated reserve's level, days and parts; for an owner's minimum in use, they are of the calculated one. */
function basisOf(d: Record<string, unknown>, n: { S: number; manual: boolean; auto: number | null }, unit: string): ReservePart["basis"] {
  const q = (value: number) => amount(value, unit);
  const level = num(d, "serviceLevelPct");
  const base = num(d, "baseServiceLevelPct");
  const window = num(d, "safetyWindowDays");
  const lead = num(d, "leadTimeDays");
  const review = num(d, "reviewPeriodDays");
  const demandPart = num(d, "safetyDemandPart");
  const leadPart = num(d, "safetyLeadTimePart");
  const receipts = num(d, "leadTimeReceipts");
  const measured = d.leadTimeMeasured === true;
  const levelFact: Fact | null = level !== null ? { label: "Mức đáp ứng mục tiêu", value: `${fmt(level)}%` } : null;
  // What the level means, for the reserve it was worked out for (the calculated one; none for a reserve of 0).
  const reserved = n.manual ? (n.auto ?? 0) > 0 : n.S > 0;
  const target = level !== null && reserved && SERVICE_LEVELS.includes(level)
    ? `Phần dự phòng do nhu cầu được tính với mục tiêu đáp ứng lượng bán trong khoảng ${outOf(level)} trường hợp theo mô hình. Đây là mức mục tiêu, không bảo đảm thực tế luôn đủ hàng.`
    : null;
  const facts: Fact[] = [];
  if (window !== null) {
    const parts = lead !== null && review !== null && lead >= 1 && review >= 1 && lead + review === window;
    facts.push({ label: "Khoảng thời gian tính dự phòng", value: `${fmt(window)} ngày`, note: parts ? `${fmt(lead!)} ngày giao hàng + ${fmt(review!)} ngày giữa các lần đặt` : undefined });
  }
  if (demandPart !== null) facts.push({ label: "Thành phần dự phòng do biến động nhu cầu", value: q(demandPart) });
  const showLead = measured && leadPart !== null;
  if (showLead) facts.push({ label: "Thành phần dự phòng do biến động thời gian giao hàng", value: q(leadPart!), note: receipts !== null ? `Tính từ ${fmt(receipts)} lần nhận hàng` : undefined });
  if (n.auto !== null) facts.push({ label: "Mức dự phòng hệ thống tính", value: q(n.auto) });
  if (facts.length === 0 && levelFact === null) return null;

  const lead0: string[] = [];
  if (n.manual && n.auto !== null) lead0.push(`Các số dưới đây là của mức hệ thống tự tính (${q(n.auto)}), không phải mức ${q(n.S)} đang áp dụng.`);
  if (!n.manual && n.S <= 0) lead0.push("Đây là các tham số dùng để tính, không phải cam kết.");
  const lines: string[] = [];
  if (showLead && demandPart !== null && demandPart > 0 && leadPart! > 0) {
    lines.push(`Hai số ${fmt(tenth(demandPart))} và ${fmt(tenth(leadPart!))} là thành phần dùng để tính dự phòng, không phải hai lượng hàng cộng trực tiếp.`);
  }
  // A reserve of 0 explained only by the parts the server worked out: the delivery part not worked out is not called 0.
  if (!n.manual && n.S <= 0 && demandPart === 0) lines.push(showLead && leadPart === 0 ? "Các thành phần dùng để tính đều bằng 0." : "Phần biến động nhu cầu tính được bằng 0.");
  if (!measured && receipts !== null && receipts < 5) lines.push("Chưa đủ dữ liệu nhận hàng để tính phần biến động thời gian giao.");
  if (window !== null) lines.push("Hệ thống xét biến động trong cả thời gian giao và khoảng cách giữa các lần đặt để tính lượng hàng cần giữ thêm.");
  // The level moves from the shop's only by the product's class, ranked by the profit it made (A one step up, C one down).
  if (level !== null && base !== null && level !== base) {
    const shop = `mức chung của cửa hàng (${fmt(base)}%)`;
    lines.push(level > base
      ? d.importance === "A" ? `Mặt hàng mang lại nhiều lợi nhuận nên có mức mục tiêu cao hơn ${shop}.` : `Mức này cao hơn ${shop}.`
      : d.importance === "C" ? `Mặt hàng mang lại ít lợi nhuận nên có mức mục tiêu thấp hơn ${shop}.` : `Mức này thấp hơn ${shop}.`);
  }
  return { lead: lead0, level: levelFact, target, facts, lines };
}

/** From the gap to the quantity, by the path orderRounding finds (round 2): each rule said only when it raised it. */
function termsOf(R: number, Q: number, minOrder: number | null, multiple: number | null, unit: string): TermsPart | null {
  const K = Q - R;
  if (tenth(K) <= 0) return null;
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const value = amount(K, unit);
  const rounding = orderRounding(R, Q, minOrder, multiple, unit);
  if (rounding.kind === "steps") {
    const { byWhole, byMin, byMultiple, afterMin, final, min, step } = rounding.path;
    if (!byMin && !byMultiple) return byWhole ? { value, label: "Làm tròn lên đơn vị nguyên", sub: null, detail: null, byTerms: false } : null;
    const withRounding = byWhole ? (byMin && byMultiple ? "; có tính làm tròn." : ", có tính làm tròn.") : ".";
    const sub = (byMin && byMultiple ? `Tối thiểu ${q(min)}, bội số ${fmt(step)}` : byMin ? `Mức đặt tối thiểu ${q(min)}` : `Bội số đặt hàng ${q(step)}`) + withRounding;
    const steps: SplitLine[] = [{ label: "Cần bổ sung trước quy cách", value: amount(R, unit) }];
    if (byMin) steps.push({ label: `Áp dụng mức đặt tối thiểu ${q(min)}`, value: q(afterMin), result: !byMultiple });
    if (byMultiple) steps.push({ label: `Làm tròn lên theo bội số ${q(step)}`, value: q(final), result: true });
    const notes: string[] = [];
    if (step > 1 && !byMultiple) notes.push(`Số lượng ${q(final)} đã phù hợp bội số đặt hàng ${q(step)}.`);
    if (min > 1 && !byMin) notes.push(`Số lượng ${q(final)} đã đạt mức đặt tối thiểu ${q(min)}.`);
    if (min > 1) notes.push("Mức đặt tối thiểu là mức cao hơn giữa quy định của nhà cung cấp và thiết lập mặt hàng.");
    if (step > 1) notes.push("Bội số đặt hàng tính từ quy định của nhà cung cấp và quy cách đóng gói của mặt hàng.");
    return { value, label: "Tăng theo quy cách đặt hàng", sub, detail: { steps, notes }, byTerms: true };
  }
  if (rounding.kind === "rules") {
    return {
      value, label: "Tăng theo quy cách đặt hàng", sub: "Tăng sau khi áp dụng quy cách và làm tròn.",
      detail: { steps: rounding.rules.map((rule) => ({ label: rule.label, value: rule.value })), notes: ["Chưa xác định chắc bước nào làm tăng số lượng."] },
      byTerms: true,
    };
  }
  return { value, label: "Tăng sau khi áp dụng quy cách và làm tròn", sub: null, detail: null, byTerms: false };
}
