import { describe, expect, it } from "vitest";

import type { SupplyView } from "@/api/ai-insights";
import { lateOrderTiming, outOf, quantityBreakdown, reorderPointCheck, roundingOf } from "@/pages/ai-insights/today/quantity-breakdown";

const plain = (text: string) => text.replaceAll("**", "");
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

describe("Vì sao đề xuất nhập X cái?", () => {
  it("dates the days the order covers and lays out the sheet from the server's numbers", () => {
    const view = quantityBreakdown(supply())!;
    expect(plain(view.intro)).toBe("Đợt nhập này cần giúp cửa hàng đủ bán từ khi nhận hàng ngày 31/12 đến trước khi đợt hàng tiếp theo dự kiến về ngày 07/01.");
    expect(view.window).toEqual({ from: "31/12", to: "06/01", next: "07/01", days: 7, label: "Ngày 31/12–06/01 · 7 ngày bán hàng" });
    expect([view.demand, view.safety, view.total, view.have, view.need, view.suggested]).toEqual([6.6, 5.1, 6.6 + 5.1, 10.6, 1.1, 10]);
    expect(view.demandDetail.schedule.map((step) => [step.title, step.date])).toEqual([["Đặt đợt 1", "26/12"], ["Nhận đợt 1", "31/12"], ["Đặt đợt 2", "02/01"], ["Nhận đợt 2", "07/01"]]);
    // The minimum raised it; the multiple did not, and is said not to.
    expect(view.rounding).toEqual({
      headline: "Nhà cung cấp yêu cầu đặt tối thiểu 10 cái.",
      steps: [{ label: "Lượng cần bổ sung", value: "1,1 cái" }, { label: "Làm tròn lên số nguyên", value: "2 cái" }, { label: "Áp dụng số lượng tối thiểu", value: "10 cái" }],
      notes: ["Số lượng 10 cái cũng đúng bội số đặt hàng là 5 cái, nên không cần tăng thêm."],
    });
    expect(quantityBreakdown(supply({}, { landsInDays: undefined }))).toBeNull();
    // The server's total is kept; when the rounded figures above it do not add up, the sheet says so.
    expect(view.roundingDrift).toBe(false);
    const drift = quantityBreakdown(supply({}, { demandAfterLanding: 6.64, safetyStock: 5.14, target: 11.8, rawNeed: 1.2 }))!;
    expect([drift.total, drift.roundingDrift]).toEqual([11.8, true]);
  });

  it("names only the supplier's rule that raised the quantity", () => {
    expect(roundingOf(22.3, 24, 12, 12, "cái").headline).toBe("Số lượng đặt phải là bội số của 12 cái, nên đề xuất được tăng lên 24 cái.");
    expect(roundingOf(3.2, 6, 5, 3, "cái").headline).toBe("Số lượng đề xuất được điều chỉnh theo mức đặt tối thiểu và bội số đặt hàng của nhà cung cấp.");
    expect(roundingOf(1.1, 2, 1, 1, "cái")).toMatchObject({ headline: "Cần bổ sung 1,1 cái, làm tròn lên 2 cái.", notes: [] });
    expect(roundingOf(4, 4, null, null, "cái")).toEqual({ headline: "Số lượng đề xuất bằng số lượng cần bổ sung.", steps: [{ label: "Lượng cần bổ sung", value: "4 cái" }], notes: [] });
    expect(roundingOf(7.2, 15, 12, 5, "cái").steps).toEqual([
      { label: "Lượng cần bổ sung", value: "7,2 cái" }, { label: "Làm tròn lên số nguyên", value: "8 cái" },
      { label: "Áp dụng số lượng tối thiểu", value: "12 cái" }, { label: "Làm tròn lên theo bội số đặt hàng (5 cái)", value: "15 cái" },
    ]);
    // The stored gap is rounded to a decimal: when the steps cannot be worked out again, the cause is named only when certain.
    expect(roundingOf(2, 3, 1, 1, "cái")).toEqual({ headline: "Số lượng cần bổ sung khoảng 2 cái. Số lượng đề xuất nhập là 3 cái.", steps: [], notes: [] });
    expect(roundingOf(2, 6, 1, 1, "cái").headline).toBe("Cần bổ sung 2 cái, điều chỉnh lên 6 cái theo quy định đặt hàng của nhà cung cấp.");
  });

  it("says the reserve's days are not demand, and why its level differs from the shop's", () => {
    const base = quantityBreakdown(supply())!.safetyDetail;
    expect(base.windowNote).toBe("12 ngày là khoảng thời gian dùng để tính lượng dự phòng, không phải nhu cầu bán được cộng thêm vào số lượng nhập.");
    expect(base.notes).toEqual([
      "Hệ thống tính lượng dự phòng dựa trên mức biến động của nhu cầu bán và rủi ro giao hàng trễ.",
      "Hệ thống tính phần dự phòng do nhu cầu với mục tiêu đủ đáp ứng số bán trong khoảng 9 trên 10 trường hợp theo mô hình dự báo.",
      "Đây là mục tiêu tính toán, không bảo đảm cửa hàng sẽ không hết hàng trên thực tế.",
      "Mức đáp ứng mục tiêu theo mức chung của cửa hàng.",
    ]);
    expect([80, 85, 95, 97, 99].map(outOf)).toEqual(["8 trên 10", "17 trên 20", "19 trên 20", "97 trên 100", "99 trên 100"]);
    const a = quantityBreakdown(supply({}, { serviceLevelPct: 95, importance: "A", safetyLeadTimePart: 1.2 }))!.safetyDetail;
    expect(a.notes).toContain("Lượng dự phòng còn tính đến những lần nhà cung cấp giao hàng trễ trước đây.");
    expect(a.notes.at(-1)).toBe("Mặt hàng thuộc nhóm mang lại nhiều lợi nhuận nên được đặt mức đáp ứng mục tiêu cao hơn mức chung của cửa hàng.");
    expect(quantityBreakdown(supply({}, { serviceLevelPct: 85, importance: "C" }))!.safetyDetail.notes.at(-1)).toBe("Mặt hàng thuộc nhóm mang lại ít lợi nhuận hơn nên được đặt mức đáp ứng mục tiêu thấp hơn mức chung của cửa hàng.");
    // The owner's minimum: said as used, with no level of the system's own.
    const manual = quantityBreakdown(supply({}, { safetyStock: 8, safetyAuto: 5.1, safetyUsedManual: true }))!.safetyDetail;
    expect(manual.text).toBe("Áp dụng mức dự phòng bạn đã đặt là 8 cái, cao hơn mức hệ thống tính được là 5,1 cái.");
    expect(manual.notes).toEqual([]);
    expect(manual.facts.map((fact) => fact.label)).not.toContain("Mức đáp ứng mục tiêu");
  });

  it("says which goods on the way are in the stock before landing and which come in the days covered, never twice", () => {
    const view = quantityBreakdown(supply({
      stockAvailable: 18, sellableNow: 15, atMarkUnits: 3, sellableStock: 15, onOrder: 12,
      incoming: [{ poId: "p1", poCode: "PO-1", qty: 4, arrivalDate: "2026-12-28", overdue: false }, { poId: "p2", poCode: "PO-2", qty: 8, arrivalDate: "2027-01-02", overdue: false }],
    }, { stockWhenLands: 14.6, landingInPeriod: 8, lotWriteOffInPeriod: 2 }))!;
    // 14,6 left before it lands + 8 landing − 2 reaching their mark in the period; the 3 already at their mark are out before.
    expect(view.have).toBe(20.6);
    expect(view.haveDetail.facts.map((fact) => [fact.label, fact.value])).toEqual([
      ["Tồn kho chưa trừ hàng đến mốc xử lý", "18 cái"], ["Đã đến mốc xử lý", "−3 cái"], ["Có thể bán hiện tại", "15 cái"],
      ["Dự kiến còn trước khi nhận đơn mới", "14,6 cái"], ["Hàng đang về trong kỳ cần đáp ứng", "+8 cái"],
      ["Phần chưa bán hết khi đến mốc xử lý trong kỳ", "−2 cái"], ["Hàng dự kiến có để bán trong kỳ", "20,6 cái"],
    ]);
    // Nothing at its mark: one row, what can be sold now.
    expect(quantityBreakdown(supply({ stockAvailable: 15, sellableNow: 15, atMarkUnits: 0 }))!.haveDetail.facts[0]).toEqual({ label: "Có thể bán hiện tại", value: "15 cái" });
    expect(view.haveDetail.lines).toEqual([
      "Hệ thống tính lượng hàng còn lại đến hết ngày 30/12, sau khi trừ số bán dự kiến và cộng hàng dự kiến nhận trong thời gian này.",
      "Số lượng 14,6 cái đã tính cả hàng từ các đơn dự kiến nhận trước ngày 31/12.",
      "Có thêm 8 cái từ các đơn dự kiến nhận trong giai đoạn 31/12–06/01.",
      "Trong kỳ cần đáp ứng nhu cầu bán, dự kiến còn 2 cái chưa bán hết khi đến mốc xử lý. Hệ thống không tính số hàng này vào lượng hàng có thể bán trong kỳ.",
    ]);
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
