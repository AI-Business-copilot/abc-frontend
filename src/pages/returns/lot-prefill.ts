import type { VendorReturnLotSource } from "@/api/returns";
import { formatVnd } from "@/lib/format";
import { capLine, dayText, quarantineLine } from "@/lib/lot-handling-text";

export interface LotReturnPrefill {
  supplierId: string;
  receiptId: string;
  /** Refund per unit: the share of the cost the supplier gives back, or the cost the lot was received at. */
  unitPrice: number;
  /** Tells the owner what was filled in and what still needs a look. */
  note: string;
  /** False when nothing can be returned of the lot. */
  canReturn: boolean;
  /** Units filled in: what is on hand, within what the supplier's cap still allows this cycle. */
  qty: number;
  /** Why the lot is not eligible under its terms now, for a warning; null when it is. */
  warning: string | null;
}

/** Why the lot cannot go back under its terms today, or null when it can (or nobody knows its terms). */
function termsWarning(source: VendorReturnLotSource): string | null {
  const info = source.returnInfo;
  if (!info) return null;
  switch (info.status) {
    case "NOT_YET": return `Lô chưa tới khoảng được trả theo chính sách (từ ngày ${dayText(info.opensOn)}). Chỉ lập phiếu nếu nhà cung cấp đồng ý nhận sớm.`;
    case "WINDOW_PASSED": return `Lô đã quá hạn trả theo chính sách (hạn chót ${dayText(info.deadline)}). Chỉ lập phiếu nếu nhà cung cấp đồng ý ngoại lệ.`;
    case "CAP_REACHED": return `Đã dùng hết hạn mức trả của nhà cung cấp trong kỳ (${capLine(info) ?? ""}). Chỉ lập phiếu nếu nhà cung cấp đồng ý ngoại lệ.`;
    case "BELOW_MIN_ORDER": return `Đơn đặt ${info.orderedQty ?? "?"} dưới mức tối thiểu ${info.minOrderQty ?? "?"} của chính sách nên lô không được trả cận date. Chỉ lập phiếu nếu nhà cung cấp đồng ý ngoại lệ.`;
    default: return null;
  }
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

  const warning = termsWarning(source);
  if (source.quantityOnHand <= 0) return { supplierId: "", receiptId: "", unitPrice, canReturn: false, qty: 0, warning, note: `${lot} không còn hàng để trả.` };
  // Within the supplier's cap: an eligible lot is filled in with what can still go back this cycle.
  const info = source.returnInfo;
  const qty = info?.status === "ELIGIBLE" && info.returnableQty > 0 ? Math.min(source.quantityOnHand, info.returnableQty) : source.quantityOnHand;
  // Defective quarantined units do not go back as near-expiry goods, so they are left out of the slip.
  const defective = Math.min(source.quarantine?.defective ?? 0, source.quantityOnHand);
  const capHit = Boolean(info?.cap && info.cap.remaining < source.quantityOnHand - defective);
  const left = [
    defective > 0 && qty < source.quantityOnHand ? `không tính ${defective.toLocaleString("vi-VN")} hàng lỗi đã cách ly` : null,
    capHit ? `hạn mức trả của nhà cung cấp kỳ này chỉ còn ${qty.toLocaleString("vi-VN")}, phần còn lại cách ly` : null,
  ].filter(Boolean);
  const capped = qty < source.quantityOnHand ? ` (${left.length ? left.join("; ") : `chỉ trả được ${qty.toLocaleString("vi-VN")}, phần còn lại cách ly`})` : "";
  const deadline = info?.status === "ELIGIBLE" && info.deadline ? ` Hạn chót trả theo chính sách: ${dayText(info.deadline)}.` : "";
  const quarantined = source.quarantine && source.quarantine.state !== "NONE"
    ? ` ${quarantineLine({ quarantine: source.quarantine.state, quarantined: source.quarantine.quantity, stock: source.quarantine.stock, defective })} — hàng cách ly vì cận date vẫn trả được.`
    : "";
  const returned = source.returned && source.returned.quantity > 0
    ? ` Lô đã trả nhà cung cấp ${source.returned.quantity.toLocaleString("vi-VN")} sản phẩm trên ${source.returned.slips.toLocaleString("vi-VN")} phiếu trước đó; phiếu này cho phần còn lại.`
    : "";
  const filled = `Đã điền sẵn ${lot}: trả ${qty.toLocaleString("vi-VN")} sản phẩm còn trong kho${capped}, ${refund}.${deadline}${returned}${quarantined}`;
  const base = { unitPrice, canReturn: true, qty, warning };
  if (!source.supplier) return { ...base, supplierId: "", receiptId: "", note: `${filled} Lô này không có phiếu nhập nên chưa biết nhà cung cấp, hãy chọn nhà cung cấp. ${check}` };
  if (!supplier) return { ...base, supplierId: "", receiptId: "", note: `${filled} Nhà cung cấp ${source.supplier.name} đã ngừng hoạt động, hãy chọn nhà cung cấp khác. ${check}` };
  const catalog = source.supplierFrom === "CATALOG" ? " (NCC ưu tiên của SKU vì lô không có phiếu nhập, hãy kiểm tra lại)" : "";
  return { ...base, supplierId: supplier.id, receiptId: source.receipt?.id ?? "", note: `${filled} Nhà cung cấp: ${supplier.name}${catalog}. ${check}` };
}
