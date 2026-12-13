import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import QRCode from "qrcode";
import { CheckCircle2, Clock3, Landmark, QrCode } from "lucide-react";
import { salesApi, type BankTransferStatus } from "@/api/sales";
import { usePermissions } from "@/hooks/use-permissions";
import { ErrorBox, money } from "@/pages/purchases/shared";

export function BankTransfer({ id, disabled, onComplete, onBusyChange, presentation = "inline", onRequestBankSetup }: { id: string; disabled: boolean; onComplete: () => void; onBusyChange?: (busy: boolean) => void; presentation?: "inline" | "dialog"; onRequestBankSetup?: () => void }) {
  const { isOwner } = usePermissions();
  const [data, setData] = useState<BankTransferStatus | null>(null);
  const [qr, setQr] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const done = useRef(false);
  const complete = useRef(onComplete);
  const [revision, setRevision] = useState(0);
  useEffect(() => { complete.current = onComplete; }, [onComplete]);

  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
  useEffect(() => {
    let active = true, pending = false, initialized = false;
    done.current = false; setLoading(true);
    const load = async () => {
      if (pending || done.current) return;
      pending = true;
      try {
        let value = !initialized ? await (disabled ? salesApi.bankTransferStatus(id) : salesApi.createBankTransfer(id)) : await salesApi.checkAutomaticBankTransfer(id);
        if (!active) return;
        initialized = true;
        if (value.configured && !value.payment && !value.completed && !disabled && !value.status) value = await salesApi.createBankTransfer(id);
        if (!active) return;
        setData(value); setError("");
        if (value.completed && !done.current) { done.current = true; complete.current(); }
      } catch (err) { if (active) setError(err instanceof Error ? err.message : "Không kiểm tra được giao dịch. Hệ thống sẽ thử lại."); }
      finally { pending = false; if (active) setLoading(false); }
    };
    void load();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") void load(); }, 5000);
    const focus = () => { void load(); };
    window.addEventListener("focus", focus);
    return () => { active = false; window.clearInterval(timer); window.removeEventListener("focus", focus); };
  }, [id, disabled, revision]);
  useEffect(() => {
    let active = true;
    setQr("");
    if (data?.payment?.qrCode) void QRCode.toDataURL(data.payment.qrCode, { width: 560, margin: 4 })
      .then(value => { if (active) setQr(value); }).catch(() => { if (active) setError("Không tạo được ảnh QR. Vui lòng thử lại."); });
    return () => { active = false; };
  }, [data?.payment?.qrCode]);
  const refresh = () => setRevision(value => value + 1);
  const paid = data?.status === "PAID" && (data?.completed || data?.reconciliationRequired);
  const verifying = data?.status === "PAID" && !paid;
  const partial = (data?.payment?.amountPaid ?? 0) > 0 && (data?.payment?.amountRemaining ?? 0) > 0;
  const closed = data?.status === "CANCELLED" || data?.status === "EXPIRED";
  return <section className={`bank-transfer bank-transfer--${presentation}`} aria-label="Chuyển khoản ngân hàng">
    {presentation === "inline" && <h4>Chuyển khoản ngân hàng</h4>}
    <ErrorBox error={error} />
    {loading && <p role="status" className="bank-transfer-loading"><QrCode size={32} />Đang tải mã QR chuyển khoản…</p>}
    {!loading && data && !data.configured && <div className="bank-transfer-empty">
      <span className="bank-transfer-empty-icon"><Landmark size={32} /></span><h3>{data.reason === "LEGACY_QR" ? "QR cũ cần đối soát" : data.reason === "CONNECTION_REQUIRED" ? "Chưa kết nối xác nhận tự động" : "Chưa có ngân hàng nhận tiền"}</h3>
      <p role="status">{data.reason === "LEGACY_QR" ? "Đơn này đã tạo QR thủ công trước khi kết nối tự động. Chủ cửa hàng cần đối soát giao dịch cũ; không yêu cầu khách chuyển lại." : <>{data.reason === "CONNECTION_REQUIRED" ? "Cần kết nối PayOS riêng của cửa hàng để hệ thống tự xác minh tiền vào." : "Cửa hàng chưa có tài khoản ngân hàng nhận tiền."}{data.ownerNotified ? " Đã gửi thông báo đến chủ cửa hàng để bổ sung." : ""}</>}</p>
      {isOwner && data.reason !== "LEGACY_QR" && (onRequestBankSetup ? <button type="button" className="bank-transfer-primary" onClick={onRequestBankSetup}>Thiết lập ngân hàng và kết nối tự động</button> : <Link className="bank-transfer-primary" to="/app/business/payments">Thiết lập ngân hàng và kết nối tự động</Link>)}
    </div>}
    {!loading && data?.payment && !paid && !verifying && !closed && !partial && <>
      <div className="bank-transfer-body">
        <div className="bank-transfer-scan"><span className="bank-transfer-caption">Khách cần thanh toán</span><strong className="bank-transfer-amount">{money(data.payment.amount)}</strong>
          <div className="bank-transfer-qr-frame">{qr ? <img src={qr} alt={`Mã QR chuyển khoản ${money(data.payment.amount)}`} /> : data.payment.qrCode ? <p role="status">Đang tạo ảnh QR…</p> : data.payment.checkoutUrl ? <a href={data.payment.checkoutUrl} target="_blank" rel="noopener noreferrer" className="bank-transfer-primary">Mở trang thanh toán</a> : <p role="status">Không khôi phục được QR. Hệ thống vẫn kiểm tra giao dịch.</p>}</div>
          <p>Mở ứng dụng ngân hàng để quét mã</p>
        </div>
        <div className="bank-transfer-guide">
          <span className="bank-transfer-waiting"><Clock3 size={16} />Chờ khách chuyển khoản</span>
          <div className="bank-transfer-reference"><span>Nội dung chuyển khoản</span><strong>{data.payment.reference}</strong><small>Đã điền sẵn trong mã QR</small></div>
          <ol><li><span>1</span><div><strong>Khách quét mã và chuyển tiền</strong><p>Kiểm tra đúng tài khoản và số tiền trên ứng dụng ngân hàng.</p></div></li><li><span>2</span><div><strong>Hệ thống tự xác nhận</strong><p>Nhận đủ tiền sẽ tự hoàn tất đơn và trừ kho.</p></div></li></ol>
          <p className="bank-transfer-manual">Giữ màn hình này mở để nhận kết quả và tự in bill theo cài đặt.</p>
        </div>
      </div>
      <div className="bank-transfer-confirmbar" role="status"><Clock3 size={19} /><span>Đang tự kiểm tra thanh toán. Không cần xác nhận thủ công.</span></div>
    </>}
    {!loading && paid && <div className="bank-transfer-empty" role="status"><CheckCircle2 size={40} /><h3>{data?.reconciliationRequired ? "Đã nhận tiền, đơn cần xử lý" : "Đã nhận đủ tiền"}</h3><p>{data?.reconciliationRequired ? "Chủ cửa hàng cần kiểm tra ca bán, tồn kho hoặc khuyến mãi. Không yêu cầu khách chuyển thêm." : "Hệ thống đang hoàn tất đơn và chuẩn bị in bill."}</p></div>}
    {!loading && verifying && <p role="status" className="bank-transfer-loading"><Clock3 size={32} />Đang xác minh giao dịch và hoàn tất đơn…</p>}
    {!loading && partial && !paid && !verifying && <div className="bank-transfer-empty" role="status"><Clock3 size={40} /><h3>Đã nhận một phần tiền</h3><p>Đã nhận {money(data!.payment!.amountPaid!)} · Còn thiếu {money(data!.payment!.amountRemaining!)}.</p><p>Đơn chưa hoàn tất. Hệ thống tiếp tục kiểm tra tiền nhận; không chuyển lại toàn bộ số tiền của đơn.</p></div>}
    {!loading && closed && <div className="bank-transfer-empty" role="status"><h3>Mã thanh toán đã hết hiệu lực</h3><p>Giao dịch đã hủy hoặc hết hạn. Đối soát tiền trước khi tạo đơn khác.</p></div>}
    {!loading && !data?.payment && <button type="button" className="bank-transfer-retry" disabled={disabled} onClick={refresh}>{data?.configured ? "Tạo mã QR chuyển khoản" : "Kiểm tra lại kết nối thanh toán"}</button>}
  </section>;
}
