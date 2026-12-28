import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ForecastDetail, ForecastFactors, Insight, SupplyView } from "@/api/ai-insights";
import { adjustView, checkMetrics, fewSalesNote, forecastFactors, forecastLimit, planText, recentLevel, metricCards, replayMetrics, replayWeeks, salesOutlook, shopTraits, technicalView, trustView, type CheckMetrics } from "@/pages/ai-insights/today/forecast-summary";
import { groupValue } from "@/pages/ai-insights/today/group-cards";
import { addDays } from "@/pages/ai-insights/charts/chart-utils";
import {
  doubtsQuantity, actionStory, cardTodo, chanceError, checkVerdict, forecastTrust, reasonLines, dong, salesPace, shortageFacts, stockStory, stockStoryParts } from "@/pages/ai-insights/today/stock-summary";
import { stockTimeline } from "@/pages/ai-insights/today/stock-timeline";
import { afterLanding, closeShortOrder, orderProgress, orderProgressLine, orderStatus, receiptTotal } from "@/pages/ai-insights/today/order-progress";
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
/** A forecast checked on the six weeks the check runs on, each 5% above 10 sold: nothing to point out. */
const sixWeeks = Array.from({ length: 6 }, (_, n) => ({ asOf: `2026-11-${String(25 - 7 * (n % 4)).padStart(2, "0")}`, days: 7, actual: 10, model: 10.5, mean28: 10, weekday: 10, ses: 10, croston: 10 }))
  .map((week, n) => ({ ...week, asOf: new Date(Date.UTC(2026, 10, 25) - n * 7 * 86_400_000).toISOString().slice(0, 10) }));
const checked = (details: Partial<Details> = {}, inner: Partial<ForecastDetail["forecast"]> = {}, overrides: Partial<ForecastDetail> = {}) =>
  forecast({ backtest: { count: 6, weeks: sixWeeks, model: { wape: 0.05, bias: 0.05 }, mean28: { wape: 0.1, bias: 0 } } as never, ...details }, inner, overrides);
const q = (p10: number, p90: number) => ({ p05: p10, p10, p25: p10, p50: (p10 + p90) / 2, p75: p90, p90, p95: p90 });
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
    // The first sentence goes by where its days come from: the walk with the orders, without its day, or the stock ÷ the recent pace.
    const noDay = finding({ supply: supply({ state: "ORDER_PARTIAL", onOrder: 10, incoming: [order()], stockoutDate: null }) });
    expect(plain(stockStory(noDay))).toMatch(/^Hiện còn 10 cái trong kho\. Hàng có thể bán trong kho và hàng đang về dự kiến đủ bán trong 3 ngày tới\./);
    const cover = finding({ metrics: { stockAvailable: 10, dailyRate: 3, daysOfCover: 3 }, supply: supply({ stockoutInDays: null, stockoutDate: null }) });
    expect(plain(stockStory(cover))).toMatch(/^Hiện còn 10 cái trong kho\. Hàng có thể bán hiện tại ước tính đủ bán trong 3 ngày, theo mức bán gần đây\./);
    expect(plain(stockStory(cover))).not.toMatch(/06\/12/);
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
    expect(plain(stockStory(partial))).toBe("Hiện còn 10 cái trong kho. Dự kiến hết hàng ngày 06/12 nếu không đặt thêm. Đã tính hàng đang về. Hàng đang về chưa đủ đáp ứng số bán dự kiến. Cửa hàng có thể thiếu hàng khoảng 5 ngày, bỏ lỡ khoảng 1.250.000 đ doanh thu.");
    // The first sentence goes by where its days come from: the walk with the orders, without its day, or the stock ÷ the recent pace.
    const noDay = finding({ supply: supply({ state: "ORDER_PARTIAL", onOrder: 10, incoming: [order()], stockoutDate: null }) });
    expect(plain(stockStory(noDay))).toMatch(/^Hiện còn 10 cái trong kho\. Hàng có thể bán trong kho và hàng đang về dự kiến đủ bán trong 3 ngày tới\./);
    const cover = finding({ metrics: { stockAvailable: 10, dailyRate: 3, daysOfCover: 3 }, supply: supply({ stockoutInDays: null, stockoutDate: null }) });
    expect(plain(stockStory(cover))).toMatch(/^Hiện còn 10 cái trong kho\. Hàng có thể bán hiện tại ước tính đủ bán trong 3 ngày, theo mức bán gần đây\./);
    expect(plain(stockStory(cover))).not.toMatch(/06\/12/);
    expect(plain(stockStory(finding({ supply: supply({ state: "ORDER_PARTIAL", onOrder: 10, gapDays: 0, incoming: [order()] }) }))))
      .toMatch(/Hàng đang về vẫn đủ bán trong thời gian gần, nhưng chưa đủ cho nhu cầu dự kiến trong thời gian tiếp theo\.$/);
    const late = finding({ supply: supply({ state: "ORDER_LATE", onOrder: 40, incoming: [order({ arrivalDate: "2026-12-09" })] }) });
    expect(plain(stockStory(late))).toMatch(/Hàng dự kiến về ngày 09\/12, sau thời điểm hết hàng\. Cửa hàng có thể thiếu hàng khoảng 5 ngày/);
    const overdue = finding({ supply: supply({ state: "ORDER_LATE", onOrder: 40, hasOverdueOrder: true, incoming: [order({ overdue: true, partlyReceived: true })] }) });
    expect(plain(stockStory(overdue))).toMatch(/Đơn PO-1 đã quá ngày giao và chưa nhận đủ hàng, kiểm tra lại với nhà cung cấp\.$/);
    const guessed = finding({ supply: supply({ state: "ORDER_LATE", onOrder: 40, incoming: [order({ estimatedArrival: true })] }) });
    expect(plain(stockStory(guessed))).toMatch(/Chưa xác định được khi nào hàng có thể về/);
    const tight = finding({ supply: supply({ state: "ORDER_TIGHT", onOrder: 40, gapDays: 0, incoming: [order()] }) });
    expect(plain(stockStory(tight))).toMatch(/Hàng dự kiến về ngày 05\/12\. Hàng đang về dự kiến đáp ứng nhu cầu trong thời gian gần, nhưng cửa hàng cần theo dõi kế hoạch nhập đợt tiếp theo\.$/);
    expect(plain(stockStory(tight))).not.toMatch(/sát|giao trễ/);
  });

  it("S1-02 to S1-06 and S2-03: out today, gone, unknown stock or pace", () => {
    expect(plain(stockStory(finding({ supply: supply({ stockoutInDays: 0 }) })))).toMatch(/^Hiện còn 10 cái trong kho, dự kiến bán hết ngay hôm nay\./);
    expect(plain(stockStory(finding({ supply: supply({ stockAvailable: 0, stockoutInDays: 0 }) }))))
      .toBe("Đã hết hàng, trong khi mỗi ngày thường bán khoảng 3 cái. Nếu đặt hàng hôm nay, cửa hàng có thể phải chờ thêm 5 ngày mới có hàng bán, bỏ lỡ khoảng 1.250.000 đ doanh thu.");
    // The first sentence goes by where its days come from: the walk with the orders, without its day, or the stock ÷ the recent pace.
    const noDay = finding({ supply: supply({ state: "ORDER_PARTIAL", onOrder: 10, incoming: [order()], stockoutDate: null }) });
    expect(plain(stockStory(noDay))).toMatch(/^Hiện còn 10 cái trong kho\. Hàng có thể bán trong kho và hàng đang về dự kiến đủ bán trong 3 ngày tới\./);
    const cover = finding({ metrics: { stockAvailable: 10, dailyRate: 3, daysOfCover: 3 }, supply: supply({ stockoutInDays: null, stockoutDate: null }) });
    expect(plain(stockStory(cover))).toMatch(/^Hiện còn 10 cái trong kho\. Hàng có thể bán hiện tại ước tính đủ bán trong 3 ngày, theo mức bán gần đây\./);
    expect(plain(stockStory(cover))).not.toMatch(/06\/12/);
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
    expect(cardTodo(supply({ state: "ORDER_LATE", onOrder: 10, incoming: [order({ overdue: true })] }))).toBe("Xác nhận lại ngày giao của đơn PO-1");
    // No delivery day recorded: nothing to confirm again.
    expect(cardTodo(supply({ state: "ORDER_LATE", onOrder: 10, incoming: [order({ overdue: true, estimatedArrival: true })] }))).toBe("Xác nhận ngày giao của đơn PO-1");
    expect(actionStory(supply({ state: "ORDER_LATE", onOrder: 10, incoming: [order({ overdue: true, estimatedArrival: true })] }))).toMatch(/^Nên \*\*liên hệ nhà cung cấp để xác nhận ngày giao\*\* của đơn PO-1\./);
    expect(cardTodo(supply({ state: "ORDER_TIGHT", onOrder: 10, incoming: [order()] }))).toBe("Theo dõi kế hoạch nhập đợt tiếp theo");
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
    expect(plain(actionStory(supply({ state: "ORDER_TIGHT", onOrder: 10, incoming: [order()] })))).toBe("Nên theo dõi kế hoạch nhập đợt tiếp theo.");
    expect(plain(actionStory(supply({ state: "COVERED", coverDays: 12 })))).toBe("Chưa cần nhập thêm hàng trong 12 ngày tới.");
    expect(actionStory(null)).toBe("Chưa đủ thông tin để gợi ý nhập hàng. Hãy kiểm tra tồn kho và các đơn nhập đang chờ nhận.");
  });
});

