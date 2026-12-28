import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ForecastDetail, StockProjectionResult } from "@/api/ai-insights";
import { addDays } from "@/pages/ai-insights/charts/chart-utils";
import { SalesForecastChart } from "@/pages/ai-insights/charts/sales-forecast-chart";
import { shopToday } from "@/pages/ai-insights/hide-utils";
import { historyNote, salesOutlook } from "@/pages/ai-insights/today/forecast-summary";
import { basesDescription, isCountUnit, rangeDetailText, rangeText, salesBases, salesBlock, shownQty, shownText, waitContext, waitContextText, weekBars } from "@/pages/ai-insights/today/sales-overview";
import type { WaitWindow } from "@/pages/ai-insights/today/why-order";

type Details = NonNullable<ForecastDetail["forecast"]["details"]>;
const q = (p10: number, p90: number) => ({ p05: p10, p10, p25: p10, p50: (p10 + p90) / 2, p75: p90, p90, p95: p90 });
const ASOF = "2026-12-27";
const history = (units: number[], last = ASOF) => units.map((value, index) => ({ day: addDays(last, index - units.length + 1), units: value }));
/** A day's rates that add up to the given totals over 7, 14 and 28 days. */
const rates = (d7: number, d14: number, d28: number) => [...Array(7).fill(d7 / 7), ...Array(7).fill((d14 - d7) / 7), ...Array(14).fill((d28 - d14) / 14)];
const detail = (totals: { d7: number; d14: number; d28: number }, details: Partial<Details> = {}, overrides: Partial<ForecastDetail> = {}): ForecastDetail => ({
  asOf: ASOF, stale: false, status: "OK",
  forecast: {
    model: "LIGHTGBM_V2", dailyRate: totals.d28 / 28, totals, wape: null, confidence: "MEDIUM", seriesDays: 56, dailyRates: rates(totals.d7, totals.d14, totals.d28),
    details: { quantiles: null, drivers: [], events: [], selectionReason: "MODEL", warnings: [], ...details } as Details,
  },
  history: history(Array(56).fill(1)), ...overrides,
});
const usual = (d7: number, d14: number, d28: number) => ({ reference: { method: "WEEKDAY_MEAN" as const, daily: [], totals: { d7, d14, d28 } } });

