import { describe, expect, it } from "vitest";

import type { SupplyView } from "@/api/ai-insights";
import { lateOrderTiming, orderRounding, quantityView, reorderPointCheck } from "@/pages/ai-insights/today/quantity-breakdown";

// MIMI's T-shirt: 15 in stock, 5 days to deliver, a 7-day cycle, the supplier's minimum 10 and multiple 5.
const calculation = {
  leadTimeDays: 5, reviewPeriodDays: 7, safetyStock: 5.1, safetyAuto: 5.1, safetyLeadTimePart: 0, safetyUsedManual: false, safetyWindowDays: 12,
  serviceLevelPct: 90, baseServiceLevelPct: 90, importance: "B", unsellableLotUnits: 0, position: 15, reorderPoint: 9.6,
  landsInDays: 5, stockWhenLands: 10.6, landingInPeriod: 0, demandAfterLanding: 6.6, rawNeed: 1.1, minOrderQty: 10, orderMultiple: 5,
};
const supply = (overrides: Partial<SupplyView> = {}, calc: Record<string, unknown> = {}, suggestion: Partial<NonNullable<SupplyView["suggestion"]>> = {}): SupplyView => ({
  state: "NEEDS_ORDER", coveredBy: null, severity: "HIGH", evaluatedAt: "2026-12-26T03:00:00.000Z", forecastAsOf: "2026-12-25",
  stockAvailable: 15, sellableStock: 15, onOrder: 0, hasOverdueOrder: false, incoming: [], dailyRate: 0.9, daysOfCover: 16, stockoutDate: "2027-01-10",
  stockoutInDays: 15, restockInDays: 5, restockSource: "LEAD_TIME", gapDays: 0,
  suggestion: {
    qty: 10, amount: 950_000, unitCost: 95_000, urgency: "MEDIUM", confidence: "MEDIUM", orderByDate: "2027-01-05", stockoutDate: "2027-01-10",
    supplierId: "s", supplierName: "Xưởng may Phương Nam", leadTimeDays: 5, minOrderQty: 10, orderMultiple: 5, calculation: { ...calculation, ...calc }, ...suggestion,
  },
  ...overrides,
} as SupplyView);

// AOTHUNCO-DEN-XL at Juno on 28/12: 9 to sell, 5 days to deliver, a 7-day cycle; the server's own numbers.
const juno = {
  leadTimeDays: 5, reviewPeriodDays: 7, safetyStock: 3.8, safetyAuto: 3.8, safetyDemandPart: 3.8, safetyLeadTimePart: 0, safetyManualMin: 0, safetyUsedManual: false,
  safetyWindowDays: 12, serviceLevelPct: 90, baseServiceLevelPct: 90, importance: "B", sellableNow: 9, atMarkUnits: 0, position: 9, reorderPoint: 6.6,
  landsInDays: 5, stockWhenLands: 6.2, landingInPeriod: 0, lotWriteOffInPeriod: 0, demandAfterLanding: 4.6, target: 8.4, rawNeed: 2.3, minOrderQty: 10, orderMultiple: 5,
};
const denXl = (calc: Record<string, unknown> = {}, overrides: Partial<SupplyView> = {}) => supply({
  evaluatedAt: "2026-12-28T00:00:00.000Z", stockAvailable: 9, sellableStock: 9, sellableNow: 9, atMarkUnits: 0, ...overrides,
}, { ...juno, ...calc });

