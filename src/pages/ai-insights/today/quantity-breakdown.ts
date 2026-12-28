import type { SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { daysBetween, shopToday } from "../hide-utils";
import { readDay } from "../supply/supply-text";
import { shortDate } from "./describe-finding";
import { sellableSplit } from "./stock-summary";

/**
 * "Vì sao đề xuất nhập X?" of the stock alert, read from the numbers the server worked the suggestion with (nothing is
 * worked out again): first the gap and the quantity with the rule that took one to the other, the day the quantity is
 * counted for; then the gap from its parts (demand after the order lands, the reserve, the goods there will be), each with
 * its own detail; then the steps from the gap to the quantity.
 *
 * The page of suggestions (Nhập hàng) keeps its own explanation (explain-replenishment) for now; both read the same numbers.
 */

const tenth = (value: number) => Math.round(value * 10) / 10;
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const num = (details: Record<string, unknown> | null | undefined, key: string) => {
  const value = details?.[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

export type Fact = { label: string; value: string; note?: string };

/** The gap said as a figure: "Khoảng 2,3 cái", or "Dưới 0,1 cái" for a gap the server kept positive but rounded to 0. */
export type Amount = { prefix: "Khoảng" | "Dưới"; value: string; unit: string };

/**
 * From the gap to the quantity. "steps": the path the server took is certain (each rule said only when it raised the
 * quantity); "rules": the rules are known but the stored gap, rounded to a decimal, does not tell which of them raised it;
 * "unknown": nothing tells why the two differ.
 */
export type Rounding =
  | { kind: "steps"; reason: string | null; steps: Fact[]; notes: string[]; byRules: boolean; changed: boolean }
  | { kind: "rules"; rules: Fact[] }
  | { kind: "unknown" };

export const ROUNDING_UNKNOWN = "Chưa đủ thông tin để giải thích các bước điều chỉnh số lượng.";

export function amountOf(rawNeed: number, unit: string): Amount {
  return rawNeed > 0 ? { prefix: "Khoảng", value: fmt(rawNeed), unit } : { prefix: "Dưới", value: fmt(0.1), unit };
}

/**
 * The rounding the server does (whole number, then the minimum, then the multiple), worked back from the stored gap. The
 * gap is stored to one decimal, so every whole number it could have been is tried, and only those that end on the
 * quantity suggested are kept: the steps are said only when all of them take the same path.
 */
export function orderRounding(rawNeed: number | null, suggested: number, minOrder: number | null, multiple: number | null, unit: string): Rounding {
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const min = Math.max(1, minOrder ?? 1);
  const step = Math.max(1, multiple ?? 1);
  const rules: Fact[] = [];
  if (min > 1) rules.push({ label: "Số lượng đặt tối thiểu", value: q(min) });
  if (step > 1) rules.push({ label: "Bội số đặt hàng", value: q(step) });
  const fallback = (): Rounding => (rules.length ? { kind: "rules", rules } : { kind: "unknown" });
  if (rawNeed === null || rawNeed < 0) return fallback();
  // A suggestion exists only for a positive gap: the least whole number is 1.
  const low = Math.max(1, Math.ceil(rawNeed - 0.05 - 1e-9));
  const high = Math.max(1, Math.ceil(rawNeed + 0.05 - 1e-9));
  const paths: { whole: number; afterMin: number; final: number }[] = [];
  for (let whole = low; whole <= high; whole += 1) {
    const afterMin = Math.max(whole, min);
    const final = Math.ceil(afterMin / step) * step;
    if (final === suggested) paths.push({ whole, afterMin, final });
  }
  if (paths.length === 0) return fallback();
  // The rules must take every possible path the same way; the whole-number step is said only when all paths share it.
  const ways = new Set(paths.map((path) => `${path.afterMin > path.whole}|${path.afterMin}|${path.final > path.afterMin}`));
  if (ways.size > 1) return fallback();
  const { whole, afterMin, final } = paths[0];
  const byMin = afterMin > whole;
  const byMultiple = final > afterMin;
  const byWhole = paths.every((path) => path.whole === whole && path.whole !== rawNeed);
  if (!byWhole && !byMin && !byMultiple && suggested !== rawNeed) return fallback();
  const reason = byMin && byMultiple ? `Đặt tối thiểu ${q(min)} và theo bội số ${q(step)}.`
    : byMin ? `Số lượng đặt tối thiểu là ${q(min)}.`
      : byMultiple ? `Số lượng đặt phải là bội số của ${q(step)}.`
        : byWhole ? "Số lượng được làm tròn lên đơn vị nguyên."
          : null;
  const need = amountOf(rawNeed, unit);
  const steps: Fact[] = [{ label: "Lượng cần bổ sung", value: `${need.prefix} ${need.value} ${unit}` }];
  if (byWhole) steps.push({ label: "Làm tròn lên số nguyên", value: q(whole) });
  if (byMin) steps.push({ label: "Áp dụng số lượng tối thiểu", value: q(afterMin) });
  if (byMultiple) steps.push({ label: `Làm tròn lên theo bội số đặt hàng (${q(step)})`, value: q(final) });
  // The rules that did not raise it, for someone checking them against the supplier's terms.
  const notes: string[] = [];
  if (min > 1 && !byMin) notes.push(`Số lượng đặt tối thiểu là ${q(min)}; số lượng ${q(final)} đã phù hợp.`);
  if (step > 1 && !byMultiple) notes.push(`Bội số đặt hàng là ${q(step)}; số lượng ${q(final)} đã phù hợp.`);
  return { kind: "steps", reason, steps, notes, byRules: byMin || byMultiple, changed: byWhole || byMin || byMultiple };
}

export type QuantitySheet = {
  /** "Tính nhu cầu bán từ 02/01 đến 08/01 · 7 ngày". */
  period: string;
  demand: { value: number; facts: Fact[]; note: string };
  safety: { value: number; lines: string[]; basis: { facts: Fact[]; lines: string[] } | null };
  /** The stock left the day before the order lands, less lots reaching their mark in the period, plus goods landing in it. */
  have: { value: number; text: string | null; rows: Fact[]; total: Fact | null; lines: string[]; source: Fact[] };
  need: Amount;
  /** The figures shown, each rounded to a decimal, do not add up exactly to the gap the server worked out. */
  drift: boolean;
};

export type QuantityView = {
  qty: number;
  need: Amount | null;
  rounding: Rounding;
  /** The day the quantity is counted for: "Tính cho phương án đặt hôm nay (28/12)." and that another day may change it. */
  basis: string[];
  /** Null without the numbers of the sheet (an older suggestion): only the result is said. */
  sheet: QuantitySheet | null;
};

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
/** A percentage as "19 trên 20", "9 trên 10", "97 trên 100". */
export function outOf(pct: number): string {
  const top = Math.round(pct * 10);
  const divisor = gcd(top, 1000) || 1;
  return `${top / divisor} trên ${1000 / divisor}`;
}

/** The reserve: what it is for, then, a step further, the level aimed at and the days it is worked out over. */
function safetyOf(d: Record<string, unknown>, unit: string): QuantitySheet["safety"] {
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const value = num(d, "safetyStock") ?? 0;
  // The owner's minimum decided the reserve only when the server says so: then the model's level and days do not explain it.
  if (d.safetyUsedManual === true) {
    const set = num(d, "safetyManualMin") ?? value;
    const auto = num(d, "safetyAuto");
    return {
      value,
      lines: [auto !== null
        ? `Bạn đã đặt mức dự phòng tối thiểu là ${q(set)}, cao hơn mức hệ thống tính là ${q(auto)}.`
        : `Bạn đã đặt mức dự phòng tối thiểu là ${q(set)}, cao hơn mức hệ thống tính.`],
      basis: null,
    };
  }
  const lines = value > 0
    ? ["Lượng này giúp cửa hàng có hàng dự trữ khi bán nhiều hơn dự kiến hoặc hàng về trễ."]
    : ["Không cộng thêm lượng dự phòng vào đề xuất này."];
  if (value > 0 && (num(d, "safetyLeadTimePart") ?? 0) > 0) lines.push("Mức dự phòng này có tính đến những lần giao hàng trễ trước đây.");

  const level = num(d, "serviceLevelPct");
  const base = num(d, "baseServiceLevelPct");
  const window = num(d, "safetyWindowDays");
  const lead = num(d, "leadTimeDays");
  const review = num(d, "reviewPeriodDays");
  const facts: Fact[] = [];
  if (level !== null) facts.push({ label: "Mức đáp ứng mục tiêu", value: `${fmt(level)}%` });
  if (window !== null) {
    // The server's days are the delivery time plus the cycle (at least 1): said as such only when both add up to them.
    const parts = lead !== null && review !== null && lead >= 1 && review >= 1 && lead + review === window;
    facts.push({ label: "Thời gian tính rủi ro", value: `${fmt(window)} ngày`, note: parts ? `Gồm ${fmt(lead!)} ngày giao hàng và ${fmt(review!)} ngày giữa các lần đặt.` : undefined });
  }
  const basisLines: string[] = [];
  if (level !== null) {
    // The demand part is the level's quantile of the demand over those days less its mean: the level is the share of cases
    // the model expects the reserve to cover.
    const share = outOf(level);
    basisLines.push(`Phần dự phòng do nhu cầu được tính với mục tiêu đáp ứng lượng bán trong khoảng ${share} trường hợp theo mô hình dự báo. Đây không phải bảo đảm cửa hàng sẽ luôn đủ hàng.`);
    // The level moves from the shop's only by the product's profit class (A one step up, C one step down).
    if (base !== null && level !== base) {
      const importance = d.importance;
      const shop = `mức chung của cửa hàng (${fmt(base)}%)`;
      basisLines.push(level > base
        ? importance === "A" ? `Mặt hàng mang lại nhiều lợi nhuận nên có mức mục tiêu cao hơn ${shop}.` : `Mức này cao hơn ${shop}.`
        : importance === "C" ? `Mặt hàng mang lại ít lợi nhuận nên có mức mục tiêu thấp hơn ${shop}.` : `Mức này thấp hơn ${shop}.`);
    }
  }
  return { value, lines, basis: facts.length ? { facts, lines: basisLines } : null };
}

/**
 * Why the suggested quantity: always the suggestion itself (a quantity tried in the plan changes the plan, not this); null
 * without a suggestion to explain.
 */
export function quantityView(supply: SupplyView | null | undefined, unit = "cái", now = shopToday()): QuantityView | null {
  const suggestion = supply?.suggestion;
  if (!supply || !suggestion || suggestion.qty <= 0) return null;
  const d = suggestion.calculation ?? null;
  const rawNeed = num(d, "rawNeed");
  const rounding = orderRounding(rawNeed, suggestion.qty, suggestion.minOrderQty ?? num(d, "minOrderQty"), suggestion.orderMultiple ?? num(d, "orderMultiple"), unit);
  const need = rawNeed !== null && rawNeed >= 0 ? amountOf(rawNeed, unit) : null;
  // The day the server counted the suggestion for; without it no day is said, and today is not put in its place.
  const today = readDay(supply);
  const basis = today === null ? [] : [
    today === now ? `Tính cho phương án đặt hôm nay (${shortDate(today)}).` : `Tính cho phương án đặt ngày ${shortDate(today)}.`,
    "Nếu đặt vào ngày khác, số lượng có thể thay đổi.",
  ];
  return { qty: suggestion.qty, need, rounding, basis, sheet: d ? sheetOf(supply, d, today, unit) : null };
}

function sheetOf(supply: SupplyView, d: Record<string, unknown>, today: string | null, unit: string): QuantitySheet | null {
  const lands = num(d, "landsInDays");
  const review = num(d, "reviewPeriodDays");
  const demand = num(d, "demandAfterLanding");
  const whenLands = num(d, "stockWhenLands");
  const safety = num(d, "safetyStock");
  const rawNeed = num(d, "rawNeed");
  if (lands === null || review === null || review < 1 || demand === null || whenLands === null || safety === null || rawNeed === null || rawNeed < 0) return null;
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const landing = num(d, "landingInPeriod") ?? 0;
  // Lots still on hand when the order lands but reaching their handling mark before the next one do not meet that demand.
  const lotOut = num(d, "lotWriteOffInPeriod") ?? 0;
  const have = whenLands - lotOut + landing;
  const landsOn = today === null ? null : addDays(today, lands);
  const last = landsOn === null ? null : addDays(landsOn, review - 1);
  const day = (value: string) => shortDate(value);

  const demandFacts: Fact[] = [{ label: "Chu kỳ đặt hàng đang dùng", value: `${fmt(review)} ngày` }];
  if (landsOn) demandFacts.push({ label: "Đơn mới dự kiến nhận", value: day(landsOn) });

  const rows: Fact[] = [];
  let total: Fact | null = null;
  let text: string | null = null;
  const lines: string[] = [];
  if (landing === 0 && lotOut === 0) {
    text = landsOn
      ? `Dự kiến còn ${q(whenLands)} vào cuối ngày ${day(addDays(landsOn, -1))}, trước khi nhận đơn mới.`
      : `Dự kiến còn ${q(whenLands)} trước khi nhận đơn mới.`;
  } else {
    rows.push({ label: "Còn trước khi nhận đơn mới", value: q(whenLands) });
    if (landing > 0) rows.push({ label: "Hàng dự kiến nhận trong kỳ", value: `+${q(landing)}` });
    if (lotOut > 0) rows.push({ label: "Hàng còn lại khi đến mốc xử lý", value: `−${q(lotOut)}` });
    total = { label: "Hàng dự kiến có để bán trong kỳ", value: q(have) };
    lines.push(landsOn && last ? `Kỳ tính: ${day(landsOn)}–${day(last)}. Không tính đơn đang đề xuất.` : "Không tính đơn đang đề xuất.");
    if (lotOut > 0) lines.push(`Trong kỳ này, dự kiến còn ${q(lotOut)} chưa bán hết khi đến mốc xử lý. Số này không được tính vào hàng có thể bán.`);
  }
  // An order past its day is counted as landing tomorrow (before or within the period): a guess, said as one.
  if (today && supply.incoming.some((order) => order.overdue && !order.estimatedArrival && order.qty > 0)) lines.push(`Đơn quá ngày giao được tạm tính về sớm nhất ngày ${day(addDays(today, 1))}.`);
  // Past an estimate only: no day was promised, so it is not called overdue.
  if (today && supply.incoming.some((order) => order.overdue && order.estimatedArrival && order.qty > 0)) lines.push(`Đơn chưa có ngày giao đã qua ngày nhận ước tính; hệ thống tạm tính hàng về ngày ${day(addDays(today, 1))}.`);
  // An order without the supplier's day lands on a day the system works out (the order day + the delivery time); said
  // only for those landing before the period ends, so in the stock counted. One day is named; several are said to be guesses.
  if (today) {
    const guessed = new Set(supply.incoming
      .filter((order) => order.estimatedArrival && !order.overdue && order.qty > 0)
      .map((order) => Math.max(1, daysBetween(today, order.arrivalDate.slice(0, 10))))
      .filter((offset) => offset < lands + review));
    if (guessed.size === 1) lines.push(`Đơn chưa có ngày giao được tạm tính nhận vào ngày ${day(addDays(today, [...guessed][0]))}.`);
    else if (guessed.size > 1) lines.push("Ngày nhận của các đơn chưa có lịch giao là ngày hệ thống ước tính.");
  }
  // Sales the stock cannot meet before the order lands are lost, not ordered again: said only with such a shortage.
  if ((supply.shortage?.now.periods ?? []).some((period) => period.fromOffset < lands)) {
    lines.push("Nhu cầu không đáp ứng được trước ngày nhận không được cộng bù vào lượng nhập này.");
  }
  // Where what can be sold now comes from, only when lots at their mark are taken out of the stock.
  const { stock, sellable, atMark } = sellableSplit(supply);
  const source: Fact[] = atMark > 0
    ? [{ label: "Tồn kho chưa trừ hàng đến mốc xử lý", value: q(stock) }, { label: "Đã đến mốc xử lý", value: `−${q(atMark)}` }, { label: "Có thể bán hiện tại", value: q(sellable) }]
    : [];

  return {
    period: landsOn && last ? `Tính nhu cầu bán từ ${day(landsOn)} đến ${day(last)} · ${fmt(review)} ngày` : `Tính nhu cầu bán trong ${fmt(review)} ngày sau khi nhận hàng`,
    demand: { value: demand, facts: demandFacts, note: "Không tính nhu cầu trước khi nhận đơn mới." },
    safety: safetyOf(d, unit),
    have: { value: have, text, rows, total, lines, source },
    need: amountOf(rawNeed, unit),
    drift: Math.abs(tenth(demand) + tenth(safety) - tenth(have) - tenth(rawNeed)) > 1e-6,
  };
}

/** Why order now, moved under "Vì sao cần nhập hàng?": the goods on hand and on the way at or under the reorder point. */
export function reorderPointCheck(supply: SupplyView | null | undefined, unit = "cái"): { text: string; what: string; facts: Fact[]; note: string } | null {
  const d = supply?.suggestion?.calculation;
  if (!supply || !d) return null;
  const position = num(d, "position") ?? supply.sellableStock + supply.onOrder;
  const point = num(d, "reorderPoint");
  if (point === null || position > point) return null;
  return {
    text: "Tổng lượng hàng hiện có và đang về đã chạm hoặc thấp hơn mức cần đặt hàng, nên hệ thống đề xuất nhập thêm.",
    what: "Khi tổng lượng hàng hiện có và đang về chạm hoặc thấp hơn mức này, hệ thống đề xuất đặt thêm.",
    facts: [{ label: "Hàng hiện có và đang về", value: `${fmt(position)} ${unit}` }, { label: "Mức cần đặt hàng", value: `${fmt(point)} ${unit}` }],
    note: "Mức cần đặt hàng gồm nhu cầu bán trong thời gian chờ nhận hàng và tồn kho dự phòng.",
  };
}

/** The order is late: past the day it should have gone out, or due today and still not landing in time. */
export function lateOrderTiming(supply: SupplyView | null | undefined): string | null {
  const by = supply?.suggestion?.orderByDate?.slice(0, 10);
  const today = supply ? readDay(supply) : null;
  if (!supply || !by || today === null || by > today || supply.gapDays === null || supply.gapDays <= 0) return null;
  const gap = fmt(supply.gapDays);
  return by < today
    ? `Đã quá thời điểm nên đặt hàng. Dù đặt hôm nay, cửa hàng vẫn có thể thiếu hàng khoảng ${gap} ngày.`
    : `Dù đặt hàng hôm nay, cửa hàng vẫn có thể thiếu hàng khoảng ${gap} ngày trước khi nhận hàng.`;
}
