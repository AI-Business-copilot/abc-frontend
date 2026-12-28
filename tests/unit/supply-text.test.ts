import { describe, expect, it } from "vitest";

import type { SupplyView } from "@/api/ai-insights";
import { incomingLine, isCovered, isOrderable, lateOrderNote, needsAction, noSuggestionNote, orderByPhrase, supplyActions, supplyHeadline, supplyStamp, supplyTodo } from "@/pages/ai-insights/supply/supply-text";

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
    // An order past its day, counted for tomorrow: the gap only with that assumption, and no days without its dates.
    const overdue = { poId: "po", poCode: "PO-1", qty: 40, arrivalDate: "2026-11-28", overdue: true };
    const late = { state: "ORDER_LATE" as const, onOrder: 40, gapDays: 1, restockSource: "OPEN_PO", restockInDays: 1, incoming: [overdue] };
    expect(supplyHeadline(supply({ ...late, shortage: { now: { periods: [{ from: "2026-12-03", to: "2026-12-03", fromOffset: 0, toOffset: 0, units: 1 }], beyondHorizon: false }, ifOrdered: null } } as Partial<SupplyView>))).toBe(
      "Đã đặt 40 sản phẩm nhưng chưa có ngày nhận chắc chắn; nếu hàng về ngày 04/12 như hệ thống tạm tính, có thể thiếu hàng trong ngày 03/12. Hãy xác nhận ngày giao với nhà cung cấp.",
    );
    expect(supplyHeadline(supply(late))).toBe("Đã đặt 40 sản phẩm nhưng chưa có ngày nhận chắc chắn; ngày nhận hàng chỉ là tạm tính nên chưa xác định được thời gian thiếu hàng. Hãy xác nhận ngày giao với nhà cung cấp.");
    expect(supplyHeadline(supply({ state: "ORDER_TIGHT", onOrder: 40 }))).toBe("Hàng đang về dự kiến đáp ứng nhu cầu trong thời gian gần, nhưng cửa hàng cần theo dõi kế hoạch nhập đợt tiếp theo.");
    expect(supplyHeadline(supply({ state: "COVERED", coveredBy: "ORDER", onOrder: 40 }))).toBe("Hàng đang về (40 sản phẩm) đã đủ cho thời gian tới.");
    expect(supplyHeadline(supply({ state: "COVERED", coveredBy: "STOCK" }))).toBe("Tồn kho hiện đủ cho thời gian tới.");
  });

  it("suggests an action that matches the state", () => {
    expect(supplyTodo("NEEDS_ORDER")).toMatch(/nhập thêm/);
    expect(supplyTodo("ORDER_LATE")).toMatch(/Giục nhà cung cấp/);
    expect(supplyTodo("COVERED")).toMatch(/Chưa cần nhập thêm/);
  });
});