describe("Vì sao đề xuất nhập X cái?", () => {
  it("says first the gap, the quantity and the rule between them, and the day it is counted for", () => {
    const view = quantityView(denXl(), "cái", "2026-12-28")!;
    expect(view.qty).toBe(10);
    expect(view.need).toEqual({ prefix: "Khoảng", value: "2,3", unit: "cái" });
    // 2,3 → 3 → the minimum 10; the multiple 5 already fits and is said only behind its row.
    expect(view.rounding).toEqual({
      kind: "steps", reason: "Số lượng đặt tối thiểu là 10 cái.", byRules: true, changed: true,
      steps: [{ label: "Lượng cần bổ sung", value: "Khoảng 2,3 cái" }, { label: "Làm tròn lên số nguyên", value: "3 cái" }, { label: "Áp dụng số lượng tối thiểu", value: "10 cái" }],
      notes: ["Bội số đặt hàng là 5 cái; số lượng 10 cái đã phù hợp."],
    });
    expect(view.basis).toEqual(["Tính cho phương án đặt hôm nay (28/12).", "Nếu đặt vào ngày khác, số lượng có thể thay đổi."]);
    // Counted another day: that day is said, never "hôm nay".
    expect(quantityView(denXl(), "cái", "2026-12-29")!.basis[0]).toBe("Tính cho phương án đặt ngày 28/12.");
  });

  it("works the gap from the server's parts over the days after the order lands, with no schedule of rounds", () => {
    const sheet = quantityView(denXl(), "cái", "2026-12-28")!.sheet!;
    expect(sheet.period).toBe("Tính nhu cầu bán từ 02/01 đến 08/01 · 7 ngày");
    expect([sheet.demand.value, sheet.safety.value, sheet.have.value]).toEqual([4.6, 3.8, 6.2]);
    // 4,6 + 3,8 − 6,2 shows 2,2, but the server's gap is 2,3: kept, and said to be rounded.
    expect(sheet.need).toEqual({ prefix: "Khoảng", value: "2,3", unit: "cái" });
    expect(sheet.drift).toBe(true);
    expect(quantityView(denXl({ rawNeed: 2.2 }), "cái", "2026-12-28")!.sheet!.drift).toBe(false);
    expect(sheet.demand).toEqual({
      value: 4.6, facts: [{ label: "Chu kỳ đặt hàng đang dùng", value: "7 ngày" }, { label: "Đơn mới dự kiến nhận", value: "02/01" }],
      note: "Không tính nhu cầu trước khi nhận đơn mới.",
    });
    expect(sheet.have).toEqual({ value: 6.2, text: "Dự kiến còn 6,2 cái vào cuối ngày 01/01, trước khi nhận đơn mới.", rows: [], total: null, lines: [], source: [] });
    expect(JSON.stringify(sheet)).not.toMatch(/Đặt đợt|04\/01|09\/01|ngày bán hàng|8,4/);
  });

  it("puts a large minimum against a tiny gap with no judgement of its own", () => {
    // GIAYSNEA-42: 0,1 short, 10 suggested.
    const view = quantityView(denXl({ rawNeed: 0.1, demandAfterLanding: 2.5, safetyStock: 2.4, stockWhenLands: 4.8 }), "đôi", "2026-12-28")!;
    expect(view.need).toEqual({ prefix: "Khoảng", value: "0,1", unit: "đôi" });
    expect(view.rounding).toMatchObject({ kind: "steps", reason: "Số lượng đặt tối thiểu là 10 đôi." });
    expect(JSON.stringify(view)).not.toMatch(/đủ bán|dư|thừa|lãng phí/);
    // A gap the server kept positive but stored as 0.
    expect(quantityView(denXl({ rawNeed: 0 }), "cái", "2026-12-28")!.need).toEqual({ prefix: "Dưới", value: "0,1", unit: "cái" });
  });

  it("names only the rule that raised the quantity, and nothing it cannot tell from the stored gap", () => {
    expect(orderRounding(22.3, 24, 1, 12, "cái")).toMatchObject({ kind: "steps", reason: "Số lượng đặt phải là bội số của 12 cái.", byRules: true });
    expect(orderRounding(3.2, 6, 5, 3, "cái")).toMatchObject({ kind: "steps", reason: "Đặt tối thiểu 5 cái và theo bội số 3 cái." });
    expect(orderRounding(7.2, 15, 12, 5, "cái")).toMatchObject({ steps: [
      { label: "Lượng cần bổ sung", value: "Khoảng 7,2 cái" }, { label: "Làm tròn lên số nguyên", value: "8 cái" },
      { label: "Áp dụng số lượng tối thiểu", value: "12 cái" }, { label: "Làm tròn lên theo bội số đặt hàng (5 cái)", value: "15 cái" },
    ] });
    expect(orderRounding(1.1, 2, 1, 1, "cái")).toMatchObject({ kind: "steps", reason: "Số lượng được làm tròn lên đơn vị nguyên.", byRules: false, changed: true });
    expect(orderRounding(4, 4, null, null, "cái")).toMatchObject({ kind: "steps", reason: null, byRules: false, changed: false });
    // A minimum that did not raise it is said only behind the row.
    expect(orderRounding(12.4, 13, 10, 1, "cái")).toMatchObject({ reason: "Số lượng được làm tròn lên đơn vị nguyên.", notes: ["Số lượng đặt tối thiểu là 10 cái; số lượng 13 cái đã phù hợp."] });
    // 3,0 stored may have been 2,96 or 3,04: with a multiple of 2 either path ends on 4, by a different rule; only the rules are said.
    expect(orderRounding(3, 4, 1, 2, "cái")).toEqual({ kind: "rules", rules: [{ label: "Bội số đặt hàng", value: "2 cái" }] });
    // Without a multiple only 3,04 → 4 ends on 4: the path is certain.
    expect(orderRounding(3, 4, 1, 1, "cái")).toMatchObject({ kind: "steps", reason: "Số lượng được làm tròn lên đơn vị nguyên." });
    // No path ends on the quantity: the rules if any, else that it cannot be told.
    expect(orderRounding(2, 6, 5, 1, "cái")).toEqual({ kind: "rules", rules: [{ label: "Số lượng đặt tối thiểu", value: "5 cái" }] });
    expect(orderRounding(2, 4, 1, 1, "cái")).toEqual({ kind: "unknown" });
    // 2,0 stored may be 2,04: rounding up to 3 is a path of its own.
    expect(orderRounding(2, 3, 1, 1, "cái")).toMatchObject({ kind: "steps", reason: "Số lượng được làm tròn lên đơn vị nguyên." });
    expect(orderRounding(null, 10, 1, 1, "cái")).toEqual({ kind: "unknown" });
  });

  it("says what the reserve is for first, and the level and days it is worked out with one step further", () => {
    const base = quantityView(denXl(), "cái", "2026-12-28")!.sheet!.safety;
    expect(base.lines).toEqual(["Lượng này giúp cửa hàng có hàng dự trữ khi bán nhiều hơn dự kiến hoặc hàng về trễ."]);
    expect(base.basis).toEqual({
      facts: [{ label: "Mức đáp ứng mục tiêu", value: "90%" }, { label: "Thời gian tính rủi ro", value: "12 ngày", note: "Gồm 5 ngày giao hàng và 7 ngày giữa các lần đặt." }],
      // The shop's own level: nothing said about it.
      lines: ["Phần dự phòng do nhu cầu được tính với mục tiêu đáp ứng lượng bán trong khoảng 9 trên 10 trường hợp theo mô hình dự báo. Đây không phải bảo đảm cửa hàng sẽ luôn đủ hàng."],
    });
    // TONERCANBA: class A, 95% against the shop's 90%, 4 + 7 days.
    const toner = quantityView(denXl({ safetyStock: 8.8, serviceLevelPct: 95, importance: "A", leadTimeDays: 4, landsInDays: 4, safetyWindowDays: 11 }), "chai", "2026-12-28")!.sheet!.safety;
    expect(toner.lines).toEqual(["Lượng này giúp cửa hàng có hàng dự trữ khi bán nhiều hơn dự kiến hoặc hàng về trễ."]);
    expect(toner.basis?.facts[1]).toEqual({ label: "Thời gian tính rủi ro", value: "11 ngày", note: "Gồm 4 ngày giao hàng và 7 ngày giữa các lần đặt." });
    // The level said by what it means, at the product's own level.
    expect(toner.basis?.lines).toEqual([
      "Phần dự phòng do nhu cầu được tính với mục tiêu đáp ứng lượng bán trong khoảng 19 trên 20 trường hợp theo mô hình dự báo. Đây không phải bảo đảm cửa hàng sẽ luôn đủ hàng.",
      "Mặt hàng mang lại nhiều lợi nhuận nên có mức mục tiêu cao hơn mức chung của cửa hàng (90%).",
    ]);
    expect(quantityView(denXl({ serviceLevelPct: 85, importance: "C" }))!.sheet!.safety.basis?.lines.at(-1)).toBe("Mặt hàng mang lại ít lợi nhuận nên có mức mục tiêu thấp hơn mức chung của cửa hàng (90%).");
    expect(["80", "97", "99"].map((level) => quantityView(denXl({ serviceLevelPct: Number(level), baseServiceLevelPct: Number(level) }))!.sheet!.safety.basis?.lines[0].match(/khoảng (.+?) trường hợp/)?.[1])).toEqual(["4 trên 5", "97 trên 100", "99 trên 100"]);
    // A level above the shop's that the class does not account for: said as it is, with no cause.
    expect(quantityView(denXl({ serviceLevelPct: 95, baseServiceLevelPct: 92 }))!.sheet!.safety.basis?.lines.at(-1)).toBe("Mức này cao hơn mức chung của cửa hàng (92%).");
    // Late deliveries counted in it.
    expect(quantityView(denXl({ safetyLeadTimePart: 1.2 }))!.sheet!.safety.lines[1]).toBe("Mức dự phòng này có tính đến những lần giao hàng trễ trước đây.");
    // The owner's minimum decided it: the two numbers, no level or days of the model's.
    const manual = quantityView(denXl({ safetyStock: 8, safetyManualMin: 8, safetyAuto: 3.8, safetyUsedManual: true }))!.sheet!.safety;
    expect(manual).toEqual({ value: 8, lines: ["Bạn đã đặt mức dự phòng tối thiểu là 8 cái, cao hơn mức hệ thống tính là 3,8 cái."], basis: null });
    // A minimum set but below the system's: not said to have raised anything.
    expect(quantityView(denXl({ safetyManualMin: 2 }))!.sheet!.safety.lines).toEqual(["Lượng này giúp cửa hàng có hàng dự trữ khi bán nhiều hơn dự kiến hoặc hàng về trễ."]);
    expect(quantityView(denXl({ safetyStock: 0, safetyAuto: 0 }))!.sheet!.safety.lines).toEqual(["Không cộng thêm lượng dự phòng vào đề xuất này."]);
  });

  it("shows the goods there will be as a sum only when goods land or lots reach their mark in the period, never twice", () => {
    const view = quantityView(supply({
      stockAvailable: 18, sellableNow: 15, atMarkUnits: 3, sellableStock: 15, onOrder: 12,
      incoming: [{ poId: "p1", poCode: "PO-1", qty: 4, arrivalDate: "2026-12-28", overdue: false }, { poId: "p2", poCode: "PO-2", qty: 8, arrivalDate: "2027-01-02", overdue: false }],
    }, { stockWhenLands: 14.6, landingInPeriod: 8, lotWriteOffInPeriod: 2 }), "cái", "2026-12-26")!.sheet!;
    // 14,6 left before it lands (PO-1 in it) + 8 landing (PO-2) − 2 reaching their mark in the period.
    expect(view.have).toEqual({
      value: 20.6, text: null,
      rows: [{ label: "Còn trước khi nhận đơn mới", value: "14,6 cái" }, { label: "Hàng dự kiến nhận trong kỳ", value: "+8 cái" }, { label: "Hàng còn lại khi đến mốc xử lý", value: "−2 cái" }],
      total: { label: "Hàng dự kiến có để bán trong kỳ", value: "20,6 cái" },
      lines: ["Kỳ tính: 31/12–06/01. Không tính đơn đang đề xuất.", "Trong kỳ này, dự kiến còn 2 cái chưa bán hết khi đến mốc xử lý. Số này không được tính vào hàng có thể bán."],
      source: [{ label: "Tồn kho chưa trừ hàng đến mốc xử lý", value: "18 cái" }, { label: "Đã đến mốc xử lý", value: "−3 cái" }, { label: "Có thể bán hiện tại", value: "15 cái" }],
    });
  });

  it("says a guess about an overdue order and a shortage before landing only when there is one", () => {
    const overdue = quantityView(supply({ onOrder: 4, incoming: [{ poId: "p1", poCode: "PO-1", qty: 4, arrivalDate: "2026-12-20", overdue: true }] }), "cái", "2026-12-26")!.sheet!;
    expect(overdue.have.lines).toEqual(["Đơn quá ngày giao được tạm tính về sớm nhất ngày 27/12."]);
    // Orders without the supplier's day: the day worked out, named when it is one; not said for one landing after the period.
    const guess = (arrivalDate: string, poCode = "PO-2") => ({ poId: poCode, poCode, qty: 5, arrivalDate, overdue: false, estimatedArrival: true });
    const one = quantityView(supply({ onOrder: 5, incoming: [guess("2027-01-02")] }), "cái", "2026-12-26")!.sheet!;
    expect(one.have.lines).toEqual(["Đơn chưa có ngày giao được tạm tính nhận vào ngày 02/01."]);
    const two = quantityView(supply({ onOrder: 10, incoming: [guess("2026-12-28"), guess("2027-01-02", "PO-3")] }), "cái", "2026-12-26")!.sheet!;
    expect(two.have.lines).toEqual(["Ngày nhận của các đơn chưa có lịch giao là ngày hệ thống ước tính."]);
    // 26/12 + 5 days to land + 7 days of cycle: an order landing on 07/01 or later is not in what is counted.
    expect(quantityView(supply({ onOrder: 5, incoming: [guess("2027-01-07")] }), "cái", "2026-12-26")!.sheet!.have.lines).toEqual([]);
    const short = { now: { periods: [{ fromOffset: 3, toOffset: 4, from: "2026-12-29", to: "2026-12-30", days: 2, units: 1.4 }], days: 2, units: 1.4, beyondHorizon: false }, ifOrdered: null, orderArrivalOffset: 5 };
    expect(quantityView(supply({ shortage: short }, { stockWhenLands: 0 }), "cái", "2026-12-26")!.sheet!.have.lines).toEqual(["Nhu cầu không đáp ứng được trước ngày nhận không được cộng bù vào lượng nhập này."]);
    // Nothing left when it lands is not by itself a shortage before it.
    const later = { ...short, now: { ...short.now, periods: [{ ...short.now.periods[0], fromOffset: 5, toOffset: 6 }] } };
    expect(quantityView(supply({ shortage: later }, { stockWhenLands: 0 }), "cái", "2026-12-26")!.sheet!.have.lines).toEqual([]);
  });

  it("keeps the result when the sheet's numbers or the day are missing, and says nothing for no suggestion", () => {
    const bare = quantityView(supply({}, { landsInDays: undefined }), "cái", "2026-12-26")!;
    expect(bare.sheet).toBeNull();
    expect(bare.rounding).toMatchObject({ kind: "steps", reason: "Số lượng đặt tối thiểu là 10 cái." });
    // No day it was counted for: no day said, and today is not put in its place.
    const undated = quantityView(supply({ evaluatedAt: "?" }), "cái", "2026-12-26")!;
    expect(undated.basis).toEqual([]);
    expect(undated.sheet!.period).toBe("Tính nhu cầu bán trong 7 ngày sau khi nhận hàng");
    expect(undated.sheet!.demand.facts).toEqual([{ label: "Chu kỳ đặt hàng đang dùng", value: "7 ngày" }]);
    expect(quantityView(supply({}, {}, { qty: 0 }))).toBeNull();
    expect(quantityView(supply({ suggestion: null }))).toBeNull();
  });

  it("moves why now to the grounds of the timing: past the day to order, due today, or under the reorder point", () => {
    expect(lateOrderTiming(supply({ gapDays: 4 }, {}, { orderByDate: "2026-12-24" }))).toBe("Đã quá thời điểm nên đặt hàng. Dù đặt hôm nay, cửa hàng vẫn có thể thiếu hàng khoảng 4 ngày.");
    expect(lateOrderTiming(supply({ gapDays: 4 }, {}, { orderByDate: "2026-12-26" }))).toBe("Dù đặt hàng hôm nay, cửa hàng vẫn có thể thiếu hàng khoảng 4 ngày trước khi nhận hàng.");
    expect(lateOrderTiming(supply({ gapDays: 0 }, {}, { orderByDate: "2026-12-24" }))).toBeNull();
    expect(lateOrderTiming(supply())).toBeNull();
    expect(reorderPointCheck(supply())).toBeNull();
    expect(reorderPointCheck(supply({}, { position: 9.6 }))?.facts).toEqual([{ label: "Hàng hiện có và đang về", value: "9,6 cái" }, { label: "Mức cần đặt hàng", value: "9,6 cái" }]);
  });
});
