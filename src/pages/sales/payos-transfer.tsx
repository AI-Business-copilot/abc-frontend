import { useEffect, useRef, useState } from "react";
import QRCode from "qrcode";
import { salesApi, type PayosStatus } from "@/api/sales";
import { ErrorBox, money, useAction } from "@/pages/purchases/shared";

export function PayosTransfer({ id, disabled, onComplete, onBusyChange }: { id: string; disabled: boolean; onComplete: () => void; onBusyChange?: (busy: boolean) => void }) {
  const [data, setData] = useState<PayosStatus | null>(null);
  const [loadError, setLoadError] = useState("");
  const [qr, setQr] = useState("");
  const action = useAction();
  const mutation = useRef(0);
  const mutating = useRef(false);
  useEffect(() => { onBusyChange?.(action.busy); }, [action.busy, onBusyChange]);
  useEffect(() => () => onBusyChange?.(false), [onBusyChange]);
  const run = (work: () => Promise<void>) => action.run(async () => {
    mutation.current++; mutating.current = true;
    try { await work(); } finally { mutating.current = false; }
  });
  useEffect(() => {
    let active = true;
    let pending = false;
    const load = async () => {
      if (pending || mutating.current) return;
      pending = true;
      const version = mutation.current;
      try { const value = await salesApi.payosStatus(id); if (active && version === mutation.current) { setData(value); setLoadError(""); } }
      catch (error) { if (active && version === mutation.current) setLoadError(error instanceof Error ? error.message : "Không kiểm tra được PayOS."); }
      finally { pending = false; }
    };
    void load();
    const timer = setInterval(() => { if (document.visibilityState === "visible") void load(); }, 8000);
    return () => { active = false; clearInterval(timer); };
  }, [id]);
  useEffect(() => {
    let active = true;
    setQr("");
    if (data?.payment?.qrCode) void QRCode.toDataURL(data.payment.qrCode, { width: 280, margin: 2 }).then(value => { if (active) setQr(value); }).catch(() => { if (active) setLoadError("Không tạo được ảnh QR. Vui lòng mở link PayOS."); });
    return () => { active = false; };
  }, [data?.payment?.qrCode]);
  const closed = data?.status === "CANCELLED" || data?.status === "EXPIRED";
  const payment = data?.payment;
  return <section className="sales-payos" aria-label="Chuyển khoản qua PayOS">
    <h4>Chuyển khoản qua PayOS</h4>
    <p className="purchase-hint">Tạo mã QR, cho khách chuyển đúng số tiền và nội dung, sau đó kiểm tra để hoàn tất đơn.</p>
    <ErrorBox error={loadError || action.error} />
    {data && !data.configured && <p role="status" className="purchase-hint">PayOS chưa được cấu hình. Vui lòng bổ sung thông tin thanh toán trước khi sử dụng.</p>}
    {payment && <>
      {qr && <img className="sales-payos-qr" src={qr} alt={`Mã QR chuyển khoản ${money(payment.amount)}`} />}
      <dl><dt>Số tiền</dt><dd>{money(payment.amount)}</dd>{payment.accountName && <><dt>Chủ tài khoản</dt><dd>{payment.accountName}</dd></>}{payment.accountNumber && <><dt>Số tài khoản</dt><dd>{payment.accountNumber}</dd></>}{payment.description && <><dt>Nội dung</dt><dd>{payment.description}</dd></>}</dl>
      <p role="status">{data.status === "PAID" ? "PayOS đã nhận đủ tiền. Bấm kiểm tra & hoàn tất đơn." : closed ? "Link thanh toán đã hủy hoặc hết hạn. Kiểm tra tiền đã nhận trước khi hủy đơn hoặc chuyển sang tiền mặt." : "Đang chờ khách chuyển khoản…"}</p>
      {!closed && <a className="sales-payos-link" href={payment.checkoutUrl} target="_blank" rel="noopener noreferrer">Mở trang thanh toán PayOS</a>}
    </>}
    {!payment && <button type="button" className="purchase-primary sales-full" disabled={disabled || action.busy || data?.configured === false || (!data && !loadError)} onClick={() => void run(async () => { setData(await salesApi.createPayos(id)); setLoadError(""); })}>{action.busy ? "Đang tạo…" : "Tạo / khôi phục mã QR chuyển khoản"}</button>}
    {payment && !closed && <button type="button" className="purchase-primary sales-full" disabled={disabled || action.busy} onClick={() => void run(async () => {
      const result = await salesApi.confirmPayos(id);
      if (result.completed) onComplete();
    })}>{action.busy ? "Đang kiểm tra…" : "Kiểm tra & hoàn tất đơn"}</button>}
    {loadError && <button type="button" disabled={action.busy} onClick={() => void run(async () => { setData(await salesApi.payosStatus(id)); setLoadError(""); })}>Kiểm tra lại trạng thái</button>}
  </section>;
}
