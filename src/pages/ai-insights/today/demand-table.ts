import type { ForecastDetail } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";

export interface DemandRow {
  key: "d7" | "d14" | "d28";
  label: string;
  from: string;
  to: string;
  /** Expected sales over the window, in whole units. */
  expected: number;
  /** The range the sales are 80% likely to fall in; null when the forecast has no range. */
  low: number | null;
  high: number | null;
  /** Days of the window the shop is closed, when the forecast counts no sales. */
  closedDays: number;
  /** What the product usually sells over the window (each weekday's plain-day mean), in whole units; null when not given. */
  reference: number | null;
  versus: Versus | null;
}

/** The forecast next to the usual sales: about the same, or higher/lower by a share of the usual (null when the usual is 0). */
export type Versus = { kind: "EQUAL" } | { kind: "HIGHER" | "LOWER"; share: number | null };

/** Gaps this small are called equal, so the owner is not left to guess which of two near numbers is right. */
export const EQUAL_SHARE = 0.1;
export const EQUAL_UNITS = 1;

export function versusReference(expected: number, reference: number): Versus {
  const gap = expected - reference;
  if (Math.abs(gap) <= Math.max(EQUAL_UNITS, EQUAL_SHARE * reference)) return { kind: "EQUAL" };
  return { kind: gap > 0 ? "HIGHER" : "LOWER", share: reference > 0 ? Math.abs(gap) / reference : null };
}

export function versusText(versus: Versus): string {
  if (versus.kind === "EQUAL") return "tương đương";
  const share = versus.share === null ? "" : ` ${Math.round(versus.share * 100)}%`;
  return `dự báo ${versus.kind === "HIGHER" ? "cao hơn" : "thấp hơn"}${share}`;
}

export interface ClosedPeriod { from: string; to: string; note: string | null; days: number }

export interface DemandPlan {
  rows: DemandRow[];
  closed: ClosedPeriod[];
  closedDays: number;
  /** Units a day expected on the days the shop is open; only given when it is closed on some of the 28 days. */
  openPerDay: number | null;
}

const WINDOWS = [["d7", 7], ["d14", 14], ["d28", 28]] as const;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/** Days of `period` that fall between `from` and `to`, inclusive. */
function overlap(period: { from: string; to: string }, from: string, to: string): number {
  const start = period.from > from ? period.from : from;
  const end = period.to < to ? period.to : to;
  return end < start ? 0 : daysBetween(start, end) + 1;
}

/**
 * The expected sales over the next 7, 14 and 28 days, each with the range they are likely to fall in, and which of those days
 * the shop is closed. Everything is counted from the day after the last day of sales the forecast knows, as the forecast is.
 * Null when there is no forecast to read.
 */
export function buildDemandPlan(detail: ForecastDetail | null): DemandPlan | null {
  if (!detail || detail.status !== "OK" || !detail.asOf) return null;
  const { forecast, asOf } = detail;
  const first = addDays(asOf, 1);
  const last = addDays(asOf, 28);
  const closed: ClosedPeriod[] = (detail.closedRanges ?? [])
    .filter((range) => range.to >= first && range.from <= last)
    .map((range) => ({ from: range.from, to: range.to, note: range.note, days: overlap(range, first, last) }));
  const quantiles = forecast.details?.quantiles ?? null;
  const usual = forecast.details?.reference?.totals ?? null;

  const rows = WINDOWS.map(([key, days]): DemandRow => {
    const to = addDays(asOf, days);
    const expected = Math.round(forecast.totals[key]);
    const reference = usual ? Math.round(usual[key]) : null;
    return {
      key, label: `${days} ngày tới`, from: first, to, expected,
      low: quantiles ? Math.round(quantiles[key].p10) : null,
      high: quantiles ? Math.round(quantiles[key].p90) : null,
      closedDays: closed.reduce((sum, period) => sum + overlap(period, first, to), 0),
      reference, versus: reference === null ? null : versusReference(expected, reference),
    };
  });

  const closedDays = rows[2].closedDays;
  const daily = forecast.dailyRates;
  const open = 28 - closedDays;
  const openPerDay = closedDays > 0 && open > 0 && daily && daily.length >= 28 ? daily.slice(0, 28).reduce((sum, value) => sum + value, 0) / open : null;
  return { rows, closed, closedDays, openPerDay };
}

const DRIVER_REASONS: Record<string, string> = { promotion: "khuyến mãi sắp tới", events: "ngày lễ, sự kiện sắp tới", closure: "những ngày cửa hàng nghỉ", price: "lần đổi giá bán gần đây" };

/**
 * One sentence on the 14 days a suggestion is built on: whether the forecast is about the usual sales, and if not, what of
 * the known reasons pushes it that way. Null without a reference.
 */
export function referenceNote(plan: DemandPlan | null, details: NonNullable<ForecastDetail["forecast"]["details"]> | undefined): string | null {
  const row = plan?.rows.find((item) => item.key === "d14");
  if (!row || row.reference === null || !row.versus) return null;
  if (row.versus.kind === "EQUAL") return `Dự báo 14 ngày tới (${row.expected}) tương đương mức bán thường lệ (${row.reference}).`;
  const up = row.versus.kind === "HIGHER";
  const gap = `Dự báo 14 ngày tới (${row.expected}) ${versusText(row.versus).replace("dự báo ", "")} mức bán thường lệ (${row.reference})`;
  // Without the model the forecast is the 28-day mean, which also counts promotion days and every weekday alike.
  if (details?.selectionReason && details.selectionReason !== "MODEL") {
    return `${gap}, vì sản phẩm chưa đủ dữ liệu cho AI nên dự báo đang dùng trung bình 28 ngày gần nhất (tính cả ngày khuyến mãi, không phân biệt thứ trong tuần).`;
  }
  const reasons = (details?.drivers ?? []).filter((driver) => (driver.effect > 0) === up && DRIVER_REASONS[driver.key]).map((driver) => DRIVER_REASONS[driver.key]);
  if ((details?.factorMultipliers ?? []).slice(0, 14).some((value) => (up ? value > 1.02 : value < 0.98))) reasons.push("các yếu tố riêng đã kiểm chứng của cửa hàng");
  const why = reasons.length
    ? `chủ yếu do ${reasons.join(", ")}`
    : "không do khuyến mãi hay ngày lễ, mà theo diễn biến bán gần đây mô hình nhận thấy";
  return `${gap}, ${why}.`;
}

const shortDate = (day: string) =>`${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** "15–18/12" within a month, "28/12 – 02/01" across months, "15/12" for a single day. */
export function periodText(from: string, to: string): string {
  if (from === to) return shortDate(from);
  return from.slice(5, 7) === to.slice(5, 7) ? `${from.slice(8, 10)}–${shortDate(to)}` : `${shortDate(from)} – ${shortDate(to)}`;
}
