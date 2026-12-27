import { describe, expect, it } from "vitest";

import type { ForecastDetail, ForecastDetails } from "@/api/ai-insights";
import {
  driverBars, forecastHeadline, modelFacts, methodChoiceNote, productMethodRows, productMethodSummary, checkedSpan, technicalFacts, bestMethodLine,
} from "@/pages/ai-insights/today/forecast-model";

const detail = (details: Partial<ForecastDetails> = {}, forecast: Partial<ForecastDetail["forecast"]> = {}): ForecastDetail => ({
  asOf: "2026-12-10", stale: false, status: "OK", history: [],
  forecast: {
    model: "LIGHTGBM_V2", dailyRate: 2, totals: { d7: 10, d14: 27, d28: 40 }, wape: null, confidence: "HIGH", seriesDays: 90,
    details: { quantiles: null, drivers: [], events: [], selectionReason: "MODEL", backtest: null, warnings: [], ...details },
    ...forecast,
  },
});

const usual = { reference: { method: "WEEKDAY_MEAN" as const, daily: Array(28).fill(2), totals: { d7: 10, d14: 20, d28: 40 } } };

describe("the one-line forecast of the alert tab", () => {
  it("gives the next 14 days beside the usual sales and how sure it is", () => {
    expect(forecastHeadline(detail(usual))).toBe("Dự kiến bán 27 sản phẩm trong 14 ngày tới (mức bán thường lệ 20, cao hơn 35%). Độ chắc chắn: tương đối chắc.");
    expect(forecastHeadline(detail({}, { confidence: null }))).toBe("Dự kiến bán 27 sản phẩm trong 14 ngày tới. Độ chắc chắn: chưa đánh giá được.");
  });

  it("says nothing without a forecast", () => {
    expect(forecastHeadline(null)).toBeNull();
    expect(forecastHeadline({ ...detail(), status: "INSUFFICIENT_DATA" })).toBeNull();
  });
});

