import type { Insight } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { readDay } from "../supply/supply-text";
import { shortDate } from "./describe-finding";
import { runsText, type DecisionCell, type DecisionOrder, type OrderDecision } from "./order-decision";
import type { QuantityFormula } from "./quantity-formula";
import { qtyText, stockFacts } from "./stock-summary";
import { DEMAND_BEYOND, DEMAND_FAILED } from "./why-order";

/**
 * "Vì sao cần nhập hàng?" told as it happens (tab 1, round 3, redone at Tuấn's request): now, if the order is placed today,
 * and after it lands. Each stage is read from what the opening and "Vì sao đề xuất nhập X?" already worked out (the
 * decision, the day-by-day walk of the server, the suggestion's own figures); nothing is worked out again. A stage that does
 * not happen is not told: no "if ordered today" without a suggestion, no "after it lands" without the suggestion's figures.
 */

export type StoryTone = "demand" | "goods" | "reserve" | "danger";
export type StoryRow = { label: string; value: string; tone?: StoryTone };
export type StoryLine = { text: string; tone?: "danger" | "ok" };

export type WhyStory = {
  now: {
    title: string;
    headline: string;
    empty: boolean;
    /** The day to order, the delivery time and the stock-out day, when the server's rule ties them. */
    timeline: { order: DecisionCell; lead: string; out: DecisionCell } | null;
    /** What happens without a further order, the goods on the way and any day only assumed; may hold **bold** parts. */
    lines: StoryLine[];
  };
  today: {
    title: string;
    landing: string;
    rows: StoryRow[];
    conclusion: StoryLine | null;
    /** Why the days until it lands are not told (still loading, not worked out, past the forecast). */
    note: { text: string; loading: boolean; retry: boolean } | null;
  } | null;
  after: {
    title: string;
    rows: StoryRow[];
    /** "Với lượng hàng còn trước ngày nhận, cần bổ sung khoảng **3,9 cái**."; null without the figures of one sum. */
    need: string | null;
    terms: string | null;
    qty: string;
  } | null;
};

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const r1 = (value: number) => Math.round(value * 10) / 10;

/** A quantity to a decimal; a positive one under a tenth is "dưới 0,1", never 0. */
function amount(value: number, unit: string): string {
  if (r1(value) === 0 && value > 1e-9) return `dưới 0,1 ${unit}`;
  return qtyText(r1(value), unit);
}

