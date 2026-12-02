export interface OwnerFinancials {
  netRevenue: number;
  totalCogs: number;
  grossProfit: number;
  operatingExpenses: number;
  estNetProfit: number;
  orderCount: number;
  aov: number;
  totalSupplierDebt: number;
  currentCashInDrawer: number;
  hasOpenShift: boolean;
}

export interface OwnerInventorySummary {
  totalVariants: number;
  lowStockCount: number;
  nearExpiryLotsCount: number;
  expiredLotsCount: number;
}

export interface OwnerPendingApprovals {
  pendingAuditsCount: number;
  pendingScrapCount: number;
  pendingIncomingPOCount: number;
}

export interface TopProductMetric {
  variantId: string;
  sku: string;
  name: string;
  unitsSold: number;
  salesAmount: number;
}

export interface OwnerDashboardData {
  financials: OwnerFinancials;
  inventory: OwnerInventorySummary;
  pendingApprovals: OwnerPendingApprovals;
  aiInsights: {
    openInsightsCount: number;
  };
  topProducts: TopProductMetric[];
}

export interface StaffShiftInfo {
  isOpen: boolean;
  shiftId: string | null;
  cashierName: string | null;
  isMyShift: boolean;
  openedAt: string | null;
  openingCash: number;
}

export interface StaffPersonalStats {
  myOrdersCount: number;
  myUnitsSold: number;
}

export interface IncomingPOTask {
  id: string;
  poCode: string;
  supplierName: string;
  expectedDeliveryDate: string | null;
  status: string;
}

export interface ActiveAuditTask {
  id: string;
  auditCode: string;
  scopeType: string;
  countStartAt: string;
}

export interface UrgentLowStockItem {
  variantId: string;
  sku: string;
  name: string;
  quantityOnHand: number;
  safetyStockQty: number;
}

export interface PriorityLotItem {
  lotItemId: string;
  lotNumber: string;
  sku: string;
  productName: string;
  expirationDate: string;
}

export interface ActivePromotionItem {
  id: string;
  name: string;
  discountType: string;
  discountValue: number;
  minOrderAmount: number | null;
  scope: string;
}

export interface StaffDashboardData {
  shift: StaffShiftInfo;
  personalStats: StaffPersonalStats;
  operationalTasks: {
    incomingPOs: IncomingPOTask[];
    activeAudits: ActiveAuditTask[];
  };
  counterAlerts: {
    urgentLowStock: UrgentLowStockItem[];
    priorityLots: PriorityLotItem[];
  };
  activePromotions: ActivePromotionItem[];
}