describe("the overview's figures, rounded for reading only", () => {
  it("rounds counted goods to whole units, says under 1 rather than 0, a real 0 as 0, and keeps other units exact", () => {
    expect(shownText(shownQty(4.3134, "cái"))).toBe("Khoảng 4 cái");
    expect(shownText(shownQty(41.8, "chai"))).toBe("Khoảng 42 chai");
    expect(shownText(shownQty(0.3, "đôi"))).toBe("Dưới 1 đôi");
    expect(shownText(shownQty(0, "cái"))).toBe("0 cái");
    expect(shownText(shownQty(4.3, "kg"))).toBe("Khoảng 4,3 kg");
    expect([shownQty(9.0339, "cái").rounded, shownQty(4.3134, "cái").rounded, shownQty(4.3, "kg").rounded]).toEqual([false, true, false]);
    expect([isCountUnit("Chai (Bottle)"), isCountUnit("Tuýp"), isCountUnit("chiếc"), isCountUnit("kg"), isCountUnit("ml")]).toEqual([true, true, true, false, false]);
  });

  it("lays out 7, 14 and 28 days with their ranges, named for today only when the forecast starts today", () => {
    const today = shopToday();
    const fresh = salesBlock(detail({ d7: 4.3134, d14: 9.0339, d28: 18.3379 }, { quantiles: { d7: q(1.49, 7.21), d14: q(4.41, 13.09), d28: q(9.71, 24.01) } }, { asOf: addDays(today, -1) }), "cái")!;
    expect(fresh.cells.map((cell) => [cell.label, shownText(cell.shown!), cell.range && { low: cell.range.low, high: cell.range.high }])).toEqual([
      ["7 ngày tới", "Khoảng 4 cái", { low: 1, high: 7 }], ["14 ngày tới", "Khoảng 9 cái", { low: 4, high: 13 }], ["28 ngày tới", "Khoảng 18 cái", { low: 10, high: 24 }],
    ]);
    expect([fresh.note, fresh.rounded, fresh.approximate, fresh.closed]).toEqual(["Dự báo nhu cầu nếu có đủ hàng để bán. Số bán thực tế có thể nằm ngoài khoảng dự kiến.", true, false, null]);
    // An old forecast keeps its own days and is not "tới"; without any range the sentence leaves the range out.
    const old = salesBlock(detail({ d7: 7, d14: 14, d28: 28 }, {}, { asOf: addDays(today, -5), stale: true }), "cái")!;
    expect(old.cells.map((cell) => [cell.label, cell.from, cell.to])).toEqual([
      ["Kỳ 7 ngày", addDays(today, -4), addDays(today, 2)], ["Kỳ 14 ngày", addDays(today, -4), addDays(today, 9)], ["Kỳ 28 ngày", addDays(today, -4), addDays(today, 23)],
    ]);
    expect([old.note, old.rounded]).toEqual(["Dự báo nhu cầu nếu có đủ hàng để bán.", false]);
    // Bounds that round alike: one figure above, never "3–3"; their own figures in the table.
    const narrow = salesBlock(detail({ d7: 3, d14: 6, d28: 12 }, { quantiles: { d7: q(2.6, 3.4), d14: q(5.6, 5.64), d28: q(9, 15) } }), "cái")!;
    expect(narrow.cells.map((cell) => [rangeText(cell.range!, "cái"), rangeDetailText(cell.range!, "cái")])).toEqual([
      ["Khoảng 3 cái", "2,6–3,4 cái"], ["Khoảng 6 cái", "Khoảng 5,6 cái"], ["9–15 cái", "9–15 cái"],
    ]);
    // A rough range is said once.
    expect(salesBlock(detail({ d7: 7, d14: 14, d28: 28 }, { quantiles: { d7: q(5, 9), d14: q(10, 18), d28: q(20, 36) }, warnings: ["FALLBACK_INTERVALS_APPROXIMATE"] }), "cái")!.approximate).toBe(true);
  });

  it("leaves a missing period missing, never a forecast of 0, and gives no cells without a forecast", () => {
    const gap = salesBlock(detail({ d7: 4, d14: Number.NaN, d28: 18 }), "cái")!;
    expect(gap.cells.map((cell) => cell.shown && shownText(cell.shown))).toEqual(["Khoảng 4 cái", null, "Khoảng 18 cái"]);
    expect(salesBlock(detail({ d7: 4, d14: 9, d28: 18 }, {}, { status: "INSUFFICIENT_DATA" }), "cái")).toBeNull();
    expect(salesBlock(null, "cái")).toBeNull();
  });

  it("names one closed period, and counts the days of several once with the full list deeper", () => {
    const one = salesBlock(detail({ d7: 4, d14: 9, d28: 18 }, {}, { closedRanges: [{ from: "2027-01-01", to: "2027-01-02", note: null }] }), "cái")!;
    expect(one.closed).toEqual({ line: "Cửa hàng dự kiến nghỉ 01–02/01. Dự báo đã tính đến lịch nghỉ này.", list: null });
    const two = salesBlock(detail({ d7: 4, d14: 9, d28: 18 }, {}, { closedRanges: [{ from: "2027-01-01", to: "2027-01-03", note: null }, { from: "2027-01-02", to: "2027-01-04", note: null }, { from: "2027-03-01", to: "2027-03-02", note: null }] }), "cái")!;
    expect(two.closed).toEqual({ line: "Có 4 ngày nghỉ trong kỳ dự báo. Dự báo đã tính đến lịch nghỉ này.", list: "Ngày cửa hàng dự kiến nghỉ: 01–03/01, 02–04/01." });
  });
});

