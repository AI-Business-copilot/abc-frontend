import { useEffect, useRef, useState } from "react";
import { Printer } from "lucide-react";
import { purchasesApi } from "@/api/purchases";
import { usePermissions } from "@/hooks/use-permissions";
import { PurchaseDialog } from "./purchase-dialog";
import { Empty, ErrorBox, useAction, useLoad } from "./shared";
import { renderReceiptVoucher } from "./receipt-voucher";

export function ReceiptVoucherButton({ receiptId }: { receiptId: string }) {
  const [open, setOpen] = useState(false);
  return <><button type="button" onClick={() => setOpen(true)}><Printer size={16} aria-hidden="true" /> Xem / In phiếu</button>{open && <ReceiptVoucherDialog receiptId={receiptId} onClose={() => setOpen(false)} />}</>;
}

export function ReceiptVoucherDialog({ receiptId, onClose }: { receiptId: string; onClose: () => void }) {
  const { can } = usePermissions(); const finance = can("finance.read");
  const result = useLoad(() => purchasesApi.receipt(receiptId), [receiptId]);
  const frame = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const action = useAction();
  useEffect(() => {
    setReady(false);
    if (!result.data || !frame.current?.contentDocument) return;
    try { renderReceiptVoucher(frame.current.contentDocument, result.data, finance); setReady(true); }
    catch (error) { action.setError(error instanceof Error ? error.message : "Không thể tạo bản in."); }
  }, [result.data, finance]);
  return <PurchaseDialog title="Phiếu nhập hàng" description="Phiếu đã lưu có thể mở lại để in hoặc lưu PDF bất cứ lúc nào." className="purchase-voucher-dialog" onClose={onClose} footer={<><button type="button" onClick={onClose}>Đóng</button><button type="button" className="purchase-primary" disabled={!ready || result.loading || action.busy} onClick={() => void action.run(async () => {
    const target = frame.current?.contentWindow;
    if (!target) throw new Error("Không thể mở bản in. Vui lòng tải lại phiếu.");
    await frame.current?.contentDocument?.fonts?.ready;
    target.focus(); target.print();
  })}><Printer size={16} aria-hidden="true" /> In A4 / Lưu PDF</button></>}>
    <ErrorBox error={result.error || action.error} />
    {result.loading ? <Empty>Đang tải phiếu đã lưu…</Empty> : result.data ? <iframe ref={frame} title={`Bản in phiếu ${result.data.receiptCode}`} className="purchase-voucher-preview" /> : <button type="button" onClick={result.reload}>Thử lại</button>}
  </PurchaseDialog>;
}
