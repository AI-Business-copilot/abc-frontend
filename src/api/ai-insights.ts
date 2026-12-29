import { apiRequest } from "@/services/api.service";

export type InsightType = "STOCKOUT_RISK" | "LOW_STOCK" | "SLOW_MOVING" | "DECLINING_SALES" | "OVERSTOCK" | "EXPIRATION_RISK";
export type InsightGroup = "out_of_stock" | "expiry" | "excess" | "declining";
export type InsightSeverity = "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";

/** The most days an alert can be hidden for; the forecast looks 28 days ahead. */
export const MAX_HIDE_DAYS = 28;

/**
 * Where a product stands now, from the live stock and the orders on the way:
 * NEEDS_ORDER (nothing on the way), ORDER_LATE (arrives after it runs out), ORDER_PARTIAL (not enough yet),
 * ORDER_TIGHT (arrives with little margin), COVERED (no risk left).
 */
export type SupplyState = "NEEDS_ORDER" | "ORDER_LATE" | "ORDER_PARTIAL" | "ORDER_TIGHT" | "COVERED";
export type IncomingOrder = {
  poId: string; poCode: string; qty: number; arrivalDate: string; overdue: boolean;
  /** The PO has no expected date, so the arrival is the order date plus the usual lead time. Absent from older servers. */
  estimatedArrival?: boolean;
  /** Part of the line was already received; `qty` is what is still to come. Absent from older servers. */
  partlyReceived?: boolean;
  /** Order line progress in base units; absent from older servers. */
  orderedQty?: number | null;
  receivedQty?: number | null;
  orderDate?: string | null;
  supplierName?: string | null;
  /** Each receipt against the line so far, oldest first. */
  receipts?: OrderReceipt[];
};
export type OrderReceipt = { date: string; code: string; qty: number };
/** An order line for the product received in full (COMPLETED) or closed short lately; used in no calculation. */
export type RecentOrder = {
  poId: string; poCode: string; status: string; orderDate: string; expectedDate: string | null;
  orderedQty: number; receivedQty: number; supplierName: string | null; receipts: OrderReceipt[];
};
/** A run of days without enough stock (dates are the first and last such day, both included). */
export type ShortagePeriod = { fromOffset: number; toOffset: number; from: string; to: string; days: number; units: number };
export type ShortageSummary = { periods: ShortagePeriod[]; days: number; units: number; beyondHorizon: boolean };
/** `now`: if nothing more is ordered; `ifOrdered`: if the suggested quantity were ordered today (only the shortage before it lands). */
export type ShortageView = { now: ShortageSummary; ifOrdered: ShortageSummary | null; orderArrivalOffset: number | null };

export type SupplyView = {
  state: SupplyState;
  coveredBy: "ORDER" | "STOCK" | null;
  severity: InsightSeverity | null;
  /** When the stock and the orders were read. */
  evaluatedAt: string;
  /** The last sales day the forecast knew about. */
  forecastAsOf: string | null;
  stockAvailable: number;
  /** What can be sold less what is expected to reach its handling mark unsold (the stock the order position counts). */
  sellableStock: number;
  /** What can be sold today; absent from older servers. */
  sellableNow?: number;
  /** Units of lots already at or past their handling mark, left out of what can be sold; absent from older servers. */
  atMarkUnits?: number;
  onOrder: number;
  hasOverdueOrder: boolean;
  incoming: IncomingOrder[];
  /** Orders received in full in the last two weeks. Absent from older servers. */
  recentOrders?: RecentOrder[];
  dailyRate: number | null;
  /** Expected sales per day over the next 14 days, the pace the screens say. Absent from older servers. */
  dailyRate14?: number | null;
  daysOfCover: number | null;
  stockoutDate: string | null;
  stockoutInDays: number | null;
  restockInDays: number | null;
  restockSource: string | null;
  gapDays: number | null;
  /** The days ahead "enough" is judged over (lead time plus the days until the next order). Absent from older servers. */
  coverDays?: number | null;
  /** Day by day, when the shelf would be short. Absent from older servers; null without a sales pace. */
  shortage?: ShortageView | null;
  /** How many active suppliers carry the product. Absent from older servers. */
  supplierCount?: number | null;
  /** What is still to order, already net of what is on the way; null when nothing more is needed. */
  suggestion: {
    /** Null for someone who may not see purchase prices. */
    qty: number; amount: number | null; unitCost: number | null; urgency: InsightSeverity; confidence: string | null;
    orderByDate: string | null; stockoutDate: string | null; supplierId: string | null; supplierName: string | null;
    leadTimeDays: number | null; minOrderQty: number | null; orderMultiple: number | null;
    /** The numbers the quantity was worked out from, as they are now. */
    calculation?: Record<string, number | string | boolean>;
  } | null;
};

