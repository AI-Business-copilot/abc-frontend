import type { LotOutcome, LotScenario, LotSimulation } from "@/api/profit-simulation";
import { addDays } from "../charts/chart-utils";

type Ready = Extract<LotSimulation, { status: "READY" }>;
type AnySim = LotSimulation;

/**
 * What is done with what is left at the handling mark. Nothing: it all expires and is destroyed. A deep clearance: most of it
 * sells at a big discount and the rest is destroyed. A return: all of it goes back to the supplier, which refunds part of the cost.
 */
export type Handling =
  | { method: "NONE" }
  | { method: "CLEARANCE"; deepDiscountPct: number }
  | { method: "RETURN"; refundPct: number };

export const NO_HANDLING: Handling = { method: "NONE" };
export const CLEARANCE_DISCOUNTS = [50, 60, 70, 80, 90];
export const DEFAULT_CLEARANCE_DISCOUNT = 80;
export const DEFAULT_REFUND_PCT = 50;
export const DEFAULT_HANDLING: Handling = { method: "CLEARANCE", deepDiscountPct: DEFAULT_CLEARANCE_DISCOUNT };

/**
 * The share of what is left that sells in a deep clearance. The system has no sales history at such discounts, so this is an
 * estimate: a deeper discount sells a little more (80% off sells 80%, 60% off about 74%), never all of it.
 */
export const clearanceSellShare = (discountPct: number) => Math.min(950, 560 + 3 * discountPct) / 1000;

/** The refund the owner typed, a number from 0 to 100. */
export function parseRefund(text: string): { ok: true; value: number } | { ok: false; message: string } {
  const raw = text.trim();
  if (!/^\d{1,3}(\.\d{1,2})?$/.test(raw) || Number(raw) > 100) return { ok: false, message: "Nhập tỷ lệ hoàn từ 0 đến 100." };
  return { ok: true, value: Number(raw) };
}

export interface Money { price: number; cost: number; quantity: number }

export const moneyOf = (sim: AnySim): Money => ({ price: Number(sim.lot.unitPrice), cost: Number(sim.lot.unitCost), quantity: sim.lot.quantity });

/** Every line of what a way of selling the lot earns, so the owner can follow the sum. */
export interface Breakdown {
  fullPriceUnits: number; discountedUnits: number; discountPercent: number;
  /** What is left at the end of the promotion phase, and where it goes. */
  leftover: number; clearanceUnits: number; clearancePercent: number; returnedUnits: number; destroyedUnits: number;
  fullRevenue: number; discountedRevenue: number; clearanceRevenue: number; refund: number;
  revenue: number; cost: number; profit: number;
  /** What the discounts take off the price, in the promotion and in the clearance. */
  promotionDiscount: number; clearanceDiscount: number; discountGiven: number;
}

/**
 * The lot sold in the promotion phase (`outcome`, with a discount of `discountPercent`), then what is left handled as `handling`.
 * Profit is everything earned, less what the whole lot cost.
 */
export function breakdown(outcome: LotOutcome, discountPercent: number, money: Money, handling: Handling): Breakdown {
  const { price, cost, quantity } = money;
  const left = outcome.leftover;
  const clearancePercent = handling.method === "CLEARANCE" ? handling.deepDiscountPct : 0;
  const clearanceUnits = handling.method === "CLEARANCE" ? left * clearanceSellShare(clearancePercent) : 0;
  const returnedUnits = handling.method === "RETURN" ? left : 0;
  const destroyedUnits = left - clearanceUnits - returnedUnits;
  const fullRevenue = outcome.fullPriceUnits * price;
  const discountedRevenue = outcome.discountedUnits * price * (1 - discountPercent / 100);
  const clearanceRevenue = clearanceUnits * price * (1 - clearancePercent / 100);
  const refund = handling.method === "RETURN" ? returnedUnits * cost * (handling.refundPct / 100) : 0;
  const revenue = fullRevenue + discountedRevenue + clearanceRevenue + refund;
  const promotionDiscount = outcome.discountedUnits * price * (discountPercent / 100);
  const clearanceDiscount = clearanceUnits * price * (clearancePercent / 100);
  return {
    fullPriceUnits: outcome.fullPriceUnits, discountedUnits: outcome.discountedUnits, discountPercent,
    leftover: left, clearanceUnits, clearancePercent, returnedUnits, destroyedUnits,
    fullRevenue, discountedRevenue, clearanceRevenue, refund,
    revenue, cost: quantity * cost, profit: revenue - quantity * cost,
    promotionDiscount, clearanceDiscount, discountGiven: promotionDiscount + clearanceDiscount,
  };
}

export type Risk = "LOW" | "MEDIUM" | "HIGH";
export const RISK_LABELS: Record<Risk, string> = { LOW: "Thấp", MEDIUM: "Vừa", HIGH: "Cao" };
export const riskOf = (share: number): Risk => (share <= 0.05 ? "LOW" : share <= 0.2 ? "MEDIUM" : "HIGH");

export type RowKind = "NOTHING" | "HANDLE_ONLY" | "HANDLE_NOW" | "DISCOUNT";

export interface LotRow {
  id: string;
  kind: RowKind;
  scenario: LotScenario;
  mid: Breakdown; low: Breakdown; high: Breakdown;
  profit: { low: number; mid: number; high: number };
  /** The share of the lot that ends up destroyed in the low case. */
  wasteShare: number;
  risk: Risk;
}

