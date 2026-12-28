import { describe, expect, it } from "vitest";

import type { StockProjectionResult, SupplyView } from "@/api/ai-insights";
import {
  MARK_NOTE, comparePlans, compareLine, nextBox, orderTerms, planAssumptions, planBasis, planCost, planDay, planFromOrders, planResult, planWarnings,
  planWhen, serverLineFor, shortBeforeLanding, stockoutAfter, takesOutAtMark, type PlanBox,
} from "@/pages/ai-insights/today/order-plan";
import { stockWithOrder, withPlannedOrder } from "@/pages/ai-insights/today/next-order";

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
type Arrivals = NonNullable<StockProjectionResult["projection"]>["arrivals"];
// 15 days from 03/12, 3 sold a day, a reserve of 5.
const result = (stock: number[] = [7, 4, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], arrivals: Arrivals = [], safetyStock = 5): StockProjectionResult => ({
  startDate: "2026-12-03", evaluatedAt: null, forecastAsOf: null,
  projection: { basis: "FORECAST", stock, demand: Array(15).fill(3), withOrder: null, arrivals, stockoutOffset: 3, safetyStock, leadTimeDays: 2 },
} as StockProjectionResult);
// The same with the server's line for the suggested 22.
const withServerLine = (view = supply()) => {
  const base = result();
  const line = stockWithOrder(base, view, 22)!;
  return { ...base, projection: { ...base.projection!, withOrder: { qty: 22, arrivalOffset: line.landing, stock: line.series } } } as StockProjectionResult;
};
const TODAY = "2026-12-03";
const plan = (qty: number, view = supply(), projected = result(), today = TODAY) => planResult(projected, view, qty, planDay(projected, view, today));

describe("Kế hoạch nhập hàng — the day of the plan", () => {
  it("reads the plan from the first day of its own line, as today's or as another day's", () => {
    const today = planDay(result(), supply(), TODAY);
    expect(today).toEqual({ origin: "2026-12-03", isToday: true, stale: false, mismatch: null });
    expect(planWhen(today, 2)).toBe("Nếu đặt hôm nay (03/12) · Dự kiến nhận hàng 05/12");
    const older = planDay(result(), supply(), "2026-12-04");
    expect(older).toMatchObject({ isToday: false, stale: true });
    expect(planWhen(older, 2)).toBe("Theo phương án đặt ngày 03/12 · Dự kiến nhận hàng 05/12");
  });

  it("makes up no day without one, and never pairs a suggestion and a line read on different days", () => {
    const none = planDay({ ...result(), startDate: null }, supply(), TODAY);
    expect(planWhen(none, 2)).toBe("Chưa xác định ngày nhận hàng");
    expect(planWhen(planDay(result(), supply(), TODAY), null)).toBe("Nếu đặt hôm nay (03/12) · Chưa xác định ngày nhận hàng");
    expect(planDay({ ...result(), startDate: "2026-12-02" }, supply(), TODAY).mismatch).toEqual({ suggestion: "2026-12-03", projection: "2026-12-02" });
  });
});

