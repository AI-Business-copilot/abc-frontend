import type { IncomingOrder, SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { daysBetween, shopToday } from "../hide-utils";
import { readDay } from "../supply/supply-text";
import { shortDate } from "./describe-finding";
import { orderRounding, outOf, type Fact } from "./quantity-breakdown";
import { sellableSplit } from "./stock-summary";

/**
 * "Vì sao đề xuất nhập X?" (round 3, item 02, redone): the quantity explained by the inputs the server worked it out with and
 * one sum, D − H + S = R, then the ordering terms that take R to the quantity Q. No part of the quantity is made up besides
 * (no split of R, no "raised by the terms" amount): what can be worked out is not shown only because it can be.
 *
 * The server's fields (replenishment.ts): demandAfterLanding (D), stockWhenLands (P, the sellable stock the day before the
 * order lands: orders landing before it and lots reaching their mark before it are already in it), landingInPeriod (I),
 * lotWriteOffInPeriod (E), safetyStock (S), rawNeed (R = D + S − (P − E + I)), and the quantity (Q). H = P − E + I.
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
 * R = D + S − (P − E + I) by up to 0.2. Past that they do not belong to one calculation, and no sum is written.
 */
export const SOURCE_TOLERANCE = 0.2;
/** The service levels the shop can choose (SERVICE_LEVEL_Z on the server): a target is said in words only for one of them. */
const SERVICE_LEVELS = [80, 85, 90, 95, 97, 99];

export const ROUNDING_NOTE = "Các số đã làm tròn nên có thể chênh nhẹ.";
export const MISSED_BEFORE = "Lượng nhập này không tính bù số bán có thể bỏ lỡ trước ngày nhận.";
export const NOT_EXPLAINED = "Chưa đủ số liệu để giải thích cách tính.";
export const DAY_NOTE = "Số lượng có thể thay đổi nếu đặt vào ngày khác.";

/** A line of a small table; `level` 1 sits under the line above it, `result` closes the table. */
export type FormulaLine = { label: string; value: string; level?: 0 | 1; notes?: string[]; result?: boolean };

/** One input of the sum: its figure with the unit, the figure alone for the sum, and a sentence or two of what it is. */
export type Input = { value: string; figure: string; text: string[] };

export type GoodsInput = Input & {
  /** Where the figure comes from, only when it is more than the stock left before the new order lands. */
  detail: { lines: FormulaLine[]; notes: string[]; source: Fact[] } | null;
};

export type ReserveInput = Input & {
  /** The owner's minimum decided the reserve. */
  manual: boolean;
  /** "Xem căn cứ dự phòng": how the reserve was chosen, then the calculated one's level, days and parts. */
  basis: {
    lines: FormulaLine[];
    text: string[];
    lead: string[];
    level: Fact | null;
    target: string | null;
    facts: Fact[];
    notes: string[];
  } | null;
};

export type QuantityFormula = {
  qty: number;
  unit: string;
  /** "Tính cho 7 ngày sau khi nhận hàng (05/01–11/01)." */
  period: string | null;
  /** The days of that period, when the day the suggestion was counted for is known. */
  span: { from: string; to: string } | null;
  /** The server's own figures of one sum (D, P, I, E, H, S, R), only when they make one; for the story of "Vì sao cần nhập". */
  raw: { D: number; P: number; I: number; E: number; H: number; S: number; R: number } | null;
  /** Null when the numbers do not make one sum (missing, or not of one calculation): `partial` says what is known. */
  demand: Input | null;
  goods: GoodsInput | null;
  reserve: ReserveInput | null;
  /** The gap before the ordering terms, said as in the sum; `approx` when the figures shown miss it by their rounding. */
  need: { value: string; figure: string; approx: boolean } | null;
  /** One line of what took R to Q (the minimum, the multiple, whole units); null when Q is R. */
  terms: string | null;
  partial: { facts: Fact[]; line: string } | null;
  /** The plan of ordering today has a shortage before the goods land; what goes unsold then is not ordered again. */
  missedBefore: boolean;
  /** Only for a suggestion counted for another day than today: that day, and that the quantity depends on it. */
  day: string[];
  planLink: boolean;
};

/** A figure said to one decimal: a positive one that rounds to nothing is "dưới 0,1", not 0. */
function figureOf(value: number): string {
  const shown = tenth(value);
  if (shown === 0 && value > 1e-9) return `dưới ${fmt(0.1)}`;
  return fmt(shown);
}
const amount = (value: number, unit: string) => `${figureOf(value)} ${unit}`;
/** The gap: with a suggestion it was above 0 (the server suggests only then), so one stored as 0 was under a tenth. */
const needOf = (R: number) => (R <= 0 ? `dưới ${fmt(0.1)}` : figureOf(R));

/** The day the server counts an order to land on (stockout.ts arrivalOffset): never before tomorrow. */
const offsetOf = (order: IncomingOrder, today: string) => Math.max(1, daysBetween(today, order.arrivalDate.slice(0, 10)));
const guessed = (order: IncomingOrder) => order.overdue || Boolean(order.estimatedArrival);

/** An order counted, with the day the server counts it on and whether that day is its own or a guess. */
function orderNote(order: IncomingOrder, today: string, unit: string): string {
  const day = shortDate(addDays(today, offsetOf(order, today)));
  const qty = `${fmt(order.qty)} ${unit}`;
  if (order.overdue && !order.estimatedArrival) return `Đơn ${order.poCode} (${qty}) quá ngày giao, tạm tính về sớm nhất ${day}.`;
  if (order.overdue) return `Đơn ${order.poCode} (${qty}) đã qua ngày nhận ước tính, tạm tính về ${day}.`;
  if (order.estimatedArrival) return `Đơn ${order.poCode} (${qty}) chưa có ngày giao, tạm tính về ${day}.`;
  return `Đơn ${order.poCode} (${qty}) dự kiến về ${day}.`;
}

export function quantityFormula(supply: SupplyView | null | undefined, unit = "cái", now = shopToday()): QuantityFormula | null {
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

  const day = today !== null && today !== now ? [`Tính cho phương án đặt ngày ${shortDate(today)}.`, DAY_NOTE] : [];
  let period: string | null = null;
  let span: QuantityFormula["span"] = null;
  if (lands !== null && review !== null && review >= 1) {
    if (today !== null) {
      const first = addDays(today, lands);
      span = { from: first, to: addDays(first, review - 1) };
      period = `Tính cho ${fmt(review)} ngày sau khi nhận hàng (${shortDate(first)}–${shortDate(addDays(first, review - 1))}).`;
    } else period = `Tính cho ${fmt(review)} ngày sau khi nhận hàng.`;
  }
  const missedBefore = lands !== null && (supply.shortage?.ifOrdered?.periods ?? []).some((run) => run.fromOffset < lands);
  // A gap stored as 0 with a suggestion was above 0 before it was rounded (the server suggests only for a positive gap).
  const rounding = R !== null && R >= 0 && Q >= R - 0.05 ? termsOf(R, Q, minOrder, multiple, unit) : null;
  const base = { qty: Q, unit, period, span, missedBefore, day, terms: rounding?.line ?? null };
  const none = { demand: null, goods: null, reserve: null, need: null };

  const D = num(d, "demandAfterLanding");
  const P = num(d, "stockWhenLands");
  const I = num(d, "landingInPeriod");
  const E = num(d, "lotWriteOffInPeriod");
  const S = num(d, "safetyStock");
  const H = P !== null && I !== null && E !== null ? P - E + I : null;
  const valid = R !== null && R >= 0 && Q >= R - 0.05 && D !== null && D >= 0 && P !== null && P >= 0 && I !== null && I >= 0 && E !== null && E >= 0
    && S !== null && S >= 0 && H !== null && H >= -1e-9 && lands !== null && review !== null && review >= 1
    && Math.abs(D + S - H - R) <= SOURCE_TOLERANCE + 1e-9;
  if (!valid) {
    // Missing is not 0: without the gap nothing is built, only the quantity stands.
    const facts: Fact[] = R !== null && R >= 0 ? [{ label: "Lượng cần bổ sung trước quy cách", value: `${needOf(R)} ${unit}` }] : [];
    return {
      ...base, ...none, raw: null, terms: null, planLink: Boolean(rounding?.byTerms),
      partial: { facts: [...facts, { label: "Đề xuất nhập", value: `${fmt(Q)} ${unit}` }], line: NOT_EXPLAINED },
    };
  }

  const reserve = reserveOf(d!, S, unit);
  // The figures shown, each from a field rounded to a decimal, may not add up exactly to the gap the server worked out; a gap
  // stored as 0 was a positive amount under a tenth, never equal to what the figures shown make.
  const approx = R <= 0 || Math.abs(tenth(D) - tenth(H) + tenth(S) - tenth(R)) > 1e-6;
  return {
    ...base,
    demand: { value: amount(D, unit), figure: figureOf(D), text: ["Tổng lượng dự kiến bán trong kỳ này."] },
    goods: goodsOf(supply, { P, I, E, H, lands, review, today }, unit),
    reserve,
    raw: { D, P, I, E, H, S, R },
    need: { value: `${needOf(R)} ${unit}`, figure: needOf(R), approx },
    partial: null,
    planLink: Boolean(rounding?.byTerms) || reserve.manual,
  };
}

function goodsOf(
  supply: SupplyView,
  n: { P: number; I: number; E: number; H: number; lands: number; review: number; today: string | null },
  unit: string,
): GoodsInput {
  const { P, I, E, H, lands, review, today } = n;
  const q = (value: number) => amount(value, unit);
  const orders = supply.incoming.filter((order) => order.qty > 0);
  // The orders the server counted before the order lands (in P) and within the period (I), by its own day rule. They are
  // named only when those in the period add up to I: otherwise the orders read here are not the ones it counted.
  const before = today ? orders.filter((order) => offsetOf(order, today) < lands) : [];
  const within = today ? orders.filter((order) => { const at = offsetOf(order, today); return at >= lands && at < lands + review; }) : [];
  const known = today !== null && Math.abs(within.reduce((sum, order) => sum + order.qty, 0) - I) < 1e-6;
  const counted = known ? [...before, ...within] : [];

  const text: string[] = [I > 0
    ? "Gồm hàng còn trước khi nhận đơn mới và hàng từ các đơn đã đặt về trong kỳ."
    // Less what reaches its handling mark in the period: no longer the stock left before the order lands.
    : E > 0
      ? "Lượng hàng dự kiến có thể bán trong kỳ, không tính đơn đang đề xuất."
      : known && before.length > 0
        ? "Lượng hàng dự kiến còn trước khi nhận đơn mới, đã tính hàng từ đơn đã đặt về trước ngày đó."
      : "Lượng hàng dự kiến còn trước khi nhận đơn mới."];
  if (E > 0) text.push("Đã trừ lượng hàng dự kiến không còn được bán khi đến mốc xử lý.");
  // The figure leans on a day the system guessed for an order: said where it is read, not only one step further.
  if (counted.some(guessed)) text.push("Có đơn chưa có ngày giao hoặc đã quá ngày giao, hệ thống đang tạm tính ngày về.");
  else if (!known && orders.length > 0 && today !== null) text.push("Đã tính các đơn đang về theo ngày nhận hệ thống đang dùng.");

  const { stock, sellable, atMark } = sellableSplit(supply);
  const source: Fact[] = atMark > 0
    ? [{ label: "Tồn kho chưa trừ hàng đến mốc xử lý", value: q(stock) }, { label: "Đã đến mốc xử lý", value: `−${q(atMark)}` }, { label: "Có thể bán hiện tại", value: q(sellable) }]
    : [];
  const beforeNotes = known && today ? before.map((order) => orderNote(order, today, unit)) : [];
  const withinNotes = known && today ? within.map((order) => orderNote(order, today, unit)) : [];
  let detail: GoodsInput["detail"] = null;
  // Only the stock left and nothing more to say of it: no table for one line.
  if (I > 0 || E > 0 || beforeNotes.length > 0 || source.length > 0) {
    const lines: FormulaLine[] = [{ label: "Còn trước khi nhận đơn mới", value: q(P), notes: beforeNotes }];
    if (I > 0) lines.push({ label: "Cộng hàng từ đơn đã đặt về trong kỳ", value: q(I), notes: withinNotes });
    if (E > 0) lines.push({ label: "Trừ hàng không còn bán được khi đến mốc xử lý trong kỳ", value: q(E) });
    if (lines.length > 1) lines.push({ label: "Hàng dự kiến có để bán", value: q(H), result: true });
    const notes = ["Không tính đơn đang đề xuất."];
    if (I > 0 || E > 0) notes.push("Tính theo tổng lượng của kỳ; xem thời điểm hàng về và nguy cơ thiếu hàng ở Kế hoạch nhập hàng.");
    detail = { lines, notes, source };
  }
  return { value: q(H), figure: figureOf(H), text, detail };
}

function reserveOf(d: Record<string, unknown>, S: number, unit: string): ReserveInput {
  const q = (value: number) => amount(value, unit);
  const manual = d.safetyUsedManual === true;
  const manualMin = num(d, "safetyManualMin");
  const auto = num(d, "safetyAuto");
  const leadPart = num(d, "safetyLeadTimePart");
  const demandPart = num(d, "safetyDemandPart");
  const measured = d.leadTimeMeasured === true;
  const late = measured && (leadPart ?? 0) > 0;

  let text: string[];
  if (manual) text = ["Theo mức dự phòng tối thiểu của mặt hàng."];
  else if (S > 0) text = [late ? "Lượng hàng giữ thêm để hạn chế thiếu hàng khi bán nhiều hơn dự kiến hoặc giao hàng trễ." : "Lượng hàng giữ thêm để hạn chế thiếu hàng khi bán nhiều hơn dự kiến."];
  // A reserve of 0 is given a reason only when the parts it is worked out from say it.
  else text = demandPart === 0 && (!measured || leadPart === 0) ? ["Mức dự phòng tính được bằng 0."] : [];

  const lines: FormulaLine[] = [];
  const more: string[] = [];
  if (manual) {
    if (auto !== null) lines.push({ label: "Mức hệ thống tự tính", value: q(auto) });
    lines.push({ label: "Mức dự phòng tối thiểu của mặt hàng", value: q(manualMin ?? S) });
    more.push(`Hệ thống dùng mức cao hơn, nên áp dụng mức ${q(S)}.`);
    more.push("Mức tối thiểu lấy từ “Tồn tối thiểu muốn giữ” trong thiết lập sản phẩm.");
    more.push("Mức dự phòng này cũng được dùng để xác định thời điểm cần đặt hàng.");
  } else if (manualMin !== null && manualMin > 0 && auto !== null) {
    // An owner's minimum set but not used: said only as the server compared them.
    more.push(fmt(tenth(auto)) === fmt(tenth(manualMin))
      ? `Mức tự tính và mức tối thiểu của mặt hàng bằng nhau (${q(S)}).`
      : `Mức tự tính (${q(auto)}) cao hơn mức tối thiểu của mặt hàng (${q(manualMin)}), nên áp dụng mức tự tính.`);
  }
  const basis = basisOf(d, { S, manual, auto }, unit);
  return {
    value: q(S), figure: figureOf(S), text, manual,
    basis: basis || lines.length || more.length
      ? { lines, text: more, lead: basis?.lead ?? [], level: basis?.level ?? null, target: basis?.target ?? null, facts: basis?.facts ?? [], notes: basis?.notes ?? [] }
      : null,
  };
}

/** The calculated reserve's level, days and parts; for an owner's minimum in use, they are of the calculated one. */
function basisOf(d: Record<string, unknown>, n: { S: number; manual: boolean; auto: number | null }, unit: string) {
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
  const notes: string[] = [];
  if (showLead && demandPart !== null && demandPart > 0 && leadPart! > 0) {
    notes.push(`Hai số ${fmt(tenth(demandPart))} và ${fmt(tenth(leadPart!))} là thành phần dùng để tính dự phòng, không phải hai lượng hàng cộng trực tiếp.`);
  }
  // A reserve of 0 explained only by the parts the server worked out: the delivery part not worked out is not called 0.
  if (!n.manual && n.S <= 0 && demandPart === 0) notes.push(showLead && leadPart === 0 ? "Các thành phần dùng để tính đều bằng 0." : "Phần biến động nhu cầu tính được bằng 0.");
  if (!measured && receipts !== null && receipts < 5) notes.push("Chưa đủ dữ liệu nhận hàng để tính phần biến động thời gian giao.");
  if (window !== null) notes.push("Hệ thống xét biến động trong cả thời gian giao và khoảng cách giữa các lần đặt để tính lượng hàng cần giữ thêm.");
  // The level moves from the shop's only by the product's class, ranked by the profit it made (A one step up, C one down).
  if (level !== null && base !== null && level !== base) {
    const shop = `mức chung của cửa hàng (${fmt(base)}%)`;
    notes.push(level > base
      ? d.importance === "A" ? `Mặt hàng mang lại nhiều lợi nhuận nên có mức mục tiêu cao hơn ${shop}.` : `Mức này cao hơn ${shop}.`
      : d.importance === "C" ? `Mặt hàng mang lại ít lợi nhuận nên có mức mục tiêu thấp hơn ${shop}.` : `Mức này thấp hơn ${shop}.`);
  }
  return { lead: lead0, level: levelFact, target, facts, notes };
}

/**
 * From the gap to the quantity, by the path orderRounding finds: one line naming the rule that raised it, never the amount it
 * added. The source of the minimum (supplier or product setting) is not told by the server: said as the one applied.
 */
function termsOf(R: number, Q: number, minOrder: number | null, multiple: number | null, unit: string): { line: string; byTerms: boolean } | null {
  if (tenth(Q - R) <= 0) return null;
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const rounding = orderRounding(R, Q, minOrder, multiple, unit);
  if (rounding.kind === "steps") {
    const { byWhole, byMin, byMultiple, min, step } = rounding.path;
    if (byMin && byMultiple) return { line: `Theo quy cách đặt hàng, mỗi lần đặt ít nhất ${q(min)} và theo bội số ${q(step)}.`, byTerms: true };
    if (byMin) return { line: `Theo quy cách đặt hàng, mỗi lần đặt ít nhất ${q(min)}.`, byTerms: true };
    if (byMultiple) return { line: `Theo quy cách đặt hàng, số lượng đặt theo bội số ${q(step)}.`, byTerms: true };
    return byWhole ? { line: "Làm tròn lên đơn vị nguyên.", byTerms: false } : null;
  }
  return { line: "Theo quy cách đặt hàng và làm tròn.", byTerms: rounding.kind === "rules" };
}
