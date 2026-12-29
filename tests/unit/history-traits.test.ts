import { describe, expect, it } from "vitest";

import type { ForecastFactors, ProductSegment } from "@/api/ai-insights";
import { historyTraits, PENDING_REASONS, TRAITS_EMPTY, TRAITS_NONE, TRAITS_UNREADABLE, traitConclusion, type HistoryTraitsView } from "@/pages/ai-insights/today/history-traits";

const segment = (more: Partial<ProductSegment>): ProductSegment => ({ segment: null, source: "OWN_HISTORY", reaction: "UP", lift: 1.3, occasions: 3, ...more });
const factorsOf = (behaviour: Record<string, ProductSegment> | undefined): ForecastFactors =>
  ({ measuredAt: "2026-12-28", days: 900, products: 30, factors: [], ...(behaviour ? { behaviour: { v: behaviour } } : {}) }) as unknown as ForecastFactors;
const ready = (view: HistoryTraitsView) => {
  if (view.kind !== "ready") throw new Error("not ready");
  return view;
};
const keys = new Set(["PROMOTION", "EVENT-gift-BUILDUP", "EVENT-gift-AFTER", "EVENT-shopping_day-BUILDUP"]);

describe("block D's conclusion of a trait", () => {
  it("says the backend's figure in words: a whole percent, no sign, never 0% for a real change", () => {
    expect(traitConclusion("STRONG_UP", 1.517)).toBe("Cao hơn khoảng 52%");
    expect(traitConclusion("UP", 1.27)).toBe("Cao hơn khoảng 27%");
    expect(traitConclusion("DOWN", 0.82)).toBe("Thấp hơn khoảng 18%");
    expect(traitConclusion("UP", 1.004)).toBe("Cao hơn dưới 1%");
    expect(traitConclusion("DOWN", 0.996)).toBe("Thấp hơn dưới 1%");
    // "About the same" stays said so, whatever its figure.
    expect(traitConclusion("FLAT", 1.1)).toBe("Gần như không đổi");
    expect(traitConclusion("FLAT", null)).toBe("Gần như không đổi");
    // A figure on the other side of its reaction, missing or not finite: not read.
    expect(traitConclusion("UP", 0.9)).toBeNull();
    expect(traitConclusion("DOWN", 1.1)).toBeNull();
    expect(traitConclusion("UP", null)).toBeNull();
    expect(traitConclusion("UP", Number.NaN)).toBeNull();
    expect(traitConclusion(null, 1.3)).toBeNull();
  });
});

