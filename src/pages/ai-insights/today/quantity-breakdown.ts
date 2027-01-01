import type { SupplyView } from "@/api/ai-insights";
import { readDay } from "../supply/supply-text";

/**
 * The gap and the ordering terms of a suggestion, shared by the opening (orderTermsNote), "Vì sao đề xuất nhập X?"
 * (quantity-formula) and the plan: how the server rounds the gap to the quantity, said only as far as the stored gap tells.
 * The page of suggestions (Nhập hàng) keeps its own explanation (explain-replenishment); both read the same numbers.
 */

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
  | {
    kind: "steps"; reason: string | null; steps: Fact[]; notes: string[]; byRules: boolean; changed: boolean;
    /** The path itself: which rules raised the quantity and what it was after each (the same path the steps say). */
    path: { whole: number; afterMin: number; final: number; byWhole: boolean; byMin: boolean; byMultiple: boolean; min: number; step: number; wholeKnown: boolean };
  }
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
  return {
    kind: "steps", reason, steps, notes, byRules: byMin || byMultiple, changed: byWhole || byMin || byMultiple,
    path: { whole, afterMin, final, byWhole, byMin, byMultiple, min, step, wholeKnown: paths.every((path) => path.whole === whole) },
  };
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
/** A percentage as "19 trên 20", "9 trên 10", "97 trên 100". */
export function outOf(pct: number): string {
  const top = Math.round(pct * 10);
  const divisor = gcd(top, 1000) || 1;
  return `${top / divisor} trên ${1000 / divisor}`;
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