describe("the bases the 28 days are held against", () => {
  it("GIAYSNEA-42: more than what sold over the 28 days before, about the same as the usual sales", () => {
    const shoe = detail({ d7: 2.5, d14: 5, d28: 10 }, { ...usual(2.43, 4.87, 9.73), stockoutDays28: 0, unknownStockoutDays28: 0 }, { history: history([...Array(20).fill(0), ...Array(8).fill(1)]) });
    const bases = salesBases(shoe, salesOutlook(shoe), "đôi")!;
    expect(bases).toEqual({
      title: "Đối chiếu dự báo 28 ngày (28/12–24/01)", expected: "10 đôi",
      past: { label: "Đã bán trong 28 ngày trước kỳ dự báo", value: "8 đôi", compare: "Dự kiến nhiều hơn 25%", note: null },
      usual: { label: "Mức bán ngày thường (ước tính cho 28 ngày)", value: "9,7 đôi", compare: "Dự kiến gần bằng", note: null },
      usualShort: [{ label: "Ước tính cho 7 ngày", value: "2,4 đôi" }, { label: "Ước tính cho 14 ngày", value: "4,9 đôi" }],
    });
    expect(basesDescription(bases)).toEqual({ detail: "Số lượng theo từng kỳ, số bán trước đây và mức bán ngày thường", bases: "Đối chiếu dự báo với số bán trước đây và mức bán ngày thường" });
  });

  it("AOSOMIOX-L: what sold over days out of stock keeps its figure and the reason, with no verdict; the usual base stays", () => {
    const shirt = detail({ d7: 5.3, d14: 10.6, d28: 21.3 }, { ...usual(5.31, 10.61, 21.22), stockoutDays28: 10, unknownStockoutDays28: 0 }, { history: history([...Array(8).fill(0), ...Array(20).fill(1)]) });
    const bases = salesBases(shirt, salesOutlook(shirt), "cái")!;
    expect(bases.past).toEqual({ label: "Đã bán trong 28 ngày trước kỳ dự báo", value: "20 cái", compare: null, note: "Có 10 ngày hết hàng trong kỳ này, nên số bán ghi nhận có thể thấp hơn nhu cầu thực tế." });
    expect(bases.usual?.compare).toBe("Dự kiến gần bằng");
    expect(shownText(salesBlock(shirt, "cái")!.cells[2].shown!)).toBe("Khoảng 21 cái");
  });

  it("says a short history with its days, a base of 0 without a share, drops a missing base, and gives none without either", () => {
    const young = detail({ d7: 7, d14: 14, d28: 28 }, { stockoutDays28: 0, unknownStockoutDays28: 0 }, { history: history(Array(10).fill(1)) });
    expect(salesBases(young, salesOutlook(young), "cái")!.past).toEqual({ label: "Đã bán trong 10 ngày (18/12–27/12)", value: "10 cái", compare: null, note: null });
    const none = detail({ d7: 1, d14: 2, d28: 4 }, { ...usual(0, 0, 0), stockoutDays28: 0, unknownStockoutDays28: 0 }, { history: history(Array(28).fill(0)) });
    const zero = salesBases(none, salesOutlook(none), "cái")!;
    expect([zero.past?.value, zero.past?.compare, zero.usual?.value, zero.usual?.compare]).toEqual(["0 cái", null, "0 cái", null]);
    // Stock-out days not known: the figure, no verdict.
    const unknown = detail({ d7: 7, d14: 14, d28: 28 }, {}, { history: history(Array(28).fill(1)) });
    expect(salesBases(unknown, salesOutlook(unknown), "cái")!.past?.compare).toBeNull();
    const bare = detail({ d7: 7, d14: 14, d28: 28 }, {}, { history: [] });
    expect(salesBases(bare, salesOutlook(bare), "cái")).toBeNull();
    expect(basesDescription(null)).toEqual({ detail: "Số lượng theo từng kỳ", bases: null });
  });
});

