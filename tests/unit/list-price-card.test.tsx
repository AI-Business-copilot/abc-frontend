import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import type { ListPriceResponse, SimulationBasis } from "@/api/profit-simulation";
import { priceChangeText } from "@/pages/ai-insights/charts/forecast-explain";
import { ListPriceCard, bestListPrice, listPriceRows } from "@/pages/ai-insights/simulation/list-price-card";

type Ready = Extract<ListPriceResponse, { status: "READY" }>;
const ready: Ready = {
  status: "READY", start: "2026-12-22", days: 14, model: "LIGHTGBM_V2", selectionReason: "MODEL", clipped: false, plannedPromotion: false,
  currentPrice: 100_000,
  levels: [
    { price: 90_000, changePercent: -10, units: 40, upliftPercent: 14, low: 30, high: 52 },
    { price: 100_000, changePercent: 0, units: 35, upliftPercent: 0, low: 26, high: 45 },
    { price: 110_000, changePercent: 10, units: 31, upliftPercent: -11, low: 23, high: 40 },
    { price: 120_000, changePercent: 20, units: 27, upliftPercent: -23, low: 20, high: 35 },
  ],
};
const basis = { stock: { sellable: 38, incoming: 0 }, variant: { id: "v" } } as unknown as SimulationBasis;

it("profit is the new price less the cost on what the stock can sell, and today's price is marked", () => {
  const rows = listPriceRows(ready, 60_000, 38);
  expect(rows[0]).toMatchObject({ sellable: 38, capped: true, current: false });
  expect(rows[0].profit).toBeCloseTo(38 * 30_000);
  expect(rows[1].current).toBe(true);
  expect(rows[3].profit).toBeCloseTo(27 * 60_000);
  expect(bestListPrice(rows)?.price).toBe(120_000); // 1.14M, 1.4M, 1.55M, 1.62M
  expect(bestListPrice(listPriceRows(ready, null, 38))).toBeNull();
});

it("renders the prices and hands the chosen price and quantity to the form", () => {
  const onApply = vi.fn();
  render(<ListPriceCard activePrice={null} basis={basis} cost={60_000} days={14} onApply={onApply} onRetry={() => undefined}
    state={{ loading: false, error: "", data: ready }} />);
  expect(screen.getByText("Giá hiện tại")).toBeTruthy();
  expect(screen.getByText("Tăng giá 20%")).toBeTruthy();
  expect(screen.getByText("Lợi nhuận cao nhất")).toBeTruthy();
  expect(screen.getByText("vượt tồn, chỉ tính 38 cái")).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: "Thử mức này" })[2]);
  expect(onApply).toHaveBeenCalledWith(110_000, 31, 35);
});

it("explains when no estimate is available instead of showing numbers", () => {
  render(<ListPriceCard activePrice={null} basis={basis} cost={60_000} days={14} onApply={() => undefined} onRetry={() => undefined}
    state={{ loading: false, error: "", data: { status: "UNAVAILABLE", reason: "Chưa đủ dữ liệu bán ổn định để ước lượng theo giá bán mới." } }} />);
  expect(screen.getByText(/Chưa đủ dữ liệu/)).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
});

it("says a price change in words, past or still ahead", () => {
  expect(priceChangeText({ date: "2026-12-10", from: 200_000, to: 230_000 }, "2026-12-21")).toBe("Giá bán tăng từ 200.000 đ lên 230.000 đ từ ngày 10/12");
  expect(priceChangeText({ date: "2026-12-25", from: 200_000, to: 180_000 }, "2026-12-21")).toBe("Giá bán sẽ giảm từ 200.000 đ xuống 180.000 đ từ ngày 25/12");
});

it("counts whole units, as the scenario does, so a row and its scenario give the same profit", () => {
  const ready = { status: "READY", start: "2026-12-23", days: 7, model: "LIGHTGBM_V2", selectionReason: "MODEL", clipped: false, plannedPromotion: false,
    currentPrice: 265_000, levels: [{ price: 265_000, changePercent: 0, units: 8.5, upliftPercent: 0, low: 5, high: 13 }, { price: 278_000, changePercent: 5, units: 8.2, upliftPercent: -4, low: 4, high: 12 }] } as const;
  const rows = listPriceRows(ready as never, 160_000, 10.6);
  expect(rows.map((row) => row.sellable)).toEqual([9, 8]);
  expect(rows.map((row) => row.profit)).toEqual([9 * 105_000, 8 * 118_000]);
  expect(listPriceRows(ready as never, 160_000, 7.9)[0]).toMatchObject({ sellable: 7, capped: true });
});
