import type { SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { daysBetween, shopToday } from "../hide-utils";
import { readDay } from "../supply/supply-text";
import { shortDate } from "./describe-finding";
import { sellableSplit } from "./stock-summary";

/**
 * "Vì sao đề xuất nhập X?" of the stock alert, read from the numbers the server worked the suggestion with (nothing is
 * worked out again): the days the order has to cover, a short sheet — demand plus reserve, minus the goods there will be,
 * the gap — each part with its own detail, then the supplier's rules that take the gap to the quantity suggested.
 *
 * The page of suggestions (Nhập hàng) keeps its own explanation (explain-replenishment) for now; both read the same numbers.
 */

const tenth = (value: number) => Math.round(value * 10) / 10;
const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const num = (details: Record<string, unknown>, key: string) => {
  const value = details[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

export type Fact = { label: string; value: string };
export type Milestone = { title: string; date: string; meaning: string };

export type QuantityBreakdown = {
  /** Layer 2, first: the days this order has to keep the shelf stocked. */
  intro: string;
  window: { from: string; to: string; next: string; days: number; label: string };
  demand: number;
  safety: number;
  /** Demand plus reserve. */
  total: number;
  /** The stock left the day before the order lands plus the goods landing in the days it covers. */
  have: number;
  /** What is short, before the supplier's rules. */
  need: number;
  /** The figures shown, each rounded to a decimal, do not add up exactly to the totals the server worked out. */
  roundingDrift: boolean;
  suggested: number;
  demandDetail: { text: string; facts: Fact[]; cycle: string; schedule: Milestone[]; scheduleNote: string };
  safetyDetail: { text: string; facts: Fact[]; windowNote: string | null; notes: string[] };
  haveDetail: { facts: Fact[]; lines: string[] };
  rounding: { headline: string; steps: Fact[]; notes: string[] };
};

/** From the gap to the quantity: the whole number, the minimum order, the multiple, saying only the rules that raised it. */
export function roundingOf(rawNeed: number, suggested: number, minOrder: number | null, multiple: number | null, unit: string): QuantityBreakdown["rounding"] {
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const whole = Math.ceil(rawNeed - 1e-9);
  const afterMin = Math.max(whole, Math.max(1, minOrder ?? 1));
  const step = Math.max(1, multiple ?? 1);
  const final = Math.ceil(afterMin / step) * step;
  // The stored gap is rounded to one decimal, so the steps cannot always be worked out again from it. Then only the two are
  // said, and the supplier's rules are named only when even the largest whole number the gap could be is below the quantity.
  if (final !== suggested) {
    const rules = suggested > Math.ceil(rawNeed + 0.05 - 1e-9);
    return {
      headline: rules ? `Cần bổ sung ${q(rawNeed)}, điều chỉnh lên ${q(suggested)} theo quy định đặt hàng của nhà cung cấp.` : `Số lượng cần bổ sung khoảng ${q(rawNeed)}. Số lượng đề xuất nhập là ${q(suggested)}.`,
      steps: [], notes: [],
    };
  }
  const byWhole = whole !== rawNeed;
  const byMin = afterMin > whole;
  const byMultiple = final > afterMin;
  const headline = byMin && byMultiple ? "Số lượng đề xuất được điều chỉnh theo mức đặt tối thiểu và bội số đặt hàng của nhà cung cấp."
    : byMin ? `Nhà cung cấp yêu cầu đặt tối thiểu ${q(afterMin)}.`
      : byMultiple ? `Số lượng đặt phải là bội số của ${q(step)}, nên đề xuất được tăng lên ${q(final)}.`
        : byWhole ? `Cần bổ sung ${q(rawNeed)}, làm tròn lên ${q(whole)}.`
          : "Số lượng đề xuất bằng số lượng cần bổ sung.";
  const steps: Fact[] = [{ label: "Lượng cần bổ sung", value: q(rawNeed) }];
  if (byWhole) steps.push({ label: "Làm tròn lên số nguyên", value: q(whole) });
  if (byMin) steps.push({ label: "Áp dụng số lượng tối thiểu", value: q(afterMin) });
  if (byMultiple) steps.push({ label: `Làm tròn lên theo bội số đặt hàng (${q(step)})`, value: q(final) });
  const notes: string[] = [];
  if (step > 1 && !byMultiple && steps.length > 1) notes.push(`Số lượng ${q(final)} cũng đúng bội số đặt hàng là ${q(step)}, nên không cần tăng thêm.`);
  return { headline, steps, notes };
}

/** A service level said as cases: 90 → "9 trên 10", 95 → "19 trên 20", 97 → "97 trên 100". */
export function outOf(level: number): string {
  if (level % 10 === 0) return `${level / 10} trên 10`;
  if (level % 5 === 0) return `${level / 5} trên 20`;
  return `${level} trên 100`;
}

/** The reserve: what it is for, the days it is worked out for, the level aimed at and why that level. */
function safetyOf(d: Record<string, unknown>, unit: string): QuantityBreakdown["safetyDetail"] {
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const value = num(d, "safetyStock") ?? 0;
  const lead = num(d, "leadTimeDays");
  const review = num(d, "reviewPeriodDays");
  const window = num(d, "safetyWindowDays");
  const level = num(d, "serviceLevelPct");
  const base = num(d, "baseServiceLevelPct");
  const manual = d.safetyUsedManual === true;
  const auto = num(d, "safetyAuto");
  const facts: Fact[] = [];
  if (lead !== null) facts.push({ label: "Thời gian giao hàng", value: `${fmt(lead)} ngày` });
  if (review !== null) facts.push({ label: "Chu kỳ đặt hàng", value: `${fmt(review)} ngày` });
  if (window !== null) facts.push({ label: "Khoảng thời gian tính rủi ro thiếu hàng", value: `${fmt(window)} ngày` });
  if (level !== null && !manual) facts.push({ label: "Mức đáp ứng mục tiêu", value: `${level}%` });
  const notes: string[] = [];
  if (!manual) {
    notes.push("Hệ thống tính lượng dự phòng dựa trên mức biến động của nhu cầu bán và rủi ro giao hàng trễ.");
    if ((num(d, "safetyLeadTimePart") ?? 0) > 0) notes.push("Lượng dự phòng còn tính đến những lần nhà cung cấp giao hàng trễ trước đây.");
    if (level !== null) {
      // The level is the quantile of the demand over the reserve's days: the demand part covers that many cases in the model.
      notes.push(`Hệ thống tính phần dự phòng do nhu cầu với mục tiêu đủ đáp ứng số bán trong khoảng ${outOf(level)} trường hợp theo mô hình dự báo.`);
      notes.push("Đây là mục tiêu tính toán, không bảo đảm cửa hàng sẽ không hết hàng trên thực tế.");
      // The class moves the shop's level a step; at the end of the levels it cannot, and the product keeps the shop's.
      if (base !== null) {
        notes.push(level > base ? "Mặt hàng thuộc nhóm mang lại nhiều lợi nhuận nên được đặt mức đáp ứng mục tiêu cao hơn mức chung của cửa hàng."
          : level < base ? "Mặt hàng thuộc nhóm mang lại ít lợi nhuận hơn nên được đặt mức đáp ứng mục tiêu thấp hơn mức chung của cửa hàng."
            : "Mức đáp ứng mục tiêu theo mức chung của cửa hàng.");
      }
    }
  }
  return {
    text: manual && auto !== null
      ? `Áp dụng mức dự phòng bạn đã đặt là ${q(value)}, cao hơn mức hệ thống tính được là ${q(auto)}.`
      : "Đây là lượng hàng giữ thêm ngoài nhu cầu bán dự kiến, giúp hạn chế nguy cơ thiếu hàng.",
    facts,
    windowNote: window !== null ? `${fmt(window)} ngày là khoảng thời gian dùng để tính lượng dự phòng, không phải nhu cầu bán được cộng thêm vào số lượng nhập.` : null,
    notes,
  };
}

/**
 * The breakdown of the suggested quantity; null without a suggestion counted from the day the order lands or without the
 * numbers of the sheet (the older explanation is said then).
 */
export function quantityBreakdown(supply: SupplyView | null | undefined, unit = "cái"): QuantityBreakdown | null {
  const suggestion = supply?.suggestion;
  const d = suggestion?.calculation;
  if (!supply || !suggestion || suggestion.qty <= 0 || !d) return null;
  const lands = num(d, "landsInDays");
  const review = num(d, "reviewPeriodDays");
  const demand = num(d, "demandAfterLanding");
  const whenLands = num(d, "stockWhenLands");
  const safety = num(d, "safetyStock");
  const rawNeed = num(d, "rawNeed");
  if (lands === null || review === null || review < 1 || demand === null || whenLands === null || safety === null || rawNeed === null) return null;
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const lead = num(d, "leadTimeDays") ?? lands;
  const landing = num(d, "landingInPeriod") ?? 0;
  // Lots still on hand when the order lands but reaching their handling mark before the next one do not meet that demand.
  const lotOut = num(d, "lotWriteOffInPeriod") ?? 0;
  const have = whenLands - lotOut + landing;
  const today = readDay(supply) ?? shopToday();
  const landsOn = addDays(today, lands);
  const next = addDays(landsOn, review);
  const last = addDays(next, -1);
  const day = (value: string) => shortDate(value);
  // The server's own total: kept as it is, the sheet says so when the rounded figures above it do not add up exactly.
  const total = num(d, "target") ?? demand + safety;

  const schedule: Milestone[] = lead >= 1 ? [
    { title: "Đặt đợt 1", date: day(today), meaning: "Đặt hàng hôm nay" },
    { title: "Nhận đợt 1", date: day(landsOn), meaning: `Sau ${fmt(lead)} ngày giao hàng` },
    { title: "Đặt đợt 2", date: day(addDays(today, review)), meaning: `Sau ${fmt(review)} ngày kể từ ngày đặt đợt 1, theo chu kỳ ban đầu` },
    { title: "Nhận đợt 2", date: day(next), meaning: `Sau ${fmt(lead)} ngày giao hàng kể từ ngày đặt đợt 2` },
  ] : [];

  // The goods the stock before landing already counts (landing before that day; an overdue order is taken as tomorrow).
  const before = supply.incoming.some((order) => order.qty > 0 && Math.max(1, daysBetween(today, order.arrivalDate.slice(0, 10))) < lands);
  const { stock, sellable, atMark } = sellableSplit(supply);
  const haveLines: string[] = [];
  haveLines.push(`Hệ thống tính lượng hàng còn lại đến hết ngày ${day(addDays(landsOn, -1))}, sau khi trừ số bán dự kiến và cộng hàng dự kiến nhận trong thời gian này.`);
  if (whenLands <= 0 && sellable > 0) haveLines.push("Dự kiến hàng hiện có sẽ bán hết trước khi đơn mới về. Nhu cầu không đáp ứng được trong thời gian hết hàng không được cộng bù vào số lượng nhập lần này.");
  if (before) haveLines.push(`Số lượng ${q(whenLands)} đã tính cả hàng từ các đơn dự kiến nhận trước ngày ${day(landsOn)}.`);
  if (landing > 0) {
    haveLines.push(`Có thêm ${q(landing)} từ các đơn dự kiến nhận trong giai đoạn ${day(landsOn)}–${day(last)}.`);
  } else haveLines.push("Không có đơn đang về trong kỳ cần đáp ứng.");
  // Lots taken out before the order lands are already out of the stock left then: only those reaching their mark in the period.
  if (lotOut > 0) haveLines.push(`Trong kỳ cần đáp ứng nhu cầu bán, dự kiến còn ${q(lotOut)} chưa bán hết khi đến mốc xử lý. Hệ thống không tính số hàng này vào lượng hàng có thể bán trong kỳ.`);
  // stock − at mark = can be sold now; then left before the order lands + landing in the period − reaching the mark = to sell.
  // The stock figure is on hand less damaged and unusable goods, not every unit in the shop: named for what it leaves in.
  const haveFacts: Fact[] = atMark > 0
    ? [{ label: "Tồn kho chưa trừ hàng đến mốc xử lý", value: q(stock) }, { label: "Đã đến mốc xử lý", value: `−${q(atMark)}` }, { label: "Có thể bán hiện tại", value: q(sellable) }]
    : [{ label: "Có thể bán hiện tại", value: q(sellable) }];
  haveFacts.push({ label: "Dự kiến còn trước khi nhận đơn mới", value: q(whenLands) });
  if (landing > 0) haveFacts.push({ label: "Hàng đang về trong kỳ cần đáp ứng", value: `+${q(landing)}` });
  if (lotOut > 0) haveFacts.push({ label: "Phần chưa bán hết khi đến mốc xử lý trong kỳ", value: `−${q(lotOut)}` });
  haveFacts.push({ label: "Hàng dự kiến có để bán trong kỳ", value: q(have) });

  return {
    intro: `Đợt nhập này cần giúp cửa hàng đủ bán từ khi nhận hàng ngày **${day(landsOn)}** đến trước khi đợt hàng tiếp theo dự kiến về ngày **${day(next)}**.`,
    window: { from: day(landsOn), to: day(last), next: day(next), days: review, label: `Ngày ${day(landsOn)}–${day(last)} · ${fmt(review)} ngày bán hàng` },
    demand, safety, total, have, need: rawNeed, suggested: suggestion.qty,
    roundingDrift: Math.abs(tenth(demand) + tenth(safety) - tenth(total)) > 1e-6 || Math.abs(tenth(total) - tenth(have) - tenth(rawNeed)) > 1e-6,
    demandDetail: {
      text: `Dự kiến bán ${q(demand)} từ ${day(landsOn)} đến ${day(last)}. Đây là khoảng thời gian cần đủ hàng trước khi đợt nhập tiếp theo dự kiến về.`,
      facts: [{ label: "Thời gian giao hàng", value: `${fmt(lead)} ngày` }, { label: "Chu kỳ đặt hàng", value: `${fmt(review)} ngày` }],
      cycle: `Cửa hàng dự kiến đặt hàng mỗi ${fmt(review)} ngày một lần. Vì vậy, lượng hàng của đợt này được tính để đáp ứng nhu cầu bán trong ${fmt(review)} ngày trước khi đợt hàng tiếp theo dự kiến về.`,
      schedule,
      scheduleNote: "Đây là lịch minh họa theo chu kỳ đặt hàng dùng để tính đề xuất. Lịch đặt hàng theo số lượng bạn chọn nằm ở mục Kế hoạch nhập hàng.",
    },
    safetyDetail: safetyOf(d, unit),
    haveDetail: {
      facts: haveFacts,
      lines: haveLines,
    },
    rounding: roundingOf(rawNeed, suggestion.qty, suggestion.minOrderQty ?? num(d, "minOrderQty"), suggestion.orderMultiple ?? num(d, "orderMultiple"), unit),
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
