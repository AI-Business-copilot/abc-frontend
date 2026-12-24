import { useState } from "react";
import { purchasesApi, type PaymentHistory as History } from "@/api/purchases";
import { usePermissions } from "@/hooks/use-permissions";
import { Empty, ErrorBox, Field, Heading, money, useAction, useLoad } from "./shared";
import { formatDateTimeVi } from "@/lib/format";

function PaymentEvidence({ paymentId }: { paymentId: string }) {
  const result = useLoad(() => purchasesApi.paymentEvidence(paymentId), [paymentId]);
  return <div style={{ margin: "8px 0" }}>
    <ErrorBox error={result.error} />
    {result.loading ? "Đang tải ảnh…" : <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
      {result.data?.items.map((p, index) => p.url ? <a key={p.id} href={p.url} target="_blank" rel="noopener noreferrer" aria-label={`Xem ảnh minh chứng ${index + 1}`}>
        <img src={p.url} alt={`Ảnh minh chứng ${index + 1}`} style={{ display: "block", width: 220, maxWidth: "100%", height: 160, objectFit: "contain", borderRadius: 8 }} />
      </a> : <span key={p.id}>Không tải được ảnh.</span>)}
    </div>}
    {!result.loading && (result.error || result.data?.items.some(p => !p.url)) && <button type="button" onClick={result.reload}>Tải lại ảnh</button>}
  </div>;
}
export function PaymentHistory({ history, onChanged }: { history: History; onChanged: () => void }) {
  const { isOwner, can } = usePermissions(), action = useAction();
  const [open, setOpen] = useState(""), [reverse, setReverse] = useState(""), [reason, setReason] = useState("");
  return <section className="purchase-panel"><Heading title="Lịch sử thanh toán NCC" description={`Khoản trả còn hiệu lực: ${money(history.recordedPaymentAmount)}`} />
    {!history.historyComplete && <p role="status">Có {money(history.untrackedPaidAmount)} đã trả chưa có lịch sử tương ứng. Cần đối chiếu; không tự điền minh chứng cho dữ liệu cũ.</p>}
    <p className="purchase-hint">Chủ hộ xác nhận thủ công. Ảnh/chứng từ là căn cứ đối chiếu, chưa phải xác minh của ngân hàng.</p><ErrorBox error={action.error} />
    <div className="purchase-table"><table><thead><tr><th>Ngày thực trả / Ghi nhận</th><th>Phương thức / Tham chiếu</th><th>Người xác nhận</th><th>Số tiền / Trạng thái</th><th>Minh chứng</th></tr></thead><tbody>{history.items.map(p => <tr key={p.id}><td>{p.paidAt ? formatDateTimeVi(p.paidAt) : "Chưa lưu ngày thực trả"}<small>Ghi nhận: {p.createdAt ? formatDateTimeVi(p.createdAt) : "Chưa rõ"}</small></td><td>{p.paymentMethod === "CASH" ? p.cashSource === "OUTSIDE_SHIFT" ? "Tiền mặt có sẵn ngoài ca" : p.cashSource === "SHIFT" ? "Tiền mặt từ ca" : "Tiền mặt" : p.paymentMethod === "BANK_TRANSFER" ? "Chuyển khoản" : "Chưa lưu phương thức"}<small>{p.paymentReference || "Chưa lưu tham chiếu"}</small>{p.bankSource && <small>Nguồn: {p.bankSource}</small>}</td><td>{p.createdByUser?.fullName || "Chưa rõ"}{p.recipient && <small>Người nhận đã lưu: {p.recipient}</small>}{p.legacy && <small>Dữ liệu cũ chưa đủ căn cứ</small>}</td><td>{money(p.amount)}<small>{p.status === "REVERSED" ? "Đã đảo khoản ghi sai" : "Đã ghi nhận"}</small>{p.reversalReason && <small>{p.reversalReason} · {p.reversedByUser?.fullName} · {p.reversedAt && formatDateTimeVi(p.reversedAt)}</small>}</td><td><div className="purchase-actions">{Number(p.evidenceCount) > 0 ? <button onClick={() => setOpen(open === p.id ? "" : p.id)}>Xem {p.evidenceCount} minh chứng</button> : "Chưa có ảnh"}{history.supplierLedgerAvailable && isOwner && can("inventory.receive") && p.status !== "REVERSED" && <button onClick={() => { setReverse(p.id); setReason(""); }}>Đảo khoản ghi sai</button>}</div>{open === p.id && <PaymentEvidence paymentId={p.id} />}</td></tr>)}</tbody></table>{!history.items.length && <Empty>Chưa có khoản chi NCC.</Empty>}</div>
    {reverse && <div className="purchase-confirm"><p>Chỉ dùng để sửa khoản ghi sai. Tiền NCC hoàn thực tế cần chứng từ thu riêng. Khoản tiền mặt từ ca chỉ được đảo khi ca gốc còn mở.</p><Field label="Lý do đảo khoản ghi sai *"><textarea maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} /></Field><button disabled={action.busy} onClick={() => setReverse("")}>Quay lại</button><button disabled={action.busy || !reason.trim()} onClick={() => void action.run(async () => { await purchasesApi.reversePayment(reverse, reason.trim()); setReverse(""); onChanged(); })}>Xác nhận đảo khoản ghi sai</button></div>}
  </section>;
}
