import { describe, expect, it } from "vitest";

import type { ForecastDetail, MethodComparison } from "@/api/ai-insights";
import { methodExplanation, methodRows, methodSummary } from "@/pages/ai-insights/replenishment/forecast-methods";
import { buildDemandPlan, referenceNote, versusReference, versusText } from "@/pages/ai-insights/today/demand-table";

describe("the forecast next to the usual sales", () => {
  it("calls a small gap equal instead of leaving the owner to guess which number is right", () => {
    expect(versusReference(21, 20)).toEqual({ kind: "EQUAL" }); // within 10%
    expect(versusReference(3, 2)).toEqual({ kind: "EQUAL" }); // within one unit
    expect(versusReference(0, 0)).toEqual({ kind: "EQUAL" });
    expect(versusReference(27, 20)).toEqual({ kind: "HIGHER", share: 0.35 });
    expect(versusReference(14, 20)).toEqual({ kind: "LOWER", share: 0.3 });
    expect(versusReference(4, 0)).toEqual({ kind: "HIGHER", share: null });
    expect(versusText({ kind: "EQUAL" })).toBe("tương đương");
    expect(versusText({ kind: "HIGHER", share: 0.35 })).toBe("dự báo cao hơn 35%");
    expect(versusText({ kind: "HIGHER", share: null })).toBe("dự báo cao hơn");
  });

  const detail = (totals: { d7: number; d14: number; d28: number }, usual: { d7: number; d14: number; d28: number } | null, extra = {}): ForecastDetail => ({
    asOf: "2026-12-10", stale: false, status: "OK", history: [],
    forecast: {
      model: "LIGHTGBM_V2", dailyRate: totals.d28 / 28, totals, wape: null, confidence: "HIGH", seriesDays: 60,
      details: {
        quantiles: null, drivers: [], events: [], selectionReason: "MODEL", backtest: null, warnings: [],
        ...(usual ? { reference: { method: "WEEKDAY_MEAN" as const, daily: Array(28).fill(usual.d28 / 28), totals: usual } } : {}),
        ...extra,
      },
    },
  });

  it("puts the usual sales beside each window and explains the 14-day gap by the known reasons", () => {
    const plan = buildDemandPlan(detail({ d7: 10, d14: 27, d28: 40 }, { d7: 10.4, d14: 20, d28: 40 }));
    expect(plan?.rows.map((row) => [row.reference, row.versus?.kind])).toEqual([[10, "EQUAL"], [20, "HIGHER"], [40, "EQUAL"]]);

    const promoted = detail({ d7: 10, d14: 27, d28: 40 }, { d7: 10, d14: 20, d28: 40 }, { drivers: [{ key: "promotion", effect: 0.3 }] });
    expect(referenceNote(buildDemandPlan(promoted), promoted.forecast.details)).toBe(
      "Dự báo 14 ngày tới (27) cao hơn 35% mức bán thường lệ (20), chủ yếu do khuyến mãi sắp tới.",
    );
    const unexplained = detail({ d7: 5, d14: 14, d28: 30 }, { d7: 10, d14: 20, d28: 40 });
    expect(referenceNote(buildDemandPlan(unexplained), unexplained.forecast.details)).toBe(
      "Dự báo 14 ngày tới (14) thấp hơn 30% mức bán thường lệ (20), không do khuyến mãi hay ngày lễ, mà theo diễn biến bán gần đây mô hình nhận thấy.",
    );
    const same = detail({ d7: 10, d14: 21, d28: 40 }, { d7: 10, d14: 20, d28: 40 });
    expect(referenceNote(buildDemandPlan(same), same.forecast.details)).toBe("Dự báo 14 ngày tới (21) tương đương mức bán thường lệ (20).");
    // A product on the 28-day mean has no model to credit: the gap comes from how that mean is counted.
    const sparse = detail({ d7: 5, d14: 14, d28: 30 }, { d7: 10, d14: 20, d28: 40 }, { selectionReason: "LOW_VOLUME" });
    expect(referenceNote(buildDemandPlan(sparse), sparse.forecast.details)).toBe(
      "Dự báo 14 ngày tới (14) thấp hơn 30% mức bán thường lệ (20), vì sản phẩm chưa đủ dữ liệu cho AI nên dự báo đang dùng trung bình 28 ngày gần nhất (tính cả ngày khuyến mãi, không phân biệt thứ trong tuần).",
    );
  });

  it("shows no usual sales when an older forecast has none", () => {
    const old = detail({ d7: 10, d14: 20, d28: 40 }, null);
    expect(buildDemandPlan(old)?.rows.every((row) => row.reference === null && row.versus === null)).toBe(true);
    expect(referenceNote(buildDemandPlan(old), old.forecast.details)).toBeNull();
  });
});

