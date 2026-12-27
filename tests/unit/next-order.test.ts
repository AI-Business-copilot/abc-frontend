import { describe, expect, it } from "vitest";

import type { StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { nextOrderAfter, stockWithOrder } from "@/pages/ai-insights/today/next-order";

/** Stock at the end of each day: `start` units landing on day `landing`, then `rate` sold a day. */
const series = (before: number[], landing: number, lot: number, rate: number, days = 28) => {
  const out = [...before];
  let stock = (before.at(-1) ?? 0) + lot;
  for (let day = landing; day < days; day++) { stock = Math.max(0, stock - rate); out.push(stock); }
  return out;
};

describe("nextOrderAfter", () => {
  it("dates the next delivery by the day the stock falls under the reserve, and the next order one delivery time earlier", () => {
    // Lands on day 5 with 7 days of sales (7 a day) on top of a reserve of 6: under the reserve on day 12.
    const stock = series([20, 13, 6, 0, 0], 5, 55, 7);
    const next = nextOrderAfter(stock, 5, 6, 5, "2026-12-19")!;
    expect(next).toMatchObject({ landing: "2026-12-24", arriveBy: "2026-12-31", orderOn: "2026-12-26", coverDays: 7, now: false, leadTime: 5 });
  });

  it("moves the next order later when the supplier's minimum makes the lot larger than the need", () => {
    const need = nextOrderAfter(series([20, 13, 6, 0, 0], 5, 55, 7), 5, 6, 5, "2026-12-19")!;
    const rounded = nextOrderAfter(series([20, 13, 6, 0, 0], 5, 75, 7), 5, 6, 5, "2026-12-19")!;
    expect(rounded.coverDays! - need.coverDays!).toBe(2);
    expect(rounded.orderOn).toBe("2026-12-28");
  });

  it("counts from today once the goods are in, says when the next order is already due, and when it is past the projection", () => {
    // Received earlier: the shelf now is what counts, from today.
    expect(nextOrderAfter([9, 6, 3, 0], -3, 5, 5, "2026-12-19")).toMatchObject({ landing: "2026-12-16", orderOn: "2026-12-19", arriveBy: "2026-12-21", now: true });
    expect(nextOrderAfter([50, 49, 48], 0, 5, 5, "2026-12-19")).toMatchObject({ orderOn: null, arriveBy: null, horizon: "2026-12-21", coverDays: null });
    expect(nextOrderAfter([], 0, 5, 5, "2026-12-19")).toBeNull();
  });
});

describe("stockWithOrder", () => {
  const result = {
    startDate: "2026-12-19", evaluatedAt: null, forecastAsOf: null,
    projection: {
      basis: "FORECAST", stock: [7, 4, 1, 0, 0, 0], demand: [3, 3, 3, 3, 3, 3], arrivals: [], stockoutOffset: 3, safetyStock: 2, leadTimeDays: 2,
      withOrder: { qty: 10, arrivalOffset: 2, stock: [7, 4, 11, 8, 5, 2] },
    },
  } as unknown as StockProjectionResult;
  const supply = { stockAvailable: 10, suggestion: { qty: 10, leadTimeDays: 2 } } as unknown as SupplyView;

  it("uses the server's line for the suggested quantity and walks the same way for another one", () => {
    expect(stockWithOrder(result, supply, 10)).toEqual({ series: [7, 4, 11, 8, 5, 2], landing: 2 });
    expect(stockWithOrder(result, supply, 4)).toEqual({ series: [7, 4, 5, 2, 0, 0], landing: 2 });
    expect(stockWithOrder(result, { ...supply, suggestion: null }, 4)).toBeNull();
  });

  it("starts from what can be sold and takes out the lots the server takes out at their mark, whatever the quantity", () => {
    // 33 in stock, 17 of them in lots at their mark: 16 can be sold; 7 more reach their mark on day 5.
    const lots = {
      ...result,
      projection: {
        ...result.projection!, stock: [15, 14, 13, 12, 11, 3], demand: [1, 1, 1, 1, 1, 1], sellableStart: 16, writeOff: [0, 0, 0, 0, 0, 7],
        withOrder: { qty: 10, arrivalOffset: 2, stock: [15, 14, 23, 22, 21, 13] },
      },
    } as StockProjectionResult;
    const many = { ...supply, stockAvailable: 33 } as SupplyView;
    expect(stockWithOrder(lots, many, 5)).toEqual({ series: [15, 14, 18, 17, 16, 8], landing: 2 });
    // Another quantity redone here meets the server's own line for the suggested one.
    expect(stockWithOrder({ ...lots, projection: { ...lots.projection!, withOrder: null } }, many, 10)?.series).toEqual([15, 14, 23, 22, 21, 13]);
  });
});
