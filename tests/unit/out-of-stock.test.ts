import { describe, expect, it } from "vitest";

import type { IncomingOrder, Insight, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { isOutOfStockWithOrders, outOfStock } from "@/pages/ai-insights/today/out-of-stock";

// As the backend's evaluateSupply gives it (GIẢ LẬP): nothing to sell on 31/12, 40 on an order past its day 21/12, 2 a day.
const order = (overrides: Partial<IncomingOrder> = {}): IncomingOrder => ({
  poId: "po-1", poCode: "PO261214-002", qty: 40, arrivalDate: "2026-12-21", overdue: true, estimatedArrival: false, partlyReceived: false,
  orderedQty: 40, receivedQty: 0, orderDate: "2026-12-14", supplierName: "Xưởng may Phương Nam", receipts: [], ...overrides,
} as IncomingOrder);
const run = (fromOffset: number, toOffset: number, from: string, to: string) => ({ fromOffset, toOffset, from, to, days: toOffset - fromOffset + 1, units: 2 * (toOffset - fromOffset + 1) });
const supply = (overrides: Partial<SupplyView> = {}): SupplyView => ({
  state: "ORDER_LATE", coveredBy: null, severity: "CRITICAL", evaluatedAt: "2026-12-31T03:00:00.000Z", forecastAsOf: "2026-12-30",
  stockAvailable: 0, sellableStock: 0, sellableNow: 0, atMarkUnits: 0, onOrder: 40, hasOverdueOrder: true, incoming: [order()],
  coverDays: 12, supplierCount: 1, dailyRate: 2, daysOfCover: 0, stockoutDate: "2026-12-31", stockoutInDays: 0, restockInDays: 1, restockSource: "OPEN_PO", gapDays: 1,
  shortage: { now: { periods: [run(0, 0, "2026-12-31", "2026-12-31"), run(21, 27, "2027-01-21", "2027-01-27")], days: 8, units: 16, beyondHorizon: true }, ifOrdered: null, orderArrivalOffset: null },
  suggestion: null, ...overrides,
} as SupplyView);
const projection = (arrivalOffset = 1): StockProjectionResult => ({
  startDate: "2026-12-31", evaluatedAt: "2026-12-31T03:00:00.000Z", forecastAsOf: "2026-12-30",
  projection: {
    basis: "FORECAST", stock: [0, 38, 36, 34, 32, 30, 28, 26, 24, 22, 20, 18, 16, 14, 12, 10, 8, 6, 4, 2, 0, 0, 0, 0, 0, 0, 0, 0], demand: Array(28).fill(2),
    withOrder: null, arrivals: [{ offset: arrivalOffset, poCode: "PO261214-002", qty: 40, overdue: true }], stockoutOffset: 0, safetyStock: 7.3, leadTimeDays: 5,
  },
} as StockProjectionResult);
const finding = (view: SupplyView) => ({ id: "f", type: "STOCKOUT_RISK", supply: view }) as unknown as Insight;

describe("Hết hàng, có đơn đang về — a layout of its own", () => {
  it("is only for nothing to sell with goods still to come", () => {
    expect(isOutOfStockWithOrders(supply())).toBe(true);
    expect(isOutOfStockWithOrders(supply({ sellableNow: 3, stockAvailable: 3 }))).toBe(false);
    expect(isOutOfStockWithOrders(supply({ incoming: [], onOrder: 0, state: "NEEDS_ORDER" }))).toBe(false);
    expect(isOutOfStockWithOrders(supply({ state: "COVERED" }))).toBe(false);
  });

  it("an order past its day: the card, the assumed day once, the step to confirm it, and the next order in two lines", () => {
    const view = outOfStock(finding(supply()), projection(), "cái")!;
    // One order: its card says the quantity; no line over it saying it again.
    expect(view.lead).toBeNull();
    expect(view.one).toEqual({
      poId: "po-1", poCode: "PO261214-002", supplier: "Xưởng may Phương Nam", badge: { text: "Quá ngày giao", tone: "bad" },
      facts: [{ label: "Còn chờ nhận", value: "40 cái" }, { label: "Ngày hẹn giao", value: "21/12" }],
      notes: ["Nếu hàng về ngày 01/01 như hệ thống tạm tính, dự kiến có hàng bán trở lại từ ngày này. Nếu giao muộn hơn, thời gian thiếu hàng có thể kéo dài."],
    });
    // The return to sale is said on the card, on its condition: not a second time.
    expect(view.back).toEqual([]);
    expect(view.todo).toEqual({ text: "Liên hệ nhà cung cấp để xác nhận lại ngày giao.", order: { poId: "po-1", poCode: "PO261214-002" }, closeShort: null });
    // The days rest on the assumed delivery: the condition over them.
    expect(view.next).toEqual({ cond: "Theo lịch nhận hàng tạm tính:", lines: ["Dự kiến thiếu hàng lại từ 21/01 nếu không nhập thêm.", "Nên đặt tiếp ngày 12/01 để nhận chậm nhất 17/01, nhằm duy trì mức dự phòng."] });
    expect(view.more).toBeNull();
    expect(view.many).toBeNull();
  });

  it("an order on its day: the day it lands and when there is something to sell again, from the walk", () => {
    const due = supply({
      incoming: [order({ arrivalDate: "2027-01-03", overdue: false })], hasOverdueOrder: false, restockInDays: 3, gapDays: 3,
      shortage: { now: { periods: [run(0, 2, "2026-12-31", "2027-01-02"), run(23, 27, "2027-01-23", "2027-01-27")], days: 8, units: 16, beyondHorizon: true }, ifOrdered: null, orderArrivalOffset: null },
    });
    const view = outOfStock(finding(due), projection(3), "cái")!;
    expect(view.one).toMatchObject({ badge: { text: "Chưa đến ngày giao" }, facts: [{ label: "Còn chờ nhận", value: "40 cái" }, { label: "Dự kiến nhận", value: "03/01" }], notes: [] });
    expect(view.back).toEqual(["Dự kiến có hàng bán trở lại từ 03/01."]);
    expect(view.todo.text).toBe("Liên hệ nhà cung cấp để hỏi khả năng giao sớm hơn.");
    // A day the supplier gave: the next order said plainly, no condition over it.
    expect(view.next.cond).toBeNull();
  });

  it("never says the goods end the shortage when the walk runs short to its last day", () => {
    const open = supply({ shortage: { now: { periods: [run(0, 27, "2026-12-31", "2027-01-27")], days: 28, units: 56, beyondHorizon: true }, ifOrdered: null, orderArrivalOffset: null } });
    expect(outOfStock(finding(open), projection(), "cái")!.back).toEqual(["Chưa dự kiến có hàng bán trở lại trong kỳ dự báo (đến 27/01)."]);
  });

  it("no delivery day recorded: the estimate said as not confirmed, once, and the step to confirm a day", () => {
    const guess = supply({ incoming: [order({ arrivalDate: "2027-01-04", overdue: false, estimatedArrival: true })], restockInDays: 4, gapDays: 4,
      shortage: { now: { periods: [run(0, 3, "2026-12-31", "2027-01-03")], days: 4, units: 8, beyondHorizon: false }, ifOrdered: null, orderArrivalOffset: null } });
    const view = outOfStock(finding(guess), projection(4), "cái")!;
    expect(view.one).toMatchObject({
      badge: { text: "Chưa ghi nhận ngày giao", tone: "warn" }, facts: [{ label: "Còn chờ nhận", value: "40 cái" }, { label: "Ngày nhận ước tính", value: "04/01" }],
      notes: ["Ngày 04/01 do hệ thống ước tính, chưa phải ngày nhà cung cấp xác nhận.", "Nếu hàng về ngày 04/01 như hệ thống tạm tính, dự kiến có hàng bán trở lại từ ngày này. Nếu giao muộn hơn, thời gian thiếu hàng có thể kéo dài."],
    });
    expect(view.back).toEqual([]);
    expect(view.todo.text).toBe("Liên hệ nhà cung cấp để xác nhận ngày giao.");
  });

  it("part received and past its day: what came in, what is left, and where to handle the rest short", () => {
    const part = supply({ incoming: [order({ qty: 36, orderedQty: 50, receivedQty: 14, partlyReceived: true, arrivalDate: "2026-12-29" })], onOrder: 36 });
    const view = outOfStock(finding(part), projection(), "cái")!;
    expect(view.one!.facts).toEqual([{ label: "Đã nhận", value: "14/50 cái" }, { label: "Còn chờ nhận", value: "36 cái" }, { label: "Ngày hẹn giao", value: "29/12" }]);
    expect(view.todo.closeShort).toEqual({ poId: "po-1", poCode: "PO261214-002" });
  });

  it("several orders: one list by the day they are counted on, no card, the step naming the order", () => {
    const many = supply({
      onOrder: 48,
      incoming: [order({ qty: 12, orderedQty: 12, arrivalDate: "2026-12-29" }), order({ poId: "po-2", poCode: "PO-2", qty: 20, orderedQty: 20, arrivalDate: "2027-01-04", overdue: false }), order({ poId: "po-3", poCode: "PO-3", qty: 16, orderedQty: 16, arrivalDate: "2027-01-09", overdue: false, estimatedArrival: true })],
    });
    const result = projection();
    result.projection!.arrivals = [{ offset: 1, poCode: "PO261214-002", qty: 12, overdue: true }, { offset: 4, poCode: "PO-2", qty: 20, overdue: false }, { offset: 9, poCode: "PO-3", qty: 16, overdue: false }];
    const view = outOfStock(finding(many), result, "cái")!;
    expect(view.lead).toBe("Đang chờ nhận 48 cái từ 3 đơn nhập hàng.");
    expect(view.one).toBeNull();
    expect(view.many!.open.map((row) => row.poCode)).toEqual(["PO261214-002", "PO-2", "PO-3"]);
    expect(view.many!.issues).toBe("1 đơn quá ngày giao · 1 đơn chưa có ngày giao");
    expect(view.todo.order).toEqual({ poId: "po-1", poCode: "PO261214-002" });
  });

  it("with more to order besides: the quantity apart, after the order's step, and no next-order lines of its own", () => {
    const more = supply({ incoming: [order({ qty: 8, orderedQty: 8 })], onOrder: 8,
      shortage: { now: { periods: [run(0, 0, "2026-12-31", "2026-12-31"), run(21, 27, "2027-01-21", "2027-01-27")], days: 8, units: 16, beyondHorizon: true }, ifOrdered: null, orderArrivalOffset: 5 },
      suggestion: { qty: 22, amount: 1_100_000, unitCost: 50_000, leadTimeDays: 5, minOrderQty: 1, orderMultiple: 1 } as SupplyView["suggestion"] });
    const view = outOfStock(finding(more), projection(), "cái")!;
    expect(view.more).toEqual({ qty: "22 cái", reason: "Lượng hàng đang về chưa đủ với nhu cầu và mức dự phòng sắp tới.", landing: "Nếu đặt hôm nay, dự kiến nhận đơn mới ngày 05/01." });
    expect(view.next).toEqual({ cond: null, lines: [] });
    // No landing day from the server's walk: not made up from the lead time.
    expect((outOfStock(finding(supply({ suggestion: more.suggestion })), projection(), "cái")!.more as { landing: string }).landing).toBe("Chưa xác định ngày nhận đơn mới.");
    // No quantity from the server in a state that asks for more: said so, none made up.
    expect(outOfStock(finding(supply({ state: "ORDER_PARTIAL" })), projection(), "cái")!.more).toEqual({ story: "Nên nhập thêm hàng, nhưng chưa đủ số liệu để xác định cần bổ sung bao nhiêu." });
  });
});