describe("the shop's comparison of forecasting methods", () => {
  const comparison = (overrides: Partial<MethodComparison> = {}): MethodComparison => ({
    asOf: "2026-12-10", products: 30, weeks: 110, units: 900,
    methods: [
      { method: "MODEL", wape: 0.41, bias: 0.01 }, { method: "WEEKDAY_MEAN", wape: 0.44, bias: -0.08 },
      { method: "MEAN_28", wape: 0.45, bias: 0.02 }, { method: "CROSTON_SBA", wape: 0.46, bias: 0.02 }, { method: "SES", wape: 0.57, bias: 0.04 },
    ],
    versusReference: { better: 12, equal: 14, worse: 4 }, ...overrides,
  });

  it("leads with the model against the best simple method, then product by product", () => {
    expect(methodSummary(comparison())).toBe(
      "Mô hình AI sai lệch ít hơn phương pháp đơn giản tốt nhất (mức bán ngày thường) khoảng 7%. So với mức bán ngày thường, từng sản phẩm: AI sát hơn ở 12, tương đương ở 14, kém hơn ở 4 sản phẩm.",
    );
    const rows = methodRows(comparison());
    expect(rows[0]).toMatchObject({ label: "Mô hình AI", error: "41%", lean: "Không lệch hẳn", best: true });
    expect(methodSummary(comparison({ fallbackProducts: 6 }))).toMatch(/ 6 sản phẩm bán quá ít hoặc thiếu dữ liệu đang dùng trung bình 28 ngày thay cho AI\.$/);
    expect(rows[1].lean).toBe("−8% (thấp hơn)");
  });

  it("says so honestly when a simple method wins, and holds back with too few products", () => {
    const worse = comparison({ methods: [{ method: "MEAN_28", wape: 0.4, bias: 0 }, { method: "MODEL", wape: 0.44, bias: 0 }] });
    expect(methodSummary(worse)).toMatch(/^Mô hình AI đang sai lệch nhiều hơn trung bình 28 ngày khoảng 10%\./);
    expect(methodSummary(comparison({ products: 3 }))).toBeNull();
  });

  it("leads with the forecast as served once it is scored, and says what the shop's corrections changed", () => {
    const methods: MethodComparison["methods"] = [
      { method: "SERVED", wape: 0.3, bias: 0.01 }, { method: "WEEKDAY_MEAN", wape: 0.33, bias: -0.08 },
      { method: "MEAN_28", wape: 0.331, bias: 0.02 }, { method: "MODEL", wape: 0.335, bias: 0.04 },
    ];
    expect(methodSummary(comparison({ methods }))).toBe(
      "Dự báo đang dùng sai lệch ít hơn phương pháp đơn giản tốt nhất (mức bán ngày thường) khoảng 9%. Các yếu tố riêng của cửa hàng giảm sai lệch từ 34% (AI gốc) xuống 30%. So với mức bán ngày thường, từng sản phẩm: dự báo đang dùng sát hơn ở 12, tương đương ở 14, kém hơn ở 4 sản phẩm.",
    );
    const rows = methodRows(comparison({ methods }));
    expect(rows.map((row) => row.label)).toEqual([
      "Dự báo đang dùng (AI + yếu tố riêng của cửa hàng)", "Mức bán ngày thường", "Trung bình 28 ngày", "Mô hình AI gốc (chưa áp yếu tố riêng)",
    ]);
    // Corrections that made it worse are said plainly too.
    const hurt = comparison({ methods: [{ method: "MODEL", wape: 0.3, bias: 0 }, { method: "WEEKDAY_MEAN", wape: 0.33, bias: 0 }, { method: "SERVED", wape: 0.36, bias: 0.1 }] });
    expect(methodSummary(hurt)).toContain("Các yếu tố riêng của cửa hàng đang làm sai lệch tăng từ 30% (AI gốc) lên 36%.");
  });
});

describe("methodExplanation", () => {
  it("says what each method is, what it is compared for and how it forecasts; the model alone is told apart", () => {
    for (const method of ["SERVED", "MODEL", "WEEKDAY_MEAN", "MEAN_28", "SES", "CROSTON_SBA"] as const) {
      const explain = methodExplanation(method);
      expect(explain.what && explain.use && explain.how).toBeTruthy();
    }
    expect(methodExplanation("MODEL", true).what).toBe("Kết quả của mô hình AI trước khi điều chỉnh theo đặc điểm bán hàng riêng của cửa hàng.");
    expect(methodExplanation("SES").how).toContain("20% số bán của ngày đó");
  });
});