describe("Kế hoạch nhập hàng — the two results", () => {
  it("dates the next order to keep the reserve and, apart from it, the day the shelf runs empty", () => {
    // 22 lands on 05/12 (23), falls 3 a day: under 5 on 12/12, ordered 2 days before; empty with demand on 13/12.
    const { next, out } = plan(22);
    expect(next).toEqual({ value: "10/12", date: true, state: "known", lines: [{ text: "Cần nhận chậm nhất 12/12", strong: true }, { text: "Để duy trì mức dự phòng" }], compare: null });
    expect(out).toEqual({ value: "13/12", date: true, state: "known", lines: [{ text: "Nếu không đặt thêm sau đợt này" }], compare: null });
  });

  it("says one thing special about the next order: before or on the day this one lands, or under the reserve on landing", () => {
    // 4 days to deliver: 10 lands on 07/12 and is under 5 on 08/12, ordered 4 days before.
    expect(plan(10, supply({ suggestion: suggestion({ leadTimeDays: 4 }) })).next.lines[1].text).toBe("Theo phương án này, cần đặt tiếp trước khi nhận đợt hàng này.");
    // 7 lands on 05/12 and is under 5 on 07/12: ordered on the day it lands.
    expect(plan(7).next).toMatchObject({ value: "05/12", lines: [{ text: "Cần nhận chậm nhất 07/12" }, { text: "Dự kiến cần đặt tiếp ngay ngày nhận đợt này." }] });
    // 2 on the shelf and 1 ordered: under the reserve and empty on the day it lands, the next order due today.
    const low = plan(1, supply({ stockAvailable: 2, sellableStock: 2 }));
    expect(low.next).toMatchObject({ value: "Hôm nay", date: false, lines: [{ text: "Cần nhận chậm nhất 05/12" }, { text: "Ngay ngày nhận hàng, tồn dự kiến vẫn thấp hơn mức dự phòng." }] });
    expect(low.out).toMatchObject({ value: "05/12", lines: [{ text: "Ngay ngày nhận hàng" }, { text: "Nếu không đặt thêm sau đợt này" }] });
    // The same plan read the day after: its own date, not "today".
    expect(plan(1, supply({ stockAvailable: 2, sellableStock: 2 }), result(), "2026-12-04").next.value).toBe("03/12");
  });

  it("says an order day already gone, with its date, only for today's plan", () => {
    const recent = [{ poId: "po-0", poCode: "PO-0", status: "COMPLETED", orderDate: "2026-11-20", expectedDate: null, orderedQty: 40, receivedQty: 40, supplierName: null, receipts: [] }] as SupplyView["recentOrders"];
    const view = supply({ suggestion: null, recentOrders: recent });
    const projected = result([4, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
    const late = planFromOrders(view, projected)!;
    expect(nextBox(late.next, planDay(projected, view, TODAY), true)).toMatchObject({ value: "Cần đặt ngay", lines: [{ text: "Cần nhận chậm nhất 03/12" }, { text: "Đã quá ngày nên đặt 01/12." }] });
    expect(nextBox(late.next, planDay(projected, view, "2026-12-05"), true).value).toBe("03/12");
  });

  it("tells no day inside the projected days apart from too little to tell", () => {
    const beyond = plan(200);
    expect(beyond.next).toMatchObject({ value: "Chưa xác định", state: "none", lines: [{ text: "Chưa xác định ngày cần đặt tiếp trong kỳ dự báo đến 17/12." }] });
    expect(beyond.out).toMatchObject({ value: "Chưa hết hàng", state: "none", lines: [{ text: "Trong kỳ dự báo đến 17/12" }, { text: "Nếu không đặt thêm sau đợt này" }] });
    // Landing past the projected days.
    const far = plan(22, supply({ suggestion: suggestion({ leadTimeDays: 20 }) }));
    expect(far.next).toMatchObject({ value: "Chưa xác định", state: "missing", lines: [{ text: "Chưa đủ số liệu để tính lịch nhập tiếp." }] });
    expect(far.out).toMatchObject({ value: "Chưa xác định", state: "missing", lines: [{ text: "Chưa đủ số liệu sau ngày nhận hàng." }] });
  });

  it("with no reserve, dates no next order but still the day the shelf runs empty", () => {
    const projected = result(undefined, [], 0);
    const view = supply({ suggestion: suggestion({ calculation: { rawNeed: 21.4, reviewPeriodDays: 7, safetyStock: 0 } }) });
    const found = plan(22, view, projected);
    expect(found.next.state).toBe("none");
    expect(found.out.value).toBe("13/12");
    expect(planBasis(found.nextOrder, projected, view, "chai", found.emptyOn)?.lines).toEqual(["Mức dự phòng bằng 0, nên chưa xác định được ngày nên đặt tiếp dựa trên mức dự phòng."]);
  });

  it("counts an empty end of day as running out only with demand on it", () => {
    expect(stockoutAfter([3, 0, 0], [3, 0, 2], 1)).toBe(2);
    expect(stockoutAfter([3, 0, 0], [3, 0, 0], 1)).toBeNull();
    // Before the landing does not count.
    expect(stockoutAfter([0, 4, 1], [3, 3, 3], 1)).toBeNull();
  });
});

describe("Kế hoạch nhập hàng — a tried quantity against the suggested one", () => {
  const compared = (qty: number, projected = withServerLine()) => {
    const day = planDay(projected, supply(), TODAY);
    const tried = planResult(projected, supply(), qty, day);
    return comparePlans(tried, serverLineFor(projected, 22) ? planResult(projected, supply(), 22, day) : null, 22, "chai");
  };

  it("puts the suggested quantity's day under each result, or says it is the same", () => {
    // 25: under 5 on 13/12 (ordered 11/12), empty on 14/12.
    const more = compared(25);
    expect(more.next).toMatchObject({ value: "11/12", compare: "Theo đề xuất 22 chai: 10/12" });
    expect(more.out).toMatchObject({ value: "14/12", compare: "Theo đề xuất 22 chai: 13/12" });
    const same = compared(23);
    expect(same.next.compare).toBe("Không đổi so với đề xuất");
    expect(same.out.compare).toBe("Không đổi so với đề xuất");
  });

  it("says neither has a day in the projected days, or only the suggested one, without a made-up gap", () => {
    const far = compared(200);
    expect(far.next.compare).toBe("Theo đề xuất 22 chai: 10/12");
    expect(far.out.compare).toBe("Theo đề xuất 22 chai: 13/12");
    const none: PlanBox = { value: "Chưa hết hàng", date: false, state: "none", lines: [], compare: null };
    const known: PlanBox = { value: "20/12", date: true, state: "known", lines: [], compare: null };
    const missing: PlanBox = { value: "Chưa xác định", date: false, state: "missing", lines: [], compare: null };
    const words = { both: "cũng chưa hết trong kỳ", one: "chưa hết trong kỳ" };
    expect(compareLine(none, none, "Theo đề xuất 12 chai", words)).toBe("Theo đề xuất 12 chai: cũng chưa hết trong kỳ");
    expect(compareLine(known, none, "Theo đề xuất 12 chai", words)).toBe("Theo đề xuất 12 chai: chưa hết trong kỳ");
    expect(compareLine(known, missing, "Theo đề xuất 12 chai", words)).toBeNull();
    expect(compareLine(missing, known, "Theo đề xuất 12 chai", words)).toBeNull();
  });

  it("compares only with the server's own line for the suggested quantity", () => {
    expect(serverLineFor(result(), 22)).toBe(false);
    const alone = compared(25, result());
    expect(alone.next.compare).toBeNull();
    expect(alone.out.compare).toBeNull();
  });
});

describe("Kế hoạch nhập hàng — quantity, cost and warnings", () => {
  it("says the order rules above 1, and what a quantity breaks, together when both", () => {
    const strict = suggestion({ qty: 30, minOrderQty: 30, orderMultiple: 10 });
    expect(orderTerms(strict, "chai")).toBe("Đặt tối thiểu 30 chai · Bội số đặt hàng 10 chai");
    expect(orderTerms(suggestion(), "chai")).toBeNull();
    const view = supply({ suggestion: strict });
    expect(planWarnings(view, 25, "chai")).toEqual(["Số lượng này chưa đáp ứng mức đặt tối thiểu 30 và bội số 10 chai."]);
    expect(planWarnings(view, 20, "chai")).toEqual([
      "Số lượng này thấp hơn mức đặt tối thiểu 30 chai.",
      "Số lượng này thấp hơn lượng cần bổ sung để đáp ứng nhu cầu và duy trì dự phòng (khoảng 21,4 chai).",
    ]);
    expect(planWarnings(view, 35, "chai")).toEqual(["Số lượng đặt chưa đúng bội số 10 chai."]);
    expect(planWarnings(supply(), 21, "chai")).toEqual(["Số lượng này thấp hơn lượng cần bổ sung để đáp ứng nhu cầu và duy trì dự phòng (khoảng 21,4 chai)."]);
    expect(planWarnings(supply(), 22, "chai")).toEqual([]);
  });

  it("prices the quantity from the same unit cost, never shows a price not set as free, and hides one not to be seen", () => {
    expect(planCost(suggestion(), 22)).toEqual({ kind: "amount", amount: 440_000, diff: null });
    expect(planCost(suggestion(), 25)).toEqual({ kind: "amount", amount: 500_000, diff: 60_000 });
    expect(planCost(suggestion(), 20)).toEqual({ kind: "amount", amount: 400_000, diff: -40_000 });
    expect(planCost(suggestion({ amount: 0, unitCost: 0 }), 25)).toEqual({ kind: "noPrice" });
    expect(planCost(suggestion({ amount: null, unitCost: null }), 25)).toEqual({ kind: "hidden" });
    expect(planCost(suggestion({ unitCost: null }), 25)).toEqual({ kind: "unknown" });
  });

  it("warns of a shortage before the goods land apart from the quantity", () => {
    expect(shortBeforeLanding(result([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 2)).toBe(true);
    expect(shortBeforeLanding(result(), 2)).toBe(false);
  });

  it("draws no line of a new order on the chart for an invalid quantity", () => {
    const projected = withServerLine();
    expect(withPlannedOrder(projected, supply(), null)?.projection?.withOrder).toBeNull();
    expect(withPlannedOrder(projected, supply(), undefined)).toBe(projected);
    expect(withPlannedOrder(projected, supply(), 25)?.projection?.withOrder?.qty).toBe(25);
  });
});

describe("Kế hoạch nhập hàng — grounds and guesses", () => {
  it("explains the next order from the reserve, how long it holds and the delivery time", () => {
    const found = plan(22);
    expect(planBasis(found.nextOrder, result(), supply(), "chai", found.emptyOn)).toEqual({
      facts: [
        { label: "Mức dự phòng đang dùng", value: "5 chai" },
        { label: "Dự kiến giữ mức dự phòng đến hết", value: "11/12" },
        { label: "Thời gian duy trì kể từ khi nhận", value: "7 ngày" },
        { label: "Chu kỳ đặt hàng đang dùng", value: "7 ngày" },
      ],
      lines: [
        "Từ 12/12, tồn cuối ngày có thể xuống dưới mức dự phòng.",
        "Với thời gian giao 2 ngày, cần đặt đợt tiếp theo vào khoảng 10/12 để hàng dự kiến về kịp.",
        "Xuống dưới mức dự phòng không đồng nghĩa với hết hàng.",
      ],
      mark: false,
    });
    // 10: 3 days, shorter than the cycle.
    const short = plan(10);
    expect(planBasis(short.nextOrder, result(), supply(), "chai", short.emptyOn)?.lines).toContain("Theo phương án này, cần nhập tiếp sớm hơn chu kỳ thông thường.");
    const beyond = plan(200);
    expect(planBasis(beyond.nextOrder, result(), supply(), "chai")?.lines).toEqual(["Chưa dự kiến xuống dưới mức dự phòng đến hết 17/12."]);
    const low = plan(1, supply({ stockAvailable: 2, sellableStock: 2 }));
    expect(planBasis(low.nextOrder, result(), supply(), "chai", low.emptyOn)?.lines).toEqual(["Ngay ngày nhận, tồn cuối ngày dự kiến thấp hơn mức dự phòng."]);
  });

  it("names the guessed arrival of the orders in the line only", () => {
    expect(planAssumptions(result(undefined, [{ offset: 1, poCode: "PO-1", qty: 5, overdue: true }]), supply())).toEqual(["Đơn quá ngày giao được tạm tính về sớm nhất ngày 04/12."]);
    const incoming = (code: string, day: string) => ({ poId: code, poCode: code, qty: 5, arrivalDate: day, overdue: false, estimatedArrival: true });
    const one = supply({ incoming: [incoming("PO-2", "2026-12-08")] });
    expect(planAssumptions(result(undefined, [{ offset: 5, poCode: "PO-2", qty: 5, overdue: false }]), one)).toEqual(["Đơn chưa có ngày giao được tạm tính nhận vào ngày 08/12."]);
    const two = supply({ incoming: [incoming("PO-2", "2026-12-08"), incoming("PO-3", "2026-12-10")] });
    expect(planAssumptions(result(undefined, [{ offset: 5, poCode: "PO-2", qty: 5, overdue: false }, { offset: 7, poCode: "PO-3", qty: 5, overdue: false }]), two)).toEqual(["Ngày nhận của các đơn chưa có lịch giao là ngày hệ thống ước tính."]);
    // An order with the supplier's day: nothing to say.
    expect(planAssumptions(result(undefined, [{ offset: 5, poCode: "PO-4", qty: 5, overdue: false }]), supply())).toEqual([]);
  });

  it("with nothing to order, dates the next order from the orders on the way", () => {
    const view = supply({ suggestion: null, incoming: [{ poId: "po-1", poCode: "PO-1", qty: 30, arrivalDate: "2026-12-08", overdue: false }] });
    const projected = result([7, 4, 1, 0, 0, 27, 24, 21, 18, 15, 12, 9, 6, 3, 0], [{ offset: 5, poCode: "PO-1", qty: 30, overdue: false }]);
    const found = planFromOrders(view, projected);
    expect(found?.basis).toBe("Dựa trên tồn kho có thể bán và hàng dự kiến còn nhận từ đơn PO-1.");
    // Under 5 on 16/12, two days to deliver.
    expect(nextBox(found!.next, planDay(projected, view, TODAY), true)).toMatchObject({ value: "14/12", lines: [{ text: "Cần nhận chậm nhất 16/12" }, { text: "Để duy trì mức dự phòng" }] });
    const both = result([7, 4, 1, 0, 0, 27, 24, 21, 48, 40, 30, 20, 10, 4, 1], [{ offset: 5, poCode: "PO-1", qty: 30, overdue: false }, { offset: 8, poCode: "PO-2", qty: 30, overdue: false }]);
    expect(planFromOrders(view, both)?.basis).toBe("Dựa trên tồn kho có thể bán và các đơn đang về.");
    // Above the reserve to the end of the projected days: no plan to show.
    expect(planFromOrders(view, result([7, 4, 1, 0, 0, 27, 26, 25, 24, 23, 22, 21, 20, 19, 18], [{ offset: 5, poCode: "PO-1", qty: 30, overdue: false }]))).toBeNull();
    expect(planFromOrders(supply({ suggestion: null }), result())).toBeNull();
  });

  it("explains the drop only when a lot reaches its handling mark within the projected days", () => {
    expect(MARK_NOTE).toBe("Tồn kho dự kiến đã tính đến lượng hàng không còn được bán khi đến mốc xử lý.");
    const withMark = result();
    withMark.projection!.writeOff = [0, 0, 3, ...Array(12).fill(0)];
    expect(takesOutAtMark(withMark)).toBe(true);
    expect(takesOutAtMark(result())).toBe(false);
  });
});
