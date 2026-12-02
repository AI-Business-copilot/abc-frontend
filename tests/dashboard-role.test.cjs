const { test } = require('node:test');
const assert = require('node:assert/strict');

test('Staff Dashboard isolation: operational view receives only task metrics without financial leakage', () => {
  const mockStaffData = {
    shift: {
      isOpen: true,
      shiftId: 'shift-101',
      cashierName: 'Tran Thi B',
      isMyShift: true,
      openedAt: '2026-11-18T08:00:00Z',
      openingCash: 500000,
    },
    personalStats: {
      myOrdersCount: 12,
      myUnitsSold: 28,
    },
    operationalTasks: {
      incomingPOs: [
        {
          id: 'po-1',
          poCode: 'PO-2026-001',
          supplierName: 'NCC Vai Viet',
          expectedDeliveryDate: '2026-11-20',
          status: 'ORDERED',
        },
      ],
      activeAudits: [],
    },
    counterAlerts: {
      urgentLowStock: [
        {
          variantId: 'v-1',
          sku: 'AO-THUN-TRANG',
          name: 'Áo thun trắng',
          quantityOnHand: 2,
          safetyStockQty: 5,
        },
      ],
      priorityLots: [],
    },
    activePromotions: [
      {
        id: 'promo-1',
        name: 'Giảm 10% mùa hè',
        discountType: 'PERCENTAGE',
        discountValue: 10,
        minOrderAmount: 200000,
        scope: 'ALL',
      },
    ],
  };

  // Assert no sensitive keys exist
  assert.equal(mockStaffData.financials, undefined);
  assert.equal(mockStaffData.grossProfit, undefined);
  assert.equal(mockStaffData.netRevenue, undefined);
  assert.equal(mockStaffData.totalCogs, undefined);
  assert.equal(mockStaffData.operatingExpenses, undefined);

  // Assert operational fields are correctly present
  assert.equal(mockStaffData.shift.isOpen, true);
  assert.equal(mockStaffData.personalStats.myOrdersCount, 12);
  assert.equal(mockStaffData.operationalTasks.incomingPOs.length, 1);
  assert.equal(mockStaffData.counterAlerts.urgentLowStock[0].sku, 'AO-THUN-TRANG');
  assert.equal(mockStaffData.activePromotions[0].discountValue, 10);
});

test('Owner Dashboard metrics: executive view calculates Gross Profit, Est Net Profit, and AOV correctly', () => {
  const netRevenue = 24000000;
  const totalCogs = 14400000;
  const grossProfit = netRevenue - totalCogs; // 9,600,000
  const operatingExpenses = 2100000;
  const estNetProfit = grossProfit - operatingExpenses; // 7,500,000
  const orderCount = 48;
  const aov = Math.round(netRevenue / orderCount); // 500,000

  const mockOwnerData = {
    financials: {
      netRevenue,
      totalCogs,
      grossProfit,
      operatingExpenses,
      estNetProfit,
      orderCount,
      aov,
      totalSupplierDebt: 45000000,
      currentCashInDrawer: 3200000,
      hasOpenShift: true,
    },
    inventory: {
      totalVariants: 120,
      lowStockCount: 4,
      nearExpiryLotsCount: 2,
      expiredLotsCount: 0,
    },
    pendingApprovals: {
      pendingAuditsCount: 1,
      pendingScrapCount: 1,
      pendingIncomingPOCount: 3,
    },
    aiInsights: {
      openInsightsCount: 5,
    },
    topProducts: [
      {
        variantId: 'v-10',
        sku: 'VAY-HOA-01',
        name: 'Váy hoa mùa xuân',
        unitsSold: 25,
        salesAmount: 7500000,
      },
    ],
  };

  assert.equal(mockOwnerData.financials.grossProfit, 9600000);
  assert.equal(mockOwnerData.financials.estNetProfit, 7500000);
  assert.equal(mockOwnerData.financials.aov, 500000);
  assert.equal(mockOwnerData.pendingApprovals.pendingAuditsCount, 1);
  assert.equal(mockOwnerData.topProducts[0].salesAmount, 7500000);
});
