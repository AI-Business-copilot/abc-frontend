import { useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/modal";
import { salesApi, type SaleDetail } from "@/api/sales";
import { readReceiptPreferences } from "./receipt-preferences";
import { renderSaleReceipt } from "./sale-receipt";

/**
 * A preview of the sale bill before printing. The bill itself is the very same renderer the
 * print button on the order page uses, drawn into an iframe so nothing leaks into the app.
 */
export function SaleReceiptDialog({ orderId, onClose }: { orderId: string; onClose: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [order, setOrder] = useState<SaleDetail | null>(null);
  const [error, setError] = useState("");
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    setOrder(null);
    setError("");
    setReady(false);
    salesApi
      .order(orderId, { includeLedger: false, signal: controller.signal })
      .then((data) => {
        if (!controller.signal.aborted) setOrder(data);
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) setError(err instanceof Error ? err.message : "Không thể tải hóa đơn.");
      });
    return () => controller.abort();
  }, [orderId]);

  useEffect(() => {
    if (!order || !frame.current?.contentDocument) return;
    try {
      renderSaleReceipt(frame.current.contentDocument, order, readReceiptPreferences().width);
      setReady(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể tạo bản in hóa đơn.");
    }
  }, [order]);

  const print = () => {
    const target = frame.current?.contentWindow;
    if (!target) return;
    target.focus();
    target.print();
  };

  return (
    <Modal open title={`Hóa đơn ${order?.orderCode ?? ""}`.trim()} size="wide" onClose={onClose}>
      <div className="flex flex-col gap-3">
        {error ? (
          <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-[13px] text-red-700">{error}</div>
        ) : !order ? (
          <p className="py-10 text-center text-[13px] text-slate-500">Đang tải hóa đơn…</p>
        ) : (
          <iframe ref={frame} title={`Bản in hóa đơn ${order.orderCode}`} className="h-[60vh] w-full rounded-lg border border-slate-200 bg-white" />
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-[13px] font-semibold text-slate-700" onClick={onClose}>
            Đóng
          </button>
          <button
            type="button"
            className="rounded-lg bg-[var(--erp-primary)] px-4 py-2 text-[13px] font-semibold text-white disabled:opacity-50"
            disabled={!ready || !!error}
            onClick={print}
          >
            In hóa đơn
          </button>
        </div>
      </div>
    </Modal>
  );
}
