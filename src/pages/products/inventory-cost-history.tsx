import { useEffect, useState } from "react";
import { apiJson } from "@/lib/api-client";
import { usePermissions } from "@/hooks/use-permissions";

type CostEvent = { id: string; quantityBefore: number; quantityChanged: number; quantityAfter: number; valueBefore: string; valueChanged: string; valueAfter: string; costBefore: string; costAfter: string; referenceDocType: string; referenceDocId: string; createdAt: string; reason: string | null };
type CostDetail = { sku: string; costPrice: string; basePrice: string; quantity: number; value: string; baselineNotice: string; events: CostEvent[]; count: number };
const money = (value: string | number) => Number(value).toLocaleString("vi-VN", { maximumFractionDigits: 2 }) + " đ";
const labels: Record<string, string> = { PURCHASE_RECEIPT: "Nhận hàng", PURCHASE_RECEIPT_CORRECTION: "Điều chỉnh phiếu nhận", OPENING_STOCK_SHEET: "Tồn đầu", ORDER: "Bán hàng", ORDER_CANCEL: "Hủy đơn / hoàn kho", CUSTOMER_RETURN: "Khách trả hàng", VENDOR_RETURN: "Trả NCC", SCRAP_ORDER: "Duyệt hủy hàng", STOCK_AUDIT: "Kiểm kê" };

export function InventoryCostHistory({ variantId }: { variantId: string }) {
  const { can } = usePermissions();
  const finance = can("finance.read");
  const [open, setOpen] = useState(false);
  const [offset, setOffset] = useState(0);
  const [data, setData] = useState<CostDetail | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!open || !finance) return;
    let cancelled = false;
    setData(null); setError("");
    apiJson<CostDetail>(`/inventory/costs/${variantId}?offset=${offset}`).then(value => { if (!cancelled) setData(value); }).catch(e => { if (!cancelled) setError(e.message || "Không tải được giá vốn."); });
    return () => { cancelled = true; };
  }, [open, variantId, offset, finance]);
  useEffect(() => {
    if (!open) return;
    const close = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [open]);
  if (!finance) return null;
  return <>
    <button type="button" className="mt-1 block text-xs text-emerald-800 underline" onClick={() => { setOffset(0); setOpen(true); }}>Diễn giải giá vốn</button>
    {open && <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/40 p-4" onClick={() => setOpen(false)}>
      <section role="dialog" aria-modal="true" aria-label="Diễn giải giá vốn" className="max-h-[90vh] w-full max-w-5xl overflow-auto rounded-xl bg-white p-5 text-left text-sm font-normal text-slate-800 shadow-xl" onClick={event => event.stopPropagation()}>
        <div className="flex items-center justify-between"><h2 className="text-lg font-bold">Giá vốn bình quân — {data?.sku}</h2><button type="button" onClick={() => setOpen(false)} autoFocus>Đóng</button></div>
        <p className="my-3">Giá vốn mới = (giá trị tồn trước + giá trị nhập thêm) / (số lượng tồn trước + số lượng nhập thêm). Giá mua thuộc từng phiếu nhận; giá bán được đặt riêng. Giá vốn đơn bán đã chốt được giữ theo thời điểm bán.</p>
        <p className="my-2 text-slate-600">Hàng hỏng và hàng đang giữ chờ hủy vẫn nằm trong giá trị tồn; chỉ ghi giảm khi thực sự xuất hoặc được duyệt hủy. Giá trị tiền làm tròn 2 số lẻ, phần dư được giữ trong giá vốn nội bộ.</p>
        {error && <p role="alert">{error}</p>}
        {!data && !error && <p>Đang tải…</p>}
        {data && <>
          <p className="my-3 rounded bg-emerald-50 p-3">Tồn sở hữu: <b>{data.quantity}</b> · Giá trị tồn: <b>{money(data.value)}</b> · Giá vốn/sp: <b>{money(data.costPrice)}</b> · Giá bán niêm yết/sp: <b>{money(data.basePrice)}</b></p>
          <p className="my-2 text-xs text-slate-600">{data.baselineNotice}</p>
          <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr><th className="p-2">Chứng từ / thời điểm</th><th className="p-2">Tồn trước</th><th className="p-2">Biến động</th><th className="p-2">Tồn sau</th><th className="p-2">Giá vốn trước → sau</th></tr></thead><tbody>
            {data.events.map(event => <tr key={event.id} className="border-t align-top"><td className="p-2"><b>{labels[event.referenceDocType] || event.referenceDocType}</b><div>{new Date(event.createdAt).toLocaleString("vi-VN")}</div><div className="break-all text-slate-500">{event.referenceDocId}</div>{event.reason && <div>{event.reason}</div>}</td><td className="p-2">{event.quantityBefore} sp<div>{money(event.valueBefore)}</div></td><td className="p-2">{event.quantityChanged > 0 ? "+" : ""}{event.quantityChanged} sp<div>{money(event.valueChanged)}</div></td><td className="p-2">{event.quantityAfter} sp<div>{money(event.valueAfter)}</div></td><td className="p-2">{money(event.costBefore)} → {money(event.costAfter)}</td></tr>)}
            {!data.events.length && <tr><td colSpan={5} className="p-3">Chưa có giao dịch giá vốn được ghi nhận từ khi áp dụng chính sách này.</td></tr>}
          </tbody></table></div>
          <div className="mt-3 flex justify-between"><button type="button" disabled={!offset} onClick={() => setOffset(value => Math.max(0, value - 30))}>Mới hơn</button><span>{data.count} giao dịch</span><button type="button" disabled={offset + 30 >= data.count} onClick={() => setOffset(value => value + 30)}>Cũ hơn</button></div>
        </>}
      </section>
    </div>}
  </>;
}
