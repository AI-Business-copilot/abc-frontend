import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import type { PriceResponse, SimulationBasis } from "@/api/profit-simulation";
import { PriceResponseCard, bestRow, priceRows } from "@/pages/ai-insights/simulation/price-response-card";

type Ready = Extract<PriceResponse, { status: "READY" }>;
const levels: Ready["levels"] = [
  { discountPercent: 0, units: 20, upliftPercent: 0, low: 14, high: 28 },
  { discountPercent: 10, units: 28, upliftPercent: 40, low: 20, high: 38 },
  { discountPercent: 20, units: 40, upliftPercent: 100, low: 28, high: 54 },
  { discountPercent: 40, units: 70, upliftPercent: 250, low: 50, high: 96 },
];

it("profit follows price and cost, and sales are limited to the stock the shop has", () => {
  const rows = priceRows(levels, 100_000, 60_000, 50);
  expect(rows[0].profit).toBeCloseTo(20 * 40_000);
  expect(rows[2].profit).toBeCloseTo(40 * (80_000 - 60_000));
  expect(rows[3]).toMatchObject({ sellable: 50, capped: true });
  expect(rows[3].profit).toBeCloseTo(50 * (60_000 - 60_000));
  expect(priceRows(levels, null, 60_000, 50)[0].profit).toBeNull();
});

it("picks the discount with the highest gross profit", () => {
  const rows = priceRows(levels, 100_000, 60_000, 1000);
  expect(bestRow(rows)?.discountPercent).toBe(10); // 20 x 40k = 800k, 28 x 30k = 840k, 40 x 20k = 800k, 70 x 0 = 0
  const cheap = priceRows(levels, 100_000, 30_000, 1000);
  expect(bestRow(cheap)?.discountPercent).toBe(40); // thin cost: deeper discounts pay off
  expect(bestRow(priceRows(levels, 100_000, 30_000, 25))?.discountPercent).toBe(10); // but not beyond what the stock can serve
  expect(bestRow(priceRows(levels, null, null, 10))).toBeNull();
});

const basis = { stock: { sellable: 30, incoming: 12 }, variant: { id: "v" } } as unknown as SimulationBasis;
const ready: Ready = { status: "READY", start: "2026-12-03", days: 7, model: "LIGHTGBM_V2", selectionReason: "MODEL", clipped: false, plannedPromotion: false, levels };

it("renders the table, flags the stock limit and hands the chosen discount and quantity to the form", () => {
  const onApply = vi.fn();
  const { container } = render(<PriceResponseCard activeDiscount={null} basis={basis} cost={30_000} days={7} onApply={onApply}
    onRetry={() => undefined} price={100_000} state={{ loading: false, error: "", data: ready }} />);
  expect(screen.getByText("Giảm 20%")).toBeTruthy();
  expect(screen.getByText("Lợi nhuận cao nhất")).toBeTruthy();
  expect(screen.getAllByText("vượt tồn, chỉ tính 30 cái")).toHaveLength(2); // 40 and 70 units against 30 that can be sold; the 12 on the way do not count
  expect(screen.getByText(/12 cái đang về chưa được tính/)).toBeTruthy();
  fireEvent.click(screen.getAllByRole("button", { name: "Thử mức này" })[2]);
  expect(onApply).toHaveBeenCalledWith(20, 30, 20);
  expect(container.textContent).not.toMatch(/mô phỏng dữ liệu|giả lập|synthetic/i);
});

it("explains when no estimate is available instead of showing numbers", () => {
  render(<PriceResponseCard activeDiscount={null} basis={basis} cost={30_000} days={7} onApply={() => undefined} onRetry={() => undefined}
    price={100_000} state={{ loading: false, error: "", data: { status: "UNAVAILABLE", reason: "SKU chưa đủ dữ liệu để dự báo." } }} />);
  expect(screen.getByText(/chưa đủ dữ liệu/)).toBeTruthy();
  expect(screen.queryByRole("table")).toBeNull();
});

it("counts whole units for the profit of a discount level, as the scenario does", () => {
  const rows = priceRows([{ discountPercent: 0, units: 8.5, low: 5, high: 13, upliftPercent: 0 }, { discountPercent: 10, units: 11.4, low: 6, high: 16, upliftPercent: 30 }], 265_000, 160_000, 10.6);
  expect(rows.map((row) => row.sellable)).toEqual([9, 10]);
  expect(rows[0].profit).toBe(9 * 105_000);
  expect(rows[1]).toMatchObject({ capped: true, profit: 10 * (238_500 - 160_000) });
});
