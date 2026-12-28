import { describe, expect, it } from "vitest";

import type { Insight, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { overviewFigures, stockoutFigure } from "@/pages/ai-insights/today/stock-overview";
import { DEMAND_BEYOND, DEMAND_FAILED, ROUNDING_NOTE, STALE_TEXT, WAITING_NOTES, waitingWindow, whyOrderView, type ProjectionState, type WhyTrust } from "@/pages/ai-insights/today/why-order";

// Read on 28/12 (shop time): 07:00 in Hồ Chí Minh City.
const READ = "2026-12-28T00:00:00.000Z";
const TODAY = "2026-12-28";
const none: WhyTrust = { stale: false, doubt: null, average: false };

const supply = (overrides: Partial<SupplyView> = {}): SupplyView => ({
  state: "NEEDS_ORDER", coveredBy: null, severity: "MEDIUM", evaluatedAt: READ, forecastAsOf: "2026-12-27",
  stockAvailable: 9, sellableStock: 9, sellableNow: 9, atMarkUnits: 0, onOrder: 0, hasOverdueOrder: false, incoming: [], dailyRate: 0.64, dailyRate14: 0.64,
  daysOfCover: 14, stockoutDate: "2027-01-10", stockoutInDays: 13, restockInDays: 5, restockSource: "LEAD_TIME", gapDays: 0,
  shortage: { now: { periods: [{ fromOffset: 13, toOffset: 27, from: "2027-01-10", to: "2027-01-24", days: 15, units: 9.3 }], days: 15, units: 9.3, beyondHorizon: true }, ifOrdered: { periods: [], days: 0, units: 0, beyondHorizon: false }, orderArrivalOffset: 5 },
  suggestion: {
    qty: 10, amount: 950000, unitCost: 95000, urgency: "MEDIUM", confidence: "MEDIUM", orderByDate: "2027-01-05", stockoutDate: "2027-01-10",
    supplierId: "s", supplierName: "Xưởng may", leadTimeDays: 5, minOrderQty: 10, orderMultiple: 5,
    calculation: { leadTimeDays: 5, leadTimeSource: "SUPPLIER", reorderPoint: 6.6, position: 9, safetyStock: 3.8 },
  },
  ...overrides,
} as SupplyView);

const finding = (live: SupplyView | null, metrics: Record<string, unknown> = {}): Insight => ({
  id: "a", type: "STOCKOUT_RISK", severity: "MEDIUM", current: true, reasonCode: "R", suggestedAction: "REORDER",
  metrics: { stockAvailable: 9, dailyRate: 0.64, stockoutInDays: 13, leadTimeDays: 5, ...metrics }, valueAtRisk: null, priorityScore: 1, hiddenUntil: null, hideId: null,
  firstDetectedAt: "2026-12-01T00:00:00Z", lastDetectedAt: "2026-12-28T00:00:00Z", variantId: "v", sku: "AO", productName: "Áo", category: null,
  lotItemId: null, lotNumber: null, expirationDate: null, supply: live,
} as Insight);

/** A walk of 28 days: the demand of each day and the stock left at its end. */
const walk = (demand: number[], stock: number[], extra: Partial<NonNullable<StockProjectionResult["projection"]>> = {}): ProjectionState => ({
  loading: false, error: "",
  data: {
    startDate: TODAY, evaluatedAt: READ, forecastAsOf: "2026-12-27",
    projection: {
      basis: "FORECAST", demand, stock, sellableStart: 9, writeOff: Array(28).fill(0), withOrder: null,
      shortage: { periods: [], days: 0, units: 0, beyondHorizon: false }, arrivals: [], stockoutOffset: 13, safetyStock: 3.8, leadTimeDays: 5, ...extra,
    },
  },
});
// Not an even pace: the five waiting days hold 2,9, not 0,64 × 5 = 3,2.
const DEMAND = [0.6, 0.5, 0.6, 0.6, 0.6, ...Array(23).fill(0.7)];
const levels = (start: number, demand: number[]) => { let left = start; return demand.map((day) => { left = Math.max(0, Math.round((left - day) * 10) / 10); return left; }); };
const ready = walk(DEMAND, levels(9, DEMAND));

describe("Vì sao cần nhập hàng? — nothing on the way", () => {
  it("adds the forecast of the waiting days and takes the stock before the goods land from the walk", () => {
    const view = whyOrderView(finding(supply()), ready, none);
    expect(view.scenario).toBe("Nếu đặt hàng hôm nay (28/12)");
    expect(view.figures).toEqual([
      { label: "Thời gian giao hàng", value: "5 ngày", note: "Theo thông tin nhà cung cấp" },
      { label: "Nhu cầu trong thời gian chờ", value: "Khoảng 2,9 cái", note: "28/12–01/01" },
    ]);
    expect(view.dates).toEqual([
      { label: "Dự kiến nhận hàng", value: "02/01", note: null },
      { label: "Dự kiến hết hàng", value: "10/01", note: "Sau 13 ngày, nếu không nhập thêm" },
    ]);
    expect(view.conclusion).toEqual({ tone: "plain", text: "Dự kiến đủ hàng bán đến khi nhận đơn mới, còn khoảng **6,1 cái** trước khi nhận hàng." });
    expect(view.notes).toEqual(["Cần đặt chậm nhất ngày 05/01 để dự kiến nhận hàng vào ngày 10/01."]);
    expect(view.waiting).toEqual({
      range: "Trong thời gian 28/12–01/01",
      rows: [{ label: "Tồn kho có thể bán hôm nay", value: "9 cái" }, { label: "Dự kiến bán được", value: "−2,9 cái" }],
      result: { label: "Dự kiến còn trước khi nhận đơn mới", value: "6,1 cái" }, extra: [], notes: WAITING_NOTES,
    });
    expect(view.empty).toBeNull();
    expect(view.alerts).toEqual([]);
  });

  it("never multiplies the average pace: a slow week ahead reads as its own forecast", () => {
    const demand = [0.3, 0.3, 0.3, 0.3, ...Array(24).fill(0.4)];
    const live = supply({ suggestion: { ...supply().suggestion!, leadTimeDays: 4 }, shortage: { ...supply().shortage!, orderArrivalOffset: 4 }, dailyRate14: 0.36 });
    const view = whyOrderView(finding(live, { leadTimeDays: 4 }), walk(demand, levels(9, demand), { leadTimeDays: 4 }), none);
    expect(view.figures[1]).toEqual({ label: "Nhu cầu trong thời gian chờ", value: "Khoảng 1,2 cái", note: "28/12–31/12" });
  });

  it("says the shortage before the goods land with its days and the demand that may go unmet, and once that the order is late", () => {
    const shortage = { now: supply().shortage!.now, ifOrdered: { periods: [{ fromOffset: 3, toOffset: 4, from: "2026-12-31", to: "2027-01-01", days: 2, units: 1.4 }], days: 2, units: 1.4, beyondHorizon: false }, orderArrivalOffset: 5 };
    const late = supply({ sellableNow: 1.5, stockoutInDays: 2, stockoutDate: "2026-12-30", gapDays: 3, shortage, suggestion: { ...supply().suggestion!, orderByDate: "2026-12-25" } });
    const view = whyOrderView(finding(late), ready, none);
    expect(view.conclusion).toEqual({ tone: "danger", text: "Đã quá thời điểm nên đặt hàng. Có thể thiếu hàng trong 2 ngày trước khi nhận hàng (31/12–01/01). Nhu cầu có thể bỏ lỡ: khoảng 1,4 cái." });
    // No line about the latest day to order beside a shortage.
    expect(view.notes).toEqual([]);
    // Due today is not "past".
    const today = whyOrderView(finding(supply({ ...late, suggestion: { ...late.suggestion!, orderByDate: TODAY } })), ready, none);
    expect(today.conclusion?.text).toBe("Có thể thiếu hàng trong 2 ngày trước khi nhận hàng (31/12–01/01). Nhu cầu có thể bỏ lỡ: khoảng 1,4 cái.");
  });

  it("splits the demand from what can be sold when the shelf goes empty while waiting, with the lots at their mark taken out", () => {
    const demand = [2, 2, 2, 2, 2, ...Array(23).fill(1)];
    const writeOff = [0, 1, ...Array(26).fill(0)];
    const stock = [7, 4, 2, 0, 0, ...Array(23).fill(0)];
    const projection = walk(demand, stock, { writeOff, shortage: { periods: [{ fromOffset: 3, toOffset: 27, from: "2026-12-31", to: "2027-01-24", days: 25, units: 27 }], days: 25, units: 27, beyondHorizon: true } });
    const view = whyOrderView(finding(supply()), projection, none);
    expect(view.waiting?.rows).toEqual([
      { label: "Tồn kho có thể bán hôm nay", value: "9 cái" },
      { label: "Hàng không còn bán được khi đến mốc xử lý", value: "−1 cái" },
      { label: "Dự kiến bán được", value: "−8 cái" },
    ]);
    expect(view.waiting?.result).toEqual({ label: "Dự kiến còn trước khi nhận đơn mới", value: "0 cái" });
    expect(view.waiting?.extra).toEqual([{ label: "Nhu cầu dự kiến trong thời gian này", value: "10 cái" }, { label: "Số lượng có thể thiếu", value: "2 cái" }]);
  });

  it("says several shortage runs before the goods land, and the rounding when the shown figures do not add up", () => {
    const runs = [
      { fromOffset: 1, toOffset: 1, from: "2026-12-29", to: "2026-12-29", days: 1, units: 0.5 },
      { fromOffset: 3, toOffset: 4, from: "2026-12-31", to: "2027-01-01", days: 2, units: 1 },
    ];
    const live = supply({ gapDays: 3, shortage: { now: supply().shortage!.now, ifOrdered: { periods: runs, days: 3, units: 1.5, beyondHorizon: false }, orderArrivalOffset: 5 } });
    expect(whyOrderView(finding(live), ready, none).conclusion?.text).toBe("Có thể thiếu hàng trong 3 ngày trước khi nhận hàng (29/12, 31/12–01/01). Nhu cầu có thể bỏ lỡ: khoảng 1,5 cái.");
    const odd = walk(DEMAND, [8.44, 7.94, 7.34, 6.74, 6.04, ...Array(23).fill(5)]);
    expect(whyOrderView(finding(supply()), odd, none).waiting?.notes).toContain(ROUNDING_NOTE);
  });

  it("keeps what it knows while the walk loads, fails or does not fit, and never shows a figure of another day", () => {
    const loading = whyOrderView(finding(supply()), { data: undefined, loading: true, error: "" }, none);
    expect(loading.figures[1]).toEqual({ label: "Nhu cầu trong thời gian chờ", value: "Đang tính…", note: null });
    expect(loading.dates[0].value).toBe("02/01");
    // The server found no shortage before the goods land: enough is said, without the figure still loading.
    expect(loading.conclusion?.text).toBe("Dự kiến đủ hàng bán đến khi nhận đơn mới.");
    expect(loading.waiting).toBeNull();
    const failed = whyOrderView(finding(supply()), { data: undefined, loading: false, error: "Lỗi" }, none);
    expect(failed.figures[1]).toEqual({ label: "Nhu cầu trong thời gian chờ", value: "Chưa tính được", note: DEMAND_FAILED });
    expect(failed.failed).toBe(true);
    // A walk of yesterday, or with another delivery time, is not put beside today's figures.
    expect(waitingWindow({ ...ready, data: { ...ready.data!, startDate: "2026-12-27" } }, TODAY, 5)).toBe("failed");
    expect(waitingWindow(ready, TODAY, 6)).toBe("failed");
    // A delivery past the 28 projected days.
    const far = whyOrderView(finding(supply({ suggestion: { ...supply().suggestion!, leadTimeDays: 30 }, shortage: { ...supply().shortage!, orderArrivalOffset: 30 } })), walk(DEMAND, levels(9, DEMAND), { leadTimeDays: 30 }), none);
    expect(far.figures[1]).toEqual({ label: "Nhu cầu trong thời gian chờ", value: "Chưa tính được", note: DEMAND_BEYOND });
    expect(far.dates[0].value).toBe("27/01");
  });

  it("says nothing can be sold, then still the demand of the waiting days and the shortage", () => {
    const empty = supply({
      stockAvailable: 0, sellableNow: 0, sellableStock: 0, stockoutInDays: 0, stockoutDate: TODAY, gapDays: 5,
      shortage: { now: supply().shortage!.now, ifOrdered: { periods: [{ fromOffset: 0, toOffset: 4, from: TODAY, to: "2027-01-01", days: 5, units: 2.9 }], days: 5, units: 2.9, beyondHorizon: false }, orderArrivalOffset: 5 },
    });
    const view = whyOrderView(finding(empty), walk(DEMAND, Array(28).fill(0), { sellableStart: 0, shortage: { periods: [{ fromOffset: 0, toOffset: 27, from: TODAY, to: "2027-01-24", days: 28, units: 19 }], days: 28, units: 19, beyondHorizon: true } }), none);
    expect(view.empty).toBe("Hiện không còn hàng có thể bán.");
    expect(view.dates).toEqual([{ label: "Dự kiến nhận hàng", value: "02/01", note: null }]);
    expect(view.figures[1].value).toBe("Khoảng 2,9 cái");
    expect(view.conclusion?.text).toBe("Có thể thiếu hàng trong 5 ngày trước khi nhận hàng (28/12–01/01). Nhu cầu có thể bỏ lỡ: khoảng 2,9 cái.");
  });

  it("says the day of running out is not known instead of drawing one, and claims no enough without a shortage check", () => {
    const unknown = supply({ stockoutInDays: null, stockoutDate: null, dailyRate: null, dailyRate14: null, gapDays: null, shortage: null, suggestion: null });
    const view = whyOrderView(finding(unknown, { stockoutInDays: null, dailyRate: null }), { data: { startDate: TODAY, evaluatedAt: READ, forecastAsOf: null, projection: null }, loading: false, error: "" }, none);
    expect(view.dates[1]).toEqual({ label: "Dự kiến hết hàng", value: "Chưa xác định", note: "Chưa đủ số liệu để dự kiến ngày hết hàng" });
    expect(view.figures[1].note).toBe(DEMAND_FAILED);
    expect(view.conclusion).toBeNull();
  });

  it("says the data is old, or a doubt about the forecast, or that the demand follows the recent average", () => {
    expect(whyOrderView(finding(supply()), ready, { stale: true, doubt: null, average: false }).alerts).toEqual([{ tone: "warn", text: STALE_TEXT }]);
    expect(whyOrderView(finding(supply()), ready, { stale: false, doubt: "Số bán gần đây tăng giảm thất thường.", average: false }).alerts).toEqual([
      { tone: "warn", text: "Dự báo nhu cầu còn hạn chế. Số bán gần đây tăng giảm thất thường." },
    ]);
    // A large miss: what it means for the dates, its percentage left to the forecast tab.
    expect(whyOrderView(finding(supply()), ready, { stale: false, doubt: "Các tuần gần đây dự báo còn lệch nhiều so với số bán thực tế (khoảng 73%).", average: false }).alerts).toEqual([
      { tone: "warn", text: "Dự báo bán hàng còn sai lệch lớn. Các mốc dự kiến có thể thay đổi." },
    ]);
    expect(whyOrderView(finding(supply()), ready, { stale: false, doubt: null, average: true }).notes).toContain("Nhu cầu được tính theo mức bán trung bình gần đây.");
  });
});

const po = (overrides: Partial<SupplyView["incoming"][number]> = {}) => ({ poId: "po", poCode: "PO-1", qty: 20, arrivalDate: "2026-12-31", overdue: false, estimatedArrival: false, ...overrides });

describe("Vì sao cần nhập hàng? — goods on the way", () => {
  it("more to order: the new order's day, the goods landing before it counted, the stock-out counting them too", () => {
    const partial = supply({
      state: "ORDER_PARTIAL", onOrder: 20, incoming: [po()], stockoutInDays: 20, stockoutDate: "2027-01-17",
      shortage: { now: { periods: [{ fromOffset: 20, toOffset: 27, from: "2027-01-17", to: "2027-01-24", days: 8, units: 5 }], days: 8, units: 5, beyondHorizon: true }, ifOrdered: { periods: [], days: 0, units: 0, beyondHorizon: false }, orderArrivalOffset: 5 },
    });
    const stock = levels(9, DEMAND).map((left, day) => (day >= 3 ? left + 20 : left));
    const view = whyOrderView(finding(partial, { stockoutInDays: 20 }), walk(DEMAND, stock, { arrivals: [{ offset: 3, poCode: "PO-1", qty: 20, overdue: false }] }), none);
    expect(view.scenario).toBe("Nếu đặt thêm hôm nay (28/12)");
    expect(view.dates).toEqual([
      { label: "Dự kiến nhận hàng", value: "02/01", note: null },
      { label: "Dự kiến hết hàng", value: "17/01", note: "Sau 20 ngày, nếu không đặt thêm · Đã tính hàng đang về" },
    ]);
    expect(view.notes[0]).toBe("Đã tính 20 cái dự kiến nhận từ các đơn đang về.");
    expect(view.waiting?.rows[1]).toEqual({ label: "Hàng từ đơn đã đặt dự kiến nhận trong thời gian này", value: "+20 cái" });
    expect(view.waiting?.result.value).toBe("26,1 cái");
  });

  it("an order past its day: the order and the shortage under the assumed day, never the delivery time of a new order", () => {
    const late = supply({
      state: "ORDER_LATE", stockAvailable: 0, sellableNow: 0, sellableStock: 0, onOrder: 20, hasOverdueOrder: true, suggestion: null,
      incoming: [po({ poCode: "PO261214-002", arrivalDate: "2026-12-21", overdue: true })],
      stockoutInDays: 0, stockoutDate: TODAY, restockInDays: 1, restockSource: "OPEN_PO", gapDays: 1,
      shortage: {
        now: { periods: [{ fromOffset: 0, toOffset: 0, from: TODAY, to: TODAY, days: 1, units: 0.6 }, { fromOffset: 27, toOffset: 27, from: "2027-01-24", to: "2027-01-24", days: 1, units: 0.7 }], days: 2, units: 1.3, beyondHorizon: true },
        ifOrdered: null, orderArrivalOffset: null,
      },
    });
    const view = whyOrderView(finding(late, { stockoutInDays: 0, restockInDays: 1, restockSource: "OPEN_PO" }), ready, none);
    expect(view.kind).toBe("incoming");
    expect(view.empty).toBe("Hiện không còn hàng có thể bán.");
    expect(view.order).toEqual({ label: "Đơn đang chờ nhận", title: "20 cái", lines: [{ text: "Đã quá ngày giao 21/12 · Chưa xác nhận ngày nhận mới", late: true }] });
    expect(view.scenario).toBe("Theo giả định hàng về sớm nhất ngày 29/12:");
    expect(view.figures).toEqual([
      { label: "Dự kiến thiếu hàng", value: "1 ngày (28/12)", note: null },
      { label: "Nhu cầu có thể bỏ lỡ", value: "Khoảng 0,6 cái", note: null },
    ]);
    expect(view.notes).toEqual(["Hệ thống chỉ tạm tính ngày nhận để ước lượng nguy cơ.", "Nếu không đặt thêm, dự kiến có thể thiếu tiếp từ 24/01."]);
    expect(JSON.stringify(view)).not.toMatch(/Thời gian giao hàng|5 ngày/);
  });

  it("an order past its day with more to order: the new order in its own block, counted with the goods on the way", () => {
    const late = supply({
      state: "ORDER_LATE", stockAvailable: 0, sellableNow: 0, sellableStock: 0, onOrder: 20, hasOverdueOrder: true,
      incoming: [po({ poCode: "PO261214-002", arrivalDate: "2026-12-21", overdue: true })],
      stockoutInDays: 0, stockoutDate: TODAY, restockInDays: 1, restockSource: "OPEN_PO", gapDays: 1,
      shortage: {
        now: { periods: [{ fromOffset: 0, toOffset: 0, from: TODAY, to: TODAY, days: 1, units: 0.6 }, { fromOffset: 27, toOffset: 27, from: "2027-01-24", to: "2027-01-24", days: 1, units: 0.7 }], days: 2, units: 1.3, beyondHorizon: true },
        ifOrdered: { periods: [{ fromOffset: 0, toOffset: 0, from: TODAY, to: TODAY, days: 1, units: 0.6 }], days: 1, units: 0.6, beyondHorizon: false }, orderArrivalOffset: 5,
      },
    });
    const stock = [0, ...levels(20, DEMAND.slice(1))];
    const projection = walk(DEMAND, stock, {
      sellableStart: 0, arrivals: [{ offset: 1, poCode: "PO261214-002", qty: 20, overdue: true }],
      shortage: { periods: [{ fromOffset: 0, toOffset: 0, from: TODAY, to: TODAY, days: 1, units: 0.6 }], days: 1, units: 0.6, beyondHorizon: false },
    });
    const view = whyOrderView(finding(late, { stockoutInDays: 0, restockInDays: 1, restockSource: "OPEN_PO" }), projection, none);
    expect(view.order?.title).toBe("20 cái");
    expect(view.scenario).toBe("Theo giả định hàng về sớm nhất ngày 29/12:");
    const more = view.more!;
    expect(more.scenario).toBe("Nếu đặt thêm hôm nay (28/12)");
    expect(more.figuresLabel).toBe("Thời gian chờ nhận đơn mới");
    expect(more.figures).toEqual([
      { label: "Thời gian giao hàng", value: "5 ngày", note: "Theo thông tin nhà cung cấp" },
      { label: "Nhu cầu trong thời gian chờ", value: "Khoảng 2,9 cái", note: "28/12–01/01" },
    ]);
    // The stock-out day belongs to the late order's block, not to the new order.
    expect(more.dates).toEqual([{ label: "Dự kiến nhận đơn mới", value: "02/01", note: null }]);
    expect(more.notes[0]).toBe("Đã tính 20 cái dự kiến nhận từ các đơn đang về.");
    // The walk with the new order still counts the overdue order: what it lacks before landing is the new order's own.
    expect(more.conclusion).toEqual({ tone: "danger", text: "Có thể thiếu hàng trong 1 ngày trước khi nhận hàng (28/12). Nhu cầu có thể bỏ lỡ: khoảng 0,6 cái." });
    expect(more.waiting?.rows).toEqual([
      { label: "Tồn kho có thể bán hôm nay", value: "0 cái" },
      { label: "Hàng từ đơn đã đặt dự kiến nhận trong thời gian này", value: "+20 cái" },
      { label: "Dự kiến bán được", value: "−2,3 cái" },
    ]);
    expect(more.waiting?.extra).toEqual([{ label: "Nhu cầu dự kiến trong thời gian này", value: "2,9 cái" }, { label: "Số lượng có thể thiếu", value: "0,6 cái" }]);
    // Nothing more to order: no block of its own.
    expect(whyOrderView(finding(supply({ ...late, suggestion: null })), projection, none).more).toBeNull();
    // Without the walk with the new order, its gap is not taken from the late order's.
    const bare = whyOrderView(finding(supply({ ...late, shortage: { ...late.shortage!, ifOrdered: null } })), { loading: false, error: "x", data: null }, none).more!;
    expect(bare.conclusion).toBeNull();
  });

  it("an order due after the stock runs out: its own day, no assumption; an order it cannot tell is said so", () => {
    const later = supply({
      state: "ORDER_LATE", onOrder: 20, suggestion: null, incoming: [po({ arrivalDate: "2027-01-03" })], stockoutInDays: 3, stockoutDate: "2026-12-31",
      restockInDays: 6, restockSource: "OPEN_PO", gapDays: 3,
      shortage: { now: { periods: [{ fromOffset: 3, toOffset: 5, from: "2026-12-31", to: "2027-01-02", days: 3, units: 2 }], days: 3, units: 2, beyondHorizon: false }, ifOrdered: null, orderArrivalOffset: null },
    });
    const view = whyOrderView(finding(later, { stockoutInDays: 3 }), ready, none);
    expect(view.order).toEqual({ label: "Đơn đang chờ nhận", title: "20 cái", lines: [{ text: "Dự kiến nhận ngày 03/01", late: false }] });
    expect(view.scenario).toBeNull();
    expect(view.dates).toEqual([{ label: "Dự kiến hết hàng", value: "31/12", note: "Sau 3 ngày, nếu không đặt thêm · Đã tính hàng đang về" }]);
    expect(whyOrderView(finding(supply({ ...later, restockInDays: 9 })), ready, none).order).toEqual({ label: null, title: "Chưa xác định được đơn hàng liên quan đến nguy cơ thiếu hàng.", lines: [] });
  });

  it("orders counted for the same day but standing differently are said apart, never under one date", () => {
    const mixed = supply({
      state: "ORDER_LATE", stockAvailable: 0, sellableNow: 0, sellableStock: 0, onOrder: 35, hasOverdueOrder: true, suggestion: null,
      incoming: [
        po({ poCode: "PO-A", qty: 20, arrivalDate: "2026-12-21", overdue: true }),
        po({ poCode: "PO-B", qty: 10, arrivalDate: "2026-12-29" }),
        po({ poCode: "PO-C", qty: 5, arrivalDate: "2026-12-29", estimatedArrival: true }),
      ],
      stockoutInDays: 0, stockoutDate: TODAY, restockInDays: 1, restockSource: "OPEN_PO", gapDays: 1,
    });
    const view = whyOrderView(finding(mixed, { stockoutInDays: 0 }), ready, none);
    expect(view.order).toEqual({
      label: "Đơn đang chờ nhận", title: "35 cái",
      lines: [
        { text: "20 cái · Đã quá ngày giao 21/12 · Chưa xác nhận ngày nhận mới", late: true },
        { text: "10 cái · Dự kiến nhận ngày 29/12", late: false },
        { text: "5 cái · Chưa ghi nhận ngày giao hàng · Hệ thống ước tính nhận hàng ngày 29/12", late: true },
      ],
    });
    expect(view.notes[0]).toBe("Hệ thống chỉ tạm tính ngày nhận để ước lượng nguy cơ.");
    // Only a day without the supplier's own is still a guess: the note stays, the assumption heading does not.
    const estimated = whyOrderView(finding(supply({ ...mixed, hasOverdueOrder: false, incoming: [po({ qty: 5, arrivalDate: "2026-12-29", estimatedArrival: true })] }), { stockoutInDays: 0 }), ready, none);
    expect(estimated.scenario).toBeNull();
    expect(estimated.notes[0]).toBe("Hệ thống chỉ tạm tính ngày nhận để ước lượng nguy cơ.");
  });

  it("goods on the way landing before the stock runs out: the order and the day it runs out with them, and when a new order would land", () => {
    const tight = supply({ state: "ORDER_TIGHT", onOrder: 20, suggestion: null, incoming: [po({ arrivalDate: "2026-12-30" })], stockoutInDays: 10, stockoutDate: "2027-01-07" });
    const view = whyOrderView(finding(tight, { stockoutInDays: 10 }), ready, none);
    expect(view.order).toEqual({ label: "Đợt hàng tiếp theo", title: "30/12 · 20 cái", lines: [] });
    expect(view.figures).toEqual([
      { label: "Dự kiến hết hàng", value: "07/01", note: "Đã tính hàng đang về" },
      { label: "Thời gian giao nếu đặt mới", value: "5 ngày", note: "Nếu đặt hôm nay, dự kiến nhận 02/01" },
    ]);
    expect(view.conclusion).toEqual({ tone: "plain", text: "Hàng đang về dự kiến đáp ứng nhu cầu trong thời gian gần, nhưng cửa hàng cần theo dõi kế hoạch nhập đợt tiếp theo." });
    expect(view.dates).toEqual([]);
    expect(JSON.stringify(view)).not.toMatch(/sát|Nên đặt/);
    // The next delivery past its day keeps its own status beside it.
    const overdue = whyOrderView(finding(supply({ ...tight, incoming: [po({ arrivalDate: "2026-12-26", overdue: true })] }), { stockoutInDays: 10 }), ready, none);
    expect(overdue.order).toEqual({ label: "Đợt hàng tiếp theo", title: "29/12 · 20 cái", lines: [{ text: "Đã quá ngày giao 26/12 · Chưa xác nhận ngày nhận mới", late: true }] });
  });

  it("enough: one sentence, no delivery time and no day of running out", () => {
    const covered = whyOrderView(finding(supply({ state: "COVERED", coveredBy: "ORDER", onOrder: 20, incoming: [po()], coverDays: 12, suggestion: null })), ready, none);
    expect(covered).toMatchObject({ kind: "covered", figures: [], dates: [], conclusion: { tone: "plain", text: "Hàng có thể bán trong kho và hàng đang về dự kiến đủ đáp ứng nhu cầu trong 12 ngày tới." } });
    expect(whyOrderView(finding(supply({ state: "COVERED", coveredBy: "STOCK", coverDays: null, suggestion: null })), ready, none).conclusion?.text)
      .toBe("Hàng có thể bán trong kho dự kiến đủ đáp ứng nhu cầu trong thời gian tới.");
  });
});

describe("the day of running out, said by what it counts", () => {
  it("counts the goods on the way when it comes from the walk, and the stock alone when it comes from the days of cover", () => {
    const ordered = supply({ state: "ORDER_TIGHT", onOrder: 20, incoming: [po()] });
    expect(stockoutFigure(finding(ordered))).toEqual({ label: "Dự kiến hết hàng", value: "10/01", note: "Sau 13 ngày, nếu không đặt thêm · Đã tính hàng đang về" });
    // An older read without the walk's day: the stock ÷ the average, so the date sent beside it is not said.
    const cover = finding(supply({ state: "ORDER_PARTIAL", onOrder: 20, incoming: [po()], stockoutInDays: null }), { stockoutInDays: null, daysOfCover: 8 });
    expect(overviewFigures(cover)[1]).toEqual({ label: "Dự kiến bán hết hàng hiện có", value: "Sau 8 ngày", note: "Chưa tính hàng đang về" });
    expect(stockoutFigure(finding(supply()))).toEqual({ label: "Dự kiến hết hàng", value: "10/01", note: "Sau 13 ngày, nếu không nhập thêm" });
    // Nothing on the way and only the days of cover: the days at the recent pace, never today + days as a date.
    const alone = finding(supply({ stockoutInDays: null }), { stockoutInDays: null, daysOfCover: 13 });
    expect(stockoutFigure(alone)).toEqual({ label: "Dự kiến hết hàng", value: "Sau 13 ngày", note: "Theo mức bán gần đây, nếu không nhập thêm" });
    expect(JSON.stringify(stockoutFigure(alone))).not.toMatch(/10\/01/);
  });
});
