import { ReceivingPolicyFields, receiptLimitError, type ReceivingMode } from "./receiving-policy";
import { PaymentPolicyFields, policyDescription, paymentMaximumError } from "./payment-policy";
import { useId, useState } from "react";
import { Check, ChevronRight, ClipboardCheck, Clock3, Info, ShieldCheck } from "lucide-react";
import { purchasesApi, type Order, type PurchasePaymentPolicy } from "@/api/purchases";
import { usePermissions } from "@/hooks/use-permissions";
import { PurchaseForm } from "./purchase-form";
import { ErrorBox, Field, useAction, today, date, money } from "./shared";
import { formatDateTimeVi } from "@/lib/format";

function defaultDue(order: Order) {
  if (order.supplier.paymentDueDays == null) return "";
  const day = order.orderDate.slice(0, 10) > today() ? order.orderDate.slice(0, 10) : today();
  return new Date(new Date(`${day}T00:00:00Z`).getTime() + order.supplier.paymentDueDays * 86_400_000).toISOString().slice(0, 10);
}

export function OrderConfirmation({ order, writable, onSaved }: { order: Order; writable: boolean; onSaved: () => void }) {
  const { isOwner } = usePermissions();
  const [reference, setReference] = useState("");
  const [mode, setMode] = useState<PurchasePaymentPolicy | null>(order.supplier.paymentPolicy ?? null);
  const [maximum, setMaximum] = useState<number | null>(order.supplier.maxPayments ?? null);
  const [due, setDue] = useState(() => defaultDue(order));
  const [receiptMode, setReceiptMode] = useState<ReceivingMode>(order.maxReceipts == null ? "UNLIMITED" : "LIMITED");
  const [maxReceipts, setMaxReceipts] = useState<number | null>(order.maxReceipts ?? null);
  const [reviewed, setReviewed] = useState(false);
  const [validationAttempted, setValidationAttempted] = useState(false);
  const action = useAction();
  const heading = useId();
  const paymentReady = mode === "FULL_ON_RECEIPT" || (mode === "INSTALLMENTS" && paymentMaximumError(maximum) === "");
  const terms = policyDescription(mode, paymentReady ? maximum : null);
  const receiptPlanError = receiptMode === "LIMITED" ? receiptLimitError(maxReceipts) : "";
  return <section className="purchase-panel purchase-approval" aria-labelledby={heading}>
    <div className="purchase-approval-heading"><span className="purchase-approval-icon"><ShieldCheck size={23} aria-hidden="true" /></span><div><span className="purchase-eyebrow">KIỂM TRA TRƯỚC KHI ĐẶT MUA</span><h3 id={heading}>{isOwner ? "Duyệt đề nghị mua hàng" : "Chờ chủ cửa hàng duyệt"}</h3><p>{isOwner ? "Kiểm tra nhà cung cấp, số lượng và giá. Đơn chỉ được nhận hàng sau khi bạn duyệt." : "Bạn có thể hoàn thiện đơn nháp. Chủ cửa hàng sẽ kiểm tra trước khi cho phép nhận hàng."}</p></div><span className="purchase-approval-badge"><Clock3 size={14} aria-hidden="true" />Chờ duyệt</span></div>
    <div className="purchase-approval-layout">
      <div className="purchase-approval-main">
        <dl className="purchase-approval-summary"><div><dt>Nhà cung cấp</dt><dd>{order.supplier.name}</dd></div><div><dt>Sản phẩm / Số lượng</dt><dd>{order.purchaseOrderItems.length} SKU <span>· {order.totals.orderedQty} sản phẩm</span></dd></div><div><dt>Ngày giao dự kiến</dt><dd>{date(order.expectedDeliveryDate)}</dd></div></dl>
        {writable && isOwner ? <PurchaseForm onSubmitCapture={() => setValidationAttempted(true)} onSubmit={event => { event.preventDefault(); void action.run(async () => {
          if (!reviewed) throw new Error("Vui lòng kiểm tra chi tiết hàng đặt trước khi duyệt.");
          if (!mode) throw new Error("Vui lòng chọn cách trả tiền trước khi duyệt đơn.");
          if (!paymentReady) throw new Error(paymentMaximumError(maximum) || "Vui lòng kiểm tra lại cách trả tiền đã chọn.");
          if (receiptPlanError) throw new Error(receiptPlanError);
          await purchasesApi.confirmDraft(order.id, { maxReceipts: receiptMode === "LIMITED" ? maxReceipts : null, expectedOrderFingerprint: order.approvalFingerprint ?? "", supplierReference: reference.trim() || undefined, paymentPolicy: mode, maxPayments: maximum, paymentDueDate: due || null }); onSaved();
        }); }}><fieldset disabled={action.busy}>
          <section className="purchase-approval-receiving" aria-label="Kế hoạch nhận hàng">
            <div className="purchase-approval-section-title"><h4>Kế hoạch nhận hàng</h4></div>
            <div className="purchase-approval-fields"><ReceivingPolicyFields mode={receiptMode} maximum={maxReceipts} showValidation={validationAttempted} onChange={(value, count) => { setReceiptMode(value); setMaxReceipts(count); }} /></div>
            <p className="purchase-hint">Số đợt nhận áp dụng cho toàn bộ đơn mua, tách riêng với số lần trả tiền của từng phiếu nhận. Nếu hết đợt mà còn thiếu, chủ cửa hàng quyết định cho nhận thêm hoặc đóng phần thiếu.</p>
          </section>
          <div className="purchase-approval-section-title"><h4>Điều kiện thanh toán</h4><span>{order.supplier.paymentPolicy ? "Lấy từ hồ sơ NCC" : "Chưa có điều kiện riêng của NCC"}</span></div>
          <div className="purchase-approval-fields"><PaymentPolicyFields showValidation={validationAttempted} mode={mode} maximum={maximum} onChange={(value, count) => { setMode(value); setMaximum(count); }} /><Field label="Hạn thanh toán (nếu đã chốt)"><input type="date" min={order.orderDate.slice(0, 10) > today() ? order.orderDate.slice(0, 10) : today()} value={due} onChange={event => setDue(event.target.value)} /></Field></div>
          <p className={`purchase-approval-terms${paymentReady ? "" : " is-pending"}`}>{paymentReady ? <Check size={16} aria-hidden="true" /> : <Info size={16} aria-hidden="true" />}{terms}</p>
          <details className="purchase-approval-extra"><summary>Thêm ghi chú hoặc mã trao đổi với NCC <span>Tùy chọn</span></summary><Field label="Ghi chú đặt mua"><textarea rows={2} maxLength={1000} value={reference} onChange={event => setReference(event.target.value)} placeholder="Mã trao đổi, số báo giá hoặc lưu ý cho lần mua này" /></Field></details>
          <label className="purchase-review-check"><input type="checkbox" checked={reviewed} onChange={event => setReviewed(event.target.checked)} /><span>Tôi đã kiểm tra NCC, số lượng và đơn giá trong chi tiết đơn bên dưới.</span></label>
          <ErrorBox error={action.error} />
          <div className="purchase-approval-footer"><button className="purchase-primary" type="submit" disabled={action.busy || !reviewed}>{action.busy ? "Đang duyệt…" : "Duyệt đơn mua"}<ChevronRight size={17} aria-hidden="true" /></button></div>
        </fieldset></PurchaseForm> : <div className="purchase-approval-waiting"><ShieldCheck size={20} aria-hidden="true" /><p>Nhân viên lập và kiểm đếm hàng; chủ cửa hàng duyệt mua và xác nhận khoản chi. Nhập ghi chú không thay thế bước duyệt.</p></div>}
      </div>
      <aside className="purchase-approval-aside"><span>Giá trị đề nghị mua</span><strong>{money(order.totals.orderedAmount)}</strong><a href="#order-items">Xem số lượng và đơn giá <ChevronRight size={15} aria-hidden="true" /></a><div className="purchase-approval-process"><ClipboardCheck size={19} aria-hidden="true" /><div><b>Sau khi duyệt</b><ol><li>Liên hệ và đặt hàng với NCC</li><li>Kiểm đếm từng đợt giao</li><li>Chủ cửa hàng đối chiếu rồi xác nhận khoản chi</li></ol></div></div><p>Duyệt là quyết định nội bộ. Việc giao hàng và trả tiền cần đối chiếu với thực tế.</p></aside>
    </div>
  </section>;
}

