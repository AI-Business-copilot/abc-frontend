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

  it("says what earlier slips took back, and leaves defective quarantined units out", () => {
    const plan = lotReturnPrefill(source({
      quantityOnHand: 20, returned: { quantity: 17, slips: 1, lastAt: "2026-12-05T03:00:00.000Z" },
      quarantine: { state: "PARTIAL", quantity: 8, stock: 20, defective: 3 },
      returnInfo: { status: "ELIGIBLE", returnableQty: 17, cap: null, deadline: "2026-12-20" } as VendorReturnLotSource["returnInfo"],
    }), 50);
    expect(plan.qty).toBe(17);
    expect(plan.note).toContain("trả 17 sản phẩm còn trong kho (không tính 3 hàng lỗi đã cách ly)");
    expect(plan.note).toContain("Lô đã trả nhà cung cấp 17 sản phẩm trên 1 phiếu trước đó; phiếu này cho phần còn lại.");
    expect(plan.note).toContain("Đã cách ly 8/20 (3 hàng lỗi)");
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
    expect(lotReturnPrefill(source({ receipt: null, supplierFrom: "CATALOG" }), 50).note).toContain("Nhà cung cấp: NCC A (NCC ưu tiên của SKU vì lô không có phiếu nhập");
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

  it("fills what the supplier's cap still allows, gives the deadline, and warns when the lot is out of its terms", () => {
    const info = {
      status: "ELIGIBLE" as const, source: "RECEIPT" as const, supplier: { id: "sup-1", name: "NCC A" }, receipt: { id: "rec-1", code: "PN-1" }, refundPct: 50,
      minDaysLeft: 14, maxDaysLeft: 30, windowStated: true, opensOn: "2026-12-04", deadline: "2026-12-20", minOrderQty: null, orderedQty: 48,
      cap: { maxQty: 50, cycle: "MONTH" as const, used: 30, remaining: 20, cycleStart: "2026-12-01" }, returnableQty: 20,
    };
    const capped = lotReturnPrefill(source({ returnInfo: info, quarantine: { state: "PARTIAL", quantity: 10, stock: 37 } }), null);
    expect(capped.qty).toBe(20);
    expect(capped.warning).toBeNull();
    expect(capped.note).toContain("hạn mức trả của nhà cung cấp kỳ này chỉ còn 20");
    expect(capped.note).toContain("Hạn chót trả theo chính sách: 20/12/2026.");
    expect(capped.note).toContain("Đã cách ly 10/37");
    expect(lotReturnPrefill(source({ returnInfo: { ...info, status: "WINDOW_PASSED", returnableQty: 0 } }), null)).toMatchObject({ qty: 37, warning: expect.stringContaining("quá hạn trả theo chính sách (hạn chót 20/12/2026)") });
    expect(lotReturnPrefill(source({ returnInfo: { ...info, status: "NOT_YET", returnableQty: 0 } }), null).warning).toContain("từ ngày 04/12/2026");
  });
});
