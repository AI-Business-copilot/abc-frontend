import { policyDescription, assertSupplierPaymentMinimum, supplierPaymentMinimum } from "./payment-policy";
import { usePermissions } from "@/hooks/use-permissions";
import { PurchaseForm } from "./purchase-form";
import { MoneyInput } from "./money-input";
import { PaymentPhotos } from "./payment-photos";
import { useId, useState } from "react";
import { purchasesApi, type ReceiptDetail, type PaymentPayload } from "@/api/purchases";
import { PurchaseDialog } from "./purchase-dialog";
import { ShiftPanel } from "./receive-form";
import { paymentTotal, total } from "./purchase-input";
import { Empty, ErrorBox, Field, Heading, money, useAction, useLoad, purchaseTimeInput, purchaseTimeIso, date } from "./shared";

export function PaymentDialog({ receiptId, onClose, onSaved }: { receiptId: string; onClose: () => void; onSaved: () => void }) {
  const { isOwner } = usePermissions();
  const result = useLoad(() => isOwner ? purchasesApi.receipt(receiptId) : Promise.resolve(null), [receiptId, isOwner]);
  const action = useAction();
  return <PurchaseDialog compact className="purchase-payment-dialog" title="Ghi nhận thanh toán NCC" busy={action.busy} onClose={onClose}>
    {!isOwner ? <p className="purchase-approval-waiting">Chỉ chủ cửa hàng được đối chiếu và xác nhận khoản chi NCC. Nhân viên ghi nhận hàng, không tự giảm công nợ.</p> : result.loading ? <Empty>Đang tải phiếu nhận...</Empty> : result.error ? <><ErrorBox error={result.error} /><button onClick={result.reload}>Thử lại</button></> : (result.data?.supplierLedgerAvailable === false || result.data?.paymentPolicyAvailable === false) ? <ErrorBox error={result.data.schemaWarning || "Cửa hàng đang chờ cập nhật dữ liệu thanh toán."} /> : result.data?.status === "RECEIVED" ? <PaymentForm receipt={result.data} action={action} onSaved={onSaved} onReload={result.reload} /> : <ErrorBox error="Phiếu này không thể thanh toán." />}
  </PurchaseDialog>;
}

