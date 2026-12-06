import type { VendorReturnLotSource } from "@/api/returns";
import { formatVnd } from "@/lib/format";

export interface LotReturnPrefill {
  supplierId: string;
  receiptId: string;
  /** Refund per unit: the share of the cost the supplier gives back, or the cost the lot was received at. */
  unitPrice: number;
  /** Tells the owner what was filled in and what still needs a look. */
  note: string;
  /** False when nothing can be returned of the lot. */
  canReturn: boolean;
}

/** `?refundPct=` as a number from 0 to 100, or null when it is missing or not valid. */
export function parseRefundPct(raw: string | null): number | null {
  if (raw === null || !/^\d{1,3}(\.\d{1,2})?$/.test(raw.trim()) || Number(raw) > 100) return null;
  return Number(raw);
}

/**
 * What a vendor return of one lot is filled in with, from the lot as it stands now: the whole of what is on hand
 * is returned, since the slip is made once the lot reaches its handling mark and the real stock is known.
 */
export function lotReturnPrefill(source: VendorReturnLotSource, requestedPct: number | null): LotReturnPrefill {
  const lot = `lô ${source.lotNumber} (${source.productName})`;
  const terms = source.returnTerms;
  // A share asked for in the link wins; otherwise the share agreed when the lot was bought.
  const refundPct = requestedPct ?? (terms?.returnable === true ? terms.refundPct : null);
  const unitPrice = Math.round(refundPct === null ? source.receipt?.unitCost ?? source.unitCost : (source.unitCost * refundPct) / 100);
  const supplier = source.supplier?.isActive ? source.supplier : null;
  const refund = `đơn giá hoàn ${formatVnd(unitPrice)}${refundPct === null ? "" : ` (${refundPct}% giá vốn${requestedPct === null ? " theo điều kiện lúc nhập hàng" : ""})`}`;
  const agreed = terms?.returnable === false
    ? " Theo điều kiện lúc nhập hàng, nhà cung cấp không nhận trả hàng cận date: chỉ lập phiếu nếu họ đồng ý ngoại lệ."
    : terms && terms.returnable === null ? " Lô này chưa khai điều kiện đổi trả cận date: hãy xác nhận với nhà cung cấp." : "";
  const check = `Hãy kiểm tra lại số lượng và tỷ lệ hoàn theo thỏa thuận với nhà cung cấp.${agreed}`;

  if (source.quantityOnHand <= 0) return { supplierId: "", receiptId: "", unitPrice, canReturn: false, note: `${lot} không còn hàng để trả.` };
  const filled = `Đã điền sẵn ${lot}: trả ${source.quantityOnHand.toLocaleString("vi-VN")} sản phẩm còn trong kho, ${refund}.`;
  if (!source.supplier) return { supplierId: "", receiptId: "", unitPrice, canReturn: true, note: `${filled} Lô này không có phiếu nhập nên chưa biết nhà cung cấp, hãy chọn nhà cung cấp. ${check}` };
  if (!supplier) return { supplierId: "", receiptId: "", unitPrice, canReturn: true, note: `${filled} Nhà cung cấp ${source.supplier.name} đã ngừng hoạt động, hãy chọn nhà cung cấp khác. ${check}` };
  return { supplierId: supplier.id, receiptId: source.receipt?.id ?? "", unitPrice, canReturn: true, note: `${filled} Nhà cung cấp: ${supplier.name}. ${check}` };
}