export type Insight = {
  id: string;
  type: InsightType;
  severity: InsightSeverity;
  /** False when the finding comes from an older run or relies on a forecast that is no longer fresh. */
  current: boolean;
  reasonCode: string;
  suggestedAction: string;
  metrics: Record<string, unknown>;
  valueAtRisk: number | null;
  priorityScore: number;
  /** The day the alert shows again while the owner has hidden it; null when it is not hidden. */
  hiddenUntil: string | null;
  hideId: string | null;
  /** Stock-risk alerts: where the product stands now. Null for other alerts or when it could not be re-read. */
  supply: SupplyView | null;
  firstDetectedAt: string;
  lastDetectedAt: string;
  variantId: string;
  sku: string;
  productName: string;
  /** The product's base unit ("chai", "tuýp"); null when it has none. Absent from older servers. */
  unitName?: string | null;
  category: string | null;
  lotItemId: string | null;
  lotNumber: string | null;
  /** The batch of the lot item, so the alert can quarantine it in place. Absent from older servers. */
  lotId?: string | null;
  expirationDate: string | null;
};

export type InsightPage = { page: number; pageSize: number; total: number; items: Insight[] };

export type InsightWarning = { code: string; message: string; count?: number };

type InventorySource = { dataAsOf: string | null; finishedAt: string | null };
export type InventorySignal = InventorySource & {
  id: string; type: InsightType; severity: InsightSeverity; status: "OPEN" | "ACKNOWLEDGED";
  reasonCode: string; suggestedAction: string; metrics: Record<string, string | number | boolean | null>;
  lotNumber: string | null; expirationDate: string | null; lastDetectedAt: string; current: boolean;
};
export type InventorySuggestion = InventorySource & {
  id: string; status: "PENDING" | "ORDERED"; urgency: InsightSeverity; confidence: string | null;
  suggestedQty: number; orderByDate: string | null; stockoutDate: string | null;
  supplierName: string | null; poCode: string | null; poStatus: string | null;
  details: Record<string, string | number | boolean | null>; updatedAt: string; current: boolean;
};
export type InventoryOutlookItem = {
  variantId: string; sku: string; productName: string; category: string | null;
  priority: InsightSeverity | null; signals: InventorySignal[]; replenishment: InventorySuggestion | null;
};
type InventoryRun = { status: string; dataAsOf: string | null; startedAt: string; finishedAt: string | null };
export type InventoryOutlook = {
  page: number; pageSize: number; latestRun: InventoryRun | null;
} & (
  | { state: "NOT_RUN" | "RUNNING" | "FAILED" | "INCOMPLETE"; total: null; summary: null; items: null }
  | { state: "READY"; total: number; summary: { totalSku: number; byPriority: Record<InsightSeverity, number>; withoutCurrentPriority: number };
      ruleFresh: boolean; forecastReady: boolean; warnings: InsightWarning[] | null; hasSyntheticSku: boolean | null; items: InventoryOutlookItem[] }
);

/** The stock over the next days behind a stock-risk alert; day 0 is `startDate`. */
export type StockProjection = {
  basis: "FORECAST" | "AVERAGE";
  /** Stock that can be sold at the end of each day, if sales follow the forecast and the orders arrive on their dates. */
  stock: number[];
  /** What can be sold today, the walk's start (lots at or past their handling mark left out). Absent from older servers. */
  sellableStart?: number;
  /** Units taken out at the start of each day as their lot reaches its handling mark. Absent from older servers. */
  writeOff?: number[];
  demand: number[];
  /** The same days if the suggested quantity were ordered today. */
  withOrder: { qty: number; arrivalOffset: number; stock: number[]; shortage?: ShortageSummary } | null;
  /** The days without enough stock if nothing more is ordered. Absent from older servers. */
  shortage?: ShortageSummary;
  arrivals: Array<{ offset: number; poCode: string; qty: number; overdue: boolean }>;
  stockoutOffset: number | null;
  safetyStock: number | null;
  leadTimeDays: number;
};
export type StockProjectionResult = {
  startDate: string | null; evaluatedAt: string | null; forecastAsOf: string | null; projection: StockProjection | null;
};

