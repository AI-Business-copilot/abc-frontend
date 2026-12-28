import type { ForecastDetail, StockProjectionResult } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { shopToday } from "../hide-utils";
import { buildDemandPlan, periodText } from "./demand-table";
import { daySpan, type SalesOutlook } from "./forecast-summary";
import { qtyText } from "./stock-summary";
import type { WaitWindow } from "./why-order";

/**
 * The first block of the forecast tab, "Dự báo bán hàng", as data for the view: the 7, 14 and 28 days side by side (rounded
 * for counted goods only), the notes that change how they read, the exact figures and the two bases they are held against
 * deeper down, the weeks of the chart, and the line that carries over the waiting demand the alert tab showed. Nothing here
 * changes a figure the forecast gives: rounding is for reading only, a missing figure stays missing.
 */

const num = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const qty = (value: number, unit: string) => `${num(value)} ${unit}`;
const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);

/**
 * The units a product is sold in whole: the names the shops use, lowercased, without a note in brackets ("Chai (Bottle)").
 * The product data has no field that says whether a unit takes fractions, so only these are rounded; any other unit keeps
 * the exact figure.
 */
export const COUNT_UNITS: ReadonlySet<string> = new Set(["cái", "chiếc", "chai", "tuýp", "đôi", "hộp", "hũ", "thỏi", "cây", "miếng", "bảng", "gói", "sợi", "bộ", "bao"]);

export function isCountUnit(unit: string): boolean {
  return COUNT_UNITS.has(unit.replace(/\s*\(.*\)\s*$/, "").trim().toLocaleLowerCase("vi-VN"));
}

/** A figure as the overview reads it: "Khoảng 4 cái", "Dưới 1 cái", "0 cái"; `rounded` when it is not the exact figure. */
export interface ShownQty { lead: "Khoảng" | "Dưới" | null; figure: string; unit: string; rounded: boolean }

export function shownQty(value: number, unit: string): ShownQty {
  if (value === 0) return { lead: null, figure: "0", unit, rounded: false };
  if (!isCountUnit(unit)) return { lead: "Khoảng", figure: num(value), unit, rounded: false };
  const whole = Math.round(value);
  if (whole === 0) return { lead: "Dưới", figure: "1", unit, rounded: true };
  // "Rounded" against the figure the deeper table shows (one decimal), so 9,0 shown as 9 is not called rounded.
  return { lead: "Khoảng", figure: whole.toLocaleString("vi-VN"), unit, rounded: num(value) !== whole.toLocaleString("vi-VN") };
}

export const shownText = (shown: ShownQty) => `${shown.lead ? `${shown.lead} ` : ""}${shown.figure} ${shown.unit}`;

export interface SalesCell {
  key: "d7" | "d14" | "d28";
  days: number;
  /** "7 ngày tới" when the period starts today, else "Kỳ 7 ngày". */
  label: string;
  from: string;
  to: string;
  /** The forecast over the period, after every adjustment in use; null when the forecast lacks it. */
  value: number | null;
  shown: ShownQty | null;
  /** The p10–p90 range, rounded as everywhere, with the bounds as the forecast gives them; null when it has none. */
  range: { low: number; high: number; p10: number; p90: number } | null;
}

export interface SalesBlock {
  cells: SalesCell[];
  /** The one sentence under the cells. */
  note: string;
  approximate: boolean;
  /** Some overview figure is not the exact one: the deeper table says so once. */
  rounded: boolean;
  /** The closed days in the forecast period: one line under the cells, and the full list deeper when there are several. */
  closed: { line: string; list: string | null } | null;
}

const WINDOWS = [["d7", 7], ["d14", 14], ["d28", 28]] as const;

/**
 * The range of a period as the overview says it. Two bounds that round to the same figure read "Khoảng 3 cái", never
 * "3–3 cái", which would look certain.
 */
export function rangeText(range: { low: number; high: number }, unit: string): string {
  return range.low === range.high ? `Khoảng ${num(range.low)} ${unit}` : `${num(range.low)}–${num(range.high)} ${unit}`;
}

/** The range as the deeper table says it: bounds that round alike keep their own figures there (2,6–3,4 cái). */
export function rangeDetailText(range: { low: number; high: number; p10: number; p90: number }, unit: string): string {
  if (range.low !== range.high) return `${num(range.low)}–${num(range.high)} ${unit}`;
  return num(range.p10) === num(range.p90) ? `Khoảng ${num(range.p10)} ${unit}` : `${num(range.p10)}–${num(range.p90)} ${unit}`;
}

