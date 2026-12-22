import { apiRequest } from "@/services/api.service";

export type SimulationVariant = { id: string; sku: string; name: string; isActive: boolean | null };
export type SimulationForecast =
  | { status: "UNAVAILABLE"; reason: string }
  | { status: "READY"; start: string; dataAsOf: string; finishedAt: string; model: string | null; confidence: string | null;
      modelVersion: string | null; datasetKind: string | null; totals: { d7: string; d14: string; d28: string } };
export type SimulationRecent = {
  days: number; from: string; to: string; unitsSold: number; netRevenue: string; cogs: string;
  avgNetPrice: string | null; discountPercent: string | null; marginPercent: string | null;
};
export type SimulationBasis = {
  variant: SimulationVariant & { basePrice: string; costPrice: string; templateId: string };
  today: string;
  asOf: string;
  forecast: SimulationForecast;
  recent: SimulationRecent;
  stock: { sellable: number; incoming: number };
};
export type SimulationInputs = { quantity: string; price: string; unitCost: string; discountPercent: string; operatingExpense: string | null };
type SimulationAmounts = {
  inputs: SimulationInputs; grossSales: string; discountAmount: string; revenue: string; cogs: string; grossProfit: string; afterExpense: string | null;
};
type Change = { difference: string; percent: string | null };
type SideAnalysis = { unitNetPrice: string; unitProfit: string; marginPercent: string | null };
export type BreakEven =
  | { status: "REACHABLE"; quantity: string; increasePercent: string | null }
  | { status: "UNREACHABLE" | "NOT_NEEDED"; quantity: null; increasePercent: null };
export type SimulationAnalysis = {
  baseline: SideAnalysis;
  scenario: SideAnalysis;
  bridge: { quantityEffect: string; priceEffect: string; costEffect: string };
  breakeven: BreakEven;
  curve: Array<{ quantity: string; scenario: string }>;
  floorPrice: string | null;
};
export type SimulationResult = {
  variant: { id: string; name: string; sku: string };
  period: { start: string; end: string; days: number };
  calculatedAt: string;
  baseline: SimulationAmounts;
  scenario: SimulationAmounts;
  changes: { revenue: Change; cogs: Change; grossProfit: Change; afterExpense: Change | null };
  analysis: SimulationAnalysis;
};

export function searchSimulationVariants(search: string, page: number) {
  const params = new URLSearchParams({ search, page: String(page), pageSize: "8" });
  return apiRequest<{ items: SimulationVariant[]; page: number; pageSize: number; hasMore: boolean }>(
    `/business-data/profit-simulation/variants?${params}`,
  );
}

export function getSimulationBasis(variantId: string) {
  return apiRequest<SimulationBasis>(`/business-data/profit-simulation/basis?${new URLSearchParams({ variantId })}`);
}

export type PriceResponse =
  | { status: "UNAVAILABLE"; reason: string }
  | {
    status: "READY"; start: string; days: 7 | 14 | 28; model: "LIGHTGBM_V2" | "MEAN_28";
    selectionReason: "MODEL" | "FEW_CLEAN_DAYS" | "LOW_VOLUME" | "CALENDAR_UNSUPPORTED" | "BACKTEST_WORSE";
    clipped: boolean; plannedPromotion: boolean;
    levels: Array<{ discountPercent: number; units: number; upliftPercent: number; low: number; high: number }>;
  };
export function getPriceResponse(variantId: string, days: number) {
  return apiRequest<PriceResponse>(`/business-data/profit-simulation/price-response?${new URLSearchParams({ variantId, days: String(days) })}`);
}
export type ListPriceResponse =
  | { status: "UNAVAILABLE"; reason: string }
  | {
    status: "READY"; start: string; days: 7 | 14 | 28; model: "LIGHTGBM_V2" | "MEAN_28";
    selectionReason: "MODEL" | "FEW_CLEAN_DAYS" | "LOW_VOLUME" | "CALENDAR_UNSUPPORTED" | "BACKTEST_WORSE";
    clipped: boolean; plannedPromotion: boolean; currentPrice: number;
    /** Ascending prices, today's among them; each held from tomorrow on. */
    levels: Array<{ price: number; changePercent: number; units: number; upliftPercent: number; low: number; high: number }>;
  };
export function getListPriceResponse(variantId: string, days: number) {
  return apiRequest<ListPriceResponse>(`/business-data/profit-simulation/list-price-response?${new URLSearchParams({ variantId, days: String(days) })}`);
}
export function calculateProfitSimulation(body: { variantId: string; days: number; start: string; baseline: SimulationInputs; scenario: SimulationInputs }) {
  return apiRequest<SimulationResult>("/business-data/profit-simulation/calculate", { method: "POST", body: JSON.stringify(body) });
}