/** A promotion that cuts the price of the product behind an alert. */
export type PromotionNote = {
  id: string;
  name: string;
  discountType: string;
  discountValue: number;
  scope: string;
  categoryNames: string[];
  productCount: number;
  /** First and last day it runs (shop time zone). */
  startsOn: string;
  endsOn: string;
  state: "ACTIVE" | "UPCOMING" | "ENDED";
  usageLimitReached: boolean;
  /** The lot a lot promotion is set on; null for the other scopes. */
  lotItemId: string | null;
};

/** The sales of the product behind an alert, from the series the alert rules read. */
export type SalesHistory = {
  asOf: string;
  stockAvailable: number;
  ageDays: number;
  daysSinceLastSale: number | null;
  /** Oldest first; the last day is `asOf`. Units are net of returns. */
  days: Array<{ day: string; units: number; outOfStock: boolean }>;
  incoming: Array<{ poId: string; poCode: string; qty: number; arrivalDate: string; overdue: boolean }>;
  /** Promotions that cut the product's price lately, now or soon; null when they could not be read. */
  promotions: PromotionNote[] | null;
};
export type SalesHistoryResult = { history: SalesHistory | null };

export type CapitalSummary = {
  totalCapital: number;
  atRiskCapital: number;
  atRiskSharePct: number;
  byCategory: Array<{ category: string; capital: number; sharePct: number }>;
  topProducts: Array<{ variantId: string; sku: string; name: string; stockAvailable: number; capital: number }>;
  costBasis: string;
};

export type InsightSummary = {
  byType: Partial<Record<InsightType, number>>;
  bySeverity: Partial<Record<InsightSeverity, number>>;
  byGroup: Record<InsightGroup, { count: number; valueAtRisk: number; bySeverity: Partial<Record<InsightSeverity, number>> }>;
  totalActive: number;
  valueAtRisk: number;
  /** Alerts the owner has hidden for a while. They are left out of the counts above. */
  hidden: { count: number; bySeverity: Partial<Record<InsightSeverity, number>> };
  /** Stock-risk alerts that stock or orders on the way now cover. They are not counted as open. */
  covered: number;
  stale: boolean;
  latestRun: {
    id: string;
    status: "RUNNING" | "SUCCEEDED" | "FAILED";
    triggerType: "MANUAL" | "SCHEDULED";
    dataAsOf: string;
    startedAt: string;
    finishedAt: string | null;
    error: string | null;
  } | null;
  capital: CapitalSummary | null;
  warnings: InsightWarning[];
};

export type ClosedRange = { from: string; to: string; note?: string };

export type InsightSettings = {
  minHistoryDays: number;
  slowMoving: { noSaleDays: number; maxUnitsInWindow: number };
  declining: { periodDays: number; minBaseUnits: number; mediumPct: number; highPct: number };
  overstock: { thresholdDays: number; targetDays: number };
  forecast: { minSeriesDays: number; serviceLevelPct: number; closedRanges: ClosedRange[] };
  stockout: { highSlackDays: number; mediumSlackDays: number };
  /** Days before expiry at which a lot enters each stage: planning, discounting, clearance. */
  expiry: ExpiryThresholds;
};

export type ExpiryThresholds = { planDays: number; discountDays: number; clearanceDays: number };
export type SkuThreshold = {
  variantId: string; sku: string; productName: string;
  /** What the SKU set for itself; a missing one is null and the shop's applies. */
  override: { planDays: number | null; discountDays: number | null; clearanceDays: number | null };
  /** What applies to the SKU now. */
  effective: ExpiryThresholds;
  updatedAt: string | null;
};
export type SkuThresholdLimits = Record<keyof ExpiryThresholds, { min: number; max: number }>;
export type SkuThresholdList = { defaults: ExpiryThresholds; limits: SkuThresholdLimits; items: SkuThreshold[] };
export type SkuThresholdDetail = SkuThreshold & { defaults: ExpiryThresholds; limits: SkuThresholdLimits };
export type SkuVariantOption = { variantId: string; sku: string; productName: string; hasOverride: boolean };

/** The thresholds a saved plan holds: everything except the shop's closed days. */
export type ThresholdSettings = Omit<InsightSettings, "forecast"> & { forecast: Omit<InsightSettings["forecast"], "closedRanges"> };

export type NumberSettingPath =
  | "minHistoryDays"
  | "slowMoving.noSaleDays" | "slowMoving.maxUnitsInWindow"
  | "declining.periodDays" | "declining.minBaseUnits" | "declining.mediumPct" | "declining.highPct"
  | "overstock.thresholdDays" | "overstock.targetDays"
  | "forecast.minSeriesDays"
  | "stockout.highSlackDays" | "stockout.mediumSlackDays"
  | "expiry.planDays" | "expiry.discountDays" | "expiry.clearanceDays";

