import { describe, expect, it } from "vitest";

import type { SimulationBasis, SimulationResult } from "@/api/profit-simulation";
import { promotionPrefill } from "@/pages/promotions/prefill";
import { bridgeSteps, curveMarkers } from "@/pages/ai-insights/simulation/charts";
import {
  PRESETS, promotionLink, breakEvenNote, buildWarnings, describeChanges, formatNumber, headline, marginPoints, parseDraft, parseExtraCost,
  parseNumber, presetActive, presetAvailable, systemBaseline, toInputText, capToStock, tableMismatch, type Draft,
} from "@/pages/ai-insights/simulation/scenario";

const norm = (text: string) => text.replace(/\u00a0/g, " ");
const draft = (overrides: Partial<Draft> = {}): Draft => ({ quantity: "45", price: "100000", discountPercent: "0", unitCost: "60000", ...overrides });
const canon = (overrides: Partial<Draft> = {}): Draft => {
  const parsed = parseDraft(draft(overrides));
  if (!parsed.ok) throw new Error(parsed.message);
  return parsed.values;
};

const basis = (overrides: Partial<SimulationBasis> = {}): SimulationBasis => ({
  variant: { id: "v1", sku: "AT-1", name: "Áo thun", templateId: "tpl-1", isActive: true, basePrice: "100000.00", costPrice: "60000.00" },
  today: "2026-11-30", asOf: "2026-11-30T05:00:00Z",
  forecast: { status: "READY", start: "2026-12-01", dataAsOf: "2026-11-29", finishedAt: "2026-11-30T02:00:00Z", model: "SES", confidence: "LOW", modelVersion: "v1", datasetKind: "synthetic", totals: { d7: "44.60", d14: "90.40", d28: "180.00" } },
  recent: { days: 28, from: "2026-11-02", to: "2026-11-29", unitsSold: 56, netRevenue: "5600000.00", cogs: "3360000.00", avgNetPrice: "100000.00", discountPercent: "0.00", marginPercent: "40.00" },
  stock: { sellable: 50, incoming: 10 },
  ...overrides,
});

const amounts = (quantity: string, price: string, discount: string, profit: string, revenue: string) => ({
  inputs: { quantity, price, unitCost: "60000.00", discountPercent: discount, operatingExpense: null },
  grossSales: "0.00", discountAmount: "0.00", revenue, cogs: "0.00", grossProfit: profit, afterExpense: null,
});
const result = (overrides: Partial<SimulationResult> = {}): SimulationResult => ({
  variant: { id: "v1", name: "Áo thun", sku: "AT-1" },
  period: { start: "2026-12-01", end: "2026-12-07", days: 7 }, calculatedAt: "2026-11-30T05:00:00Z",
  baseline: amounts("45.00", "100000.00", "0.00", "1800000.00", "4500000.00"),
  scenario: amounts("54.00", "100000.00", "10.00", "1620000.00", "4860000.00"),
  changes: { revenue: { difference: "360000.00", percent: "8.00" }, cogs: { difference: "540000.00", percent: "20.00" }, grossProfit: { difference: "-180000.00", percent: "-10.00" }, afterExpense: null },
  analysis: {
    baseline: { unitNetPrice: "100000.00", unitProfit: "40000.00", marginPercent: "40.00" },
    scenario: { unitNetPrice: "90000.00", unitProfit: "30000.00", marginPercent: "33.33" },
    bridge: { quantityEffect: "360000.00", priceEffect: "-540000.00", costEffect: "0.00" },
    breakeven: { status: "REACHABLE", quantity: "60", increasePercent: "33.33" },
    curve: Array.from({ length: 21 }, (_, index) => ({ quantity: String(index * 4), scenario: String(index * 4 * 30000) })),
    floorPrice: "66666.67",
  },
  ...overrides,
});

