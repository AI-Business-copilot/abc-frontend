import type { ForecastDetail, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { readDay } from "../supply/supply-text";
import { buildDemandPlan, periodText, versusReference } from "./demand-table";
import { daySpan } from "./forecast-summary";
import { qtyText } from "./stock-summary";
import type { WaitWindow } from "./why-order";

/**
 * The first block of the forecast tab, "Dự báo bán hàng" (round 3): the 28 days first with their range, the 7 and 14 days in
 * a line, then the two bases the 28 days are held against, each with its own verdict where it may be given, and the chart
 * right under them. A product that sold nothing and is expected to sell nothing reads in three lines. Nothing here changes a
 * figure the forecast gives: figures are shown to one decimal, a missing figure stays missing, 0 is only a real 0.
 */

const r1 = (value: number) => Math.round(value * 10) / 10;
const dayDiff = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const count = (value: unknown) => (finite(value) && value >= 0 ? value : null);

/** A forecast figure to one decimal, ",0" dropped; a positive amount under a tenth is said so, never 0. */
export function amountText(value: number): string {
  if (value === 0) return "0";
  if (r1(value) === 0) return "dưới 0,1";
  return r1(value).toLocaleString("vi-VN", { maximumFractionDigits: 1 });
}
export const amount = (value: number, unit: string) => `${amountText(value)} ${unit}`;

/**
 * The 28-day range: whole bounds, or a decimal when both round to the same whole figure, or one figure when they are alike
 * even then ("3–3" would look certain). A range above 0 is never said as 0.
 */
export function rangeText(p10: number, p90: number, unit: string): string {
  const low = Math.round(p10);
  const high = Math.round(p90);
  if (low !== high) return `${low.toLocaleString("vi-VN")}–${high.toLocaleString("vi-VN")} ${unit}`;
  const a = amountText(p10);
  const b = amountText(p90);
  return a === b ? `${a} ${unit}` : `${a}–${b} ${unit}`;
}

export interface BaseRow {
  key: "past" | "usual";
  /** The base the 28 days are held against, as the heading of its own part: "So với 28 ngày vừa qua". */
  title: string;
  label: string;
  value: string;
  /** The verdict against this base, naming it ("Dự kiến bán nhiều hơn khoảng 25% so với kỳ trước."); null when none may be given. */
  remark: string | null;
  /** What changes how the base reads, said right under it. */
  notes: string[];
}

export interface SalesForecast {
  kind: "READY" | "ZERO";
  /** "Dự kiến bán trong 28 ngày tới · 01/01–28/01", or "… trong kỳ 28 ngày · 28/12–24/01" when it does not start today. */
  label: string;
  /** The 28 days, or null when the forecast lacks them (then `missing` says so). */
  main: string | null;
  missing: string | null;
  /** The 28-day range; `note` only when the range is an approximation (what any range means is in the guide). */
  range: { label: string; text: string; note: string | null } | null;
  /** "7 ngày đầu: 10,9 chai" and "14 ngày đầu: 18 chai", what there is of them. */
  short: string[];
  /** The method when it is not the model: said beside the result. */
  method: string | null;
  /** An old forecast: what that means for the figures, said above them. */
  stale: string[];
  closed: string | null;
  compare: { rows: BaseRow[]; empty: string | null } | null;
  /** The zero case: the lines under its figure. */
  zero: string[];
}

const PAST_LIMIT = {
  out: (out: number, unknown: number | null) => unknown !== null && unknown > 0
    ? `Có ${out} ngày hết hàng và chưa xác minh tình trạng của ${unknown} ngày khác trong kỳ, số bán ghi nhận có thể thấp hơn nhu cầu thực tế.`
    : `Có ${out} ngày hết hàng trong kỳ, số bán ghi nhận có thể thấp hơn nhu cầu thực tế.`,
  unknown: (days: number) => `Chưa xác minh tình trạng hết hàng của ${days} ngày.`,
  none: "Chưa đủ thông tin hết hàng để nhận xét theo số đã bán.",
};

/** How the 28 days are said against each base: more or less than the period before, higher or lower than the usual level. */
const BASE_WORDS = {
  past: { name: "kỳ trước", more: "nhiều", less: "ít" },
  usual: { name: "mức ngày thường", more: "cao", less: "thấp" },
} as const;

/**
 * The forecast against a base, naming it, by the same rule as everywhere (within 10% or 1 unit is about the same); none against 0.
 * The verdict ("nhiều hơn khoảng 25%", "gần bằng") is what the view makes stand out.
 */
function remarkOn(next: number, base: number, key: BaseRow["key"]): string | null {
  if (!(base > 0)) return null;
  const words = BASE_WORDS[key];
  const versus = versusReference(next, base);
  if (versus.kind === "EQUAL") return `Dự kiến bán gần bằng ${words.name}.`;
  if (versus.share === null) return null;
  const share = Math.round(versus.share * 100);
  return `Dự kiến bán ${versus.kind === "HIGHER" ? words.more : words.less} hơn khoảng ${share}% so với ${words.name}.`;
}

/** The 28 days of sales right before the forecast, when the history holds every one of them in a row. */
function pastDays(detail: ForecastDetail): { days: Array<{ day: string; units: number }>; whole: boolean } {
  const asOf = detail.asOf!;
  const last = detail.history.slice(-28);
  const inRow = last.every((point, index) => point.day === addDays(asOf, index - last.length + 1) && finite(point.units));
  return { days: inRow ? last : [], whole: inRow && last.length === 28 };
}

function averaged(detail: ForecastDetail): string | null {
  if (detail.forecast.model === "MEAN_28") return "Dự báo theo mức bán trung bình 28 ngày gần đây.";
  const reason = detail.forecast.details?.selectionReason;
  return reason && reason !== "MODEL" ? "Dự báo theo mức bán gần đây." : null;
}

/**
 * The closed days are the shop's list as it stands, not kept with the forecast: never said to be in it (the same count is
 * not the same days). A forecast made with no closed day says so; one that counted another number of days, that they differ.
 */
function closedLine(detail: ForecastDetail, days: string, count: number): string {
  const closure = detail.forecast.details?.factorMeasurements?.find((state) => state.key === "closure");
  const listed = `Lịch nghỉ hiện được khai báo: ${days}.`;
  if (closure?.status === "ABSENT") return `${listed} Bản dự báo được lập khi chưa có lịch nghỉ này.`;
  if (closure && typeof closure.closedDays === "number" && closure.closedDays !== count) return `${listed} Lịch nghỉ hiện tại khác với thông tin dùng khi lập dự báo.`;
  return listed;
}

/** The view of block 1 for a forecast that is ready; null without one (its state is said by the tab). */
export function salesForecast(detail: ForecastDetail | null, unit: string, today: string): SalesForecast | null {
  if (!detail || detail.status !== "OK" || !detail.asOf) return null;
  const { asOf, forecast } = detail;
  const details = forecast.details;
  const from = addDays(asOf, 1);
  const to = addDays(asOf, 28);
  const upcoming = from === today;
  const label = `Dự kiến bán trong ${upcoming ? "28 ngày tới" : "kỳ 28 ngày"} · ${daySpan(from, to)}`;
  const totals = forecast.totals as Partial<Record<"d7" | "d14" | "d28", number>> | undefined;
  const total = (key: "d7" | "d14" | "d28") => { const value = totals?.[key]; return finite(value) && value >= 0 ? value : null; };
  const d7 = total("d7");
  const d14 = total("d14");
  const d28 = total("d28");
  const method = averaged(detail);

  const stale: string[] = [];
  if (detail.stale) stale.push("Dự báo chưa cập nhật.");
  if (to < today) stale.push("Kỳ dự báo này đã kết thúc. Nên cập nhật trước khi sử dụng.");
  else if (from < today) {
    stale.push("Kết quả này bao gồm cả những ngày đã qua.");
    if (detail.stale) stale.push("Nên phân tích lại trước khi quyết định nhập hàng.");
  } else if (detail.stale) stale.push("Nên phân tích lại trước khi quyết định nhập hàng.");

  const band = details?.quantiles?.d28;
  const validBand = band && finite(band.p10) && finite(band.p90) && band.p90 >= band.p10 && band.p10 >= 0 ? band : null;
  const approximate = !!details?.warnings?.includes("FALLBACK_INTERVALS_APPROXIMATE");

  const plan = buildDemandPlan(detail);
  const periods = plan?.closed ?? [];
  // A period over is not given the shop's list of today.
  const closed = periods.length && to >= today ? closedLine(detail, periods.map((period) => periodText(period.from, period.to)).join(", "), plan!.closedDays) : null;

  const out = count(details?.stockoutDays28);
  const unknown = count(details?.unknownStockoutDays28);
  const past = pastDays(detail);
  const sold = past.days.reduce((sum, point) => sum + point.units, 0);

  // A product that sold nothing over the 28 days and is expected to sell nothing at all: three lines, the chart folded.
  const daily = forecast.dailyRates ?? [];
  const allZero = d7 === 0 && d14 === 0 && d28 === 0 && daily.length >= 28 && daily.slice(0, 28).every((value) => value === 0)
    && (!band || (band.p10 === 0 && band.p90 === 0));
  if (allZero && past.whole && sold === 0) {
    const zero = ["28 ngày trước chưa ghi nhận số bán."];
    if (method) zero.push(method);
    const limit = out !== null && out > 0 ? PAST_LIMIT.out(out, unknown) : out === 0 && unknown !== null && unknown > 0 ? PAST_LIMIT.unknown(unknown) : out === null || unknown === null ? "Chưa xác minh tình trạng hết hàng trong 28 ngày này." : null;
    if (limit) zero.push(limit);
    return { kind: "ZERO", label, main: amount(0, unit), missing: null, range: null, short: [], method: null, stale, closed, compare: null, zero };
  }

  const short = [d7 !== null ? `7 ngày đầu: ${amount(d7, unit)}` : null, d14 !== null ? `14 ngày đầu: ${amount(d14, unit)}` : null].filter((line): line is string => line !== null);
  const range = d28 !== null && validBand ? {
    label: approximate ? "Khoảng ước tính" : "Khoảng dự báo",
    text: rangeText(validBand.p10, validBand.p90, unit),
    note: approximate ? "Khoảng này chỉ là ước lượng gần đúng." : null,
  } : null;

  // The bases, held against the 28 days only.
  let compare: SalesForecast["compare"] = null;
  if (d28 !== null) {
    const rows: BaseRow[] = [];
    let pastRemark: string | null = null;
    if (past.days.length > 0) {
      const span = daySpan(past.days[0].day, past.days[past.days.length - 1].day);
      const notes: string[] = [];
      if (!past.whole) {
        notes.push(`Lịch sử bán mới có ${past.days.length} ngày, chưa đủ 28 ngày để đối chiếu.`);
        if (out !== null && out > 0) notes.push(PAST_LIMIT.out(out, unknown));
      } else if (method) {
        // The recent average is worked out from these very sales: no verdict against them, but a known stock-out is said,
        // since it bears on what the sales (and so the average) mean.
        if (out !== null && out > 0) notes.push(PAST_LIMIT.out(out, unknown));
        else if (out === 0 && unknown !== null && unknown > 0) notes.push(PAST_LIMIT.unknown(unknown));
      } else if (out !== null && out > 0) notes.push(PAST_LIMIT.out(out, unknown));
      else if (out === null || unknown === null) notes.push(PAST_LIMIT.none);
      else if (unknown > 0) notes.push(PAST_LIMIT.unknown(unknown));
      else pastRemark = remarkOn(d28, sold, "past");
      // A forecast that did not start today is held against the 28 days before it, not the days just gone.
      const title = upcoming ? "So với 28 ngày vừa qua" : "So với 28 ngày trước kỳ dự báo";
      rows.push({ key: "past", title, label: `Đã bán ${span}${past.whole ? "" : ` (${past.days.length} ngày)`}`, value: amount(sold, unit), remark: pastRemark, notes });
    }
    const reference = details?.reference?.totals?.d28;
    // Which days count towards the usual level is the guide's ("Tìm hiểu về mức bán ngày thường"), not a note here.
    if (finite(reference) && reference >= 0) {
      rows.push({ key: "usual", title: "So với mức bán ngày thường", label: "Ước tính cho 28 ngày", value: amount(reference, unit), remark: remarkOn(d28, reference, "usual"), notes: [] });
    }
    compare = rows.length ? { rows, empty: null } : { rows, empty: "Chưa đủ số liệu để đối chiếu với kỳ trước." };
  }

  return {
    kind: "READY", label, main: d28 === null ? null : amount(d28, unit), missing: d28 === null ? "Chưa có dự báo cho kỳ 28 ngày." : null,
    range, short, method, stale, closed, compare, zero: [],
  };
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

const dm = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
/** The days of a week bar, "28/12–03/01". */
export const weekLabel = (bar: { from: string; to: string }) => `${dm(bar.from)}–${dm(bar.to)}`;

/* ------------------------------------------------------------------ the demand carried from the alert tab */

/**
 * The two demands the alert tab's suggestion rests on, carried to the forecast tab when the owner follows its link: over the
 * wait for the goods, and over the days after they land. Each is carried on its own, only when it is read from this very
 * forecast.
 */
export interface WaitContext {
  wait: { from: string; to: string; value: string } | null;
  after: { from: string; to: string; value: string } | null;
}

/** The days after landing and their demand as the suggestion worked them out (`demandAfterLanding`), with its supply. */
export interface AfterWindow { from: string; to: string; demand: number; supply: SupplyView }

/**
 * The alert tab's demands, each only when it is read from this very forecast.
 * - The wait: the stock walk was worked out from the forecast of the same day, starts on the forecast's first day, and its
 *   demand is that forecast's day by day (as the walk rounds it).
 * - After landing: the supply was worked out from the same forecast starting on its first day, the days lie within it, and
 *   the server's total over them (one decimal) is the forecast's own sum of those days.
 * Anything else (another run, the average used without a forecast, a shifted start, days past the forecast) gives nothing.
 */
export function waitContext(window: WaitWindow | null, projection: StockProjectionResult | null | undefined, detail: ForecastDetail | null, unit: string, after: AfterWindow | null = null): WaitContext | null {
  const rates = detail?.forecast.dailyRates;
  if (!detail || detail.status !== "OK" || !detail.asOf || !rates) return null;
  const start = addDays(detail.asOf, 1);
  let wait: WaitContext["wait"] = null;
  const walk = projection?.projection;
  if (window && walk && projection.forecastAsOf === detail.asOf && window.from === start && window.lands <= rates.length && window.lands <= walk.demand.length) {
    let same = true;
    for (let day = 0; day < window.lands; day++) if (Math.abs(walk.demand[day] - r1(rates[day])) > 1e-9) { same = false; break; }
    if (same) wait = { from: window.from, to: window.to, value: qtyText(r1(window.demand), unit) };
  }
  let carried: WaitContext["after"] = null;
  if (after && after.supply.forecastAsOf === detail.asOf && readDay(after.supply) === start) {
    const first = dayDiff(start, after.from);
    const last = dayDiff(start, after.to);
    if (first >= 0 && last >= first && last < rates.length && rates.slice(first, last + 1).every((value) => finite(value) && value >= 0)) {
      const sum = rates.slice(first, last + 1).reduce((total, value) => total + value, 0);
      if (Math.abs(r1(sum) - r1(after.demand)) <= 1e-9) carried = { from: after.from, to: after.to, value: amount(after.demand, unit) };
    }
  }
  return wait || carried ? { wait, after: carried } : null;
}
