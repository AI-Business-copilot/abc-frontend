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
export function lotReturnPrefill(source: VendorReturnLotSource, refundPct: number | null): LotReturnPrefill {
  const lot = `lô ${source.lotNumber} (${source.productName})`;
  const unitPrice = Math.round(refundPct === null ? source.receipt?.unitCost ?? source.unitCost : (source.unitCost * refundPct) / 100);
  const supplier = source.supplier?.isActive ? source.supplier : null;
  const refund = `đơn giá hoàn ${formatVnd(unitPrice)}${refundPct === null ? "" : ` (${refundPct}% giá vốn)`}`;
  const check = "Hãy kiểm tra lại số lượng và tỷ lệ hoàn theo thỏa thuận với nhà cung cấp.";

  if (source.quantityOnHand <= 0) return { supplierId: "", receiptId: "", unitPrice, canReturn: false, note: `${lot} không còn hàng để trả.` };
  const filled = `Đã điền sẵn ${lot}: trả ${source.quantityOnHand.toLocaleString("vi-VN")} sản phẩm còn trong kho, ${refund}.`;
  if (!source.supplier) return { supplierId: "", receiptId: "", unitPrice, canReturn: true, note: `${filled} Lô này không có phiếu nhập nên chưa biết nhà cung cấp, hãy chọn nhà cung cấp. ${check}` };
  if (!supplier) return { supplierId: "", receiptId: "", unitPrice, canReturn: true, note: `${filled} Nhà cung cấp ${source.supplier.name} đã ngừng hoạt động, hãy chọn nhà cung cấp khác. ${check}` };
  return { supplierId: supplier.id, receiptId: source.receipt?.id ?? "", unitPrice, canReturn: true, note: `${filled} Nhà cung cấp: ${supplier.name}. ${check}` };
}