describe("reading what the owner types", () => {
  it("treats dots as thousands and commas as decimals", () => {
    expect(parseNumber("103.500")).toBe("103500.00");
    expect(parseNumber("1.234,56")).toBe("1234.56");
    expect(parseNumber("7,5")).toBe("7.50");
    expect(parseNumber("12.5")).toBe("12.50");
    expect(parseNumber(" 45 ")).toBe("45.00");
    expect(parseNumber("007")).toBe("7.00");
  });
  it("rejects blanks, negatives, text and too many decimals", () => {
    for (const bad of ["", "  ", "abc", "-5", "1,2,3", "1,234", "12.345678", "1e5"]) expect(parseNumber(bad), bad).toBeNull();
  });
  it("formats values for inputs and sentences", () => {
    expect(toInputText("100000.00")).toBe("100000");
    expect(toInputText("7.50")).toBe("7,5");
    expect(toInputText("7.05")).toBe("7,05");
    expect(formatNumber("12000.50")).toBe("12.000,5");
  });
  it("names the field that is wrong and respects the server limits", () => {
    expect(parseDraft(draft({ quantity: "" }))).toEqual({ ok: false, field: "quantity", message: "Hãy nhập số lượng dự kiến bán." });
    expect(parseDraft(draft({ discountPercent: "101" }))).toMatchObject({ ok: false, field: "discountPercent", message: "Giảm giá không được vượt 100%." });
    expect(parseDraft(draft({ price: "abc" }))).toMatchObject({ ok: false, field: "price" });
    expect(parseDraft(draft({ quantity: "1.000.001" }))).toMatchObject({ ok: false, field: "quantity" });
    expect(parseDraft(draft())).toEqual({ ok: true, values: { quantity: "45.00", price: "100000.00", discountPercent: "0.00", unitCost: "60000.00" } });
  });
  it("treats an empty extra cost as none and validates the rest", () => {
    expect(parseExtraCost("")).toEqual({ ok: true, value: null });
    expect(parseExtraCost("500.000")).toEqual({ ok: true, value: "500000.00" });
    expect(parseExtraCost("x")).toMatchObject({ ok: false });
  });
});

describe("the starting point", () => {
  it("uses the rounded forecast for the chosen period", () => {
    const info = systemBaseline(basis(), 7);
    expect(info).toMatchObject({ source: "forecast", forecastTooLarge: false });
    expect(info.draft).toEqual({ quantity: "45", price: "100000", discountPercent: "0", unitCost: "60000" });
    expect(systemBaseline(basis(), 14).draft.quantity).toBe("90");
  });
  it("falls back to real sales when there is no forecast, scaled to the period", () => {
    const noForecast = basis({ forecast: { status: "UNAVAILABLE", reason: "SKU chưa đủ dữ liệu để dự báo." } });
    expect(systemBaseline(noForecast, 7)).toMatchObject({ source: "recent", draft: { quantity: "14" } });
    expect(systemBaseline(noForecast, 28).draft.quantity).toBe("56");
  });
  it("asks the owner when there is neither a forecast nor recent sales", () => {
    const empty = basis({ forecast: { status: "UNAVAILABLE", reason: "x" }, recent: { ...basis().recent, unitsSold: 0 } });
    expect(systemBaseline(empty, 7)).toMatchObject({ source: "none", draft: { quantity: "" } });
  });
  it("does not use a forecast above the calculation limit", () => {
    const huge = basis();
    if (huge.forecast.status === "READY") huge.forecast = { ...huge.forecast, totals: { d7: "2000000.00", d14: "2000000.00", d28: "2000000.00" } };
    expect(systemBaseline(huge, 7)).toMatchObject({ source: "recent", forecastTooLarge: true, draft: { quantity: "14" } });
  });
  it("takes the price table's no-discount row as the reference when it is ready, without a discount", () => {
    const withDiscount = basis({ recent: { ...basis().recent, discountPercent: "2.60" } });
    expect(systemBaseline(withDiscount, 7, 41)).toMatchObject({ source: "response", draft: { quantity: "41", discountPercent: "0" } });
    expect(systemBaseline(withDiscount, 7, null)).toMatchObject({ source: "forecast", draft: { discountPercent: "2,6" } });
  });
});

describe("stock and the price table", () => {
  it("never works out more than the stock that can be sold now", () => {
    const values = { quantity: "60.00", price: "100000.00", discountPercent: "0.00", unitCost: "60000.00" };
    expect(capToStock(values, 50)).toEqual({ values: { ...values, quantity: "50.00" }, capped: true });
    expect(capToStock(values, 60)).toEqual({ values, capped: false });
    expect(capToStock(values, -3).values.quantity).toBe("0.00");
  });
  it("points out a quantity that no longer follows the table for the chosen discount", () => {
    const table = [{ discountPercent: 0, quantity: 45 }, { discountPercent: 20, quantity: 74 }];
    expect(tableMismatch(parseDraft(draft({ discountPercent: "20", quantity: "60" })), table)).toEqual({ discountPercent: 20, quantity: 74 });
    expect(tableMismatch(parseDraft(draft({ discountPercent: "20", quantity: "70" })), table)).toBeNull();
    expect(tableMismatch(parseDraft(draft({ discountPercent: "15", quantity: "1" })), table)).toBeNull();
    expect(tableMismatch(parseDraft(draft({ discountPercent: "0", quantity: "44" })), table)).toBeNull();
    expect(tableMismatch(parseDraft(draft({ quantity: "" })), table)).toBeNull();
  });
});

