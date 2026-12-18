import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ForecastDetail, ForecastFactors, Insight, SupplyView } from "@/api/ai-insights";
import { forecastReasons, learnedLines, salesOutlook, trustVerdict } from "@/pages/ai-insights/today/forecast-summary";
import { actionStory, cardTodo, forecastTrust, otherProblems, reasonLines, spokenMoney, stockStory } from "@/pages/ai-insights/today/stock-summary";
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

describe("spokenMoney", () => {
  it("says money the way it is spoken", () => {
    expect([spokenMoney(950), spokenMoney(850_000), spokenMoney(1_250_000), spokenMoney(2_500_000_000)]).toEqual(["950", "850 nghìn", "1,3 triệu", "2,5 tỷ"]);
  });
});

describe("stockStory (K1, S-1 to S-3)", () => {
  it("S1-01 + S2-01: the day it runs out, when an order placed today lands, the shortage and the sales it may cost", () => {
    expect(plain(stockStory(finding()))).toBe("Còn 10 cái, mỗi ngày dự kiến bán khoảng 3 cái nên dự kiến hết hàng vào 06/12. Nếu đặt hôm nay, hàng dự kiến về ngày 11/12. Cửa hàng có thể thiếu hàng khoảng 5 ngày, bỏ lỡ khoảng 1,3 triệu đồng doanh thu.");
    expect(stockStory(finding())).toContain("**hết hàng vào 06/12**");
  });

  it("says the product's own unit, and a pace from the recent average as such", () => {
    expect(plain(stockStory(finding({ unitName: "Thỏi" })))).toMatch(/^Còn 10 thỏi, mỗi ngày dự kiến bán khoảng 3 thỏi/);
    expect(plain(stockStory(finding({ metrics: { ...finding().metrics, model: "MEAN_28" } })))).toMatch(/^Còn 10 cái, gần đây bán trung bình khoảng 3 cái mỗi ngày nên/);
  });

  it("S2-02, S2-09, S2-10: in time, an unknown lead time, and a shortage whose cost is not known", () => {
    expect(plain(stockStory(finding({ supply: supply({ gapDays: 0, restockInDays: 2 }) })))).toMatch(/Nếu đặt hôm nay, hàng dự kiến về ngày 05\/12, vẫn kịp trước khi hết hàng\.$/);
    const noLead = finding({ metrics: { stockAvailable: 10, dailyRate: 3, stockoutInDays: 3 }, supply: supply({ restockInDays: null }) });
    expect(plain(stockStory(noLead))).toMatch(/Chưa xác định được khi nào hàng có thể về nên chưa biết có kịp trước khi hết hàng hay không\.$/);
    expect(plain(stockStory(finding({ valueAtRisk: 0 })))).toMatch(/thiếu hàng khoảng 5 ngày\. Chưa đủ số liệu để ước tính doanh thu có thể bỏ lỡ\.$/);
    // Not shown to this person (or not set): the money is simply left out, never said as 0.
    expect(plain(stockStory(finding({ valueAtRisk: null })))).toMatch(/thiếu hàng khoảng 5 ngày\.$/);
  });

  it("S2-04 to S2-08: orders that fall short, come late, are overdue, have no date or come just in time", () => {
    const partial = finding({ supply: supply({ state: "ORDER_PARTIAL", onOrder: 10, incoming: [order()] }) });
    expect(plain(stockStory(partial))).toBe("Còn 10 cái, mỗi ngày dự kiến bán khoảng 3 cái nên lượng hàng hiện có dự kiến đủ bán đến 06/12. Hàng đang về chưa đủ đáp ứng số bán dự kiến. Cửa hàng có thể thiếu hàng khoảng 5 ngày, bỏ lỡ khoảng 1,3 triệu đồng doanh thu.");
    expect(plain(stockStory(finding({ supply: supply({ state: "ORDER_PARTIAL", onOrder: 10, gapDays: 0, incoming: [order()] }) }))))
      .toMatch(/Hàng đang về vẫn đủ bán trong thời gian gần, nhưng chưa đủ cho nhu cầu dự kiến trong thời gian tiếp theo\.$/);
    const late = finding({ supply: supply({ state: "ORDER_LATE", onOrder: 40, incoming: [order({ arrivalDate: "2026-12-09" })] }) });
    expect(plain(stockStory(late))).toMatch(/Hàng dự kiến về ngày 09\/12, sau thời điểm hết hàng\. Cửa hàng có thể thiếu hàng khoảng 5 ngày/);
    const overdue = finding({ supply: supply({ state: "ORDER_LATE", onOrder: 40, hasOverdueOrder: true, incoming: [order({ overdue: true, partlyReceived: true })] }) });
    expect(plain(stockStory(overdue))).toMatch(/Đơn PO-1 đã quá ngày giao và chưa nhận đủ hàng\. Thời gian thiếu hàng có thể kéo dài hơn dự kiến\.$/);
    const guessed = finding({ supply: supply({ state: "ORDER_LATE", onOrder: 40, incoming: [order({ estimatedArrival: true })] }) });
    expect(plain(stockStory(guessed))).toMatch(/Chưa xác định được khi nào hàng có thể về/);
    const tight = finding({ supply: supply({ state: "ORDER_TIGHT", onOrder: 40, gapDays: 0, incoming: [order()] }) });
    expect(plain(stockStory(tight))).toMatch(/Hàng dự kiến về ngày 05\/12, sát thời điểm hết hàng\. Nếu giao trễ, cửa hàng có thể không còn hàng để bán\.$/);
  });

  it("S1-02 to S1-06 and S2-03: out today, gone, unknown stock or pace", () => {
    expect(plain(stockStory(finding({ supply: supply({ stockoutInDays: 0 }) })))).toMatch(/^Còn 10 cái, mỗi ngày dự kiến bán khoảng 3 cái nên có thể hết ngay hôm nay\./);
    expect(plain(stockStory(finding({ supply: supply({ stockAvailable: 0, stockoutInDays: 0 }) }))))
      .toBe("Đã hết hàng, trong khi mỗi ngày thường bán khoảng 3 cái. Nếu đặt hôm nay, cửa hàng có thể phải chờ thêm 5 ngày mới có hàng bán, bỏ lỡ khoảng 1,3 triệu đồng doanh thu.");
    expect(plain(stockStory(finding({ metrics: {}, supply: supply({ stockAvailable: 0, dailyRate: null }) })))).toMatch(/^Đã hết hàng, nhưng chưa đủ số liệu để đánh giá ảnh hưởng đến việc bán hàng\./);
    expect(stockStory(finding({ supply: null, metrics: {} }))).toBe("Chưa xác định được số hàng còn trong kho.");
    expect(plain(stockStory(finding({ metrics: { stockAvailable: 10 }, supply: supply({ dailyRate: null, stockoutInDays: null }) })))).toMatch(/^Còn 10 cái, nhưng chưa đủ số liệu để biết khi nào sẽ hết hàng\./);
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
    expect(plain(actionStory(supply({ suggestion: suggestion() })))).toBe("Nên đặt 22 cái từ Nhà cung cấp A (khoảng 440 nghìn đồng), chậm nhất ngày 05/12 để hạn chế nguy cơ hết hàng.");
    expect(plain(actionStory(supply({ suggestion: suggestion({ orderByDate: "2026-12-03" }), gapDays: 4 }))))
      .toBe("Nên đặt ngay 22 cái từ Nhà cung cấp A (khoảng 440 nghìn đồng). Hỏi nhà cung cấp xem có thể giao sớm hơn không.");
    expect(plain(actionStory(supply({ stockAvailable: 0, suggestion: suggestion() })))).toBe("Nên đặt ngay 22 cái và ưu tiên nhà cung cấp có thể giao sớm nhất.");
    expect(actionStory(supply())).toBe("Nên nhập hàng, nhưng chưa đủ số liệu để gợi ý số lượng. Hãy kiểm tra số bán gần đây trước khi đặt.");
  });

  it("A-NOSUPPLIER, A-NOCOST, A-NOLEADTIME and A-LOWCONFIDENCE add to the action instead of replacing it", () => {
    expect(plain(actionStory(supply({ suggestion: suggestion({ supplierName: null }) })))).toBe("Nên đặt 22 cái, chậm nhất ngày 05/12. Hãy chọn nhà cung cấp có thể giao trước ngày hết hàng.");
    expect(plain(actionStory(supply({ suggestion: suggestion({ amount: 0 }) })))).toMatch(/từ Nhà cung cấp A, chậm nhất ngày 05\/12 để hạn chế nguy cơ hết hàng\. Chưa có giá nhập để tính chi phí\.$/);
    // A cost hidden from someone who may not see purchase prices is left out, not reported as missing.
    expect(plain(actionStory(supply({ suggestion: suggestion({ amount: null }) })))).toBe("Nên đặt 22 cái từ Nhà cung cấp A, chậm nhất ngày 05/12 để hạn chế nguy cơ hết hàng.");
    expect(plain(actionStory(supply({ suggestion: suggestion({ leadTimeDays: null }) })))).toMatch(/Hãy xác nhận thời gian giao với nhà cung cấp trước khi đặt\.$/);
    expect(plain(actionStory(supply({ suggestion: suggestion() }), "cái", { lowConfidence: true }))).toMatch(/Số lượng gợi ý dựa trên dự báo còn hạn chế\. Nên kiểm tra lại nhu cầu thực tế trước khi nhập\.$/);
  });

  it("A-PARTIAL, A-LATE, A-TIGHT, A-COVERED and A-NODATA", () => {
    expect(plain(actionStory(supply({ state: "ORDER_PARTIAL", onOrder: 10, incoming: [order()], suggestion: suggestion() })))).toBe("Nên đặt thêm 22 cái từ Nhà cung cấp A (khoảng 440 nghìn đồng), chậm nhất ngày 05/12.");
    expect(actionStory(supply({ state: "ORDER_PARTIAL", onOrder: 10, incoming: [order()] }))).toBe("Nên nhập thêm hàng, nhưng chưa đủ số liệu để xác định cần bổ sung bao nhiêu.");
    expect(plain(actionStory(supply({ state: "ORDER_LATE", onOrder: 10, incoming: [order()] })))).toBe("Nên liên hệ nhà cung cấp để đơn PO-1 được giao sớm hơn.");
    expect(plain(actionStory(supply({ state: "ORDER_LATE", onOrder: 10, incoming: [order({ overdue: true })] })))).toBe("Nên liên hệ nhà cung cấp để xác nhận lại ngày giao của đơn PO-1.");
    // Late and short at once: both actions.
    expect(plain(actionStory(supply({ state: "ORDER_LATE", onOrder: 10, incoming: [order()], suggestion: suggestion() }))))
      .toBe("Nên liên hệ nhà cung cấp để đơn PO-1 được giao sớm hơn. Ngoài ra, nên đặt thêm 22 cái từ Nhà cung cấp A (khoảng 440 nghìn đồng), chậm nhất ngày 05/12.");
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
      ["📦", "Hiện còn 10 cái có thể bán.", "Đã cập nhật"],
      ["📈", "Sắp tới dự kiến bán khoảng 3 cái mỗi ngày.", "Khá đáng tin"],
      ["🚚", "Có 10 cái đang về, dự kiến nhận ngày 05/12.", "Đã đặt"],
    ]);
    const incoming = (s: Partial<SupplyView>) => { const line = reasonLines(finding({ supply: supply(s) }), forecast())[2]; return [plain(line.text), line.trust.label]; };
    expect(incoming({ onOrder: 50, incoming: [order({ qty: 40, arrivalDate: "2026-12-08" }), order({ poId: "po-2" })] })).toEqual(["Có tổng cộng 50 cái đang về. Đợt gần nhất dự kiến nhận ngày 05/12.", "Đã đặt"]);
    expect(incoming({ onOrder: 10, hasOverdueOrder: true, incoming: [order({ overdue: true })] })).toEqual(["Đơn PO-1 đã quá ngày giao, chưa nhận đủ hàng.", "Quá hẹn"]);
    expect(incoming({ onOrder: 10, incoming: [order({ estimatedArrival: true })] })).toEqual(["Đã đặt 10 cái còn chờ nhận, nhưng chưa có ngày giao hàng dự kiến.", "Chưa có lịch giao"]);
    expect(incoming({})).toEqual(["Chưa có hàng đang về. Nếu đặt hôm nay, dự kiến nhận ngày 11/12.", "Ước tính"]);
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
    expect(otherProblems(["SLOW_MOVING"])).toEqual({ lead: "Mặt hàng này còn cảnh báo **bán chậm**.", hints: ["Mặt hàng có dấu hiệu bán chậm. Nên cân nhắc số lượng nhập để tránh tồn hàng lâu."] });
    const many = otherProblems(["EXPIRATION_RISK", "OVERSTOCK"]);
    expect(many.lead).toBe("Mặt hàng này còn **2 cảnh báo khác**: nguy cơ hết hạn, tồn kho dư.");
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