describe("block D's view of the measurement", () => {
  it("lists every concluded dimension in the usual order, five as well as one, with its own source", () => {
    const view = ready(historyTraits(factorsOf({
      school: segment({ source: "CATEGORY", reaction: "UP", lift: 1.2, occasions: 0 }),
      tet: segment({ reaction: "FLAT", lift: 1.01, occasions: 2 }),
      shopping_day: segment({ source: "CATEGORY", reaction: "STRONG_UP", lift: 1.84, occasions: 4 }),
      gift: segment({ reaction: "DOWN", lift: 0.7, occasions: 3 }),
      PROMOTION: segment({ reaction: "STRONG_UP", lift: 1.52, occasions: 5 }),
    }), "v", keys));
    expect(view.traits.map((trait) => [trait.name, trait.source, trait.conclusion])).toEqual([
      ["Khuyến mãi", "Dữ liệu của mặt hàng này", "Cao hơn khoảng 52%"],
      ["Dịp tặng quà", "Dữ liệu của mặt hàng này", "Thấp hơn khoảng 30%"],
      ["Ngày hội mua sắm", "Dữ liệu các mặt hàng cùng loại", "Cao hơn khoảng 84%"],
      ["Dịp Tết", "Dữ liệu của mặt hàng này", "Gần như không đổi"],
      ["Mùa tựu trường", "Dữ liệu các mặt hàng cùng loại", "Cao hơn khoảng 20%"],
    ]);
    expect([view.pending, view.empty]).toEqual([[], null]);
    // Its own occasions, named by kind; a category's figure says so instead, the product's own count never taken for it.
    expect(view.traits.map((trait) => trait.observed)).toEqual([
      { label: "Số đợt khuyến mãi được ghi nhận", value: "5 đợt" }, { label: "Số dịp được ghi nhận", value: "3 dịp" }, null, { label: "Số dịp được ghi nhận", value: "2 dịp" }, null,
    ]);
    expect(view.traits.map((trait) => trait.scope === null)).toEqual([true, true, false, true, false]);
    expect(ready(historyTraits(factorsOf({ PROMOTION: segment({ reaction: "UP", lift: 1.3, occasions: 0 }) }), "v", keys)).traits[0].observed).toBeNull();
    // The links are only to block C's rows that exist: the occasion's two phases apart, none made up.
    expect(view.traits.map((trait) => trait.links.map((link) => link.key))).toEqual([
      ["PROMOTION"], ["EVENT-gift-BUILDUP", "EVENT-gift-AFTER"], ["EVENT-shopping_day-BUILDUP"], [], [],
    ]);
  });

  it("lists apart what was looked at without a conclusion, by reason, and never what was not looked at", () => {
    const view = ready(historyTraits(factorsOf({
      PROMOTION: segment({ source: "NONE", reaction: null, lift: 0.6, occasions: 4, declined: "OWN_DIFFERS" }),
      gift: segment({ source: "NONE", reaction: null, lift: 1.2, occasions: 0, declined: "CATEGORY_MIXED" }),
      shopping_day: segment({ source: "NONE", reaction: null, lift: 1.5, occasions: 1 }),
      school: segment({ source: "NONE", reaction: null, lift: 1.3, occasions: 3 }),
      tet: segment({ source: "NONE", reaction: null, lift: null, occasions: 0 }),
    }), "v", keys));
    expect(view.traits).toEqual([]);
    expect(view.empty).toBe(TRAITS_EMPTY);
    expect(view.pending).toEqual([
      { key: "PROMOTION", name: "Khuyến mãi", reason: PENDING_REASONS.OWN_DIFFERS },
      { key: "gift", name: "Dịp tặng quà", reason: PENDING_REASONS.CATEGORY_MIXED },
      { key: "shopping_day", name: "Ngày hội mua sắm", reason: PENDING_REASONS.FEW },
      { key: "school", name: "Mùa tựu trường", reason: PENDING_REASONS.UNKNOWN },
    ]);
    // Nothing of an unconfirmed figure is carried.
    expect(JSON.stringify(view.pending)).not.toMatch(/%|lift|Gần như/);
  });

  it("drops what it cannot read, rather than count it as missing history or as a conclusion", () => {
    const view = ready(historyTraits(factorsOf({
      PROMOTION: segment({ reaction: null }),
      gift: segment({ source: "CATEGORY", lift: Number.NaN }),
      shopping_day: segment({ source: "ODD" as never }),
      school: segment({ reaction: "UP", lift: 1.3 }),
    }), "v", keys));
    expect(view.traits.map((trait) => trait.key)).toEqual(["school"]);
    expect(view.pending).toEqual([]);
  });

  it("says it could not read the results only when none of them could be read", () => {
    const broken = { PROMOTION: segment({ lift: "x" as never }), gift: null as never, school: segment({ source: "NONE", reaction: null, occasions: Number.NaN }) };
    expect(historyTraits(factorsOf(broken), "v", keys)).toEqual({ kind: "none", text: TRAITS_UNREADABLE });
    // One soundly read (never looked at): nothing concluded, not unreadable.
    expect(historyTraits(factorsOf({ ...broken, tet: segment({ source: "NONE", reaction: null, lift: null, occasions: 0 }) }), "v", keys))
      .toEqual({ kind: "ready", traits: [], pending: [], empty: TRAITS_EMPTY });
    // One concluded among the unreadable: told, the rest dropped.
    expect(ready(historyTraits(factorsOf({ ...broken, tet: segment({ reaction: "FLAT" }) }), "v", keys)).traits.map((trait) => trait.key)).toEqual(["tet"]);
  });

  it("says when there is no measurement, or none for this product", () => {
    expect(historyTraits(null, "v", keys)).toEqual({ kind: "none", text: TRAITS_NONE });
    expect(historyTraits(factorsOf(undefined), "v", keys)).toEqual({ kind: "none", text: TRAITS_NONE });
    expect(historyTraits(factorsOf({ PROMOTION: segment({}) }), "w", keys)).toEqual({ kind: "none", text: TRAITS_NONE });
    expect(historyTraits(factorsOf({}), "v", keys)).toEqual({ kind: "ready", traits: [], pending: [], empty: TRAITS_EMPTY });
  });
});
