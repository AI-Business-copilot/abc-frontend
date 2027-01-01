import type { Insight, StockProjectionResult } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { shortDate } from "./describe-finding";
import { leadSourceOf, leadTimeOf } from "./stock-overview";
import { LARGE_ERROR_REASON, qtyText, stockFacts } from "./stock-summary";

/**
 * "Vì sao cần nhập hàng?" (tab 1, round 3, item 01: `abc-backend/tmp/ABC_Dot3_Tab1_01_De_xuat_va_Vi_sao_can_nhap_Dac_ta_UX_UI.md`):
 * the basis behind the opening's answer, which `order-decision.ts` gives. The walk of the waiting days is a slice of what
 * the server already worked out (the day-by-day walk of the stock); nothing is re-simulated and no pace is multiplied by a
 * number of days.
 */

export type WhyAlert = { tone: "warn" | "danger"; text: string };
export type WhyRow = { label: string; value: string };
/** "Xem nhu cầu và lượng hàng trước khi nhận": the walk of the waiting days, cut from the projection. */
export type WhyWaiting = {
  range: string; rows: WhyRow[]; result: WhyRow; extra: WhyRow[];
  /** Said under the figures only when the shown figures do not add up because of rounding. */
  rounding: string | null;
  /** How the waiting days are counted, behind its own small row. */
  notes: string[];
};
export type WhyView = {
  /** A short basis not said in the opening; empty for none. */
  basis: string[];
  alerts: WhyAlert[];
  /** The walk of the waiting days of an order placed today, behind its own row; null without one. */
  waiting: WhyWaiting | null;
  /** The waiting days whose demand the walk shows, for the forecast tab to carry over. */
  wait: WaitWindow | null;
  /** Why the waiting days could not be worked out; null when they could (or are loading). */
  waitingNote: string | null;
  /** The walk could not be read: reading it again may help. */
  failed: boolean;
};

export type ProjectionState = { data: StockProjectionResult | null | undefined; loading: boolean; error: unknown };
/** What the forecast's trust adds here: its data is not fresh, or a doubt not already said on the action card. */
export type WhyTrust = { stale: boolean; doubt: string | null; average: boolean };

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

export const LARGE_ERROR_ALERT = "Dự báo bán hàng còn sai lệch lớn. Các mốc dự kiến có thể thay đổi.";

export const WAITING_NOTES = [
  "Hàng được tính là nhận vào đầu ngày; thời gian chờ tính từ hôm nay đến hết ngày trước ngày nhận.",
  "Hệ thống đang tính nhu cầu cho cả ngày hôm nay, chưa trừ số đã bán trong ngày.",
];
export const ROUNDING_NOTE = "Các số liệu đã làm tròn nên phép tính có thể chênh nhẹ.";
export const DEMAND_FAILED = "Chưa tính được nhu cầu trong thời gian chờ nhận hàng.";
export const DEMAND_BEYOND = "Chưa đủ phạm vi dự báo để tính nhu cầu đến ngày nhận hàng.";
export const STALE_TEXT = "Số liệu sử dụng để dự báo có thể chưa phản ánh tình hình bán hàng mới nhất.";

/** The waiting days of an order placed today, cut from the walk without it (before it lands the two walks are the same). */
export type WaitWindow = {
  lands: number; from: string; to: string; demand: number; sold: number; unmet: number;
  start: number; arrived: number; writtenOff: number; before: number; short: boolean;
};

/**
 * The window from today to the day before goods ordered today land. Null with the reason when it cannot be cut: still
 * loading, no walk, a walk of another day or another delivery time than the alert's, or a delivery past the projected days.
 */
