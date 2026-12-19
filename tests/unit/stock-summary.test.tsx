import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ForecastDetail, ForecastFactors, Insight, SupplyView } from "@/api/ai-insights";
import { forecastReasons, learnedLines, salesOutlook, trustVerdict } from "@/pages/ai-insights/today/forecast-summary";
import { groupValue } from "@/pages/ai-insights/today/group-cards";
import { actionStory, cardTodo, forecastTrust, otherProblems, reasonLines, dong, salesPace, shortageFacts, stockStory, stockStoryParts } from "@/pages/ai-insights/today/stock-summary";
import { stockTimeline } from "@/pages/ai-insights/today/stock-timeline";
import { closeShortOrder, orderProgress, orderProgressLine, type PlanStep } from "@/pages/ai-insights/today/order-progress";
import { Spoken, SummaryBlock } from "@/pages/ai-insights/today/summary-block";

const supply = (overrides: Partial<SupplyView> = {}): SupplyView => ({
  state: "NEEDS_ORDER", coveredBy: null, severity: "HIGH", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02",
  stockAvailable: 10, sellableStock: 10, onOrder: 0, hasOverdueOrder: false, incoming: [], dailyRate: 3, daysOfCover: 3, stockoutDate: "2026-12-06",
  stockoutInDays: 3, restockInDays: 8, restockSource: "LEAD_TIME", gapDays: 5, suggestion: null, ...overrides,
});
const finding = (overrides: Partial<Insight> = {}): Insight => ({
  id: "a", type: "STOCKOUT_RISK", severity: "HIGH", current: true, reasonCode: "R", suggestedAction: "REORDER",
  metrics: { stockAvailable: 10, dailyRate: 3, stockoutInDays: 3, restockInDays: 8, restockSource: "LEAD_TIME", gapDays: 5 },
  valueAtRisk: 1_250_000, priorityScore: 90, hiddenUntil: null, hideId: null, firstDetectedAt: "2026-11-29T00:00:00Z", lastDetectedAt: "2026-11-30T00:00:00Z",
  variantId: "v1", sku: "S1", productName: "Áo thử", category: null, lotItemId: null, lotNumber: null, expirationDate: null, supply: supply(), ...overrides,
});
const suggestion = (overrides: Partial<NonNullable<SupplyView["suggestion"]>> = {}): NonNullable<SupplyView["suggestion"]> => ({
  qty: 22, amount: 440_000, unitCost: 20_000, urgency: "HIGH", confidence: "MEDIUM", orderByDate: "2026-12-05", stockoutDate: "2026-12-06",
  supplierId: "s", supplierName: "Nhà cung cấp A", leadTimeDays: 5, minOrderQty: 1, orderMultiple: 1, ...overrides,
});
const order = (overrides: Partial<SupplyView["incoming"][number]> = {}) => ({ poId: "po-1", poCode: "PO-1", qty: 10, arrivalDate: "2026-12-05", overdue: false, ...overrides });
type Details = NonNullable<ForecastDetail["forecast"]["details"]>;
const forecast = (details: Partial<Details> | null = null, inner: Partial<ForecastDetail["forecast"]> = {}, overrides: Partial<ForecastDetail> = {}): ForecastDetail => ({
  asOf: "2026-12-02", stale: false, status: "OK",
  forecast: {
    model: "LIGHTGBM_V2", dailyRate: 3, totals: { d7: 21, d14: 42, d28: 84 }, wape: null, confidence: "MEDIUM", seriesDays: 60,
    details: details ? ({ quantiles: null, drivers: [], events: [], selectionReason: "MODEL", warnings: [], ...details } as Details) : undefined,
    ...inner,
  },
  history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 2).padStart(2, "0")}`, units: 2 })), ...overrides,
});
/** What a sentence reads once its bold markers are gone. */
const plain = (text: string | null) => text?.replaceAll("**", "") ?? null;

describe("groupValue (thẻ đếm cảnh báo)", () => {
  const group = (count: number, valueAtRisk: number) => ({ count, valueAtRisk, bySeverity: {} });
  it("says a real 0 for stock alerts that can still be ordered in time, and a dash only when it is not known", () => {
    expect(groupValue("out_of_stock", group(3, 0), true)).toBe("0 đ (vẫn kịp đặt hàng)");
    expect(groupValue("out_of_stock", group(2, 950_000), true)).toBe("950.000 đ");
    expect(groupValue("out_of_stock", group(0, 0), true)).toBe("—");
    expect(groupValue("out_of_stock", group(3, 0), false)).toBe("—");
    expect(groupValue("expiry", group(1, 0), true)).toBe("—");
    expect(groupValue("out_of_stock", undefined, true)).toBe("—");
    expect(groupValue("declining", group(4, 0), true)).toBe("4 mặt hàng");
  });
});

describe("dong", () => {
  it("writes money in full, in đồng", () => {
    expect([dong(950), dong(950_000), dong(1_250_000.4), dong(2_500_000_000)]).toEqual(["950 đ", "950.000 đ", "1.250.000 đ", "2.500.000.000 đ"]);
  });
});

describe("stockStory (K1, S-1 to S-3)", () => {
  it("S1-01 + S2-01: the day it runs out, when an order placed today lands, the shortage and the sales it may cost", () => {
    expect(plain(stockStory(finding()))).toBe("Hiện còn 10 cái trong kho, dự kiến bán hết trong 3 ngày, tức vào ngày 06/12. Nếu đặt hàng hôm nay, hàng dự kiến về ngày 11/12. Cửa hàng có thể thiếu hàng khoảng 5 ngày, bỏ lỡ khoảng 1.250.000 đ doanh thu.");
    expect(stockStory(finding())).toContain("dự kiến bán hết trong **3 ngày**, tức vào ngày **06/12**");
    // K1 in the modal: the stock and the day it sells out, then whether goods come in time, as two paragraphs.
    expect(stockStoryParts(finding()).map(plain)).toEqual([
      "Hiện còn 10 cái trong kho, dự kiến bán hết trong 3 ngày, tức vào ngày 06/12.",
      "Nếu đặt hàng hôm nay, hàng dự kiến về ngày 11/12. Cửa hàng có thể thiếu hàng khoảng 5 ngày, bỏ lỡ khoảng 1.250.000 đ doanh thu.",
    ]);
  });

  it("says the product's own unit, and leaves the pace of sales to K2", () => {
    expect(plain(stockStory(finding({ unitName: "Thỏi" })))).toMatch(/^Hiện còn 10 thỏi trong kho, dự kiến bán hết trong 3 ngày/);
    expect(plain(stockStory(finding({ metrics: { ...finding().metrics, model: "MEAN_28" } })))).not.toMatch(/mỗi ngày|trung bình/);
  });

  it("S2-02, S2-09, S2-10: in time, an unknown lead time, and a shortage whose cost is not known", () => {
    expect(plain(stockStory(finding({ supply: supply({ gapDays: 0, restockInDays: 2 }) })))).toMatch(/Nếu đặt hàng hôm nay, hàng dự kiến về ngày 05\/12, vẫn kịp trước khi hết hàng\.$/);
    const noLead = finding({ metrics: { stockAvailable: 10, dailyRate: 3, stockoutInDays: 3 }, supply: supply({ restockInDays: null }) });
    expect(plain(stockStory(noLead))).toMatch(/Chưa xác định được khi nào hàng có thể về nên chưa biết có kịp trước khi hết hàng hay không\.$/);
    expect(plain(stockStory(finding({ valueAtRisk: 0 })))).toMatch(/thiếu hàng khoảng 5 ngày\. Chưa đủ số liệu để ước tính doanh thu có thể bỏ lỡ\.$/);
    // Not shown to this person (or not set): the money is simply left out, never said as 0.
    expect(plain(stockStory(finding({ valueAtRisk: null })))).toMatch(/thiếu hàng khoảng 5 ngày\.$/);
  });

  it("S2-04 to S2-08: orders that fall short, come late, are overdue, have no date or come just in time", () => {
    const partial = finding({ supply: supply({ state: "ORDER_PARTIAL", onOrder: 10, incoming: [order()] }) });
    expect(plain(stockStory(partial))).toBe("Hiện còn 10 cái trong kho, dự kiến đủ bán trong 3 ngày, tức đến ngày 06/12. Hàng đang về chưa đủ đáp ứng số bán dự kiến. Cửa hàng có thể thiếu hàng khoảng 5 ngày, bỏ lỡ khoảng 1.250.000 đ doanh thu.");
    expect(plain(stockStory(finding({ supply: supply({ state: "ORDER_PARTIAL", onOrder: 10, gapDays: 0, incoming: [order()] }) }))))
      .toMatch(/Hàng đang về vẫn đủ bán trong thời gian gần, nhưng chưa đủ cho nhu cầu dự kiến trong thời gian tiếp theo\.$/);
    const late = finding({ supply: supply({ state: "ORDER_LATE", onOrder: 40, incoming: [order({ arrivalDate: "2026-12-09" })] }) });
    expect(plain(stockStory(late))).toMatch(/Hàng dự kiến về ngày 09\/12, sau thời điểm hết hàng\. Cửa hàng có thể thiếu hàng khoảng 5 ngày/);
    const overdue = finding({ supply: supply({ state: "ORDER_LATE", onOrder: 40, hasOverdueOrder: true, incoming: [order({ overdue: true, partlyReceived: true })] }) });
    expect(plain(stockStory(overdue))).toMatch(/Đơn PO-1 đã quá ngày hẹn và chưa nhận đủ hàng, kiểm tra lại với nhà cung cấp\.$/);
    const guessed = finding({ supply: supply({ state: "ORDER_LATE", onOrder: 40, incoming: [order({ estimatedArrival: true })] }) });
    expect(plain(stockStory(guessed))).toMatch(/Chưa xác định được khi nào hàng có thể về/);
    const tight = finding({ supply: supply({ state: "ORDER_TIGHT", onOrder: 40, gapDays: 0, incoming: [order()] }) });
    expect(plain(stockStory(tight))).toMatch(/Hàng dự kiến về ngày 05\/12, sát thời điểm hết hàng\. Nếu giao trễ, cửa hàng có thể không còn hàng để bán\.$/);
  });

  it("S1-02 to S1-06 and S2-03: out today, gone, unknown stock or pace", () => {
    expect(plain(stockStory(finding({ supply: supply({ stockoutInDays: 0 }) })))).toMatch(/^Hiện còn 10 cái trong kho, dự kiến bán hết ngay hôm nay\./);
    expect(plain(stockStory(finding({ supply: supply({ stockAvailable: 0, stockoutInDays: 0 }) }))))
      .toBe("Đã hết hàng, trong khi mỗi ngày thường bán khoảng 3 cái. Nếu đặt hàng hôm nay, cửa hàng có thể phải chờ thêm 5 ngày mới có hàng bán, bỏ lỡ khoảng 1.250.000 đ doanh thu.");
    expect(plain(stockStory(finding({ metrics: {}, supply: supply({ stockAvailable: 0, dailyRate: null }) })))).toMatch(/^Đã hết hàng, nhưng chưa đủ số liệu để đánh giá ảnh hưởng đến việc bán hàng\./);
    expect(stockStory(finding({ supply: null, metrics: {} }))).toBe("Chưa xác định được số hàng còn trong kho.");
    expect(plain(stockStory(finding({ metrics: { stockAvailable: 10 }, supply: supply({ dailyRate: null, stockoutInDays: null }) })))).toMatch(/^Hiện còn 10 cái trong kho, nhưng chưa đủ số liệu để biết khi nào bán hết\./);
  });

  it("S3-01 to S3-03: covered, over the days the rule looked ahead", () => {
    expect(plain(stockStory(finding({ supply: supply({ state: "COVERED", coveredBy: "ORDER", onOrder: 40, coverDays: 12 }) }))))
      .toBe("Hàng trong kho và 40 cái đang về dự kiến đủ đáp ứng nhu cầu bán hàng trong 12 ngày tới.");
    expect(plain(stockStory(finding({ supply: supply({ state: "COVERED", coveredBy: "ORDER", onOrder: 40, stockAvailable: 0 }) }))))
      .toBe("Có 40 cái đang về, dự kiến đủ đáp ứng nhu cầu bán hàng trong thời gian tới.");
    expect(stockStory(finding({ supply: supply({ state: "COVERED", coveredBy: "STOCK", coverDays: 12 }) }))).toBe("Hàng hiện có trong kho dự kiến vẫn đủ bán trong 12 ngày tới.");
  });
});

describe("cardTodo and actionStory (K3)", () => {
  it("gives a card one line on what to do, and nothing once the stock is covered", () => {
    expect(plain(cardTodo(supply({ suggestion: suggestion() })))).toBe("Nên đặt 22 cái · chậm nhất 05/12");
    expect(plain(cardTodo(supply({ suggestion: suggestion() }), "chai"))).toBe("Nên đặt 22 chai · chậm nhất 05/12");
    expect(plain(cardTodo(supply({ suggestion: suggestion({ orderByDate: "2026-12-02" }) })))).toBe("Nên đặt 22 cái · ngay hôm nay");
    expect(cardTodo(supply())).toBe("Chưa đủ số liệu để gợi ý số lượng");
    expect(cardTodo(supply({ state: "ORDER_LATE", onOrder: 10, incoming: [order()] }))).toBe("Liên hệ nhà cung cấp để đơn PO-1 giao sớm hơn");
    expect(cardTodo(supply({ state: "ORDER_LATE", onOrder: 10, incoming: [order({ overdue: true })] }))).toBe("Xác nhận lại ngày giao đơn PO-1");
    expect(cardTodo(supply({ state: "ORDER_TIGHT", onOrder: 10, incoming: [order()] }))).toBe("Theo dõi tiến độ giao đơn PO-1");
    expect(cardTodo(supply({ state: "COVERED" }))).toBeNull();
    expect(cardTodo(null)).toBeNull();
  });

  it("A-NEEDS-01 to 04: what to order, from whom, for how much and by when; at once when it is late or gone", () => {
    expect(plain(actionStory(supply({ suggestion: suggestion() })))).toBe("Nên đặt 22 cái từ Nhà cung cấp A, chi phí dự kiến 440.000 đ. Đặt chậm nhất ngày 05/12 để hạn chế nguy cơ hết hàng.");
    expect(plain(actionStory(supply({ suggestion: suggestion({ orderByDate: "2026-12-03" }), gapDays: 4 }))))
      .toBe("Nên đặt ngay 22 cái từ Nhà cung cấp A, chi phí dự kiến 440.000 đ. Hỏi nhà cung cấp xem có thể giao sớm hơn không.");
    expect(plain(actionStory(supply({ stockAvailable: 0, suggestion: suggestion() })))).toBe("Nên đặt ngay 22 cái và ưu tiên nhà cung cấp có thể giao sớm nhất.");
    expect(actionStory(supply())).toBe("Nên nhập hàng, nhưng chưa đủ số liệu để gợi ý số lượng. Hãy kiểm tra số bán gần đây trước khi đặt.");
  });

  it("A-NOSUPPLIER, A-NOCOST, A-NOLEADTIME and A-LOWCONFIDENCE add to the action instead of replacing it", () => {
    expect(plain(actionStory(supply({ suggestion: suggestion({ supplierName: null }) })))).toBe("Nên đặt 22 cái. Đặt chậm nhất ngày 05/12. Hãy chọn nhà cung cấp có thể giao trước ngày hết hàng.");
    expect(plain(actionStory(supply({ suggestion: suggestion({ amount: 0 }) })))).toMatch(/từ Nhà cung cấp A\. Đặt chậm nhất ngày 05\/12 để hạn chế nguy cơ hết hàng\. Chưa có giá nhập để tính chi phí\.$/);
    // A cost hidden from someone who may not see purchase prices is left out, not reported as missing.
    expect(plain(actionStory(supply({ suggestion: suggestion({ amount: null }) })))).toBe("Nên đặt 22 cái từ Nhà cung cấp A. Đặt chậm nhất ngày 05/12 để hạn chế nguy cơ hết hàng.");
    expect(plain(actionStory(supply({ suggestion: suggestion({ leadTimeDays: null }) })))).toMatch(/Hãy xác nhận thời gian giao với nhà cung cấp trước khi đặt\.$/);
    expect(plain(actionStory(supply({ suggestion: suggestion() }), "cái", { lowConfidence: true }))).toMatch(/Số lượng gợi ý dựa trên dự báo còn hạn chế\. Nên kiểm tra lại nhu cầu thực tế trước khi nhập\.$/);
  });

  it("A-PARTIAL, A-LATE, A-TIGHT, A-COVERED and A-NODATA", () => {
    expect(plain(actionStory(supply({ state: "ORDER_PARTIAL", onOrder: 10, incoming: [order()], suggestion: suggestion() })))).toBe("Nên đặt thêm 22 cái từ Nhà cung cấp A, chi phí dự kiến 440.000 đ. Đặt chậm nhất ngày 05/12.");
    expect(actionStory(supply({ state: "ORDER_PARTIAL", onOrder: 10, incoming: [order()] }))).toBe("Nên nhập thêm hàng, nhưng chưa đủ số liệu để xác định cần bổ sung bao nhiêu.");
    expect(plain(actionStory(supply({ state: "ORDER_LATE", onOrder: 10, incoming: [order()] })))).toBe("Nên liên hệ nhà cung cấp để đơn PO-1 được giao sớm hơn.");
    expect(plain(actionStory(supply({ state: "ORDER_LATE", onOrder: 10, incoming: [order({ overdue: true })] })))).toBe("Nên liên hệ nhà cung cấp để xác nhận lại ngày giao của đơn PO-1.");
    // Late and short at once: both actions.
    expect(plain(actionStory(supply({ state: "ORDER_LATE", onOrder: 10, incoming: [order()], suggestion: suggestion() }))))
      .toBe("Nên liên hệ nhà cung cấp để đơn PO-1 được giao sớm hơn. Ngoài ra, nên đặt thêm 22 cái từ Nhà cung cấp A, chi phí dự kiến 440.000 đ. Đặt chậm nhất ngày 05/12.");
    expect(plain(actionStory(supply({ state: "ORDER_TIGHT", onOrder: 10, incoming: [order()] })))).toBe("Nên theo dõi tiến độ giao của đơn PO-1 để đảm bảo hàng về đúng hẹn.");
    expect(plain(actionStory(supply({ state: "COVERED", coverDays: 12 })))).toBe("Chưa cần nhập thêm hàng trong 12 ngày tới.");
    expect(actionStory(null)).toBe("Chưa đủ thông tin để gợi ý nhập hàng. Hãy kiểm tra tồn kho và các đơn nhập đang chờ nhận.");
  });
});

describe("forecastTrust and reasonLines (K2)", () => {
  it("R2: labels the pace by where it comes from, and gives the reasons it is held back", () => {
    expect(forecastTrust(forecast())).toEqual({ tone: "good", label: "Khá đáng tin", reasons: [], basis: "FORECAST" });
    expect(forecastTrust(null)).toMatchObject({ tone: "missing", label: "Chưa có dự báo" });
    expect(forecastTrust(null, {}, true)).toMatchObject({ label: "Đang kiểm tra" });
    expect(forecastTrust(forecast(null, { confidence: "LOW" }))).toMatchObject({ tone: "limited", label: "Còn hạn chế", reasons: ["Số bán gần đây tăng giảm thất thường."] });
    expect(forecastTrust(forecast(null, { confidence: null })).label).toBe("Chưa đủ căn cứ");
    expect(forecastTrust(forecast(null, {}, { history: forecast().history.slice(0, 10) })).reasons).toEqual(["Mặt hàng mới có số liệu bán của 10 ngày."]);
    const average = forecastTrust(forecast({ selectionReason: "LOW_VOLUME" }, { confidence: "LOW" }), { possibleStockoutBias: true });
    expect(average.label).toBe("Theo số bán gần đây");
    expect(average.reasons).toEqual([
      "Mặt hàng không bán đều mỗi ngày nên khó dự báo chính xác.", "Số bán gần đây tăng giảm thất thường.",
      "Mặt hàng từng hết hàng nên nhu cầu thực tế có thể cao hơn số bán ghi nhận.",
    ]);
    expect(forecastTrust(forecast(null, {}, { stale: true }))).toMatchObject({ label: "Chưa cập nhật", reasons: ["Dự báo chưa được cập nhật gần đây."] });
  });

  it("R1, R2, R3: the stock, the pace and the goods to come, each with its own status", () => {
    const lines = reasonLines(finding({ supply: supply({ onOrder: 10, incoming: [order()] }) }), forecast());
    expect(lines.map((line) => [line.icon, plain(line.text), line.trust.label])).toEqual([
      ["stock", "Hiện còn 10 cái có thể bán.", "Đã cập nhật"],
      ["rate", "Dự kiến bán trung bình 3 cái/ngày trong thời gian tới.", "Khá đáng tin"],
      ["incoming", "Có 10 cái đang về, dự kiến nhận ngày 05/12.", "Đã đặt"],
    ]);
    const incoming = (s: Partial<SupplyView>) => { const line = reasonLines(finding({ supply: supply(s) }), forecast())[2]; return [plain(line.text), line.trust.label]; };
    expect(incoming({ onOrder: 50, incoming: [order({ qty: 40, arrivalDate: "2026-12-08" }), order({ poId: "po-2" })] })).toEqual(["Có tổng cộng 50 cái đang về. Đợt gần nhất dự kiến nhận ngày 05/12.", "Đã đặt"]);
    expect(incoming({ onOrder: 10, hasOverdueOrder: true, incoming: [order({ overdue: true })] })).toEqual(["Đơn PO-1 đã quá ngày giao, chưa nhận đủ hàng.", "Quá hẹn"]);
    expect(incoming({ onOrder: 10, incoming: [order({ estimatedArrival: true })] })).toEqual(["Đã đặt 10 cái còn chờ nhận, nhưng chưa có ngày giao hàng dự kiến.", "Chưa có lịch giao"]);
    expect(incoming({})).toEqual(["Chưa có hàng đang về. Nếu đặt hôm nay, dự kiến hàng về ngày 11/12.", "Ước tính"]);
    expect(reasonLines(finding({ supply: supply({ stockAvailable: 0 }) }), forecast())[0].text).toBe("Hiện **không còn hàng** để bán.");

    const stored = reasonLines(finding({ supply: null }), null);
    expect(stored.map((line) => [plain(line.text), line.trust.label])).toEqual([
      ["Theo lần cập nhật gần nhất, còn 10 cái có thể bán.", "Có thể đã thay đổi"],
      ["Theo lần phân tích gần nhất, mỗi ngày có thể bán khoảng 3 cái.", "Chưa cập nhật"],
      ["Chưa xác định được số hàng đang về.", "Chưa có dữ liệu"],
    ]);
    expect(reasonLines(finding({ supply: null, metrics: {} }), null).map((line) => line.trust.label)).toEqual(["Chưa có dữ liệu", "Chưa có dự báo", "Chưa có dữ liệu"]);
  });
});

describe("otherProblems (K4)", () => {
  it("names one other alert, or counts several, with what each means for ordering", () => {
    expect(otherProblems(["SLOW_MOVING"])).toEqual({ lead: "Mặt hàng này có thêm cảnh báo **bán chậm**.", hints: ["Mặt hàng có dấu hiệu bán chậm. Nên cân nhắc số lượng nhập để tránh tồn hàng lâu."] });
    const many = otherProblems(["EXPIRATION_RISK", "OVERSTOCK"]);
    expect(many.lead).toBe("Mặt hàng này có thêm **2 cảnh báo**: nguy cơ hết hạn, tồn kho dư.");
    expect(many.hints).toEqual(["Một phần hàng trong kho sắp hết hạn. Nên kiểm tra số hàng này trước khi nhập thêm."]);
  });
});

describe("the forecast tab in plain words", () => {
  it("says what sold lately and what is expected against the usual sales", () => {
    expect(plain(salesOutlook(forecast()))).toMatch(/^28 ngày qua bán 56 cái \(khoảng 2 cái mỗi ngày\)\. 14 ngày tới dự kiến bán khoảng 42 cái/);
    expect(salesOutlook(null)).toBe("Chưa có số liệu dự báo cho mặt hàng này. Hệ thống cần thêm thời gian bán để dự báo.");
    expect(plain(salesOutlook(forecast(null, {}, { status: "INSUFFICIENT_HISTORY" as ForecastDetail["status"] })))).toMatch(/Chưa đủ số liệu bán để dự báo các ngày tới\.$/);
  });

  it("gives up to three reasons, the biggest first, and says when nothing special is ahead", () => {
    const detail = forecast({
      drivers: [{ key: "closure", effect: -0.05 }, { key: "promotion", effect: 0.4, maxDiscount: 0.2, daysIn14: 5 }, { key: "events", effect: 0.12 }, { key: "weekday", effect: 0.01 }],
      events: [{ id: "christmas", date: "2026-12-24", daysFromOrigin: 22 }],
      correction: { scale: 1.2, reason: "APPLIED", windows: 2, medianRatio: 1.3 },
    } as Partial<Details>);
    expect(forecastReasons(detail, "2026-12-03")).toEqual([
      "Có khuyến mãi giảm tới 20% trong 5 ngày tới nên sẽ bán nhiều hơn khoảng 40%.",
      "Mấy tuần gần đây bán nhiều hơn dự báo nên hệ thống đã chỉnh tăng khoảng 20%.",
      "Sắp tới Đêm Giáng sinh (24/12) nên sẽ bán nhiều hơn khoảng 12%.",
    ]);
    expect(forecastReasons(forecast({}))).toEqual(["Không có khuyến mãi hay dịp lễ nào đáng kể, nên dự báo theo mức bán bình thường."]);
    expect(forecastReasons(forecast({ selectionReason: "LOW_VOLUME" }))[0]).toBe("Mặt hàng bán ít nên hệ thống dự báo theo mức bán trung bình gần đây.");
    expect(forecastReasons(null)).toEqual([]);
  });

  it("gives one verdict on trust, from the weeks compared with sales or from the model's own check", () => {
    const check = { count: 3, errorPct: 12, rawErrorPct: 15, biasPct: -8, corrected: false };
    expect(trustVerdict(forecast(), check)).toEqual({ tone: "good", text: "**Khá đáng tin**. 3 tuần gần đây dự báo lệch so với thực bán khoảng **12%**, thường dự báo hơi thấp." });
    const backtest = forecast({ backtest: { count: 4, model: { wape: 0.2, bias: 0.01 } } } as Partial<Details>, { confidence: "LOW" });
    expect(trustVerdict(backtest, null)).toEqual({ tone: "limited", text: "**Còn hạn chế**. 4 tuần gần đây dự báo lệch so với thực bán khoảng **20%**. Lưu ý: Số bán gần đây tăng giảm thất thường." });
    expect(trustVerdict(forecast(), null).text).toBe("**Khá đáng tin**. Chưa có đủ tuần đã qua để so với số thực bán.");
    expect(trustVerdict(null, null)).toEqual({ tone: "missing", text: "Chưa có dự báo cho mặt hàng này nên chưa đánh giá được." });
  });

  it("tells what the system learned about the product and how many of the shop's factors it uses", () => {
    const factors = { measuredAt: "", days: 0, products: 0, factors: [], behaviour: { v1: {
      PROMOTION: { segment: "s", source: "OWN_HISTORY", reaction: "STRONG_UP", lift: 1.6, occasions: 5 },
      gift: { segment: "s", source: "CATEGORY", reaction: "UP", lift: 1.1, occasions: 2 },
      shopping_day: { segment: null, source: "NONE", reaction: null, lift: null, occasions: 0 },
    } } } as unknown as ForecastFactors;
    expect(learnedLines(factors, "v1", 2).map(plain)).toEqual([
      "Khi có khuyến mãi, mặt hàng này bán tăng mạnh (khoảng +60%).",
      "Những dịp tặng quà, các mặt hàng cùng loại bán tăng nhẹ; hệ thống tạm tính mặt hàng này giống vậy.",
      "Hệ thống đang dùng 2 điều học được từ số bán của cửa hàng bạn để chỉnh dự báo.",
    ]);
    expect(learnedLines(null, "v1", 0)).toEqual(["Hệ thống vẫn đang theo dõi số bán của cửa hàng bạn, chưa có điều gì đủ chắc để chỉnh dự báo."]);
  });
});

describe("SummaryBlock", () => {
  it("shows the plain answer and builds the detail only once its icon is pressed, each block on its own", () => {
    render(<>
      <SummaryBlock detail={<p>Chi tiết A</p>} title="Câu A"><Spoken text="Trả lời **A**" /></SummaryBlock>
      <SummaryBlock detail={<p>Chi tiết B</p>} title="Câu B"><p>Trả lời B</p></SummaryBlock>
      <SummaryBlock title="Câu C"><p>Trả lời C</p></SummaryBlock>
    </>);
    expect(screen.getByText("A").tagName).toBe("STRONG");
    expect(screen.queryByText("Chi tiết A")).not.toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "Xem chi tiết: Câu A" });
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(toggle).not.toHaveTextContent(/\S/); // an icon only
    fireEvent.click(toggle);
    expect(screen.getByText("Chi tiết A")).toBeVisible();
    expect(screen.getByRole("button", { name: "Ẩn chi tiết: Câu A" })).toHaveAttribute("aria-expanded", "true");
    expect(document.getElementById(toggle.getAttribute("aria-controls")!)).toContainElement(screen.getByText("Chi tiết A"));
    expect(screen.queryByText("Chi tiết B")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Câu C/ })).not.toBeInTheDocument();
    fireEvent.click(toggle);
    expect(screen.queryByText("Chi tiết A")).not.toBeInTheDocument();
  });
});

const run = (fromOffset: number, toOffset: number, units: number) => ({
  fromOffset, toOffset, units, days: toOffset - fromOffset + 1,
  from: `2026-12-${String(3 + fromOffset).padStart(2, "0")}`, to: `2026-12-${String(3 + toOffset).padStart(2, "0")}`,
});
const summary = (periods: ReturnType<typeof run>[], beyondHorizon = false) => ({ periods, days: periods.reduce((s, p) => s + p.days, 0), units: periods.reduce((s, p) => s + p.units, 0), beyondHorizon });

describe("the day-by-day shortage (level C)", () => {
  it("S-2 names the shortage dates from the walk when nothing is on the way", () => {
    const item = finding({ supply: supply({ shortage: { now: summary([run(3, 27, 70)], true), ifOrdered: summary([run(3, 7, 14)]), orderArrivalOffset: 8 } }) });
    expect(plain(stockStory(item))).toContain("Cửa hàng có thể thiếu hàng khoảng 5 ngày (06/12–10/12), bỏ lỡ khoảng 1.250.000 đ doanh thu.");
  });

  it("a late order that is also too small: the gap first, then the later shortage it leaves", () => {
    const item = finding({ supply: supply({
      state: "ORDER_LATE", onOrder: 5, gapDays: 2, incoming: [order({ qty: 5, arrivalDate: "2026-12-08" })],
      shortage: { now: summary([run(3, 4, 5), run(6, 27, 60)], true), ifOrdered: null, orderArrivalOffset: null },
    }) });
    const text = plain(stockStory(item))!;
    expect(text).toContain("thiếu hàng khoảng 2 ngày (06/12–07/12)");
    expect(text).toContain("Sau đó, nếu không đặt thêm, có thể tiếp tục thiếu hàng từ 09/12.");
  });

  it("a partial order that covers the near days says from when it falls short", () => {
    const item = finding({ supply: supply({
      state: "ORDER_PARTIAL", onOrder: 10, gapDays: 0, incoming: [order()],
      shortage: { now: summary([run(9, 27, 50)], true), ifOrdered: null, orderArrivalOffset: null },
    }) });
    expect(plain(stockStory(item))).toContain("nhưng nếu không đặt thêm, có thể thiếu hàng từ 12/12.");
  });

  it("the compact timeline: stock, the red gap, the later run and a verdict with dates", () => {
    const item = finding({ supply: supply({
      state: "ORDER_LATE", onOrder: 5, gapDays: 2, incoming: [order({ qty: 5 })],
      shortage: { now: summary([run(3, 4, 5), run(6, 27, 60)], true), ifOrdered: null, orderArrivalOffset: null },
    }) });
    const model = stockTimeline(item, { a: { label: "Dự kiến hết hàng: 06/12", days: 3 }, b: { label: "Ngày giao hàng dự kiến: 08/12", days: 5 }, short: true, verdict: "x" });
    expect(model.segments.map((segment) => [segment.kind, segment.from, segment.to])).toEqual([["stock", 0, 3], ["short", 3, 5], ["later", 6, 9]]);
    expect(model.verdict).toBe("Có thể thiếu hàng khoảng 2 ngày (06/12–07/12). Nếu không đặt thêm, có thể thiếu tiếp từ 09/12");
    // Older servers: the gap between the stock-out and the arrival.
    const old = stockTimeline(finding(), { a: { label: "a", days: 3 }, b: { label: "b", days: 8 }, short: true, verdict: "Có thể thiếu hàng khoảng 5 ngày" });
    expect(old.segments.find((segment) => segment.kind === "short")).toEqual({ from: 3, to: 8, kind: "short" });
    expect(old.verdict).toBe("Có thể thiếu hàng khoảng 5 ngày");
  });

  it("layer 2 lists the shortage in figures, and nothing when none is expected", () => {
    const item = finding({ supply: supply({ shortage: { now: summary([run(3, 27, 70)], true), ifOrdered: summary([run(3, 7, 14)]), orderArrivalOffset: 8 } }) });
    const result = { startDate: "2026-12-03", evaluatedAt: null, forecastAsOf: null, projection: { basis: "FORECAST" as const, stock: [7, 4, 1, 0], demand: [3, 3, 3, 3], withOrder: null, arrivals: [], stockoutOffset: 3, safetyStock: null, leadTimeDays: 8 } };
    expect(shortageFacts(item, result, (value) => `${value} đ`)).toEqual([
      { label: "Bắt đầu thiếu hàng", value: "06/12" },
      { label: "Thời gian thiếu hàng", value: "5 ngày (06/12–10/12)" },
      { label: "Số bán có thể bỏ lỡ", value: "khoảng 14 cái" },
      { label: "Doanh thu có thể bỏ lỡ", value: "1250000 đ" },
      { label: "Tồn kho dự kiến ngày 06/12", value: "0 cái (nếu không nhập thêm)" },
    ]);
    expect(shortageFacts(finding({ valueAtRisk: null, supply: supply({ shortage: { now: summary([]), ifOrdered: summary([]), orderArrivalOffset: 8 } }) }), result, String)).toEqual([]);
  });

  it("A-LATE-02: another supplier is offered only when the product has one", () => {
    const late = (supplierCount: number | null) => plain(actionStory(supply({ state: "ORDER_LATE", onOrder: 10, incoming: [order()], supplierCount })));
    expect(late(2)).toBe("Nên liên hệ nhà cung cấp để đơn PO-1 được giao sớm hơn. Nếu không thể, có thể chọn nhà cung cấp khác ở trang Nhập hàng.");
    expect(late(1)).toBe("Nên liên hệ nhà cung cấp để đơn PO-1 được giao sớm hơn.");
    expect(late(null)).toBe("Nên liên hệ nhà cung cấp để đơn PO-1 được giao sớm hơn.");
  });

  it("the pace said is the next 14 days' average from the live view, the alert's own rate for older servers", () => {
    expect(salesPace(finding({ supply: supply({ dailyRate14: 2.5 }) }))).toBe(2.5);
    expect(salesPace(finding())).toBe(3);
  });
});

describe("timeline labels sit under their own points", () => {
  it("today, the arrival and the stock-out in the order they fall, each with its date and what it means", () => {
    const model = stockTimeline(finding({ supply: null }), { a: { label: "Dự kiến hết hàng: 05/01", days: 18 }, b: { label: "Hàng về nếu đặt hôm nay: 23/12", days: 5 }, short: false, verdict: "Hàng kịp về trước khi hết" });
    expect(model.marks.map((mark) => [mark.kind, mark.at, mark.title, mark.date, mark.note, mark.row])).toEqual([
      ["now", 0, "Hôm nay", null, null, 0],
      ["arrival", 5, "Hàng về", "23/12", "nếu đặt hôm nay", 0],
      ["out", 18, "Hết hàng", "05/01", "dự kiến", 0],
    ]);
    expect(model.short).toBe(false);
  });

  it("points too close together go on separate rows", () => {
    const model = stockTimeline(finding({ supply: null }), { a: { label: "Dự kiến hết hàng: 06/12", days: 1 }, b: { label: "Ngày giao hàng dự kiến: 20/12", days: 15 }, short: true, verdict: "x" });
    expect(model.marks.map((mark) => [mark.kind, mark.row])).toEqual([["now", 0], ["out", 1], ["arrival", 0]]);
    expect(model.rows).toBe(2);
  });
});

describe("Tình hình nhập hàng", () => {
  const partial = order({ poId: "po-1", poCode: "PO-1", qty: 30, orderedQty: 50, receivedQty: 20, partlyReceived: true, arrivalDate: "2026-12-08", supplierName: "NCC A",
    receipts: [{ date: "2026-12-01", code: "PN-1", qty: 20 }] });
  const done = { poId: "po-0", poCode: "PO-0", status: "COMPLETED", orderDate: "2026-11-20", expectedDate: null, orderedQty: 40, receivedQty: 40, supplierName: "NCC A", receipts: [{ date: "2026-11-25", code: "PN-0", qty: 40 }] };

  it("says how much was ordered, received and is still to come, and what is still to order", () => {
    const view = orderProgress(supply({ state: "ORDER_PARTIAL", onOrder: 30, incoming: [partial], recentOrders: [done], suggestion: suggestion() }), "chai");
    expect(plain(view.lead)).toBe("Đã đặt 50 chai, đã nhận 20 chai, còn 30 chai đang chờ về. 14 ngày qua đã nhận xong đơn PO-0 (40 chai). Nên đặt thêm 22 chai ngoài các đơn trên.");
    expect(view.rows.map((row) => [row.poCode, row.status, row.received, row.ordered, plain(row.when)])).toEqual([
      ["PO-1", "PARTIAL", 20, 50, "Còn 30 chai dự kiến về ngày 08/12."],
      ["PO-0", "DONE", 40, 40, "Đã nhận đủ ngày 25/11."],
    ]);
    expect(orderProgressLine(supply({ incoming: [partial] }), "chai")).toBe("Nhập hàng: đã nhận 20/50 chai, còn 30 chai chờ về");
  });

  it("keeps the deliveries already ordered apart from the orders still to place, which are planned for today", () => {
    const result = {
      startDate: "2026-12-03", evaluatedAt: null, forecastAsOf: null,
      projection: {
        basis: "FORECAST" as const, stock: [7, 4, 1, 0, 0, 27, 24, 21, 18, 15, 12, 9, 6, 3, 0], demand: Array(15).fill(3),
        withOrder: { qty: 22, arrivalOffset: 2, stock: [7, 4, 23, 20, 17, 44, 41, 38, 35, 32, 29, 26, 23, 20, 17] },
        arrivals: [{ offset: 5, poCode: "PO-1", qty: 30, overdue: false }], stockoutOffset: 3, safetyStock: null, leadTimeDays: 2,
      },
    };
    const view = orderProgress(supply({ state: "ORDER_LATE", onOrder: 30, incoming: [partial], suggestion: suggestion({ orderByDate: "2026-12-03" }) }), "chai", result);
    const rows = (steps: PlanStep[]) => steps.map((step) => [step.date, step.text, step.sub, plain(step.note ?? "")]);
    expect(rows(view.receiving)).toEqual([
      ["2026-12-08", "Dự kiến nhận 30 chai", "PO-1", "Sau khi nhận hàng, dự kiến hết hàng vào ngày 17/12 nếu không nhập thêm."],
    ]);
    expect(rows(view.ordering)).toEqual([
      ["2026-12-03", "Đặt thêm 22 chai từ Nhà cung cấp A", "Nên đặt ngay hôm nay", "Nếu đặt hôm nay, dự kiến nhận hàng ngày 05/12, đủ bán đến đợt hàng tiếp theo."],
    ]);
    // An order that can still wait is planned for today all the same, with the latest day beside it.
    const early = orderProgress(supply({ suggestion: suggestion({ orderByDate: "2026-12-06" }) }), "chai", result);
    expect(early.ordering[0]).toMatchObject({ date: "2026-12-03", sub: "Nên đặt hôm nay, chậm nhất ngày 06/12." });
  });

  it("dates the next order after a partly received order, when nothing more is to be ordered now", () => {
    const result = {
      startDate: "2026-12-03", evaluatedAt: null, forecastAsOf: null,
      projection: {
        basis: "FORECAST" as const, stock: [7, 4, 1, 0, 0, 27, 24, 21, 18, 15, 12, 9, 6, 3, 0], demand: Array(15).fill(3), withOrder: null,
        arrivals: [{ offset: 5, poCode: "PO-1", qty: 30, overdue: false }], stockoutOffset: 3, safetyStock: 5, leadTimeDays: 2,
      },
    };
    const view = orderProgress(supply({ state: "ORDER_TIGHT", onOrder: 30, incoming: [partial] }), "chai", result);
    expect(view.receiving.map((step) => step.text)).toEqual(["Dự kiến nhận 30 chai"]);
    // Under the reserve of 5 on day 13 (16/12): order one delivery time (2 days) earlier.
    expect(view.ordering.map((step) => [step.date, step.text, step.sub, plain(step.note ?? "")])).toEqual([
      ["2026-12-14", "Dự kiến đặt hàng đợt tiếp theo", "Dựa trên số lượng hàng dự kiến còn nhận từ đơn PO-1 và tồn kho hiện tại.", "Cần nhận hàng đợt sau chậm nhất ngày 16/12 để hạn chế nguy cơ tồn kho xuống dưới mức dự phòng. Lịch đặt hàng sẽ được tính lại khi nhận hàng."],
    ]);
  });

  it("with nothing ordered says so, and an overdue order asks to check with the supplier", () => {
    expect(plain(orderProgress(supply({ suggestion: suggestion() })).lead)).toBe("Hiện chưa có hàng đang về. Nên đặt 22 cái.");
    const late = orderProgress(supply({ state: "ORDER_LATE", onOrder: 10, incoming: [order({ overdue: true })] }));
    expect(late.rows[0].status).toBe("OVERDUE");
    expect(late.receiving[0].note).toBe("Đơn nhập đã quá ngày giao dự kiến. Hệ thống tạm tính ngày nhận hàng sớm nhất là ngày mai. Nên liên hệ nhà cung cấp để xác nhận lại ngày giao.");
    expect(plain(late.lead)).toContain("Số lượng đã đặt là đủ, chỉ cần hàng về đúng hẹn.");
  });

  it("offers closing the rest short only for an overdue order that is already partly received", () => {
    const overduePartial = { ...partial, overdue: true };
    const view = orderProgress(supply({ state: "ORDER_LATE", onOrder: 30, incoming: [overduePartial, order({ poId: "po-2", poCode: "PO-2", overdue: true })] }), "chai");
    expect(view.rows.map((row) => [row.poCode, row.closeHint])).toEqual([["PO-1", true], ["PO-2", false]]);
    expect(closeShortOrder(supply({ incoming: [overduePartial] }))?.poCode).toBe("PO-1");
    expect(closeShortOrder(supply({ incoming: [partial] }))).toBeNull();
    expect(closeShortOrder(supply({ incoming: [order({ overdue: true })] }))).toBeNull();
  });
});