describe("forecastTrust and reasonLines (K2)", () => {
  it("R2: labels the pace by where it comes from, and gives the reasons it is held back", () => {
    expect(forecastTrust(checked())).toEqual({ tone: "good", label: "Chưa có cảnh báo sai lệch", reasons: [], basis: "FORECAST" });
    // Without a check there is nothing to rest the label on.
    expect(forecastTrust(forecast())).toEqual({ tone: "limited", label: "Chưa đủ dữ liệu kiểm chứng", reasons: ["Chưa có đủ số liệu để đánh giá độ chính xác của dự báo."], basis: "FORECAST" });
    expect(forecastTrust(null)).toMatchObject({ tone: "missing", label: "Chưa có dự báo" });
    expect(forecastTrust(null, {}, true)).toMatchObject({ label: "Đang kiểm tra" });
    expect(forecastTrust(checked({}, { confidence: "LOW" }))).toMatchObject({ tone: "limited", label: "Cần theo dõi thêm", reasons: ["Số bán gần đây tăng giảm thất thường."] });
    expect(forecastTrust(checked({}, { confidence: null })).label).toBe("Chưa đủ dữ liệu kiểm chứng");
    expect(forecastTrust(checked({}, {}, { history: forecast().history.slice(0, 10) })).reasons).toEqual(["Mặt hàng mới có số liệu bán của 10 ngày."]);
    const average = forecastTrust(forecast({ selectionReason: "LOW_VOLUME" }, { confidence: "LOW" }), { possibleStockoutBias: true });
    expect(average.label).toBe("Theo số bán gần đây");
    expect(average.reasons).toEqual([
      "Mặt hàng không bán đều mỗi ngày nên khó dự báo chính xác.", "Số bán gần đây tăng giảm thất thường.",
      "Mặt hàng từng hết hàng nên nhu cầu thực tế có thể cao hơn số bán ghi nhận.",
    ]);
    expect(forecastTrust(forecast(null, {}, { stale: true }))).toMatchObject({ label: "Chưa cập nhật", reasons: ["Dự báo chưa được cập nhật gần đây."] });
  });

  it("R1, R2, R3: the stock, the pace and the goods to come, each with its own status", () => {
    const lines = reasonLines(finding({ supply: supply({ onOrder: 10, incoming: [order()] }) }), checked());
    expect(lines.map((line) => [line.icon, plain(line.text), line.trust.label])).toEqual([
      ["stock", "Hiện còn 10 cái có thể bán.", "Đã cập nhật"],
      ["rate", "Dự kiến bán trung bình 3 cái/ngày trong thời gian tới.", "Chưa có cảnh báo sai lệch"],
      ["incoming", "Có 10 cái đang về, dự kiến nhận ngày 05/12.", "Đã đặt"],
    ]);
    const incoming = (s: Partial<SupplyView>) => { const line = reasonLines(finding({ supply: supply(s) }), forecast())[2]; return [plain(line.text), line.trust.label]; };
    expect(incoming({ onOrder: 50, incoming: [order({ qty: 40, arrivalDate: "2026-12-08" }), order({ poId: "po-2" })] })).toEqual(["Có tổng cộng 50 cái đang về. Đợt gần nhất dự kiến nhận ngày 05/12.", "Đã đặt"]);
    expect(incoming({ onOrder: 10, hasOverdueOrder: true, incoming: [order({ overdue: true })] })).toEqual(["Đơn PO-1 đã quá ngày giao, còn 10 cái chưa nhận.", "Quá ngày giao"]);
    expect(incoming({ onOrder: 10, hasOverdueOrder: true, incoming: [order({ overdue: true, orderedQty: 10, receivedQty: 0 })] })).toEqual(["Đơn PO-1 đã quá ngày giao, chưa nhận được hàng.", "Quá ngày giao"]);
    expect(incoming({ onOrder: 10, hasOverdueOrder: true, incoming: [order({ overdue: true, orderedQty: 15, receivedQty: 5, partlyReceived: true })] })).toEqual(["Đơn PO-1 đã quá ngày giao, chưa nhận đủ hàng.", "Quá ngày giao"]);
    // Past only the system's own estimate: never called late.
    expect(incoming({ onOrder: 10, hasOverdueOrder: true, incoming: [order({ overdue: true, estimatedArrival: true, arrivalDate: "2026-12-01" })] })).toEqual(["Đơn PO-1 chưa ghi nhận ngày giao; ngày nhận ước tính 01/12 đã qua.", "Chưa có lịch giao"]);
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

describe("the forecast tab in plain words", () => {
  it("F1: the 28 days ahead first, then each base on its own, with the range and the notes that change how they read", () => {
    // The 28 days right before the forecast (it starts on 03/12), with no day out of stock.
    const before = { history: Array.from({ length: 28 }, (_, i) => ({ day: addDays("2026-11-05", i), units: 2 })) };
    const outlook = salesOutlook(forecast({ stockoutDays28: 0, unknownStockoutDays28: 0 }, {}, before));
    expect(outlook.past).toMatchObject({ days: 28, total: 56, perDay: 2 });
    expect(outlook.next).toMatchObject({ days: 28, total: 84, perDay: 3, from: "2026-12-03", to: "2026-12-30" });
    expect(outlook.pastCompare).toEqual({ kind: "MORE", share: 0.5, text: "Dự kiến nhiều hơn 50%" });
    expect(outlook).toMatchObject({ usual: null, range: null, stale: null, stockout: null, stockoutDays: 0, closed: null, approximate: false, message: null });
    // Days out of stock, or not known not to be, or another window: what sold is shown but not set against the forecast.
    const out = salesOutlook(forecast({ stockoutDays28: 10, unknownStockoutDays28: 0 }, {}, before));
    expect([out.pastCompare, out.stockoutDays, out.stockout]).toEqual([null, 10, "Có 10 ngày hết hàng trong kỳ này, nên số bán ghi nhận có thể thấp hơn nhu cầu thực tế."]);
    expect(salesOutlook(forecast({}, {}, before)).pastCompare).toBeNull();
    expect(salesOutlook(forecast({ stockoutDays28: 0, unknownStockoutDays28: 0 })).pastCompare).toBeNull();
    // Both bases at once, each against the forecast on its own: within 10% is "about the same", by the same rule as before.
    const usual = salesOutlook(forecast({ stockoutDays28: 0, unknownStockoutDays28: 0, reference: { method: "WEEKDAY_MEAN", daily: [], totals: { d7: 20, d14: 40, d28: 80 } } }, {}, before));
    expect(usual.usual).toEqual({ total: 80, compare: { kind: "EQUAL", share: null, text: "Dự kiến gần bằng" } });
    expect(usual.pastCompare?.text).toBe("Dự kiến nhiều hơn 50%");
    const above = salesOutlook(forecast({ reference: { method: "WEEKDAY_MEAN", daily: [], totals: { d7: 30, d14: 60, d28: 120 } } }));
    expect(above.usual!.compare!.text).toBe("Dự kiến ít hơn 30%");
    expect(salesOutlook(forecast({ quantiles: { d7: q(15, 27), d14: q(30, 54), d28: q(60.4, 110.6) } })).range).toEqual({ low: 60, high: 111 });
    expect(salesOutlook(forecast({ warnings: ["FALLBACK_INTERVALS_APPROXIMATE"] })).approximate).toBe(true);
    const closed = salesOutlook(forecast({}, {}, { closedRanges: [{ from: "2026-12-24", to: "2026-12-26", note: null }] }));
    expect(closed.closed!.text).toBe("Dự báo đã tính đến lịch nghỉ của cửa hàng: 24–26/12.");
    expect(salesOutlook(forecast({}, {}, { stale: true })).stale).toEqual({ title: "Dự báo chưa cập nhật", text: "Nên phân tích lại trước khi quyết định nhập hàng." });
    // An old forecast whose period started before today is named for its period; a fresh one keeps "the next 28 days".
    expect(salesOutlook(forecast({}, {}, { stale: true })).pastStart).toBe(true);
    expect(salesOutlook(forecast()).pastStart).toBe(false);
    // A base of 0 gives no share and no verdict, and a history shorter than 28 days is not set against 28 days ahead.
    expect(salesOutlook(forecast({ stockoutDays28: 0, unknownStockoutDays28: 0 }, {}, { history: before.history.map((point) => ({ ...point, units: 0 })) })).pastCompare).toBeNull();
    expect(salesOutlook(forecast({ reference: { method: "WEEKDAY_MEAN", daily: [], totals: { d7: 0, d14: 0, d28: 0 } } }, { totals: { d7: 0.2, d14: 0.4, d28: 0.8 } })).usual).toEqual({ total: 0, compare: null });
    const young = salesOutlook(forecast({}, {}, { history: Array.from({ length: 10 }, (_, i) => ({ day: `2026-11-${String(i + 20).padStart(2, "0")}`, units: 2 })) }));
    expect(young.past).toMatchObject({ days: 10, total: 20 });
    expect(young.pastCompare).toBeNull();
    expect(salesOutlook(null).message).toBe("Chưa có dự báo bán hàng cho mặt hàng này.");
    const none = salesOutlook(forecast(null, {}, { status: "INSUFFICIENT_DATA" }));
    expect(none).toMatchObject({ state: "NOT_ENOUGH", message: "Chưa đủ số liệu bán hàng để dự báo cho mặt hàng này.", next: null, pastCompare: null });
    expect(none.past?.total).toBe(56);
    expect(salesOutlook(forecast({}, {}, { history: [] })).message).toBe("Chưa đủ số liệu bán hàng thực tế để so sánh.");
  });

  it("F2: the factors applied, the biggest first, a fallback method first, and a plain line when there is none", () => {
    const detail = forecast({
      drivers: [{ key: "closure", effect: -0.05 }, { key: "promotion", effect: 0.4, maxDiscount: 0.2, daysIn14: 5 }, { key: "events", effect: 0.12 }, { key: "weekday", effect: 0.01 }],
      events: [{ id: "christmas", date: "2026-12-24", daysFromOrigin: 22 }],
      correction: { scale: 1.2, reason: "APPLIED", windows: 2, medianRatio: 1.3 },
    } as Partial<Details>, {}, { closedRanges: [{ from: "2026-12-28", to: "2026-12-29", note: null }] });
    const view = forecastFactors(detail);
    // The model's factors only, each with the days it is measured on; the level correction is the adjustments' own part.
    expect(view.cards.map((card) => [card.title, card.effect, card.days])).toEqual([
      ["Khuyến mãi", 0.4, 14], ["Đêm Giáng sinh (24/12)", 0.12, 28], ["Lịch nghỉ của cửa hàng", -0.05, 28],
    ]);
    expect(view.cards[0]).toMatchObject({ points: ["Có chương trình giảm giá đến **20%** trong 5 ngày của kỳ dự báo."], source: "Mô hình AI" });
    expect(view.cards[2]).toMatchObject({ points: ["Cửa hàng dự kiến nghỉ vào 28–29/12. Những ngày này không tính số bán."], source: "Lịch nghỉ đã khai báo, mức ảnh hưởng do mô hình ước tính" });
    expect(view).toMatchObject({ byModel: true, method: "Mô hình AI (LightGBM)", reason: "Mặt hàng có đủ số liệu bán hàng để dùng mô hình AI." });
    // Under 3%: no card, but a row of the table. An event without a share is not estimated: abc-ml's "under 3%" and "could not
    // measure" look the same, so neither is claimed.
    const small = forecastFactors(forecast({ drivers: [{ key: "promotion", effect: 0.01 }], events: [{ id: "christmas", date: "2026-12-24", daysFromOrigin: 21 }] } as Partial<Details>));
    expect(small.cards).toEqual([]);
    expect(small.rows.map((row) => [row.title, row.effect, row.unmeasured ?? false])).toEqual([["Khuyến mãi", 0.01, false], ["Đêm Giáng sinh (24/12)", null, true]]);
    // The 28-day mean measures nothing: its reason leads, and its event is not estimated either.
    const fallback = forecastFactors(forecast({ selectionReason: "LOW_VOLUME", events: [{ id: "christmas", date: "2026-12-24", daysFromOrigin: 21 }] }));
    expect(fallback).toMatchObject({ byModel: false, method: "Mức bán trung bình 28 ngày gần nhất", reason: "Mặt hàng bán không thường xuyên. Hệ thống hiện sử dụng mức bán trung bình gần đây để ước tính nhu cầu." });
    expect(fallback.rows.map((row) => [row.title, row.effect, row.unmeasured, row.days, row.source])).toEqual([["Đêm Giáng sinh (24/12)", null, true, null, "—"]]);
    expect(forecastFactors(forecast({})).note).toBeNull();
    expect(forecastFactors(forecast()).note).toBe("Chưa có thông tin chi tiết về các yếu tố ảnh hưởng đến dự báo này.");
    expect(forecastFactors(null).note).toBe("Chưa có dự báo để giải thích.");
  });

  it("F2 adjustments: which kinds are applied, the 28 days' total change, each kind's when both are, and whether the level is corrected", () => {
    const weekend = { adjustments: { weekday: [1, 1, 1, 1, 1, 1.5, 1.5] }, factorMultipliers: Array.from({ length: 28 }, (_, i) => (i % 7 >= 5 ? 1.5 : 1)) } as Partial<Details>;
    const rates = { dailyRates: Array.from({ length: 28 }, (_, i) => (i % 7 >= 5 ? 3 : 2)) };
    // 64 with the factors against 56 without: +14%.
    expect(adjustView(forecast(weekend, rates))).toEqual({
      badge: "Tăng 14%", parts: [],
      lines: ["Yếu tố của cửa hàng đang được áp dụng.", "Sau điều chỉnh, lượng bán dự kiến trong 28 ngày tăng 14% so với dự báo gốc.", "Chưa áp dụng Tự điều chỉnh mức bán."],
    });
    const both = adjustView(forecast({ ...weekend, correction: { scale: 0.7, reason: "APPLIED", windows: 3, medianRatio: 0.7 } } as Partial<Details>, rates))!;
    expect(both.badge).toBe("Giảm 20%");
    expect(both.parts).toEqual([{ label: "Tự điều chỉnh mức bán", value: "Giảm 30%" }, { label: "Yếu tố của cửa hàng", value: "Tăng 14%" }]);
    expect(both.lines[0]).toBe("Tự điều chỉnh mức bán và Yếu tố của cửa hàng đang được áp dụng.");
    // Days moved, the total kept: said as such, not as "under 1%".
    const flat = { adjustments: { weekday: [1.2, 0.8, 1, 1, 1, 1, 1] }, factorMultipliers: Array.from({ length: 28 }, (_, i) => [1.2, 0.8, 1, 1, 1, 1, 1][i % 7]) } as Partial<Details>;
    const flatRates = { dailyRates: Array.from({ length: 28 }, (_, i) => 2 * [1.2, 0.8, 1, 1, 1, 1, 1][i % 7]) };
    expect(adjustView(forecast(flat, flatRates))!.lines[1]).toBe("Dự báo được điều chỉnh theo từng ngày, nhưng tổng số lượng dự kiến bán trong 28 ngày không đổi.");
    // A total that only rounds to 0% is not "kept": the same limit as the adjustment tab's.
    const nearRates = { dailyRates: flatRates.dailyRates.map((value, i) => (i === 0 ? value * 1.01 : value)) };
    expect(adjustView(forecast(flat, nearRates))!.badge).toBe("Thay đổi dưới 1%");
    expect(both.lines).toContain("Tổng mức điều chỉnh là kết quả kết hợp hai nhóm, không cộng trực tiếp hai tỷ lệ.");
    expect(adjustView(forecast({}))).toEqual({ badge: null, lines: ["Chưa áp dụng điều chỉnh nào trong kỳ dự báo này."], parts: [] });
    expect(adjustView(forecast())).toEqual({ badge: null, lines: ["Chưa có thông tin về điều chỉnh dự báo."], parts: [] });
    expect(adjustView(null)).toBeNull();
  });

  it("F3: the label of the alert tab, the check in weeks, the lean, and at most two notes", () => {
    const history = { items: [0, 7, 14].map((back, index) => ({
      id: `r${index}`, asOf: `2026-11-${String(25 - back).padStart(2, "0")}`, issuedAt: "", finishedAt: null, model: null, modelVersion: null,
      evaluations: [{ days: 7 as const, start: "", end: "", predicted: 9, actual: 10, absoluteError: 1, status: "COMPARABLE" as const, partialStart: false, stockoutDays: 0, unknownDays: 0 }],
    })) };
    const metrics = checkMetrics(forecast(), history)!;
    expect(metrics).toMatchObject({ kind: "PUBLISHED", weeks: 3, mae: 1, wape: 0.1, bias: -1 });
    const view = trustView(forecast(), metrics);
    // Three weeks of six: worth watching, and said to be only a hint; the short check is not repeated among the notes.
    expect([view.label, view.tone, view.period, view.notes]).toEqual(["Cần theo dõi thêm", "watch", "Kiểm tra dự báo 7 ngày trên 3 tuần", []]);
    // The two figures in units first; the lean in words, under the 20% of a warning; then the short check.
    expect(view.figures).toEqual({ sold: "10 cái", miss: "1 cái" });
    expect([view.lean?.title, view.lean?.lines.map(plain)]).toEqual([null, ["Tổng lượng dự báo thấp hơn số bán thực tế khoảng 10% trong các tuần được kiểm tra."]]);
    expect(view.lines).toEqual(["Kết quả mới được kiểm tra trên 3 tuần nên chỉ mang tính tham khảo."]);
    expect(metricCards(metrics).map((card) => card.value)).toEqual(["1 cái/tuần", "10%", "−10%"]);
    // Each card says what its figure means for ordering: MAE beside the weekly sales, WAPE per 100 sold, the lean in %.
    expect(metricCards(metrics).map((card) => card.note)).toEqual([
      "Mỗi tuần bán trung bình 10 cái, dự báo thường lệch khoảng 1 cái.",
      "Tổng mức lệch của các tuần kiểm tra bằng khoảng 10% tổng số bán thực tế.",
      "Tổng lượng dự báo thấp hơn tổng số bán thực tế khoảng 10%. Cần lưu ý nguy cơ dự báo thiếu nếu tình trạng này tiếp diễn.",
    ]);
    expect(metricCards(metrics).map((card) => [card.title, card.term])).toEqual([
      ["Mức lệch trung bình", "Mức lệch trung bình (MAE)"], ["Tỷ lệ sai số", "Tỷ lệ sai số (WAPE)"], ["Xu hướng sai lệch", "Xu hướng sai lệch (Bias)"],
    ]);
    // Re-run on past weeks when no forecast that was given can be compared yet; WAPE above 100% is kept.
    const backtest = forecast({ backtest: { count: 2, model: { wape: 0.5 }, mean28: null, weeks: [
      { asOf: "2026-11-25", actual: 4, model: 10, mean28: 0, weekday: 0, ses: 0, croston: 0 },
      { asOf: "2026-11-18", actual: 4, model: 6, mean28: 0, weekday: 0, ses: 0, croston: 0 },
    ] } } as Partial<Details>, { confidence: "LOW" });
    const re = checkMetrics(backtest, null)!;
    expect(re).toMatchObject({ kind: "BACKTEST", from: "2026-11-19", to: "2026-12-02", wape: 1 });
    const limited = trustView(backtest, re);
    // 8 units over the 2 weeks checked: too few to judge the error, nor its lean.
    expect([limited.label, limited.tone, limited.period]).toEqual(["Chưa đủ dữ liệu kiểm chứng", "neutral", "Kiểm tra dự báo 7 ngày trên 2 tuần · 19/11–02/12/2026"]);
    expect(limited.figures).toEqual({ sold: "4 cái", miss: "4 cái" });
    // Too few units for the rule: the total lean is said plainly, with no warning heading and no "falls short" of the rule.
    expect([limited.lean?.title, limited.lean?.lines.map(plain)]).toEqual([null, ["Tổng lượng dự báo cao hơn số bán thực tế khoảng 100% trong các tuần được kiểm tra."]]);
    expect(limited.lines).toEqual(["Số bán trong các tuần kiểm chứng còn quá ít để đánh giá độ chính xác.", "Kết quả mới được kiểm tra trên 2 tuần nên chỉ mang tính tham khảo."]);
    expect(limited.notes).toEqual(["Số bán gần đây tăng giảm thất thường."]);
    expect(trustView(forecast(), null).lines).toEqual(["Chưa có đủ số bán thực tế để đánh giá độ chính xác của dự báo."]);
    expect(trustView(forecast(null, {}, { stale: true }), null).stale).toBe("Dự báo chưa được cập nhật gần đây. Nên phân tích lại trước khi quyết định nhập hàng.");
    expect(trustView(null, null)).toMatchObject({ label: "Chưa có dự báo", lines: ["Chưa có dự báo cho mặt hàng này nên chưa thể đánh giá."] });
    expect(metricCards(null).map((card) => card.value)).toEqual(["Chưa xác định", "Chưa xác định", "Chưa xác định"]);
  });

  it("F3 cases: a lean short of the rule said with its weeks, nothing sold, and the recent average without a verdict of its own", () => {
    const check = (over: Partial<CheckMetrics>): CheckMetrics => ({ kind: "BACKTEST", weeks: 6, from: "2026-11-15", to: "2026-12-26", mae: 2.1, wape: 0.63, bias: 1.85, biasShare: 0.56, soldPerWeek: 3.3, sameSide: 4, ...over });
    // 63% under the 66% chance allows at 3,3 a week, and 4/6 weeks above: no warning, but nothing hidden either.
    const short = trustView(forecast(), check({}));
    expect([short.label, short.tone, short.period]).toEqual(["Chưa có cảnh báo sai lệch", "clear", "Kiểm tra dự báo 7 ngày trên 6 tuần · 15/11–26/12/2026"]);
    expect([short.lean?.title, short.lean?.lines.map(plain)]).toEqual([null, ["Tổng lượng dự báo cao hơn số bán thực tế khoảng 56%. Dự báo cao hơn thực tế ở 4 trong 6 tuần, chưa đạt điều kiện cảnh báo sai lệch kéo dài."]]);
    expect(short.lines).toEqual(["Tỷ lệ sai số là 63%. Do mặt hàng bán ít, chênh lệch vài cái cũng có thể tạo ra tỷ lệ sai số cao. Nên xem thêm mức lệch mỗi tuần và xu hướng sai lệch."]);
    // Below what sold in 5 of 6 weeks by 48%: the warning, headed.
    const off = trustView(forecast(), check({ mae: 5.8, wape: 0.62, biasShare: -0.48, soldPerWeek: 9.3, sameSide: 5 }));
    // The few sales behind its 62% (9,3 a week) are left for the detail, not the first layer.
    expect([off.lines.some((line) => line.startsWith("Tỷ lệ sai số là")), off.detailNote?.slice(0, 20)]).toEqual([false, "Tỷ lệ sai số là 62%."]);
    expect(trustView(forecast(), check({ mae: 2.3, wape: 0.54, biasShare: -0.46, soldPerWeek: 4.2, sameSide: 4, weeks: 5 })).detailNote).toBe(
      "Tỷ lệ sai số là 54%. Do mặt hàng bán ít, chênh lệch vài cái cũng có thể tạo ra tỷ lệ sai số cao. Nên xem thêm mức lệch mỗi tuần và xu hướng sai lệch.",
    );
    expect([off.label, off.tone, off.lean?.title, off.lean?.lines.map(plain)]).toEqual(["Cần lưu ý sai lệch", "off", "Có xu hướng dự báo thấp hơn thực tế", [
      "Dự báo thấp hơn thực tế ở 5 trong 6 tuần. Tổng lượng dự báo thấp hơn số bán thực tế khoảng 48%.", "Cần lưu ý nguy cơ đánh giá nhu cầu quá thấp nếu tình trạng này tiếp diễn.",
    ]]);
    // The recent average, nothing sold over the weeks: not enough to judge, no "0 cái" figure, the method said as such.
    const average = forecast({ selectionReason: "LOW_VOLUME" } as Partial<Details>);
    const none = trustView(average, check({ mae: 0, wape: null, bias: null, biasShare: null, soldPerWeek: 0, sameSide: null }));
    expect([none.label, none.tone, none.period, none.figures, none.lean]).toEqual(["Chưa đủ dữ liệu kiểm chứng", "neutral", null, null, null]);
    expect(none.lines).toEqual(["Mặt hàng không phát sinh số bán trong các tuần được kiểm tra, nên chưa đủ căn cứ để đánh giá độ chính xác của dự báo."]);
    expect(none.method).toBe("Phương pháp đang dùng: Mức bán trung bình gần đây.");
    expect(metricCards(check({ mae: 0, wape: null, biasShare: null, soldPerWeek: 0 })).map((card) => card.note).slice(1)).toEqual([
      "Không xác định được vì các tuần kiểm tra không có số bán thực tế.", "Không xác định được vì các tuần kiểm tra không có số bán thực tế.",
    ]);
    // The recent average with a check that counts: its figures, no verdict, and its lean only as a plain total.
    const plainAverage = trustView(average, check({ sameSide: 5, biasShare: 0.3 }));
    expect([plainAverage.label, plainAverage.figures, plainAverage.lean?.title, plainAverage.lean?.lines.map(plain)]).toEqual([
      null, { sold: "3,3 cái", miss: "2,1 cái" }, null, ["Tổng lượng dự báo cao hơn số bán thực tế khoảng 30% trong các tuần được kiểm tra."],
    ]);
    // An old forecast keeps the verdict of its check and is warned apart.
    expect(trustView(forecast(null, {}, { stale: true }), check({ wape: 0.2, biasShare: 0.02, soldPerWeek: 20, mae: 4 }))).toMatchObject({ label: "Chưa có cảnh báo sai lệch", stale: "Dự báo chưa được cập nhật gần đây. Nên phân tích lại trước khi quyết định nhập hàng." });
  });

  it("F3: the summary and the cards read the same weeks and forecast as the method table", () => {
    const weeks = [
      { asOf: "2026-11-25", days: 6, actual: 10, model: 12, mean28: 9, weekday: 10, ses: 10, croston: 10, served: 11 },
      { asOf: "2026-11-18", actual: 10, model: 8, mean28: 9, weekday: 10, ses: 10, croston: 10, served: 9 },
    ];
    const scored = forecast({ backtest: { count: 2, model: { wape: 0.2, bias: 0 }, mean28: { wape: 0.1 }, served: { wape: 0.1, bias: 0 }, weeks } } as Partial<Details>);
    // Served on every week: the cards read the served forecast, as the table's row in use.
    expect(replayMetrics(scored)).toMatchObject({ kind: "BACKTEST", weeks: 2, wape: 0.1, mae: 1, from: "2026-11-19", to: "2026-12-02" });
    // Served missing on a week: the model on every week, never a mix.
    const mixed = forecast({ backtest: { count: 2, model: { wape: 0.2, bias: 0 }, mean28: { wape: 0.1 }, served: { wape: 0.1, bias: 0 }, weeks: [weeks[0], { ...weeks[1], served: undefined }] } } as Partial<Details>);
    expect(replayMetrics(mixed)).toMatchObject({ wape: 0.2, mae: 2 });
    expect(replayMetrics(forecast())).toBeNull();
    // The week table under the cards lists those same weeks, oldest first, each the 7 days after its last known day and the
    // days of them scored (7 from an older forecast, which scored whole weeks only).
    expect(replayWeeks(scored)).toEqual([
      { from: "2026-11-19", to: "2026-11-25", days: 7, predicted: 9, actual: 10 },
      { from: "2026-11-26", to: "2026-12-02", days: 6, predicted: 11, actual: 10 },
    ]);
    expect(replayWeeks(mixed).map((week) => week.predicted)).toEqual([8, 12]);
    expect(replayWeeks(forecast())).toEqual([]);
  });

  it("F4: the product's own reactions and its category's, with their source; nothing invented without them", () => {
    const factors = { measuredAt: "2026-12-02", days: 0, products: 0, factors: [], behaviour: { v1: {
      PROMOTION: { segment: "s", source: "OWN_HISTORY", reaction: "STRONG_UP", lift: 1.6, occasions: 5 },
      gift: { segment: "s", source: "CATEGORY", reaction: "UP", lift: 1.1, occasions: 2 },
      tet: { segment: "s", source: "OWN_HISTORY", reaction: "FLAT", lift: 1.02, occasions: 2 },
      shopping_day: { segment: null, source: "NONE", reaction: null, lift: null, occasions: 0 },
    } } } as unknown as ForecastFactors;
    const view = shopTraits(factors, "v1");
    expect(view.intro).toBe("");
    expect(view.cards.map((card) => [card.title, card.change === null ? null : Math.round(card.change * 100), card.direction, card.source, card.scope, card.observations])).toEqual([
      ["Khuyến mãi", 60, "Bán nhiều hơn ngày thường", "Dữ liệu của mặt hàng này", "Mặt hàng", "5 đợt khuyến mãi"],
      ["Dịp tặng quà", 10, "Bán nhiều hơn ngày thường", "Dữ liệu các mặt hàng cùng loại", "Danh mục", "Chưa xác định"],
      ["Dịp Tết", null, null, "Dữ liệu của mặt hàng này", "Mặt hàng", "2 dịp"],
    ]);
    // Said as an estimate: the figure is pulled towards "no change" and read against an estimated ordinary level.
    expect(view.cards.map((card) => card.estimate)).toEqual([
      "Ước tính mức bán của mặt hàng này khi có khuyến mãi cao hơn ngày thường khoảng 60%.",
      "Ước tính mức bán của các mặt hàng cùng loại vào các dịp tặng quà cao hơn ngày thường khoảng 10%.",
      "Chưa ghi nhận sự thay đổi đáng kể của mức bán so với ngày thường.",
    ]);
    expect(shopTraits({ ...factors, behaviour: {} }, "v1").intro).toBe("Chưa đủ dữ liệu bán hàng để xác định đặc điểm bán hàng trong lịch sử.");
    expect(shopTraits(null, "v1").intro).toBe("Chưa có thông tin về đặc điểm bán hàng.");
  });

  it("F5: when the forecast was made and from which sales first, then the facts of that same forecast in three groups", () => {
    const detail = forecast({}, { modelVersion: "v2.1", datasetKind: "synthetic-v3" }, { run: { id: "run-1", madeAt: "2026-12-02T23:05:00.000Z" } });
    const view = technicalView(detail);
    expect([view.made, view.cutoff, view.runId, view.empty]).toEqual(["06:05 ngày 03/12/2026", "02/12/2026", "run-1", null]);
    // Trained on simulated sales, the forecast itself still reads the shop's own.
    expect(view.note).toBe("Mô hình AI được huấn luyện bằng dữ liệu bán hàng mô phỏng. Khi dự báo, hệ thống sử dụng số liệu bán hàng đã ghi nhận của cửa hàng làm dữ liệu đầu vào.");
    const groups = (v: typeof view) => v.groups.map((group) => [group.title, Object.fromEntries(group.facts.map((fact) => [fact.label, fact.value]))]);
    expect(groups(view)).toEqual([
      ["Phương pháp và mô hình", { "Phương pháp dự báo": "Mô hình AI (LightGBM)", "Phiên bản mô hình": "v2.1", "Dữ liệu huấn luyện mô hình": "Dữ liệu bán hàng mô phỏng", "Phương pháp thay thế": "Không sử dụng" }],
      // The days abc-ml was sent: "được cung cấp", not "sử dụng" (its features read a fixed window of them).
      ["Dữ liệu và phạm vi dự báo", { "Phạm vi dự báo": "Từng mặt hàng (SKU)", "Lịch sử bán hàng được cung cấp": "60 ngày", "Kỳ dự báo": "03/12/2026–30/12/2026 (28 ngày)" }],
      ["Thông tin lần dự báo", { "Điều chỉnh dự báo": "Không sử dụng" }],
    ]);
    // The recent average: the system's model said as not used for this forecast, and the note says what the forecast is.
    const average = technicalView(forecast({ selectionReason: "LOW_VOLUME" } as Partial<Details>, { modelVersion: "v2.1", datasetKind: "synthetic-v3" }));
    expect(average.note).toBe("Dự báo hiện tại được tính từ mức bán gần đây của mặt hàng, không sử dụng mô hình AI.");
    expect(groups(average)[0]).toEqual(["Phương pháp và mô hình", {
      "Phương pháp dự báo": "Mức bán trung bình 28 ngày gần nhất", "Phiên bản mô hình AI của hệ thống": "v2.1 (không dùng cho dự báo này)",
      "Dữ liệu huấn luyện của mô hình AI": "Dữ liệu bán hàng mô phỏng (không dùng cho dự báo này)", "Phương pháp thay thế": "Có: mức bán trung bình 28 ngày gần nhất",
      "Lý do dùng phương pháp thay thế": "Mặt hàng bán rất chậm (dưới 1 sản phẩm mỗi 5 ngày) nên chưa đủ tín hiệu cho mô hình AI.",
    }]);
    expect(technicalView(forecast({}, { datasetKind: "shop-v1" })).note).toBeNull();
    // An old forecast shows its real times (its staleness is warned in the overview); nothing known is never worked out.
    expect(technicalView({ ...detail, stale: true })).toMatchObject({ made: "06:05 ngày 03/12/2026", cutoff: "02/12/2026" });
    expect(technicalView(forecast())).toMatchObject({ made: null, cutoff: "02/12/2026" });
    expect(groups(technicalView(forecast({}, {}))).at(0)?.[1]).toMatchObject({ "Phiên bản mô hình": "Chưa xác định" });
    expect(technicalView(null).empty).toBe("Chưa có thông tin kỹ thuật vì mặt hàng này chưa có dự báo.");
    // Warnings said in another block are not repeated here; others are kept as they come.
    expect(technicalView(forecast({ warnings: ["PROMOTION_DEPTH_CLIPPED", "FALLBACK_INTERVALS_APPROXIMATE", "NEW_CODE"] } as Partial<Details>)).warnings).toEqual(["NEW_CODE"]);
    expect(forecastFactors(forecast({ warnings: ["PROMOTION_DEPTH_CLIPPED"] } as Partial<Details>)).limits).toEqual([
      "Mức giảm giá dự kiến vượt quá mức mô hình từng học. Dự báo chỉ tính đến mức giảm giá sâu nhất mà mô hình đã học.",
    ]);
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
    // The first sentence goes by where its days come from: the walk with the orders, without its day, or the stock ÷ the recent pace.
    const noDay = finding({ supply: supply({ state: "ORDER_PARTIAL", onOrder: 10, incoming: [order()], stockoutDate: null }) });
    expect(plain(stockStory(noDay))).toMatch(/^Hiện còn 10 cái trong kho\. Hàng có thể bán trong kho và hàng đang về dự kiến đủ bán trong 3 ngày tới\./);
    const cover = finding({ metrics: { stockAvailable: 10, dailyRate: 3, daysOfCover: 3 }, supply: supply({ stockoutInDays: null, stockoutDate: null }) });
    expect(plain(stockStory(cover))).toMatch(/^Hiện còn 10 cái trong kho\. Hàng có thể bán hiện tại ước tính đủ bán trong 3 ngày, theo mức bán gần đây\./);
    expect(plain(stockStory(cover))).not.toMatch(/06\/12/);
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

  it("the card's timeline says a shortage that ends on an assumed day with that assumption (AOSOMIOX-L)", () => {
    const item = finding({ supply: supply({
      state: "ORDER_LATE", stockAvailable: 0, sellableStock: 0, onOrder: 20, gapDays: 1, restockSource: "OPEN_PO", restockInDays: 1,
      incoming: [order({ qty: 20, arrivalDate: "2026-11-28", overdue: true })],
      shortage: { now: summary([run(0, 0, 1), run(20, 27, 9)], true), ifOrdered: null, orderArrivalOffset: null },
    }) });
    const model = stockTimeline(item, { a: { label: "Hết hàng", days: 0 }, b: { label: "Hàng về chưa rõ", days: 1 }, short: true, verdict: "x" });
    expect(model.verdict).toBe(`Nếu hàng về ngày 04/12 như hệ thống tạm tính, có thể thiếu hàng trong ngày 03/12; sau đó, nếu không đặt thêm, có thể thiếu tiếp từ 23/12`);
    expect(model.assumed).toBe(true);
    expect(plain(stockStory(item))).toBe("Đã hết hàng. Đơn PO-1 đã quá ngày giao, kiểm tra lại với nhà cung cấp.");
    expect(model.verdict).not.toMatch(/khoảng \d+ ngày/);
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
  const partial = order({ poId: "po-1", poCode: "PO-1", qty: 30, orderedQty: 50, receivedQty: 20, partlyReceived: true, arrivalDate: "2026-12-08", orderDate: "2026-11-28", supplierName: "NCC A",
    receipts: [{ date: "2026-12-01", code: "PN-1", qty: 20 }] });
  const done = { poId: "po-0", poCode: "PO-0", status: "COMPLETED", orderDate: "2026-11-20", expectedDate: null, orderedQty: 40, receivedQty: 40, supplierName: "NCC A", receipts: [{ date: "2026-11-25", code: "PN-0", qty: 40 }] };
  const short = { ...done, poId: "po-9", poCode: "PO-9", status: "CLOSED_SHORT", orderedQty: 20, receivedQty: 18, receipts: [{ date: "2026-11-28", code: "PN-9", qty: 18 }] };
  type Arrival = { offset: number; poCode: string; qty: number; overdue: boolean };
  const projected = (stock: number[], arrivals: Arrival[], extra: { demand?: number[]; shortage?: { fromOffset: number; toOffset: number; units: number }[]; startDate?: string } = {}) => ({
    startDate: extra.startDate ?? "2026-12-03", evaluatedAt: null, forecastAsOf: null,
    projection: {
      basis: "FORECAST" as const, stock, demand: extra.demand ?? Array(stock.length).fill(3), withOrder: null, arrivals, stockoutOffset: 3, safetyStock: null, leadTimeDays: 2,
      shortage: extra.shortage ? { units: 0, periods: extra.shortage } : undefined,
    },
  }) as never;
  const groupsOf = (view: ReturnType<typeof afterLanding>): unknown[][] | null => (view?.kind === "groups" ? view.groups.map((group) => [group.day, group.total, group.orders.map((o) => o.poCode), plain(group.conclusion)]) : null);

  it("one order: a short lead, its card with the figures and a day cell by its kind", () => {
    const view = orderProgress(supply({ state: "ORDER_PARTIAL", onOrder: 30, incoming: [partial], recentOrders: [done, short], suggestion: suggestion() }), "chai");
    expect([view.lead, view.sub]).toEqual(["1 đơn đang chờ nhận", null]);
    expect(view.open.map((row) => [row.poCode, row.supplierName, row.orderDate, row.status, row.remaining, row.received, row.ordered, row.date, row.advice, row.closeHint])).toEqual([
      ["PO-1", "NCC A", "2026-11-28", "PARTIAL", 30, 20, 50, { label: "Dự kiến nhận phần còn lại", value: "08/12", note: null }, null, false],
    ]);
    expect(view.done.map((row) => [row.poCode, row.status, row.line])).toEqual([
      ["PO-0", "DONE", "Đã nhận 40/40 chai · Nhận đủ ngày 25/11"],
      ["PO-9", "CLOSED_SHORT", "Đã nhận 18/20 chai · 2 chai còn thiếu không chờ nhận nữa"],
    ]);
    // The goods closed short are not counted as goods to come, only what came in.
    expect(view.doneSummary).toBe("2 đơn · Đã nhận 58 chai");
    expect(orderProgressLine(supply({ incoming: [partial] }), "chai")).toBe("Nhập hàng: đã nhận 20/50 chai, còn 30 chai chờ về");
  });

  it("with no order to come says so only when done ones are shown, and nothing at all without any", () => {
    expect(orderProgress(supply({ recentOrders: [done] })).lead).toBe("Không có đơn đang chờ nhận.");
    expect(orderProgress(supply({ suggestion: suggestion() }))).toMatchObject({ lead: null, sub: null, open: [], done: [], doneSummary: null });
    // Closed short with everything in after all: said as received in full.
    expect(orderProgress(supply({ recentOrders: [{ ...short, receivedQty: 20 }] }), "chai").done[0]).toMatchObject({ status: "DONE", line: "Đã nhận 20/20 chai · Nhận đủ ngày 28/11" });
  });

  it("tells an order past its agreed day from one past the system's estimate, sorts them first and counts orders, not lines", () => {
    const view = orderProgress(supply({ state: "ORDER_LATE", onOrder: 63, incoming: [
      order({ poId: "po-3", poCode: "PO-3", qty: 8, arrivalDate: "2026-12-20", estimatedArrival: true }),
      order({ poId: "po-2", poCode: "PO-2", qty: 10, arrivalDate: "2026-12-10", orderedQty: 10, receivedQty: 0 }),
      order({ poId: "po-4", poCode: "PO-4", qty: 15, arrivalDate: "2026-11-30", estimatedArrival: true, overdue: true }),
      { ...partial, overdue: true, arrivalDate: "2026-12-01" },
    ] }), "chai");
    expect(view.lead).toBe("4 đơn đang chờ nhận · Còn chờ 63 chai");
    // Not every line says what came in: no made-up total.
    expect(view.sub).toBe("1 đơn quá ngày giao · 1 đơn đã qua ngày nhận ước tính");
    expect(view.open.map((row) => [row.poCode, row.status, row.date.label, row.date.value, row.date.note, row.advice, row.closeHint])).toEqual([
      ["PO-1", "OVERDUE", "Ngày hẹn giao", "01/12", null, "Nên xác nhận lại ngày giao với nhà cung cấp.", true],
      // The action card names the order of the earliest day past (this one) and already says to confirm it.
      ["PO-4", "PAST_ESTIMATE", "Ngày nhận ước tính cũ", "30/11", "Chưa ghi nhận ngày giao", null, false],
      ["PO-3", "NO_DATE", "Ngày nhận ước tính", "20/12", "Hệ thống ước tính", "Nên xác nhận ngày giao với nhà cung cấp.", false],
      ["PO-2", "WAITING", "Dự kiến nhận", "10/12", null, null, false],
    ]);
    expect(orderStatus(order({ estimatedArrival: true, overdue: true }))).toBe("PAST_ESTIMATE");
    // Not the late order of the action card: the card says it itself.
    const other = orderProgress(supply({ state: "ORDER_PARTIAL", incoming: [order({ overdue: true, arrivalDate: "2026-12-01" })] }));
    expect(other.open[0].advice).toBe("Nên xác nhận lại ngày giao với nhà cung cấp.");
    // Two lines of one order for the product: one card, each line's own figures and receipt items added (one receipt on
    // both lines is one receipt).
    const twoLines = orderProgress(supply({ incoming: [partial, { ...partial, qty: 2, orderedQty: 10, receivedQty: 8, receipts: [{ date: "2026-12-01", code: "PN-1", qty: 5 }, { date: "2026-12-02", code: "PN-2", qty: 3 }] }] }), "chai");
    expect(twoLines.lead).toBe("1 đơn đang chờ nhận");
    expect(twoLines.open.map((row) => [row.poCode, row.remaining, row.received, row.ordered, row.receipts])).toEqual([
      ["PO-1", 32, 28, 60, [{ date: "2026-12-01", code: "PN-1", qty: 25 }, { date: "2026-12-02", code: "PN-2", qty: 3 }]],
    ]);
    expect(receiptTotal(twoLines.open[0].receipts, twoLines.open[0].received)).toEqual({ label: "Tổng đã nhận", value: 28 });
    // A line without its progress: no made-up total for the order.
    expect(orderProgress(supply({ incoming: [partial, order({ qty: 4 })] })).open.map((row) => [row.remaining, row.received, row.ordered])).toEqual([[34, null, null]]);
    const several = orderProgress(supply({ incoming: [partial, order({ poId: "po-2", poCode: "PO-2", qty: 10, orderedQty: 10, receivedQty: 0 })] }), "chai");
    expect([several.lead, several.sub]).toEqual(["2 đơn đang chờ nhận · Còn chờ 40 chai", "Đã nhận 20/60 chai"]);
  });

  it("totals the receipts only when they make up what was received", () => {
    expect(receiptTotal([{ date: "2026-12-01", code: "PN-1", qty: 20 }], 20)).toEqual({ label: "Tổng đã nhận", value: 20 });
    expect(receiptTotal([{ date: "2026-12-01", code: "PN-1", qty: 12 }], 20)).toEqual({ label: "Đã nhận qua các phiếu hiển thị", value: 12 });
    expect(receiptTotal([{ date: "2026-12-01", code: "PN-1", qty: 12 }], null).label).toBe("Đã nhận qua các phiếu hiển thị");
  });

  it("says how the stock goes after each day goods land, each group up to the next one", () => {
    const stock = [7, 4, 1, 0, 0, 27, 24, 21, 18, 15, 12, 9, 6, 3, 0];
    const one = afterLanding(supply({ incoming: [partial] }), projected(stock, [{ offset: 5, poCode: "PO-1", qty: 30, overdue: false }]));
    expect(groupsOf(one)).toEqual([["2026-12-08", 30, ["PO-1"], "Dự kiến hết hàng ngày 17/12 nếu không đặt thêm."]]);
    expect(one?.kind === "groups" && one.groups[0].sentence).toBe("Ngày giao đã ghi nhận.");
    // Two orders the same day: one group, the total of both.
    const two = afterLanding(supply({ incoming: [partial, order({ poId: "po-2", poCode: "PO-2", arrivalDate: "2026-12-08" })] }),
      projected(stock, [{ offset: 5, poCode: "PO-1", qty: 30, overdue: false }, { offset: 5, poCode: "PO-2", qty: 10, overdue: false }]));
    expect(groupsOf(two)).toEqual([["2026-12-08", 40, ["PO-1", "PO-2"], "Dự kiến hết hàng ngày 17/12 nếu không đặt thêm."]]);
    expect(two?.kind === "groups" && two.groups[0].sentence).toBeNull();
    // A next delivery: the run out is looked for only up to the day before it.
    const po5 = order({ poId: "po-5", poCode: "PO-5", arrivalDate: "2026-12-16" });
    const next = afterLanding(supply({ incoming: [partial, po5] }), projected([7, 4, 1, 0, 0, 27, 24, 21, 18, 15, 12, 9, 6, 3, 0], [{ offset: 5, poCode: "PO-1", qty: 30, overdue: false }, { offset: 13, poCode: "PO-5", qty: 5, overdue: false }]));
    expect(groupsOf(next)).toEqual([
      ["2026-12-08", 30, ["PO-1"], "Chưa dự kiến hết hàng trước đợt nhận tiếp theo ngày 16/12."],
      ["2026-12-16", 5, ["PO-5"], "Dự kiến hết hàng ngày 17/12 nếu không đặt thêm."],
    ]);
    const before = afterLanding(supply({ incoming: [partial, po5] }), projected([7, 4, 1, 0, 0, 6, 3, 0, 0, 0, 0, 0, 0, 3, 0], [{ offset: 5, poCode: "PO-1", qty: 30, overdue: false }, { offset: 13, poCode: "PO-5", qty: 5, overdue: false }]));
    expect(groupsOf(before)?.[0]).toEqual(["2026-12-08", 30, ["PO-1"], "Dự kiến hết hàng ngày 10/12, trước đợt nhận tiếp theo ngày 16/12."]);
    // Lasting to the end of the projected days.
    expect(groupsOf(afterLanding(supply({ incoming: [partial] }), projected([7, 4, 30, 27, 24], [{ offset: 2, poCode: "PO-1", qty: 30, overdue: false }]))))
      .toEqual([["2026-12-05", 30, ["PO-1"], "Chưa dự kiến hết hàng đến hết ngày 07/12 (hết kỳ dự báo)."]]);
  });

  it("runs out only on an empty day with demand, and calls a landing day short only when the server counted a shortage", () => {
    const arrival = [{ offset: 2, poCode: "PO-1", qty: 3, overdue: false }];
    // Empty, but nothing to sell those days: not run out.
    expect(groupsOf(afterLanding(supply({ incoming: [partial] }), projected([7, 4, 3, 0, 0], arrival, { demand: [3, 3, 4, 0, 0] })))?.[0]).toEqual(["2026-12-05", 3, ["PO-1"], "Chưa dự kiến hết hàng đến hết ngày 07/12 (hết kỳ dự báo)."]);
    expect(groupsOf(afterLanding(supply({ incoming: [partial] }), projected([7, 4, 0, 0], arrival)))?.[0]).toEqual(["2026-12-05", 3, ["PO-1"], "Ngay ngày nhận, tồn có thể bán dự kiến về 0 vào cuối ngày."]);
    expect(groupsOf(afterLanding(supply({ incoming: [partial] }), projected([7, 4, 0, 0], arrival, { shortage: [{ fromOffset: 2, toOffset: 3, units: 4 }] })))?.[0])
      .toEqual(["2026-12-05", 3, ["PO-1"], "Lượng nhận vẫn chưa đủ đáp ứng nhu cầu trong ngày."]);
  });

  it("says where each day comes from, the orders past the projected days, and nothing when the two were read on different days", () => {
    const late = order({ overdue: true, arrivalDate: "2026-12-01" });
    const view = afterLanding(supply({ incoming: [late] }), projected([7, 14, 11, 8], [{ offset: 1, poCode: "PO-1", qty: 10, overdue: true }]));
    expect(view?.kind === "groups" && [view.groups[0].sentence, view.groups[0].orders[0].source]).toEqual(["Đơn quá ngày giao được tạm tính về sớm nhất ngày 04/12.", "Đơn quá ngày giao, ngày nhận tạm tính"]);
    const guess = afterLanding(supply({ incoming: [{ ...late, estimatedArrival: true }] }), projected([7, 14, 11, 8], [{ offset: 1, poCode: "PO-1", qty: 10, overdue: true }]));
    expect(guess?.kind === "groups" && guess.groups[0].sentence).toBe("Đã qua ngày nhận ước tính; hệ thống tạm tính hàng về ngày 04/12.");
    const far = afterLanding(supply({ incoming: [partial, order({ poId: "po-2", poCode: "PO-2", arrivalDate: "2027-01-30" })] }),
      projected([7, 4, 30, 27], [{ offset: 2, poCode: "PO-1", qty: 30, overdue: false }, { offset: 58, poCode: "PO-2", qty: 10, overdue: false }]));
    expect(far?.kind === "groups" && far.outside).toBe("Ngày nhận của đơn PO-2 nằm ngoài kỳ dự báo, chưa tính được tình hình sau nhận.");
    expect(afterLanding(supply({ incoming: [partial] }), projected([7, 4, 30, 27], [{ offset: 2, poCode: "PO-1", qty: 30, overdue: false }], { startDate: "2026-12-02" }))).toEqual({ kind: "mismatch", reason: "day" });
    // Read the same day, yet not agreeing: an order the line has and the list does not, or one due within its days it leaves out.
    expect(afterLanding(supply({ incoming: [partial] }), projected([7, 4, 30, 27], [{ offset: 2, poCode: "PO-7", qty: 30, overdue: false }]))).toEqual({ kind: "mismatch", reason: "data" });
    expect(afterLanding(supply({ incoming: [partial, order({ poId: "po-2", poCode: "PO-2", arrivalDate: "2026-12-05" })] }), projected([7, 4, 30, 27, 24, 21, 18, 15], [{ offset: 5, poCode: "PO-1", qty: 30, overdue: false }]))).toEqual({ kind: "mismatch", reason: "data" });
    // One due after the projected days and left out: said to be outside, not a mismatch.
    const left = afterLanding(supply({ incoming: [partial, order({ poId: "po-2", poCode: "PO-2", arrivalDate: "2027-01-30" })] }), projected([7, 4, 30, 27], [{ offset: 2, poCode: "PO-1", qty: 30, overdue: false }]));
    expect(left?.kind === "groups" && left.outside).toBe("Ngày nhận của đơn PO-2 nằm ngoài kỳ dự báo, chưa tính được tình hình sau nhận.");
    expect(afterLanding(supply({ incoming: [partial] }), null)).toBeNull();
  });

  it("says both days for an order due today but counted from tomorrow, without calling it late, and adds the lines of one order", () => {
    const today = order({ arrivalDate: "2026-12-03", orderedQty: 10, receivedQty: 0 });
    expect(orderProgress(supply({ incoming: [today] })).open[0]).toMatchObject({ status: "WAITING", date: { label: "Dự kiến nhận", value: "03/12", note: null } });
    const view = afterLanding(supply({ incoming: [today] }), projected([7, 14, 11, 8], [{ offset: 1, poCode: "PO-1", qty: 10, overdue: false }]));
    expect(view?.kind === "groups" && [view.groups[0].day, view.groups[0].sentence]).toEqual(["2026-12-04", "Đơn có ngày giao 03/12. Khi tính tồn kho dự kiến, hệ thống tạm tính hàng về ngày 04/12."]);
    const guess = afterLanding(supply({ incoming: [{ ...today, estimatedArrival: true }] }), projected([7, 14, 11, 8], [{ offset: 1, poCode: "PO-1", qty: 10, overdue: false }]));
    expect(guess?.kind === "groups" && guess.groups[0].sentence).toBe("Đơn có ngày nhận ước tính 03/12. Khi tính tồn kho dự kiến, hệ thống tạm tính hàng về ngày 04/12.");
    const lines = afterLanding(supply({ incoming: [order({ qty: 4 }), order({ qty: 6 })] }), projected([7, 4, 13, 10], [{ offset: 2, poCode: "PO-1", qty: 4, overdue: false }, { offset: 2, poCode: "PO-1", qty: 6, overdue: false }]));
    expect(lines?.kind === "groups" && lines.groups.map((group) => [group.total, group.orders.map((o) => [o.poCode, o.qty]), group.sentence])).toEqual([[10, [["PO-1", 10]], "Ngày giao đã ghi nhận."]]);
  });

  it("offers closing the rest short only for an overdue order that is already partly received", () => {
    const overduePartial = { ...partial, overdue: true };
    const view = orderProgress(supply({ state: "ORDER_PARTIAL", onOrder: 30, incoming: [overduePartial, order({ poId: "po-2", poCode: "PO-2", overdue: true })] }), "chai");
    // Both overdue: by their own day, the earlier first.
    expect(view.open.map((row) => [row.poCode, row.closeHint])).toEqual([["PO-2", false], ["PO-1", true]]);
    expect(closeShortOrder(supply({ incoming: [overduePartial] }))?.poCode).toBe("PO-1");
    expect(closeShortOrder(supply({ incoming: [partial] }))).toBeNull();
    expect(closeShortOrder(supply({ incoming: [order({ overdue: true })] }))).toBeNull();
  });
});

describe("the forecast compared with the usual days, and a large checked error", () => {
  const reference = (d28: number) => ({ reference: { method: "WEEKDAY_MEAN" as const, daily: [], totals: { d7: d28 / 4, d14: d28 / 2, d28 } } });
  it("sets the forecast against what sold and the usual sales each on its own, and says the days out of stock without blaming the gap on them", () => {
    const out = salesOutlook(forecast({ ...reference(175), stockoutDays28: 6, unknownStockoutDays28: 0 }, { totals: { d7: 32, d14: 64, d28: 127.6 } }, { asOf: "2026-11-29" }));
    // What sold over days out of stock is no base: only the usual sales are compared.
    expect([out.pastCompare, out.usual?.compare?.text]).toEqual([null, "Dự kiến ít hơn 27%"]);
    expect(out.stockout).toBe("Có 6 ngày hết hàng trong kỳ này, nên số bán ghi nhận có thể thấp hơn nhu cầu thực tế.");
    // Sold 22 in the last 28 days, 13,2 ahead, usual 10,9: less than lately, yet more than usual; shares from the figures shown.
    const hoodie = salesOutlook(forecast({ ...reference(10.86), stockoutDays28: 0, unknownStockoutDays28: 0 }, { totals: { d7: 3.4, d14: 6.7, d28: 13.24 } }, { asOf: "2026-11-28", history: Array.from({ length: 28 }, (_, index) => ({ day: `2026-11-${String(index + 1).padStart(2, "0")}`, units: index < 22 ? 1 : 0 })) }));
    expect([hoodie.pastCompare?.text, hoodie.usual?.compare?.text, hoodie.usual?.total]).toEqual(["Dự kiến ít hơn 40%", "Dự kiến nhiều hơn 21%", 10.86]);
  });
  it("does not call a forecast reliable when its checked weeks were off by half of what sold or more", () => {
    const weeks = [1, 2, 3].map((n) => ({ asOf: `2026-11-0${n}`, days: 7, actual: 10, model: 16.4, mean28: 12 }));
    const off = forecast({ backtest: { count: 3, weeks, model: { wape: 0.64, bias: 0.64 }, mean28: { wape: 0.2, bias: 0.2 } } as never });
    expect(forecastTrust(off)).toMatchObject({ tone: "limited", label: "Cần lưu ý sai lệch", reasons: [
      "Các tuần gần đây dự báo còn lệch nhiều so với số bán thực tế (khoảng 64%).",
      "Dự báo cao hơn số bán thực tế ở 3/3 tuần đã kiểm tra (tổng cộng khoảng 64%).",
      "Mới kiểm tra trên 3 tuần.",
    ] });
    const check = (wape: number, soldPerWeek: number | null, weeks = 4) => ({ kind: "BACKTEST" as const, weeks, from: null, to: null, mae: null, bias: null, biasShare: null, wape, soldPerWeek });
    expect(forecastTrust(forecast(), {}, false, check(0.49, null, 6)).label).toBe("Chưa có cảnh báo sai lệch");
    // The forecast tab says the error and the short check in its lines already, so they are not repeated among the notes.
    const view = trustView(off, replayMetrics(off, 2));
    // Nor is the lean: the check line says by how much the total was off already.
    expect([view.label, view.notes, view.more]).toEqual(["Cần lưu ý sai lệch", [], []]);
  });

  it("lays out F2's first layer: the remark on the two bases, the recent level, the plan ahead measured or not", () => {
    const days = (units: number[]) => units.map((value, index) => ({ day: `2026-11-${String(index + 1).padStart(2, "0")}`, units: value }));
    // Usual 10,9 for 28 days, the last 28 days 22 sold with 3 days out of stock: 0,9 a day against 0,4.
    const events = [{ id: "christmas", date: "2026-12-24", daysFromOrigin: 21 }, { id: "tet", date: "2027-02-06", daysFromOrigin: 43 }];
    const rising = forecast({ ...reference(10.9), stockoutDays28: 3, unknownStockoutDays28: 0, events }, { totals: { d7: 3.4, d14: 6.7, d28: 13.2 } }, { history: days([...Array(25).fill(0.88), 0, 0, 0]) });
    const level = recentLevel(rising)!;
    expect([level.significant, plain(level.text)]).toEqual([true, "Những ngày còn hàng trong 28 ngày qua, mặt hàng bán trung bình 0,9 cái/ngày, cao hơn mức bán ngày thường là 0,4 cái/ngày."]);
    // Within 10%: not in the first layer, still worked out for the detail.
    expect(recentLevel(forecast({ ...reference(10.9), stockoutDays28: 0, unknownStockoutDays28: 0 }, {}, { history: days(Array(28).fill(0.4)) }))).toMatchObject({ significant: false });
    // "The days in stock" needs every one of the 28 days verified: not with days the ledger could not tell, nor on an older result.
    expect(recentLevel(forecast({ ...reference(10.9), stockoutDays28: 3, unknownStockoutDays28: 2 }, {}, { history: days(Array(28).fill(0.4)) }))).toBeNull();
    expect(recentLevel(forecast({ ...reference(10.9), stockoutDays28: 3 }, {}, { history: days(Array(28).fill(0.4)) }))).toBeNull();
    // The Tết 43 days ahead is beyond the 28 days and left out; one measured event under 3% is named.
    expect(planText(rising)).toBe("Không có khuyến mãi hay ngày nghỉ trong kỳ dự báo. Kỳ dự báo có Đêm Giáng sinh (24/12), nhưng hệ thống chưa có ước tính riêng về mức ảnh hưởng của dịp này.");
    expect(planText(forecast({}))).toBe("Không có khuyến mãi, dịp lễ hay ngày nghỉ trong kỳ dự báo.");
    const closedDays = { closedRanges: [{ from: "2026-12-10", to: "2026-12-11", note: null }] };
    expect(planText(forecast({ drivers: [{ key: "promotion", effect: 0.01 }, { key: "closure", effect: -0.02 }] } as Partial<Details>, {}, closedDays)))
      .toBe("Không có dịp lễ trong kỳ dự báo. Trong các yếu tố đã đo được (khuyến mãi, lịch nghỉ 10–11/12), chưa có yếu tố nào ảnh hưởng từ 3% trở lên.");
    // Closed days without a share from the model: not estimated.
    expect(planText(forecast({ drivers: [{ key: "promotion", effect: 0.01 }] } as Partial<Details>, {}, closedDays)))
      .toBe("Không có dịp lễ trong kỳ dự báo. Khuyến mãi chỉ ảnh hưởng nhẹ đến dự báo (dưới 3%). Kỳ dự báo có lịch nghỉ 10–11/12, nhưng hệ thống chưa có ước tính riêng về mức ảnh hưởng của yếu tố này.");
    // Not measured is not small.
    expect(planText(forecast({ selectionReason: "LOW_VOLUME", events }))).toBe("Không có khuyến mãi hay ngày nghỉ trong kỳ dự báo. Kỳ dự báo có Đêm Giáng sinh (24/12). Hệ thống chưa có ước tính riêng về mức ảnh hưởng của dịp này.");
    // Several events are measured together, so they are named as one item.
    const two = [{ id: "christmas", date: "2026-12-24", daysFromOrigin: 21 }, { id: "new_year", date: "2027-01-01", daysFromOrigin: 29 }];
    expect(planText(forecast({ drivers: [{ key: "promotion", effect: 0.01 }], events: two } as Partial<Details>, {}, { asOf: "2026-12-05" })))
      .toBe("Không có ngày nghỉ trong kỳ dự báo. Khuyến mãi chỉ ảnh hưởng nhẹ đến dự báo (dưới 3%). Kỳ dự báo có các dịp lễ Đêm Giáng sinh (24/12), Tết Dương lịch (01/01), nhưng hệ thống chưa có ước tính riêng về mức ảnh hưởng của các dịp này.");
    // A result stored without abc-ml's measures: the same, nothing breaks.
    const stored = forecast({ events: [two[0]], drivers: undefined } as unknown as Partial<Details>);
    expect(planText(stored)).toBe("Không có khuyến mãi hay ngày nghỉ trong kỳ dự báo. Kỳ dự báo có Đêm Giáng sinh (24/12), nhưng hệ thống chưa có ước tính riêng về mức ảnh hưởng của dịp này.");
    expect(forecastFactors(stored).rows.map((row) => row.unmeasured)).toEqual([true]);
    expect(planText(null)).toBeNull();
  });

  it("F2 note: only what the model reads beyond what is measured, when the forecast stands apart from a valid base", () => {
    const cmp = (kind: "MORE" | "LESS" | "EQUAL") => ({ kind, share: null, text: "" });
    const outlook = (past: ReturnType<typeof cmp> | null, usual: ReturnType<typeof cmp> | null) => ({ ...salesOutlook(forecast()), pastCompare: past, usual: usual ? { total: 10, compare: usual } : null });
    const limit = "Mô hình còn dựa trên diễn biến bán hàng trước đây. Hệ thống chưa xác định riêng được mức ảnh hưởng của các thông tin này.";
    expect(forecastLimit(outlook(cmp("EQUAL"), cmp("LESS")), true)).toBe(limit);
    expect(forecastLimit(outlook(cmp("EQUAL"), cmp("EQUAL")), true)).toBeNull();
    expect(forecastLimit(outlook(null, cmp("LESS")), false)).toBeNull();
    expect(forecastLimit(outlook(null, null), true)).toBeNull();
    // Sold over days out of stock: no base, so a gap from it never leads to the note.
    const out = salesOutlook(forecast({ stockoutDays28: 10, unknownStockoutDays28: 0, reference: { method: "WEEKDAY_MEAN", daily: [], totals: { d7: 21, d14: 42, d28: 84 } } }, {}, { asOf: "2026-11-29" }));
    expect(forecastLimit(out, true)).toBeNull();
  });

  it("weighs a large error against how much a product selling a few units a week swings by chance alone", () => {
    const check = (wape: number, soldPerWeek: number | null, weeks = 4) => ({ kind: "BACKTEST" as const, weeks, from: null, to: null, mae: null, bias: null, biasShare: null, wape, soldPerWeek });
    // Chance alone gives about 38% at 4,3 a week: 74,7% is about twice that, so the error is large.
    expect(checkVerdict(check(0.747, 13 / 3, 3))).toBe("LARGE");
    // At 3 a week chance gives about 46%, so 60% is not clearly beyond it.
    expect(checkVerdict(check(0.6, 3))).toBeNull();
    expect(forecastTrust(forecast(), {}, false, check(0.6, 3, 6))).toMatchObject({ label: "Chưa có cảnh báo sai lệch", reasons: [] });
    // At 200 a week the 50% line decides, as before.
    expect(checkVerdict(check(0.5, 200))).toBe("LARGE");
    expect(checkVerdict(check(0.45, 200))).toBeNull();
    // Without the weeks only the share is read.
    expect(checkVerdict(check(0.5, null))).toBe("LARGE");
    // Fewer than 10 units over the weeks checked: nothing can be said either way.
    expect(checkVerdict(check(0.2, 2))).toBe("FEW_UNITS");
    expect(forecastTrust(forecast(), {}, false, check(0.9, 2))).toMatchObject({ label: "Chưa đủ dữ liệu kiểm chứng", reasons: ["Số bán trong các tuần kiểm chứng còn quá ít để đánh giá độ chính xác.", "Mới kiểm tra trên 4 tuần."] });
    // A lean of 20% or more, on the same side in 3 of 4 weeks or more, is a miss to point out; 2 of 4 is not.
    const lean = (biasShare: number, sameSide: number) => ({ kind: "BACKTEST" as const, weeks: 4, from: null, to: null, mae: 2, bias: null, wape: 0.3, soldPerWeek: 10, biasShare, sameSide });
    expect(forecastTrust(forecast(), {}, false, lean(-0.25, 3)).label).toBe("Cần lưu ý sai lệch");
    expect(forecastTrust(forecast(), {}, false, lean(-0.25, 2)).label).toBe("Cần theo dõi thêm");
    expect(forecastTrust(forecast(), {}, false, lean(-0.15, 4)).label).toBe("Cần theo dõi thêm");
    // The suggested quantity is doubted for a miss or a doubt of its own, not for a check that is only short or not run yet.
    expect(doubtsQuantity(forecastTrust(forecast(), {}, false, lean(-0.25, 3)))).toBe(true);
    expect(doubtsQuantity(forecastTrust(forecast(), {}, false, check(0.3, 20)))).toBe(false);
    expect(doubtsQuantity(forecastTrust(forecast()))).toBe(false);
    expect(doubtsQuantity(forecastTrust(forecast(null, { confidence: "LOW" })))).toBe(true);
    expect(doubtsQuantity(forecastTrust(checked()))).toBe(false);
    expect(chanceError(5)).toBeCloseTo(0.357, 3);
  });

  it("explains, in the forecast's footnote, that a high error comes from a handful of units sold a week", () => {
    const base = { kind: "BACKTEST" as const, weeks: 4, from: null, to: null, bias: null, biasShare: null };
    expect(fewSalesNote({ ...base, mae: 2.3, wape: 0.487, soldPerWeek: 4.75 })).toBe(
      "Tỷ lệ sai số là 49%. Do mặt hàng bán ít, chênh lệch vài cái cũng có thể tạo ra tỷ lệ sai số cao. Nên xem thêm mức lệch mỗi tuần và xu hướng sai lệch.",
    );
    expect(fewSalesNote({ ...base, mae: 1, wape: 0.2, soldPerWeek: 5 })).toBeNull();
    expect(fewSalesNote({ ...base, mae: 12, wape: 0.4, soldPerWeek: 30 })).toBeNull();
    expect(fewSalesNote({ ...base, mae: null, wape: 0.5, soldPerWeek: null })).toBeNull();
    expect(fewSalesNote(null)).toBeNull();
  });
});
