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
  const { container } = render(<ForecastExplain today="2027-01-27" forecast={forecast({
    drivers: [{ key: "promotion", effect: 0.25, maxDiscount: 0.2, daysIn14: 5 }, { key: "events", effect: 0.4 }],
    events: [{ id: "tet", date: "2027-02-06", daysFromOrigin: 10 }],
    backtest: { count: 4, model: { wape: 0.31 }, mean28: { wape: 0.44 } },
  })} />);
  expect(screen.getByText(/giảm tối đa 20% \(5 ngày trong 14 ngày tới\)/)).toBeTruthy();
  expect(screen.getByText(/lượng bán 14 ngày tới tăng khoảng 25%/)).toBeTruthy();
  expect(screen.getByText(/Ngày lễ và sự kiện.*tăng khoảng 40%/)).toBeTruthy();
  expect(screen.getByText(/Tết Nguyên đán 06\/02 \(còn 10 ngày\)/)).toBeTruthy();
  expect(screen.getByText(/dự báo sát số thực bán \(lệch khoảng 31%\)\. Mới chỉ có 4 tuần nên chỉ để tham khảo\./)).toBeTruthy();
  expect(container.textContent).not.toMatch(/trung bình sẽ lệch/);
  expect(container.textContent).toContain("5–10");
  expect(container.textContent).not.toMatch(/mô phỏng|giả lập|synthetic/i);
});

it("says the split is an estimate when promotion days fall inside an event", () => {
  render(<ForecastExplain today="2027-01-27" forecast={forecast({
    drivers: [{ key: "promotion", effect: 0.25, maxDiscount: 0.2, daysIn14: 5, overlapDays: 3 }, { key: "events", effect: 0.4, overlapDays: 3 }],
  })} />);
  expect(screen.getByText(/3 ngày khuyến mãi trùng dịp lễ: phần tăng chung của hai yếu tố được chia đều cho mỗi bên, nên con số này là ước tính\./)).toBeTruthy();
  expect(screen.getByText(/tăng khoảng 40% \(ước tính, vì có ngày trùng khuyến mãi\)\./)).toBeTruthy();
});

it("says which range was calibrated to how the shop really sells", () => {
  const { container } = render(<ForecastExplain today="2027-01-27" forecast={forecast({ serviceQuantiles: { d7: band(6), d14: band(13), d28: band(27) } })} />);
  expect(container.textContent).toContain("Hai khoảng này đã được chỉnh theo mức dao động thực tế của cửa hàng");
  // An ordinary week ahead keeps the service's 7-day range; only the 28 days, which hold a special week, moved.
  const { container: month } = render(<ForecastExplain today="2027-01-27" forecast={forecast({ serviceQuantiles: { d7: band(7), d14: band(13), d28: band(27) } })} />);
  expect(month.textContent).toContain("Khoảng 28 ngày đã được chỉnh");
  expect(month.textContent).not.toContain("Hai khoảng này");
  const { container: plain } = render(<ForecastExplain today="2027-01-27" forecast={forecast({})} />);
  expect(plain.textContent).not.toContain("đã được chỉnh theo mức dao động");
});

it("names the closed days, drops past events, labels Christmas and says when an event is too small to matter", () => {
  render(<ForecastExplain today="2026-12-04" showRange={false} closedRanges={[{ from: "2026-12-15", to: "2026-12-18", note: "Nghỉ kiểm kê kho" }]} forecast={forecast({
    drivers: [{ key: "closure", effect: -0.16 }],
    events: [{ id: "singles_day", date: "2026-11-11", daysFromOrigin: -20 }, { id: "christmas", date: "2026-12-24", daysFromOrigin: 20 }],
    backtest: { count: 4, model: { wape: 0.09, bias: 0.092 }, mean28: null },
  })} />);
  expect(screen.getByText("Cửa hàng nghỉ 15–18/12 (Nghỉ kiểm kê kho): những ngày đó dự kiến không bán, làm lượng bán 4 tuần tới giảm khoảng 16%.")).toBeTruthy();
  const note = screen.getByText(/Sự kiện trong 4 tuần tới/);
  expect(note.textContent).toContain("Đêm Giáng sinh 24/12 (còn 20 ngày)");
  expect(note.textContent).not.toContain("Sale 11/11");
  expect(note.textContent).toContain("Ảnh hưởng nhỏ (dưới 3%)");
  expect(screen.getByText(/dự báo cao hơn số thực bán khoảng 9%/)).toBeTruthy();
  expect(screen.queryByText(/Khả năng cao \(khoảng 80%\)/)).toBeNull();
});

it("says why the level of the forecast was moved, only when it was", () => {
  const { container, rerender } = render(<ForecastExplain forecast={forecast({ correction: { scale: 1.26, reason: "APPLIED", windows: 5, medianRatio: 1.31, recent: 3 } })} />);
  expect(container.textContent).toContain("Dự báo hiện tại đã được điều chỉnh tăng khoảng 26% vì 3 tuần gần đây liên tiếp bán cao hơn dự báo gốc");
  rerender(<ForecastExplain forecast={forecast({ correction: { scale: 1, reason: "INCONSISTENT", windows: 3, medianRatio: 1.05 } })} />);
  expect(container.textContent).not.toContain("đã được điều chỉnh");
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
