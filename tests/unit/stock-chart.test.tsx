import { render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { StockProjection, StockProjectionResult } from "@/api/ai-insights";
import { StockChart, StockTooltip } from "@/pages/ai-insights/charts/stock-chart";
import { NOW_LABEL, buildStockChart, orderLineLabel, type StockRow } from "@/pages/ai-insights/charts/stock-chart-data";

const projection = (overrides: Partial<StockProjection> = {}): StockProjection => ({
  basis: "FORECAST",
  stock: [7, 4, 1, ...Array(25).fill(0)],
  demand: Array.from({ length: 28 }, (_, index) => 3 + (index % 2)),
  withOrder: { qty: 29, arrivalOffset: 5, stock: [7, 4, 1, 0, 0, 26, ...Array(22).fill(23)] },
  arrivals: [], stockoutOffset: 3, safetyStock: 6, leadTimeDays: 5, ...overrides,
});
const result = (overrides: Partial<StockProjection> = {}): StockProjectionResult => ({
  startDate: "2026-12-03", evaluatedAt: "2026-12-03T07:05:00.000Z", forecastAsOf: "2026-12-02", projection: projection(overrides),
});

// The projections below start on 03/12: read on that day unless a test says otherwise.
beforeEach(() => { vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-03T05:00:00Z")); });
afterEach(() => { vi.useRealTimers(); });

describe("buildStockChart", () => {
  it("names the day of the order on its line from the projection's own first day, never today's date in its place", () => {
    expect(buildStockChart(result(), 10, "chai", "2026-12-03")!.orderWhen).toBe("hôm nay");
    const older = buildStockChart(result(), 10, "chai", "2026-12-28")!;
    expect(older.orderWhen).toBe("ngày 03/12");
    expect(older.markers.find((marker) => marker.key === "08/12")).toMatchObject({ label: null, tone: "info" });
    expect(older.rows.find((row) => row.label === "08/12")?.marks).toEqual(["Dự kiến hàng về nếu đặt ngày 03/12 (ước tính)"]);
    expect(older.keyDates).toContain("Nếu đặt ngày 03/12, hàng về khoảng ngày 08/12 (ước tính).");
    expect(orderLineLabel("12 chai", "hôm nay")).toBe("Tồn kho có thể bán nếu đặt thêm 12 chai hôm nay");
    expect(orderLineLabel("12 chai", "ngày 28/12")).toBe("Tồn kho có thể bán nếu đặt thêm 12 chai ngày 28/12");
    expect(orderLineLabel("12 chai", null)).toBe("Tồn kho có thể bán theo phương án đặt thêm 12 chai");
  });

  it("starts from what can be sold, and on a day a lot reaches its mark says what is taken out besides the sales", () => {
    const model = buildStockChart(result({ sellableStart: 12, stock: [9, 4, 1, ...Array(25).fill(0)], writeOff: [0, 2, ...Array(26).fill(0)] }), 20)!;
    // The server's start, not the stock on hand.
    expect(model.rows[0].stock).toBe(12);
    expect(model.rows[2]).toMatchObject({ label: "04/12", stock: 4, demand: 4, writeOff: 2, startOfDay: 9, startWithOrder: 7 });
    expect(model.rows[1]).toMatchObject({ writeOff: null, startOfDay: 12 });
    expect(model.notes).toContain("Tồn kho dự kiến đã tính đến lượng hàng không còn được bán khi đến mốc xử lý.");
    expect(buildStockChart(result(), 10)!.notes).not.toContain("Tồn kho dự kiến đã tính đến lượng hàng không còn được bán khi đến mốc xử lý.");
  });

  it("on a day a lot reaches its mark, shows every part of the day so they add up to its end, and sold apart from demand when short", () => {
    const day = (row: Partial<StockRow>): StockRow => ({
      label: "05/01", day: "2027-01-05", stock: 17, withOrder: null, demand: 2, arrivals: ["Dự kiến nhận 10 chai · đơn PO-1"], writeOff: 3,
      startOfDay: 12, startWithOrder: null, received: 10, receivedWithOrder: null, ...row,
    });
    const terms = (row: StockRow) => {
      const { container, unmount } = render(<StockTooltip active orderFrom={null} orderQty={null} payload={[{ payload: row }]} unit="chai" />);
      const rows = Array.from(container.querySelectorAll(".td-tooltip-day > div")).map((item) => item.textContent);
      const text = container.textContent;
      unmount();
      return { rows, text };
    };
    // 12 + 10 − 3 − 2 = 17.
    const full = terms(day({}));
    expect(full.rows).toEqual(["Tồn đầu ngày12 chai", "Cộng hàng dự kiến nhận10 chai", "Trừ hàng không còn bán được do đến mốc xử lý3 chai", "Trừ lượng dự kiến bán2 chai"]);
    expect(full.text).toContain("Tồn có thể bán cuối ngày: 17 chai");
    // 4 − 3 leaves 1 for a demand of 5: 1 sold, 4 short.
    expect(terms(day({ stock: 0, demand: 5, startOfDay: 4, received: 0, arrivals: [] })).rows).toEqual([
      "Tồn đầu ngày4 chai", "Trừ hàng không còn bán được do đến mốc xử lý3 chai", "Trừ lượng dự kiến bán được1 chai", "Nhu cầu dự báo5 chai, thiếu 4 chai",
    ]);
    // No lot at its mark that day: no breakdown.
    expect(terms(day({ writeOff: null })).rows).toEqual([]);
  });

  it("starts from the stock now, then each day's stock at its end, with the stockout and the shortage on the right days", () => {
    const model = buildStockChart(result(), 10)!;
    expect(model.rows).toHaveLength(29);
    expect(model.rows[0]).toMatchObject({ label: NOW_LABEL, day: "2026-12-03", stock: 10, demand: null });
    expect(model.rows[1]).toMatchObject({ label: "03/12", stock: 7, demand: 3 });
    expect(model.rows[4]).toMatchObject({ label: "06/12", stock: 0 });
    expect(model.stockoutDate).toBe("2026-12-06");
    expect(model.shortage).toEqual({ from: "06/12", to: "07/12", days: 2, open: false });
    // Short names on the lines, the one too close to the running out left bare; the full words in the tooltip of each day.
    expect(model.markers).toEqual([
      { key: "06/12", label: "Hết hàng", tone: "bad", anchor: "middle" },
      { key: "08/12", label: null, tone: "info" },
    ]);
    expect(model.rows.find((row) => row.label === "06/12")?.marks).toEqual(["Dự kiến hết hàng: ngày đầu tiên không đủ hàng để bán"]);
    expect(model.withOrderQty).toBe(29);
    expect(model.withOrderFrom).toBe("2026-12-08");
    expect(model.keyDates).toEqual([
      "Hôm nay còn 10 cái có thể bán.",
      "Dự kiến hết hàng ngày 06/12.",
      "Nếu đặt hôm nay, hàng về khoảng ngày 08/12 (ước tính).",
      "Có thể thiếu hàng khoảng 2 ngày.",
    ]);
  });

  it("marks each order on its day and measures the shortage up to the order that can still save the product", () => {
    const model = buildStockChart(result({
      arrivals: [{ offset: 1, poCode: "PO-1", qty: 4, overdue: true }, { offset: 6, poCode: "PO-2", qty: 20, overdue: false }],
      withOrder: null,
    }), 10)!;
    expect(model.markers.map((marker) => [marker.key, marker.label])).toEqual([["04/12", null], ["06/12", "Hết hàng"], ["09/12", null]]);
    expect(model.rows[2].marks).toEqual(["PO-1: đơn đã quá ngày giao, ngày về được tạm tính"]);
    expect(model.shortage).toEqual({ from: "06/12", to: "08/12", days: 3, open: false });
    expect(model.rows[2].arrivals).toEqual(["Dự kiến nhận 4 cái · đơn PO-1"]);
    expect(model.keyDates).toContain("PO-1: 4 cái về ngày 04/12 (đã quá ngày giao, ngày về được tạm tính).");
    expect(model.markers.some((marker) => marker.tone === "info")).toBe(false);
    expect(model.milestones.find((item) => item.key === "arrival-PO-1")?.note).toBe("đơn đã quá ngày giao");
  });

  it("shows the lines of one order landing the same day as one delivery", () => {
    const model = buildStockChart(result({ arrivals: [{ offset: 6, poCode: "PO-2", qty: 4, overdue: false }, { offset: 6, poCode: "PO-2", qty: 6, overdue: false }], withOrder: null }), 10)!;
    expect(model.markers.filter((marker) => marker.tone === "good").map((marker) => marker.key)).toEqual(["09/12"]);
    expect(model.rows[7].arrivals).toEqual(["Dự kiến nhận 10 cái · đơn PO-2"]);
    expect(model.milestones.filter((item) => item.key.startsWith("arrival")).map((item) => item.value)).toEqual(["10 cái"]);
  });

  it("never calls an order with no delivery day late: past its estimate, or only an estimate", () => {
    const model = buildStockChart(result({
      arrivals: [{ offset: 1, poCode: "PO-1", qty: 4, overdue: true }, { offset: 6, poCode: "PO-2", qty: 20, overdue: false }], withOrder: null,
    }), 10, "cái", "2026-12-03", new Set(["PO-1", "PO-2"]))!;
    expect(model.rows[2].marks).toEqual(["PO-1: đã qua ngày nhận ước tính, ngày về được tạm tính"]);
    expect(model.keyDates).toContain("PO-1: 4 cái về ngày 04/12 (chưa ghi nhận ngày giao, đã qua ngày nhận ước tính; ngày về được tạm tính).");
    expect(model.keyDates).toContain("PO-2: 20 cái về ngày 09/12 (ngày nhận ước tính).");
    expect(model.milestones.filter((item) => item.key.startsWith("arrival")).map((item) => item.note)).toEqual(["đã qua ngày nhận ước tính", "ngày nhận ước tính"]);
  });

  it("says the first point of a projection counted from another day as that day, never as today", () => {
    const model = buildStockChart(result({ stock: [0, ...Array(27).fill(0)] }), 10, "cái", "2026-12-28")!;
    expect(model.rows[0]).toMatchObject({ label: "Ngày bắt đầu 03/12", origin: "Ngày bắt đầu 03/12" });
    expect(model.keyDates[0]).toBe("Tồn kho có thể bán tại ngày bắt đầu 03/12: 10 cái.");
    expect(model.milestones[0].title).toBe("Ngày bắt đầu");
    expect(buildStockChart(result({ stockoutOffset: 0 }), 10, "cái", "2026-12-28")!.keyDates).toContain("Có thể hết hàng ngay ngày bắt đầu 03/12.");
    const { container } = render(<StockTooltip active orderFrom={null} orderQty={null} payload={[{ payload: model.rows[0] }]} unit="cái" />);
    expect(container.textContent).toContain("Ngày bắt đầu 03/12");
    expect(container.textContent).toContain("Tồn kho có thể bán tại ngày bắt đầu: 10 cái");
    expect(container.textContent).not.toContain("Hôm nay");
    const today = buildStockChart(result(), 10, "cái", "2026-12-03")!;
    expect([today.rows[0].label, today.milestones[0].title, today.keyDates[0]]).toEqual([NOW_LABEL, "Hôm nay", "Hôm nay còn 10 cái có thể bán."]);
  });

  it("says the stock lasts when it does not run out, with no shortage and no stockout marker", () => {
    const model = buildStockChart(result({ stock: Array.from({ length: 28 }, (_, index) => 100 - index), stockoutOffset: null, withOrder: null }), 100)!;
    expect(model.shortage).toBeNull();
    expect(model.stockoutDate).toBeNull();
    expect(model.markers).toEqual([]);
    expect(model.keyDates[1]).toBe("Tồn đủ bán ít nhất 28 ngày tới, còn khoảng 73 cái vào ngày 30/12.");
  });

  it("is already out of stock today, and notes when goods only come after the days drawn", () => {
    const model = buildStockChart(result({ stockoutOffset: 0, stock: Array(28).fill(0), withOrder: null, leadTimeDays: 40 }), 0)!;
    expect(model.keyDates[1]).toBe("Có thể hết hàng ngay hôm nay.");
    expect(model.shortage).toMatchObject({ from: "03/12", to: "30/12" });
    expect(model.keyDates).toContain("Nếu đặt hôm nay, hàng về sau ngày thứ 28.");
    expect(model.markers).toEqual([{ key: "03/12", label: "Hết hàng", tone: "bad", anchor: "start" }]);
    // Nothing to sell now: never "còn … · hết hàng".
    expect(model.milestones[0]).toMatchObject({ value: "Hiện không còn hàng có thể bán", tone: "bad" });
  });

  it("tells what there is now from the day expected to end empty, and keeps names off the edges", () => {
    // 1 left now, gone by the end of today (a day short), goods tomorrow.
    const model = buildStockChart(result({ stockoutOffset: 0, stock: [0, 12, ...Array(26).fill(10)], arrivals: [{ offset: 1, poCode: "PO-1", qty: 12, overdue: true }], withOrder: null,
      shortage: { periods: [{ fromOffset: 0, toOffset: 0, from: "2026-12-03", to: "2026-12-03", days: 1, units: 2 }], days: 1, units: 2, beyondHorizon: false } }), 1, "chai")!;
    expect(model.milestones[0]).toMatchObject({ value: "Hiện còn 1 chai", note: "Dự kiến hết hàng trong hôm nay · thiếu hàng khoảng 1 ngày" });
    expect(model.markers.map((marker) => [marker.label, marker.anchor ?? null])).toEqual([["Hết hàng", "start"], [null, null]]);
    // A one-day band holds no words.
    expect(model.shortageLabel).toBeNull();
  });

  it("never stretches a shortage past the last projected day to an order landing after it, and says it reaches the end", () => {
    // Out on day 20, the order lands on day 35 (after the 28 days): short from 20 to the end, never "about 15 days".
    const stock = [...Array.from({ length: 20 }, (_, index) => 40 - 2 * (index + 1)), ...Array(8).fill(0)];
    const model = buildStockChart(result({ stock, stockoutOffset: 19, withOrder: null, arrivals: [{ offset: 35, poCode: "PO-1", qty: 30, overdue: false }],
      shortage: { periods: [{ fromOffset: 20, toOffset: 27, from: "2026-12-23", to: "2026-12-30", days: 8, units: 16 }], days: 8, units: 16, beyondHorizon: true } }), 40)!;
    expect(model.shortage).toEqual({ from: "23/12", to: "30/12", days: 8, open: true });
    expect(model.milestones.find((item) => item.key === "stockout")?.note).toBe("thiếu hàng đến hết kỳ dự báo (30/12)");
    expect(model.keyDates).toContain("Có thể thiếu hàng từ ngày 23/12 đến hết kỳ dự báo (30/12).");
    expect(model.shortageLabel).toBeNull();
    expect(JSON.stringify(model)).not.toMatch(/15 ngày/);
  });

  it("lists the dates that matter in order, with the stock now, the stockout and when goods come", () => {
    const model = buildStockChart(result(), 10)!;
    expect(model.milestones.map((item) => [item.key, item.day, item.title])).toEqual([
      ["now", "2026-12-03", "Hôm nay"], ["stockout", "2026-12-06", "Dự kiến hết hàng"], ["estimate", "2026-12-08", "Dự kiến hàng về"],
    ]);
    expect(model.milestones[0]).toMatchObject({ value: "Còn 10 cái", note: "Nên đặt hàng ngay" });
    expect(model.milestones[1]).toMatchObject({ value: "Sau 3 ngày", note: "thiếu hàng khoảng 2 ngày" });
    // Sold out exactly at the end of the day before the stockout (the first day not met): the card says where the line
    // reaches 0, so the line and the mark do not read as two results.
    const exact = buildStockChart(result({ stock: [8, 4, 0, 0, 0], demand: [2, 4, 4, 4, 4], stockoutOffset: 3 }), 10)!;
    expect(exact.milestones.find((item) => item.key === "stockout")).toMatchObject({ day: "2026-12-06", value: "Tồn cuối ngày 05/12 về 0" });
    expect(model.milestones[2].note).toBe("nếu đặt hôm nay");
  });

  it("says by when to order when there is still time, and shows each order on the way instead when one comes", () => {
    const late = buildStockChart(result({ stock: Array.from({ length: 28 }, (_, index) => Math.max(0, 40 - index * 4)), stockoutOffset: 9, leadTimeDays: 4, withOrder: null }), 40)!;
    expect(late.milestones.map((item) => [item.key, item.day])).toContainEqual(["order-by", "2026-12-08"]);
    expect(late.milestones.find((item) => item.key === "order-by")?.note).toBe("Dự kiến nhận hàng ngày 12/12 nếu đặt ngày này");
    expect(late.milestones[0].note).toBeUndefined();
    const covered = buildStockChart(result({ arrivals: [{ offset: 4, poCode: "PO-9", qty: 30, overdue: false }], stockoutOffset: 3, withOrder: null }), 10)!;
    expect(covered.milestones.map((item) => item.key)).toEqual(["now", "stockout", "arrival-PO-9"]);
    expect(covered.milestones.find((item) => item.key === "arrival-PO-9")).toMatchObject({ title: "Hàng đang về", value: "30 cái", note: "theo đơn đã đặt", hint: "Đơn PO-9" });
    expect(covered.milestones.some((item) => item.key === "order-by")).toBe(false);
  });

  it("says how the sales pace was worked out only when it is not a forecast; a forecast flat by stretches is not guessed to be one by ranges", () => {
    expect(buildStockChart(result({ basis: "AVERAGE" }), 10)!.notes[0]).toMatch(/mức bán trung bình 30 ngày/);
    // The server sends the forecast day by day (v2); a flat one is a flat forecast, not a split by ranges.
    const flat = [...Array(7).fill(3), ...Array(7).fill(4), ...Array(14).fill(2)];
    expect(buildStockChart(result({ demand: flat }), 10)!.notes).toEqual([]);
    expect(buildStockChart(result(), 10)!.notes).toEqual([]);
  });

  it("has nothing to draw without a projection or a start day, and falls back to the first day's stock when the stock now is unknown", () => {
    expect(buildStockChart(null, 10)).toBeNull();
    expect(buildStockChart({ startDate: null, evaluatedAt: null, forecastAsOf: null, projection: null }, 10)).toBeNull();
    expect(buildStockChart({ ...result(), startDate: null }, 10)).toBeNull();
    expect(buildStockChart(result(), null)!.rows[0].stock).toBe(10);
  });
});

describe("StockChart", () => {
  it("draws the line with an accessible description, the dates that matter and a legend that matches what is drawn", () => {
    render(<StockChart currentStock={10} result={result()} />);
    expect(screen.getByRole("img", { name: /Biểu đồ tồn kho có thể bán dự kiến\. Hôm nay còn 10 cái có thể bán\. Dự kiến hết hàng ngày 06\/12\./ })).toBeInTheDocument();
    const dates = within(screen.getByRole("list", { name: "Các mốc ngày" }));
    expect(dates.getByText("Dự kiến hết hàng")).toBeInTheDocument();
    expect(dates.getByText("thiếu hàng khoảng 2 ngày")).toBeInTheDocument();
    expect(dates.getByText("nếu đặt hôm nay")).toBeInTheDocument();
    expect(screen.getByText("Tồn kho có thể bán nếu không nhập thêm")).toBeInTheDocument();
    expect(screen.getByText("Tồn kho có thể bán nếu đặt thêm 29 cái hôm nay")).toBeInTheDocument();
    expect(screen.getByText("Thiếu hàng nếu không đặt thêm")).toBeInTheDocument();
    expect(screen.getByText("Tồn kho dự phòng")).toBeInTheDocument();
  });

  it("names another day of the plan on the legend and the dates, not today", () => {
    render(<StockChart currentStock={10} result={{ ...result(), startDate: "2026-12-01" }} />);
    expect(screen.getByText("Tồn kho có thể bán nếu đặt thêm 29 cái ngày 01/12")).toBeInTheDocument();
    expect(within(screen.getByRole("list", { name: "Các mốc ngày" })).getByText("nếu đặt ngày 01/12")).toBeInTheDocument();
    expect(screen.queryByText(/nếu đặt thêm 29 cái hôm nay/)).not.toBeInTheDocument();
  });

  it("leaves out the legend entries it does not draw", () => {
    render(<StockChart currentStock={100} result={result({ stock: Array(28).fill(100), stockoutOffset: null, withOrder: null, safetyStock: null })} />);
    expect(screen.queryByText("Thiếu hàng nếu không đặt thêm")).not.toBeInTheDocument();
    expect(screen.queryByText("Tồn kho dự phòng")).not.toBeInTheDocument();
    expect(screen.queryByText(/Nếu nhập/)).not.toBeInTheDocument();
  });
});
