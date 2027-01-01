import type { StockProjectionResult } from "@/api/ai-insights";
import { addDays } from "../charts/chart-utils";
import { LARGE_ERROR_REASON } from "./stock-summary";

/**
 * "Vì sao cần nhập hàng?" (tab 1, round 3, item 01: `abc-backend/tmp/ABC_Dot3_Tab1_01_De_xuat_va_Vi_sao_can_nhap_Dac_ta_UX_UI.md`):
 * the basis behind the opening's answer, which `order-decision.ts` gives. The walk of the waiting days is a slice of what
 * the server already worked out (the day-by-day walk of the stock); nothing is re-simulated and no pace is multiplied by a
 * number of days.
 */

/** A doubt on the forecast; `link` leads to where it is explained (the forecast tab's quality block). */
export type WhyAlert = { tone: "warn" | "danger"; text: string; link?: "quality" };
export type WhyView = {
  /** A short basis not said in the opening; empty for none. */
  basis: string[];
  alerts: WhyAlert[];
  /** The waiting days whose demand the walk shows, for the forecast tab to carry over. */
  wait: WaitWindow | null;
};

export type ProjectionState = { data: StockProjectionResult | null | undefined; loading: boolean; error: unknown };
/** What the forecast's trust adds here: its data is not fresh, or a doubt not already said on the action card. */
export type WhyTrust = { stale: boolean; doubt: string | null; average: boolean };

const sum = (values: readonly number[]) => values.reduce((total, value) => total + value, 0);

export const LARGE_ERROR_ALERT = "Dự báo còn sai lệch lớn.";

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

function trustAlerts(trust: WhyTrust): WhyAlert[] {
  const alerts: WhyAlert[] = [];
  if (trust.stale) alerts.push({ tone: "warn", text: STALE_TEXT });
  // A large miss is said by what it means for the dates; its figure is the forecast tab's to explain.
  else if (trust.doubt?.startsWith(LARGE_ERROR_REASON)) alerts.push({ tone: "warn", text: LARGE_ERROR_ALERT, link: "quality" });
  // A specific reason says it all: no general heading before it.
  else if (trust.doubt) alerts.push({ tone: "warn", text: trust.doubt });
  return alerts;
}

/**
 * What "Vì sao…" says of the forecast it rests on: a pace averaged instead of forecast, and its limits. The days until an
 * order lands are told in the story (`why-story.ts`).
 */
export function whyBasis(window: WaitWindow | "loading" | "failed" | "beyond" | null, trust: WhyTrust): WhyView {
  const ready = window !== null && typeof window === "object" ? window : null;
  return {
    basis: trust.average ? ["Nhu cầu được tính theo mức bán trung bình gần đây."] : [],
    alerts: trustAlerts(trust), wait: ready,
  };
}
