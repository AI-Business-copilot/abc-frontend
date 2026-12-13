import type { PurchasePaymentPolicy } from "@/api/purchases";
import { Field } from "./shared";

export function policyDescription(mode?: PurchasePaymentPolicy | null, maximum?: number | null) {
  if (mode === "FULL_ON_RECEIPT") return "Trả đủ tiền của từng đợt ngay khi nhận hàng; chủ cửa hàng thực hiện nhận và chi trong cùng phiếu.";
  if (mode === "INSTALLMENTS" && maximum) return `Mỗi phiếu nhận được trả tối đa ${maximum} lần. Trả ngay khi nhận tính là lần 1; lần cuối phải trả hết nợ còn lại.`;
  return "Chọn quy tắc và số lần trả theo thỏa thuận với NCC. Số đợt nhận hàng không phải số lần trả tiền.";
}

export function PaymentPolicyFields({ mode, maximum, onChange, allowUnset = false, disabled = false }: {
  mode?: PurchasePaymentPolicy | null; maximum?: number | null; allowUnset?: boolean; disabled?: boolean;
  onChange: (mode: PurchasePaymentPolicy | null, maximum: number | null) => void;
}) {
  return <><Field label="Quy tắc thanh toán"><select required={!allowUnset} disabled={disabled} value={mode ?? ""} onChange={event => {
    const value = event.target.value as PurchasePaymentPolicy | "";
    onChange(value || null, value === "INSTALLMENTS" ? maximum ?? null : null);
  }}><option value="">{allowUnset ? "Chưa thiết lập — chọn khi duyệt đơn" : "Chọn quy tắc đã thỏa thuận với NCC"}</option><option value="FULL_ON_RECEIPT">Trả đủ khi nhận từng đợt hàng</option><option value="INSTALLMENTS">Trả sau / trả từng phần, có giới hạn số lần</option></select></Field>
    {mode === "INSTALLMENTS" && <Field label="Số lần trả tối đa / phiếu nhận"><input aria-label="Số lần trả tối đa / phiếu nhận" required type="number" min="1" max="1000" step="1" disabled={disabled} value={maximum ?? ""} onChange={event => onChange(mode, event.target.value === "" ? null : Number(event.target.value))} placeholder="Nhập số lần đã thỏa thuận" /><small>Giới hạn cho mỗi phiếu; không phải số đợt giao hàng.</small></Field>}</>;
}
