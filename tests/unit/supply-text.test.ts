import { describe, expect, it } from "vitest";

import type { SupplyView } from "@/api/ai-insights";
import { incomingLine, isCovered, isOrderable, needsAction, supplyHeadline, supplyStamp, supplyTodo } from "@/pages/ai-insights/supply/supply-text";

const supply = (overrides: Partial<SupplyView> = {}): SupplyView => ({
  state: "NEEDS_ORDER", coveredBy: null, severity: "HIGH", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
  stockAvailable: 10, sellableStock: 8, onOrder: 0, hasOverdueOrder: false, incoming: [], dailyRate: 3, daysOfCover: 3, stockoutDate: "2026-12-06",
  stockoutInDays: 3, restockInDays: 8, restockSource: "LEAD_TIME", gapDays: 5, suggestion: null, ...overrides,
});
const suggestion = { qty: 14, amount: 280, unitCost: 20, urgency: "HIGH" as const, confidence: null, orderByDate: null, stockoutDate: null, supplierId: null, supplierName: null, leadTimeDays: null, minOrderQty: null, orderMultiple: null };

describe("supplyHeadline", () => {
  it("says what the orders on the way mean, state by state", () => {
    expect(supplyHeadline(supply())).toBe("Chưa có đơn nhập nào đang về.");
    expect(supplyHeadline(supply({ state: "ORDER_PARTIAL", onOrder: 10, suggestion }))).toBe("Đã đặt 10 sản phẩm nhưng chưa đủ; nên nhập thêm 14.");
    expect(supplyHeadline(supply({ state: "ORDER_LATE", onOrder: 40, gapDays: 4 }))).toContain("có thể thiếu hàng khoảng 4 ngày");
    expect(supplyHeadline(supply({ state: "ORDER_TIGHT", onOrder: 40 }))).toContain("còn sát");
    expect(supplyHeadline(supply({ state: "COVERED", coveredBy: "ORDER", onOrder: 40 }))).toBe("Hàng đang về (40 sản phẩm) đã đủ cho thời gian tới.");
    expect(supplyHeadline(supply({ state: "COVERED", coveredBy: "STOCK" }))).toBe("Tồn kho hiện đủ cho thời gian tới.");
  });

  it("suggests an action that matches the state", () => {
    expect(supplyTodo("NEEDS_ORDER")).toMatch(/nhập thêm/);
    expect(supplyTodo("ORDER_LATE")).toMatch(/Giục nhà cung cấp/);
    expect(supplyTodo("COVERED")).toMatch(/Chưa cần nhập thêm/);
  });
});

describe("what needs the owner", () => {
  it("treats a product as done only when it is covered, and falls back to the stored status without a live state", () => {
    expect(isCovered({ supply: supply({ state: "COVERED" }) })).toBe(true);
    expect(isCovered({ supply: null })).toBe(false);
    expect(needsAction({ supply: supply({ state: "ORDER_LATE" }), status: "ORDERED" })).toBe(true);
    expect(needsAction({ supply: supply({ state: "COVERED" }), status: "PENDING" })).toBe(false);
    expect(needsAction({ supply: null, status: "PENDING" })).toBe(true);
    expect(needsAction({ supply: null, status: "ORDERED" })).toBe(false);
  });

  it("can order only a product that still has a quantity to order", () => {
    expect(isOrderable({ supply: supply({ state: "ORDER_PARTIAL", suggestion }), status: "ORDERED", suggestedQty: 14 })).toBe(true);
    expect(isOrderable({ supply: supply({ state: "ORDER_LATE" }), status: "ORDERED", suggestedQty: 0 })).toBe(false);
    expect(isOrderable({ supply: null, status: "PENDING", suggestedQty: 6 })).toBe(true);
  });
});

describe("incoming orders and the live stamp", () => {
  it("shows each order with its date and flags an overdue one", () => {
    expect(incomingLine({ poId: "p", poCode: "PO-1", qty: 10, arrivalDate: "2026-12-05", overdue: false })).toBe("PO-1: 10 sản phẩm, dự kiến về 05/12/2026");
    expect(incomingLine({ poId: "p", poCode: "PO-2", qty: 4, arrivalDate: "2026-12-01", overdue: true })).toBe("PO-2: 4 sản phẩm, dự kiến về 01/12/2026 (đã quá ngày giao)");
  });

  it("tells the live part from the forecast part, in the shop's time zone", () => {
    expect(supplyStamp(supply())).toBe("Tồn kho và đơn đang về cập nhật lúc 14:05 · Dự báo bán tính đến hết 02/12/2026");
    expect(supplyStamp(supply({ forecastAsOf: null }))).toBe("Tồn kho và đơn đang về cập nhật lúc 14:05");
    expect(supplyStamp(supply({ evaluatedAt: "not a date" }))).toBe("Dự báo bán tính đến hết 02/12/2026");
  });
});