describe("the methods scored on the product's own past weeks", () => {
  const backtest = (extra: Partial<NonNullable<ForecastDetails["backtest"]>> = {}): NonNullable<ForecastDetails["backtest"]> => ({
    count: 4, model: { wape: 0.3, bias: 0.1 }, mean28: { wape: 0.35 },
    simple: { weekday: { wape: 0.32, bias: -0.05 }, ses: { wape: 0.5, bias: 0.2 }, croston: null },
    ...extra,
  });

  it("puts the forecast as served first when it was scored, and names the bare model apart from it", () => {
    const rows = productMethodRows(backtest({ served: { wape: 0.28, bias: 0.02 } }), "MODEL")!;
    expect(rows.map((row) => [row.method, row.wape, row.inUse, row.best])).toEqual([
      ["SERVED", 0.28, true, true], ["MODEL", 0.3, false, false], ["WEEKDAY_MEAN", 0.32, false, false],
      ["MEAN_28", 0.35, false, false], ["SES", 0.5, false, false],
    ]);
    expect(rows[1].label).toBe("Mô hình AI gốc");
    expect(rows[3].bias).toBe(0); // the 28-day mean carries no bias
    expect(productMethodSummary(rows, 4)).toBe(
      "Trong 4 tuần được kiểm tra, dự báo đang dùng có tỷ lệ sai số khoảng 28%. Đây là sai số thấp nhất trong các phương pháp được so sánh.",
    );
  });

  it("marks the 28-day mean in use for a product that is not on the model, and owns up when it is worse", () => {
    const rows = productMethodRows(backtest(), "LOW_VOLUME")!;
    expect(rows.find((row) => row.inUse)?.method).toBe("MEAN_28");
    expect(rows.find((row) => row.method === "MODEL")?.label).toBe("Mô hình AI");
    expect(productMethodSummary(rows, 2)).toBe(
      "Trong 2 tuần được kiểm tra, dự báo đang dùng có tỷ lệ sai số khoảng 35%.",
    );
  });

  it("says when a method the forecast does not choose between scored best", () => {
    const rows = productMethodRows(backtest({ model: { wape: 0.4, bias: 0 } }), "MODEL")!;
    // The lower method is not named in the lead: the note under it says why the forecast keeps its own.
    expect(productMethodSummary(rows, 6, checkedSpan([{ asOf: "2026-12-17" }, { asOf: "2026-11-26" }]))).toBe(
      "Trong 6 tuần được kiểm tra (27/11/2026–24/12/2026), dự báo đang dùng có tỷ lệ sai số khoảng 40%.",
    );
    expect(checkedSpan([])).toBeNull();
    // Why the model stays is said as the system really chooses: the weekday mean is only compared.
    expect(methodChoiceNote(rows, 6, true, null)).toEqual({
      title: "Vì sao vẫn dùng mô hình AI?",
      text: "Mức bán ngày thường có sai số thấp hơn trong 6 tuần được kiểm tra, nhưng hệ thống chỉ dùng phương pháp này để đối chiếu, chưa dùng để dự báo. Mô hình AI còn tính được khuyến mãi, dịp lễ, ngày nghỉ, thay đổi giá bán và các điều chỉnh riêng của cửa hàng; phương pháp này không xét các yếu tố đó.",
    });
  });

  it("says a lower error on few sales may be chance, and that the 28-day mean never replaces the model for its error", () => {
    // The hoodie: SES 31% against 48.7% as served, on 4 weeks of 4.8 sold: chance alone swings about 36%.
    const hoodie = productMethodRows(backtest({ served: { wape: 0.487, bias: -0.487 }, model: { wape: 0.536, bias: -0.52 }, simple: { ses: { wape: 0.31, bias: -0.2 } } }), "MODEL")!;
    expect(methodChoiceNote(hoodie, 4, true, 4.8)?.text).toBe(
      "Làm mượt mũ (SES) có sai số thấp hơn trong 4 tuần được kiểm tra, nhưng hệ thống chỉ dùng phương pháp này để đối chiếu, chưa dùng để dự báo. Chênh lệch sai số trong các tuần kiểm tra còn nằm trong mức dao động mà hệ thống ước tính, nên chưa đủ căn cứ để kết luận phương pháp có sai số thấp hơn sẽ tiếp tục tốt hơn. Mô hình AI còn tính được khuyến mãi, dịp lễ, ngày nghỉ, thay đổi giá bán và các điều chỉnh riêng của cửa hàng; phương pháp này không xét các yếu tố đó.",
    );
    // Many sold: the gap is no chance, but four weeks are still too few to settle it.
    expect(methodChoiceNote(hoodie, 4, true, 100)?.text).toContain("Mới kiểm tra 4 tuần nên chưa đủ để kết luận phương pháp này sẽ tiếp tục dự báo tốt hơn.");
    const mean = productMethodRows(backtest({ model: { wape: 0.4, bias: 0 }, mean28: { wape: 0.3 }, simple: { weekday: { wape: 0.35, bias: 0 } } }), "MODEL")!;
    expect(methodChoiceNote(mean, 6, true, null)?.text).toMatch(/^Trung bình 28 ngày có sai số thấp hơn trong 6 tuần được kiểm tra, nhưng hệ thống chỉ chuyển sang trung bình 28 ngày khi mặt hàng thiếu dữ liệu hoặc bán quá ít/);
    // A product on the 28-day mean: the question is why not the lower one, and the model's factors are not claimed.
    const fallback = productMethodRows(backtest({ simple: { ses: { wape: 0.2, bias: 0 } } }), "LOW_VOLUME")!;
    expect(methodChoiceNote(fallback, 4, false, null)).toEqual({
      title: "Vì sao không dùng Làm mượt mũ (SES)?",
      text: "Làm mượt mũ (SES) có sai số thấp hơn trong 4 tuần được kiểm tra, nhưng hệ thống chỉ dùng phương pháp này để đối chiếu, chưa dùng để dự báo. Mới kiểm tra 4 tuần nên chưa đủ để kết luận phương pháp này sẽ tiếp tục dự báo tốt hơn.",
    });
    // Nothing to say when the method in use scored lowest.
    expect(methodChoiceNote(productMethodRows(backtest({ served: { wape: 0.1, bias: 0 } }), "MODEL")!, 4, true, null)).toBeNull();
  });

  it("compares nothing without scores or with a single method", () => {
    expect(productMethodRows(null, "MODEL")).toBeNull();
    expect(productMethodRows(backtest({ count: 0 }), "MODEL")).toBeNull();
    expect(productMethodRows(backtest({ simple: undefined }), "MODEL")).toBeNull();
    expect(productMethodRows(backtest({ mean28: null, simple: {} }), "MODEL")).toBeNull();
  });
});

