import { describe, expect, it } from "vitest";

import type { InventorySignal } from "@/api/ai-insights";
import { otherAlerts, otherAlertsKey, type OtherAlertEntry, type OtherAlertRow } from "@/pages/ai-insights/today/other-alerts";

const TODAY = "2026-12-28";
const signal = (overrides: Partial<InventorySignal>): InventorySignal => ({
  id: "x", type: "DECLINING_SALES", severity: "MEDIUM", status: "OPEN", reasonCode: "R", suggestedAction: "INVESTIGATE", metrics: {},
  lotNumber: null, expirationDate: null, lastDetectedAt: "2026-12-28T00:00:00Z", current: true, dataAsOf: "2026-12-27", finishedAt: null, ...overrides,
});
const stockout = signal({ id: "stock", type: "STOCKOUT_RISK", reasonCode: "RESTOCK_WINDOW_CLOSING" });
const decline = (id: string, drop: number | null, extra: Partial<InventorySignal> = {}) =>
  signal({ id, reasonCode: "SALES_DROP", metrics: { periodDays: 14, recentUnits: 11, previousUnits: 26, dropPct: drop }, ...extra });
const lot = (id: string, reasonCode: string, lotNumber: string | null, qty: number, extra: Partial<InventorySignal> = {}) =>
  signal({ id, type: "EXPIRATION_RISK", severity: "HIGH", reasonCode, suggestedAction: "QUARANTINE", lotNumber, expirationDate: "2027-02-01", metrics: { lotQuantity: qty }, ...extra });
const line = (row: OtherAlertRow) => [row.title, row.facts.join(" · "), row.note, row.severity];
const rowOf = (entry: OtherAlertEntry) => { if (entry.kind !== "row") throw new Error("not a row"); return entry.row; };
const groupOf = (entry: OtherAlertEntry) => { if (entry.kind !== "group") throw new Error("not a group"); return entry.group; };
const read = (signals: InventorySignal[], options = {}) => otherAlerts(signals, "stock", "chai", TODAY, { skipType: "STOCKOUT_RISK", ...options });
const FIVE_LOTS = [
  lot("l1", "EXPIRED_IN_STOCK", "L-OUT", 5, { severity: "CRITICAL", suggestedAction: "PREPARE_SCRAP", expirationDate: "2026-12-20" }),
  lot("l2", "UNSELLABLE_NEAR_EXPIRY", "L-BAD", 3, { suggestedAction: "PREPARE_SCRAP" }),
  lot("l3", "AT_HANDLING_MARK", "L-MARK", 4, { suggestedAction: "RETURN_TO_SUPPLIER" }),
  lot("l4", "DEMAND_BELOW_STOCK_BEFORE_EXPIRY", "L-NEAR1", 12, { severity: "MEDIUM", suggestedAction: "PROMOTE" }),
  lot("l5", "NO_DEMAND_BEFORE_EXPIRY", "L-NEAR2", 6, { severity: "LOW", suggestedAction: "PROMOTE" }),
];

