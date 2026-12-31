import { describe, expect, it } from "vitest";

import type { IncomingOrder, SupplyView } from "@/api/ai-insights";
import { DAY_NOTE, NOT_SPLIT, quantitySplit } from "@/pages/ai-insights/today/quantity-split";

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

describe("Vì sao đề xuất nhập X? — các phần của số lượng", () => {
  it("leftover goods count towards the reserve: nothing for the sales, the reserve still short, the rest from the terms", () => {
    const split = quantitySplit(supply(real, 10), "cái", TODAY)!;
    expect(split.period).toBe("Tính cho 7 ngày kể từ ngày nhận hàng (05/01–11/01).");
    expect(split.sales).toMatchObject({ value: "0 cái", sub: ["Dự kiến bán 6,1 cái; lượng hàng dự kiến có để bán là 6,9 cái."], conclusion: "Không cần bổ sung cho tổng nhu cầu bán." });
    // One line of the goods there will be, since nothing lands and no lot reaches its mark in the period.
    expect(split.sales!.lines).toEqual([{ label: "Dự kiến bán trong kỳ", value: "6,1 cái" }, { label: "Còn trước khi nhận đơn mới", value: "6,9 cái", notes: [] }]);
    expect(split.reserve).toMatchObject({ value: "3,9 cái", sub: "Cần dự phòng 4,7 cái, trong đó 0,8 cái đã được đáp ứng từ lượng hàng còn lại sau khi tính nhu cầu bán.", manual: false });
    expect(split.reserve!.lines).toEqual([
      { label: "Mức dự phòng cần giữ", value: "4,7 cái" }, { label: "Phần hàng còn lại sau khi tính nhu cầu", value: "0,8 cái" },
      { label: "Cần bổ sung để đạt mức dự phòng", value: "3,9 cái", result: true },
    ]);
    // The gap of 3,9 to 10 is the minimum, with the rounding in it; the multiple already fits.
    expect(split.terms).toMatchObject({ value: "6,1 cái", label: "Tăng theo quy cách đặt hàng", sub: "Mức đặt tối thiểu 10 cái, có tính làm tròn.", byTerms: true });
    expect(split.terms!.detail!.steps).toEqual([{ label: "Cần bổ sung trước quy cách", value: "3,9 cái" }, { label: "Áp dụng mức đặt tối thiểu 10 cái", value: "10 cái", result: true }]);
    expect(split.terms!.detail!.notes).toEqual([
      "Số lượng 10 cái đã phù hợp bội số đặt hàng 5 cái.",
      "Mức đặt tối thiểu là mức cao hơn giữa quy định của nhà cung cấp và thiết lập mặt hàng.",
      "Bội số đặt hàng tính từ quy định của nhà cung cấp và quy cách đóng gói của mặt hàng.",
    ]);
    expect(split).toMatchObject({ missedBefore: false, rounding: false, day: [DAY_NOTE], planLink: true, partial: null });
    // No "about" before a part, no "enough until", no waste.
    expect(JSON.stringify(split)).not.toMatch(/Khoảng \d|đủ bán|thừa|lãng phí|nhu cầu thực/);
  });

  it("short of the period's sales: that shortfall, then the whole reserve, and only rounding on top", () => {
    const split = quantitySplit(supply(fx, 15), "chai", TODAY)!;
    expect(split.sales).toMatchObject({ value: "7 chai", conclusion: "Cần bổ sung cho tổng nhu cầu bán: 7 chai" });
    expect(split.reserve).toMatchObject({ value: "7,3 chai", sub: "Hàng giữ thêm để hạn chế thiếu khi bán nhiều hơn dự kiến.", lines: [] });
    // One sentence of what it is for; the target and its odds only one step further, right under the level.
    expect(split.reserve!.text).toEqual(["Lượng hàng này được giữ thêm để hạn chế thiếu hàng khi bán nhiều hơn dự kiến."]);
    expect(split.reserve!.basis).toMatchObject({
      level: { label: "Mức đáp ứng mục tiêu", value: "90%" },
      target: "Phần dự phòng do nhu cầu được tính với mục tiêu đáp ứng lượng bán trong khoảng 9 trên 10 trường hợp theo mô hình. Đây là mức mục tiêu, không bảo đảm thực tế luôn đủ hàng.",
    });
    expect(split.terms).toEqual({ value: "0,7 chai", label: "Làm tròn lên đơn vị nguyên", sub: null, detail: null, byTerms: false });
    expect(split.planLink).toBe(false);
  });

  it("names the rules that raised the quantity, in the server's order, and nothing it cannot tell", () => {
    const terms = (minOrderQty: number, orderMultiple: number, qty: number) => quantitySplit(supply({ ...fx, minOrderQty, orderMultiple }, qty), "chai", TODAY)!.terms!;
    expect(terms(40, 1, 40)).toMatchObject({ value: "25,7 chai", sub: "Mức đặt tối thiểu 40 chai, có tính làm tròn." });
    expect(terms(1, 12, 24)).toMatchObject({ value: "9,7 chai", sub: "Bội số đặt hàng 12 chai, có tính làm tròn." });
    expect(terms(1, 12, 24).detail!.steps).toEqual([{ label: "Cần bổ sung trước quy cách", value: "14,3 chai" }, { label: "Làm tròn lên theo bội số 12 chai", value: "24 chai", result: true }]);
    expect(terms(30, 12, 36)).toMatchObject({ value: "21,7 chai", sub: "Tối thiểu 30 chai, bội số 12; có tính làm tròn." });
    // A minimum that is not a multiple: both steps, the minimum not dropped because the multiple raised it again.
    expect(terms(25, 12, 36).detail!.steps).toEqual([
      { label: "Cần bổ sung trước quy cách", value: "14,3 chai" }, { label: "Áp dụng mức đặt tối thiểu 25 chai", value: "25 chai", result: false },
      { label: "Làm tròn lên theo bội số 12 chai", value: "36 chai", result: true },
    ]);
    // 3,0 stored may have been 2,96 or 3,04: with a multiple of 2 either path ends on 4 by another rule; the rule is not claimed.
    const unsure = quantitySplit(supply({ ...fx, demandAfterLanding: 5, stockWhenLands: 4, safetyStock: 2, rawNeed: 3, orderMultiple: 2 }, 4), "chai", TODAY)!.terms!;
    expect(unsure).toMatchObject({ value: "1 chai", label: "Tăng theo quy cách đặt hàng", sub: "Tăng sau khi áp dụng quy cách và làm tròn.", byTerms: true });
    expect(unsure.detail!.notes).toEqual(["Chưa xác định chắc bước nào làm tăng số lượng."]);
    // Nothing added: no row.
    expect(quantitySplit(supply({ ...fx, rawNeed: 15, safetyStock: 8 }, 15), "chai", TODAY)!.terms).toBeNull();
  });

  it("an owner's minimum that decides the reserve is said as the cause; one set lower or equal is said as compared", () => {
    const manual = quantitySplit(supply({ ...fx, safetyStock: 40, safetyManualMin: 40, safetyUsedManual: true, rawNeed: 47 }, 47), "chai", TODAY)!;
    expect(manual.reserve).toMatchObject({ value: "40 chai", sub: "Theo mức dự phòng tối thiểu của mặt hàng: 40 chai.", manual: true });
    expect(manual.reserve!.lines).toEqual([{ label: "Mức hệ thống tự tính", value: "7,3 chai" }, { label: "Mức dự phòng tối thiểu của mặt hàng", value: "40 chai" }]);
    expect(manual.reserve!.text.slice(0, 3)).toEqual([
      "Hệ thống dùng mức cao hơn, nên áp dụng mức 40 chai.", "Mức tối thiểu lấy từ “Tồn tối thiểu muốn giữ” trong thiết lập sản phẩm.",
      "Mức dự phòng này cũng được dùng để xác định thời điểm cần đặt hàng.",
    ]);
    // The service level is of the calculated reserve, not of the 40 in use: not said for it.
    expect(manual.reserve!.text.join(" ")).not.toMatch(/trên 10/);
    expect(manual.reserve!.basis!.lead).toEqual(["Các số dưới đây là của mức hệ thống tự tính (7,3 chai), không phải mức 40 chai đang áp dụng."]);
    expect(manual).toMatchObject({ terms: null, planLink: true });
    // Goods left over cover part of the owner's minimum too.
    const part = quantitySplit(supply({ ...fx, stockWhenLands: 20, safetyStock: 40, safetyManualMin: 40, safetyUsedManual: true, rawNeed: 34 }, 34), "chai", TODAY)!;
    expect(part.reserve!.sub).toBe("Theo mức dự phòng tối thiểu của mặt hàng: 40 chai, trong đó 6 chai đã được đáp ứng từ lượng hàng còn lại sau khi tính nhu cầu bán.");
    expect(part.reserve!.value).toBe("34 chai");
    expect(JSON.stringify(manual)).not.toMatch(/giảm|hạ mức/);

    const lower = quantitySplit(supply({ ...fx, safetyManualMin: 5 }, 15), "chai", TODAY)!;
    expect(lower.reserve!.text).toContain("Mức tự tính (7,3 chai) cao hơn mức tối thiểu của mặt hàng (5 chai), nên áp dụng mức tự tính.");
    const equal = quantitySplit(supply({ ...fx, safetyManualMin: 7.3 }, 15), "chai", TODAY)!;
    expect(equal.reserve!.text).toContain("Mức tự tính và mức tối thiểu của mặt hàng bằng nhau (7,3 chai).");
  });

  it("a reserve of nothing is a row of 0 with no target; one covered by the goods left over says so", () => {
    const none = quantitySplit(supply({ ...fx, safetyStock: 0, safetyAuto: 0, safetyDemandPart: 0, rawNeed: 7 }, 7), "chai", TODAY)!;
    expect(none.reserve).toMatchObject({ value: "0 chai", sub: "Không cộng thêm lượng dự phòng trong phép tính này.", text: ["Mức dự phòng tính được bằng 0."] });
    expect(none.reserve!.basis!.lead).toEqual(["Đây là các tham số dùng để tính, không phải cam kết."]);
    expect(none.reserve!.basis!.target).toBeNull();
    // The delivery part was not worked out (too few receipts): only the demand part is said to be 0.
    expect(none.reserve!.basis!.lines).toContain("Phần biến động nhu cầu tính được bằng 0.");
    const both = quantitySplit(supply({ ...fx, safetyStock: 0, safetyAuto: 0, safetyDemandPart: 0, leadTimeMeasured: true, leadTimeReceipts: 6, rawNeed: 7 }, 7), "chai", TODAY)!;
    expect(both.reserve!.basis!.lines).toContain("Các thành phần dùng để tính đều bằng 0.");
    expect(none.terms).toBeNull();
    // A reserve within the precision of the fields, covered by the goods left over: no gap left for it.
    const covered = quantitySplit(supply({ ...fx, safetyStock: 0.1, rawNeed: 7 }, 7), "chai", TODAY)!;
    expect(covered.reserve).toMatchObject({ value: "0 chai", sub: "Đã đủ lượng dự phòng theo phép tính của kỳ này." });
    expect(covered.rounding).toBe(true);
  });

  it("gives the reserve's parts one step further, each only from a field it has, never added up", () => {
    const late = quantitySplit(supply({ ...fx, safetyStock: 8.9, safetyAuto: 8.9, safetyLeadTimePart: 5.1, leadTimeMeasured: true, leadTimeSpreadDays: 2, leadTimeReceipts: 8, rawNeed: 15.9 }, 16), "chai", TODAY)!;
    expect(late.reserve!.sub).toBe("Dự phòng cho nhu cầu biến động và giao hàng chậm.");
    expect(late.reserve!.text).toEqual(["Lượng hàng này được giữ thêm để hạn chế thiếu hàng khi bán nhiều hơn dự kiến hoặc hàng về trễ."]);
    expect(late.reserve!.basis!.level).toEqual({ label: "Mức đáp ứng mục tiêu", value: "90%" });
    expect(late.reserve!.basis!.facts).toEqual([
      { label: "Khoảng thời gian tính dự phòng", value: "12 ngày", note: "5 ngày giao hàng + 7 ngày giữa các lần đặt" },
      { label: "Thành phần dự phòng do biến động nhu cầu", value: "7,3 chai" },
      { label: "Thành phần dự phòng do biến động thời gian giao hàng", value: "5,1 chai", note: "Tính từ 8 lần nhận hàng" },
      { label: "Mức dự phòng hệ thống tính", value: "8,9 chai" },
    ]);
    expect(late.reserve!.basis!.lines).toContain("Hai số 7,3 và 5,1 là thành phần dùng để tính dự phòng, không phải hai lượng hàng cộng trực tiếp.");
    // Too few receipts to measure the deliveries: said, and no part for them.
    const few = quantitySplit(supply(fx, 15), "chai", TODAY)!.reserve!.basis!;
    expect(few.facts.map((fact) => fact.label)).not.toContain("Thành phần dự phòng do biến động thời gian giao hàng");
    expect(few.lines).toContain("Chưa đủ dữ liệu nhận hàng để tính phần biến động thời gian giao.");
    // Not known how many: nothing said about it.
    expect(quantitySplit(supply({ ...fx, leadTimeReceipts: undefined }, 15), "chai", TODAY)!.reserve!.basis!.lines.join(" ")).not.toMatch(/Chưa đủ dữ liệu nhận hàng/);
    // A product ranked high on profit aims higher than the shop.
    const a = quantitySplit(supply({ ...fx, serviceLevelPct: 95, importance: "A", safetyStock: 9.8, safetyAuto: 9.8, safetyDemandPart: 9.8, rawNeed: 16.8 }, 17), "chai", TODAY)!.reserve!;
    expect(a.basis!.target).toMatch(/19 trên 20/);
    expect(a.basis!.lines).toContain("Mặt hàng mang lại nhiều lợi nhuận nên có mức mục tiêu cao hơn mức chung của cửa hàng (90%).");
  });

  it("names the orders the server counted before and within the period, by its own day rule, only when they add up", () => {
    // Before the order lands: already in the stock left; named, not added again.
    const before = quantitySplit(supply({ ...fx, stockWhenLands: 8, rawNeed: 13.3 }, 14, { incoming: [po("PO-1", 12, "2027-01-03")] }), "chai", TODAY)!.sales!;
    expect(before.lines[1]).toEqual({ label: "Còn trước khi nhận đơn mới", value: "8 chai", notes: ["Đã tính đơn PO-1 dự kiến về 03/01 (12 chai)."] });
    expect(before.sub).toEqual(["Dự kiến bán 14 chai; lượng hàng dự kiến có để bán là 8 chai (đã tính hàng đang về)."]);
    // Within the period, landing the very day the new order lands (the server counts that day in the period).
    const within = quantitySplit(supply({ ...fx, stockWhenLands: 4, landingInPeriod: 6, rawNeed: 11.3 }, 12, { incoming: [po("PO-2", 6, "2027-01-05")] }), "chai", TODAY)!.sales!;
    expect(within.lines).toEqual([
      { label: "Dự kiến bán trong kỳ", value: "14 chai" }, { label: "Hàng dự kiến có để bán", value: "10 chai" },
      { label: "Còn trước khi nhận đơn mới", value: "4 chai", level: 1, notes: [] },
      { label: "Hàng dự kiến nhận trong kỳ", value: "6 chai", level: 1, notes: ["Đơn PO-2 · 05/01"] },
    ]);
    expect(within.conclusion).toBe("Cần bổ sung cho tổng nhu cầu bán: 4 chai");
    expect(within.notes).toEqual(["Không tính đơn đang đề xuất.", "So sánh theo tổng lượng của kỳ; xem thời điểm hàng về và nguy cơ thiếu hàng ở Kế hoạch nhập hàng."]);
    // Orders read here that do not add up to what the server counted: no order named.
    const off = quantitySplit(supply({ ...fx, stockWhenLands: 4, landingInPeriod: 6, rawNeed: 11.3 }, 12, { incoming: [po("PO-3", 9, "2027-01-08")] }), "chai", TODAY)!.sales!;
    expect(JSON.stringify(off)).not.toMatch(/PO-3/);
    expect(off.notes).toContain("Đã tính các đơn đang về theo ngày nhận hệ thống đang dùng.");
    // Past its day, or without one: the day the system counts is said to be its guess.
    const guess = quantitySplit(supply({ ...fx, stockWhenLands: 8, rawNeed: 13.3 }, 14, { incoming: [
      po("PO-4", 4, "2026-12-29", { overdue: true }), po("PO-5", 4, "2027-01-02", { estimatedArrival: true }), po("PO-6", 4, "2026-12-30", { overdue: true, estimatedArrival: true }),
    ] }), "chai", TODAY)!.sales!;
    expect(guess.lines[1].notes).toEqual([
      "Đã tính đơn PO-4 (4 chai) quá ngày giao, tạm tính về sớm nhất 01/01.",
      "Đã tính đơn PO-5 (4 chai): chưa có ngày giao, hệ thống tạm tính về 02/01.",
      "Đã tính đơn PO-6 (4 chai): đã qua ngày nhận ước tính, hệ thống tạm tính về 01/01.",
    ]);
  });

  it("takes out the lots reaching their mark in the period once, and keeps those already out where they are", () => {
    const lots = quantitySplit(supply({ ...fx, stockWhenLands: 20, lotWriteOffInPeriod: 8, rawNeed: 9.3 }, 10), "chai", TODAY)!.sales!;
    expect(lots.value).toBe("2 chai");
    expect(lots.sub).toEqual(["Dự kiến bán 14 chai; lượng hàng dự kiến có để bán là 12 chai.", "Đã tính phần hàng dự kiến không còn được bán khi đến mốc xử lý."]);
    expect(lots.lines.slice(1)).toEqual([
      { label: "Hàng dự kiến có để bán", value: "12 chai" }, { label: "Còn trước khi nhận đơn mới", value: "20 chai", level: 1, notes: [] },
      { label: "Trừ lượng dự kiến không còn được bán khi đến mốc xử lý trong kỳ", value: "8 chai", level: 1 },
    ]);
    const marked = quantitySplit(supply({ ...fx, stockWhenLands: 6, lotWriteOffInPeriod: 4, rawNeed: 19.3 }, 20, { stockAvailable: 20, sellableNow: 16, atMarkUnits: 4 }), "chai", TODAY)!.sales!;
    expect(marked.value).toBe("12 chai");
    expect(marked.source).toEqual([
      { label: "Tồn kho chưa trừ hàng đến mốc xử lý", value: "20 chai" }, { label: "Đã đến mốc xử lý", value: "−4 chai" }, { label: "Có thể bán hiện tại", value: "16 chai" },
    ]);
  });

  it("says that sales missed before the goods land are not ordered again only when the plan of ordering today has such a run", () => {
    const run = { fromOffset: 2, toOffset: 4, from: "2027-01-02", to: "2027-01-04", days: 3, units: 6 };
    const short = (ifOrdered: { periods: typeof run[] } | null) => supply({ ...fx, stockWhenLands: 0, rawNeed: 21.3 }, 22, {
      shortage: { now: { periods: [run], days: 3, units: 6, beyondHorizon: false }, ifOrdered: ifOrdered && { ...ifOrdered, days: 3, units: 6, beyondHorizon: false }, orderArrivalOffset: 5 },
    });
    const missed = quantitySplit(short({ periods: [run] }), "chai", TODAY)!;
    expect(missed.missedBefore).toBe(true);
    expect(missed.sales).toMatchObject({ value: "14 chai" });
    expect(quantitySplit(short({ periods: [] }), "chai", TODAY)!.missedBefore).toBe(false);
    expect(quantitySplit(short(null), "chai", TODAY)!.missedBefore).toBe(false);
  });

  it("splits only numbers of one calculation: within the precision of the fields, else the gap and the quantity alone", () => {
    // 0,2 off: within what four fields rounded to a decimal can miss by (the reserve and the orders are exact).
    const within = quantitySplit(supply({ ...fx, rawNeed: 14.1 }, 15), "chai", TODAY)!;
    expect(within.reserve!.value).toBe("7,1 chai");
    expect(within.rounding).toBe(true);
    // Within it too, the rounding putting the part for the reserve 0,1 above the reserve: the whole reserve, the 0,1 to the sales.
    const over = quantitySplit(supply({ ...fx, rawNeed: 14.4 }, 15), "chai", TODAY)!;
    expect(over.sales!.value).toBe("7,1 chai");
    expect(over.reserve!.value).toBe("7,3 chai");
    expect(over.reserve!.sub).not.toMatch(/7,4/);
    expect(over.rounding).toBe(true);
    // Goods there will be below 0 (lots out of more than there is): not split.
    expect(quantitySplit(supply({ ...fx, stockWhenLands: 2, lotWriteOffInPeriod: 3, rawNeed: 22.3 }, 23), "chai", TODAY)!.partial).not.toBeNull();
    // 0,3 off: not one calculation.
    const off = quantitySplit(supply({ ...fx, rawNeed: 14.6 }, 40), "chai", TODAY)!;
    expect(off).toMatchObject({ sales: null, reserve: null, partial: { line: NOT_SPLIT } });
    expect(off.partial!.facts).toEqual([{ label: "Lượng cần bổ sung trước quy cách", value: "14,6 chai" }, { label: "Số đề xuất", value: "40 chai" }]);
    // Missing is not 0: an older suggestion without the lots of the period is not split.
    expect(quantitySplit(supply({ ...fx, lotWriteOffInPeriod: undefined }, 15), "chai", TODAY)!.partial).not.toBeNull();
    expect(quantitySplit(supply({ ...fx, landingInPeriod: undefined }, 15), "chai", TODAY)!.partial).not.toBeNull();
    // Without the gap: only the quantity, nothing built.
    const bare = quantitySplit(supply({ ...fx, rawNeed: undefined }, 15), "chai", TODAY)!;
    expect(bare).toMatchObject({ sales: null, reserve: null, terms: null, partial: null });
    // A part under a tenth that is really there.
    const tiny = quantitySplit(supply({ ...fx, demandAfterLanding: 7.04, safetyStock: 1, rawNeed: 1 }, 1), "chai", TODAY)!;
    expect(tiny.sales!.value).toBe("dưới 0,1 chai");
  });

  it("puts a rounding over the reserve into the sales only where a shortfall of that size can be true", () => {
    // Goods 0,1 above the sales: the shortfall of 0,1 cannot be true (R − S at least 0,05, D − H at most 0,05): not split.
    const above = quantitySplit(supply({ ...fx, demandAfterLanding: 7, stockWhenLands: 7.1, rawNeed: 7.4 }, 8), "chai", TODAY)!;
    expect(above).toMatchObject({ sales: null, reserve: null, partial: { line: NOT_SPLIT } });
    // Goods equal to the sales as read: a shortfall of 0,1 fits the rounding, said with the note.
    const even = quantitySplit(supply({ ...fx, demandAfterLanding: 7, stockWhenLands: 7, rawNeed: 7.4 }, 8), "chai", TODAY)!;
    expect(even).toMatchObject({ sales: { value: "0,1 chai" }, reserve: { value: "7,3 chai" }, rounding: true });
    // Goods clearly above the sales: no shortfall, all of the gap for the reserve.
    const clear = quantitySplit(supply({ ...fx, demandAfterLanding: 7, stockWhenLands: 9, rawNeed: 5.3 }, 6), "chai", TODAY)!;
    expect(clear.sales!.value).toBe("0 chai");
    expect(clear.reserve!.value).toBe("5,3 chai");
    // A reserve of 0 that is really 0, the gap 0,1 from rounding: to the sales, the reserve stays 0.
    const none = quantitySplit(supply({ ...fx, safetyStock: 0, safetyAuto: 0, safetyDemandPart: 0, demandAfterLanding: 7, stockWhenLands: 7, rawNeed: 0.1 }, 1), "chai", TODAY)!;
    expect(none).toMatchObject({ sales: { value: "0,1 chai" }, reserve: { value: "0 chai" } });
    // A part for the reserve a little under it is kept as read, not pushed up to it.
    const under = quantitySplit(supply({ ...fx, rawNeed: 14.2 }, 15), "chai", TODAY)!;
    expect(under).toMatchObject({ sales: { value: "7 chai" }, reserve: { value: "7,2 chai" } });
    // Beyond the precision, over or not: not split.
    expect(quantitySplit(supply({ ...fx, rawNeed: 14.6 }, 15), "chai", TODAY)!.partial).not.toBeNull();
  });

  it("says another day only for a suggestion counted then; a period without its day by its days; nothing for no suggestion", () => {
    expect(quantitySplit(supply(fx, 15), "chai", "2027-01-02")!.day).toEqual(["Tính cho phương án đặt ngày 31/12.", DAY_NOTE]);
    expect(quantitySplit(supply(fx, 15, { evaluatedAt: "?" }), "chai", TODAY)!.period).toBe("Tính cho 7 ngày kể từ ngày nhận hàng.");
    expect(quantitySplit(supply({ ...fx, reviewPeriodDays: undefined }, 15), "chai", TODAY)!.period).toBeNull();
    expect(quantitySplit(supply(fx, 0), "chai", TODAY)).toBeNull();
    expect(quantitySplit(supply(fx, 15, { suggestion: null }), "chai", TODAY)).toBeNull();
  });
});
