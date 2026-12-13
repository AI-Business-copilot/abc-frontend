import { policyDescription } from "./payment-policy";
import { usePermissions } from "@/hooks/use-permissions";
import { PurchaseForm } from "./purchase-form";
import { MoneyInput } from "./money-input";
import { useState } from "react";
import { purchasesApi, type ReceiptDetail, type PaymentPayload } from "@/api/purchases";
import { PurchaseDialog } from "./purchase-dialog";
import { ShiftPanel } from "./receive-form";
import { paymentTotal, total } from "./purchase-input";
import { Empty, ErrorBox, Field, Heading, money, useAction, useLoad, purchaseTimeInput, purchaseTimeIso, date } from "./shared";

export function PaymentDialog({ receiptId, onClose, onSaved }: { receiptId: string; onClose: () => void; onSaved: () => void }) {
  const { isOwner } = usePermissions();
  const result = useLoad(() => isOwner ? purchasesApi.receipt(receiptId) : Promise.resolve(null), [receiptId, isOwner]);
  const action = useAction();
  return <PurchaseDialog compact title="Thanh toán nhà cung cấp" busy={action.busy} onClose={onClose}>
    {!isOwner ? <p className="purchase-approval-waiting">Chỉ chủ cửa hàng được đối chiếu và xác nhận khoản chi NCC. Nhân viên ghi nhận hàng, không tự giảm công nợ.</p> : result.loading ? <Empty>Đang tải phiếu nhận...</Empty> : result.error ? <><ErrorBox error={result.error} /><button onClick={result.reload}>Thử lại</button></> : result.data?.paymentPolicyAvailable === false ? <ErrorBox error={result.data.schemaWarning || "Cửa hàng đang chờ cập nhật dữ liệu thanh toán."} /> : result.data?.status === "RECEIVED" ? <PaymentForm receipt={result.data} action={action} onSaved={onSaved} onReload={result.reload} /> : <ErrorBox error="Phiếu này không thể thanh toán." />}
  </PurchaseDialog>;
}

