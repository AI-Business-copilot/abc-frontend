import { describe, expect, it } from "vitest";

import type { Insight, ShortagePeriod, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { orderDecision, type DecisionOrder, type OrderDecision } from "@/pages/ai-insights/today/order-decision";
import type { ProjectionState } from "@/pages/ai-insights/today/why-order";
import { supplyActions } from "@/pages/ai-insights/supply/supply-text";
import { cardTodo } from "@/pages/ai-insights/today/stock-summary";

// Read on 28/12 (shop time): 07:00 in Hồ Chí Minh City.
const READ = "2026-12-28T00:00:00.000Z";
const TODAY = "2026-12-28";

const run = (fromOffset: number, toOffset: number, from: string, to: string, units = 1): ShortagePeriod => ({ fromOffset, toOffset, from, to, days: toOffset - fromOffset + 1, units });
const summary = (periods: ShortagePeriod[], beyondHorizon = false) => ({ periods, days: periods.reduce((total, period) => total + period.days, 0), units: 1, beyondHorizon });

const supply = (overrides: Partial<SupplyView> = {}): SupplyView => ({
  state: "NEEDS_ORDER", coveredBy: null, severity: "MEDIUM", evaluatedAt: READ, forecastAsOf: "2026-12-27",
  stockAvailable: 9, sellableStock: 9, sellableNow: 9, atMarkUnits: 0, onOrder: 0, hasOverdueOrder: false, incoming: [], dailyRate: 0.64, dailyRate14: 0.64,
  daysOfCover: 14, stockoutDate: "2027-01-10", stockoutInDays: 13, restockInDays: 5, restockSource: "LEAD_TIME", gapDays: 0,
  shortage: { now: summary([run(13, 27, "2027-01-10", "2027-01-24", 9.3)], true), ifOrdered: summary([]), orderArrivalOffset: 5 },
  suggestion: {
    qty: 10, amount: 950000, unitCost: 95000, urgency: "MEDIUM", confidence: "MEDIUM", orderByDate: "2027-01-05", stockoutDate: "2027-01-10",
    supplierId: "s", supplierName: "Xưởng may", leadTimeDays: 5, minOrderQty: 10, orderMultiple: 5,
    calculation: { leadTimeDays: 5, leadTimeSource: "SUPPLIER", reorderPoint: 6.6, position: 9, safetyStock: 3.8, rawNeed: 1.1 },
  },
  ...overrides,
} as SupplyView);
const suggest = (overrides: Partial<NonNullable<SupplyView["suggestion"]>> = {}) => ({ ...supply().suggestion!, ...overrides });

const finding = (live: SupplyView, metrics: Record<string, unknown> = {}): Insight => ({
  id: "a", type: "STOCKOUT_RISK", severity: "MEDIUM", current: true, reasonCode: "R", suggestedAction: "REORDER",
  metrics: { stockAvailable: 9, dailyRate: 0.64, stockoutInDays: live.stockoutInDays, ...metrics }, valueAtRisk: null, priorityScore: 1, hiddenUntil: null, hideId: null,
  firstDetectedAt: "2026-12-01T00:00:00Z", lastDetectedAt: "2026-12-28T00:00:00Z", variantId: "v", sku: "AO", productName: "Áo", category: null,
  lotItemId: null, lotNumber: null, expirationDate: null, supply: live,
} as Insight);

const DEMAND = [0.6, 0.5, 0.6, 0.6, 0.6, ...Array(23).fill(0.7)];
const levels = (start: number, demand: number[]) => { let left = start; return demand.map((day) => { left = Math.max(0, Math.round((left - day) * 10) / 10); return left; }); };
const walk = (stock: number[], extra: Partial<NonNullable<StockProjectionResult["projection"]>> = {}): ProjectionState => ({
  loading: false, error: "",
  data: {
    startDate: TODAY, evaluatedAt: READ, forecastAsOf: "2026-12-27",
    projection: {
      basis: "FORECAST", demand: DEMAND, stock, sellableStart: 9, writeOff: Array(28).fill(0), withOrder: null,
      shortage: summary([]), arrivals: [], stockoutOffset: 13, safetyStock: 3.8, leadTimeDays: 5, ...extra,
    },
  },
});
const ready = walk(levels(9, DEMAND));
const loading: ProjectionState = { data: undefined, loading: true, error: "" };

const decide = (live: SupplyView, projection: ProjectionState = ready, metrics: Record<string, unknown> = {}) => orderDecision(finding(live, metrics), projection)!;
const orderOf = (decision: OrderDecision): DecisionOrder => {
  const card = decision.card!;
  if (card.kind === "order") return card;
  if (card.kind === "todo" && card.more) return card.more;
  throw new Error(`no order on a ${card.kind} card`);
};

describe("the decision to order — nothing on the way", () => {
  it("due later: the deadline, the delivery time and the stock-out day side by side, then what ordering today leads to", () => {
    const decision = decide(supply());
    expect(decision.headline).toBe("9 cái có thể bán");
    expect(decision.incoming).toEqual([]);
    expect(decision.warning).toBeNull();
    const order = orderOf(decision);
    expect(decision.card).toMatchObject({ kind: "order", title: "Đề xuất nhập hàng", qty: "10 cái", supplier: "Xưởng may", cost: 950000 });
    expect(order.notes).toEqual(["Mức đặt tối thiểu theo quy cách nhập hàng: 10 cái."]);
    expect(order.timing).toEqual({
      timeline: [
        { label: "Đặt chậm nhất", value: "05/01", note: null },
        { label: "Thời gian giao", value: "5 ngày", note: null },
        { label: "Dự kiến hết hàng", value: "10/01", note: "Nếu không đặt thêm" },
      ],
      compact: { order: "Đặt chậm nhất ngày 05/01", line: "Thời gian giao 5 ngày. Dự kiến hết hàng ngày 10/01 nếu không đặt thêm." },
      order: null, lines: [], scenario: "Nếu đặt hôm nay (28/12)", landing: null,
      conclusion: "Dự kiến đủ hàng đến ngày nhận **02/01**, trước khi nhận còn khoảng **6,1 cái**.", risk: null,
    });
    // No generic caution about the forecast anywhere.
    expect(JSON.stringify(decision)).not.toMatch(/dự báo còn hạn chế|kiểm tra lại nhu cầu/);
  });

  it("due today and landing on the first day short: just enough, never 'còn khoảng 0', and no red box", () => {
    const stock = [8.4, 7.9, 7.3, 6.7, 0, ...Array(23).fill(0)];
    const live = supply({
      stockoutDate: "2027-01-02", stockoutInDays: 5,
      shortage: { now: summary([run(5, 27, "2027-01-02", "2027-01-24")]), ifOrdered: summary([]), orderArrivalOffset: 5 },
      suggestion: suggest({ orderByDate: TODAY, stockoutDate: "2027-01-02" }),
    });
    const timing = orderOf(decide(live, walk(stock))).timing;
    expect(timing.timeline?.[0]).toEqual({ label: "Đặt ngay hôm nay", value: "28/12", note: null });
    expect(timing.timeline?.[2]).toEqual({ label: "Dự kiến hết hàng", value: "02/01", note: "Nếu không đặt thêm" });
    expect(timing.conclusion).toBe("Dự kiến vừa đủ hàng đến ngày nhận **02/01**. Trước khi nhận không còn hàng; nếu giao trễ, có nguy cơ thiếu hàng.");
    // Today's date is in the timeline already: the heading under it does not repeat it.
    expect(timing.scenario).toBe("Nếu đặt hôm nay");
    expect(timing.compact).toEqual({ order: "Đặt ngay hôm nay (28/12)", line: "Thời gian giao 5 ngày. Dự kiến hết hàng ngày 02/01 nếu không đặt thêm." });
    expect(timing.risk).toBeNull();
    expect(JSON.stringify(timing)).not.toMatch(/khoảng \*\*0 cái/);
    // A tiny figure left is not "out".
    const tiny = orderOf(decide(live, walk([8.4, 7.9, 7.3, 6.7, 0.03, ...Array(23).fill(0)]))).timing;
    expect(tiny.conclusion).toBe("Dự kiến đủ hàng đến ngày nhận **02/01**, trước khi nhận còn **dưới 0,1 cái**.");
    // The same two days with the figure still loading: enough, without a figure, never 0 from the dates alone.
    expect(orderOf(decide(live, loading)).timing.conclusion).toBe("Dự kiến đủ hàng đến ngày nhận **02/01**.");
  });

  it("short even if ordered today: no timeline that reads 28/12 + 5 = 30/12, the shortage once in a red box", () => {
    const live = supply({
      sellableNow: 1.5, stockoutDate: "2026-12-30", stockoutInDays: 2, gapDays: 3,
      shortage: { now: summary([run(2, 27, "2026-12-30", "2027-01-24")]), ifOrdered: summary([run(2, 4, "2026-12-30", "2027-01-01", 1.8)]), orderArrivalOffset: 5 },
      suggestion: suggest({ orderByDate: TODAY, stockoutDate: "2026-12-30", qty: 22 }),
    });
    const timing = orderOf(decide(live)).timing;
    expect(timing).toEqual({
      timeline: null, compact: null, order: "Đặt ngay hôm nay (28/12)", lines: ["Dự kiến hết hàng **30/12** nếu không đặt thêm."], scenario: null,
      landing: "Giao hàng 5 ngày · Nếu đặt hôm nay, dự kiến nhận 02/01.", conclusion: null,
      risk: { title: "Có thể thiếu hàng trước khi nhận", lines: ["Dự kiến thiếu hàng từ 30/12 đến 01/01.", "Hỏi nhà cung cấp xem có thể giao sớm hơn không."] },
    });
    // The units short are the deep layer's, not the box's.
    expect(JSON.stringify(timing.risk)).not.toMatch(/1,8/);
    // Several runs keep apart, with the days they add up to.
    const runs = supply({ ...live, shortage: { ...live.shortage!, ifOrdered: summary([run(1, 1, "2026-12-29", "2026-12-29"), run(3, 4, "2026-12-31", "2027-01-01")]) } });
    expect(orderOf(decide(runs)).timing.risk?.lines[0]).toBe("Dự kiến thiếu hàng 3 ngày: 29/12, 31/12–01/01.");
    // No supplier: nobody to ask, the card says to choose one.
    const nobody = decide(supply({ ...live, suggestion: suggest({ ...live.suggestion!, supplierName: null }) }));
    expect(orderOf(nobody).timing.risk?.lines).toEqual(["Dự kiến thiếu hàng từ 30/12 đến 01/01."]);
    expect(orderOf(nobody).notes).toContain("Hãy chọn nhà cung cấp có thể giao trước ngày hết hàng.");
  });

  it("out already: the heading says it, no stock-out day of today, the shortage before the goods land", () => {
    const live = supply({
      stockAvailable: 0, sellableNow: 0, sellableStock: 0, stockoutDate: TODAY, stockoutInDays: 0, gapDays: 5,
      shortage: { now: summary([run(0, 27, TODAY, "2027-01-24")]), ifOrdered: summary([run(0, 4, TODAY, "2027-01-01")]), orderArrivalOffset: 5 },
      suggestion: suggest({ orderByDate: TODAY, stockoutDate: TODAY }),
    });
    const decision = decide(live, walk(Array(28).fill(0), { sellableStart: 0 }));
    expect(decision.headline).toBe("Hiện không còn hàng có thể bán");
    expect(orderOf(decision).timing).toMatchObject({ order: "Đặt ngay hôm nay (28/12)", lines: [], risk: { lines: ["Dự kiến thiếu hàng từ 28/12 đến 01/01.", "Hỏi nhà cung cấp xem có thể giao sớm hơn không."] } });
    expect(orderOf(decision).notes).toContain("Ưu tiên nhà cung cấp có thể giao sớm nhất.");
    expect(JSON.stringify(decision)).not.toMatch(/Tình trạng|Đã hết hàng/);
  });

  it("ties the dates only when the server's rule does: another day, a delivery of 0 days or a day off by one keep them apart", () => {
    // The walk's first day short and the alert's disagree: two reads, not one line.
    const mismatch = supply({ shortage: { ...supply().shortage!, now: summary([run(12, 27, "2027-01-09", "2027-01-24")]) } });
    expect(orderOf(decide(mismatch)).timing.timeline).toBeNull();
    // A delivery of 0 days lands tomorrow at the earliest: deadline + 0 is not the landing day.
    const zero = supply({ suggestion: suggest({ leadTimeDays: 0, orderByDate: "2027-01-10" }), shortage: { ...supply().shortage!, orderArrivalOffset: 1 } });
    const timing = orderOf(decide(zero, walk(levels(9, DEMAND), { leadTimeDays: 0 }))).timing;
    expect(timing.timeline).toBeNull();
    expect(timing.order).toBe("Đặt chậm nhất ngày 10/01");
    expect(timing.landing).toBe("Giao hàng 0 ngày · Nếu đặt hôm nay, dự kiến nhận 29/12.");
    // No delivery time: no landing day, and the card asks for it.
    const unknown = decide(supply({ suggestion: suggest({ leadTimeDays: null }), shortage: { ...supply().shortage!, orderArrivalOffset: null } }));
    expect(orderOf(unknown).timing).toMatchObject({ timeline: null, landing: "Chưa xác định ngày nhận hàng.", conclusion: null });
    expect(orderOf(unknown).notes).toContain("Hãy xác nhận thời gian giao với nhà cung cấp trước khi đặt.");
    // Without the server's shortage before landing, nothing is said to be enough.
    const bare = orderOf(decide(supply({ shortage: { ...supply().shortage!, ifOrdered: null } }))).timing;
    expect(bare.timeline).toBeNull();
    expect(bare.conclusion).toBeNull();
    expect(bare.landing).toBe("Giao hàng 5 ngày · Nếu đặt hôm nay, dự kiến nhận 02/01.");
  });

  it("a walk of another day gives no figure left before landing", () => {
    const yesterday: ProjectionState = { ...ready, data: { ...ready.data!, startDate: "2026-12-27" } };
    expect(orderOf(decide(supply(), yesterday)).timing.conclusion).toBe("Dự kiến đủ hàng đến ngày nhận **02/01**.");
    expect(decide(supply(), yesterday).window).toBe("failed");
  });

  it("a suggestion without a deadline: no made-up day to order, the reorder point and the horizon instead", () => {
    const live = supply({
      stockoutDate: null, stockoutInDays: null,
      shortage: { now: summary([]), ifOrdered: summary([]), orderArrivalOffset: 5 },
      suggestion: suggest({ orderByDate: null, stockoutDate: null, calculation: { leadTimeDays: 5, reorderPoint: 10, position: 9, rawNeed: 1.1 } }),
    });
    // The alert's own days of cover (stock ÷ average) do not override the walk that finds no day short.
    const order = orderOf(decide(live, ready, { stockoutInDays: null, daysOfCover: 30 }));
    expect(order.timing).toEqual({
      timeline: null, compact: null, order: null,
      lines: ["Hàng hiện có đã chạm mức cần đặt hàng.", "Chưa dự kiến hết hàng trong kỳ đến 24/01."], scenario: null,
      landing: "Giao hàng 5 ngày · Nếu đặt hôm nay, dự kiến nhận 02/01.",
      conclusion: "Dự kiến đủ hàng đến ngày nhận, trước khi nhận còn khoảng **6,1 cái**.", risk: null,
    });
    expect(JSON.stringify(order)).not.toMatch(/Đặt ngay|Đặt chậm nhất/);
    // Without this day's walk the horizon is not said; above the reorder point, the reorder line is not said.
    const above = supply({ ...live, suggestion: suggest({ ...live.suggestion!, calculation: { reorderPoint: 6, position: 9, rawNeed: 1.1 } }) });
    expect(orderOf(decide(above, loading, { stockoutInDays: null })).timing.lines).toEqual([]);
  });

  it("only days of cover: the days at the recent pace, never a date made from them", () => {
    const live = supply({ stockoutDate: null, stockoutInDays: null, shortage: null, suggestion: suggest({ orderByDate: null }) });
    const timing = orderOf(decide(live, ready, { stockoutInDays: null, daysOfCover: 13 })).timing;
    expect(timing.timeline).toBeNull();
    expect(timing.lines).toEqual(["Dự kiến hết hàng sau 13 ngày (theo mức bán gần đây, nếu không nhập thêm)."]);
    // An older server without the walk: the landing by its rule, max(1, lead), and nothing said to be enough.
    expect(timing.landing).toBe("Giao hàng 5 ngày · Nếu đặt hôm nay, dự kiến nhận 02/01.");
    expect(timing.conclusion).toBeNull();
  });

  it("keeps the cost to who may see it, and says a missing price", () => {
    expect(decide(supply({ suggestion: suggest({ amount: null }) })).card).toMatchObject({ cost: null });
    const free = decide(supply({ suggestion: suggest({ amount: 0 }) }));
    expect(free.card).toMatchObject({ cost: null });
    expect(orderOf(free).notes).toContain("Chưa có giá nhập để tính chi phí.");
    // The terms are said only when they raised the quantity.
    expect(orderOf(decide(supply({ suggestion: suggest({ qty: 2, minOrderQty: 1, orderMultiple: 1, calculation: { rawNeed: 1.1 } }) }))).notes).toEqual([]);
  });

  it("says the lots at their handling mark under what can be sold", () => {
    const decision = decide(supply({ sellableNow: 7, atMarkUnits: 2, sellableStock: 7 }));
    expect(decision.headline).toBe("7 cái có thể bán");
    expect(decision.mark).toBe("Có 2 cái đã đến mốc xử lý và không còn được bán.");
  });
});

const po = (overrides: Partial<SupplyView["incoming"][number]> = {}) => ({ poId: "po", poCode: "PO-1", qty: 20, arrivalDate: "2026-12-31", overdue: false, estimatedArrival: false, ...overrides });

describe("the decision to order — goods on the way", () => {
  it("more to order beside an order on its day: the old and the new order said apart, the stock-out counting the old", () => {
    const live = supply({
      state: "ORDER_PARTIAL", onOrder: 20, incoming: [po()], stockoutInDays: 20, stockoutDate: "2027-01-17",
      shortage: { now: summary([run(20, 27, "2027-01-17", "2027-01-24")]), ifOrdered: summary([]), orderArrivalOffset: 5 },
      suggestion: suggest({ orderByDate: "2027-01-12", stockoutDate: "2027-01-17" }),
    });
    const stock = levels(9, DEMAND).map((left, day) => (day >= 3 ? left + 20 : left));
    const decision = decide(live, walk(stock, { arrivals: [{ offset: 3, poCode: "PO-1", qty: 20, overdue: false }] }));
    expect(decision.headline).toBe("9 cái có thể bán");
    expect(decision.incoming).toEqual(["Còn chờ 20 cái · Dự kiến nhận 31/12"]);
    expect(decision.card).toMatchObject({ kind: "order", title: "Đề xuất nhập thêm", qty: "10 cái" });
    const timing = orderOf(decision).timing;
    expect(timing.timeline?.[2]).toEqual({ label: "Dự kiến hết hàng", value: "17/01", note: "Nếu không đặt thêm · Đã tính hàng đang về" });
    expect(timing.scenario).toBe("Nếu đặt thêm hôm nay (28/12)");
    expect(timing.compact?.line).toBe("Thời gian giao 5 ngày. Dự kiến hết hàng ngày 17/01 nếu không đặt thêm (đã tính hàng đang về).");
    expect(timing.conclusion).toBe("Dự kiến đủ hàng đến ngày nhận đơn mới **02/01**, trước khi nhận còn khoảng **26,1 cái**.");
    // The old order's day is never the new order's.
    expect(JSON.stringify(timing)).not.toMatch(/31\/12/);
    expect(decision.warning).toBeNull();
  });

  it("several orders: what is left in all and the orders to look at, the list below", () => {
    const live = supply({ state: "ORDER_PARTIAL", onOrder: 30, incoming: [po({ poId: "po-b", poCode: "PO-B", qty: 10, arrivalDate: "2027-01-03" }), po()] });
    expect(decide(live)).toMatchObject({ incoming: ["Còn chờ 30 cái từ 2 đơn"], incomingMany: true });
    const late = supply({ state: "ORDER_LATE", onOrder: 40, incoming: [po({ poId: "po-b", poCode: "PO-B", qty: 10, arrivalDate: "2027-01-03", estimatedArrival: true }), po({ arrivalDate: "2026-12-29", overdue: true }), po({ poId: "po-c", poCode: "PO-C", qty: 10, arrivalDate: "2026-12-28", overdue: true, estimatedArrival: true })] });
    // An order past only the estimate is its own group, never counted again as one without a day.
    expect(decide(late)).toMatchObject({ incoming: ["Còn chờ 40 cái từ 3 đơn", "1 đơn quá ngày giao · 1 đơn đã qua ngày nhận ước tính · 1 đơn chưa có ngày giao"], incomingMany: true });
  });

  const overdueLate = (overrides: Partial<SupplyView> = {}) => supply({
    state: "ORDER_LATE", stockAvailable: 0, sellableNow: 0, sellableStock: 0, onOrder: 20, hasOverdueOrder: true, suggestion: null,
    incoming: [po({ poCode: "PO261214-002", arrivalDate: "2026-12-21", overdue: true })],
    stockoutInDays: 0, stockoutDate: TODAY, restockInDays: 1, restockSource: "OPEN_PO", gapDays: 1,
    shortage: { now: summary([run(0, 0, TODAY, TODAY, 0.6), run(27, 27, "2027-01-24", "2027-01-24", 0.7)], true), ifOrdered: null, orderArrivalOffset: null },
    ...overrides,
  });

  it("an order past its day without more to order (AOSOMIOX-L): the order, the risk on the assumed day, what to do; no new order", () => {
    const decision = decide(overdueLate());
    expect(decision.headline).toBe("Hiện không còn hàng có thể bán");
    expect(decision.incoming).toEqual(["Còn chờ 20 cái · Đã quá ngày giao 21/12"]);
    expect(decision.warning).toEqual({ title: "Có nguy cơ thiếu hàng", lines: [
      "Nếu đơn đang chờ về ngày 29/12 như hệ thống tạm tính, có thể thiếu hàng trong ngày 28/12. Nếu về muộn hơn, thời gian thiếu hàng có thể kéo dài.",
      "Sau đợt nhận này, nếu không đặt thêm, có thể thiếu tiếp từ 24/01.",
    ] });
    expect(decision.card).toEqual({ kind: "todo", title: "Việc cần làm", todo: "Xác nhận lại ngày giao của đơn PO261214-002.", more: null });
    expect(decision.window).toBeNull();
    expect(JSON.stringify(decision)).not.toMatch(/Thời gian giao|Đặt chậm nhất|Đặt ngay/);
  });

  it("an order past its day with more to order: the new order on its own, no deadline from the late order's day", () => {
    const live = overdueLate({
      suggestion: suggest({ qty: 22, orderByDate: TODAY, stockoutDate: TODAY }),
      shortage: { now: summary([run(0, 0, TODAY, TODAY, 0.6), run(8, 27, "2027-01-05", "2027-01-24")], true), ifOrdered: summary([run(0, 0, TODAY, TODAY, 0.6)]), orderArrivalOffset: 5 },
    });
    const decision = decide(live, walk([0, ...levels(20, DEMAND.slice(1))], { sellableStart: 0, arrivals: [{ offset: 1, poCode: "PO261214-002", qty: 20, overdue: true }] }));
    expect(decision.warning?.lines[1]).toBe("Sau đợt nhận này, nếu không đặt thêm, có thể thiếu tiếp từ 05/01.");
    expect(decision.card).toMatchObject({ kind: "todo", todo: "Xác nhận lại ngày giao của đơn PO261214-002." });
    const more = orderOf(decision);
    expect(more.qty).toBe("22 cái");
    expect(more.timing).toEqual({
      timeline: null, compact: null, order: null, lines: [], scenario: "Nếu đặt thêm hôm nay (28/12)",
      landing: "Giao hàng 5 ngày · Dự kiến nhận đơn mới 02/01",
      conclusion: "Đợt hàng mới không về kịp để tránh đợt thiếu trước khi nhận đơn đang chờ.", risk: null,
    });
    expect(JSON.stringify(more)).not.toMatch(/Đặt chậm nhất|Đặt ngay|Hỏi nhà cung cấp/);
    // Another run before the new order lands is said, by its days.
    const other = overdueLate({ ...live, shortage: { ...live.shortage!, ifOrdered: summary([run(0, 0, TODAY, TODAY), run(3, 3, "2026-12-31", "2026-12-31")]) } });
    expect(orderOf(decide(other)).timing.conclusion).toBe("Trước khi nhận đơn mới, vẫn có thể thiếu hàng: 28/12, 31/12.");
    // Two runs said above, both still there before the new order lands (the second cut by its landing): one sentence ties them.
    const two = overdueLate({
      ...live, shortage: {
        now: summary([run(0, 0, TODAY, TODAY), run(3, 27, "2026-12-31", "2027-01-24")], true),
        ifOrdered: summary([run(0, 0, TODAY, TODAY), run(3, 4, "2026-12-31", "2027-01-01")]), orderArrivalOffset: 5,
      },
    });
    expect(orderOf(decide(two)).timing.conclusion).toBe("Đơn mới không về kịp để tránh cả hai đợt thiếu hàng nêu trên. Đợt thiếu từ 31/12 dự kiến kết thúc khi nhận đơn mới ngày 02/01.");
    // A run the new order does not have is not hidden behind that sentence.
    const apart = overdueLate({ ...two, shortage: { ...two.shortage!, ifOrdered: summary([run(0, 0, TODAY, TODAY), run(2, 4, "2026-12-30", "2027-01-01")]) } });
    expect(orderOf(decide(apart)).timing.conclusion).toBe("Trước khi nhận đơn mới, vẫn có thể thiếu hàng: 28/12, 30/12–01/01.");
    // Without the walk with the new order, nothing is claimed about it.
    expect(orderOf(decide(overdueLate({ ...live, shortage: { ...live.shortage!, ifOrdered: null } }))).timing.conclusion).toBeNull();
  });

  it("an order without a delivery day: its estimate said as such, and 'Xác nhận ngày giao', never 'lại'", () => {
    const estimated = (arrivalDate: string, overdue: boolean) => overdueLate({
      hasOverdueOrder: overdue, incoming: [po({ arrivalDate, overdue, estimatedArrival: true })], restockInDays: overdue ? 1 : 3,
      shortage: { now: summary([run(0, overdue ? 0 : 2, TODAY, overdue ? TODAY : "2026-12-30")]), ifOrdered: null, orderArrivalOffset: null },
    });
    const ahead = decide(estimated("2026-12-31", false));
    expect(ahead.incoming).toEqual(["Còn chờ 20 cái · Chưa ghi nhận ngày giao, ước tính nhận 31/12"]);
    expect(ahead.warning?.lines[0]).toBe("Nếu đơn đang chờ về ngày 31/12 như hệ thống tạm tính, có thể thiếu hàng từ 28/12 đến 30/12. Nếu về muộn hơn, thời gian thiếu hàng có thể kéo dài.");
    expect(ahead.card).toMatchObject({ todo: "Xác nhận ngày giao của đơn PO-1." });
    const past = decide(estimated("2026-12-26", true));
    expect(past.incoming).toEqual(["Còn chờ 20 cái · Đã qua ngày nhận ước tính 26/12"]);
    // The day the walk counts (tomorrow), not the passed estimate, is the one the risk rests on.
    expect(past.warning?.lines[0]).toMatch(/^Nếu đơn đang chờ về ngày 29\/12 như hệ thống tạm tính/);
    expect(JSON.stringify(past)).not.toMatch(/Quá ngày giao|xác nhận lại/i);
  });

  it("an order due after the stock runs out, on its own day: the shortage before it, no assumption", () => {
    const live = supply({
      state: "ORDER_LATE", onOrder: 20, suggestion: null, incoming: [po({ arrivalDate: "2027-01-03" })], stockoutInDays: 3, stockoutDate: "2026-12-31",
      restockInDays: 6, restockSource: "OPEN_PO", gapDays: 3,
      shortage: { now: summary([run(3, 5, "2026-12-31", "2027-01-02")]), ifOrdered: null, orderArrivalOffset: null },
    });
    const decision = decide(live);
    expect(decision.incoming).toEqual(["Còn chờ 20 cái · Dự kiến nhận 03/01"]);
    expect(decision.warning).toEqual({ title: "Có nguy cơ thiếu hàng", lines: ["Dự kiến thiếu hàng từ 31/12 đến 02/01, trước khi nhận 20 cái vào ngày 03/01."] });
    expect(decision.card).toMatchObject({ todo: "Liên hệ nhà cung cấp để kiểm tra khả năng giao sớm đơn PO-1." });
    // Another supplier carries it: buying elsewhere stays an option.
    expect(decide(supply({ ...live, supplierCount: 2 })).card).toMatchObject({ todo: "Liên hệ nhà cung cấp để kiểm tra khả năng giao sớm đơn PO-1. Nếu không thể, có thể chọn nhà cung cấp khác ở trang Nhập hàng." });
  });

  it("several orders: the step is about the delivery the shortage runs up to, never simply the first order", () => {
    // PO-A lands 01/01, before the shortage (05/01–08/01); PO-B lands 09/01 and would end it if it came sooner.
    const two = supply({
      state: "ORDER_LATE", onOrder: 26, suggestion: null, gapDays: 4, restockSource: "OPEN_PO",
      incoming: [po({ poId: "po-a", poCode: "PO-A", qty: 6, arrivalDate: "2027-01-01" }), po({ poId: "po-b", poCode: "PO-B", qty: 20, arrivalDate: "2027-01-09" })],
      shortage: { now: summary([run(5, 8, "2027-01-05", "2027-01-08"), run(19, 27, "2027-01-19", "2027-01-27")]), ifOrdered: null, orderArrivalOffset: null },
    });
    const decision = decide(two);
    expect(decision.warning?.lines).toEqual(["Dự kiến thiếu hàng từ 05/01 đến 08/01, trước khi nhận 20 cái vào ngày 09/01.", "Nếu không đặt thêm, có thể thiếu hàng tiếp từ 19/01."]);
    expect(decision.card).toMatchObject({ todo: "Liên hệ nhà cung cấp để kiểm tra khả năng giao sớm đơn PO-B." });
    expect(supplyActions(two, "v")).toEqual([{ label: "Xem đơn PO-B", to: "/purchases/po-b" }]);
    expect(cardTodo(two)).toBe("Liên hệ nhà cung cấp để đơn PO-B giao sớm hơn");
    // Two orders landing that day: neither is named on its own.
    const same = supply({ ...two, incoming: [...two.incoming, po({ poId: "po-c", poCode: "PO-C", qty: 4, arrivalDate: "2027-01-09" })] });
    expect(decide(same).card).toMatchObject({ todo: "Liên hệ nhà cung cấp để kiểm tra khả năng giao sớm các đơn dự kiến về ngày 09/01." });
    expect(decide(same).warning?.lines[0]).toBe("Dự kiến thiếu hàng từ 05/01 đến 08/01, trước khi nhận 24 cái vào ngày 09/01.");
    expect(supplyActions(same, "v")).toEqual([]);
  });

  it("Tab 1 review: with several orders the assumed one is named; an overdue order is its own task, not the cause of a shortage up to another delivery", () => {
    // PO-A overdue (counted from tomorrow, 29/12); PO-B lands 09/01; the shortage 05/01–08/01 runs up to PO-B.
    const base = {
      state: "ORDER_LATE" as const, onOrder: 26, suggestion: null, gapDays: 4, restockSource: "OPEN_PO" as const, hasOverdueOrder: true,
      shortage: { now: summary([run(8, 11, "2027-01-05", "2027-01-08")]), ifOrdered: null, orderArrivalOffset: null },
    };
    const late = supply({ ...base, restockInDays: 12, incoming: [po({ poId: "po-a", poCode: "PO-A", qty: 6, arrivalDate: "2026-12-20", overdue: true }), po({ poId: "po-b", poCode: "PO-B", qty: 20, arrivalDate: "2027-01-09" })] });
    expect(decide(late).card).toMatchObject({ todo: "Xác nhận lại ngày giao của đơn PO-A (đã quá ngày giao). Liên hệ nhà cung cấp để kiểm tra khả năng giao sớm đơn PO-B." });
    // The overdue order being the one the shortage runs up to: one step, as before.
    const only = supply({ ...base, restockInDays: 1, shortage: { now: summary([run(0, 0, "2026-12-28", "2026-12-28")]), ifOrdered: null, orderArrivalOffset: null },
      incoming: [po({ poId: "po-a", poCode: "PO-A", qty: 6, arrivalDate: "2026-12-20", overdue: true }), po({ poId: "po-b", poCode: "PO-B", qty: 20, arrivalDate: "2027-01-09" })] });
    expect(decide(only).card).toMatchObject({ todo: "Xác nhận lại ngày giao của đơn PO-A." });
    // Assumed to land tomorrow, beside another order: named, never "the order waiting".
    expect(decide(only).warning?.lines[0]).toBe("Nếu đơn PO-A về ngày 29/12 như hệ thống tạm tính, có thể thiếu hàng trong ngày 28/12. Nếu về muộn hơn, thời gian thiếu hàng có thể kéo dài.");
  });

  it("an order due today is counted from tomorrow: the opening gives both days, as the list of orders does", () => {
    const today = supply({ state: "ORDER_PARTIAL", onOrder: 20, restockSource: "OPEN_PO", restockInDays: 1, incoming: [po({ qty: 20, arrivalDate: "2026-12-28" })] });
    expect(decide(today).incoming).toEqual(["Còn chờ 20 cái · Ngày giao ghi nhận 28/12 · Ngày tạm dùng để tính 29/12"]);
    expect(decide(supply({ ...today, incoming: [po({ qty: 20, arrivalDate: "2026-12-31" })] })).incoming).toEqual(["Còn chờ 20 cái · Dự kiến nhận 31/12"]);
  });

  it("a shortage up to the last projected day is never said to end there, nor to last until goods land past it", () => {
    const far = supply({
      state: "ORDER_LATE", onOrder: 30, suggestion: null, gapDays: 15, restockSource: "OPEN_PO",
      incoming: [po({ qty: 30, arrivalDate: "2027-02-04" })],
      shortage: { now: { ...summary([run(20, 27, "2027-01-20", "2027-01-27")]), beyondHorizon: true }, ifOrdered: null, orderArrivalOffset: null },
    });
    expect(decide(far).warning?.lines).toEqual(["Dự kiến thiếu hàng từ 20/01 đến hết kỳ dự báo (27/01). Đơn đang chờ dự kiến về ngày 04/02, sau kỳ dự báo."]);
  });

  it("covered: one sentence that counts the goods on the way, no card", () => {
    const decision = decide(supply({ state: "COVERED", coveredBy: "ORDER", onOrder: 50, incoming: [po({ qty: 50, arrivalDate: "2027-01-01" })], coverDays: 12, suggestion: null, shortage: null, stockoutInDays: null }));
    expect(decision.headline).toBe("9 cái có thể bán");
    expect(decision.incoming).toEqual(["Còn chờ 50 cái · Dự kiến nhận 01/01"]);
    expect(decision.covered).toBe("Chưa cần nhập thêm hàng trong 12 ngày tới, đã tính hàng đang về.");
    expect(decision.card).toBeNull();
    expect(decision.warning).toBeNull();
    expect(decide(supply({ state: "COVERED", coveredBy: "STOCK", coverDays: null, suggestion: null })).covered).toBe("Chưa cần nhập thêm hàng trong thời gian tới.");
  });

  it("to watch: the next delivery beside it, the stock-out day once, never 'sát' and no advice to order", () => {
    const decision = decide(supply({ state: "ORDER_TIGHT", onOrder: 20, suggestion: null, incoming: [po({ arrivalDate: "2026-12-30" })], stockoutInDays: 10, stockoutDate: "2027-01-07" }));
    expect(decision.incoming).toEqual(["Còn chờ 20 cái · Dự kiến nhận 30/12"]);
    expect(decision.card).toEqual({ kind: "story", title: "Việc cần làm", story: "Theo dõi kế hoạch nhập đợt tiếp theo.", lines: ["Dự kiến hết hàng 07/01 nếu không nhập thêm (đã tính hàng đang về)."] });
    expect(JSON.stringify(decision)).not.toMatch(/sát|Nên đặt|Thời gian giao/);
    // The next delivery only estimated is not said as a sure day.
    expect(decide(supply({ state: "ORDER_TIGHT", onOrder: 20, suggestion: null, incoming: [po({ arrivalDate: "2026-12-30", estimatedArrival: true })] })).incoming)
      .toEqual(["Còn chờ 20 cái · Chưa ghi nhận ngày giao, ước tính nhận 30/12"]);
  });

  it("nothing to order without the figures: what to do, the stock-out day when the walk has it", () => {
    expect(decide(supply({ suggestion: null })).card).toEqual({
      kind: "story", title: "Đề xuất nhập hàng", story: "Nên nhập hàng, nhưng chưa đủ số liệu để gợi ý số lượng. Hãy kiểm tra số bán gần đây trước khi đặt.",
      lines: ["Dự kiến hết hàng 10/01 nếu không nhập thêm."],
    });
    expect(decide(supply({ state: "ORDER_PARTIAL", onOrder: 20, incoming: [po()], suggestion: null })).card).toMatchObject({ title: "Đề xuất nhập thêm", story: "Nên nhập thêm hàng, nhưng chưa đủ số liệu để xác định cần bổ sung bao nhiêu." });
  });
});