function rowOf(id: string, kind: RowKind, scenario: LotScenario, money: Money, handling: Handling): LotRow {
  const make = (outcome: LotOutcome) => breakdown(outcome, scenario.discountPercent, money, handling);
  const [low, mid, high] = [make(scenario.low), make(scenario.mid), make(scenario.high)];
  const wasteShare = money.quantity > 0 ? low.destroyedUnits / money.quantity : 0;
  return { id, kind, scenario, mid, low, high, profit: { low: low.profit, mid: mid.profit, high: high.profit }, wasteShare, risk: riskOf(wasteShare) };
}

/** The same sales in the promotion phase, with the leftover handled another way. */
export const withHandling = (sim: AnySim, row: LotRow, handling: Handling): LotRow => rowOf(row.id, row.kind, row.scenario, moneyOf(sim), handling);

export interface LotRows {
  /** Selling normally to the expiry day, nothing done. */
  nothing: LotRow;
  /** No discount, handling what is left at the mark (or, past the mark, handling what is left now). */
  handleOnly: LotRow;
  /** The rows of every discount that starts on `startDay`. */
  discounts: LotRow[];
}

/** The lot already past its handling mark: all that is left is handled now. */
const handleNowScenario = (sim: AnySim): LotScenario => {
  const outcome: LotOutcome = { fullPriceUnits: 0, discountedUnits: 0, leftover: sim.lot.quantity };
  return { id: "handle-now", discountPercent: 0, startDay: 1, windowDays: 0, extrapolated: false, low: outcome, mid: outcome, high: outcome };
};

export function rowsFor(sim: Ready, startDay: number, handling: Handling): LotRows {
  const money = moneyOf(sim);
  return {
    nothing: rowOf("nothing", "NOTHING", sim.baseline, money, NO_HANDLING),
    handleOnly: sim.noPromotion
      ? rowOf("handle-only", "HANDLE_ONLY", sim.noPromotion, money, handling)
      : rowOf("handle-now", "HANDLE_NOW", handleNowScenario(sim), money, handling),
    discounts: sim.scenarios.filter((scenario) => scenario.startDay === startDay)
      .map((scenario) => rowOf(scenario.id, "DISCOUNT", scenario, money, handling))
      .sort((a, b) => a.scenario.discountPercent - b.scenario.discountPercent),
  };
}

const EPSILON = 1;

export interface Choice { row: LotRow; /** It leaves the lot with more than doing nothing would. */ beatsNothing: boolean }

/**
 * The best way to go, by expected profit: handling at the mark alone, or a discount before it. A tie goes to the simpler
 * one (no discount, then the smaller discount). When the model does not lift sales as the price falls, a discount is not
 * advised, since only its cost can be shown.
 */
export function pickBest(rows: LotRows, responsive: boolean): Choice {
  let best = rows.handleOnly;
  if (responsive) {
    for (const row of rows.discounts) if (row.profit.mid > best.profit.mid + EPSILON) best = row;
  }
  return { row: best, beatsNothing: best.profit.mid > rows.nothing.profit.mid + EPSILON };
}

/** The start day (among those on offer) whose best discount leaves the most; the first one when none helps. */
export function bestStart(sim: Ready, handling: Handling): number {
  let best: { start: number; profit: number } | null = null;
  for (const { startDay } of sim.startDays) {
    const rows = rowsFor(sim, startDay, handling);
    const pick = pickBest(rows, sim.responsive);
    if (pick.row.kind === "DISCOUNT" && (best === null || pick.row.profit.mid > best.profit + EPSILON)) best = { start: startDay, profit: pick.row.profit.mid };
  }
  return best?.start ?? sim.startDays[0]?.startDay ?? 1;
}

/** The promotions form opened on this lot for a discount of the promotion phase: from its start day to the handling mark. */
export function promotionLinkFor(sim: Pick<AnySim, "today" | "lot" | "markDate">, scenario: LotScenario): string {
  return promotionForm(sim.lot, scenario.discountPercent, addDays(sim.today, scenario.startDay), sim.markDate, `Giảm ${scenario.discountPercent}% lô ${sim.lot.lotNumber} ${sim.lot.productName}`);
}

/** The promotions form for the deep clearance: from the day after the handling mark to the expiry day. */
export function clearanceLinkFor(sim: Pick<AnySim, "lot" | "markDate">, discountPercent: number): string {
  return promotionForm(sim.lot, discountPercent, addDays(sim.markDate, 1), sim.lot.expirationDate, `Xả rẻ ${discountPercent}% lô ${sim.lot.lotNumber} ${sim.lot.productName}`);
}

/** The vendor return slip of this lot, filled in with what is on hand then and the share of the cost the supplier refunds. */
export const returnLinkFor = (lotItemId: string, refundPct: number) => `/purchases/returns?${new URLSearchParams({ lotItemId, refundPct: String(refundPct) })}`;

function promotionForm(lot: AnySim["lot"], discountPercent: number, from: string, to: string, name: string): string {
  const params = new URLSearchParams({ new: "1", scope: "LOT", lot: lot.id, value: String(discountPercent), from, to, name: name.slice(0, 150) });
  return `/promotions?${params}`;
}
