import { useId, useState } from "react";
import { purchasesApi, type Order, type ReceivingProgress } from "@/api/purchases";
import { PurchaseDialog } from "./purchase-dialog";
import { PurchaseForm } from "./purchase-form";
import { ErrorBox, Field, useAction } from "./shared";

export const MAX_RECEIPT_ROUNDS = 12;
export type ReceivingMode = "UNLIMITED" | "LIMITED";

export function receiptLimitError(value: number | null, minimum = 1) {
  if (value == null) return "Vui lòng nhập số đợt nhận hàng đã thống nhất với nhà cung cấp.";
  if (!Number.isInteger(value)) return "Số đợt nhận hàng phải là số nguyên, ví dụ: 2 đợt.";
  if (value < minimum) return `Số đợt nhận hàng phải từ ${minimum} đợt trở lên.`;
  if (value > MAX_RECEIPT_ROUNDS) return `Chỉ đặt giới hạn tối đa ${MAX_RECEIPT_ROUNDS} đợt. Nếu chưa chốt số đợt, chọn không giới hạn.`;
  return "";
}

export function orderReceiving(order: Order): ReceivingProgress {
  if (order.receiving) return order.receiving;
  const maxReceipts = order.maxReceipts ?? null;
  const receiptCount = order.purchaseReceipts.filter(receipt => receipt.status === "RECEIVED").length;
  const remainingQty = order.purchaseOrderItems.reduce((sum, item) => sum + Math.max(0, item.orderedQty - item.receivedQty), 0);
  return { maxReceipts, receiptCount, remainingQty,
    remainingReceipts: maxReceipts == null ? null : Math.max(0, maxReceipts - receiptCount),
    limitReached: ["ORDERED", "PARTIALLY_RECEIVED"].includes(order.status) && remainingQty > 0 && maxReceipts != null && receiptCount >= maxReceipts,
  };
}

export function ReceivingPolicyFields({ mode, maximum, onChange, showValidation = false, minimum = 1, limitLabel = "Đơn này được nhận tối đa mấy đợt? *" }: {
  mode: ReceivingMode; maximum: number | null; showValidation?: boolean; minimum?: number; limitLabel?: string;
  onChange: (mode: ReceivingMode, maximum: number | null) => void;
}) {
  const errorId = useId();
  const hintId = useId();
  const error = showValidation && mode === "LIMITED" ? receiptLimitError(maximum, minimum) : "";
  return <>
    <Field label="Cách nhận hàng"><select value={mode} onChange={event => {
      const nextMode = event.target.value as ReceivingMode;
      onChange(nextMode, nextMode === "UNLIMITED" ? null : maximum);
    }}><option value="UNLIMITED">Không giới hạn số đợt nhận</option><option value="LIMITED" disabled={minimum > MAX_RECEIPT_ROUNDS}>Giới hạn số đợt nhận</option></select></Field>
    {mode === "LIMITED" && <Field label={limitLabel}>
      <input aria-label={limitLabel.replace(/\s*\*$/, "")} type="number" min={minimum} max={MAX_RECEIPT_ROUNDS} step="1" required value={maximum ?? ""} placeholder="Ví dụ: 2" aria-invalid={error ? true : undefined} aria-describedby={`${hintId}${error ? ` ${errorId}` : ""}`} onChange={event => onChange(mode, event.target.value === "" ? null : Number(event.target.value))} />
      {error && <small className="purchase-field-error" id={errorId} role="alert">{error}</small>}
      <small id={hintId}>Mỗi phiếu nhận được xác nhận thành công tính là một đợt. Có thể nhận đủ sớm hơn số đợt đã chọn.</small>
    </Field>}
  </>;
}