/** The three periods of a ready forecast; null without one (its reason is said instead, never three cells of 0). */
export function salesBlock(detail: ForecastDetail | null, unit: string): SalesBlock | null {
  if (!detail || detail.status !== "OK" || !detail.asOf) return null;
  const { asOf } = detail;
  const from = addDays(asOf, 1);
  const upcoming = from === shopToday();
  const totals = detail.forecast.totals as Partial<Record<"d7" | "d14" | "d28", number>> | undefined;
  const quantiles = detail.forecast.details?.quantiles ?? null;
  const cells = WINDOWS.map(([key, days]): SalesCell => {
    const raw = totals?.[key];
    const value = typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? raw : null;
    const band = quantiles?.[key];
    const range = band && Number.isFinite(band.p10) && Number.isFinite(band.p90) && band.p90 >= band.p10
      ? { low: Math.round(band.p10), high: Math.round(band.p90), p10: band.p10, p90: band.p90 } : null;
    return {
      key, days, label: upcoming ? `${days} ngày tới` : `Kỳ ${days} ngày`, from, to: addDays(asOf, days),
      value, shown: value === null ? null : shownQty(value, unit), range: value === null ? null : range,
    };
  });
  const ranged = cells.some((cell) => cell.range !== null);

  const plan = buildDemandPlan(detail);
  const periods = plan?.closed ?? [];
  let closed: SalesBlock["closed"] = null;
  if (periods.length === 1) {
    closed = { line: `Cửa hàng dự kiến nghỉ ${periodText(periods[0].from, periods[0].to)}. Dự báo đã tính đến lịch nghỉ này.`, list: null };
  } else if (periods.length > 1) {
    // Each closed day once, even where two ranges overlap.
    const days = new Set<string>();
    for (const period of periods) {
      for (let day = period.from; day <= period.to; day = addDays(day, 1)) if (day >= from && day <= addDays(asOf, 28)) days.add(day);
    }
    closed = {
      line: `Có ${days.size} ngày nghỉ trong kỳ dự báo. Dự báo đã tính đến lịch nghỉ này.`,
      list: `Ngày cửa hàng dự kiến nghỉ: ${periods.map((period) => periodText(period.from, period.to)).join(", ")}.`,
    };
  }

  return {
    cells,
    note: ranged ? "Dự báo nhu cầu nếu có đủ hàng để bán. Số bán thực tế có thể nằm ngoài khoảng dự kiến." : "Dự báo nhu cầu nếu có đủ hàng để bán.",
    approximate: ranged && !!detail.forecast.details?.warnings?.includes("FALLBACK_INTERVALS_APPROXIMATE"),
    rounded: cells.some((cell) => cell.shown?.rounded),
    closed,
  };
}

/* ------------------------------------------------------------------ the bases, deeper down */

export interface BaseLine { label: string; value: string; compare: string | null; note: string | null }

export interface SalesBases {
  title: string;
  expected: string;
  past: BaseLine | null;
  usual: BaseLine | null;
  /** The usual sales over 7 and 14 days, for the row on how the usual level is found. */
  usualShort: Array<{ label: string; value: string }>;
}

/**
 * The 28-day forecast against what sold before it and against the usual sales, each on its own. What sold is held against
 * the forecast only over the 28 days right before it, with no stock-out day known in them; with stock-out days its figure
 * stays, with the reason it may be lower than the demand, and no verdict. Null when there is neither base.
 */
export function salesBases(detail: ForecastDetail | null, outlook: SalesOutlook, unit: string): SalesBases | null {
  if (!detail || outlook.state !== "READY" || !outlook.next) return null;
  const { past, next, usual } = outlook;
  let pastLine: BaseLine | null = null;
  if (past) {
    const before = past.to === detail.asOf;
    const label = past.days >= 28 && before ? "Đã bán trong 28 ngày trước kỳ dự báo"
      : before ? `Đã bán trong ${past.days} ngày (${daySpan(past.from, past.to)})` : `Đã bán ${daySpan(past.from, past.to)}`;
    const note = outlook.stockoutDays !== null && outlook.stockoutDays > 0
      ? `Có ${outlook.stockoutDays} ngày hết hàng trong kỳ này, nên số bán ghi nhận có thể thấp hơn nhu cầu thực tế.` : null;
    pastLine = { label, value: qty(past.total, unit), compare: outlook.pastCompare?.text ?? null, note };
  }
  const usualLine: BaseLine | null = usual
    ? { label: "Mức bán ngày thường (ước tính cho 28 ngày)", value: qty(usual.total, unit), compare: usual.compare?.text ?? null, note: null } : null;
  if (!pastLine && !usualLine) return null;
  const reference = detail.forecast.details?.reference?.totals;
  const usualShort = usual && reference
    ? ([["d7", 7], ["d14", 14]] as const).filter(([key]) => Number.isFinite(reference[key])).map(([key, days]) => ({ label: `Ước tính cho ${days} ngày`, value: qty(reference[key], unit) }))
    : [];
  return {
    title: `Đối chiếu dự báo 28 ngày (${daySpan(next.from, next.to)})`,
    expected: qty(next.total, unit),
    past: pastLine, usual: usualLine, usualShort,
  };
}

