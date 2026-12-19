import { render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { StockProjection, StockProjectionResult } from "@/api/ai-insights";
import { StockChart } from "@/pages/ai-insights/charts/stock-chart";
import { NOW_LABEL, buildStockChart } from "@/pages/ai-insights/charts/stock-chart-data";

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

describe("buildStockChart", () => {
  it("starts from the stock now, then each day's stock at its end, with the stockout and the shortage on the right days", () => {
    const model = buildStockChart(result(), 10)!;
    expect(model.rows).toHaveLength(29);
    expect(model.rows[0]).toMatchObject({ label: NOW_LABEL, day: "2026-12-03", stock: 10, demand: null });
    expect(model.rows[1]).toMatchObject({ label: "03/12", stock: 7, demand: 3 });
    expect(model.rows[4]).toMatchObject({ label: "06/12", stock: 0 });
    expect(model.stockoutDate).toBe("2026-12-06");
    expect(model.shortage).toEqual({ from: "06/12", to: "07/12", days: 2 });
    expect(model.markers).toEqual([
      { key: "06/12", label: "Dự kiến hết hàng 06/12", tone: "bad" },
      { key: "08/12", label: "Dự kiến hàng về 08/12 (nếu đặt hôm nay)", tone: "info" },
    ]);
    expect(model.withOrderQty).toBe(29);
    expect(model.withOrderFrom).toBe("2026-12-08");
    expect(model.keyDates).toEqual([
      "Hôm nay còn 10 cái.",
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
    expect(model.markers.map((marker) => marker.label)).toEqual(["Dự kiến hết hàng 06/12", "Dự kiến nhận 4 cái từ đơn đã đặt (quá hẹn)", "Dự kiến nhận 20 cái từ đơn đã đặt"]);
    expect(model.shortage).toEqual({ from: "06/12", to: "08/12", days: 3 });
    expect(model.rows[2].arrivals).toEqual(["Dự kiến nhận 4 cái · đơn PO-1"]);
    expect(model.keyDates).toContain("PO-1: 4 cái về ngày 04/12 (đã quá ngày giao, tạm tính ngày mai).");
    expect(model.markers.some((marker) => marker.tone === "info")).toBe(false);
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
    expect(model.markers).toEqual([{ key: "03/12", label: "Dự kiến hết hàng 03/12", tone: "bad" }]);
  });

  it("lists the dates that matter in order, with the stock now, the stockout and when goods come", () => {
    const model = buildStockChart(result(), 10)!;
    expect(model.milestones.map((item) => [item.key, item.day, item.title])).toEqual([
      ["now", "2026-12-03", "Hôm nay"], ["stockout", "2026-12-06", "Dự kiến hết hàng"], ["estimate", "2026-12-08", "Dự kiến hàng về"],
    ]);
    expect(model.milestones[0]).toMatchObject({ value: "Còn 10 cái", note: "Nên đặt hàng ngay" });
    expect(model.milestones[1]).toMatchObject({ value: "Sau 3 ngày", note: "thiếu hàng khoảng 2 ngày" });
    expect(model.milestones[2].note).toBe("nếu đặt hôm nay");
  });

  it("says by when to order when there is still time, and shows each order on the way instead when one comes", () => {
    const late = buildStockChart(result({ stock: Array.from({ length: 28 }, (_, index) => Math.max(0, 40 - index * 4)), stockoutOffset: 9, leadTimeDays: 4, withOrder: null }), 40)!;
    expect(late.milestones.map((item) => [item.key, item.day])).toContainEqual(["order-by", "2026-12-08"]);
    expect(late.milestones[0].note).toBeUndefined();
    const covered = buildStockChart(result({ arrivals: [{ offset: 4, poCode: "PO-9", qty: 30, overdue: false }], stockoutOffset: 3, withOrder: null }), 10)!;
    expect(covered.milestones.map((item) => item.key)).toEqual(["now", "stockout", "arrival-PO-9"]);
    expect(covered.milestones.find((item) => item.key === "arrival-PO-9")).toMatchObject({ title: "Hàng đang về", value: "30 cái", note: "theo đơn đã đặt", hint: "Đơn PO-9" });
    expect(covered.milestones.some((item) => item.key === "order-by")).toBe(false);
  });

  it("says how the sales pace was worked out only when it is not a day-by-day forecast", () => {
    expect(buildStockChart(result({ basis: "AVERAGE" }), 10)!.notes[0]).toMatch(/mức bán trung bình 30 ngày/);
    const flat = [...Array(7).fill(3), ...Array(7).fill(4), ...Array(14).fill(2)];
    expect(buildStockChart(result({ demand: flat }), 10)!.notes[0]).toMatch(/không phải dự báo từng ngày/);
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
    expect(screen.getByRole("img", { name: /Biểu đồ tồn kho dự kiến\. Hôm nay còn 10 cái\. Dự kiến hết hàng ngày 06\/12\./ })).toBeInTheDocument();
    const dates = within(screen.getByRole("list", { name: "Các mốc ngày" }));
    expect(dates.getByText("Dự kiến hết hàng")).toBeInTheDocument();
    expect(dates.getByText("thiếu hàng khoảng 2 ngày")).toBeInTheDocument();
    expect(dates.getByText("nếu đặt hôm nay")).toBeInTheDocument();
    expect(screen.getByText("Tồn kho dự kiến cuối mỗi ngày")).toBeInTheDocument();
    expect(screen.getByText("Tồn kho dự kiến nếu đặt thêm 29 cái hôm nay")).toBeInTheDocument();
    expect(screen.getByText("Thời gian dự kiến thiếu hàng")).toBeInTheDocument();
    expect(screen.getByText("Tồn dự phòng")).toBeInTheDocument();
  });

  it("leaves out the legend entries it does not draw", () => {
    render(<StockChart currentStock={100} result={result({ stock: Array(28).fill(100), stockoutOffset: null, withOrder: null, safetyStock: null })} />);
    expect(screen.queryByText("Thời gian dự kiến thiếu hàng")).not.toBeInTheDocument();
    expect(screen.queryByText("Tồn dự phòng")).not.toBeInTheDocument();
    expect(screen.queryByText(/Nếu nhập/)).not.toBeInTheDocument();
  });
});
