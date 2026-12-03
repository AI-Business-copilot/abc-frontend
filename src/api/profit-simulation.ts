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
export function calculateProfitSimulation(body: { variantId: string; days: number; start: string; baseline: SimulationInputs; scenario: SimulationInputs }) {
  return apiRequest<SimulationResult>("/business-data/profit-simulation/calculate", { method: "POST", body: JSON.stringify(body) });
}