export type SettingLimit = { min: number; max: number; label: string };

export type SettingsPlan = {
  id: string;
  name: string;
  description: string | null;
  /** Built-in plans cannot be renamed, changed or deleted. */
  system: boolean;
  settings: ThresholdSettings;
};

/** Everything the threshold screen needs: the values, the limits the server enforces, the defaults and the plans. */
export type SettingsScreen = {
  settings: InsightSettings;
  /** Thresholds that were out of range in the stored settings and are shown at the nearest valid value. */
  adjusted: NumberSettingPath[];
  updatedAt: string | null;
  updatedByName: string | null;
  plans: SettingsPlan[];
  limits: Record<NumberSettingPath, SettingLimit>;
  serviceLevels: number[];
  /** Closed days that ended longer ago than this many days no longer change the forecast and are dropped. */
  closedRangeKeepDays: number;
};
export type SaveSettingsResult = { settings: InsightSettings; droppedClosedRanges: number; updatedAt: string };

export type Urgency = InsightSeverity;
export type ReplenishmentStatus = "PENDING" | "ORDERED" | "RESOLVED";

export type ReplenishmentItem = {
  id: string;
  variantId: string;
  sku: string;
  productName: string;
  category: string | null;
  status: ReplenishmentStatus;
  urgency: Urgency;
  confidence: "HIGH" | "MEDIUM" | "LOW" | null;
  suggestedQty: number;
  unitCost: number;
  amount: number;
  orderByDate: string | null;
  stockoutDate: string | null;
  /** The day the suggestion shows again while the owner has hidden it; null when it is not hidden. */
  hiddenUntil: string | null;
  hideId: string | null;
  supplierId: string | null;
  supplierName: string | null;
  poId: string | null;
  poCode: string | null;
  poStatus: string | null;
  details: Record<string, unknown>;
  /** The state as it is now (stock and orders on the way); null when it could not be re-read and the stored values show. */
  supply: SupplyView | null;
};

export type ReplenishmentList = {
  items: ReplenishmentItem[];
  forecastReady: boolean;
  forecastAsOf: string | null;
  warnings: InsightWarning[];
  summary: { pendingCount: number; pendingAmount: number; byUrgency: Record<string, number>; noSupplierCount: number; hiddenCount: number; coveredCount: number };
};

export type ReplenishmentSupplierOption = {
  supplierId: string; supplierName: string; supplyPrice: number; minOrderQty: number; orderMultiple: number;
  leadTimeDays: number | null; isPreferred: boolean; isSuggested: boolean;
};

export type OrderIssue = {
  id: string; sku: string; level: "error" | "warning"; message: string; status: number;
  /** OVER_SUGGESTION: far above what is still needed (a warning). ALREADY_COVERED: stock and orders already cover the need; confirm to order anyway. */
  code?: "OVER_SUGGESTION" | "ALREADY_COVERED";
};
export type OrderPreview = {
  orderDate: string; total: number; canCreate: boolean; issues: OrderIssue[];
  /** True when stock and orders already cover a product, so creating needs the owner's confirmation. */
  needsConfirmation: boolean;
  groups: Array<{
    supplierId: string; supplierName: string | null; expectedDeliveryDate: string; total: number;
    lines: Array<{ id: string; variantId: string; sku: string; productName: string; qty: number; unitPrice: number; amount: number; leadTimeDays: number }>;
  }>;
};
export type OrderLineInput = { id: string; qty?: number; supplierId?: string };

type ForecastTotals = { d7: number; d14: number; d28: number };
export type QuantileBand = { p05: number; p10: number; p25: number; p50: number; p75: number; p90: number; p95: number };
export type ForecastDriver = {
  key: string; effect: number; maxDiscount?: number; daysIn14?: number;
  /** Promotion days the events also moved: there the two share what they did together, so the split is an estimate. */
  overlapDays?: number;
  /** "price" only: the newest list price change, past or planned: its first day and the price before and after. */
  priceChange?: { date: string; from: number; to: number };
};
/** One past week a forecast was scored on: its last known day, what sold over the next 7 days and each method's total. */
export type BacktestWeek = {
  asOf: string;
  /** Days of the week scored, out of stock days left out of every figure; absent from older forecasts (whole weeks, 7). */
  days?: number;
  actual: number; model: number; mean28: number; weekday: number; ses: number; croston: number;
  /** Only when the forecast as served was scored. */
  served?: number;
};
/**
 * One kind of factor as abc-ml measured it, any size: MEASURED with its effect (0 is a real 0); NOT_MEASURED when it is there
 * but has no valid effect (NO_BASE; METHOD: the forecast is not the model's); ABSENT when checked and not in the forecast's
 * days. A kind left out of the list was not checked.
 */
