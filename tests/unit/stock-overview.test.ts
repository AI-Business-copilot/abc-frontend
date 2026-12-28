import { describe, expect, it } from "vitest";

import type { Insight, SupplyView } from "@/api/ai-insights";
import { actionCard, leadSourceOf, orderTermsNote, overviewFigures, overviewLines, overviewMarkLine, whyRow } from "@/pages/ai-insights/today/stock-overview";
import { markSentence } from "@/pages/ai-insights/today/stock-summary";

const supply = (overrides: Partial<SupplyView> = {}): SupplyView => ({
  state: "NEEDS_ORDER", coveredBy: null, severity: "HIGH", evaluatedAt: "2026-12-26T02:00:00.000Z", forecastAsOf: "2026-12-25",
  stockAvailable: 15, sellableStock: 15, onOrder: 0, hasOverdueOrder: false, incoming: [], dailyRate: 1, daysOfCover: 15,
  stockoutDate: "2027-01-10", stockoutInDays: 15, restockInDays: 5, restockSource: "LEAD_TIME", gapDays: 0, suggestion: null,
  ...overrides,
} as SupplyView);

const finding = (live: SupplyView | null, metrics: Record<string, unknown> = {}): Insight => ({
  id: "a", type: "STOCKOUT_RISK", severity: "MEDIUM", current: true, reasonCode: "R", suggestedAction: "REORDER",
  metrics: { stockAvailable: 15, dailyRate: 1, stockoutInDays: 15, ...metrics }, valueAtRisk: null, priorityScore: 1, hiddenUntil: null, hideId: null,
  firstDetectedAt: "2026-12-01T00:00:00Z", lastDetectedAt: "2026-12-26T00:00:00Z", variantId: "v", sku: "S", productName: "Áo", category: null,
  lotItemId: null, lotNumber: null, expirationDate: null, supply: live,
} as Insight);

const suggestion = (overrides: Record<string, unknown> = {}) => ({
  qty: 10, amount: 950000, unitCost: 95000, urgency: "MEDIUM", confidence: "MEDIUM", orderByDate: "2027-01-05", stockoutDate: "2027-01-10",
  supplierId: "s", supplierName: "Xưởng may Phương Nam", leadTimeDays: 5, minOrderQty: 10, orderMultiple: 5, calculation: { rawNeed: 1.1 }, ...overrides,
}) as unknown as NonNullable<SupplyView["suggestion"]>;

const order = { poId: "po", poCode: "PO-1", qty: 20, arrivalDate: "2027-01-03", overdue: false };

