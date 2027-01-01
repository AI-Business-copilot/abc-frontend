import { describe, expect, it } from "vitest";

import type { IncomingOrder, SupplyView } from "@/api/ai-insights";
import { DAY_NOTE, MISSED_BEFORE, NOT_EXPLAINED, quantityFormula } from "@/pages/ai-insights/today/quantity-formula";

// AOTHUNCO-DEN-M at Juno on 31/12 (the server's own numbers): 6,1 to sell after the order lands, 6,9 left before it,
// a reserve of 4,7, a gap of 3,9 and 10 suggested (minimum 10, multiple 5).
const real = {
  leadTimeDays: 5, reviewPeriodDays: 7, safetyStock: 4.7, safetyAuto: 4.7, safetyDemandPart: 4.7, safetyLeadTimePart: 0, safetyManualMin: 0, safetyUsedManual: false,
  safetyWindowDays: 12, serviceLevelPct: 90, baseServiceLevelPct: 90, importance: "B", leadTimeMeasured: false, leadTimeReceipts: 2,
  landsInDays: 5, stockWhenLands: 6.9, landingInPeriod: 0, lotWriteOffInPeriod: 0, demandAfterLanding: 6.1, rawNeed: 3.9, minOrderQty: 10, orderMultiple: 5,
};
// The offline cases (GIẢ LẬP): 2 a day, 5 days to deliver, a 7-day cycle; ordered 31/12, landing 05/01.
const fx = { ...real, safetyStock: 7.3, safetyAuto: 7.3, safetyDemandPart: 7.3, stockWhenLands: 7, demandAfterLanding: 14, rawNeed: 14.3, minOrderQty: 1, orderMultiple: 1 };

const supply = (calc: Record<string, unknown>, qty: number, overrides: Partial<SupplyView> = {}): SupplyView => ({
  state: "NEEDS_ORDER", coveredBy: null, severity: "HIGH", evaluatedAt: "2026-12-31T03:00:00.000Z", forecastAsOf: "2026-12-30",
  stockAvailable: 11, sellableStock: 11, sellableNow: 11, atMarkUnits: 0, onOrder: 0, hasOverdueOrder: false, incoming: [], dailyRate: 1, daysOfCover: 11,
  stockoutDate: "2027-01-13", stockoutInDays: 13, restockInDays: 5, restockSource: "LEAD_TIME", gapDays: 0,
  suggestion: {
    qty, amount: null, unitCost: null, urgency: "MEDIUM", confidence: "MEDIUM", orderByDate: "2027-01-08", stockoutDate: "2027-01-13", supplierId: "s",
    supplierName: "NCC", leadTimeDays: 5, minOrderQty: (calc.minOrderQty as number) ?? null, orderMultiple: (calc.orderMultiple as number) ?? null, calculation: calc as Record<string, number | string | boolean>,
  },
  ...overrides,
} as SupplyView);
const po = (code: string, qty: number, arrivalDate: string, extra: Partial<IncomingOrder> = {}): IncomingOrder => ({ poId: code, poCode: code, qty, arrivalDate, overdue: false, ...extra });
const TODAY = "2026-12-31";
const sumOf = (f: ReturnType<typeof quantityFormula>) => f && f.need && `${f.demand!.figure} − ${f.goods!.figure} + ${f.reserve!.figure} ${f.need.approx ? "≈" : "="} ${f.need.figure}`;

