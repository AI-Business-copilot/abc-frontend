import { addDays } from "./chart-utils";
import type { Milestone } from "./milestones";
import { shortDay } from "./stock-chart-data";

export type ExpiryRow = { label: string; day: string; expected: number };
export type ExpiryStage = "PLAN" | "DISCOUNT" | "CLEARANCE";
/** The band of days a stage lasts, as the labels of its first and last day on the axis. */
export interface ExpiryBand { key: ExpiryStage; title: string; from: string; to: string }
/** A dot on the line: how many are expected to be left on a date that matters. */
export interface ExpiryMark { label: string; left: number; tone: "now" | "discount" | "clearance" | "bad" }

export interface ExpiryChartInput {
  lotQuantity: number;
  /** Units of the lot expected to be left when selling stops: at the handling mark when the thresholds are known, else on the expiry day. */
  atRiskQty: number;
  daysToExpiry: number;
  /** The day the alert was worked out; the days to expiry count from it. */
  startDay: string;
  /** Days before expiry at which a lot should be discounted and then handled; without them no stage is drawn. */
  thresholds?: { discountDays: number; clearanceDays: number } | null;
}

export interface ExpiryChartModel {
  rows: ExpiryRow[];
  bands: ExpiryBand[];
  marks: ExpiryMark[];
  milestones: Milestone[];
  expiryLabel: string;
  expiryDay: string;
  lotQuantity: number;
  leftAtExpiry: number;
  soldByExpiry: number;
  /** Sentences for the chart's text description. */
  keyDates: string[];
}

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 0 });
const round1 = (value: number) => Math.round(value * 10) / 10;
const STAGE_TITLES: Record<ExpiryStage, string> = { PLAN: "Lên kế hoạch", DISCOUNT: "Giảm giá", CLEARANCE: "Xử lý" };

/**
 * What is left of a lot until it expires, with the dates that matter: today, when to discount, the handling mark and
 * the expiry day, and how many are expected to be left at each. The shop stops selling a lot at its handling mark (what
 * is left goes back to the supplier or into quarantine), so the line goes straight from today's quantity to what is
 * left at the mark and stays flat after it; no day is claimed to sell a particular number. Without thresholds the lot
 * is taken to sell until it expires.
 * Nothing is drawn when the expiry day or the handling mark has passed, or when nothing is expected to sell.
 */
export function buildExpiryChart(input: ExpiryChartInput): ExpiryChartModel | null {
  const { lotQuantity, atRiskQty, daysToExpiry, startDay, thresholds } = input;
  if (!(lotQuantity > 0) || !(daysToExpiry >= 1)) return null;
  const left = Math.min(lotQuantity, Math.max(0, atRiskQty));
  const sold = lotQuantity - left;
  if (!(sold > 0)) return null;

  const valid = thresholds && thresholds.clearanceDays >= 0 && thresholds.discountDays > thresholds.clearanceDays ? thresholds : null;
  // A stage starts on the first day the days left fall to its threshold.
  const discountAt = valid ? daysToExpiry - valid.discountDays : null;
  const clearanceAt = valid ? daysToExpiry - valid.clearanceDays : null;
  // The last day the lot sells: the handling mark, else the expiry day. At or past the mark nothing sells any more.
  const sellUntil = clearanceAt ?? daysToExpiry;
  if (!(sellUntil >= 1)) return null;

  const dayOf = (offset: number) => addDays(startDay, offset);
  const leftAt = (offset: number) => round1(offset >= sellUntil ? left : lotQuantity - (sold * offset) / sellUntil);
  const rows: ExpiryRow[] = [];
  for (let offset = 0; offset <= daysToExpiry; offset += 1) rows.push({ label: shortDay(dayOf(offset)), day: dayOf(offset), expected: leftAt(offset) });

  const expiryDay = dayOf(daysToExpiry);

  const bands: ExpiryBand[] = [];
  if (valid && discountAt !== null && clearanceAt !== null) {
    const spans: Array<[ExpiryStage, number, number]> = [
      ["PLAN", 0, Math.min(discountAt, daysToExpiry + 1) - 1],
      ["DISCOUNT", Math.max(0, discountAt), Math.min(clearanceAt, daysToExpiry + 1) - 1],
      ["CLEARANCE", Math.max(0, clearanceAt), daysToExpiry],
    ];
    for (const [key, from, to] of spans) if (to >= from) bands.push({ key, title: STAGE_TITLES[key], from: shortDay(dayOf(from)), to: shortDay(dayOf(to)) });
  }

  const stageNow: ExpiryStage | null = valid ? (daysToExpiry > valid.discountDays ? "PLAN" : daysToExpiry > valid.clearanceDays ? "DISCOUNT" : "CLEARANCE") : null;
  const marks: ExpiryMark[] = [{ label: shortDay(dayOf(0)), left: lotQuantity, tone: "now" }];
  const milestones: Milestone[] = [
    { key: "now", day: dayOf(0), title: "Hôm nay", value: `Còn ${fmt(lotQuantity)} sản phẩm`, note: stageNow ? `Đang ở giai đoạn ${STAGE_TITLES[stageNow].toLowerCase()}` : undefined, tone: "now" },
  ];
  const keyDates = [`Lô còn ${fmt(lotQuantity)} sản phẩm, hết hạn ngày ${shortDay(expiryDay)}.`];
  const future: Array<{ at: number | null; key: "discount" | "clearance"; title: string; note: string }> = [
    { at: discountAt, key: "discount", title: "Mốc giảm giá", note: "nên bắt đầu khuyến mãi" },
    { at: clearanceAt, key: "clearance", title: "Mốc xử lý", note: "ngừng bán, trả nhà cung cấp hoặc cách ly" },
  ];
  for (const item of future) {
    if (item.at === null || item.at <= 0 || item.at >= daysToExpiry) continue;
    const remaining = leftAt(item.at);
    marks.push({ label: shortDay(dayOf(item.at)), left: remaining, tone: item.key });
    milestones.push({ key: item.key, day: dayOf(item.at), title: item.title, value: `Còn khoảng ${fmt(remaining)}`, note: item.note, tone: item.key });
    keyDates.push(`${item.title} ngày ${shortDay(dayOf(item.at))}: còn khoảng ${fmt(remaining)} sản phẩm.`);
  }
  marks.push({ label: shortDay(expiryDay), left, tone: "bad" });
  const atMark = clearanceAt !== null;
  milestones.push({
    key: "expiry", day: expiryDay, title: "Hết hạn", value: `Còn khoảng ${fmt(left)}`,
    note: left > 0 ? (atMark ? "không bán sau mốc xử lý" : "chưa bán được") : undefined, tone: "bad",
  });
  keyDates.push(
    `Nếu bán như hiện nay, ${atMark ? "đến mốc xử lý" : "đến hạn"} còn khoảng ${fmt(left)} sản phẩm chưa bán được.`,
    `Để bán hết ${atMark ? "trước mốc xử lý" : "kịp"} cần bán khoảng ${fmt(Math.ceil(lotQuantity / sellUntil))} sản phẩm mỗi ngày.`,
  );

  return { rows, bands, marks, milestones, expiryLabel: shortDay(expiryDay), expiryDay, lotQuantity, leftAtExpiry: left, soldByExpiry: sold, keyDates };
}