describe("the factors and facts", () => {
  it("keeps only the factors it can name, and the factor days only when one moved", () => {
    expect(driverBars(detail({ drivers: [{ key: "promotion", effect: 0.2 }, { key: "trend", effect: -0.1 }, { key: "closure", effect: -0.16 }] }).forecast.details)).toEqual([
      { key: "promotion", label: "Khuyến mãi sắp tới (14 ngày)", effect: 0.2 },
      { key: "closure", label: "Ngày cửa hàng nghỉ (28 ngày)", effect: -0.16 },
    ]);
  });

  it("states the model, how sure it is and what it was told, and folds the codes into the technical facts", () => {
    const facts = modelFacts(detail({
      quantiles: { d7: { p05: 0, p10: 5, p25: 0, p50: 0, p75: 0, p90: 9, p95: 0 }, d14: { p05: 0, p10: 18, p25: 0, p50: 0, p75: 0, p90: 36, p95: 0 }, d28: { p05: 0, p10: 20, p25: 0, p50: 0, p75: 0, p90: 60, p95: 0 } },
      modelCategory: { category: "ao_thun", sector: "fashion", source: "PRODUCT_NAME" },
      correction: { scale: 0.7, reason: "APPLIED", windows: 2, medianRatio: 0.6 },
    }));
    expect(facts).toEqual([
      { label: "Cách dự báo", value: "Mô hình AI (LightGBM) học từ dữ liệu bán của nhiều cửa hàng mô phỏng" },
      { label: "Độ chắc chắn", value: "tương đối chắc · khoảng 80% của 14 ngày tới rộng bằng 67% số dự báo" },
      { label: "Lịch sử dùng để dự báo", value: "90 ngày bán" },
      { label: "Nhóm hàng mô hình hiểu", value: "Áo thun (nhận ra từ tên sản phẩm)" },
      { label: "Chỉnh mức theo lần trước", value: "nhân 0,7 (dựa trên 2 tuần)" },
    ]);
    expect(modelFacts(detail({ selectionReason: "LOW_VOLUME" }))[0].value).toBe("Mức bán trung bình 28 ngày gần nhất");
    expect(technicalFacts(detail({ warnings: ["PROMOTION_DEPTH_CLIPPED", "SOMETHING_NEW"] }))).toEqual([
      { label: "Dữ liệu bán tính đến", value: "10/12/2026" },
      { label: "Mã cách dự báo", value: "LIGHTGBM_V2" },
      { label: "Lý do chọn cách dự báo", value: "MODEL" },
      { label: "Lưu ý của dịch vụ", value: "Mức giảm giá dự kiến sâu hơn mức mô hình từng học; dự báo tính ở mức sâu nhất đã học." },
      { label: "Lưu ý của dịch vụ", value: "SOMETHING_NEW" },
    ]);
  });
});

describe("the lowest error of the methods, ties as shown", () => {
  const row = (label: string, wape: number, inUse = false, best = false) => ({ method: label, label, sub: null, wape, bias: 0, inUse, best, explain: { what: "", use: "", how: "" } }) as never;
  it("says the forecast in use is among the lowest when it ties, names tied others together, and gives the caution only once", () => {
    expect(bestMethodLine([row("A", 0.292, true, true), row("B", 0.291)])).toBe("Dự báo đang dùng nằm trong nhóm có tỷ lệ sai số thấp nhất trong kỳ này. Kết quả chỉ phản ánh các tuần đã kiểm tra.");
    expect(bestMethodLine([row("A", 0.28, true, true), row("B", 0.3)])).toBe("Dự báo đang dùng có tỷ lệ sai số thấp nhất trong kỳ này. Kết quả chỉ phản ánh các tuần đã kiểm tra.");
    expect(bestMethodLine([row("Croston-SBA", 0.481, false, true), row("Trung bình 28 ngày", 0.484), row("AI", 0.62, true)]))
      .toBe("Croston-SBA và Trung bình 28 ngày có tỷ lệ sai số thấp nhất trong kỳ này. Tuy nhiên, kết quả chưa đủ để khẳng định các phương pháp này sẽ tiếp tục dự báo tốt hơn trong tương lai.");
    expect(bestMethodLine([row("Croston-SBA", 0.48, false, true), row("AI", 0.62, true)], false)).toBe("Croston-SBA có tỷ lệ sai số thấp nhất trong kỳ này.");
  });
});
