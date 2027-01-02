import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { ForecastDetail, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { addDays } from "@/pages/ai-insights/charts/chart-utils";
import { SalesForecastChart } from "@/pages/ai-insights/charts/sales-forecast-chart";
import { historyNote } from "@/pages/ai-insights/today/forecast-summary";
import { amount, amountText, rangeText, salesForecast, waitContext, weekBars, type AfterWindow } from "@/pages/ai-insights/today/sales-overview";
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

describe("the figures, to one decimal", () => {
  it("shows a forecast to one decimal without ',0', a small positive amount as under a tenth, a real 0 as 0", () => {
    expect([amountText(33.24), amountText(9.0339), amountText(18), amountText(0.04), amountText(0)]).toEqual(["33,2", "9", "18", "dưới 0,1", "0"]);
    expect([amount(10.94, "chai"), amount(4.3, "kg")]).toEqual(["10,9 chai", "4,3 kg"]);
  });

  it("says the range in whole figures, with decimals when they round alike, one figure when alike even then, and never 0 for a range above it", () => {
    expect(rangeText(9.71, 24.01, "cái")).toBe("10–24 cái");
    expect(rangeText(2.6, 3.4, "cái")).toBe("2,6–3,4 cái");
    expect(rangeText(5.6, 5.64, "cái")).toBe("5,6 cái");
    expect(rangeText(0, 0.4, "cái")).toBe("0–0,4 cái");
    expect(rangeText(0, 0.03, "cái")).toBe("0–dưới 0,1 cái");
  });
});

describe("the sales forecast in one reading", () => {
  const today = "2026-12-28";
  it("leads with the 28 days and their range, the 7 and 14 days in a line, named for today only when the forecast starts today", () => {
    const fresh = salesForecast(detail({ d7: 4.3134, d14: 9.0339, d28: 18.3379 }, { quantiles: { d7: q(1.49, 7.21), d14: q(4.41, 13.09), d28: q(9.71, 24.01) } }), "cái", today)!;
    expect(fresh).toMatchObject({
      kind: "READY", label: "Dự kiến bán trong 28 ngày tới · 28/12–24/01", main: "18,3 cái", missing: null,
      range: { label: "Khoảng dự báo", text: "10–24 cái", note: null },
      short: ["7 ngày đầu: 4,3 cái", "14 ngày đầu: 9 cái"], method: null, stale: [], closed: null,
    });
    // A rough range is named as an estimate, said once.
    const rough = salesForecast(detail({ d7: 7, d14: 14, d28: 28 }, { quantiles: { d7: q(5, 9), d14: q(10, 18), d28: q(20, 36) }, warnings: ["FALLBACK_INTERVALS_APPROXIMATE"] }), "cái", today)!;
    expect(rough.range).toEqual({ label: "Khoảng ước tính", text: "20–36 cái", note: "Khoảng này chỉ là ước lượng gần đúng." });
    // No range, or one that makes no sense: none is made up.
    expect(salesForecast(detail({ d7: 7, d14: 14, d28: 28 }), "cái", today)!.range).toBeNull();
    expect(salesForecast(detail({ d7: 7, d14: 14, d28: 28 }, { quantiles: { d7: q(5, 9), d14: q(10, 18), d28: q(36, 20) } }), "cái", today)!.range).toBeNull();
  });

  it("an old forecast keeps its own days, says they include days gone by, or that its period is over", () => {
    const old = salesForecast(detail({ d7: 7, d14: 14, d28: 28 }, {}, { asOf: addDays(today, -5), stale: true }), "cái", today)!;
    expect([old.label, old.stale]).toEqual(["Dự kiến bán trong kỳ 28 ngày · 24/12–20/01", ["Dự báo chưa cập nhật.", "Kết quả này bao gồm cả những ngày đã qua.", "Nên phân tích lại trước khi quyết định nhập hàng."]]);
    const over = salesForecast(detail({ d7: 7, d14: 14, d28: 28 }, {}, { asOf: addDays(today, -40), stale: true }), "cái", today)!;
    expect(over.stale).toEqual(["Dự báo chưa cập nhật.", "Kỳ dự báo này đã kết thúc. Nên cập nhật trước khi sử dụng."]);
  });

  it("leaves a missing period missing: no 28 days, no verdict on them; none at all without a forecast", () => {
    const gap = salesForecast(detail({ d7: 4, d14: 9, d28: Number.NaN }), "cái", today)!;
    expect([gap.main, gap.missing, gap.short, gap.compare, gap.range]).toEqual([null, "Chưa có dự báo cho kỳ 28 ngày.", ["7 ngày đầu: 4 cái", "14 ngày đầu: 9 cái"], null, null]);
    expect(salesForecast(detail({ d7: 4, d14: Number.NaN, d28: 18 }), "cái", today)!.short).toEqual(["7 ngày đầu: 4 cái"]);
    expect(salesForecast(detail({ d7: 4, d14: 9, d28: 18 }, {}, { status: "INSUFFICIENT_DATA" }), "cái", today)).toBeNull();
    expect(salesForecast(null, "cái", today)).toBeNull();
  });

  it("names the closed days as the shop lists them now, never as in the forecast; says only what the forecast's own record shows", () => {
    const ranges = { closedRanges: [{ from: "2027-01-01", to: "2027-01-02", note: null }, { from: "2027-01-10", to: "2027-01-10", note: null }] };
    const closure = (state: Partial<NonNullable<Details["factorMeasurements"]>[number]>) =>
      ({ factorMeasurements: [{ key: "closure", status: "MEASURED", effect: -0.1, days: 28, from: "2026-12-28", to: "2027-01-24", ...state }] }) as Partial<Details>;
    const line = (details: Partial<Details>, at = today) => salesForecast(detail({ d7: 4, d14: 9, d28: 18 }, details, ranges), "cái", at)!.closed;
    // The same count is not the same days: the list alone, each range once.
    expect(line(closure({ closedDays: 3 }))).toBe("Lịch nghỉ hiện được khai báo: 01–02/01, 10/01.");
    expect(line({})).toBe("Lịch nghỉ hiện được khai báo: 01–02/01, 10/01.");
    expect(line(closure({ closedDays: 2 }))).toBe("Lịch nghỉ hiện được khai báo: 01–02/01, 10/01. Lịch nghỉ hiện tại khác với thông tin dùng khi lập dự báo.");
    expect(line(closure({ status: "ABSENT", effect: undefined }))).toBe("Lịch nghỉ hiện được khai báo: 01–02/01, 10/01. Bản dự báo được lập khi chưa có lịch nghỉ này.");
    expect(line({})).not.toMatch(/đã tính đến/);
    // A period over is not given today's list.
    expect(line({}, "2027-03-01")).toBeNull();
  });

  it("names the average as the method beside the result, and says nothing against the sales it is worked out from", () => {
    const mean = detail({ d7: 1, d14: 2, d28: 4 }, { ...usual(2, 4, 8), selectionReason: "LOW_VOLUME", stockoutDays28: 0, unknownStockoutDays28: 0 }, { history: history([...Array(24).fill(0), 1, 1, 1, 1]) });
    mean.forecast.model = "MEAN_28";
    const view = salesForecast(mean, "chai", today)!;
    expect(view.method).toBe("Dự báo theo mức bán trung bình 28 ngày gần đây.");
    expect(view.compare!.rows.map((row) => [row.label, row.value, row.remark, row.notes])).toEqual([
      ["Đã bán 30/11–27/12", "4 chai", null, []],
      ["Ước tính cho 28 ngày", "8 chai", "Dự kiến bán thấp hơn khoảng 50% so với mức ngày thường.", []],
    ]);
    // Verified stock-outs: no verdict against the sales the average is worked out from, but they are said beside them.
    const withOut = (out: number, unknown: number) => {
      const item = detail({ d7: 1, d14: 2, d28: 4 }, { selectionReason: "LOW_VOLUME", stockoutDays28: out, unknownStockoutDays28: unknown }, { history: history([...Array(24).fill(0), 1, 1, 1, 1]) });
      item.forecast.model = "MEAN_28";
      return salesForecast(item, "chai", today)!.compare!.rows[0];
    };
    expect(withOut(6, 0)).toMatchObject({ remark: null, notes: ["Có 6 ngày hết hàng trong kỳ, số bán ghi nhận có thể thấp hơn nhu cầu thực tế."] });
    expect(withOut(6, 2)).toMatchObject({ remark: null, notes: ["Có 6 ngày hết hàng và chưa xác minh tình trạng của 2 ngày khác trong kỳ, số bán ghi nhận có thể thấp hơn nhu cầu thực tế."] });
    expect(withOut(0, 3)).toMatchObject({ remark: null, notes: ["Chưa xác minh tình trạng hết hàng của 3 ngày."] });
    expect(withOut(0, 0)).toMatchObject({ remark: null, notes: [] });
    const recent = detail({ d7: 1, d14: 2, d28: 4 }, { selectionReason: "BACKTEST_WORSE" });
    recent.forecast.model = "SES";
    expect(salesForecast(recent, "chai", today)!.method).toBe("Dự báo theo mức bán gần đây.");
  });
});

describe("the bases the 28 days are held against, each naming itself", () => {
  const item = (details: Partial<Details>, d28 = 10) => detail({ d7: 2.5, d14: 5, d28 }, { ...usual(2.43, 4.87, 9.73), ...details }, { history: history([...Array(20).fill(0), ...Array(8).fill(1)]) });
  const past = (details: Partial<Details>) => salesForecast(item(details), "đôi", "2026-12-28")!.compare!.rows[0];

  it("gives a verdict against what sold only when every one of the 28 days is verified in stock", () => {
    expect(past({ stockoutDays28: 0, unknownStockoutDays28: 0 })).toEqual({ key: "past", title: "So với 28 ngày vừa qua", label: "Đã bán 30/11–27/12", value: "8 đôi", remark: "Dự kiến bán nhiều hơn khoảng 25% so với kỳ trước.", notes: [] });
    expect(past({ stockoutDays28: 0, unknownStockoutDays28: 3 })).toMatchObject({ remark: null, notes: ["Chưa xác minh tình trạng hết hàng của 3 ngày."] });
    expect(past({ stockoutDays28: 10, unknownStockoutDays28: 0 })).toMatchObject({ remark: null, notes: ["Có 10 ngày hết hàng trong kỳ, số bán ghi nhận có thể thấp hơn nhu cầu thực tế."] });
    expect(past({ stockoutDays28: 10, unknownStockoutDays28: 2 })).toMatchObject({ remark: null, notes: ["Có 10 ngày hết hàng và chưa xác minh tình trạng của 2 ngày khác trong kỳ, số bán ghi nhận có thể thấp hơn nhu cầu thực tế."] });
    // A count the forecast does not send is not 0.
    expect(past({ stockoutDays28: 0 })).toMatchObject({ remark: null, notes: ["Chưa đủ thông tin hết hàng để nhận xét theo số đã bán."] });
    expect(past({})).toMatchObject({ remark: null, notes: ["Chưa đủ thông tin hết hàng để nhận xét theo số đã bán."] });
  });

  it("NONLUOITRA: two bases that point apart each keep their own verdict, no verdict of the two together", () => {
    const hat = detail({ d7: 10.9, d14: 18, d28: 33.2 }, { ...usual(7.35, 14.7, 29.4), stockoutDays28: 0, unknownStockoutDays28: 0 }, { history: history([...Array(20).fill(2), ...Array(8).fill(1)]) });
    const view = salesForecast(hat, "chai", "2026-12-28")!;
    expect(view.compare).toEqual({
      rows: [
        { key: "past", title: "So với 28 ngày vừa qua", label: "Đã bán 30/11–27/12", value: "48 chai", remark: "Dự kiến bán ít hơn khoảng 31% so với kỳ trước.", notes: [] },
        { key: "usual", title: "So với mức bán ngày thường", label: "Ước tính cho 28 ngày", value: "29,4 chai", remark: "Dự kiến bán cao hơn khoảng 13% so với mức ngày thường.", notes: [] },
      ],
      empty: null,
    });
    // Without the stock-out counts (as Juno's forecasts today): the figure stays, no −31%; the usual base keeps its verdict.
    const real = salesForecast({ ...hat, forecast: { ...hat.forecast, details: { ...hat.forecast.details!, stockoutDays28: undefined, unknownStockoutDays28: undefined } } }, "chai", "2026-12-28")!;
    expect(real.compare!.rows.map((row) => row.remark)).toEqual([null, "Dự kiến bán cao hơn khoảng 13% so với mức ngày thường."]);
  });

  it("says about the same under each base's own heading, the 28 days not said again", () => {
    const same = salesForecast(detail({ d7: 2, d14: 4, d28: 8 }, { ...usual(2, 4, 8.2), stockoutDays28: 0, unknownStockoutDays28: 0 }, { history: history([...Array(20).fill(0), ...Array(8).fill(1)]) }), "cái", "2026-12-28")!;
    expect(same.compare!.rows.map((row) => [row.title, row.remark])).toEqual([
      ["So với 28 ngày vừa qua", "Dự kiến bán gần bằng kỳ trước."], ["So với mức bán ngày thường", "Dự kiến bán gần bằng mức ngày thường."],
    ]);
    // A forecast that did not start today is held against the 28 days before it, named so.
    const old = salesForecast(detail({ d7: 2, d14: 4, d28: 8 }, { ...usual(2, 4, 8.2), stockoutDays28: 0, unknownStockoutDays28: 0 }, { history: history([...Array(20).fill(0), ...Array(8).fill(1)]) }), "cái", "2026-12-30")!;
    expect(old.compare!.rows[0].title).toBe("So với 28 ngày trước kỳ dự báo");
  });

  it("a short history says so, a base of 0 gets no share, a missing base is left out, and none at all says so", () => {
    const young = salesForecast(detail({ d7: 7, d14: 14, d28: 28 }, { stockoutDays28: 0, unknownStockoutDays28: 0 }, { history: history(Array(10).fill(1)) }), "cái", "2026-12-28")!;
    expect(young.compare!.rows).toEqual([{ key: "past", title: "So với 28 ngày vừa qua", label: "Đã bán 18/12–27/12 (10 ngày)", value: "10 cái", remark: null, notes: ["Lịch sử bán mới có 10 ngày, chưa đủ 28 ngày để đối chiếu."] }]);
    // Its stock-out days, no longer on the chart, are said here.
    const youngOut = salesForecast(detail({ d7: 7, d14: 14, d28: 28 }, { stockoutDays28: 2, unknownStockoutDays28: 0 }, { history: history(Array(10).fill(1)) }), "cái", "2026-12-28")!;
    expect(youngOut.compare!.rows[0].notes).toEqual(["Lịch sử bán mới có 10 ngày, chưa đủ 28 ngày để đối chiếu.", "Có 2 ngày hết hàng trong kỳ, số bán ghi nhận có thể thấp hơn nhu cầu thực tế."]);
    const none = salesForecast(detail({ d7: 1, d14: 2, d28: 4 }, { ...usual(0, 0, 0), stockoutDays28: 0, unknownStockoutDays28: 0 }, { history: history(Array(28).fill(0)) }), "cái", "2026-12-28")!;
    expect(none.compare!.rows.map((row) => [row.value, row.remark])).toEqual([["0 cái", null], ["0 cái", null]]);
    // A history that does not end on the forecast's last day is not taken as the 28 days before it.
    const shifted = salesForecast(detail({ d7: 7, d14: 14, d28: 28 }, {}, { history: history(Array(28).fill(1), "2026-12-26") }), "cái", "2026-12-28")!;
    expect(shifted.compare).toEqual({ rows: [], empty: "Chưa đủ số liệu để đối chiếu với kỳ trước." });
  });
});

describe("a product that sold nothing and is expected to sell nothing", () => {
  const zero = (over: { history?: number[]; p90?: number; daily?: number } = {}) => {
    const item = detail({ d7: 0, d14: 0, d28: 0 }, { ...usual(0, 0, 0), quantiles: { d7: q(0, 0), d14: q(0, 0), d28: q(0, over.p90 ?? 0) } }, { history: history(over.history ?? Array(56).fill(0)) });
    item.forecast.model = "MEAN_28";
    item.forecast.dailyRates = Array(28).fill(over.daily ?? 0);
    return salesForecast(item, "chai", "2026-12-28")!;
  };
  it("reads in a few lines: the 0, no sales before, the method and what is not verified of the stock", () => {
    expect(zero()).toMatchObject({ kind: "ZERO", main: "0 chai", range: null, compare: null, short: [],
      zero: ["28 ngày trước chưa ghi nhận số bán.", "Dự báo theo mức bán trung bình 28 ngày gần đây.", "Chưa xác minh tình trạng hết hàng trong 28 ngày này."] });
  });
  it("is not used when something sold, the range reaches above 0, or a day is expected above 0", () => {
    expect(zero({ history: [...Array(55).fill(0), 1] }).kind).toBe("READY");
    expect(zero({ p90: 2 }).kind).toBe("READY");
    expect(zero({ p90: 2 }).range?.text).toBe("0–2 chai");
    expect(zero({ daily: 0.01 }).kind).toBe("READY");
  });
});

describe("the stock-out notes kept for other readers, and the chart's own note", () => {
  it("says only the days out of stock beside a history shorter than 28 days, which is never compared", () => {
    expect([historyNote(0, 18, false), historyNote(null, null, false), historyNote(2, 18, false)]).toEqual([null, null, "Có ít nhất 2 ngày hết hàng trong kỳ này. Số bán ghi nhận có thể thấp hơn nhu cầu thực tế."]);
  });
  it("says on the chart only what the chart cannot tell; the count of days is block 1's", () => {
    const item = detail({ d7: 4, d14: 9, d28: 18 });
    render(<SalesForecastChart asOf={ASOF} daily={item.forecast.dailyRates} history={history(Array(56).fill(1))} stockoutDays={10} today="2026-12-28" unknownDays={null} unit="cái" />);
    expect(screen.getByText("Biểu đồ chưa phân biệt được ngày hết hàng với ngày không phát sinh số bán.")).toBeInTheDocument();
    expect(screen.queryByText(/10 ngày hết hàng/)).not.toBeInTheDocument();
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
    expect(screen.getByText("Biểu đồ chưa phân biệt được ngày hết hàng với ngày không phát sinh số bán.")).toBeInTheDocument();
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

  // Read on the forecast's first day (27/12 17:00 UTC = 28/12 00:00 in Việt Nam).
  const supply = (over: Partial<SupplyView> = {}) => ({ forecastAsOf: ASOF, evaluatedAt: "2026-12-27T17:00:00.000Z", ...over }) as SupplyView;
  const sum = (from: number, to: number) => daily.slice(from, to + 1).reduce((a, b) => a + b, 0);
  const after = (over: Partial<AfterWindow> = {}): AfterWindow => ({ from: "2027-01-02", to: "2027-01-08", demand: r1(sum(5, 11)), supply: supply(), ...over });

  it("keeps the alert tab's figures and days, the wait and what follows the landing, when both are read from this very forecast", () => {
    expect(waitContext(window, projection(), forecast, "cái", after())).toEqual({
      wait: { from: "2026-12-28", to: "2027-01-01", value: "3 cái" },
      after: { from: "2027-01-02", to: "2027-01-08", value: `${amountText(r1(sum(5, 11)))} cái` },
    });
  });

  it("checks each row on its own: a wait from another run still leaves the landing row, and the other way round", () => {
    expect(waitContext(window, projection({ forecastAsOf: "2026-12-26" }), forecast, "cái", after())).toMatchObject({ wait: null, after: { from: "2027-01-02" } });
    expect(waitContext(window, projection(), forecast, "cái", after({ demand: r1(sum(5, 11)) + 1 }))).toMatchObject({ wait: { value: "3 cái" }, after: null });
  });

  it("gives no landing row for another run, another read day, days past the forecast or a sum that is not the days'", () => {
    const only = (row: AfterWindow) => waitContext(null, projection(), forecast, "cái", row);
    expect(only(after())).not.toBeNull();
    expect(only(after({ supply: supply({ forecastAsOf: "2026-12-26" }) }))).toBeNull();
    expect(only(after({ supply: supply({ evaluatedAt: "2026-12-28T17:00:00.000Z" }) }))).toBeNull();
    expect(only(after({ to: "2027-01-30", demand: r1(sum(5, 27)) }))).toBeNull();
    expect(only(after({ from: "2026-12-27" }))).toBeNull();
    expect(only(after({ demand: r1(sum(5, 10)) }))).toBeNull();
  });

  it("gives no wait row for another run, another start, the average without a forecast, or no window", () => {
    expect(waitContext(window, projection({ forecastAsOf: "2026-12-26" }), forecast, "cái")).toBeNull();
    expect(waitContext({ ...window, from: "2026-12-29" }, projection(), forecast, "cái")).toBeNull();
    expect(waitContext(window, projection({}, Array(28).fill(0.9)), forecast, "cái")).toBeNull();
    expect(waitContext(null, projection(), forecast, "cái")).toBeNull();
    expect(waitContext(window, projection(), { ...forecast, status: "INSUFFICIENT_DATA" }, "cái", after())).toBeNull();
  });
});
