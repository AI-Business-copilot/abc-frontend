import { describe, expect, it } from "vitest";

import type { InventorySignal } from "@/api/ai-insights";
import { otherAlerts } from "@/pages/ai-insights/today/other-alerts";

const TODAY = "2026-12-28";
const signal = (overrides: Partial<InventorySignal>): InventorySignal => ({
  id: "x", type: "DECLINING_SALES", severity: "MEDIUM", status: "OPEN", reasonCode: "R", suggestedAction: "INVESTIGATE", metrics: {},
  lotNumber: null, expirationDate: null, lastDetectedAt: "2026-12-28T00:00:00Z", current: true, dataAsOf: "2026-12-27", finishedAt: null, ...overrides,
});
const stockout = signal({ id: "stock", type: "STOCKOUT_RISK", reasonCode: "RESTOCK_WINDOW_CLOSING" });
const decline = (id: string, recent: number, previous: number, drop: number | null, extra: Partial<InventorySignal> = {}) =>
  signal({ id, reasonCode: "SALES_DROP", metrics: { periodDays: 14, recentUnits: recent, previousUnits: previous, dropPct: drop }, ...extra });
const lot = (id: string, reasonCode: string, lotNumber: string, qty: number, extra: Partial<InventorySignal> = {}) =>
  signal({ id, type: "EXPIRATION_RISK", severity: "HIGH", reasonCode, lotNumber, expirationDate: "2027-02-01", metrics: { lotQuantity: qty, stage: "CLEARANCE" }, ...extra });
const lines = (alerts: ReturnType<typeof otherAlerts>) => alerts?.current.map((row) => [row.title, row.facts.join(" · "), row.severity, row.linkLabel]);

