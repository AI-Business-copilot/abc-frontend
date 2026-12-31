import { describe, expect, it } from "vitest";

import type { StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { stockWithOrder } from "@/pages/ai-insights/today/next-order";
import {
  compareLines, ordersOutcome, ordersScenario, planChart, planOutcome, planRisk, planRiskFacts, scenarioLines, scheduleBasis, scheduleView, termsEffect,
} from "@/pages/ai-insights/today/plan-schedule";
import { buildStockChart } from "@/pages/ai-insights/charts/stock-chart-data";
import { withPlannedOrder } from "@/pages/ai-insights/today/next-order";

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
type Projection = NonNullable<StockProjectionResult["projection"]>;
// 15 days from 03/12, 3 a day, a reserve of 5, 2 days to deliver; 10 on the shelf.
const result = (overrides: Partial<Projection> = {}): StockProjectionResult => ({
  startDate: "2026-12-03", evaluatedAt: null, forecastAsOf: null,
  projection: { basis: "FORECAST", stock: [7, 4, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], demand: Array(15).fill(3), withOrder: null, arrivals: [], stockoutOffset: 3, safetyStock: 5, leadTimeDays: 2, ...overrides },
} as StockProjectionResult);
/** The same with the server's own line for `qty`. */
const served = (qty = 22, view = supply(), base = result()) => {
  const line = stockWithOrder(base, view, qty)!;
  return { ...base, projection: { ...base.projection!, withOrder: { qty, arrivalOffset: line.landing, stock: line.series } } } as StockProjectionResult;
};
const TODAY = "2026-12-03";
const view = (qty: number, s = supply(), r = result(), today = TODAY, unit = "chai") => scheduleView(planOutcome(r, s, qty, today), unit);

describe("Kế hoạch nhập hàng — the next order", () => {
  it("joins the day to order and the day it is needed by with the delivery time, why, and apart from it the empty day", () => {
    // 22 lands 05/12 (23), 3 a day: under 5 on 12/12, ordered 2 days before; empty with demand on 13/12.
    expect(view(22)).toEqual({
      pair: { orderOn: "10/12", orderNote: null, arriveBy: "12/12", arriveNote: null, lead: "Giao 2 ngày" },
      lines: ["Từ 12/12, tồn dự kiến xuống dưới mức dự phòng 5 chai."],
      empty: { label: "Hết hàng nếu chỉ nhập đợt này", value: "13/12", text: null },
    });
  });

  it("with a reserve of 0, times the next order by the empty day, once, and says there is no reserve", () => {
    const zero = view(22, supply({ suggestion: suggestion({ calculation: { rawNeed: 21.4, safetyStock: 0 } }) }), result({ safetyStock: 0 }));
    expect(zero).toEqual({
      pair: { orderOn: "11/12", orderNote: null, arriveBy: "13/12", arriveNote: "Ngày dự kiến hết hàng", lead: "Giao 2 ngày" },
      lines: ["Để hàng dự kiến về kịp ngày hết hàng.", "Mặt hàng không có lượng dự phòng trong phép tính này."],
      empty: null,
    });
    const outcome = planOutcome(result({ safetyStock: 0 }), supply({ suggestion: suggestion({ calculation: { safetyStock: 0 } }) }), 22, TODAY);
    expect(scheduleBasis(outcome, "chai")).toEqual({
      description: "Cách xác định ngày đặt theo mốc hết hàng",
      lines: ["Mức dự phòng bằng 0, nên lịch đặt đợt sau dựa trên ngày dự kiến hết hàng, tính lùi theo thời gian giao (2 ngày).", "Tồn kho dự kiến tính đến hết 17/12."],
    });
    // Enough to last the range with no reserve: no day to order, and no reserve said kept.
    expect(view(200, supply({ suggestion: suggestion({ calculation: { safetyStock: 0 } }) }), result({ safetyStock: 0 })).lines).toEqual([
      "Dự kiến còn hàng đến hết 17/12 (hết kỳ dự báo).", "Chưa xác định ngày cần đặt tiếp vì dự báo chỉ đến 17/12.", "Mặt hàng không có lượng dự phòng trong phép tính này.",
    ]);
  });

  it("a reserve not known is not 0: no schedule from it, the empty day still said", () => {
    const none = view(22, supply({ suggestion: suggestion({ calculation: { rawNeed: 21.4 } }) }), result({ safetyStock: null }));
    expect(none).toEqual({ pair: null, lines: ["Chưa có mức dự phòng để tính lịch nhập tiếp."], empty: { label: "Hết hàng nếu chỉ nhập đợt này", value: "13/12", text: null } });
  });

  it("says no mark in a complete range as the range, never as no need to order; too little to tell is said as such", () => {
    const far = view(200);
    expect(far.lines).toEqual(["Dự kiến giữ được mức dự phòng đến hết 17/12 (hết kỳ dự báo).", "Chưa xác định ngày cần đặt tiếp vì dự báo chỉ đến 17/12."]);
    expect(far.empty).toEqual({ label: "Hết hàng nếu chỉ nhập đợt này", value: null, text: "Chưa dự kiến hết hàng trong khoảng dự báo sau khi nhận." });
    expect(JSON.stringify(far)).not.toMatch(/Chưa cần/);
    // Landing past the projected days, or a line cut short: too little to tell, not "none".
    expect(view(22, supply({ suggestion: suggestion({ leadTimeDays: 20 }) }))).toEqual({ pair: null, lines: ["Chưa đủ dữ liệu để tính lịch nhập tiếp."], empty: null });
    const cut = served(22);
    cut.projection!.withOrder!.stock = cut.projection!.withOrder!.stock.slice(0, 8);
    expect(view(22, supply(), cut)).toEqual({ pair: null, lines: ["Chưa đủ dữ liệu để tính lịch nhập tiếp."], empty: null });
  });

  it("says a next order due before or on the day this one lands, and a stock under the reserve on landing", () => {
    // 4 days to deliver: 10 lands 07/12, under 5 on 08/12: ordered 04/12, before it lands.
    expect(view(10, supply({ suggestion: suggestion({ leadTimeDays: 4 }) }))).toMatchObject({
      pair: { orderOn: "04/12", arriveBy: "08/12" }, lines: ["Từ 08/12, tồn dự kiến xuống dưới mức dự phòng 5 chai.", "Theo phương án này, cần đặt đợt sau trước khi nhận đợt đang xem."],
    });
    // 7 lands 05/12, under 5 on 07/12: ordered the day it lands.
    expect(view(7).lines).toEqual(["Từ 07/12, tồn dự kiến xuống dưới mức dự phòng 5 chai.", "Theo phương án này, cần đặt đợt sau ngay trong ngày nhận đợt này."]);
    // 2 on the shelf and 1 ordered: under the reserve and empty at the end of the day it lands; no pair of days.
    const low = view(1, supply({ stockAvailable: 2, sellableStock: 2 }));
    expect(low).toEqual({
      pair: null, lines: ["Ngay cuối ngày nhận đợt này, tồn dự kiến vẫn dưới mức dự phòng 5 chai."],
      empty: { label: "Hết hàng nếu chỉ nhập đợt này", value: "05/12", text: "Tồn dự kiến về 0 cuối ngày nhận." },
    });
  });

  it("puts no arrow between days that are not one delivery apart: a day already gone, 0 days, no delivery time", () => {
    const recent = [{ poId: "po-0", poCode: "PO-0", status: "COMPLETED", orderDate: "2026-11-20", expectedDate: null, orderedQty: 40, receivedQty: 40, supplierName: null, receipts: [] }] as SupplyView["recentOrders"];
    const orders = supply({ suggestion: null, recentOrders: recent });
    const late = scheduleView(ordersOutcome(result(), orders, TODAY), "chai", true);
    expect(late).toEqual({
      pair: null, empty: null,
      lines: ["Để nhận chậm nhất 04/12, theo thời gian giao 2 ngày cần đặt từ ngày 02/12. Nếu đặt ngay vẫn có thể không kịp duy trì mức dự phòng.", "Từ 04/12, tồn dự kiến xuống dưới mức dự phòng 5 chai."],
    });
    // The same read later: the dates only, nothing said as now.
    expect(scheduleView(ordersOutcome(result(), orders, "2026-12-05"), "chai", true).lines[0]).toBe("Để nhận chậm nhất 04/12, theo thời gian giao 2 ngày cần đặt từ ngày 02/12.");
    // 0 days to deliver: one day said as such.
    expect(view(22, supply({ suggestion: suggestion({ leadTimeDays: 0 }) })).lines[0]).toBe("Đặt và cần nhận trong ngày 12/12 (thời gian giao 0 ngày).");
    // No delivery time at all (not 0): no landing day made up for a new order; after the orders on the way, the day needed only.
    const noLead = result({ leadTimeDays: null as unknown as number });
    expect(view(22, supply({ suggestion: suggestion({ leadTimeDays: null }) }), noLead)).toEqual({ pair: null, lines: ["Chưa đủ dữ liệu để tính lịch nhập tiếp."], empty: null });
    const onWay = supply({ suggestion: null, incoming: [{ poId: "po-1", poCode: "PO-1", qty: 30, arrivalDate: "2026-12-04", overdue: false }] });
    const r = result({ leadTimeDays: null as unknown as number, stock: [7, 34, 31, 28, 25, 22, 19, 16, 13, 10, 7, 4, 1, 0, 0], arrivals: [{ offset: 1, poCode: "PO-1", qty: 30, overdue: false }] });
    expect(scheduleView(ordersOutcome(r, onWay, TODAY), "chai", true).lines).toEqual(["Cần nhận chậm nhất 14/12. Chưa có thời gian giao hàng để tính ngày đặt.", "Từ 14/12, tồn dự kiến xuống dưới mức dự phòng 5 chai."]);
  });

  it("names the first empty day when an order on the way fills the shelf again, and the order the line counts", () => {
    const r = result({ arrivals: [{ offset: 12, poCode: "PO-1", qty: 30, overdue: false }] });
    expect(view(5, supply(), r).empty).toEqual({ label: "Lần đầu dự kiến hết hàng sau khi nhận đợt này", value: "07/12", text: null });
    const outcome = planOutcome(r, supply(), 5, TODAY)!;
    expect(scenarioLines(outcome, r, supply(), 5, "chai")).toEqual({ main: "Nếu đặt hôm nay (03/12), dự kiến nhận 5 chai ngày 05/12.", orders: ["Đã tính hàng đang về từ đơn PO-1 (30 chai, về 15/12)."] });
    // An order with no day of its own: the guess the marks rest on.
    const guess = supply({ incoming: [{ poId: "po-2", poCode: "PO-2", qty: 30, arrivalDate: "2026-12-15", overdue: false, estimatedArrival: true }] });
    const r2 = result({ arrivals: [{ offset: 12, poCode: "PO-2", qty: 30, overdue: false }] });
    expect(scenarioLines(planOutcome(r2, guess, 22, TODAY)!, r2, guess, 22, "chai").orders).toEqual([
      "Đã tính hàng đang về từ đơn PO-2 (30 chai). Đơn chưa có ngày giao, được tạm tính về ngày 15/12; các mốc bên dưới phụ thuộc ngày nhận này.",
    ]);
    // Read on another day: that day, never "hôm nay".
    expect(scenarioLines(planOutcome(r, supply(), 5, "2026-12-04")!, r, supply(), 5, "chai").main).toBe("Theo phương án đặt ngày 03/12, dự kiến nhận 5 chai ngày 05/12.");
  });

  it("with nothing to order, counts from the orders on the way", () => {
    const orders = supply({ suggestion: null, incoming: [{ poId: "po-1", poCode: "PO-1", qty: 30, arrivalDate: "2026-12-04", overdue: true }] });
    const r = result({ stock: [7, 34, 31, 28, 25, 22, 19, 16, 13, 10, 7, 4, 1, 0, 0], arrivals: [{ offset: 1, poCode: "PO-1", qty: 30, overdue: true }] });
    const outcome = ordersOutcome(r, orders, TODAY)!;
    expect(ordersScenario(outcome, r, orders, "chai")).toEqual(["Nếu nhận 30 chai từ đơn PO-1 ngày 04/12 như hệ thống tạm tính:"]);
    expect(scheduleView(outcome, "chai", true)).toEqual({
      pair: { orderOn: "12/12", orderNote: null, arriveBy: "14/12", arriveNote: null, lead: "Giao 2 ngày" }, lines: ["Từ 14/12, tồn dự kiến xuống dưới mức dự phòng 5 chai."], empty: null,
    });
    expect(scheduleBasis(outcome, "chai", true)?.lines[0]).toBe("Hệ thống tìm ngày đầu tiên kể từ ngày nhận hàng mà tồn cuối ngày thấp hơn mức dự phòng (5 chai). Thời điểm đặt được tính lùi theo thời gian giao (2 ngày).");
  });
});

describe("Kế hoạch nhập hàng — a tried quantity against the suggested one", () => {
  const compare = (qty: number, s = supply(), r = served(22, s), base = 22) => compareLines(planOutcome(r, s, qty, TODAY), planOutcome(r, s, base, TODAY), qty, base, s, "chai");

  it("says the quantity and cost apart, then how many days the next order moves and the empty day with it", () => {
    expect(compare(25)).toEqual(["Nhập thêm **3 chai** (+**60.000 đ**), dự kiến đặt đợt sau muộn hơn **1 ngày** (so với 10/12 của đề xuất).", "Ngày dự kiến hết hàng cũng muộn hơn **1 ngày**."]);
    expect(compare(20)).toEqual(["Nhập ít hơn **2 chai** (giảm **40.000 đ**), dự kiến cần đặt đợt sau sớm hơn **1 ngày** (so với 10/12 của đề xuất).", "Ngày dự kiến hết hàng cũng sớm hơn **1 ngày**."]);
    expect(compare(23)).toEqual(["Nhập thêm **1 chai** (+**20.000 đ**). Ngày đặt đợt sau không đổi theo dự báo."]);
  });

  it("says a mark found on one side only as it is, with no days apart made up", () => {
    expect(compare(200)).toEqual([
      // The group names the suggestion's mark only; what 200 keeps to the horizon is the schedule's to say.
      "Nhập thêm **178 chai** (+**3.560.000 đ**). Theo đề xuất 22 chai, cần nhận đợt sau chậm nhất ngày 12/12 để giữ mức dự phòng.",
      "Theo đề xuất 22 chai, dự kiến hết hàng ngày 13/12.",
    ]);
    const big = supply({ suggestion: suggestion({ qty: 200, amount: 4_000_000 }) });
    expect(compare(22, big, served(200, big), 200)).toEqual([
      "Nhập ít hơn **178 chai** (giảm **3.560.000 đ**).", "Đề xuất 200 chai chưa xuống dưới mức dự phòng trong kỳ đến 17/12.", "Theo đề xuất 200 chai, chưa dự kiến hết hàng trong kỳ dự báo.",
    ]);
    expect(compare(300, big, served(200, big), 200)).toEqual(["Nhập thêm **100 chai** (+**2.000.000 đ**).", "Cả hai phương án chưa xuống dưới mức dự phòng trong kỳ dự báo."]);
  });

  it("leaks no money it may not show, and compares no schedule it cannot read", () => {
    const hidden = supply({ suggestion: suggestion({ amount: null, unitCost: null }) });
    const lines = compare(25, hidden, served(22, hidden));
    expect(lines[0]).toBe("Nhập thêm **3 chai**, dự kiến đặt đợt sau muộn hơn **1 ngày** (so với 10/12 của đề xuất).");
    expect(JSON.stringify(lines)).not.toMatch(/đ\b|000/);
    expect(compareLines(planOutcome(result(), supply(), 25, TODAY), null, 25, 22, supply(), "chai")).toEqual(["Nhập thêm **3 chai** (+**60.000 đ**).", "Chưa đủ dữ liệu để đối chiếu lịch nhập tiếp theo."]);
  });

  it("with a reserve of 0, compares the days timed by the empty shelf on both sides", () => {
    const zero = supply({ suggestion: suggestion({ calculation: { safetyStock: 0 } }) });
    const r = served(22, zero, result({ safetyStock: 0 }));
    expect(compareLines(planOutcome(r, zero, 25, TODAY), planOutcome(r, zero, 22, TODAY), 25, 22, zero, "chai")).toEqual([
      "Nhập thêm **3 chai** (+**60.000 đ**), dự kiến đặt đợt sau muộn hơn **1 ngày** (so với 11/12 của đề xuất).",
    ]);
  });
});

describe("Kế hoạch nhập hàng — what the order terms bring", () => {
  const moq = supply({ suggestion: suggestion({ qty: 40, amount: 800_000, minOrderQty: 40, calculation: { rawNeed: 14.3, safetyStock: 5 } }) });

  it("sets the suggested quantity against the gap rounded to a whole number before the terms, as a comparison only", () => {
    expect(termsEffect(served(40, moq), moq, TODAY, "chai")).toEqual([
      "Trước khi áp dụng quy cách đặt hàng, lượng cần bổ sung làm tròn là 15 chai. Đề xuất 40 chai cần thêm 25 chai (500.000 đ).",
      "Theo kịch bản 15 chai, cần nhận đợt sau chậm nhất 09/12; với 40 chai, dự kiến giữ được mức dự phòng đến hết 17/12.",
      "Phương án 15 chai chỉ dùng để so sánh, chưa phù hợp quy cách đặt hàng.",
    ]);
    // Both sides with an order day: the days apart.
    const m30 = supply({ suggestion: suggestion({ qty: 30, amount: 600_000, minOrderQty: 30, calculation: { rawNeed: 14.3, safetyStock: 5 } }) });
    expect(termsEffect(served(30, m30), m30, TODAY, "chai")?.[1]).toBe("Theo kịch bản 15 chai, dự kiến đặt đợt sau 07/12; với 30 chai là 12/12 (muộn hơn 5 ngày).");
  });

  it("says nothing without the server's line, for whole-number rounding only, or when the whole number is not sure", () => {
    expect(termsEffect(result(), moq, TODAY, "chai")).toBeNull();
    const whole = supply({ suggestion: suggestion({ qty: 15, calculation: { rawNeed: 14.3, safetyStock: 5 } }) });
    expect(termsEffect(served(15, whole), whole, TODAY, "chai")).toBeNull();
    // 4,0 could be 3,95–4,05: 4 or 5 before the minimum of 10.
    const unsure = supply({ suggestion: suggestion({ qty: 10, minOrderQty: 10, calculation: { rawNeed: 4, safetyStock: 5 } }) });
    expect(termsEffect(served(10, unsure), unsure, TODAY, "chai")).toBeNull();
  });
});

describe("Kế hoạch nhập hàng — the chart of the plan", () => {
  it("draws the plan's own marks from the same reading, and says when none falls in the range", () => {
    const chart = planChart(planOutcome(result(), supply(), 22, TODAY), 22, "chai")!;
    expect(chart.heading).toBe("Tồn kho dự kiến nếu nhập 22 chai");
    expect(chart.when).toBe("Theo phương án đặt hôm nay (03/12) · dự kiến nhận 05/12");
    expect(chart.marks.map((mark) => [mark.key, mark.offset])).toEqual([["plan-landing", 2], ["plan-order", 7], ["plan-need", 9], ["plan-empty", 10]]);
    expect(chart.sentences).toEqual([
      "Nếu đặt 22 chai hôm nay, dự kiến nhận ngày 05/12.", "Nên đặt đợt sau ngày 10/12 để nhận chậm nhất 12/12.", "Từ 12/12, tồn dự kiến xuống dưới mức dự phòng.", "Nếu không đặt thêm, dự kiến hết hàng ngày 13/12.",
    ]);
    const far = planChart(planOutcome(result(), supply(), 200, TODAY), 200, "chai")!;
    expect(far.marks.map((mark) => mark.key)).toEqual(["plan-landing"]);
    expect(far.status).toBe("Theo phương án này, tồn dự kiến chưa xuống dưới mức dự phòng đến hết 17/12.");
  });
});

describe("Kế hoạch nhập hàng — the shortage of the plan's own line", () => {
  // 5 days to deliver: 10 on the shelf, 3 a day, short on 06/12–07/12 (offsets 3–4) whatever is ordered; the alert counts
  // 5 missed there (100.000 đ).
  const late = (overrides: Partial<SupplyView> = {}) => supply({
    suggestion: suggestion({ leadTimeDays: 5 }), gapDays: 2,
    shortage: { now: { periods: [], days: 0, units: 0, beyondHorizon: false }, ifOrdered: { periods: [{ fromOffset: 3, toOffset: 4, from: "2026-12-06", to: "2026-12-07", days: 2, units: 5 }], days: 2, units: 5, beyondHorizon: false }, orderArrivalOffset: 5 },
    ...overrides,
  } as Partial<SupplyView>);
  const r5 = result({ leadTimeDays: 5 });
  const money = (value: number) => `${value.toLocaleString("vi-VN")} đ`;
  const facts = (qty: number, s = late(), r = r5) => {
    const risk = planRisk(r, s, qty, 100_000)!;
    return planRiskFacts(risk, planOutcome(r, s, qty, TODAY)!, qty, "chai", money);
  };

  it("tells the run before the landing from the runs after it, with missed sales only where the alert counted those very days", () => {
    expect(facts(22)).toEqual({
      facts: [
        { label: "Thiếu hàng trước khi nhận đợt này", value: "2 ngày (06/12–07/12)" },
        { label: "Số bán có thể bỏ lỡ trước khi nhận", value: "khoảng 5 chai" },
        { label: "Doanh thu có thể bỏ lỡ trước khi nhận", value: "100.000 đ" },
        // 22 lands 08/12: 19, 16 … 1 on 14/12, short from 15/12 to the last day.
        { label: "Thiếu hàng sau khi nhận đợt này, nếu không đặt thêm", value: "15/12–17/12 (hết kỳ dự báo)" },
        { label: "Tồn kho dự kiến ngày 17/12", value: "0 chai (nếu nhập 22 chai trong đợt này, không đặt thêm)" },
      ],
      note: "Chưa có ước tính số bán và doanh thu có thể bỏ lỡ trong thời gian thiếu hàng sau khi nhận đợt này.",
    });
    // The same days counted on another forecast (or another day) are not this reading's: the days told, no figures.
    expect(facts(22, late({ forecastAsOf: "2026-11-30" }), { ...r5, forecastAsOf: "2026-12-02" }).facts.map((fact) => fact.label)).toEqual([
      "Thiếu hàng trước khi nhận đợt này", "Thiếu hàng sau khi nhận đợt này, nếu không đặt thêm", "Tồn kho dự kiến ngày 17/12",
    ]);
    // The same days with other units: not the same count either.
    const off = late({ shortage: { now: { periods: [], days: 0, units: 0, beyondHorizon: false }, ifOrdered: { periods: [{ fromOffset: 3, toOffset: 4, from: "2026-12-06", to: "2026-12-07", days: 2, units: 3 }], days: 2, units: 3, beyondHorizon: false }, orderArrivalOffset: 5 } } as Partial<SupplyView>);
    expect(facts(30, off)).toEqual({
      facts: [{ label: "Thiếu hàng trước khi nhận đợt này", value: "2 ngày (06/12–07/12)" }, { label: "Tồn kho dự kiến ngày 17/12", value: "0 chai (nếu nhập 30 chai trong đợt này, không đặt thêm)" }],
      note: "Chưa có ước tính số bán và doanh thu có thể bỏ lỡ trong thời gian thiếu hàng trước khi nhận đợt này.",
    });
  });

  it("works a tried quantity out from its own line, never reusing the suggestion's figures after the landing", () => {
    // 30: 27 on 08/12, 3 on 16/12, 0 on 17/12 with the day's sales met — no run after it.
    expect(facts(30).facts.map((fact) => fact.label)).toEqual([
      "Thiếu hàng trước khi nhận đợt này", "Số bán có thể bỏ lỡ trước khi nhận", "Doanh thu có thể bỏ lỡ trước khi nhận", "Tồn kho dự kiến ngày 17/12",
    ]);
    expect(facts(30).note).toBeNull();
    expect(facts(30).facts.at(-1)!.value).toBe("0 chai (nếu nhập 30 chai trong đợt này, không đặt thêm)");
    // The alert's run is other days (it runs past the landing without an order): the days are told, the figures are not.
    const other = late({ shortage: { now: { periods: [], days: 0, units: 0, beyondHorizon: false }, ifOrdered: { periods: [{ fromOffset: 3, toOffset: 3, from: "2026-12-06", to: "2026-12-06", days: 1, units: 2 }], days: 1, units: 2, beyondHorizon: false }, orderArrivalOffset: 5 } } as Partial<SupplyView>);
    expect(facts(30, other)).toEqual({
      facts: [{ label: "Thiếu hàng trước khi nhận đợt này", value: "2 ngày (06/12–07/12)" }, { label: "Tồn kho dự kiến ngày 17/12", value: "0 chai (nếu nhập 30 chai trong đợt này, không đặt thêm)" }],
      note: "Chưa có ước tính số bán và doanh thu có thể bỏ lỡ trong thời gian thiếu hàng trước khi nhận đợt này.",
    });
    // With an order on the way, the alert's loss is a run the plan's goods come before: nothing of it is the plan's.
    const onWay = result({ leadTimeDays: 2, stock: [7, 4, 1, 0, 0, 6, 3, 0, 0, 0, 0, 0, 0, 0, 0], arrivals: [{ offset: 5, poCode: "PO-1", qty: 9, overdue: false }] });
    const busy = supply({ onOrder: 9, gapDays: 2, shortage: { now: { periods: [{ fromOffset: 3, toOffset: 4, from: "2026-12-06", to: "2026-12-07", days: 2, units: 5 }], days: 2, units: 5, beyondHorizon: false }, ifOrdered: { periods: [], days: 0, units: 0, beyondHorizon: false }, orderArrivalOffset: 2 } } as Partial<SupplyView>);
    const risk = planRisk(onWay, busy, 22, 100_000)!;
    expect(risk.before).toBeNull();
    expect(planRiskFacts(risk, planOutcome(onWay, busy, 22, TODAY)!, 22, "chai", money).facts.some((fact) => /bỏ lỡ/.test(fact.label))).toBe(false);
  });

  it("draws the plan's own runs, none of ordering nothing, and names a line only where it fits", () => {
    const s = late();
    const plan = planChart(planOutcome(r5, s, 22, TODAY), 22, "chai", planRisk(r5, s, 22, 100_000));
    const model = buildStockChart(withPlannedOrder(r5, s, 22), 10, "chai", TODAY, new Set(), plan)!;
    expect(model.shortage).toEqual({ from: "06/12", to: "07/12", days: 2 });
    expect(model.laterShortages).toEqual([{ from: "15/12", to: "17/12" }]);
    // Bands of 2 and 3 days hold no words, which would run past them: the legend and the table say them.
    expect([model.shortageLabel, model.laterLabel]).toEqual([null, null]);
    // The legend says whose days the red bands are.
    expect(model.shortageLegend).toBe("Thiếu hàng theo phương án này");
    expect(buildStockChart(r5, 10, "chai", TODAY)!.shortageLegend).toBe("Thiếu hàng nếu không đặt thêm");
    expect(model.title).toBe("Biểu đồ tồn kho dự kiến nếu nhập 22 chai.");
    // Lands 08/12, ordered next on 08/12 too (one line), needed by 13/12, empty 15/12 — two days after: left bare, in the list and tooltip.
    expect(model.markers.map((marker) => [marker.key, marker.label])).toEqual([["08/12", "Nhận · Đặt tiếp"], ["13/12", "Cần nhận"], ["15/12", null]]);
    expect(model.rows.find((row) => row.label === "15/12")?.marks).toEqual(["Dự kiến hết hàng sau đợt này (nếu không đặt thêm)"]);
    expect(model.keyDates).toEqual(expect.arrayContaining(["Có thể thiếu hàng khoảng 2 ngày trước khi nhận, từ ngày 06/12.", "Nếu không đặt thêm sau đợt này, có thể thiếu hàng từ ngày 15/12 đến hết kỳ dự báo (17/12)."]));
    // Counted on another day: the plan's sentences never say "hôm nay".
    const stale = planChart(planOutcome(r5, s, 22, "2026-12-05"), 22, "chai", planRisk(r5, s, 22, 100_000))!;
    const said = buildStockChart(withPlannedOrder(r5, s, 22), 10, "chai", "2026-12-05", new Set(), stale)!;
    expect(`${said.title} ${said.keyDates.join(" ")}`).not.toMatch(/hôm nay/i);
    expect(said.keyDates).toContain("Theo phương án đặt 22 chai ngày 03/12, dự kiến nhận ngày 08/12.");
  });
});