describe("supplyActions", () => {
  const late = { poId: "po-late", poCode: "PO-L", qty: 5, arrivalDate: "2026-12-01", overdue: true };
  const soon = { poId: "po-soon", poCode: "PO-S", qty: 5, arrivalDate: "2026-12-05", overdue: false };
  const labels = (value: ReturnType<typeof supplyActions>) => value.map((action) => action.label);

  it("offers to order when nothing is on the way or the order is not enough", () => {
    expect(supplyActions(supply({ suggestion }), "v1")).toEqual([{ label: "Nhập hàng", to: "/app/replenishment?variant=v1" }]);
    expect(labels(supplyActions(supply({ state: "ORDER_PARTIAL", onOrder: 5, incoming: [soon], suggestion }), "v1"))).toEqual(["Nhập thêm"]);
  });

  it("watches the order first when it is late or tight, offering more only if a quantity is left", () => {
    expect(supplyActions(supply({ state: "ORDER_TIGHT", onOrder: 5, incoming: [soon] }), "v1")).toEqual([{ label: "Xem đơn PO-S", to: "/purchases/po-soon" }]);
    expect(labels(supplyActions(supply({ state: "ORDER_LATE", onOrder: 10, incoming: [soon, late], suggestion }), "v1"))).toEqual(["Xem đơn PO-L", "Nhập thêm"]);
  });

  it("never offers to order a quantity that is not there, and only shows the order once it covers the product", () => {
    expect(supplyActions(supply(), "v1")).toEqual([]);
    expect(labels(supplyActions(supply({ state: "ORDER_PARTIAL", onOrder: 5, incoming: [soon] }), "v1"))).toEqual(["Xem đơn PO-S"]);
    expect(labels(supplyActions(supply({ state: "COVERED", coveredBy: "ORDER", onOrder: 5, incoming: [soon], suggestion }), "v1"))).toEqual(["Xem đơn PO-S"]);
    expect(supplyActions(supply({ state: "COVERED", coveredBy: "STOCK" }), "v1")).toEqual([]);
  });

  it("says why there is no order button only where one would be expected", () => {
    expect(noSuggestionNote(supply())).toBe("Chưa đủ dữ liệu dự báo để gợi ý số lượng nhập.");
    expect(noSuggestionNote(supply({ suggestion }))).toBeNull();
    expect(noSuggestionNote(supply({ state: "COVERED" }))).toBeNull();
    expect(noSuggestionNote(supply({ state: "ORDER_LATE" }))).toBeNull();
  });

  it("leaves out the gap and the missing quantity on a card that shows them elsewhere", () => {
    expect(supplyHeadline(supply({ state: "ORDER_LATE", onOrder: 40, gapDays: 4 }), true)).not.toContain("thiếu hàng");
    expect(supplyHeadline(supply({ state: "ORDER_PARTIAL", onOrder: 10, suggestion }), true)).toBe("Đã đặt 10 sản phẩm nhưng chưa đủ.");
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
    expect(supplyStamp(supply())).toBe("Tồn kho và đơn đang về cập nhật lúc 14:05 · Dự báo dựa trên số bán đến hết 02/12/2026");
    expect(supplyStamp(supply({ forecastAsOf: null }))).toBe("Tồn kho và đơn đang về cập nhật lúc 14:05");
    expect(supplyStamp(supply({ evaluatedAt: "not a date" }))).toBe("Dự báo dựa trên số bán đến hết 02/12/2026");
  });
});

describe("when to order", () => {
  const late = { ...suggestion, orderByDate: "2026-12-03", leadTimeDays: 7 };

  it("says order before a day that is still ahead, and order today once that day has come", () => {
    expect(orderByPhrase(supply({ suggestion: { ...suggestion, orderByDate: "2026-12-05" } }))).toBe("nên đặt trước 05/12/2026");
    expect(orderByPhrase(supply({ suggestion: late }))).toBe("nên đặt ngay hôm nay");
    expect(orderByPhrase(supply({ suggestion: { ...suggestion, orderByDate: "2026-11-30" } }))).toBe("nên đặt ngay hôm nay");
    expect(orderByPhrase(supply({ suggestion }))).toBeNull();
    expect(orderByPhrase(supply())).toBeNull();
  });

  it("says ordering is already late, with how long the stock lasts, when goods come and the gap, only when there is one", () => {
    expect(lateOrderNote(supply({ suggestion: late, stockoutInDays: 3, gapDays: 4 }))).toBe(
      "Đã trễ: tồn chỉ đủ khoảng 3 ngày nhưng hàng mới về sau khoảng 7 ngày, nên dù đặt hôm nay vẫn có thể thiếu hàng khoảng 4 ngày. Hãy hỏi nhà cung cấp có giao nhanh hơn được không.",
    );
    expect(lateOrderNote(supply({ suggestion: late, stockoutInDays: 3, gapDays: 0 }))).toBeNull();
    // The gap before an order on the way whose day is only assumed: not the new order's, so no days said for it.
    expect(lateOrderNote(supply({ suggestion: late, stockoutInDays: 3, gapDays: 4, restockSource: "OPEN_PO", restockInDays: 1, onOrder: 5, incoming: [{ poId: "p", poCode: "PO-1", qty: 5, arrivalDate: "2026-11-28", overdue: true }] }))).toBeNull();
    expect(lateOrderNote(supply({ suggestion: late, stockoutInDays: null, gapDays: 4 }))).toBeNull();
    expect(lateOrderNote(supply({ suggestion: { ...late, orderByDate: "2026-12-05" }, stockoutInDays: 3, gapDays: 4 }))).toBeNull();
  });
});