function PaymentForm({ receipt, onSaved, action, onReload }: { receipt: ReceiptDetail; onSaved: () => void; action: ReturnType<typeof useAction>; onReload: () => void }) {
  const payable = receipt.payableAmount ?? receipt.debtAmount;
  const paymentHintId = useId();
  const policy = receipt.po?.paymentPolicy;
  const maximum = receipt.po?.maxPayments;
  const used = receipt.paymentCount;
  const remaining = policy === "INSTALLMENTS" && used != null && maximum != null ? Math.max(0, maximum - used) : null;
  const mustSettle = remaining === 1;
  const blocked = policy === "INSTALLMENTS" && (remaining == null || remaining === 0);
  const [reviewed, setReviewed] = useState(false);
  const [amount, setAmount] = useState(() => mustSettle ? payable : ""); const [review, setReview] = useState<PaymentPayload | null>(null);
  const [method, setMethod] = useState<"CASH" | "CASH_EXTERNAL" | "BANK_TRANSFER">("CASH");
  const [bankSource, setBankSource] = useState(""); const [files, setFiles] = useState<File[]>([]);
  const [paidAt, setPaidAt] = useState(purchaseTimeInput); const [reference, setReference] = useState("");
  const paymentLimit = total([{ qty: "1", price: receipt.paidAmount }, { qty: "1", price: payable }]);
  const minimumPayment = mustSettle ? Number(payable) : supplierPaymentMinimum(payable);
  const settled = Number(payable) <= 0;
  return <section className="purchase-panel purchase-payment-panel">{settled && <Heading title="Không còn khoản phải trả" />}
    {!settled && blocked && <ErrorBox error={remaining === 0 ? "Phiếu đã hết số lần trả theo thỏa thuận. Cần đối chiếu để xử lý khoản nợ còn lại." : "Chưa xác định được số lần đã trả. Tải lại và đối chiếu phiếu trước khi ghi khoản trả."} />}
    {!settled && !blocked && <>
      <div className="purchase-payment-context">
        <strong>{receipt.supplier.name}</strong>
        <span>Phiếu {receipt.receiptCode}{receipt.po?.poCode ? ` · ${receipt.po.poCode}` : ""}</span>
      </div>
      <div className="purchase-payment-balance">
        <div><span>Còn phải trả</span><small>Hạn trả: {receipt.po?.paymentDueDate ? date(receipt.po.paymentDueDate) : "Chưa thỏa thuận"}</small></div>
        <strong>{money(payable)}</strong>
      </div>
      <div className="purchase-payment-meta">
        <span>Đã trả {used ?? "chưa rõ"}{maximum != null ? ` / ${maximum}` : ""} lần</span>
        {remaining != null && <span>{mustSettle ? "Lần cuối · Trả hết nợ" : `Còn ${remaining} lần trả`}</span>}
      </div>
      <details className="purchase-payment-details">
        <summary>Thỏa thuận &amp; đối chiếu</summary>
        <p>{policy ? policyDescription(policy, maximum) : receipt.po?.paymentTerms || "Đơn cũ chưa lưu giới hạn số lần trả; giữ nguyên thỏa thuận cũ."}</p>
        <p>Người nhận hàng: {receipt.createdByUser?.fullName || "Chưa lưu tên"}</p>
        <p>{receipt.deliveryReference ? `Căn cứ giao nhận: ${receipt.deliveryReference}` : "Đối chiếu ảnh giao nhận trong chi tiết phiếu nhận trước khi trả."}</p>
      </details>
      <ErrorBox error={action.error} />
    <PurchaseForm className="purchase-payment-form" hidden={review !== null} onSubmit={(event) => { event.preventDefault(); void action.run(async () => { const nextPaid = paymentTotal(receipt.paidAmount, amount, paymentLimit); if (mustSettle && nextPaid !== paymentLimit) throw new Error("Lần trả này phải thanh toán đủ số còn nợ."); if (policy) assertSupplierPaymentMinimum(amount, payable); if (!reference.trim() && !files.length) throw new Error("Cần biên nhận hoặc căn cứ đối chiếu."); if (files.length > 5) throw new Error("Tối đa 5 ảnh minh chứng."); if (method === "BANK_TRANSFER" && (!bankSource.trim() || !reference.trim() || !files.length)) throw new Error("Chuyển khoản cần tài khoản nguồn, mã giao dịch và ảnh chứng từ."); setReview({ paidAmount: nextPaid, expectedPaidAmount: receipt.paidAmount, paymentRequestId: crypto.randomUUID(), paidAt: purchaseTimeIso(paidAt), paymentMethod: method === "BANK_TRANSFER" ? "BANK_TRANSFER" : "CASH", ...(method !== "BANK_TRANSFER" ? { cashSource: method === "CASH_EXTERNAL" ? "OUTSIDE_SHIFT" as const : "SHIFT" as const } : {}), bankSource: bankSource.trim() || undefined, paymentReference: reference.trim() || undefined }); }); }}><fieldset disabled={action.busy || review !== null}>
      <div className="purchase-payment-fields">
        <div className="purchase-payment-amount">
          <Field label="Số tiền trả lần này (đ)">
            <MoneyInput aria-label="Số tiền trả lần này (đ)" aria-describedby={policy ? paymentHintId : undefined} readOnly={mustSettle} required min={policy ? String(minimumPayment) : "0.01"} max={payable} placeholder="Nhập số tiền muốn trả" value={amount} onValueChange={setAmount} />
          </Field>
          <button type="button" onClick={() => setAmount(payable)}>Trả hết {money(payable)}</button>
          {policy && <small id={paymentHintId}>{minimumPayment >= Number(payable) ? `Trả hết ${money(payable)}.` : `Từ ${money(minimumPayment)}/lần hoặc trả hết nợ.`}</small>}
        </div>
        <div className="purchase-payment-wide">
          <Field label="Phương thức">
            <select value={method} onChange={event => setMethod(event.target.value as typeof method)}>
              <option value="CASH">Tiền mặt từ ca</option>
              <option value="CASH_EXTERNAL">Tiền mặt có sẵn ngoài ca</option>
              <option value="BANK_TRANSFER">Chuyển khoản đã thực hiện</option>
            </select>
          </Field>
        </div>
        {method === "BANK_TRANSFER" && <div className="purchase-payment-wide"><Field label="Tài khoản nguồn *"><input required maxLength={255} value={bankSource} onChange={event => setBankSource(event.target.value)} placeholder="Ngân hàng · Số tài khoản" /></Field></div>}
        <Field label="Ngày giờ thực trả (giờ Việt Nam)">
          <input required type="datetime-local" value={paidAt} max={purchaseTimeInput()} onChange={event => setPaidAt(event.target.value)} />
        </Field>
        <Field label="Tham chiếu khoản trả">
          <input maxLength={255} value={reference} onChange={event => setReference(event.target.value)} placeholder="Số biên nhận / Mã giao dịch" />
        </Field>
      </div>
      <PaymentPhotos files={files} onChange={setFiles} />
      <p className="purchase-payment-note">Chủ hộ xác nhận khoản đã trả. Ảnh chưa được ngân hàng xác minh.</p>
      <div className="purchase-payment-form-actions">
        <button type="button" onClick={() => { action.setError(""); onReload(); }}>Tải lại số dư</button>
        <button className="purchase-primary" type="submit" disabled={Number(amount) <= 0}>Tiếp tục thanh toán</button>
      </div>
    </fieldset></PurchaseForm>
    {review && <div className="purchase-confirm"><h3>Kiểm tra khoản thanh toán</h3><p>Trả <strong>{money(amount)}</strong> cho {receipt.supplier.name}. Sau lần này còn nợ <strong>{money(Math.max(0, Number(paymentLimit) - Number(review.paidAmount)))}</strong>.</p><div className="purchase-table"><table><thead><tr><th>SKU</th><th>Đặt / Thực nhận đợt này</th><th>Giá đặt / Giá nhận</th></tr></thead><tbody>{receipt.purchaseReceiptItems?.map(item => <tr key={item.id}><td>{item.variant.sku}</td><td>{item.poItem?.orderedQty ?? "—"} / {item.receivedQty}</td><td>{item.poItem ? money(item.poItem.unitPrice) : "—"} / {money(item.actualCost)}{item.poItem && Number(item.poItem.unitPrice) !== Number(item.actualCost) && <small>Giá nhận khác giá đặt — cần kiểm tra</small>}</td></tr>)}</tbody></table></div><label className="purchase-review-check"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} /><span>Đã đối chiếu đơn mua, hàng nhận và chứng từ.</span></label><p>Phương thức: {method === "BANK_TRANSFER" ? "Chuyển khoản" : method === "CASH_EXTERNAL" ? "Tiền mặt có sẵn ngoài ca" : "Tiền mặt từ ca"}{reference && <> · Tham chiếu: {reference}</>}</p>{method === "BANK_TRANSFER" && <p>Nguồn: {bankSource}. Khoản này không giảm tiền mặt ca.</p>}{!!files.length && <PaymentPhotos files={files} onChange={setFiles} review />}{method === "CASH_EXTERNAL" && <p>Không trừ tiền mặt trong ca.</p>}{method === "CASH" && <ShiftPanel />}<div className="purchase-actions"><button disabled={action.busy} onClick={() => { setReviewed(false); setReview(null); }}>Sửa số tiền</button><button className="purchase-primary" disabled={action.busy || !reviewed} onClick={() => void action.run(async () => { await purchasesApi.pay(receipt.id, review, files); onSaved(); })}>{action.busy ? "Đang ghi nhận…" : `Xác nhận đã trả ${money(amount)}`}</button></div></div>}</>}
  {(settled || blocked || review !== null) && <button type="button" disabled={action.busy} onClick={() => { action.setError(""); onReload(); }}>Tải lại phiếu và số dư</button>}</section>;
}