export type FactorMeasurement = {
  key: "promotion" | "events" | "closure" | "price";
  status: "MEASURED" | "NOT_MEASURED" | "ABSENT";
  reason?: "NO_BASE" | "METHOD";
  effect?: number;
  /** The measured days from the first forecast day: 14 for promotion and price, 28 for events and closure. */
  days: number;
  from: string;
  to: string;
  maxDiscount14?: number;
  daysIn14?: number;
  daysIn28?: number;
  overlapDays?: number;
  closedDays?: number;
  priceChange?: { date: string; from: number; to: number };
};
export type ForecastDetails = {
  /** Days of the last 28 that ended out of stock; absent from older forecasts. */
  stockoutDays28?: number;
  /** Days of the same 28 whose stock could not be verified either way (or not reached by the history); absent from older forecasts. */
  unknownStockoutDays28?: number;
  quantiles: Record<"d7" | "d14" | "d28", QuantileBand> | null;
  drivers: ForecastDriver[];
  events: Array<{ id: string; date: string; daysFromOrigin: number }>;
  selectionReason: "MODEL" | "FEW_CLEAN_DAYS" | "LOW_VOLUME" | "CALENDAR_UNSUPPORTED" | "BACKTEST_WORSE";
  backtest: {
    count: number; model: { wape: number | null; bias?: number | null } | null; mean28: { wape: number | null } | null;
    /** Units sold over the compared weeks; absent from older forecasts. */
    actual?: number;
    simple?: Partial<Record<"weekday" | "ses" | "croston", { wape: number | null; bias: number | null } | null>>;
    /** The forecast as served, with the shop's corrections of each week's time; absent from older forecasts. */
    served?: { wape: number | null; bias: number | null } | null;
    /** Each scored week, newest first; absent from older forecasts. */
    weeks?: BacktestWeek[];
  } | null;
  /** What the product usually sells on each weekday on plain days (no promotion, in stock); absent from older forecasts. */
  reference?: { method: "WEEKDAY_MEAN"; daily: number[]; totals: ForecastTotals };
  warnings: string[];
  /** What the product's past forecasts said about the level of this one; set by the analysis. */
  correction?: ForecastCorrection;
  /** The product group the forecast model was told; set by the analysis. */
  modelCategory?: ModelCategoryMatch;
  /** The shop's weekday, promotion and event factors the forecast was made with; set by the analysis. */
  adjustments?: ForecastAdjustments;
  /** What each of the 28 days was multiplied by for them (1 = nothing). */
  factorMultipliers?: number[];
  /** Every kind of factor as measured, any size; absent from older forecasts. */
  factorMeasurements?: FactorMeasurement[];
  /** The weekday part of those, rescaled for this product so each week keeps the model's total; absent from older services. */
  weekdayMultipliers?: number[];
  /** The discount of each of the 28 days the forecast was made with (a missing one read as none); set by the analysis. */
  plannedDiscounts?: Array<number | null>;
  /** The level correction the service multiplied the forecast by, as it reported it. */
  calibrationScale?: number;
  /** The ranges as the forecast service gave them, when the shop's own calibration moved `quantiles`. */
  serviceQuantiles?: Record<"d7" | "d14" | "d28", QuantileBand>;
  intervalStrata?: Record<"d7" | "d14" | "d28", IntervalStratum>;
};
export type IntervalStratum = "ORDINARY" | "SPECIAL";
export type IntervalScales = Record<"p05" | "p10" | "p25" | "p75" | "p90" | "p95", number>;
/** The shop's calibration of the expected range for one kind of week. */
export type StratumCalibration = {
  status: "READY" | "NO_CHANGE" | "NOT_HELPFUL" | "WAITING";
  waitingFor?: "DATA" | "CHECK";
  weeks: number;
  /** Whole weeks of the kind needed before it is measured; missing on analyses made before it was sent. */
  requiredWeeks?: number;
  scales: IntervalScales | null;
  /** Share of the past weeks inside the 10-90 range as the service drew it. */
  coverage80: number | null;
  check: { weeks: number; before: number; after: number; coverageBefore: number; coverageAfter: number } | null;
};
export type ForecastAdjustments = {
  weekday?: number[];
  /** Days 1–10, 11–20 and 21 to the end of the month. */
  month_cycle?: number[];
  promotion?: number;
  events?: Partial<Record<EventGroup, { buildup?: number; after?: number }>>;
  /** Promotion days inside an event phase: on top of the promotion and event factors. */
  overlaps?: Partial<Record<EventGroup, { buildup?: number; after?: number }>>;
};
export type ModelCategory = "ao_thun" | "ao_khoac" | "quan_jean" | "vay_dam" | "phu_kien" | "cham_soc_da" | "trang_diem" | "nuoc_hoa_qua_tang";
export type ModelCategoryMatch = {
  category: ModelCategory | null;
  sector: "fashion" | "cosmetics" | null;
  /** What the group was read from. */
  source: "PRODUCT_NAME" | "CATEGORY" | "SECTOR_ONLY" | "UNKNOWN";
};
export type EventGroup = "tet" | "gift" | "shopping_day" | "school";
/** One factor beyond the level that the shop's past forecasts were measured on; measured only, not applied yet. */
export type ForecastFactorEstimate = {
  /** PROMO_EVENT: promotion days inside an event phase, measured on top of the promotion and event factors. */
  key: "WEEKDAY" | "MONTH_CYCLE" | "PROMOTION" | "EVENT" | "PROMO_EVENT";
  scope: "SHOP" | "SEGMENT";
  /** The products that reacted alike in their sales history (as `gift:STRONG_UP`) for a SEGMENT factor. */
  segment: string | null;
  group?: EventGroup;
  phase?: "BUILDUP" | "AFTER";
  status: "READY" | "NO_CHANGE" | "NOT_HELPFUL" | "WAITING";
  waitingFor?: "DATA" | "CHECK";
  /** Sold over forecast on these days; null until there is enough evidence. */
  value: number | null;
  /** Monday to Sunday for the weekday factor; days 1–10, 11–20, 21 to the end for the month cycle. */
  values?: number[];
  /** PROMO_EVENT: what those days sell against the model all told (promotion x event x this factor, for the whole shop). */
  combined?: number | null;
  evidence: { days: number; occasions: number; weeks: number };
  required: { days: number; occasions: number; weeks: number };
  /** Error on the newest two weeks before and after a factor learned from the weeks before them. */
  check: { before: number; after: number; days: number } | null;
  /** The same kept-aside days read as the whole forecast was served, with the factors taken up before this one, without and with it. */
  systemCheck?: { before: number; after: number; groups: number } | null;
  /** SYSTEM: passed its own check but did not make the whole forecast closer, so it is not used. */
  rejectedBy?: "SYSTEM";
};
export type BehaviourDimension = "PROMOTION" | EventGroup;
export type Reaction = "STRONG_UP" | "UP" | "FLAT" | "DOWN";
/** How a product's own sales reacted to promotions or an event group, and which products it is measured with. */
export type ProductSegment = {
  segment: string | null;
  /** Its own history, its category's pooled sales, or neither (the shop as a whole). */
  source: "OWN_HISTORY" | "CATEGORY" | "NONE";
  reaction: Reaction | null;
  lift: number | null;
  occasions: number;
  /** Why it did not take its category's reaction: its own sales lean another way, or the category's products differ. */
  declined?: "OWN_DIFFERS" | "CATEGORY_MIXED";
};
export type ForecastFactors = {
  measuredAt: string; days: number; products: number; factors: ForecastFactorEstimate[];
  behaviour?: Record<string, Record<BehaviourDimension, ProductSegment>>;
  /** The shop's calibration of the expected range, per kind of week. */
  intervals?: Record<IntervalStratum, StratumCalibration>;
};
/** SERVED: the forecast as the owner gets it (the model with the shop's corrections); MODEL: the model alone. */
export type ComparedMethod = "SERVED" | "MODEL" | "WEEKDAY_MEAN" | "MEAN_28" | "SES" | "CROSTON_SBA";
/** Every forecasting method scored on the same past weeks of the same products of the newest analysis, pooled by units sold. */
export type MethodComparison = {
  asOf: string | null;
  products: number;
  weeks: number;
  units: number;
  /** Best first. */
  methods: Array<{ method: ComparedMethod; wape: number; bias: number }>;
  /** Products where the model was closer than the weekday reference, about as close (within 5 points), or further off. */
  versusReference: { better: number; equal: number; worse: number };
  /** Products whose forecast in use is the 28-day mean instead of the model; absent from older servers. */
  fallbackProducts?: number;
};
export type ForecastFactorsResult ={ measuredBy: string | null; factors: ForecastFactors | null };
export type ForecastCorrection = {
  /** The factor the forecast was moved by; 1 when it was not. */
  scale: number;
  reason: "APPLIED" | "NOT_ENOUGH_WINDOWS" | "INCONSISTENT" | "WITHIN_NOISE" | "SMALL_DEVIATION";
  /** Set while it waits only because the forecast model changed: the first day of the new model's forecasts. */
  modelSince?: string;
  /** Past weeks the decision rests on. */
  windows: number;
  /** Median of sold divided by forecast before correction. */
  medianRatio: number | null;
  /** The weeks the decision read, newest first; absent from older analyses. */
  weeks?: Array<{ from: string; to: string; days: number; actual: number; predicted: number }>;
  /** The newest weeks that must all be off the same way. */
  recent?: number;
  /** Total sold over total forecast, and the band chance alone explains; null with nothing to weigh. */
  noise?: { ratio: number; low: number; high: number } | null;
  /**
   * The decision each past scored week got (its last known day), newest first, with the weeks and figures it was decided on;
   * older analyses carry only the decision.
   */
  past?: PastDecision[];
};
export type PastDecision = { asOf: string; scale: number; reason: ForecastCorrection["reason"] }
  & Partial<Pick<ForecastCorrection, "windows" | "medianRatio" | "weeks" | "recent" | "noise">>;
