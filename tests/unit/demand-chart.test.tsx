import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";

import { findingMarkers } from "@/pages/ai-insights/charts/chart-utils";
import { DemandChart, addDays, buildRows, demandSummary, forecastDays, movingAverage } from "@/pages/ai-insights/charts/demand-chart";

const history = (days: number, units = 2) => Array.from({ length: days }, (_, index) => ({ day: addDays("2026-11-01", index), units }));

it("spreads each forecast total evenly over its own day range", () => {
  const days = forecastDays({ d7: 14, d14: 35, d28: 63 });
  expect(days).toHaveLength(28);
  expect(days.slice(0, 7).every((value) => value === 2)).toBe(true);
  expect(days.slice(7, 14).every((value) => value === 3)).toBe(true);
  expect(days.slice(14).every((value) => value === 2)).toBe(true);
  expect(days.reduce((sum, value) => sum + value, 0)).toBeCloseTo(63);
});

it("uses the service's per-day forecast when it provides one", () => {
  const daily = Array.from({ length: 28 }, (_, index) => index + 1);
  expect(forecastDays({ d7: 28, d14: 77, d28: 406, daily })).toEqual(daily);
  expect(forecastDays({ d7: 14, d14: 35, d28: 63, daily: [1, 2] })).toHaveLength(28);
});

it("summarizes only the latest 28 days of sales", () => {
  expect(demandSummary(history(56), { d7: 14, d14: 28, d28: 56 })).toEqual({ days: 28, total: 56, average: 2, next7: 14, next28: 56 });
  expect(demandSummary([], null)).toMatchObject({ days: 0, total: 0, average: null, next7: null });
});

it("only reports a moving average once a full window of days exists", () => {
  expect(movingAverage([1, 2, 3, 4], 3)).toEqual([null, null, 2, 3]);
  expect(movingAverage([5], 7)).toEqual([null]);
});

it("builds one row per day with the forecast continuing after the last sales day and its range total", () => {
  const rows = buildRows(history(28), { d7: 14, d14: 35, d28: 63 }, "2026-11-28");
  expect(rows).toHaveLength(56);
  expect(rows[27]).toMatchObject({ day: "2026-11-28", actual: 2, forecast: null });
  expect(rows[28]).toMatchObject({ day: "2026-11-29", actual: null, forecast: 2, segment: "Ngày 1–7", segmentTotal: 14 });
  expect(rows[35]).toMatchObject({ forecast: 3, segment: "Ngày 8–14", segmentTotal: 21 });
  expect(rows[55]).toMatchObject({ day: "2026-12-26", segment: "Ngày 15–28", segmentTotal: 28 });
  expect(buildRows(history(10), null, "2026-11-10")).toHaveLength(10);
});

it("places stockout, restock and expiry markers on the right day", () => {
  const stockout = findingMarkers({ type: "STOCKOUT_RISK", metrics: { stockoutInDays: 3, restockInDays: 5, restockSource: "OPEN_PO" } }, "2026-11-29");
  expect(stockout).toEqual([
    { day: "2026-12-03", label: "Dự kiến hết hàng", tone: "bad" },
    { day: "2026-12-05", label: "Hàng về (đơn đang đặt)", tone: "good" },
  ]);
  expect(findingMarkers({ type: "STOCKOUT_RISK", metrics: { stockoutInDays: 0 } }, "2026-11-29")).toEqual([]);
  expect(findingMarkers({ type: "EXPIRATION_RISK", lotNumber: "L1", metrics: { daysToExpiry: 10 } }, "2026-11-29")).toEqual([{ day: "2026-12-10", label: "Hết hạn lô L1", tone: "bad" }]);
  expect(findingMarkers({ type: "LOW_STOCK", metrics: { leadTimeDays: 4 } }, null)).toEqual([]);
});

it("draws sales and forecast bars with an accessible description and a legend", () => {
  const { container } = render(<DemandChart asOf="2026-11-28" forecast={{ d7: 14, d14: 28, d28: 56 }} history={history(28)} />);
  expect(screen.getByRole("img", { name: /28 ngày gần nhất bán 56 sản phẩm, dự báo 7 ngày tới khoảng 14 sản phẩm/ })).toBeInTheDocument();
  expect(container.querySelectorAll(".recharts-bar-rectangle").length).toBeGreaterThanOrEqual(56);
  expect(screen.getByText(/Trung bình 7 ngày/)).toBeInTheDocument();
  expect(screen.getByText(/không phải dự báo từng ngày/)).toBeInTheDocument();
});

it("shows only past sales when there is no forecast, and nothing without data", () => {
  const { container, rerender } = render(<DemandChart asOf="2026-11-28" forecast={null} history={history(5)} />);
  expect(screen.queryByText(/không phải dự báo từng ngày/)).not.toBeInTheDocument();
  expect(screen.queryByText(/Trung bình 7 ngày/)).not.toBeInTheDocument();
  rerender(<DemandChart asOf={null} forecast={null} history={[]} />);
  expect(container.querySelector("figure")).toBeNull();
});
