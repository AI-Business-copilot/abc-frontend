import { describe, expect, it } from "vitest";

import { buildExpiryChart } from "@/pages/ai-insights/charts/expiry-chart-data";

describe("expiry chart", () => {
  const input = { lotQuantity: 60, atRiskQty: 40, daysToExpiry: 10, startDay: "2026-12-04" };
  const withStages = { ...input, thresholds: { discountDays: 7, clearanceDays: 3 } };

  it("draws what is left of the lot from today's quantity to what is left at expiry, without claiming a pace for any day", () => {
    const model = buildExpiryChart(input)!;
    expect(model.rows).toHaveLength(11);
    expect(model.rows[0]).toEqual({ label: "04/12", day: "2026-12-04", expected: 60 });
    expect(model.rows[10]).toEqual({ label: "14/12", day: "2026-12-14", expected: 40 });
    expect(model.expiryLabel).toBe("14/12");
    expect(model.soldByExpiry).toBe(20);
    expect(model.keyDates).toContain("Để bán hết kịp cần bán khoảng 6 sản phẩm mỗi ngày.");
  });

  it("stops selling at the handling mark: the line reaches what is left there and stays flat to the expiry day", () => {
    const model = buildExpiryChart(withStages)!;
    expect(model.bands).toEqual([
      { key: "PLAN", title: "Lên kế hoạch", from: "04/12", to: "06/12" },
      { key: "DISCOUNT", title: "Giảm giá", from: "07/12", to: "10/12" },
      { key: "CLEARANCE", title: "Xử lý", from: "11/12", to: "14/12" },
    ]);
    expect(model.milestones.map((item) => [item.key, item.day, item.value])).toEqual([
      ["now", "2026-12-04", "Còn 60 sản phẩm"],
      ["discount", "2026-12-07", "Còn khoảng 51"],
      ["clearance", "2026-12-11", "Còn khoảng 40"],
      ["expiry", "2026-12-14", "Còn khoảng 40"],
    ]);
    expect(model.milestones[0].note).toBe("Đang ở giai đoạn lên kế hoạch");
    expect(model.milestones[2].note).toBe("ngừng bán, trả nhà cung cấp hoặc cách ly");
    expect(model.milestones[3].note).toBe("không bán sau mốc xử lý");
    expect(model.marks.map((mark) => [mark.label, mark.left])).toEqual([["04/12", 60], ["07/12", 51.4], ["11/12", 40], ["14/12", 40]]);
    expect(model.rows.slice(7).map((row) => row.expected)).toEqual([40, 40, 40, 40]);
    expect(model.keyDates).toContain("Mốc xử lý ngày 11/12: còn khoảng 40 sản phẩm.");
    expect(model.keyDates).toContain("Nếu bán như hiện nay, đến mốc xử lý còn khoảng 40 sản phẩm chưa bán được.");
    expect(model.keyDates).toContain("Để bán hết trước mốc xử lý cần bán khoảng 9 sản phẩm mỗi ngày.");
  });

  it("leaves out the marks a lot has already passed and starts the bands where the lot stands", () => {
    const model = buildExpiryChart({ ...input, thresholds: { discountDays: 30, clearanceDays: 3 } })!;
    expect(model.bands.map((band) => band.key)).toEqual(["DISCOUNT", "CLEARANCE"]);
    expect(model.bands[0].from).toBe("04/12");
    expect(model.milestones.map((item) => item.key)).toEqual(["now", "clearance", "expiry"]);
    expect(model.milestones[0].note).toBe("Đang ở giai đoạn giảm giá");
    // At or past the handling mark the lot no longer sells, so there is no line to draw.
    expect(buildExpiryChart({ ...input, thresholds: { discountDays: 30, clearanceDays: 15 } })).toBeNull();
    expect(buildExpiryChart({ ...input, thresholds: { discountDays: 30, clearanceDays: 10 } })).toBeNull();
  });

  it("draws no stages when the thresholds are missing or out of order", () => {
    expect(buildExpiryChart(input)!.bands).toEqual([]);
    expect(buildExpiryChart({ ...input, thresholds: { discountDays: 3, clearanceDays: 7 } })!.bands).toEqual([]);
  });

  it("draws nothing when nothing is expected to sell, the day has passed or the lot is empty", () => {
    expect(buildExpiryChart({ ...input, atRiskQty: 60 })).toBeNull();
    expect(buildExpiryChart({ ...input, daysToExpiry: 0 })).toBeNull();
    expect(buildExpiryChart({ ...input, lotQuantity: 0 })).toBeNull();
  });

  it("never reports more left than the lot holds", () => {
    expect(buildExpiryChart({ ...input, atRiskQty: 90 })).toBeNull();
    expect(buildExpiryChart({ ...input, atRiskQty: -5 })!.leftAtExpiry).toBe(0);
  });
});