describe("quick suggestions", () => {
  const base = parseDraft(draft());
  it("derive their values from the baseline", () => {
    if (!base.ok) throw new Error("baseline");
    const values = Object.fromEntries(PRESETS.map((preset) => [preset.id, preset.apply(base.values)]));
    expect(values.discount10).toEqual({ discountPercent: "10" });
    expect(values.discount20).toEqual({ discountPercent: "20" });
    expect(values.price5).toEqual({ price: "105000" });
    expect(PRESETS.map((preset) => preset.label)).toEqual(["Giảm giá 10%", "Giảm giá 20%", "Tăng giá 5%"]);
  });
  it("are active only when the scenario already matches them", () => {
    const scenario = parseDraft(draft({ discountPercent: "10" }));
    expect(presetActive("discount10", base, scenario)).toBe(true);
    expect(presetActive("discount20", base, scenario)).toBe(false);
    expect(presetAvailable("discount10", parseDraft(draft({ quantity: "" })))).toBe(false);
  });
});

describe("reading the result", () => {
  it("lists what changed in the owner's own terms", () => {
    expect(describeChanges(canon(), canon({ discountPercent: "10", quantity: "54" })).join("; ")).toBe("giảm giá 10%; bán 54 thay vì 45");
    expect(norm(describeChanges(canon(), canon({ price: "105000" })).join("; "))).toBe("tăng giá bán 5% (lên 105.000 ₫)");
    expect(describeChanges(canon(), canon({ unitCost: "63000" }))).toEqual(["giá vốn tăng 5%"]);
    expect(describeChanges(canon({ discountPercent: "5" }), canon())).toEqual(["bỏ giảm giá"]);
    expect(describeChanges(canon(), canon())).toEqual([]);
  });
  it("states the profit change with the amount and percent", () => {
    const line = headline(result(), ["giảm giá 10%", "bán 54 thay vì 45"], 7);
    expect(norm(line.title)).toBe("Với giảm giá 10%, bán 54 thay vì 45, lợi nhuận gộp giảm 180.000 ₫ (10%) trong 7 ngày tới.");
    expect(line.tone).toBe("down");
    expect(line.detail).toBeNull();
  });
  it("says nothing changed and mentions a gross loss when there is one", () => {
    expect(headline(result(), [], 7)).toMatchObject({ title: "Chưa có gì thay đổi so với hiện tại", tone: "flat" });
    const loss = result({ scenario: amounts("54.00", "100000.00", "10.00", "-500000.00", "4860000.00"), changes: { ...result().changes, grossProfit: { difference: "-2300000.00", percent: null } } });
    expect(norm(headline(loss, ["giảm giá 10%"], 7).detail ?? "")).toBe("Kịch bản này ước tính lỗ gộp 500.000 ₫ trong 7 ngày.");
    expect(norm(headline(loss, ["giảm giá 10%"], 7).title)).toBe("Với giảm giá 10%, lợi nhuận gộp giảm 2,3 triệu ₫ trong 7 ngày tới.");
  });
  it("explains the break-even quantity and whether the planned quantity reaches it", () => {
    const short = breakEvenNote(result().analysis.breakeven, "54.00", "45.00");
    expect(short.tone).toBe("warn");
    expect(short.text).toContain("ít nhất 60 cái (nhiều hơn 33,3% so với mốc 45)");
    expect(short.text).toContain("còn thiếu 6");
    expect(breakEvenNote(result().analysis.breakeven, "60.00", "45.00")).toMatchObject({ tone: "good" });
    expect(breakEvenNote({ status: "REACHABLE", quantity: "45", increasePercent: "0.00" }, "45.00", "45.00").text).not.toContain("nhiều hơn");
    expect(breakEvenNote({ status: "UNREACHABLE", quantity: null, increasePercent: null }, "10.00", "10.00").text).toContain("không có lãi");
    expect(breakEvenNote({ status: "NOT_NEEDED", quantity: null, increasePercent: null }, "10.00", "10.00").tone).toBe("info");
  });
  it("shows the margin change in percentage points", () => {
    expect(marginPoints(result())).toBe("-6,7 điểm %");
    expect(marginPoints(result({ analysis: { ...result().analysis, scenario: { ...result().analysis.scenario, marginPercent: null } } }))).toBeNull();
  });
});