function PaymentForm({ receipt, onSaved, action, onReload }: { receipt: ReceiptDetail; onSaved: () => void; action: ReturnType<typeof useAction>; onReload: () => void }) {
  const payable = receipt.payableAmount ?? receipt.debtAmount;
  const policy = receipt.po?.paymentPolicy;
  const maximum = receipt.po?.maxPayments;
  const used = receipt.paymentCount;
  const remaining = policy === "INSTALLMENTS" && used != null && maximum != null ? Math.max(0, maximum - used) : null;
  const mustSettle = policy === "FULL_ON_RECEIPT" || remaining === 1;
  const blocked = policy === "INSTALLMENTS" && (remaining == null || remaining === 0);
  const [reviewed, setReviewed] = useState(false);
  const [amount, setAmount] = useState(() => mustSettle ? payable : ""); const [review, setReview] = useState<PaymentPayload | null>(null);
  const [paidAt, setPaidAt] = useState(purchaseTimeInput); const [reference, setReference] = useState("");
  const paymentLimit = total([{ qty: "1", price: receipt.paidAmount }, { qty: "1", price: payable }]);
  const settled = Number(payable) <= 0;
  return <section className="purchase-panel purchase-payment-panel"><Heading title={settled ? "Đã thanh toán đủ" : "Thanh toán nhà cung cấp"} description={settled ? "Phiếu nhận này không còn khoản phải trả." : `Thanh toán cho ${receipt.supplier.name} · Phiếu ${receipt.receiptCode}. ${mustSettle ? "Lần này phải thanh toán hết số còn nợ." : "Trả theo số lần đã thỏa thuận."}`} />
    {!settled && blocked && <ErrorBox error={remaining === 0 ? "Phiếu đã hết số lần trả theo thỏa thuận. Cần đối chiếu để xử lý khoản nợ còn lại." : "Chưa xác định được số lần đã trả. Tải lại và đối chiếu phiếu trước khi ghi khoản trả."} />}
    {!settled && !blocked && <><p className="purchase-approval-terms">{policy ? policyDescription(policy, maximum) : "Đơn cũ chưa lưu giới hạn số lần trả; giữ nguyên thỏa thuận cũ."}</p><p className="purchase-hint">Đã trả {used ?? "chưa xác định"}{maximum != null ? ` / ${maximum}` : ""} lần{remaining != null ? ` · Còn ${remaining} lần` : ""}. {mustSettle ? "Phải tất toán trong lần này." : "Mỗi khoản trả dương được tính là một lần."}</p><div className="purchase-payment-evidence"><strong>Đối chiếu trước khi chi</strong><p>Đơn: {receipt.po?.poCode || "Chưa liên kết đơn mua"} · Phiếu nhận: {receipt.receiptCode}</p><p>Người ghi nhận hàng: {receipt.createdByUser?.fullName || "Chưa lưu tên"}</p><p>Căn cứ giao nhận: {receipt.deliveryReference || "Chưa lưu — cần đối chiếu trực tiếp với NCC"}</p></div><div className="purchase-payment-balance"><span>Còn phải trả</span><strong>{money(payable)}</strong></div><ErrorBox error={action.error} />
    <PurchaseForm onSubmit={(event) => { event.preventDefault(); void action.run(async () => { const nextPaid = paymentTotal(receipt.paidAmount, amount, paymentLimit); if (mustSettle && nextPaid !== paymentLimit) throw new Error("Lần trả này phải thanh toán đủ số còn nợ."); setReview({ paidAmount: nextPaid, expectedPaidAmount: receipt.paidAmount, paymentRequestId: crypto.randomUUID(), paidAt: purchaseTimeIso(paidAt), paymentMethod: "CASH", paymentReference: reference.trim() || undefined }); }); }}><fieldset disabled={action.busy || review !== null}><p>Thỏa thuận: {receipt.po?.paymentTerms || "Chưa lưu cho đơn cũ"} · Hạn thanh toán: {receipt.po?.paymentDueDate ? date(receipt.po.paymentDueDate) : "Chưa thỏa thuận"}.</p><p>Ghi nhận tiền mặt đã trả từ ca của bạn. Ứng dụng không thực hiện chuyển tiền hoặc xác minh giao dịch bên ngoài.</p><div className="purchase-filters"><Field label="Ngày giờ thực trả (giờ Việt Nam)"><input required type="datetime-local" value={paidAt} max={purchaseTimeInput()} onChange={event => setPaidAt(event.target.value)} /></Field><Field label="Tham chiếu khoản trả"><input maxLength={255} value={reference} onChange={event => setReference(event.target.value)} placeholder="Số biên nhận hoặc thông tin đối chiếu" /></Field><Field label="Số tiền trả lần này (đ)"><MoneyInput readOnly={mustSettle} required min="0.01" max={payable} placeholder="Nhập số tiền muốn trả" value={amount} onValueChange={(value) => setAmount(value)} /></Field><button type="button" onClick={() => setAmount(payable)}>Trả hết {money(payable)}</button><button className="purchase-primary" type="submit" disabled={Number(amount) <= 0}>Tiếp tục thanh toán</button></div></fieldset></PurchaseForm>
    {review && <div className="purchase-confirm"><h3>Kiểm tra khoản thanh toán</h3><p>Trả <strong>{money(amount)}</strong> cho {receipt.supplier.name}. Sau lần này còn nợ <strong>{money(Math.max(0, Number(paymentLimit) - Number(review.paidAmount)))}</strong>.</p><div className="purchase-table"><table><thead><tr><th>SKU</th><th>Đặt / Thực nhận đợt này</th><th>Giá đặt / Giá nhận</th></tr></thead><tbody>{receipt.purchaseReceiptItems?.map(item => <tr key={item.id}><td>{item.variant.sku}</td><td>{item.poItem?.orderedQty ?? "—"} / {item.receivedQty}</td><td>{item.poItem ? money(item.poItem.unitPrice) : "—"} / {money(item.actualCost)}{item.poItem && Number(item.poItem.unitPrice) !== Number(item.actualCost) && <small>Giá nhận khác giá đặt — cần kiểm tra</small>}</td></tr>)}</tbody></table></div><label className="purchase-review-check"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} /><span>Tôi đã đối chiếu đơn mua, hàng thực nhận và căn cứ giao nhận trước khi xác nhận khoản chi.</span></label><ShiftPanel /><div className="purchase-actions"><button disabled={action.busy} onClick={() => { setReviewed(false); setReview(null); }}>Sửa số tiền</button><button className="purchase-primary" disabled={action.busy || !reviewed} onClick={() => void action.run(async () => { await purchasesApi.pay(receipt.id, review); onSaved(); })}>{action.busy ? "Đang ghi nhận…" : `Xác nhận đã trả ${money(amount)}`}</button></div></div>}</>}
  <button type="button" disabled={action.busy} onClick={() => { action.setError(""); onReload(); }}>Tải lại phiếu và số dư</button></section>;
}

