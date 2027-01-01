import { describe, expect, it } from "vitest";

import type { Insight, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { overviewFigures, stockoutFigure } from "@/pages/ai-insights/today/stock-overview";
import { orderDecision } from "@/pages/ai-insights/today/order-decision";
import { quantityFormula } from "@/pages/ai-insights/today/quantity-formula";
import { DEMAND_BEYOND, DEMAND_FAILED, STALE_TEXT, waitingWindow, whyBasis, type ProjectionState, type WhyTrust } from "@/pages/ai-insights/today/why-order";
import { whyStory } from "@/pages/ai-insights/today/why-story";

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

const basis = (live: SupplyView, projection: ProjectionState, trust: WhyTrust = none) => whyBasis(waitingWindow(projection, TODAY, live.suggestion?.leadTimeDays ?? null), trust);
/** The story as the modal tells it, read on 28/12 from this walk. */
const story = (live: SupplyView, projection: ProjectionState = ready) => {
  const item = finding(live);
  return whyStory(item, orderDecision(item, projection)!, quantityFormula(live, "cái", TODAY));
};
// The suggestion's own figures: 3 to sell after it lands, 6,1 left before it, a reserve of 3,8, a gap of 0,7 (minimum 10).
const FULL = {
  leadTimeDays: 5, leadTimeSource: "SUPPLIER", reorderPoint: 6.6, position: 9, safetyStock: 3.8, reviewPeriodDays: 7, landsInDays: 5,
  stockWhenLands: 6.1, landingInPeriod: 0, lotWriteOffInPeriod: 0, demandAfterLanding: 3, rawNeed: 0.7, minOrderQty: 10, orderMultiple: 5,
};
const full = (calc: Record<string, unknown> = {}, overrides: Partial<SupplyView> = {}) => supply({
  suggestion: { ...supply().suggestion!, calculation: { ...FULL, ...calc } as Record<string, number | string>, minOrderQty: 10, orderMultiple: 5 }, ...overrides,
});

describe("Vì sao cần nhập hàng? — told as it happens: now, if ordered today, after it lands", () => {
  it("now: what can be sold, the day it runs out without an order and the timeline the rule ties", () => {
    const { now } = story(full());
    expect(now).toMatchObject({ title: "Hiện tại · 28/12", headline: "9 cái có thể bán", empty: false });
    // The empty day is read on the strip, its condition beneath it: not said again as a line above.
    expect(now.lines).toEqual([]);
    expect(now.timeline).toEqual({
      order: { label: "Đặt chậm nhất", value: "05/01", note: null }, lead: "Giao hàng 5 ngày",
      out: { label: "Dự kiến hết hàng", value: "10/01", note: "Nếu không đặt thêm" },
    });
  });

  it("if ordered today: the landing day, the demand until then from the walk (never the average × days) and that it lasts", () => {
    const { today } = story(full());
    expect(today).toEqual({
      title: "Nếu đặt hàng hôm nay", landing: "Dự kiến nhận hàng ngày **02/01**.",
      rows: [{ label: "Nhu cầu bán từ 28/12–01/01", value: "2,9 cái" }, { label: "Lượng còn trước khi nhận hàng", value: "6,1 cái" }],
      conclusion: { text: "Dự kiến đủ hàng bán đến ngày nhận.", tone: "ok" }, note: null,
    });
    // No notes on how the days are counted in the story.
    expect(JSON.stringify(today)).not.toMatch(/đầu ngày|chưa trừ số đã bán/);
  });

  it("after it lands: the period's sales and reserve in their colours, what is still needed, the terms and the quantity", () => {
    const { after } = story(full());
    expect(after).toEqual({
      title: "Sau khi nhận hàng · 02/01–08/01",
      rows: [{ label: "Nhu cầu bán dự kiến", value: "3 cái", tone: "demand" }, { label: "Tồn kho dự phòng cần giữ", value: "3,8 cái", tone: "reserve" }],
      need: "Với lượng hàng còn trước ngày nhận, cần bổ sung khoảng **0,7 cái**.",
      terms: "Theo quy cách đặt hàng, mỗi lần đặt ít nhất 10 cái.", qty: "10 cái",
    });
    // Goods landing in the period: what there will be is its own figure, not the stock left told above.
    const within = story(full({ demandAfterLanding: 10, landingInPeriod: 4, rawNeed: 3.7 }, { incoming: [po({ arrivalDate: "2027-01-03", qty: 4 })], onOrder: 4 })).after!;
    expect(within.rows.map((row) => row.label)).toEqual(["Nhu cầu bán dự kiến", "Hàng dự kiến có để bán", "Tồn kho dự phòng cần giữ"]);
    expect(within.rows[1]).toEqual({ label: "Hàng dự kiến có để bán", value: "10,1 cái", tone: "goods" });
    expect(within.need).toBe("Cần bổ sung khoảng **3,7 cái**.");
    // A gap stored as 0: under a tenth, never "khoảng 0".
    expect(story(full({ stockWhenLands: 6.8, rawNeed: 0 })).after!.need).toBe("Cần bổ sung **dưới 0,1 cái**.");
    // The suggestion's figures do not make one sum: only the quantity, no need or terms built from them.
    expect(story(supply()).after).toEqual({ title: "Sau khi nhận hàng", rows: [], need: null, terms: null, qty: "10 cái" });
  });

  it("short before it lands: what may go unsold in its colour, the lots at their mark, and the runs said by their days", () => {
    const demand = [2, 2, 2, 2, 2, ...Array(23).fill(1)];
    const writeOff = [0, 1, ...Array(26).fill(0)];
    const stock = [7, 4, 2, 0, 0, ...Array(23).fill(0)];
    const run = { fromOffset: 3, toOffset: 4, from: "2026-12-31", to: "2027-01-01", days: 2, units: 2 };
    const projection = walk(demand, stock, { writeOff, shortage: { periods: [{ ...run, toOffset: 27, to: "2027-01-24", days: 25, units: 27 }], days: 25, units: 27, beyondHorizon: true } });
    const live = full({}, { shortage: { ...supply().shortage!, ifOrdered: { periods: [run], days: 2, units: 2, beyondHorizon: false } } });
    const { today } = story(live, projection);
    expect(today!.rows).toEqual([
      { label: "Nhu cầu bán từ 28/12–01/01", value: "10 cái" },
      { label: "Hàng không còn bán được khi đến mốc xử lý", value: "1 cái" },
      { label: "Số lượng có thể thiếu", value: "2 cái", tone: "danger" },
      { label: "Lượng còn trước khi nhận hàng", value: "0 cái" },
    ]);
    expect(today!.conclusion).toEqual({ text: "Dự kiến thiếu hàng từ 31/12 đến 01/01.", tone: "danger" });
  });

  it("says why the days until it lands are not told: loading, not worked out (to try again), past the forecast", () => {
    expect(story(full(), { data: undefined, loading: true, error: "" }).today!.note).toEqual({ text: "Đang tính nhu cầu đến ngày nhận hàng…", loading: true, retry: false });
    expect(story(full(), { data: undefined, loading: false, error: "Lỗi" }).today!.note).toEqual({ text: DEMAND_FAILED, loading: false, retry: true });
    const far = full({ leadTimeDays: 30 }, { suggestion: { ...full().suggestion!, leadTimeDays: 30 }, shortage: { ...supply().shortage!, orderArrivalOffset: 30 } });
    expect(story(far, walk(DEMAND, levels(9, DEMAND), { leadTimeDays: 30 })).today!.note).toEqual({ text: DEMAND_BEYOND, loading: false, retry: false });
    // A walk of yesterday, or with another delivery time, is not put beside today's figures.
    expect(waitingWindow({ ...ready, data: { ...ready.data!, startDate: "2026-12-27" } }, TODAY, 5)).toBe("failed");
    expect(waitingWindow(ready, TODAY, 6)).toBe("failed");
  });

  it("tells no stage that does not happen: nothing to order, covered", () => {
    expect(story(supply({ suggestion: null, state: "ORDER_PARTIAL" }))).toMatchObject({ today: null, after: null });
    const covered = story(supply({ state: "COVERED", coveredBy: "ORDER", suggestion: null, onOrder: 20, incoming: [po()], shortage: null }));
    expect(covered.today).toBeNull();
    expect(covered.now.lines[0].text).toMatch(/^Chưa cần nhập thêm hàng/);
  });

  it("says the data is old, or a specific doubt about the forecast once, or that the demand follows the recent average", () => {
    expect(basis(supply(), ready, { stale: true, doubt: null, average: false }).alerts).toEqual([{ tone: "warn", text: STALE_TEXT }]);
    expect(basis(supply(), ready, { stale: false, doubt: "Số bán gần đây tăng giảm thất thường.", average: false }).alerts).toEqual([
      // The specific reason alone, without a general heading before it.
      { tone: "warn", text: "Số bán gần đây tăng giảm thất thường." },
    ]);
    // A large miss: said short, with the way to its grounds in the forecast tab's quality block.
    expect(basis(supply(), ready, { stale: false, doubt: "Các tuần gần đây dự báo còn lệch nhiều so với số bán thực tế (khoảng 73%).", average: false }).alerts).toEqual([
      { tone: "warn", text: "Dự báo còn sai lệch lớn.", link: "quality" },
    ]);
    expect(basis(supply(), ready, { stale: false, doubt: null, average: true }).basis).toEqual(["Nhu cầu được tính theo mức bán trung bình gần đây."]);
  });

  it("never multiplies the average pace: a slow week ahead reads as its own forecast", () => {
    const demand = [0.3, 0.3, 0.3, 0.3, ...Array(24).fill(0.4)];
    const window = waitingWindow(walk(demand, levels(9, demand), { leadTimeDays: 4 }), TODAY, 4);
    expect(typeof window === "object" && window.demand).toBeCloseTo(1.2);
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
