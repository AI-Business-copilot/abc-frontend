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

/** Destroyed goods of a period: units, their cost less compensation, and how many scrap orders. */
export type PeriodLoss = { units: number; value: string; orders: number };

/** Goods returned to suppliers in a period: what they cost, what is refunded (taken off the debt), and the difference. */
export type PeriodVendorReturn = { units: number; cost: string; refund: string; loss: string; slips: number; estimatedLines: number };

/** A lot that stopped selling, or was returned, quarantined or destroyed in the current period. */
export type LotImpactNote = {
  lotItemId: string; lotNumber: string; variantId: string; sku: string; expirationDate: string;
  /** The day the lot stopped selling (its handling mark) when it falls in either period. */
  stoppedOn: string | null;
  expired: boolean;
  returned: { quantity: number; slips: number; cost?: string; refund?: string };
  quarantined: { quantity: number; defective: number };
  scrapped: { quantity: number; value: string };
  /** The lot today: stock left, and what can still go back to the supplier and until when. */
  now?: { stock: number; returnable: number; deadline: string | null } | null;
};

type Periods<T> = { current: T; previous: T };
export type ProductLotImpact = { productId: string; productName: string; loss: Periods<PeriodLoss>; vendorReturn?: Periods<PeriodVendorReturn>; lots: LotImpactNote[] };

/**
 * Kept apart from the sales figures: destroyed goods (approved scrap orders) and goods returned to suppliers (cost and
 * refund). Quarantined goods are not a loss yet.
 */
export type LotImpact = { loss: Periods<PeriodLoss>; vendorReturn?: Periods<PeriodVendorReturn>; products: ProductLotImpact[] };

export type SalesResults = Pick<ProductPerformance, "ranges" | "asOf" | "totals" | "warnings" | "hasSyntheticSku"> & {
  today: string;
  components: BusinessMovement["components"];
  items: PerformanceProduct[];
  trend: Trend;
  /** Absent from older servers. */
  lotImpact?: LotImpact;
};

export type ProductTrend = { ranges: SalesResults["ranges"]; today: string; trend: Trend };

const query = (params: Record<string, string>) => new URLSearchParams(params).toString();

export const getSalesResults = (range: { from: string; to: string }) =>
  apiRequest<SalesResults>(`/business-data/sales-results?${query(range)}`);

export const getProductTrend = (range: { from: string; to: string }, productId: string) =>
  apiRequest<ProductTrend>(`/business-data/sales-trend?${query({ ...range, productId })}`);
