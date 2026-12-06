import { describe, expect, it } from "vitest";

import type { Insight } from "@/api/ai-insights";
import { filterInsights, fold, sortInsights, withHide, withoutHide, type InsightFilter } from "@/pages/ai-insights/today/insight-filter";

const TODAY = "2026-12-03";
const insight = (overrides: Partial<Insight>): Insight => ({
  id: "a", type: "STOCKOUT_RISK", severity: "HIGH", current: true, reasonCode: "R", suggestedAction: "REORDER", metrics: {}, valueAtRisk: null, priorityScore: 70,
  hiddenUntil: null, hideId: null, supply: null, firstDetectedAt: "2026-12-01T00:00:00Z", lastDetectedAt: "2026-12-02T00:00:00Z", variantId: "v1", sku: "SKU-1",
  productName: "Áo thun", category: null, lotItemId: null, lotNumber: null, expirationDate: null, ...overrides,
});
const none: InsightFilter = { group: "", severity: "", search: "", showHidden: true };

describe("fold", () => {
  it("drops accents and case, including đ", () => {
    expect(fold("Đầu ÁO Thun")).toBe("dau ao thun");
  });
});

describe("filterInsights", () => {
  const items = [
    insight({ id: "a", productName: "Áo thun", sku: "AO-01" }),
    insight({ id: "b", type: "EXPIRATION_RISK", severity: "MEDIUM", productName: "Sữa tươi", sku: "SUA-01", variantId: "v2", lotItemId: "lot-1" }),
    insight({ id: "c", type: "OVERSTOCK", severity: "LOW", productName: "Đầu ghi", sku: "DG-01", variantId: "v3", hiddenUntil: "2026-12-10", hideId: "h" }),
  ];
  const ids = (filter: Partial<InsightFilter>) => filterInsights(items, { ...none, ...filter }, TODAY).map((item) => item.id);

  it("keeps everything with no filter and keeps the order", () => {
    expect(ids({})).toEqual(["a", "b", "c"]);
  });

  it("filters by group, level and hidden state", () => {
    expect(ids({ group: "expiry" })).toEqual(["b"]);
    expect(ids({ group: "excess" })).toEqual(["c"]);
    expect(ids({ severity: "LOW" })).toEqual(["c"]);
    expect(ids({ showHidden: false })).toEqual(["a", "b"]);
    expect(filterInsights([insight({ id: "x", hiddenUntil: "2026-12-03" })], { ...none, showHidden: false }, TODAY)).toHaveLength(1);
  });

  it("searches name and code without caring about accents or case, and combines with the other filters", () => {
    expect(ids({ search: "ao" })).toEqual(["a"]);
    expect(ids({ search: "SUA" })).toEqual(["b"]);
    expect(ids({ search: " dau " })).toEqual(["c"]);
    expect(ids({ search: "dg-0" })).toEqual(["c"]);
    expect(ids({ search: "01", severity: "MEDIUM" })).toEqual(["b"]);
    expect(ids({ search: "không có" })).toEqual([]);
  });
});

describe("hiding on screen", () => {
  const items = [
    insight({ id: "a", priorityScore: 90 }),
    insight({ id: "b", priorityScore: 80, variantId: "v2" }),
    insight({ id: "lot-a", type: "EXPIRATION_RISK", variantId: "v3", lotItemId: "lot-1", priorityScore: 70 }),
    insight({ id: "lot-b", type: "EXPIRATION_RISK", variantId: "v3", lotItemId: "lot-2", priorityScore: 60 }),
  ];

  it("moves a hidden alert after the visible ones", () => {
    const hidden = withHide(items, { id: "h1", variantId: "v1", group: "out_of_stock", lotItemId: null, hiddenUntil: "2026-12-10" }, TODAY);
    expect(hidden.map((item) => item.id)).toEqual(["b", "lot-a", "lot-b", "a"]);
    expect(hidden[3]).toMatchObject({ hiddenUntil: "2026-12-10", hideId: "h1" });
  });

  it("hides only the lot that was hidden for lot alerts", () => {
    const hidden = withHide(items, { id: "h2", variantId: "v3", group: "expiry", lotItemId: "lot-1", hiddenUntil: "2026-12-10" }, TODAY);
    expect(hidden.find((item) => item.id === "lot-a")?.hideId).toBe("h2");
    expect(hidden.find((item) => item.id === "lot-b")?.hideId).toBeNull();
  });

  it("puts an alert back when it is shown again", () => {
    const hidden = withHide(items, { id: "h1", variantId: "v1", group: "out_of_stock", lotItemId: null, hiddenUntil: "2026-12-10" }, TODAY);
    expect(withoutHide(hidden, "h1", TODAY).map((item) => item.id)).toEqual(["a", "b", "lot-a", "lot-b"]);
  });

  it("puts alerts that stock or orders already cover last", () => {
    const covered = insight({ id: "done", priorityScore: 99, supply: { state: "COVERED" } as Insight["supply"] });
    expect(sortInsights([covered, ...items], TODAY).map((item) => item.id).at(-1)).toBe("done");
  });
});
