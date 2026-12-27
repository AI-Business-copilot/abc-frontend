import { describe, expect, it } from "vitest";

import type { StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { MARK_NOTE, takesOutAtMark, nextBatch, planFromOrders, planOutcome, planWarnings, thisBatch } from "@/pages/ai-insights/today/order-plan";
import { nextOrderIfOrdered } from "@/pages/ai-insights/today/next-order";

const suggestion = (overrides: Partial<NonNullable<SupplyView["suggestion"]>> = {}): NonNullable<SupplyView["suggestion"]> => ({
  qty: 22, amount: 440_000, unitCost: 20_000, urgency: "HIGH", confidence: "MEDIUM", orderByDate: "2026-12-05", stockoutDate: "2026-12-06",
  supplierId: "s", supplierName: "Nhà cung cấp A", leadTimeDays: 2, minOrderQty: 1, orderMultiple: 1,
  calculation: { rawNeed: 21.4, reviewPeriodDays: 7, safetyStock: 5, landsInDays: 2 }, ...overrides,
});
const supply = (overrides: Partial<SupplyView> = {}): SupplyView => ({
  state: "NEEDS_ORDER", coveredBy: null, severity: "HIGH", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
  stockAvailable: 10, sellableStock: 10, onOrder: 0, hasOverdueOrder: false, incoming: [], dailyRate: 3, daysOfCover: 3, stockoutDate: "2026-12-06",
  stockoutInDays: 3, restockInDays: 8, restockSource: "LEAD_TIME", gapDays: 5, suggestion: suggestion(), ...overrides,
});
// 15 days from 03/12, 3 sold a day, a reserve of 5.
const result = (stock: number[] = [7, 4, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], arrivals: NonNullable<StockProjectionResult["projection"]>["arrivals"] = []): StockProjectionResult => ({
  startDate: "2026-12-03", evaluatedAt: null, forecastAsOf: null,
  projection: { basis: "FORECAST", stock, demand: Array(15).fill(3), withOrder: null, arrivals, stockoutOffset: 3, safetyStock: 5, leadTimeDays: 2 },
} as StockProjectionResult);

const plan = (qty: number, view = supply(), projected = result()) => {
  const next = nextOrderIfOrdered(projected, view, qty);
  return { next, outcome: planOutcome(next, view, qty, "chai"), batch: nextBatch(next, "2026-12-03") };
};

describe("Kế hoạch nhập hàng", () => {
  it("counts the days the stock stays at or above the reserve after the goods land, against the ordering cycle", () => {
    // 22 lands on 05/12 (23), falls 3 a day and goes under 5 on 12/12: 7 days, as long as the cycle.
    const { outcome, batch } = plan(22);
    expect(outcome).toEqual({
      kind: "days", days: 7, text: "Dự kiến duy trì tồn kho không thấp hơn mức dự phòng từ 05/12 đến 11/12.",
      compare: "So với chu kỳ đặt hàng thông thường: 7 ngày.", notes: [],
    });
    expect(batch).toEqual({ facts: [{ label: "Dự kiến nên đặt", value: "10/12" }, { label: "Cần nhận chậm nhất", value: "12/12" }], note: "Để hạn chế nguy cơ tồn kho xuống dưới mức dự phòng." });
    expect(thisBatch(supply(), plan(22).next)).toEqual({ facts: [{ label: "Nếu đặt hôm nay", value: "03/12" }, { label: "Dự kiến nhận hàng", value: "05/12" }], note: "Thời gian giao hàng: 2 ngày." });
    // Fewer: a shorter stretch, said so.
    expect(plan(10).outcome).toMatchObject({ kind: "days", days: 3, notes: ["Cần đặt đợt tiếp theo sớm hơn chu kỳ thông thường."] });
  });

  it("names the supplier's rules as the cause of a longer stretch, only for the suggested quantity", () => {
    const view = supply({ suggestion: suggestion({ qty: 30, orderMultiple: 10 }) });
    expect(plan(30, view).outcome).toMatchObject({ kind: "days", days: 9, notes: ["Thời gian này dài hơn chu kỳ đặt hàng thông thường. Số lượng đề xuất đã được tăng từ 21,4 chai lên 30 chai theo quy định đặt hàng của nhà cung cấp."] });
    expect(plan(33, view).outcome).toMatchObject({ kind: "days", days: 10, notes: [] });
  });

  it("says when the reserve is not reached at all, or is held past the projected days", () => {
    const low = supply({ stockAvailable: 2, sellableStock: 2 });
    const under = plan(1, low, result([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
    expect(under.outcome).toEqual({ kind: "under", text: "Ngay sau khi nhận hàng, tồn kho dự kiến vẫn thấp hơn mức dự phòng." });
    expect(under.batch).toEqual({ facts: [{ label: "Dự kiến nên đặt", value: "Hôm nay" }, { label: "Cần nhận chậm nhất", value: "05/12" }], note: "Cần đặt thêm ngay hôm nay." });
    const beyond = plan(200);
    expect(beyond.outcome).toEqual({ kind: "beyond", text: "Dự kiến duy trì mức dự phòng đến hết ngày 17/12 (hết kỳ dự báo). Chưa xác định được thời điểm cần nhận đợt hàng tiếp theo." });
    expect(beyond.batch).toEqual({ facts: [{ label: "Dự kiến nên đặt", value: "Chưa xác định" }], note: "Chưa xác định ngày cần đặt đợt tiếp theo trong phạm vi dự báo." });
  });

  it("dates the next order before this one lands, or on the day it lands, without saying 'as soon as it lands'", () => {
    // 4 days to deliver: 10 lands on 07/12 and is under 5 on 08/12, ordered 4 days before.
    const slow = supply({ suggestion: suggestion({ leadTimeDays: 4 }) });
    expect(plan(10, slow).batch).toEqual({ facts: [{ label: "Dự kiến nên đặt", value: "04/12" }, { label: "Cần nhận chậm nhất", value: "08/12" }], note: "Theo phương án này, cần đặt thêm trước khi nhận đợt hàng hiện tại." });
    // 7 lands on 05/12 and is under 5 on 07/12: ordered on the day it lands.
    expect(plan(7).batch).toEqual({ facts: [{ label: "Dự kiến nên đặt", value: "05/12" }, { label: "Cần nhận chậm nhất", value: "07/12" }], note: "Dự kiến cần đặt tiếp ngay trong ngày nhận đợt này." });
  });

  it("warns about the supplier's rules, a quantity short of the need, and a shortage before the goods land", () => {
    const view = supply({ suggestion: suggestion({ qty: 30, minOrderQty: 30, orderMultiple: 10 }) });
    expect(planWarnings(view, 25, result(), "chai")).toEqual([
      "Số lượng này thấp hơn mức đặt tối thiểu 30 chai.",
      "Số lượng đặt chưa đúng bội số 10.",
    ]);
    expect(planWarnings(supply(), 21, result(), "chai")).toEqual(["Số lượng này thấp hơn lượng cần bổ sung để đáp ứng nhu cầu và duy trì tồn kho dự phòng."]);
    expect(planWarnings(supply(), 22, result(), "chai")).toEqual([]);
    // 2 on the shelf: gone the first day, whatever the quantity.
    expect(planWarnings(supply({ stockAvailable: 2 }), 100, result(), "chai")).toEqual(["Dù đặt số lượng này, cửa hàng vẫn có thể thiếu hàng trước ngày nhận hàng."]);
  });

  it("with nothing to order, dates the next order from the orders on the way", () => {
    const view = supply({ suggestion: null, incoming: [{ poId: "po-1", poCode: "PO-1", qty: 30, arrivalDate: "2026-12-08", overdue: false }] });
    const projected = result([7, 4, 1, 0, 0, 27, 24, 21, 18, 15, 12, 9, 6, 3, 0], [{ offset: 5, poCode: "PO-1", qty: 30, overdue: false }]);
    const found = planFromOrders(view, projected);
    expect(found?.basis).toBe("Dựa trên số lượng hàng dự kiến còn nhận từ đơn PO-1 và tồn kho hiện tại.");
    // Under 5 on 16/12, two days to deliver.
    expect(nextBatch(found!.next, "2026-12-03")).toEqual({ facts: [{ label: "Dự kiến nên đặt", value: "14/12" }, { label: "Cần nhận chậm nhất", value: "16/12" }], note: "Để hạn chế nguy cơ tồn kho xuống dưới mức dự phòng." });
    expect(planFromOrders(supply({ suggestion: null }), result())).toBeNull();
    // Already under the reserve today with nothing on the way: the day to order is gone, said with its own date.
    const late = planFromOrders(supply({ suggestion: null, recentOrders: [{ poId: "po-0", poCode: "PO-0", status: "COMPLETED", orderDate: "2026-11-20", expectedDate: null, orderedQty: 40, receivedQty: 40, supplierName: null, receipts: [] }] }), result([4, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]));
    expect(nextBatch(late!.next, "2026-12-03")).toEqual({ facts: [{ label: "Dự kiến nên đặt", value: "Cần đặt ngay" }, { label: "Cần nhận chậm nhất", value: "03/12" }], note: "Đã quá ngày nên đặt 01/12." });
  });

  it("explains the drop only when a lot reaches its handling mark within the projected days", () => {
    expect(MARK_NOTE).toBe("Tồn kho dự kiến đã tính đến lượng hàng không còn được bán khi đến mốc xử lý.");
    const withMark = result();
    withMark.projection!.writeOff = [0, 0, 3, ...Array(12).fill(0)];
    expect(takesOutAtMark(withMark)).toBe(true);
    expect(takesOutAtMark(result())).toBe(false);
  });
});