/** What the row to the bases says it holds, by the bases there are. */
export function basesDescription(bases: SalesBases | null): { detail: string; bases: string | null } {
  if (!bases) return { detail: "Số lượng theo từng kỳ", bases: null };
  if (bases.past && bases.usual) return { detail: "Số lượng theo từng kỳ, số bán trước đây và mức bán ngày thường", bases: "Đối chiếu dự báo với số bán trước đây và mức bán ngày thường" };
  if (bases.past) return { detail: "Số lượng theo từng kỳ và số bán trước đây", bases: "Đối chiếu dự báo với số bán trước đây" };
  return { detail: "Số lượng theo từng kỳ và mức bán ngày thường", bases: "Đối chiếu dự báo với mức bán ngày thường" };
}

/* ------------------------------------------------------------------ the chart by week */

export interface WeekBar { key: string; from: string; to: string; actual: number | null; forecast: number | null; closedDays: number }

/**
 * Four weeks of sales before the forecast and its four weeks, each the sum of its own days, counted from the day the forecast
 * starts. Null unless every one of those days is there: the history ends on the last day the forecast knows and has no gap,
 * and the forecast gives a figure for each of its 28 days. Nothing is spread from a total or filled in.
 */
export function weekBars(history: Array<{ day: string; units: number }>, daily: number[] | null | undefined, asOf: string | null, closed: Array<{ from: string; to: string }> = []): WeekBar[] | null {
  if (!asOf || !daily || daily.length < 28 || !daily.slice(0, 28).every((value) => Number.isFinite(value) && value >= 0)) return null;
  const last = history.slice(-28);
  if (last.length < 28 || last[27].day !== asOf || !last.every((point, index) => point.day === addDays(asOf, index - 27) && Number.isFinite(point.units))) return null;
  const isClosed = (day: string) => closed.some((range) => day >= range.from && day <= range.to);
  const bars: WeekBar[] = [];
  for (let week = 0; week < 4; week++) {
    const days = last.slice(week * 7, week * 7 + 7);
    bars.push({ key: `h${week}`, from: days[0].day, to: days[6].day, actual: days.reduce((sum, point) => sum + point.units, 0), forecast: null, closedDays: 0 });
  }
  for (let week = 0; week < 4; week++) {
    const from = addDays(asOf, week * 7 + 1);
    const to = addDays(asOf, week * 7 + 7);
    let closedDays = 0;
    for (let day = from; day <= to; day = addDays(day, 1)) if (isClosed(day)) closedDays++;
    bars.push({ key: `f${week}`, from, to, actual: null, forecast: daily.slice(week * 7, week * 7 + 7).reduce((sum, value) => sum + value, 0), closedDays });
  }
  return bars;
}

/** The days of a week bar, "28/12–03/01". */
export const weekLabel = (bar: { from: string; to: string }) => `${dm(bar.from)}–${dm(bar.to)}`;

/* ------------------------------------------------------------------ the line from the alert tab */

/** The waiting demand the alert tab showed, carried to the forecast tab when the owner follows its link. */
export interface WaitContext { from: string; to: string; value: string }

const r1 = (value: number) => Math.round(value * 10) / 10;

/**
 * The waiting demand of the alert tab, only when it is read from this very forecast: the stock walk was worked out from the
 * forecast of the same day, starts on the forecast's first day, and its demand is that forecast's day by day (as the walk
 * rounds it). Anything else (another run, the average used without a forecast, a shifted start) gives no line.
 */
export function waitContext(window: WaitWindow | null, projection: StockProjectionResult | null | undefined, detail: ForecastDetail | null, unit: string): WaitContext | null {
  const walk = projection?.projection;
  const rates = detail?.forecast.dailyRates;
  if (!window || !walk || !detail || detail.status !== "OK" || !detail.asOf || !rates) return null;
  if (projection.forecastAsOf !== detail.asOf || window.from !== addDays(detail.asOf, 1)) return null;
  const offset = dayDiff(addDays(detail.asOf, 1), window.from);
  if (offset + window.lands > rates.length || window.lands > walk.demand.length) return null;
  for (let day = 0; day < window.lands; day++) {
    if (Math.abs(walk.demand[day] - r1(rates[offset + day])) > 1e-9) return null;
  }
  return { from: window.from, to: window.to, value: qtyText(r1(window.demand), unit) };
}

export const waitContextText = (context: WaitContext) => `Nhu cầu trong thời gian chờ hàng (${daySpan(context.from, context.to)}): khoảng **${context.value}**.`;