describe("whether what sold can be held against the forecast, by what is verified of its days", () => {
  const base = (details: Partial<Details>) => {
    const item = detail({ d7: 2.5, d14: 5, d28: 10 }, { ...usual(2.43, 4.87, 9.73), ...details }, { history: history([...Array(20).fill(0), ...Array(8).fill(1)]) });
    return salesBases(item, salesOutlook(item), "đôi")!.past!;
  };
  it("compares only when every one of the 28 days is verified in stock", () => {
    expect(base({ stockoutDays28: 0, unknownStockoutDays28: 0 })).toMatchObject({ compare: "Dự kiến nhiều hơn 25%", note: null });
    expect(base({ stockoutDays28: 0, unknownStockoutDays28: 3 })).toMatchObject({ compare: null, note: "Có 3 ngày chưa xác định tình trạng hết hàng, nên chưa đủ căn cứ để đối chiếu." });
    expect(base({ stockoutDays28: 10, unknownStockoutDays28: 0 })).toMatchObject({ compare: null, note: "Có 10 ngày hết hàng trong kỳ này, nên số bán ghi nhận có thể thấp hơn nhu cầu thực tế." });
    expect(base({ stockoutDays28: 10, unknownStockoutDays28: 2 })).toMatchObject({ compare: null, note: "Có ít nhất 10 ngày hết hàng trong kỳ này. Số bán ghi nhận có thể thấp hơn nhu cầu thực tế." });
    // An older result without the count of days not verified is not taken as all verified.
    expect(base({ stockoutDays28: 0 })).toMatchObject({ compare: null, note: "Chưa đủ thông tin về tình trạng hết hàng trong kỳ để đối chiếu." });
    expect(base({ stockoutDays28: 10 })).toMatchObject({ compare: null, note: "Có ít nhất 10 ngày hết hàng trong kỳ này. Số bán ghi nhận có thể thấp hơn nhu cầu thực tế." });
    expect(base({})).toMatchObject({ compare: null, note: "Chưa đủ thông tin về tình trạng hết hàng trong kỳ để đối chiếu." });
  });
  it("says only the days out of stock beside a history shorter than 28 days, which is never compared", () => {
    expect([historyNote(0, 18, false), historyNote(null, null, false), historyNote(2, 18, false)]).toEqual([null, null, "Có ít nhất 2 ngày hết hàng trong kỳ này. Số bán ghi nhận có thể thấp hơn nhu cầu thực tế."]);
  });
  it("says at least on the chart while some days are not verified", () => {
    const item = detail({ d7: 4, d14: 9, d28: 18 });
    render(<SalesForecastChart asOf={ASOF} daily={item.forecast.dailyRates} history={history(Array(56).fill(1))} stockoutDays={10} today="2026-12-28" unknownDays={null} unit="cái" />);
    expect(screen.getByText(/^Có ít nhất 10 ngày hết hàng trong kỳ lịch sử\./)).toBeInTheDocument();
  });
});