export function waitingWindow(projection: ProjectionState, today: string | null, lead: number | null): WaitWindow | "loading" | "failed" | "beyond" {
  if (projection.loading) return "loading";
  const result = projection.data;
  const walk = result?.projection;
  if (projection.error || !walk || !result?.startDate || today === null || lead === null) return "failed";
  // Figures of another day, or counted with another delivery time, are not put together with the alert's.
  if (result.startDate !== today || walk.leadTimeDays !== lead || typeof walk.sellableStart !== "number") return "failed";
  const lands = Math.max(1, lead);
  if (lands > walk.demand.length || lands > walk.stock.length) return "beyond";
  const demand = sum(walk.demand.slice(0, lands));
  const arrived = sum(walk.arrivals.filter((arrival) => arrival.offset < lands).map((arrival) => arrival.qty));
  const writtenOff = sum((walk.writeOff ?? []).slice(0, lands));
  const start = walk.sellableStart;
  const before = walk.stock[lands - 1];
  const short = (walk.shortage?.periods ?? []).some((period) => period.fromOffset < lands);
  // What sold is what the stock went down by; without a shortage it is the whole demand.
  const sold = short ? Math.max(0, start + arrived - writtenOff - before) : demand;
  return {
    lands, from: result.startDate, to: addDays(result.startDate, lands - 1), demand, sold, unmet: short ? Math.max(0, demand - sold) : 0,
    start, arrived, writtenOff, before, short,
  };
}

const r1 = (value: number) => Math.round(value * 10) / 10;

function waitingDetail(window: WaitWindow, unit: string): WhyWaiting {
  const q = (value: number) => qtyText(r1(value), unit);
  const rows: WhyRow[] = [{ label: "Tồn kho có thể bán hôm nay", value: q(window.start) }];
  // Every figure is a plain quantity; whether it adds or takes away is said in its label.
  if (r1(window.arrived) > 0) rows.push({ label: "Cộng hàng từ đơn đã đặt dự kiến nhận trong thời gian này", value: q(window.arrived) });
  if (r1(window.writtenOff) > 0) rows.push({ label: "Trừ hàng không còn bán được khi đến mốc xử lý", value: q(window.writtenOff) });
  rows.push({ label: "Trừ lượng dự kiến bán được", value: q(window.sold) });
  const extra: WhyRow[] = window.short && r1(window.unmet) > 0
    ? [{ label: "Nhu cầu dự kiến trong thời gian này", value: q(window.demand) }, { label: "Số lượng có thể thiếu", value: q(window.unmet) }]
    : [];
  const shown = r1(window.start) + r1(window.arrived) - r1(window.writtenOff) - r1(window.sold);
  const rounding = Math.abs(shown - r1(window.before)) > 0.05 ? ROUNDING_NOTE : null;
  return { range: window.from === window.to ? `Tính cho ngày ${shortDate(window.from)}` : `Tính từ ${shortDate(window.from)} đến hết ${shortDate(window.to)}`, rows, result: { label: "Dự kiến còn trước khi nhận đơn mới", value: q(window.before) }, extra, rounding, notes: [...WAITING_NOTES] };
}

function trustAlerts(trust: WhyTrust): WhyAlert[] {
  const alerts: WhyAlert[] = [];
  if (trust.stale) alerts.push({ tone: "warn", text: STALE_TEXT });
  // A large miss is said by what it means for the dates; its figure is the forecast tab's to explain.
  else if (trust.doubt?.startsWith(LARGE_ERROR_REASON)) alerts.push({ tone: "warn", text: LARGE_ERROR_ALERT });
  // A specific reason says it all: no general heading before it.
  else if (trust.doubt) alerts.push({ tone: "warn", text: trust.doubt });
  return alerts;
}

/**
 * What "Vì sao…" adds to the opening: the basis not said above (the forecast's limits, a pace averaged instead of
 * forecast), and the walk of the waiting days behind its own row. The dates and the conclusion are the opening's alone.
 */
export function whyBasis(finding: Insight, window: WaitWindow | "loading" | "failed" | "beyond" | null, trust: WhyTrust): WhyView {
  const unit = stockFacts(finding).unit;
  const ready = window !== null && typeof window === "object" ? window : null;
  const lead = leadTimeOf(finding);
  const source = leadSourceOf(finding);
  const waiting = ready ? waitingDetail(ready, unit) : null;
  // The delivery time the waiting days are counted with, and where it comes from, when the server says so.
  if (waiting && lead !== null && source) waiting.notes.unshift(`Thời gian giao ${fmt(lead)} ngày: ${source.charAt(0).toLocaleLowerCase("vi-VN")}${source.slice(1)}.`);
  return {
    basis: trust.average ? ["Nhu cầu được tính theo mức bán trung bình gần đây."] : [],
    alerts: trustAlerts(trust), waiting, wait: ready,
    waitingNote: window === "failed" ? DEMAND_FAILED : window === "beyond" ? DEMAND_BEYOND : null,
    failed: window === "failed",
  };
}