export type ForecastDetail = {
  asOf: string | null;
  stale: boolean;
  status: "OK" | "INSUFFICIENT_DATA";
  forecast: {
    model: string | null;
    dailyRate: number;
    totals: ForecastTotals;
    dailyRates?: number[];
    details?: ForecastDetails;
    modelVersion?: string;
    datasetKind?: string;
    comparison?: Array<{
      model: string;
      totals: ForecastTotals;
      count: number;
      mae: number | null;
      wape: number | null;
      bias: number | null;
    }>;
    wape: number | null;
    confidence: "HIGH" | "MEDIUM" | "LOW" | null;
    seriesDays: number;
  };
  history: Array<{ day: string; units: number }>;
  /** Days the shop declared closed within the 28 forecast days; the forecast counts no sales on them. */
  closedRanges?: Array<{ from: string; to: string; note: string | null }>;
  /** The analysis run that wrote this forecast and when; absent from older servers. */
  run?: { id: string | null; madeAt: string };
};

type ForecastEvaluation = {
  days: 7 | 14 | 28;
  start: string;
  end: string;
  predicted: number;
  /** The forecast before the correction of the product's level; the same as `predicted` when none was made. */
  rawPredicted?: number;
  actual: number | null;
  absoluteError: number | null;
  status: "PENDING" | "OUTSIDE_HISTORY" | "UNKNOWN_STOCK" | "STOCKOUT" | "PARTIAL_START" | "PUBLICATION_UNKNOWN" | "COMPARABLE";
  partialStart: boolean;
  stockoutDays: number | null;
  unknownDays: number | null;
};