describe("the chart by week", () => {
  it("adds up each 7 days from the forecast's first day, and only when every day is there", () => {
    const sold = [...Array(21).fill(1), 0, 0, 0, 0, 0, 0, 0];
    const base = detail({ d7: 4.3134, d14: 9.0339, d28: 18.3379 });
    const bars = weekBars(history(sold), base.forecast.dailyRates, ASOF)!;
    expect(bars.map((bar) => [bar.from, bar.to, bar.actual, bar.forecast === null ? null : Math.round(bar.forecast * 1e4) / 1e4])).toEqual([
      ["2026-11-30", "2026-12-06", 7, null], ["2026-12-07", "2026-12-13", 7, null], ["2026-12-14", "2026-12-20", 7, null], ["2026-12-21", "2026-12-27", 0, null],
      ["2026-12-28", "2027-01-03", null, 4.3134], ["2027-01-04", "2027-01-10", null, 4.7205], ["2027-01-11", "2027-01-17", null, 4.652], ["2027-01-18", "2027-01-24", null, 4.652],
    ]);
    // The four weeks ahead add up to the 28 days.
    expect(bars.slice(4).reduce((sum, bar) => sum + bar.forecast!, 0)).toBeCloseTo(18.3379, 9);
    // A gap, a history ending another day, a short history or no days ahead: no weeks.
    expect(weekBars(history(sold).filter((_, index) => index !== 5), base.forecast.dailyRates, ASOF)).toBeNull();
    expect(weekBars(history(sold, "2026-12-26"), base.forecast.dailyRates, ASOF)).toBeNull();
    expect(weekBars(history(Array(20).fill(1)), base.forecast.dailyRates, ASOF)).toBeNull();
    expect(weekBars(history(sold), undefined, ASOF)).toBeNull();
  });

  it("opens by week, switches to the days in the same place, and says what the chart cannot tell about stock-outs", () => {
    const base = detail({ d7: 4.3134, d14: 9.0339, d28: 18.3379 });
    render(<SalesForecastChart asOf={ASOF} daily={base.forecast.dailyRates} history={history(Array(56).fill(1))} stale={false} stockoutDays={10} today="2026-12-28" unit="cái" unknownDays={0} />);
    expect(screen.getByRole("img", { name: "Biểu đồ tổng số lượng bán thực tế và dự báo theo từng 7 ngày, đơn vị cái." })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Theo tuần" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByText("Có 10 ngày hết hàng trong kỳ lịch sử. Biểu đồ chưa phân biệt được ngày hết hàng với ngày không phát sinh số bán.")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Theo ngày" }));
    expect(screen.getByRole("img", { name: "Biểu đồ số lượng bán thực tế và dự báo theo ngày, đơn vị cái." })).toBeInTheDocument();
  });

  it("offers only the days when the weeks cannot all be counted", () => {
    render(<SalesForecastChart asOf={ASOF} daily={null} history={history(Array(56).fill(1))} today="2026-12-28" unit="cái" />);
    expect(screen.getByRole("img", { name: "Biểu đồ số lượng bán thực tế theo ngày, đơn vị cái." })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Theo tuần" })).not.toBeInTheDocument();
  });
});

describe("the waiting demand carried from the alert tab", () => {
  const forecast = detail({ d7: 4.3134, d14: 9.0339, d28: 18.3379 });
  const daily = forecast.forecast.dailyRates!;
  const r1 = (value: number) => Math.round(value * 10) / 10;
  const window = { lands: 5, from: "2026-12-28", to: "2027-01-01", demand: daily.slice(0, 5).map(r1).reduce((a, b) => a + b, 0) } as WaitWindow;
  const projection = (over: Partial<StockProjectionResult> = {}, demand = daily.map(r1)): StockProjectionResult => ({
    startDate: "2026-12-28", evaluatedAt: null, forecastAsOf: ASOF, ...over,
    projection: { demand } as NonNullable<StockProjectionResult["projection"]>,
  });

  it("keeps the alert tab's figure and days when the walk is read from this very forecast", () => {
    const context = waitContext(window, projection(), forecast, "cái")!;
    expect(waitContextText(context)).toBe("Nhu cầu trong thời gian chờ hàng (28/12–01/01): khoảng **3 cái**.");
  });

  it("gives no line for another run, another start, the average without a forecast, or no window", () => {
    expect(waitContext(window, projection({ forecastAsOf: "2026-12-26" }), forecast, "cái")).toBeNull();
    expect(waitContext({ ...window, from: "2026-12-29" }, projection(), forecast, "cái")).toBeNull();
    expect(waitContext(window, projection({}, Array(28).fill(0.9)), forecast, "cái")).toBeNull();
    expect(waitContext(null, projection(), forecast, "cái")).toBeNull();
    expect(waitContext(window, projection(), { ...forecast, status: "INSUFFICIENT_DATA" }, "cái")).toBeNull();
  });
});
