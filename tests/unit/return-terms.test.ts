import { describe, expect, it } from "vitest";
import type { Order } from "@/api/purchases";
import { buildReceiptPayload, type CountLine } from "@/pages/purchases/purchase-input";
import { CATALOG_CHOICE, choiceOf, returnTermsText, termsOf } from "@/pages/purchases/return-terms";

describe("near-expiry return terms in forms", () => {
  it("reads stored terms into a choice and back", () => {
    expect(choiceOf({ nearExpiryReturnable: true, nearExpiryRefundPct: "45.50" })).toEqual({ mode: "YES", pct: "45.5", minDays: "", maxDays: "" });
    expect(choiceOf({ nearExpiryReturnable: true, nearExpiryRefundPct: 50, nearExpiryMinDays: 14, nearExpiryMaxDays: 30 })).toMatchObject({ minDays: "14", maxDays: "30" });
    expect(choiceOf({ nearExpiryReturnable: false, nearExpiryRefundPct: null })).toEqual({ mode: "NO", pct: "" });
    expect(choiceOf(null)).toEqual({ mode: "UNKNOWN", pct: "" });
    expect(termsOf({ mode: "YES", pct: "45,5" })).toEqual({ nearExpiryReturnable: true, nearExpiryRefundPct: 45.5, nearExpiryMinDays: null, nearExpiryMaxDays: null });
    expect(termsOf({ mode: "YES", pct: "50", minDays: "14", maxDays: "30" })).toMatchObject({ nearExpiryMinDays: 14, nearExpiryMaxDays: 30 });
    expect(termsOf({ mode: "NO", pct: "30" })).toEqual({ nearExpiryReturnable: false, nearExpiryRefundPct: null, nearExpiryMinDays: null, nearExpiryMaxDays: null });
    expect(termsOf({ mode: "UNKNOWN", pct: "" })).toEqual({ nearExpiryReturnable: null, nearExpiryRefundPct: null, nearExpiryMinDays: null, nearExpiryMaxDays: null });
    expect(termsOf(CATALOG_CHOICE)).toBeUndefined();
  });

  it("refuses a refund outside 0-100%", () => {
    for (const pct of ["", "101", "-5", "abc", "1.234"]) expect(() => termsOf({ mode: "YES", pct }, "SKU A")).toThrow(/SKU A: tỷ lệ hoàn/);
    expect(() => termsOf({ mode: "YES", pct: "10", minDays: "14" })).toThrow(/nhập đủ khoảng ngày/);
    expect(() => termsOf({ mode: "YES", pct: "10", minDays: "30", maxDays: "14" })).toThrow(/không được lớn hơn tối đa/);
  });

  it("describes terms for the owner", () => {
    expect(returnTermsText({ nearExpiryReturnable: true, nearExpiryRefundPct: 50 })).toBe("Nhận trả cận date, hoàn 50% giá vốn");
    expect(returnTermsText({ nearExpiryReturnable: false })).toBe("Không nhận trả cận date");
    expect(returnTermsText(undefined)).toBe("Chưa khai đổi trả cận date");
    expect(returnTermsText({ nearExpiryReturnable: true, nearExpiryRefundPct: 50, nearExpiryMinDays: 14, nearExpiryMaxDays: 30 })).toBe("Nhận trả cận date khi lô còn 14–30 ngày, hoàn 50% giá vốn");
    expect(returnTermsText({ nearExpiryReturnable: false, nearExpiryMinOrderQty: 24 })).toContain("đơn đặt dưới mức tối thiểu 24");
  });

  it("sends a lot line's own terms, and none when it follows the supplier's catalog", () => {
    const item = (id: string, hasLotTracking: boolean) => ({
      id, variantId: `v-${id}`, orderedQty: 10, receivedQty: 0, remainingQty: 10, unitPrice: "10.00", subtotal: "100.00",
      variant: { id: `v-${id}`, sku: `SKU-${id}`, template: { name: "Kem", unitOfMeasure: "hộp", hasLotTracking } },
    });
    const order = { id: "po", purchaseOrderItems: [item("a", true), item("b", true), item("c", false)] } as unknown as Order;
    const line = (poItemId: string, extra: Partial<CountLine> = {}): CountLine => ({ key: poItemId, poItemId, qty: "1", price: "10", lot: "L1", expiration: "2099-01-01", manufacturing: "", ...extra });
    const payload = buildReceiptPayload(order, "PR-1", "0", [
      line("a", { returns: { mode: "YES", pct: "60" } }),
      line("b"),
      line("c", { lot: "", expiration: "", returns: { mode: "NO", pct: "" } }),
    ]);
    expect(payload.items[0]).toMatchObject({ nearExpiryReturnable: true, nearExpiryRefundPct: 60 });
    expect("nearExpiryReturnable" in payload.items[1]).toBe(false);
    expect("nearExpiryReturnable" in payload.items[2]).toBe(false);
  });
});
