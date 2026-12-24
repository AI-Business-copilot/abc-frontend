import { useId } from "react";
import type { PurchasePaymentPolicy } from "@/api/purchases";
import { Field } from "./shared";

export const MAX_INSTALLMENT_PAYMENTS = 12;

// Recalculate the tier from the debt remaining before this payment.
export function supplierPaymentMinimum(outstanding: string | number) {
  const balance = Math.max(0, Number(outstanding));
  if (balance <= 100000) return balance;
  const minimum = balance >= 20000000 ? 5000000 : balance >= 10000000 ? 1000000 : balance >= 2000000 ? 500000 : balance >= 1000000 ? 100000 : 50000;
  return Math.min(minimum, balance);
}
export function assertSupplierPaymentMinimum(amount: string, outstanding: string) {
  if (Number(amount) === 0 || Number(amount) === Number(outstanding)) return;
  const minimum = supplierPaymentMinimum(outstanding);
  if (Number(amount) < minimum) throw new Error(`Khoản trả từng phần phải từ ${minimum.toLocaleString("vi-VN")}đ/lần; nếu nợ còn thấp hơn mức này thì trả hết để tất toán.`);
}

export function policyDescription(mode?: PurchasePaymentPolicy | null, maximum?: number | null) {
  if (mode === "FULL_ON_RECEIPT") return "Bạn có thể trả hết một lần hoặc chia thành nhiều lần. Mỗi lần trả một phần cần đạt mức tối thiểu theo số nợ còn lại.";
  if (mode === "INSTALLMENTS" && maximum) return `Mỗi phiếu nhận hàng được trả tối đa ${maximum} lần. Nếu trả tiền ngay khi nhận hàng thì tính là lần đầu. Lần cuối phải trả hết số tiền còn nợ.`;
  if (mode === "INSTALLMENTS") return "Nhập số lần trả tối đa đã thống nhất với nhà cung cấp. Ví dụ: 3 lần cho mỗi phiếu nhận hàng.";
  return "Chọn cách trả tiền đã thống nhất với nhà cung cấp.";
}

export function paymentMaximumError(maximum?: number | null) {
  if (maximum == null) return "Vui lòng nhập số lần trả đã thống nhất với nhà cung cấp.";
  if (!Number.isFinite(maximum)) return "Vui lòng nhập số lần trả hợp lệ, ví dụ: 3 lần.";
  if (maximum < 1) return "Số lần trả phải từ 1 lần trở lên.";
  if (!Number.isInteger(maximum)) return "Số lần trả phải là số nguyên, ví dụ: 2 hoặc 3 lần.";
  if (maximum > MAX_INSTALLMENT_PAYMENTS) return `Mỗi phiếu nhận hàng chỉ được đặt tối đa ${MAX_INSTALLMENT_PAYMENTS} lần trả. Nếu không chốt số lần, chọn “Không giới hạn số lần trả”.`;
  return "";
}

export function PaymentPolicyFields({ mode, maximum, onChange, allowUnset = false, disabled = false, showValidation = false }: {
  mode?: PurchasePaymentPolicy | null; maximum?: number | null; allowUnset?: boolean; disabled?: boolean; showValidation?: boolean;
  onChange: (mode: PurchasePaymentPolicy | null, maximum: number | null) => void;
}) {
  const modeErrorId = useId();
  const maximumErrorId = useId();
  const maximumHintId = useId();
  const modeError = showValidation && !allowUnset && !mode;
  const maximumMessage = showValidation && mode === "INSTALLMENTS" ? paymentMaximumError(maximum) : "";
  const maximumError = Boolean(maximumMessage);
  return <><Field label={`Cách trả tiền cho nhà cung cấp${allowUnset ? "" : " *"}`}><select required={!allowUnset} disabled={disabled} value={mode ?? ""} aria-invalid={modeError || undefined} aria-describedby={modeError ? modeErrorId : undefined} onChange={event => {
    const value = event.target.value as PurchasePaymentPolicy | "";
    onChange(value || null, value === "INSTALLMENTS" ? maximum ?? null : null);
  }}><option value="">{allowUnset ? "Chưa chọn, sẽ chọn khi duyệt đơn" : "Chọn cách trả tiền"}</option><option value="FULL_ON_RECEIPT">Không giới hạn số lần trả</option><option value="INSTALLMENTS">Giới hạn số lần trả</option></select>
    {modeError && <small id={modeErrorId} className="purchase-field-error" role="alert">Vui lòng chọn cách trả tiền trước khi duyệt đơn.</small>}
  </Field>
    {mode === "INSTALLMENTS" && <Field label="Mỗi phiếu nhận hàng được trả tối đa mấy lần? *"><input aria-label="Mỗi phiếu nhận hàng được trả tối đa mấy lần?" required type="number" min="1" max={MAX_INSTALLMENT_PAYMENTS} step="1" disabled={disabled} value={maximum ?? ""} aria-invalid={maximumError || undefined} aria-describedby={`${maximumHintId}${maximumError ? ` ${maximumErrorId}` : ""}`} onChange={event => onChange(mode, event.target.value === "" ? null : Number(event.target.value))} placeholder="Ví dụ: 3" />
      {maximumError && <small id={maximumErrorId} className="purchase-field-error" role="alert">{maximumMessage}</small>}
      <small id={maximumHintId}>Nhập từ 1 đến 12 lần. Ví dụ: nhập 3 thì mỗi phiếu nhận hàng được trả tối đa 3 lần. Số lần giao hàng được tính riêng.</small>
    </Field>}</>;
}
