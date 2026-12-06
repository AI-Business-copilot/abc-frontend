import { describe, expect, it } from "vitest";

import type { VendorReturnLotSource } from "@/api/returns";
import { lotReturnPrefill, parseRefundPct } from "@/pages/returns/lot-prefill";

const source = (overrides: Partial<VendorReturnLotSource> = {}): VendorReturnLotSource => ({
  lotItemId: "li-1", lotNumber: "L1", variantId: "v-1", sku: "KEM-1", productName: "Kem dưỡng", expirationDate: "2027-01-03", quantityOnHand: 37, unitCost: 60000,
  supplier: { id: "sup-1", name: "NCC A", isActive: true }, receipt: { id: "rec-1", code: "PN-1", unitCost: 58000 }, ...overrides,
});

describe("vendor return filled in from a lot", () => {
  it("reads the refund share from the link only when it is a number from 0 to 100", () => {
    expect([parseRefundPct("50"), parseRefundPct("0"), parseRefundPct("12.5"), parseRefundPct("120"), parseRefundPct("abc"), parseRefundPct(null)]).toEqual([50, 0, 12.5, null, null, null]);
  });

  it("returns what is on hand now at the share of the cost the supplier refunds, with the supplier and receipt of the lot", () => {
    const plan = lotReturnPrefill(source(), 50);
    expect(plan).toMatchObject({ supplierId: "sup-1", receiptId: "rec-1", unitPrice: 30000, canReturn: true });
    expect(plan.note).toContain("trả 37 sản phẩm còn trong kho");
    expect(plan.note).toContain("(50% giá vốn)");
    expect(plan.note).toContain("Nhà cung cấp: NCC A");
  });

  it("uses the cost the lot was received at when no refund share is given", () => {
    expect(lotReturnPrefill(source(), null).unitPrice).toBe(58000);
    expect(lotReturnPrefill(source({ receipt: null }), null).unitPrice).toBe(60000);
  });

  it("asks for a supplier when the lot has none or it stopped working, and says when nothing is left to return", () => {
    const opening = lotReturnPrefill(source({ supplier: null, receipt: null }), 50);
    expect(opening).toMatchObject({ supplierId: "", receiptId: "", canReturn: true });
    expect(opening.note).toContain("không có phiếu nhập nên chưa biết nhà cung cấp");
    expect(lotReturnPrefill(source({ supplier: { id: "sup-1", name: "NCC A", isActive: false } }), 50).note).toContain("đã ngừng hoạt động");
    expect(lotReturnPrefill(source({ quantityOnHand: 0 }), 50)).toMatchObject({ canReturn: false, note: "lô L1 (Kem dưỡng) không còn hàng để trả." });
  });

  it("fills the refund agreed when the lot was bought, and warns when the supplier does not take near-expiry stock back", () => {
    const agreed = lotReturnPrefill(source({ returnTerms: { returnable: true, refundPct: 40, source: "RECEIPT" } }), null);
    expect(agreed.unitPrice).toBe(24000);
    expect(agreed.note).toContain("(40% giá vốn theo điều kiện lúc nhập hàng)");
    expect(lotReturnPrefill(source({ returnTerms: { returnable: true, refundPct: 40, source: "RECEIPT" } }), 70).unitPrice).toBe(42000);
    expect(lotReturnPrefill(source({ returnTerms: { returnable: false, refundPct: null, source: "RECEIPT" } }), null).note).toContain("không nhận trả hàng cận date");
    expect(lotReturnPrefill(source({ returnTerms: { returnable: null, refundPct: null, source: "NONE" } }), null).note).toContain("chưa khai điều kiện đổi trả");
  });
});