describe("the opening of a stock alert", () => {
  it("dates the stock-out by the walk, which counts the goods on the way landing before it", () => {
    expect(overviewFigures(finding(supply()))).toEqual([
      { label: "Tồn kho có thể bán", value: "15 cái", note: null },
      { label: "Dự kiến hết hàng", value: "10/01", note: "Sau 15 ngày, nếu không nhập thêm" },
    ]);
    expect(overviewFigures(finding(supply({ state: "ORDER_TIGHT", onOrder: 20, incoming: [order] })))[1]).toEqual(
      { label: "Dự kiến hết hàng", value: "10/01", note: "Sau 15 ngày, nếu không đặt thêm · Đã tính hàng đang về" },
    );
  });

  it("says out of stock, unknown, or enough with the goods on the way counted", () => {
    expect(overviewFigures(finding(supply({ stockAvailable: 0 })))[1]).toEqual({ label: "Tình trạng", value: "Đã hết hàng", note: null });
    expect(overviewFigures(finding(supply({ stockoutInDays: null }), { stockoutInDays: null, dailyRate: null }))[1]).toEqual(
      { label: "Dự kiến hết hàng", value: "Chưa xác định", note: "Chưa đủ số liệu để dự kiến ngày hết hàng" },
    );
    expect(overviewFigures(finding(supply({ state: "COVERED", coveredBy: "ORDER", onOrder: 20, incoming: [order], coverDays: 12 })))[1]).toEqual(
      { label: "Dự kiến đủ bán", value: "Trong 12 ngày tới", note: "Đã tính cả 20 cái dự kiến nhận" },
    );
  });

  it("says once that the stock is the last analysis' figure, and leads with what can be sold, the goods at their mark said under it", () => {
    expect(overviewFigures(finding(null))[0]).toEqual({ label: "Tồn kho theo lần cập nhật gần nhất", value: "15 cái", note: "Số lượng tồn kho có thể đã thay đổi." });
    // All of it can be sold: no line under the figures.
    expect(overviewFigures(finding(supply({ sellableNow: 15, atMarkUnits: 0 })))[0]).toEqual({ label: "Tồn kho có thể bán", value: "15 cái", note: null });
    expect(overviewMarkLine(finding(supply({ sellableNow: 15, atMarkUnits: 0 })))).toBeNull();
    // 3 of the 15 at their mark, and 2 of the 12 left expected to reach theirs unsold: the figure is the 12, the title stays short.
    const marked = finding(supply({ sellableNow: 12, atMarkUnits: 3, sellableStock: 10 }));
    expect(overviewFigures(marked)).toMatchObject([{ label: "Tồn kho có thể bán", value: "12 cái", note: null }, { label: "Dự kiến hết hàng" }]);
    expect(overviewMarkLine(marked)).toBe("Hiện có 3 cái không còn được bán do đã đến mốc xử lý. Trong kỳ dự báo, dự kiến có thêm 2 cái chưa bán hết khi đến mốc xử lý.");
    expect(overviewMarkLine(finding(null))).toBeNull();
    // Goods on the shelf, none of which may be sold.
    expect(overviewFigures(finding(supply({ sellableNow: 0, atMarkUnits: 15, sellableStock: 0 })))[1]).toEqual({ label: "Tình trạng", value: "Không còn hàng có thể bán", note: null });
    // The sentence on the mark: already there, still to come, or both.
    expect(markSentence(supply({ sellableNow: 12, atMarkUnits: 3, sellableStock: 12 }))).toBe("Có 3 cái đã đến mốc xử lý và không còn được bán.");
    expect(markSentence(supply({ sellableNow: 15, atMarkUnits: 0, sellableStock: 13 }))).toBe("Dự kiến còn 2 cái chưa bán hết khi đến mốc xử lý.");
    expect(markSentence(supply({ sellableNow: 12, atMarkUnits: 3, sellableStock: 10 }))).toBe("Hiện có 3 cái không còn được bán do đã đến mốc xử lý. Trong kỳ dự báo, dự kiến có thêm 2 cái chưa bán hết khi đến mốc xử lý.");
    expect(markSentence(supply({ sellableStock: 12 }))).toBeNull();
  });

  it("says where the delivery time comes from", () => {
    expect(["SUPPLIER", "HISTORY", "VARIANT", "DEFAULT"].map((source) => leadSourceOf(finding(supply({ suggestion: suggestion({ calculation: { rawNeed: 1, leadTimeSource: source } }) }))))).toEqual([
      "Theo thông tin nhà cung cấp", "Theo các lần nhập hàng trước", "Theo thông tin mặt hàng", "Theo giá trị mặc định của hệ thống",
    ]);
    expect(leadSourceOf(finding(null, { leadTimeSource: "HISTORY" }))).toBe("Theo các lần nhập hàng trước");
    expect(leadSourceOf(finding(supply()))).toBeNull();
  });

  it("flags the shortage first and tells a late order by its date", () => {
    const late = overviewLines(finding(supply({ state: "ORDER_LATE", onOrder: 20, incoming: [order], gapDays: 3 })));
    expect(late).toEqual({ warning: "Có thể thiếu hàng khoảng 3 ngày.", lines: ["Hàng đang về dự kiến nhận ngày 03/01, sau thời điểm hết hàng."] });
    expect(overviewLines(finding(supply()))).toEqual({ warning: null, lines: ["Chưa có hàng đang về."] });
    expect(overviewLines(finding(supply({ state: "ORDER_TIGHT", onOrder: 20, incoming: [order] }))).lines[1]).toBe(
      "Hàng đang về dự kiến đáp ứng nhu cầu trong thời gian gần, nhưng cửa hàng cần theo dõi kế hoạch nhập đợt tiếp theo.",
    );
  });

  it("puts the quantity, the deadline, the supplier and the cost on the action card, with the supplier's terms only when they raised it", () => {
    expect(actionCard(supply({ suggestion: suggestion() }))).toEqual({
      kind: "order", title: "Đề xuất nhập hàng", qty: "10 cái", by: "Đặt chậm nhất ngày 05/01.", supplier: "Xưởng may Phương Nam", cost: 950000,
      notes: ["Số lượng đặt tối thiểu là 10 cái."],
    });
    expect(orderTermsNote(suggestion({ qty: 15, calculation: { rawNeed: 11.2 } }))).toBe("Số lượng đặt phải là bội số của 5 cái.");
    expect(orderTermsNote(suggestion({ qty: 15, minOrderQty: 12, calculation: { rawNeed: 2 } }))).toBe("Đặt tối thiểu 12 cái và theo bội số 5 cái.");
    expect(orderTermsNote(suggestion({ qty: 2, minOrderQty: 1, orderMultiple: 1, calculation: { rawNeed: 1.1 } }))).toBeNull();
    // A cost not shown to this person is left out.
    expect(actionCard(supply({ suggestion: suggestion({ amount: null }) }))).toMatchObject({ cost: null });
    expect(actionCard(supply({ state: "ORDER_TIGHT", onOrder: 20, incoming: [order] }))).toMatchObject({ kind: "story", title: "Việc cần làm" });
    expect(actionCard(supply({ state: "ORDER_PARTIAL", onOrder: 20, incoming: [order], suggestion: suggestion() }))).toMatchObject({ qty: "Nhập thêm 10 cái" });
    // An order past its day comes first; the quantity to order besides follows it in figures, not in its place.
    const late = actionCard(supply({ state: "ORDER_LATE", onOrder: 20, incoming: [order], suggestion: suggestion() }));
    expect(late).toMatchObject({ kind: "story", title: "Việc cần làm", more: { qty: "10 cái", supplier: "Xưởng may Phương Nam", cost: 950000, notes: ["Số lượng đặt tối thiểu là 10 cái."] } });
    expect(late.kind === "story" && late.story).not.toMatch(/đặt thêm/);
    expect(actionCard(supply({ state: "ORDER_LATE", onOrder: 20, incoming: [order] }))).toMatchObject({ kind: "story", more: null });
  });

  it("asks the first row's question that fits where the product stands", () => {
    expect(["NEEDS_ORDER", "ORDER_PARTIAL", "COVERED", "ORDER_LATE", "ORDER_TIGHT"].map((state) => whyRow(supply({ state } as Partial<SupplyView>)).title)).toEqual([
      "Vì sao cần nhập hàng?", "Vì sao cần nhập thêm?", "Vì sao chưa cần nhập thêm?", "Vì sao có nguy cơ thiếu hàng?", "Vì sao cần theo dõi kế hoạch nhập hàng?",
    ]);
    expect(whyRow(supply({ state: "COVERED" })).description).toBe("Xem nhu cầu bán và lượng hàng dự kiến có");
  });
});