describe("warnings", () => {
  const scenario = { quantity: "54.00", price: "100000.00", discountPercent: "10.00", unitCost: "60000.00" };
  it("says the result was limited to the sellable stock, leaves goods on the way out, and links to replenishment", () => {
    const [warning] = buildWarnings(basis(), result(), { ...scenario, quantity: "50.00" }, "54.00");
    expect(warning).toMatchObject({ id: "stock", action: { to: "/app/replenishment?variant=v1" } });
    expect(warning.text).toContain("Số lượng dự kiến (54) vượt tồn có thể bán (50), nên kết quả chỉ tính trên 50 cái.");
    expect(warning.text).toContain("Hàng đang về (10 cái) chưa được tính");
    expect(buildWarnings(basis(), result(), { ...scenario, quantity: "50.00" })).toEqual([]);
  });
  it("says the quantity is the owner's guess for a discount the model cannot estimate", () => {
    const enough = basis({ stock: { sellable: 100, incoming: 0 } });
    expect(buildWarnings(enough, result(), { ...scenario, discountPercent: "5.00" }).map((warning) => warning.id)).toEqual(["range"]);
    expect(buildWarnings(enough, result(), { ...scenario, discountPercent: "60.00" })[0].text).toContain("Mức giảm 60% nằm ngoài khoảng hệ thống ước lượng được (10–50%)");
    expect(buildWarnings(enough, result(), { ...scenario, discountPercent: "0.00" })).toEqual([]);
  });
  it("warns about a loss per item with the lowest price that avoids it", () => {
    const losing = result({ analysis: { ...result().analysis, scenario: { unitNetPrice: "50000.00", unitProfit: "-10000.00", marginPercent: null }, floorPrice: "66666.67" } });
    const warnings = buildWarnings(basis({ stock: { sellable: 100, incoming: 0 } }), losing, scenario);
    expect(warnings).toHaveLength(1);
    expect(norm(warnings[0].text)).toBe("Mỗi cái bán ra lỗ 10.000 ₫: giá thực nhận 50.000 ₫ thấp hơn giá vốn 60.000 ₫. Với mức giảm này, giá bán tối thiểu để không lỗ là 66.667 ₫.");
    expect(warnings[0].tone).toBe("danger");
  });
  it("flags a zero cost and an inactive item", () => {
    const warnings = buildWarnings(basis({ stock: { sellable: 100, incoming: 0 }, variant: { ...basis().variant, isActive: false } }), result(), { ...scenario, unitCost: "0.00" });
    expect(warnings.map((warning) => warning.id)).toEqual(["cost", "inactive"]);
  });
});

describe("chart data", () => {
  it("bridges baseline profit to scenario profit and skips effects that are zero", () => {
    const steps = bridgeSteps(result());
    expect(steps.map((step) => [step.label, step.amount])).toEqual([
      ["Lợi nhuận hiện tại", 1800000], ["Số lượng bán", 360000], ["Giá bán và giảm giá", -540000], ["Lợi nhuận kịch bản", 1620000],
    ]);
    expect(steps[2]).toMatchObject({ kind: "down", range: [1620000, 2160000] });
  });
  it("marks the starting point, the plan, the break-even and the stock only when they fit on the curve", () => {
    expect(curveMarkers(result(), 50).map((marker) => [marker.key, marker.quantity])).toEqual([["base", 45], ["scenario", 54], ["even", 60], ["stock", 50]]);
    expect(curveMarkers(result(), 500).map((marker) => marker.key)).toEqual(["base", "scenario", "even"]);
    expect(curveMarkers(result({ analysis: { ...result().analysis, breakeven: { status: "UNREACHABLE", quantity: null, increasePercent: null } } }), 0).map((marker) => marker.key)).toEqual(["base", "scenario"]);
  });
});