describe("Cảnh báo khác của mặt hàng — mục 05", () => {
  it("A/E: several lots are one entry at their highest level, summed up by the alerts' own reasons; opened, each lot by its code, expiry and own link", () => {
    const alerts = read([...FIVE_LOTS, stockout])!;
    expect(alerts.current).toHaveLength(1);
    const group = groupOf(alerts.current[0]);
    expect([group.title, group.summary, group.severity]).toEqual(["5 lô có cảnh báo hạn dùng", "1 hết hạn · 1 không thể bán · 1 đến mốc xử lý · 2 cận hạn", "CRITICAL"]);
    expect(group.rows.map(line)).toEqual([
      ["Lô hàng đã hết hạn", "Lô L-OUT · Hạn dùng 20/12 · 5 chai trong lô theo cảnh báo", "Hướng xử lý: chuẩn bị hủy", "CRITICAL"],
      ["Lô hàng không thể bán", "Lô L-BAD · Hạn dùng 01/02 · 3 chai trong lô theo cảnh báo", null, "HIGH"],
      ["Lô hàng đã đến mốc xử lý", "Lô L-MARK · Hạn dùng 01/02 · 4 chai trong lô theo cảnh báo", "Hướng xử lý: trả nhà cung cấp", "HIGH"],
      ["Lô cận hạn", "Lô L-NEAR1 · Hạn dùng 01/02 · 12 chai trong lô theo cảnh báo", null, "MEDIUM"],
      ["Lô cận hạn", "Lô L-NEAR2 · Hạn dùng 01/02 · 6 chai trong lô theo cảnh báo", null, "LOW"],
    ]);
    expect(group.rows.map((row) => row.linkLabel)).toEqual(["Đi đến cảnh báo lô L-OUT", "Đi đến cảnh báo lô L-BAD", "Đi đến cảnh báo lô L-MARK", "Đi đến cảnh báo lô L-NEAR1", "Đi đến cảnh báo lô L-NEAR2"]);
    // No lot is said to be handled now or quarantined, the expiry is never called the mark, and nothing turns into advice on the order.
    expect(JSON.stringify(alerts)).not.toMatch(/sắp hết hạn|cách ly|Cần |Nên |nhập thêm|mốc xử lý ngày|trong kỳ/);
  });

  it("one lot is listed at once, as a row inside a group would be, not behind a group of one", () => {
    const alerts = read([lot("e", "AT_HANDLING_MARK", "TAYTRANG-261128-TTR", 47), decline("d", 38.5), stockout], { openingAtMark: 47 })!;
    // The opening already says the 47 at the mark, and this is the one lot at its mark with 47: not said again.
    expect(alerts.current.map((entry) => line(rowOf(entry)))).toEqual([
      ["Lô hàng đã đến mốc xử lý", "Lô TAYTRANG-261128-TTR · Hạn dùng 01/02", null, "HIGH"],
      ["Số lượng bán giảm 38,5%", "14 ngày gần đây so với 14 ngày trước đó", null, "MEDIUM"],
    ]);
    // Another figure at the mark in the opening is not surely this lot: its quantity stays, with its source.
    expect(rowOf(read([lot("e", "AT_HANDLING_MARK", "L", 47), stockout], { openingAtMark: 52 })!.current[0]).facts).toContain("47 chai trong lô theo cảnh báo");
  });

  it("a quarantined lot and one not yet quarantined, both at their mark, read the same: the outlook sends no lot handling", () => {
    // The two send the same fields (the handling is not in the outlook), so nothing can tell them apart.
    const quarantined = rowOf(read([lot("q", "AT_HANDLING_MARK", "L-Q", 8, { suggestedAction: "QUARANTINE" }), stockout])!.current[0]);
    const notYet = rowOf(read([lot("q", "AT_HANDLING_MARK", "L-Q", 8, { suggestedAction: "QUARANTINE" }), stockout])!.current[0]);
    expect(line(quarantined)).toEqual(line(notYet));
    expect(quarantined.note).toBeNull();
  });

  it("says a suggestion only where it surely is what is left to do", () => {
    const note = (reasonCode: string, suggestedAction: string) => rowOf(read([lot("a", reasonCode, "L", 1, { suggestedAction }), stockout])!.current[0]).note;
    expect(note("EXPIRED_IN_STOCK", "PREPARE_SCRAP")).toBe("Hướng xử lý: chuẩn bị hủy");
    expect(note("AT_HANDLING_MARK", "RETURN_TO_SUPPLIER")).toBe("Hướng xử lý: trả nhà cung cấp");
    // A damaged lot may still go back; QUARANTINE may be done already; PROMOTE is one option; anything new is not read.
    expect([note("UNSELLABLE_NEAR_EXPIRY", "PREPARE_SCRAP"), note("AT_HANDLING_MARK", "QUARANTINE"), note("DEMAND_BELOW_STOCK_BEFORE_EXPIRY", "PROMOTE"), note("AT_HANDLING_MARK", "SOMETHING")])
      .toEqual([null, null, null, null]);
  });

  it("counts alerts, not lots, when a lot alert names no lot; an unknown reason is its own part, never given a state; a repeated id is one alert", () => {
    const group = groupOf(read([lot("a", "AT_HANDLING_MARK", null, 2), lot("b", "SOMETHING_NEW", "L-NEW", 3, { severity: "MEDIUM" }), lot("a", "AT_HANDLING_MARK", null, 2), stockout])!.current[0]);
    expect([group.title, group.summary]).toEqual(["2 cảnh báo hạn dùng", "1 đến mốc xử lý · 1 cảnh báo khác"]);
    expect(group.rows.map((row) => [row.title, row.linkLabel])).toEqual([["Lô hàng đã đến mốc xử lý", "Đi đến cảnh báo lô hàng đã đến mốc xử lý"], ["Nguy cơ hết hạn", "Đi đến cảnh báo lô L-NEW"]]);
  });

  it("B: a drop the server flags as possibly from days out of stock says so under the figure; C: a plain drop says nothing more", () => {
    const flagged = rowOf(read([decline("d", 57.7, { severity: "HIGH", reasonCode: "DECLINE_POSSIBLY_STOCKOUT" }), stockout])!.current[0]);
    expect(line(flagged)).toEqual(["Số lượng bán giảm 57,7%", "14 ngày gần đây so với 14 ngày trước đó", "Số bán giảm có thể do có ngày hết hàng.", "HIGH"]);
    const plain = rowOf(read([decline("d", 33.3), stockout])!.current[0]);
    expect(plain.note).toBeNull();
    expect(JSON.stringify([flagged, plain])).not.toMatch(/11 chai|26 chai|nhu cầu|giảm lượng nhập|dự báo/);
    // An unknown reason is never read as the flag.
    expect(rowOf(read([decline("d", 40, { reasonCode: "OTHER" }), stockout])!.current[0]).note).toBeNull();
  });

  it("says a drop by what it sends, dated when its data does not run to yesterday", () => {
    const say = (metrics: InventorySignal["metrics"], extra: Partial<InventorySignal> = {}) => {
      const row = rowOf(read([signal({ id: "d", metrics, ...extra })])!.current[0]);
      return [row.title, row.facts.join(" · ")];
    };
    expect(say({ dropPct: 40 })).toEqual(["Số lượng bán giảm 40%", ""]);
    expect(say({})).toEqual(["Số lượng bán giảm", ""]);
    expect(say({ periodDays: 28, dropPct: 40 }, { dataAsOf: "2026-12-20" })).toEqual(["Số lượng bán giảm 40%", "28 ngày đến 20/12 so với 28 ngày trước đó"]);
    expect(say({ periodDays: 14 }, { dataAsOf: "2026-12-25", finishedAt: "2026-12-28T01:00:00Z" })[1]).toBe("14 ngày đến 25/12 so với 14 ngày trước đó");
  });

  it("D: too much stock beside a suggestion to order says the figures each side reads; slow sales keep one fact and no advice", () => {
    const alerts = read([signal({ id: "o", type: "OVERSTOCK", metrics: { excessQty: 6, daysOfCover: 75 } }), signal({ id: "s", type: "SLOW_MOVING", severity: "LOW", metrics: { daysWithoutSale: 0, sold30: 9 } }), stockout], { forecast: true })!;
    expect(alerts.current.map((entry) => line(rowOf(entry)))).toEqual([
      ["Tồn kho dư", "Dư khoảng 6 chai so với mức tồn mục tiêu", "Cảnh báo này dựa trên tồn kho và mức bán 30 ngày gần đây; đề xuất nhập dựa trên lượng có thể bán và dự báo sắp tới.", "MEDIUM"],
      ["Bán chậm", "30 ngày gần nhất bán 9 chai", null, "LOW"],
    ]);
    // Without a forecast behind the stockout, the forecast is not named; outside an order, nothing is added.
    expect(rowOf(read([signal({ id: "o", type: "OVERSTOCK", metrics: { excessQty: 6 } }), stockout])!.current[0]).note).toBe("Cảnh báo này dựa trên tồn kho và mức bán 30 ngày gần đây; đề xuất nhập dựa trên lượng có thể bán.");
    expect(rowOf(otherAlerts([signal({ id: "o", type: "OVERSTOCK", metrics: { excessQty: 6 } })], "exp", "chai", TODAY, { skipType: "EXPIRATION_RISK" })!.current[0]).note).toBeNull();
    expect(JSON.stringify(alerts)).not.toMatch(/không cần nhập|trung bình|mỗi ngày/);
    const slow = (metrics: InventorySignal["metrics"]) => rowOf(read([signal({ id: "s", type: "SLOW_MOVING", metrics })])!.current[0]).facts;
    expect([slow({ daysWithoutSale: 9, sold30: 0 }), slow({ neverSold: true, daysWithoutSale: 80 })]).toEqual([["9 ngày chưa ghi nhận số bán"], ["Chưa ghi nhận lần bán nào"]]);
  });

  it("E: a low stock beside the stockout is left out here, and counted nowhere, current or old; beside another alert it stays", () => {
    const alerts = read([...FIVE_LOTS, signal({ id: "low", type: "LOW_STOCK", severity: "HIGH" }), signal({ id: "lowOld", type: "LOW_STOCK", current: false }), decline("d", 50), stockout])!;
    expect(alerts.current.map((entry) => (entry.kind === "row" ? entry.row.type : entry.group.type))).toEqual(["EXPIRATION_RISK", "DECLINING_SALES"]);
    expect([alerts.shown, alerts.stale]).toEqual([2, []]);
    expect(read([signal({ id: "low", type: "LOW_STOCK" }), stockout])).toBeNull();
    expect(otherAlerts([signal({ id: "low", type: "LOW_STOCK" })], "exp", "chai", TODAY, { skipType: "EXPIRATION_RISK" })!.current).toHaveLength(1);
  });

  it("orders by the official level, a group by its highest; the known kinds and every Cao or Khẩn cấp entry stay in sight, only others wait behind 'Xem thêm'", () => {
    const alerts = read([
      decline("d", 50), signal({ id: "s", type: "SLOW_MOVING", severity: "LOW" }), signal({ id: "o", type: "OVERSTOCK", severity: "HIGH" }),
      lot("a", "DEMAND_BELOW_STOCK_BEFORE_EXPIRY", "L1", 1, { severity: "LOW" }), lot("b", "AT_HANDLING_MARK", "L2", 1, { severity: "CRITICAL" }),
      signal({ id: "n1", type: "STOCKOUT_RISK", severity: "LOW" }), signal({ id: "n2", type: "STOCKOUT_RISK", severity: "HIGH" }),
    ])!;
    const kinds = alerts.current.map((entry) => (entry.kind === "row" ? entry.row.type : `${entry.group.type}×${entry.group.rows.length}`));
    expect(kinds).toEqual(["EXPIRATION_RISK×2", "OVERSTOCK", "STOCKOUT_RISK×2", "DECLINING_SALES", "SLOW_MOVING"]);
    expect(alerts.shown).toBe(5);
    // A low one of a kind not known waits behind one row when there are more than four entries.
    const more = read([decline("d", 50), signal({ id: "s", type: "SLOW_MOVING", severity: "LOW" }), signal({ id: "o", type: "OVERSTOCK" }), lot("a", "AT_HANDLING_MARK", "L1", 1), signal({ id: "n", type: "LOW_STOCK", severity: "LOW" })], { skipType: "EXPIRATION_RISK" })!;
    expect([more.current.length, more.shown, rowOf(more.current.at(-1)!).type]).toEqual([5, 4, "LOW_STOCK"]);
    // Few entries: all at once.
    expect(read([decline("d", 50, { severity: "LOW" }), signal({ id: "n", type: "STOCKOUT_RISK", severity: "LOW" })])!.shown).toBe(2);
  });

  it("without a suggestion to order, too much stock is set against the alert being read, never a suggestion that does not exist", () => {
    const over = signal({ id: "o", type: "OVERSTOCK", metrics: { excessQty: 6 } });
    expect(rowOf(read([over, stockout], { suggested: false, forecast: true })!.current[0]).note).toBe("Cảnh báo này dựa trên tồn kho và mức bán 30 ngày gần đây; cảnh báo thiếu hàng dựa trên lượng có thể bán và dự báo sắp tới.");
    expect(rowOf(otherAlerts([over], "low", "chai", TODAY, { skipType: "LOW_STOCK", suggested: false })!.current[0]).note).toBe("Cảnh báo này dựa trên tồn kho và mức bán 30 ngày gần đây; cảnh báo sắp hết hàng dựa trên lượng có thể bán.");
  });

  it("several Cao or Khẩn cấp alerts of kinds not known are one group at their highest level, each with its own link; the list stays bounded", () => {
    const alerts = otherAlerts([
      decline("d", 50), signal({ id: "s", type: "SLOW_MOVING", severity: "LOW" }), signal({ id: "o", type: "OVERSTOCK", severity: "LOW" }), lot("a", "AT_HANDLING_MARK", "L1", 1),
      signal({ id: "n1", type: "STOCKOUT_RISK", severity: "HIGH" }), signal({ id: "n2", type: "LOW_STOCK", severity: "CRITICAL" }),
    ], "exp", "chai", TODAY, { skipType: "EXPIRATION_RISK" })!;
    const heads = alerts.current.map((entry) => (entry.kind === "row" ? entry.row.title : `${entry.group.title} [${entry.group.severity}] ${entry.group.summary}`));
    expect(heads).toEqual(["2 cảnh báo mức cao/khẩn cấp khác [CRITICAL] Sắp hết hàng · Dự kiến hết hàng", "Lô hàng đã đến mốc xử lý", "Số lượng bán giảm 50%", "Tồn kho dư", "Bán chậm"]);
    expect(alerts.shown).toBe(5);
    expect(groupOf(alerts.current[0]).rows.map((row) => [row.linkLabel, row.severity])).toEqual([["Đi đến cảnh báo sắp hết hàng", "CRITICAL"], ["Đi đến cảnh báo dự kiến hết hàng", "HIGH"]]);
  });

  it("keeps old information apart: its name, lot and the day its data runs to (with the year when it is far from today); no level, no figure, no action", () => {
    const alerts = read([stockout, decline("old", 88.9, { current: false, reasonCode: "DECLINE_POSSIBLY_STOCKOUT" }),
      lot("lotOld", "EXPIRED_IN_STOCK", "L-1", 4, { current: false, suggestedAction: "PREPARE_SCRAP", dataAsOf: "2025-12-30" }),
      signal({ id: "o", type: "OVERSTOCK", current: false, dataAsOf: null, metrics: { excessQty: 3 } })])!;
    expect(alerts.current).toEqual([]);
    // A day near today, across the new year, keeps dd/mm; one almost a year off has its year.
    expect(rowOf(read([lot("n", "AT_HANDLING_MARK", "L", 1, { expirationDate: "2027-01-10" })], {})!.current[0]).facts[1]).toBe("Hạn dùng 10/01");
    expect(alerts.stale.map((row) => [row.title, row.facts, row.severity, row.note])).toEqual([
      ["Nguy cơ hết hạn", ["Lô L-1", "Dữ liệu đến 30/12/2025"], null, null],
      ["Số lượng bán giảm", ["Dữ liệu đến 27/12"], null, null],
      // No day sent: none made up.
      ["Tồn kho dư", [], null, null],
    ]);
  });

  it("starts closed again for another product or another analysis, not for a new render of the same", () => {
    const item = (variantId: string, signals: InventorySignal[]) => ({ variantId, sku: variantId, productName: "", category: null, priority: null, replenishment: null, signals });
    const base = otherAlertsKey("stock", item("v1", [...FIVE_LOTS, stockout]));
    expect(otherAlertsKey("stock", item("v1", [...FIVE_LOTS, stockout]))).toBe(base);
    expect(otherAlertsKey("stock", item("v2", [...FIVE_LOTS, stockout]))).not.toBe(base);
    expect(otherAlertsKey("stock", item("v1", [...FIVE_LOTS.slice(1), stockout]))).not.toBe(base);
    expect(otherAlertsKey("stock", item("v1", [{ ...FIVE_LOTS[0], lastDetectedAt: "2026-12-29T00:00:00Z" }, ...FIVE_LOTS.slice(1), stockout]))).not.toBe(base);
  });

  it("has nothing to say without another alert of the product", () => {
    expect(read([stockout])).toBeNull();
    expect(read([])).toBeNull();
  });
});