describe("Vì sao đề xuất nhập X? — công thức nhu cầu bán − hàng có để bán + dự phòng", () => {
  it("the real case: the three inputs, one sum, the minimum that takes it to the quantity; no amount added by the terms", () => {
    const f = quantityFormula(supply(real, 10), "cái", TODAY)!;
    expect(f.period).toBe("Tính cho 7 ngày sau khi nhận hàng (05/01–11/01).");
    expect(sumOf(f)).toBe("6,1 − 6,9 + 4,7 = 3,9");
    expect(f.demand).toEqual({ value: "6,1 cái", figure: "6,1", text: ["Tổng lượng dự kiến bán trong kỳ này."] });
    expect(f.goods).toEqual({ value: "6,9 cái", figure: "6,9", text: ["Lượng hàng dự kiến còn trước khi nhận đơn mới."], detail: null });
    expect(f.reserve).toMatchObject({ value: "4,7 cái", text: ["Lượng hàng giữ thêm để hạn chế thiếu hàng khi bán nhiều hơn dự kiến."], manual: false });
    expect(f.terms).toBe("Theo quy cách đặt hàng, mỗi lần đặt ít nhất 10 cái.");
    expect(f).toMatchObject({ qty: 10, missedBefore: false, day: [], planLink: true, partial: null });
    // 10 − 3,9 = 6,1 is never said, nor any split of the gap.
    expect(JSON.stringify(f)).not.toMatch(/6,1 cái.*quy cách|Bổ sung cho|Bổ sung để|Tăng theo|đủ bán|thừa|lãng phí/);
  });

  it("the layout's example (GIẢ LẬP): 6,5 − 8 + 3 = 1,5, minimum 10", () => {
    const f = quantityFormula(supply({ ...fx, demandAfterLanding: 6.5, stockWhenLands: 8, safetyStock: 3, safetyAuto: 3, safetyDemandPart: 3, rawNeed: 1.5, minOrderQty: 10 }, 10), "chai", TODAY)!;
    expect(sumOf(f)).toBe("6,5 − 8 + 3 = 1,5");
    expect(f.terms).toBe("Theo quy cách đặt hàng, mỗi lần đặt ít nhất 10 chai.");
    expect(JSON.stringify(f)).not.toMatch(/8,5/);
  });

  it("goods short of the sales: the same sum; whole units only when the quantity is above the gap", () => {
    const f = quantityFormula(supply(fx, 15), "chai", TODAY)!;
    expect(sumOf(f)).toBe("14 − 7 + 7,3 = 14,3");
    expect(f.terms).toBe("Làm tròn lên đơn vị nguyên.");
    expect(f.planLink).toBe(false);
    // The quantity is the gap: nothing said of the terms.
    expect(quantityFormula(supply({ ...fx, rawNeed: 15, safetyStock: 8 }, 15), "chai", TODAY)!.terms).toBeNull();
  });

  it("names the rule that raised the quantity, in words from the rules it has, and stays neutral when it cannot tell", () => {
    const terms = (minOrderQty: number, orderMultiple: number, qty: number) => quantityFormula(supply({ ...fx, minOrderQty, orderMultiple }, qty), "chai", TODAY)!.terms;
    expect(terms(40, 1, 40)).toBe("Theo quy cách đặt hàng, mỗi lần đặt ít nhất 40 chai.");
    expect(terms(1, 6, 18)).toBe("Theo quy cách đặt hàng, số lượng đặt theo bội số 6 chai.");
    expect(terms(25, 12, 36)).toBe("Theo quy cách đặt hàng, mỗi lần đặt ít nhất 25 chai và theo bội số 12 chai.");
    // 3,0 stored may have been 2,96 or 3,04: with a multiple of 2 either path ends on 4 by another rule; no rule is claimed.
    expect(quantityFormula(supply({ ...fx, demandAfterLanding: 5, stockWhenLands: 4, safetyStock: 2, rawNeed: 3, orderMultiple: 2 }, 4), "chai", TODAY)!.terms)
      .toBe("Theo quy cách đặt hàng và làm tròn.");
  });

  it("an owner's minimum that decides the reserve is said as the cause; its grounds and the calculated one one step further", () => {
    const manual = quantityFormula(supply({ ...fx, safetyStock: 40, safetyManualMin: 40, safetyUsedManual: true, rawNeed: 47 }, 47), "chai", TODAY)!;
    expect(manual.reserve).toMatchObject({ value: "40 chai", text: ["Theo mức dự phòng tối thiểu của mặt hàng."], manual: true });
    expect(manual.reserve!.basis!.lines).toEqual([{ label: "Mức hệ thống tự tính", value: "7,3 chai" }, { label: "Mức dự phòng tối thiểu của mặt hàng", value: "40 chai" }]);
    expect(manual.reserve!.basis!.text[0]).toBe("Hệ thống dùng mức cao hơn, nên áp dụng mức 40 chai.");
    expect(manual.reserve!.basis!.lead).toEqual(["Các số dưới đây là của mức hệ thống tự tính (7,3 chai), không phải mức 40 chai đang áp dụng."]);
    expect(manual).toMatchObject({ terms: null, planLink: true });
    const lower = quantityFormula(supply({ ...fx, safetyManualMin: 5 }, 15), "chai", TODAY)!;
    expect(lower.reserve!.basis!.text).toEqual(["Mức tự tính (7,3 chai) cao hơn mức tối thiểu của mặt hàng (5 chai), nên áp dụng mức tự tính."]);
  });

  it("a reserve of 0 is 0 with a reason only from its parts; late deliveries named only when their part is real", () => {
    const none = quantityFormula(supply({ ...fx, safetyStock: 0, safetyAuto: 0, safetyDemandPart: 0, rawNeed: 7 }, 7), "chai", TODAY)!;
    expect(sumOf(none)).toBe("14 − 7 + 0 = 7");
    expect(none.reserve).toMatchObject({ value: "0 chai", text: ["Mức dự phòng tính được bằng 0."] });
    expect(none.reserve!.basis).toMatchObject({ lead: ["Đây là các tham số dùng để tính, không phải cam kết."], target: null });
    // A part not known: no reason made up.
    expect(quantityFormula(supply({ ...fx, safetyStock: 0, safetyAuto: 0, safetyDemandPart: undefined, rawNeed: 7 }, 7), "chai", TODAY)!.reserve!.text).toEqual([]);
    const late = quantityFormula(supply({ ...fx, safetyStock: 8.9, safetyAuto: 8.9, safetyLeadTimePart: 5.1, leadTimeMeasured: true, leadTimeReceipts: 8, rawNeed: 15.9 }, 16), "chai", TODAY)!;
    expect(late.reserve!.text).toEqual(["Lượng hàng giữ thêm để hạn chế thiếu hàng khi bán nhiều hơn dự kiến hoặc giao hàng trễ."]);
    expect(late.reserve!.basis!.notes).toContain("Hai số 7,3 và 5,1 là thành phần dùng để tính dự phòng, không phải hai lượng hàng cộng trực tiếp.");
    expect(late.reserve!.basis!.facts.map((fact) => fact.label)).toContain("Thành phần dự phòng do biến động thời gian giao hàng");
  });

  it("says what the goods hold by what is in them, and gives the orders and lots one step further", () => {
    // Before the order lands: already in the stock left; named one step further, not added again.
    const before = quantityFormula(supply({ ...fx, stockWhenLands: 8, rawNeed: 13.3 }, 14, { incoming: [po("PO-1", 12, "2027-01-03")] }), "chai", TODAY)!.goods!;
    expect(before.text).toEqual(["Lượng hàng dự kiến còn trước khi nhận đơn mới, đã tính hàng từ đơn đã đặt về trước ngày đó."]);
    expect(before.detail!.lines).toEqual([{ label: "Còn trước khi nhận đơn mới", value: "8 chai", notes: ["Đơn PO-1 (12 chai) dự kiến về 03/01."] }]);
    // Within the period, landing the very day the new order lands (the server counts that day in the period).
    const within = quantityFormula(supply({ ...fx, stockWhenLands: 4, landingInPeriod: 6, rawNeed: 11.3 }, 12, { incoming: [po("PO-2", 6, "2027-01-05")] }), "chai", TODAY)!;
    expect(sumOf(within)).toBe("14 − 10 + 7,3 = 11,3");
    expect(within.goods!.text).toEqual(["Gồm hàng còn trước khi nhận đơn mới và hàng từ các đơn đã đặt về trong kỳ."]);
    expect(within.goods!.detail!.lines).toEqual([
      { label: "Còn trước khi nhận đơn mới", value: "4 chai", notes: [] },
      { label: "Cộng hàng từ đơn đã đặt về trong kỳ", value: "6 chai", notes: ["Đơn PO-2 (6 chai) dự kiến về 05/01."] },
      { label: "Hàng dự kiến có để bán", value: "10 chai", result: true },
    ]);
    // Orders read here that do not add up to what the server counted: no order named.
    const off = quantityFormula(supply({ ...fx, stockWhenLands: 4, landingInPeriod: 6, rawNeed: 11.3 }, 12, { incoming: [po("PO-3", 9, "2027-01-08")] }), "chai", TODAY)!.goods!;
    expect(JSON.stringify(off)).not.toMatch(/PO-3/);
    expect(off.text).toContain("Đã tính các đơn đang về theo ngày nhận hệ thống đang dùng.");
    // A day the system guessed: said where the figure is read, the orders one step further.
    const guess = quantityFormula(supply({ ...fx, stockWhenLands: 8, rawNeed: 13.3 }, 14, { incoming: [
      po("PO-4", 4, "2026-12-29", { overdue: true }), po("PO-5", 4, "2027-01-02", { estimatedArrival: true }),
    ] }), "chai", TODAY)!.goods!;
    expect(guess.text).toContain("Có đơn chưa có ngày giao hoặc đã quá ngày giao, hệ thống đang tạm tính ngày về.");
    expect(guess.detail!.lines[0].notes).toEqual(["Đơn PO-4 (4 chai) quá ngày giao, tạm tính về sớm nhất 01/01.", "Đơn PO-5 (4 chai) chưa có ngày giao, tạm tính về 02/01."]);
    // Lots reaching their mark in the period: taken out once, said so.
    const lots = quantityFormula(supply({ ...fx, stockWhenLands: 20, lotWriteOffInPeriod: 8, rawNeed: 9.3 }, 10), "chai", TODAY)!;
    expect(sumOf(lots)).toBe("14 − 12 + 7,3 = 9,3");
    expect(lots.goods!.text).toEqual(["Lượng hàng dự kiến có thể bán trong kỳ, không tính đơn đang đề xuất.", "Đã trừ lượng hàng dự kiến không còn được bán khi đến mốc xử lý."]);
    expect(lots.goods!.detail!.lines.slice(1)).toEqual([
      { label: "Trừ hàng không còn bán được khi đến mốc xử lý trong kỳ", value: "8 chai" }, { label: "Hàng dự kiến có để bán", value: "12 chai", result: true },
    ]);
    // Lots already at their mark: where what can be sold now comes from.
    const marked = quantityFormula(supply({ ...fx, stockWhenLands: 6, lotWriteOffInPeriod: 4, rawNeed: 19.3 }, 20, { stockAvailable: 20, sellableNow: 16, atMarkUnits: 4 }), "chai", TODAY)!.goods!;
    expect(marked.detail!.source).toEqual([
      { label: "Tồn kho chưa trừ hàng đến mốc xử lý", value: "20 chai" }, { label: "Đã đến mốc xử lý", value: "−4 chai" }, { label: "Có thể bán hiện tại", value: "16 chai" },
    ]);
  });

  it("says that sales missed before the goods land are not made up only when the plan of ordering today has such a run", () => {
    const run = { fromOffset: 2, toOffset: 4, from: "2027-01-02", to: "2027-01-04", days: 3, units: 6 };
    const short = (ifOrdered: { periods: typeof run[] } | null) => supply({ ...fx, stockWhenLands: 0, rawNeed: 21.3 }, 22, {
      shortage: { now: { periods: [run], days: 3, units: 6, beyondHorizon: false }, ifOrdered: ifOrdered && { ...ifOrdered, days: 3, units: 6, beyondHorizon: false }, orderArrivalOffset: 5 },
    });
    expect(quantityFormula(short({ periods: [run] }), "chai", TODAY)!.missedBefore).toBe(true);
    expect(MISSED_BEFORE).toBe("Lượng nhập này không tính bù số bán có thể bỏ lỡ trước ngày nhận.");
    expect(quantityFormula(short({ periods: [] }), "chai", TODAY)!.missedBefore).toBe(false);
    expect(quantityFormula(short(null), "chai", TODAY)!.missedBefore).toBe(false);
  });

  it("writes the sum only for numbers of one calculation: ≈ within their rounding, else the gap and the quantity alone", () => {
    // 0,2 off: within what four fields rounded to a decimal can miss by; no operand changed to make it add up.
    const near = quantityFormula(supply({ ...fx, rawNeed: 14.1 }, 15), "chai", TODAY)!;
    expect(sumOf(near)).toBe("14 − 7 + 7,3 ≈ 14,1");
    // 0,3 off: no sum, the gap and the quantity as the server has them.
    const off = quantityFormula(supply({ ...fx, rawNeed: 14.6 }, 40), "chai", TODAY)!;
    expect(off).toMatchObject({ demand: null, goods: null, reserve: null, need: null, terms: null, partial: { line: NOT_EXPLAINED } });
    expect(off.partial!.facts).toEqual([{ label: "Lượng cần bổ sung trước quy cách", value: "14,6 chai" }, { label: "Đề xuất nhập", value: "40 chai" }]);
    // Goods below 0 (lots out of more than there is), or a field missing (missing is not 0): no sum.
    expect(quantityFormula(supply({ ...fx, stockWhenLands: 2, lotWriteOffInPeriod: 3, rawNeed: 22.3 }, 23), "chai", TODAY)!.partial).not.toBeNull();
    expect(quantityFormula(supply({ ...fx, lotWriteOffInPeriod: undefined }, 15), "chai", TODAY)!.partial).not.toBeNull();
    expect(quantityFormula(supply({ ...fx, safetyStock: undefined }, 15), "chai", TODAY)!.partial).not.toBeNull();
    // Without the gap: only the quantity, no gap made up from it.
    expect(quantityFormula(supply({ ...fx, rawNeed: undefined }, 15), "chai", TODAY)!.partial!.facts).toEqual([{ label: "Đề xuất nhập", value: "15 chai" }]);
  });

  it("a positive figure under a tenth is 'dưới 0,1', never 0; a gap stored as 0 with a suggestion too", () => {
    const tiny = quantityFormula(supply({ ...fx, demandAfterLanding: 0.04, stockWhenLands: 0, safetyStock: 1, rawNeed: 1 }, 1), "chai", TODAY)!;
    expect(tiny.demand!.figure).toBe("dưới 0,1");
  });

  it("a gap stored as 0 with a suggestion: under a tenth, never 0, never 'no need', and the sum written with ≈", () => {
    // 7 − 7,3 + 0,3 makes 0 as shown, the true gap was above 0 (the server suggests only then): no "=" to a figure it is not.
    const zero = quantityFormula(supply({ ...fx, demandAfterLanding: 7, stockWhenLands: 7.3, safetyStock: 0.3, rawNeed: 0, minOrderQty: 10 }, 10), "chai", TODAY)!;
    expect(zero.need).toEqual({ figure: "dưới 0,1", value: "dưới 0,1 chai", approx: true });
    expect(sumOf(zero)).toBe("7 − 7,3 + 0,3 ≈ dưới 0,1");
    expect(zero.terms).toBe("Theo quy cách đặt hàng, mỗi lần đặt ít nhất 10 chai.");
    expect(JSON.stringify(zero)).not.toMatch(/chưa cần|không cần|"0 chai"/);
    // Without the numbers of one sum, the gap stays under a tenth beside the quantity.
    const bare = quantityFormula(supply({ ...fx, demandAfterLanding: 9, rawNeed: 0 }, 1), "chai", TODAY)!;
    expect(bare.partial!.facts).toEqual([{ label: "Lượng cần bổ sung trước quy cách", value: "dưới 0,1 chai" }, { label: "Đề xuất nhập", value: "1 chai" }]);
  });

  it("says another day only for a suggestion counted then; a period without its day by its days; nothing for no suggestion", () => {
    expect(quantityFormula(supply(fx, 15), "chai", "2027-01-02")!.day).toEqual(["Tính cho phương án đặt ngày 31/12.", DAY_NOTE]);
    expect(quantityFormula(supply(fx, 15, { evaluatedAt: "?" }), "chai", TODAY)!.period).toBe("Tính cho 7 ngày sau khi nhận hàng.");
    expect(quantityFormula(supply({ ...fx, reviewPeriodDays: undefined }, 15), "chai", TODAY)!.period).toBeNull();
    expect(quantityFormula(supply(fx, 0), "chai", TODAY)).toBeNull();
    expect(quantityFormula(supply(fx, 15, { suggestion: null }), "chai", TODAY)).toBeNull();
  });
});