const actions: Record<string, string> = { CREATED: "Lập đề nghị mua", UPDATED: "Sửa nháp", CONFIRMED: "Chủ cửa hàng duyệt mua", CANCELLED: "Hủy đơn", CLOSED_SHORT: "Đóng phần giao thiếu", RECEIVING_LIMIT_EXTENDED: "Cho phép nhận thêm đợt" };
export function OrderEvidence({ order }: { order: Order }) {
  const { can } = usePermissions();
  return <details className="purchase-panel purchase-order-history"><summary><span><Clock3 size={18} aria-hidden="true" />Lịch sử và điều kiện đã duyệt</span><span>{order.lifecycleHistory?.length ?? 0} thao tác</span></summary><div className="purchase-order-history-body">{can("finance.read") && <p><strong>Thanh toán:</strong> {order.paymentTerms || "Chưa lưu điều kiện cho đơn này"} · <strong>Hạn:</strong> {order.paymentDueDate ? date(order.paymentDueDate) : "Chưa chốt"}</p>}
    {order.lifecycleHistory?.length ? <ol>{order.lifecycleHistory.map((event, index) => <li key={index}><div><strong>{actions[event.action] || event.action}</strong><span>{formatDateTimeVi(event.at)} · {event.userName}</span></div>{event.sourceOrderId && event.sourcePoCode && <p>Đặt lại từ <a href={`/purchases/${event.sourceOrderId}`}>{event.sourcePoCode}</a></p>}{event.maxReceipts !== undefined && <p>Nhận hàng: {event.previousMaxReceipts ? `từ giới hạn ${event.previousMaxReceipts} đợt sang ` : ""}{event.maxReceipts == null ? "không giới hạn số đợt" : `tối đa ${event.maxReceipts} đợt cho đơn mua`}.</p>}{event.supplierReference && <p>Ghi chú: {event.supplierReference}</p>}{event.reason && <p>Lý do: {event.reason}</p>}{event.fields && <p>Trường đã sửa: {event.fields}</p>}</li>)}</ol> : <p>Đơn cũ chưa có lịch sử duyệt.</p>}
    <p className="purchase-hint">Chỉ sửa nháp. Sau duyệt, chủ cửa hàng hủy đơn chưa nhận hoặc đóng phần thiếu; phiếu đã nhập cần điều chỉnh riêng và giữ lịch sử.</p></div>
  </details>;
}