export function ReceivingLimitPanel({ order, writable, onSaved }: { order: Order; writable: boolean; onSaved: () => void }) {
  const progress = orderReceiving(order);
  const minimum = Math.max((progress.maxReceipts ?? 0) + 1, progress.receiptCount + 1);
  const [decision, setDecision] = useState<"extend" | "close" | null>(null);
  const [mode, setMode] = useState<ReceivingMode>(minimum <= MAX_RECEIPT_ROUNDS ? "LIMITED" : "UNLIMITED");
  const [maximum, setMaximum] = useState<number | null>(minimum <= MAX_RECEIPT_ROUNDS ? minimum : null);
  const [reason, setReason] = useState("");
  const [attempted, setAttempted] = useState(false);
  const action = useAction();
  const formId = useId();
  const open = ["ORDERED", "PARTIALLY_RECEIVED"].includes(order.status);
  const canDecide = writable && open && progress.remainingQty > 0 && progress.maxReceipts != null;
  const close = () => { if (!action.busy) setDecision(null); };
  const choose = (value: "extend" | "close") => { action.setError(""); setReason(""); setAttempted(false); setDecision(value); };
  return <section className={`purchase-panel purchase-receiving-plan${progress.limitReached ? " is-exhausted" : ""}`} aria-label="Kế hoạch nhận hàng">
    <h3>Kế hoạch nhận hàng</h3>
    <p>Đã nhận <strong>{progress.receiptCount}{progress.maxReceipts == null ? " đợt · Không giới hạn số đợt nhận" : ` / ${progress.maxReceipts} đợt`}</strong> · Còn thiếu {progress.remainingQty} sản phẩm.</p>
    {order.status === "COMPLETED" && <p>Đã nhận đủ hàng. Bạn có thể tiếp tục thanh toán các phiếu còn nợ.</p>}
    {progress.limitReached && <div role="status"><strong>Đã hết {progress.maxReceipts} đợt nhận, còn thiếu {progress.remainingQty} sản phẩm.</strong><p>Chủ cửa hàng chọn cho nhận thêm đợt nếu nhà cung cấp sẽ giao tiếp, hoặc đóng phần giao thiếu nếu dừng nhận. Đơn vẫn ghi nhận hàng thực tế đã nhận.</p></div>}
    {canDecide && <div className="purchase-actions"><button type="button" onClick={() => choose("extend")}>Cho nhận thêm đợt</button>{progress.receiptCount > 0 && <button type="button" onClick={() => choose("close")}>Đóng phần giao thiếu</button>}</div>}
    {!writable && progress.limitReached && <p>Liên hệ chủ cửa hàng để quyết định phần hàng còn thiếu.</p>}
    {decision && canDecide && <PurchaseDialog compact title={decision === "extend" ? "Cho phép nhận thêm đợt" : "Đóng phần giao thiếu"} busy={action.busy} onClose={close} footer={<><button type="button" disabled={action.busy} onClick={close}>Quay lại</button><button type="submit" form={formId} className={decision === "close" ? "purchase-danger" : "purchase-primary"} disabled={action.busy}>{action.busy ? "Đang lưu…" : decision === "extend" ? "Xác nhận cho nhận thêm" : "Xác nhận đóng phần thiếu"}</button></>}>
      <p>Đã nhận {progress.receiptCount} đợt; giới hạn hiện tại {progress.maxReceipts} đợt. Còn thiếu {progress.remainingQty} sản phẩm.</p>
      {decision === "close" && <p>Giữ nguyên hàng đã nhận và công nợ, dừng nhận phần còn thiếu. Thao tác này không đánh dấu đơn là đã nhận đủ.</p>}
      <PurchaseForm id={formId} onSubmitCapture={() => setAttempted(true)} onSubmit={event => {
        event.preventDefault();
        void action.run(async () => {
          if (!reason.trim()) throw new Error("Vui lòng nhập lý do để lưu vào lịch sử đơn.");
          if (decision === "close") await purchasesApi.finishOrder(order.id, "close", reason.trim());
          else {
            if (mode === "LIMITED") { const error = receiptLimitError(maximum, minimum); if (error) throw new Error(error); }
            await purchasesApi.extendReceiving(order.id, { maxReceipts: mode === "LIMITED" ? maximum : null,
              expectedMaxReceipts: progress.maxReceipts, expectedReceiptCount: progress.receiptCount, reason: reason.trim() });
          }
          setDecision(null); onSaved();
        });
      }}><fieldset disabled={action.busy}>
        {decision === "extend" && <><div className="purchase-grid"><ReceivingPolicyFields mode={mode} maximum={maximum} minimum={minimum} showValidation={attempted} limitLabel="Tổng số đợt nhận được phép sau khi điều chỉnh *" onChange={(next, count) => { setMode(next); setMaximum(count); }} /></div><p className="purchase-hint">Ví dụ: tăng từ 2 lên 3 nghĩa là đơn được nhận tối đa 3 đợt, bao gồm các đợt đã nhận.</p></>}
        <Field label={decision === "extend" ? "Lý do cho nhận thêm đợt *" : "Lý do đóng phần giao thiếu *"}><textarea required maxLength={1000} rows={3} value={reason} onChange={event => setReason(event.target.value)} /></Field>
        <ErrorBox error={action.error} />
      </fieldset></PurchaseForm>
    </PurchaseDialog>}
  </section>;
}
