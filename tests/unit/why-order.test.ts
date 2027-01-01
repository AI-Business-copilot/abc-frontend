import { describe, expect, it } from "vitest";

import type { Insight, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { overviewFigures, stockoutFigure } from "@/pages/ai-insights/today/stock-overview";
import { DEMAND_BEYOND, DEMAND_FAILED, ROUNDING_NOTE, STALE_TEXT, WAITING_NOTES, waitingWindow, whyBasis, type ProjectionState, type WhyTrust } from "@/pages/ai-insights/today/why-order";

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

const basis = (live: SupplyView, projection: ProjectionState, trust: WhyTrust = none, metrics: Record<string, unknown> = {}) => {
  const lead = live.suggestion?.leadTimeDays ?? null;
  return whyBasis(finding(live, metrics), waitingWindow(projection, TODAY, lead), trust);
};

describe("Vì sao cần nhập hàng? — the basis, not the answer again", () => {
  it("puts the walk of the waiting days behind its row, titled by its days, with the delivery time and its source", () => {
    const view = basis(supply(), ready);
    expect(view.waiting).toEqual({
      range: "Tính từ 28/12 đến hết 01/01",
      rows: [{ label: "Tồn kho có thể bán hôm nay", value: "9 cái" }, { label: "Trừ lượng dự kiến bán được", value: "2,9 cái" }],
      result: { label: "Dự kiến còn trước khi nhận đơn mới", value: "6,1 cái" }, extra: [], rounding: null,
      notes: ["Thời gian giao 5 ngày: theo thông tin nhà cung cấp.", ...WAITING_NOTES],
    });
    expect(view.basis).toEqual([]);
    expect(view.alerts).toEqual([]);
    // No figures, dates or conclusion of its own: those are the opening's.
    expect(Object.keys(view).sort()).toEqual(["alerts", "basis", "failed", "wait", "waiting", "waitingNote"]);
    // A source the server does not name is not guessed.
    const unnamed = supply({ suggestion: { ...supply().suggestion!, calculation: { leadTimeDays: 5 } } });
    expect(basis(unnamed, ready).waiting?.notes).toEqual(WAITING_NOTES);
  });

  it("never multiplies the average pace: a slow week ahead reads as its own forecast", () => {
    const demand = [0.3, 0.3, 0.3, 0.3, ...Array(24).fill(0.4)];
    const window = waitingWindow(walk(demand, levels(9, demand), { leadTimeDays: 4 }), TODAY, 4);
    expect(typeof window === "object" && window.demand).toBeCloseTo(1.2);
  });

  it("splits the demand from what can be sold when the shelf goes empty while waiting, with the lots at their mark taken out", () => {
    const demand = [2, 2, 2, 2, 2, ...Array(23).fill(1)];
    const writeOff = [0, 1, ...Array(26).fill(0)];
    const stock = [7, 4, 2, 0, 0, ...Array(23).fill(0)];
    const projection = walk(demand, stock, { writeOff, shortage: { periods: [{ fromOffset: 3, toOffset: 27, from: "2026-12-31", to: "2027-01-24", days: 25, units: 27 }], days: 25, units: 27, beyondHorizon: true } });
    const view = basis(supply(), projection);
    expect(view.waiting?.rows).toEqual([
      { label: "Tồn kho có thể bán hôm nay", value: "9 cái" },
      { label: "Trừ hàng không còn bán được khi đến mốc xử lý", value: "1 cái" },
      { label: "Trừ lượng dự kiến bán được", value: "8 cái" },
    ]);
    expect(view.waiting?.result).toEqual({ label: "Dự kiến còn trước khi nhận đơn mới", value: "0 cái" });
    expect(view.waiting?.extra).toEqual([{ label: "Nhu cầu dự kiến trong thời gian này", value: "10 cái" }, { label: "Số lượng có thể thiếu", value: "2 cái" }]);
  });

  it("says the rounding when the shown figures do not add up", () => {
    const odd = walk(DEMAND, [8.44, 7.94, 7.34, 6.74, 6.04, ...Array(23).fill(5)]);
    expect(basis(supply(), odd).waiting?.rounding).toBe(ROUNDING_NOTE);
    expect(ROUNDING_NOTE).toBe("Các số liệu đã làm tròn nên phép tính có thể chênh nhẹ.");
  });

  it("keeps quiet while the walk loads, says why when it fails or does not fit, and never shows a figure of another day", () => {
    const loading = basis(supply(), { data: undefined, loading: true, error: "" });
    expect(loading).toMatchObject({ waiting: null, waitingNote: null, failed: false });
    const failed = basis(supply(), { data: undefined, loading: false, error: "Lỗi" });
    expect(failed).toMatchObject({ waiting: null, waitingNote: DEMAND_FAILED, failed: true });
    // A walk of yesterday, or with another delivery time, is not put beside today's figures.
    expect(waitingWindow({ ...ready, data: { ...ready.data!, startDate: "2026-12-27" } }, TODAY, 5)).toBe("failed");
    expect(waitingWindow(ready, TODAY, 6)).toBe("failed");
    // A delivery past the 28 projected days.
    const far = basis(supply({ suggestion: { ...supply().suggestion!, leadTimeDays: 30 } }), walk(DEMAND, levels(9, DEMAND), { leadTimeDays: 30 }));
    expect(far.waitingNote).toBe(DEMAND_BEYOND);
    // Nothing to order: no table of a new order.
    expect(whyBasis(finding(supply({ suggestion: null })), null, none)).toMatchObject({ waiting: null, waitingNote: null });
  });

  it("says the data is old, or a specific doubt about the forecast once, or that the demand follows the recent average", () => {
    expect(basis(supply(), ready, { stale: true, doubt: null, average: false }).alerts).toEqual([{ tone: "warn", text: STALE_TEXT }]);
    expect(basis(supply(), ready, { stale: false, doubt: "Số bán gần đây tăng giảm thất thường.", average: false }).alerts).toEqual([
      // The specific reason alone, without a general heading before it.
      { tone: "warn", text: "Số bán gần đây tăng giảm thất thường." },
    ]);
    // A large miss: what it means for the dates, its percentage left to the forecast tab.
    expect(basis(supply(), ready, { stale: false, doubt: "Các tuần gần đây dự báo còn lệch nhiều so với số bán thực tế (khoảng 73%).", average: false }).alerts).toEqual([
      { tone: "warn", text: "Dự báo bán hàng còn sai lệch lớn. Các mốc dự kiến có thể thay đổi." },
    ]);
    expect(basis(supply(), ready, { stale: false, doubt: null, average: true }).basis).toEqual(["Nhu cầu được tính theo mức bán trung bình gần đây."]);
  });
});

const po = (overrides: Partial<SupplyView["incoming"][number]> = {}) => ({ poId: "po", poCode: "PO-1", qty: 20, arrivalDate: "2026-12-31", overdue: false, estimatedArrival: false, ...overrides });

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
