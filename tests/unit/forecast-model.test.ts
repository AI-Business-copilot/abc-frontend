import { describe, expect, it } from "vitest";

import type { ForecastDetail, ForecastDetails } from "@/api/ai-insights";
import {
  driverBars, factorDays, forecastHeadline, modelFacts, productMethodRows, productMethodSummary, technicalFacts,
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
    expect(rows[1].label).toBe("Mô hình AI gốc (chưa áp yếu tố riêng)");
    expect(rows[3].bias).toBe(0); // the 28-day mean carries no bias
    expect(productMethodSummary(rows, 4)).toBe(
      "Trên 4 tuần gần nhất của sản phẩm này, dự báo đang dùng lệch 28% tổng số bán, sát hơn phương pháp mức bán ngày thường (32%).",
    );
  });

  it("marks the 28-day mean in use for a product that is not on the model, and owns up when it is worse", () => {
    const rows = productMethodRows(backtest(), "LOW_VOLUME")!;
    expect(rows.find((row) => row.inUse)?.method).toBe("MEAN_28");
    expect(rows.find((row) => row.method === "MODEL")?.label).toBe("Mô hình AI");
    expect(productMethodSummary(rows, 2)).toBe(
      "Trên 2 tuần gần nhất của sản phẩm này, dự báo đang dùng lệch 35% tổng số bán, kém hơn phương pháp mức bán ngày thường (32%). Mới có 2 tuần nên chỉ để tham khảo.",
    );
  });

  it("calls a gap of two points or less even", () => {
    const rows = productMethodRows(backtest({ model: { wape: 0.31, bias: 0 } }), "MODEL")!;
    expect(productMethodSummary(rows, 4)).toContain("tương đương phương pháp mức bán ngày thường (32%)");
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
    expect(factorDays(detail({ factorMultipliers: Array(28).fill(1) }))).toEqual([]);
    const moved = factorDays(detail({ factorMultipliers: [1.5, ...Array(27).fill(1)] }));
    expect(moved).toHaveLength(28);
    expect(moved[0]).toEqual({ date: "2026-12-11", value: 1.5 });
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
