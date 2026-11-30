import type { BusinessMovement } from "@/api/business-movement";
import type { PerformanceProduct, ProductPerformance } from "@/api/product-performance";
import { apiRequest } from "@/services/api.service";

export type TrendSlice = {
  from: string; to: string; partial: boolean;
  unitsSold: number; unitsReturned: number;
  grossSales: string; discountAmount: string; refundAmount: string; netRevenue: string; netCogs: string; grossProfit: string;
};
export type TrendPoint = { index: number; days: number; current: TrendSlice; previous: TrendSlice };
export type Trend = { granularity: "day" | "week"; points: TrendPoint[] };

export type SalesResults = Pick<ProductPerformance, "ranges" | "asOf" | "totals" | "warnings" | "hasSyntheticSku"> & {
  today: string;
  components: BusinessMovement["components"];
  items: PerformanceProduct[];
  trend: Trend;
};

export type ProductTrend = { ranges: SalesResults["ranges"]; today: string; trend: Trend };

const query = (params: Record<string, string>) => new URLSearchParams(params).toString();

export const getSalesResults = (range: { from: string; to: string }) =>
  apiRequest<SalesResults>(`/business-data/sales-results?${query(range)}`);

export const getProductTrend = (range: { from: string; to: string }, productId: string) =>
  apiRequest<ProductTrend>(`/business-data/sales-trend?${query({ ...range, productId })}`);