describe("discount already given", () => {
  it("is the starting discount when sales really had one", () => {
    const withDiscount = basis({ recent: { ...basis().recent, discountPercent: "2.60" } });
    expect(systemBaseline(withDiscount, 7).draft.discountPercent).toBe("2,6");
    expect(systemBaseline(basis({ recent: { ...basis().recent, unitsSold: 0, discountPercent: "5.00" } }), 7).draft.discountPercent).toBe("0");
  });
  it("makes a discount suggestion unavailable when it is not bigger than the current one", () => {
    expect(presetAvailable("discount10", parseDraft(draft({ discountPercent: "10" })))).toBe(false);
    expect(presetAvailable("discount10", parseDraft(draft({ discountPercent: "5" })))).toBe(true);
    expect(presetAvailable("price5", parseDraft(draft({ discountPercent: "50" })))).toBe(true);
  });
});

describe("promotion link", () => {
  it("is built only for a bigger discount the model can estimate that improves profit, for the product and the tested period", () => {
    const href = promotionLink(basis(), canon(), canon({ discountPercent: "12,5" }), 14)!;
    const url = new URL(href, "http://x");
    expect(url.pathname).toBe("/promotions");
    expect(url.searchParams.get("value")).toBe("12.5");
    expect(url.searchParams.get("name")).toBe("Giảm 12,5% Áo thun");
    expect([url.searchParams.get("from"), url.searchParams.get("to")]).toEqual(["2026-12-01", "2026-12-14"]);
    expect(promotionLink(basis(), canon({ discountPercent: "10" }), canon({ discountPercent: "10" }), 7)).toBeNull();
    expect(promotionLink(basis(), canon(), canon(), 7)).toBeNull();
    expect(promotionLink(basis(), canon(), canon({ discountPercent: "5" }), 7), "below what the model estimates").toBeNull();
    expect(promotionLink(basis(), canon(), canon({ discountPercent: "60" }), 7), "above what the model estimates").toBeNull();
    expect(promotionLink(basis(), canon(), canon({ discountPercent: "20" }), 7, false), "it does not earn more").toBeNull();
  });
  it("round-trips through the promotions form and ignores anything unexpected", () => {
    const href = promotionLink(basis(), canon(), canon({ discountPercent: "10" }), 7)!;
    expect(promotionPrefill(new URL(href, "http://x").searchParams)).toEqual({
      name: "Giảm 10% Áo thun", discountType: "PERCENTAGE", discountValue: "10", scope: "PRODUCT", targetIds: ["tpl-1"], startsAt: "2026-12-01T00:00", endsAt: "2026-12-07T23:59",
    });
    const base = "new=1&type=PERCENTAGE&value=10&scope=PRODUCT&product=p&from=2026-12-01&to=2026-12-07";
    expect(promotionPrefill(new URLSearchParams(base))).not.toBeNull();
    for (const bad of [base.replace("new=1", "new=0"), base.replace("value=10", "value=150"), base.replace("value=10", "value=-5"), base.replace("type=PERCENTAGE", "type=FIXED_AMOUNT"),
      base.replace("scope=PRODUCT", "scope=STORE"), base.replace("&product=p", ""), base.replace("to=2026-12-07", "to=2026-11-01"), base.replace("from=2026-12-01", "from=tomorrow")]) {
      expect(promotionPrefill(new URLSearchParams(bad)), bad).toBeNull();
    }
    expect(promotionPrefill(new URLSearchParams(`${base}&name=${"x".repeat(300)}`))!.name).toHaveLength(150);
  });
  it("reads a link for one lot, where the discount and the dates may be left for the owner", () => {
    const lot = "5ffd4efd-e9b2-4766-ab38-79bee3afdfc9";
    expect(promotionPrefill(new URLSearchParams(`new=1&scope=LOT&lot=${lot}`))).toEqual({ name: "", discountType: "PERCENTAGE", discountValue: "", scope: "LOT", targetIds: [lot] });
    expect(promotionPrefill(new URLSearchParams(`new=1&scope=LOT&lot=${lot}&value=25&from=2026-12-05&to=2026-12-20&name=Lô A`))).toEqual({
      name: "Lô A", discountType: "PERCENTAGE", discountValue: "25", scope: "LOT", targetIds: [lot], startsAt: "2026-12-05T00:00", endsAt: "2026-12-20T23:59",
    });
    for (const bad of ["new=1&scope=LOT", "new=1&scope=LOT&lot=not-an-id", `new=1&scope=LOT&lot=${lot}&value=150`, `new=1&scope=LOT&lot=${lot}&from=tomorrow`, `new=1&scope=LOT&lot=${lot}&from=2026-12-09&to=2026-12-01`]) {
      expect(promotionPrefill(new URLSearchParams(bad)), bad).toBeNull();
    }
  });
});