export function whyStory(finding: Insight, decision: OrderDecision, formula: QuantityFormula | null): WhyStory {
  const { supply, unit } = stockFacts(finding);
  const today = supply ? readDay(supply) : null;
  const card = decision.card;
  const order: DecisionOrder | null = card?.kind === "order" ? card : card?.kind === "todo" ? card.more : null;
  const more = card?.kind === "todo" || (card?.kind === "order" && card.title === "Đề xuất nhập thêm");

  // Now: what can be sold, what happens without a further order, the goods on the way and the risk they leave.
  const lines: StoryLine[] = [];
  let timeline: WhyStory["now"]["timeline"] = null;
  const timing = order?.timing ?? null;
  if (timing?.timeline) {
    const [first, lead, out] = timing.timeline;
    // The empty day is read on the strip itself, with the condition it holds under beneath it: not said again above.
    timeline = { order: first, lead: `Giao hàng ${lead.value}`, out };
  } else if (timing && card?.kind === "order") {
    if (timing.order) lines.push({ text: `${timing.order}.` });
    for (const line of timing.lines) lines.push({ text: line });
  } else if (card?.kind === "story") {
    for (const line of card.lines) lines.push({ text: line });
  }
  if (decision.covered) lines.push({ text: decision.covered });
  for (const line of decision.incoming) lines.push({ text: line });
  if (decision.mark) lines.push({ text: decision.mark });
  // A day only assumed for an order is said right beside what it decides.
  for (const line of decision.warning?.lines ?? []) lines.push({ text: line, tone: "danger" });

  const now = {
    title: `Hiện tại${today ? ` · ${shortDate(today)}` : ""}`,
    headline: decision.headline, empty: decision.headline.startsWith("Hiện không"), timeline, lines,
  };
  if (!order || !supply?.suggestion) return { now, today: null, after: null };

  // If ordered today: the day it lands, the days until then as the server walked them, and whether the goods last.
  const lead = supply.suggestion.leadTimeDays;
  const lands = supply.shortage ? supply.shortage.orderArrivalOffset : lead === null ? null : Math.max(1, lead);
  const landDay = today && lands !== null ? addDays(today, lands) : null;
  const window = decision.window;
  const ready = typeof window === "object" && window !== null && lands !== null && window.lands === lands ? window : null;
  const rows: StoryRow[] = [];
  let conclusion: StoryLine | null = null;
  let note: NonNullable<WhyStory["today"]>["note"] = null;
  if (ready) {
    rows.push({ label: ready.from === ready.to ? `Nhu cầu bán ngày ${shortDate(ready.from)}` : `Nhu cầu bán từ ${shortDate(ready.from)}–${shortDate(ready.to)}`, value: amount(ready.demand, unit) });
    if (r1(ready.arrived) > 0) rows.push({ label: "Hàng từ đơn đã đặt nhận trong thời gian này", value: amount(ready.arrived, unit) });
    if (r1(ready.writtenOff) > 0) rows.push({ label: "Hàng không còn bán được khi đến mốc xử lý", value: amount(ready.writtenOff, unit) });
    if (ready.short && ready.unmet > 0) rows.push({ label: "Số lượng có thể thiếu", value: amount(ready.unmet, unit), tone: "danger" });
    rows.push({ label: "Lượng còn trước khi nhận hàng", value: amount(ready.before, unit) });
  } else if (landDay) {
    if (window === "loading") note = { text: "Đang tính nhu cầu đến ngày nhận hàng…", loading: true, retry: false };
    else if (window === "failed") note = { text: DEMAND_FAILED, loading: false, retry: true };
    else if (window === "beyond") note = { text: DEMAND_BEYOND, loading: false, retry: false };
  }
  const runs = (supply.shortage?.ifOrdered?.periods ?? []).filter((run) => lands === null || run.fromOffset < lands);
  if (card?.kind === "todo") {
    // Beside a late order, what a further order does about the shortage it leaves, as the opening says it.
    if (timing?.conclusion) conclusion = { text: timing.conclusion, tone: runs.length > 0 ? "danger" : undefined };
  } else if (supply.shortage?.ifOrdered && runs.length > 0) conclusion = { text: runsText(runs), tone: "danger" };
  else if (!supply.shortage?.ifOrdered && supply.gapDays !== null && supply.gapDays > 0) {
    conclusion = { text: `Có thể thiếu hàng khoảng ${fmt(supply.gapDays)} ngày trước khi nhận hàng.`, tone: "danger" };
  } else if (ready?.short) {
    conclusion = { text: "Dự kiến thiếu hàng trước ngày nhận.", tone: "danger" };
  } else if (ready) {
    conclusion = r1(ready.before) > 0 || ready.before > 1e-9
      ? { text: `Dự kiến đủ hàng bán đến ngày nhận${more ? " đơn mới" : ""}.`, tone: "ok" }
      : { text: `Dự kiến vừa đủ hàng đến ngày nhận${more ? " đơn mới" : ""}; trước khi nhận không còn hàng.` };
  }
  const todayStage = {
    title: more ? "Nếu đặt thêm hôm nay" : "Nếu đặt hàng hôm nay",
    landing: landDay ? `Dự kiến nhận ${more ? "đơn mới" : "hàng"} ngày **${shortDate(landDay)}**.` : "Chưa xác định ngày nhận hàng.",
    rows: landDay ? rows : [], conclusion, note,
  };

  // After it lands: the period's sales and the reserve, what is still needed and the quantity, from the suggestion's sum.
  const raw = formula?.raw ?? null;
  const span = formula?.span ?? null;
  let after: WhyStory["after"] = null;
  if (formula) {
    const afterRows: StoryRow[] = [];
    let need: string | null = null;
    if (raw && formula.need) {
      // The goods there will be are the stock left before it lands, as told just above, only when nothing lands or leaves in
      // the period and the two readings agree; otherwise they are said as a figure of their own.
      const same = raw.I === 0 && raw.E === 0 && ready !== null && r1(ready.before) === r1(raw.P);
      afterRows.push({ label: "Nhu cầu bán dự kiến", value: amount(raw.D, unit), tone: "demand" });
      if (!same) afterRows.push({ label: "Hàng dự kiến có để bán", value: amount(raw.H, unit), tone: "goods" });
      afterRows.push({ label: "Tồn kho dự phòng cần giữ", value: qtyText(r1(raw.S), unit), tone: "reserve" });
      const gap = formula.need.figure.startsWith("dưới") ? `**${formula.need.value}**` : `khoảng **${formula.need.value}**`;
      need = same ? `Với lượng hàng còn trước ngày nhận, cần bổ sung ${gap}.` : `Cần bổ sung ${gap}.`;
    }
    after = {
      title: `Sau khi nhận ${more ? "đơn mới" : "hàng"}${span ? ` · ${shortDate(span.from)}–${shortDate(span.to)}` : ""}`,
      rows: afterRows, need, terms: raw ? formula.terms : null, qty: qtyText(formula.qty, unit),
    };
  }
  return { now, today: todayStage, after };
}