/** What a way of selling the lot comes to in money, the handling of what is left at the mark included (worked out by the server). */
export type LotMoney = {
  /** Units the supplier takes back at the mark, within its return cap for the cycle; older answers leave it out. */
  returnedUnits?: number;
  /** Takings from the units sold, at the full price and at the discount. */
  revenue: number;
  /** What the discount takes off the price of the units sold during it. */
  discountGiven: number;
  /** What the supplier pays back for what is returned at the mark; 0 when the lot is quarantined. */
  refund: number;
  /** The cost of what is left at the mark that is not got back. */
  writeOff: number;
  /** Takings and refund less what the whole lot cost. */
  result: number;
};
/** One case (low, expected, high) of a scenario: the units sold up to the handling mark, what is left there, and the money. */
export type LotCase = { fullPriceUnits: number; discountedUnits: number; leftover: number } & LotMoney;
export type LotScenario = {
  id: string; discountPercent: number;
  /** The day the discount starts counting tomorrow as 1, and how many days it runs, to the handling mark. */
  startDay: number; windowDays: number;
  /** The promotion runs longer than the 28 days the model looked at. */
  extrapolated: boolean;
  low: LotCase; mid: LotCase; high: LotCase;
};
export type LotSimulationLot = {
  id: string; lotNumber: string; expirationDate: string; daysToExpiry: number; quantity: number;
  variantId: string; sku: string; productName: string; unitPrice: string; unitCost: string;
  earlierLots: Array<{ lotNumber: string; expirationDate: string; quantity: number }>;
};
/** The expiry thresholds that apply to the product, and whether it sets them itself. */
/** clearanceDays is the lot's mark; skuClearanceDays the SKU's own, which the supplier's return window can move up. */
export type LotThresholds = { planDays: number; discountDays: number; clearanceDays: number; custom: boolean; skuClearanceDays?: number };
/**
 * The near-expiry return terms the lot was bought on. RECEIPT: stated on its receipt line; POLICY: taken from the
 * supplier's current return policy; NONE: nobody stated them, and the lot is treated as not returnable.
 */
export type LotReturnTerms = {
  returnable: boolean | null; refundPct: number | null; source: "RECEIPT" | "POLICY" | "NONE";
  supplierName: string | null; receiptId: string | null; receiptCode: string | null;
};
type LotPhases = {
  thresholds: LotThresholds;
  /** The last day the lot sells, as days from tomorrow and as a date; below 1 the lot is already at or past the handling mark. */
  markDay: number; markDate: string;
  returnTerms: LotReturnTerms;
  /** SUPPLIER when the supplier's return window moved the mark up from the SKU's. */
  markBy?: "SKU" | "SUPPLIER";
  /** The most units the supplier takes back at the mark under its return cap for that cycle; null when it has no cap. */
  refundCap?: number | null;
  /** The lot's return status in full: window, deadline, cap and what is left of it. */
  returnInfo?: import("@/types/scrap").LotReturnInfo | null;
  /** What happens to what is left at the mark: returned to the supplier, or quarantined and scrapped once expired. */
  handling: "RETURN" | "QUARANTINE";
};
export type LotSimulation =
  | ({ status: "UNAVAILABLE"; reason: string; today: string; lot: LotSimulationLot } & LotPhases)
  | ({ status: "AT_MARK"; today: string; lot: LotSimulationLot; /** Handling all of the lot now. */ now: LotMoney } & LotPhases)
  | ({
    status: "READY"; today: string; lot: LotSimulationLot;
    /** The model lifts sales as the price falls; when false the numbers only show what a discount costs. */
    responsive: boolean;
    model: { name: "LIGHTGBM_V2" | "MEAN_28"; selectionReason: string; clipped: boolean };
    baselinePerDay: number;
    /** The one baseline: keeping the price to the handling mark, then returning or quarantining what is left. */
    noPromotion: LotScenario;
    /** Each discount to the handling mark, what is left then handled the same way. */
    scenarios: LotScenario[];
    startDays: Array<{ startDay: number; date: string; windowDays: number }>;
    /** The discount the server advises, or null when none beats keeping the price. */
    recommendedId: string | null;
  } & LotPhases);
export function getLotSimulation(lotItemId: string) {
  return apiRequest<LotSimulation>(`/business-data/profit-simulation/lot?${new URLSearchParams({ lotItemId })}`);
}
