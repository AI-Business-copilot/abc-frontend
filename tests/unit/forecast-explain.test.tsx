import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import type { ForecastDetail } from "@/api/ai-insights";
import { ForecastExplain } from "@/pages/ai-insights/charts/forecast-explain";

const band = (scale: number) => ({ p05: scale * 0.5, p10: scale * 0.7, p25: scale * 0.85, p50: scale, p75: scale * 1.15, p90: scale * 1.4, p95: scale * 1.6 });
const forecast = (details: Partial<NonNullable<ForecastDetail["forecast"]["details"]>>): ForecastDetail["forecast"] => ({
  model: "LIGHTGBM_V2", dailyRate: 1, totals: { d7: 7, d14: 14, d28: 28 }, wape: null, confidence: "HIGH", seriesDays: 60,
  details: {
    quantiles: { d7: band(7), d14: band(14), d28: band(28) }, drivers: [], events: [], selectionReason: "MODEL", backtest: null, warnings: [], ...details,
  },
});

it("explains promotions, events and the expected range without mentioning how the model was trained", () => {
  const { container } = render(<ForecastExplain forecast={forecast({
    drivers: [{ key: "promotion", effect: 0.25, maxDiscount: 0.2, daysIn14: 5 }, { key: "events", effect: 0.4 }],
    events: [{ id: "tet", date: "2027-02-06", daysFromOrigin: 10 }],
    backtest: { count: 4, model: { wape: 0.31 }, mean28: { wape: 0.44 } },
  })} />);
  expect(screen.getByText(/giảm tối đa 20% \(5 ngày trong 14 ngày tới\)/)).toBeTruthy();
  expect(screen.getByText(/lượng bán 14 ngày tới tăng khoảng 25%/)).toBeTruthy();
  expect(screen.getByText(/Ngày lễ và sự kiện.*tăng khoảng 40%/)).toBeTruthy();
  expect(screen.getByText(/Tết Nguyên đán \(còn 10 ngày\)/)).toBeTruthy();
  expect(screen.getByText(/lệch khoảng 31%.*lệch khoảng 44%/)).toBeTruthy();
  expect(container.textContent).toContain("5–10");
  expect(container.textContent).not.toMatch(/mô phỏng|giả lập|synthetic/i);
});

it("tells the owner when the average-sales fallback was used", () => {
  render(<ForecastExplain forecast={forecast({ selectionReason: "FEW_CLEAN_DAYS", quantiles: null })} />);
  expect(screen.getByText(/hết hàng hoặc nghỉ bán nhiều ngày/)).toBeTruthy();
});

it("renders nothing for a forecast from the previous service", () => {
  const legacy = forecast({});
  delete legacy.details;
  const { container } = render(<ForecastExplain forecast={legacy} />);
  expect(container.textContent).toBe("");
});