export type ForecastHistory = {
  items: Array<{
    id: string;
    asOf: string;
    issuedAt: string;
    finishedAt: string | null;
    model: string | null;
    modelVersion: string | null;
    /** The level correction applied to this forecast; 1 when none. */
    calibrationScale?: number;
    evaluations: ForecastEvaluation[];
    segmentEvaluations?: ForecastEvaluation[];
    nextDayEvaluation?:
      | { status: "OK"; evaluations: ForecastEvaluation[] }
      | { status: "UNAVAILABLE"; reason: "MODEL_NOT_CONFIGURED" | "SERVICE_NOT_SUPPORTED" | "NOT_RECORDED" };
  }>;
};

export type InsightListQuery = { type?: string; group?: string; severity?: string; search?: string; includeHidden?: boolean; page: number; pageSize: number };

export type AlertHide = { id: string; variantId: string; group: InsightGroup; lotItemId: string | null; hiddenUntil: string };
export type HideInput = { variantId: string; group: InsightGroup; lotItemId?: string | null; days: number };

const request = <T>(path: string, init?: RequestInit) => apiRequest<T>(`/ai-insights${path}`, init);
const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const aiInsightsApi = {
  summary: () => request<InsightSummary>("/summary"),
  inventoryOutlook: (query: { search: string; type: string; priority: string; page: number; pageSize: number; variantId?: string }) =>
    request<InventoryOutlook>(`/inventory-outlook?${new URLSearchParams(Object.entries(query).filter(([, value]) => value !== undefined).map(([key, value]) => [key, String(value)])).toString()}`),
  list: (query: InsightListQuery) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query)) if (value !== undefined && value !== "") params.set(key, String(value));
    return request<InsightPage>(`?${params.toString()}`);
  },
  /** Every active alert at once, in screen order, so the screen can filter and page by itself. `truncated` means there are too many; ask for pages instead. */
  listAll: () => request<InsightPage & { truncated: boolean }>("?all=true"),
  run: () => request<{ created: number; updated: number; resolved: number; findings: number }>("/run", { method: "POST" }),
  /** Hides an alert for 1 to 28 days. It keeps updating and only moves to the end of the list. */
  hide: (body: HideInput) => request<AlertHide>("/hides", json("POST", body)),
  unhide: (id: string) => request<void>(`/hides/${id}`, { method: "DELETE" }),
  settings: () => request<SettingsScreen>("/settings"),
  /** `expectedUpdatedAt` is the version the screen was loaded with; saving is refused if someone else saved since. */
  saveSettings: (settings: InsightSettings, expectedUpdatedAt: string | null) => request<SaveSettingsResult>("/settings", json("PUT", {
    settings: {
      ...settings,
      forecast: { ...settings.forecast, closedRanges: settings.forecast.closedRanges ?? [] },
    },
    expectedUpdatedAt,
  })),
  createSettingsPlan: (name: string, settings: ThresholdSettings) => request<SettingsPlan>("/settings/plans", json("POST", { name, settings })),
  updateSettingsPlan: (id: string, body: { name?: string; settings?: ThresholdSettings }) => request<SettingsPlan>(`/settings/plans/${id}`, json("PUT", body)),
  deleteSettingsPlan: (id: string) => request<void>(`/settings/plans/${id}`, { method: "DELETE" }),
  /** The SKUs that set their own expiry thresholds, with the shop's defaults and the range each may take. */
  skuThresholds: () => request<SkuThresholdList>("/expiry-thresholds"),
  /** Products that track lots and match the search, to choose which one gets thresholds of its own. */
  searchSkuVariants: (search: string) => request<{ items: SkuVariantOption[] }>(`/expiry-thresholds/variants?${new URLSearchParams({ search })}`),
  skuThreshold: (variantId: string) => request<SkuThresholdDetail>(`/expiry-thresholds/${variantId}`),
  saveSkuThreshold: (variantId: string, thresholds: Partial<ExpiryThresholds>) => request<SkuThresholdDetail>(`/expiry-thresholds/${variantId}`, json("PUT", thresholds)),
  deleteSkuThreshold: (variantId: string) => request<void>(`/expiry-thresholds/${variantId}`, { method: "DELETE" }),
  replenishment: (options: { includeHidden?: boolean } = {}) =>
    request<ReplenishmentList>(`/replenishment${options.includeHidden === false ? "?includeHidden=false" : ""}`),
  forecast: (variantId: string) => request<ForecastDetail>(`/forecasts/${variantId}`),
  stockProjection: (insightId: string) => request<StockProjectionResult>(`/${insightId}/stock-projection`),
  variantStockProjection: (variantId: string) => request<StockProjectionResult>(`/forecasts/${variantId}/stock-projection`),
  salesHistory: (insightId: string) => request<SalesHistoryResult>(`/${insightId}/sales-history`),
  forecastHistory: (variantId: string) => request<ForecastHistory>(`/forecasts/${variantId}/history`),
  forecastFactors: () => request<ForecastFactorsResult>("/forecast-factors"),
  forecastMethods: () => request<MethodComparison>("/forecast-methods"),
  replenishmentSuppliers: (id: string) => request<{ items: ReplenishmentSupplierOption[] }>(`/replenishment/${id}/suppliers`),
  previewOrders: (items: OrderLineInput[]) => request<OrderPreview>("/replenishment/orders/preview", json("POST", { items })),
  /** Creates one placed order per supplier. `confirmed` agrees to order a product that stock and orders already cover. */
  createOrders: (items: OrderLineInput[], confirmed = false) =>
    request<{ orders: Array<{ id: string; poCode: string; supplierId: string; lines: number }> }>(
      "/replenishment/orders",
      json("POST", { items, ...(confirmed ? { confirmed: true } : {}) }),
    ),
};