describe("Cảnh báo khác của mặt hàng", () => {
  it("NUOCTAYTRA (Juno): the lot at its mark by its code only, the sales drop by its own figures, the higher level first", () => {
    const alerts = otherAlerts([decline("d", 16, 26, 38.5), lot("e", "AT_HANDLING_MARK", "TAYTRANG-261128-TTR", 47), stockout], "stock", "chai", TODAY, 47);
    expect(lines(alerts)).toEqual([
      // The opening already says the 47 at the mark, and this is the one lot at its mark with 47: not said again.
      ["Lô hàng đã đến mốc xử lý", "Lô TAYTRANG-261128-TTR", "HIGH", "Đi đến cảnh báo lô TAYTRANG-261128-TTR"],
      ["Số lượng bán giảm · 38,5%", "14 ngày gần đây: 16 chai · 14 ngày trước đó: 26 chai", "MEDIUM", "Đi đến cảnh báo số lượng bán giảm"],
    ]);
    expect([alerts?.shown, alerts?.stale]).toEqual([2, []]);
    expect(JSON.stringify(alerts)).not.toMatch(/sắp hết hạn|Nên |cách ly|nhập thêm/);
    // Another figure at the mark in the opening is not surely this lot: the lot's own quantity stays, with its source.
    expect(lines(otherAlerts([lot("e", "AT_HANDLING_MARK", "TAYTRANG-261128-TTR", 47), stockout], "stock", "chai", TODAY, 52))?.[0][1]).toBe("Lô TAYTRANG-261128-TTR · 47 chai trong lô theo cảnh báo");
  });

  it("SUARUAMATD (Juno): the outlook sends no lot handling, so a quarantined lot is said only to be at its mark, with the quantity the opening does not say", () => {
    const alerts = otherAlerts([decline("d", 17, 30, 43.3), lot("e", "AT_HANDLING_MARK", "SRM-261113-SRMQ", 61, { expirationDate: "2027-01-20" }), stockout], "stock", "tuýp", TODAY, 0);
    expect(lines(alerts)?.[0]).toEqual(["Lô hàng đã đến mốc xử lý", "Lô SRM-261113-SRMQ · 61 tuýp trong lô theo cảnh báo", "HIGH", "Đi đến cảnh báo lô SRM-261113-SRMQ"]);
    expect(JSON.stringify(alerts)).not.toMatch(/cách ly|Nên /);
    expect(lines(alerts)?.[1][1]).toBe("14 ngày gần đây: 17 tuýp · 14 ngày trước đó: 30 tuýp");
  });

  it("GIAYSNEA-42 (Juno): one line, seen at once, in the product's unit; no lot alert made up for a product without lots", () => {
    const alerts = otherAlerts([stockout, decline("d", 2, 6, 66.7, { severity: "HIGH" })], "stock", "đôi", TODAY);
    expect(lines(alerts)).toEqual([["Số lượng bán giảm · 66,7%", "14 ngày gần đây: 2 đôi · 14 ngày trước đó: 6 đôi", "HIGH", "Đi đến cảnh báo số lượng bán giảm"]]);
    expect(alerts?.shown).toBe(1);
  });

  it("titles a lot by what its alert recorded, tells several lots apart by their quantity, and never reads the expiry as the mark", () => {
    const alerts = otherAlerts([
      lot("a", "DEMAND_BELOW_STOCK_BEFORE_EXPIRY", "L-PLAN", 12, { severity: "LOW" }),
      lot("b", "EXPIRED_IN_STOCK", "L-OUT", 5, { severity: "CRITICAL", expirationDate: "2026-12-20" }),
      lot("c", "UNSELLABLE_NEAR_EXPIRY", "L-BAD", 3),
      lot("d", "AT_HANDLING_MARK", "L-MARK", 8),
      lot("e", "SOMETHING_NEW", "L-NEW", 2, { severity: "MEDIUM" }),
      lot("d", "AT_HANDLING_MARK", "L-MARK", 8),
    ], "stock", "chai", TODAY);
    expect(lines(alerts)?.map(([title, facts]) => [title, facts])).toEqual([
      ["Lô hàng đã hết hạn", "Lô L-OUT · Hạn dùng 20/12 · 5 chai trong lô theo cảnh báo"],
      // Same level: the lots to handle now first, then by lot code.
      ["Lô hàng không thể bán", "Lô L-BAD · 3 chai trong lô theo cảnh báo"],
      ["Lô hàng đã đến mốc xử lý", "Lô L-MARK · 8 chai trong lô theo cảnh báo"],
      ["Nguy cơ hết hạn", "Lô L-NEW · 2 chai trong lô theo cảnh báo"],
      ["Lô cận hạn", "Lô L-PLAN · 12 chai trong lô theo cảnh báo"],
    ]);
    // A repeated id is one alert; different lots stay apart.
    expect(alerts?.current).toHaveLength(5);
  });

  it("shows at most three at first but every Cao or Khẩn cấp one, the rest behind one row", () => {
    const many = (severities: InventorySignal["severity"][]) => otherAlerts(severities.map((severity, index) => decline(`d${index}`, 1, 2, 50, { severity })), "stock", "cái", TODAY)!;
    expect([many(["LOW", "MEDIUM", "LOW", "LOW", "MEDIUM"]).shown, many(["LOW", "MEDIUM", "LOW", "LOW", "MEDIUM"]).current.map((row) => row.severity)])
      .toEqual([3, ["MEDIUM", "MEDIUM", "LOW", "LOW", "LOW"]]);
    expect(many(["HIGH", "CRITICAL", "HIGH", "HIGH", "LOW"]).shown).toBe(4);
    expect(many(["LOW", "LOW"]).shown).toBe(2);
  });

  it("keeps the alerts with old information apart, with no figures and no level, and counts them on their own", () => {
    const alerts = otherAlerts([stockout, decline("old", 1, 9, 88.9, { current: false }), lot("lotOld", "AT_HANDLING_MARK", "L-1", 4, { current: false })], "stock", "cái", TODAY)!;
    expect(alerts.current).toEqual([]);
    expect(alerts.stale.map((row) => [row.title, row.facts, row.severity])).toEqual([["Nguy cơ hết hạn", ["Lô L-1"], null], ["Số lượng bán giảm", [], null]]);
  });

  it("says a sales drop only by what it sends, and dates an analysis whose data does not run to yesterday", () => {
    const say = (metrics: InventorySignal["metrics"], extra: Partial<InventorySignal> = {}) => {
      const row = otherAlerts([signal({ id: "d", metrics, ...extra })], "stock", "cái", TODAY)!.current[0];
      return [row.title, row.facts.join(" · ")];
    };
    expect(say({ dropPct: 40 })).toEqual(["Số lượng bán giảm · 40%", ""]);
    expect(say({ periodDays: 14, recentUnits: 3, previousUnits: 5 })).toEqual(["Số lượng bán giảm", "14 ngày gần đây: 3 cái · 14 ngày trước đó: 5 cái"]);
    expect(say({})).toEqual(["Số lượng bán giảm", ""]);
    expect(say({ periodDays: 28, recentUnits: 3, previousUnits: 5, dropPct: 40 }, { dataAsOf: "2026-12-20" })).toEqual(["Số lượng bán giảm · 40%", "28 ngày đến 20/12: 3 cái · 28 ngày trước đó: 5 cái"]);
    // The day the data runs to decides, not the day the analysis ran.
    expect(say({ periodDays: 14, recentUnits: 3, previousUnits: 5 }, { dataAsOf: "2026-12-25", finishedAt: "2026-12-28T01:00:00Z" })[1]).toBe("14 ngày đến 25/12: 3 cái · 14 ngày trước đó: 5 cái");
  });

  it("says slow sales and too much stock by their own figures, and any other kind by its name", () => {
    const row = (overrides: Partial<InventorySignal>) => { const r = otherAlerts([signal({ id: "o", ...overrides })], "stock", "cái", TODAY)!.current[0]; return [r.title, r.facts.join(" · ")]; };
    expect(row({ type: "SLOW_MOVING", metrics: { daysWithoutSale: 45, sold30: 0 } })).toEqual(["Bán chậm", "45 ngày chưa ghi nhận số bán"]);
    expect(row({ type: "SLOW_MOVING", metrics: { neverSold: true, daysWithoutSale: 80 } })).toEqual(["Bán chậm", "Chưa ghi nhận lần bán nào"]);
    expect(row({ type: "SLOW_MOVING", metrics: { daysWithoutSale: 0, sold30: 2 } })).toEqual(["Bán chậm", "30 ngày gần nhất bán 2 cái"]);
    expect(row({ type: "OVERSTOCK", metrics: { daysOfCover: 120.4, excessQty: 30 } })).toEqual(["Tồn kho dư", "Dư khoảng 30 cái so với mức tồn mục tiêu"]);
    expect(row({ type: "LOW_STOCK", metrics: {} })).toEqual(["Sắp hết hàng", ""]);
  });

  it("has nothing to say without another alert of the product", () => {
    expect(otherAlerts([stockout], "stock", "cái", TODAY)).toBeNull();
    expect(otherAlerts([], "stock", "cái", TODAY)).toBeNull();
  });
});
