import { useEffect, useState } from "react";
import { Link, useLocation, useParams } from "react-router-dom";
import { Banknote, CheckCircle2, CreditCard, History, Printer, RefreshCw, RotateCcw } from "lucide-react";
import { salesApi } from "@/api/sales";
import { Modal } from "@/components/ui/modal";
import { usePermissions } from "@/hooks/use-permissions";
import { useAuth } from "@/hooks/use-auth";
import { MoneyInput } from "@/pages/purchases/money-input";
import { Back, date, Empty, ErrorBox, Field, Heading, money, useAction, useLoad, validateMoney } from "@/pages/purchases/shared";
import { cashChange } from "./sale-money";
import { printSaleReceipt, printSaleReceiptInFrame } from "./sale-receipt";
import { claimAutomaticReceipt, readReceiptPreferences } from "./receipt-preferences";
import { useSaleOrder } from "./use-sale-order";

function refundMethodLabel(method: string) {
  if (method === "CASH") return "Hoàn tiền mặt";
  if (method === "BANK_TRANSFER") return "Chuyển khoản";
  if (method === "EXCHANGE_OFFSET") return "Bù trừ đổi hàng";
  return method;
}

export function SaleDetail() {
  const location = useLocation();
  const checkoutNotice = typeof location.state?.checkoutNotice === "string" ? location.state.checkoutNotice : "";
  const { id = "" } = useParams();
  const { can } = usePermissions();
  const { profile } = useAuth();
  const [ledgerOpen, setLedgerOpen] = useState(false);
  const [ledgerRequested, setLedgerRequested] = useState(false);
  const result = useSaleOrder(id, ledgerRequested);
  const needsShift = result.data?.status === "DRAFT" && can("orders.create") && result.data.cashierId === profile?.user.id;
  const shift = useLoad(() => needsShift ? salesApi.shift() : Promise.resolve(null), [needsShift]);
  const action = useAction();
  const [method, setMethod] = useState<"CASH" | "BANK_TRANSFER">("CASH");
  const [reference, setReference] = useState("");
  const [received, setReceived] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [cancel, setCancel] = useState(false);
  const [printError, setPrintError] = useState("");
  const [printMessage, setPrintMessage] = useState("");
  const [printing, setPrinting] = useState(false);
  const [showReturnsModal, setShowReturnsModal] = useState(false);
  const [automaticRequested, setAutomaticRequested] = useState(location.state?.autoPrintReceipt === true);
  useEffect(() => {
    const order = result.data;
    const settings = readReceiptPreferences();
    if (!automaticRequested || result.loading || result.error || order?.status !== "COMPLETED" || !settings.automatic) return;
    try {
      if (!claimAutomaticReceipt(profile?.business?.id || "", order.id)) return;
    } catch {
      setPrintError("Không thể lưu trạng thái chống in trùng. Vui lòng bấm In hóa đơn để in thủ công.");
      return;
    }
    setPrinting(true); setPrintError("");
    void printSaleReceiptInFrame(order, settings.width).then(() => {
      setPrintMessage("Đã gọi lệnh in. Kiểm tra bill tại máy Epson; hệ thống chưa xác nhận được giấy đã in xong.");
    }).catch((error: unknown) => {
      setPrintError(error instanceof Error ? error.message : "Không thể gửi in. Đơn đã được lưu; kiểm tra máy in rồi bấm in lại.");
    }).finally(() => setPrinting(false));
  }, [result.data, result.loading, result.error, automaticRequested, profile?.business?.id]);
  if (result.loading && !result.data) return <Empty>Đang tải đơn bán…</Empty>;
  if (!result.data) return <><Back to="/sales">Đơn bán hàng</Back><ErrorBox error={result.error} /><button onClick={result.reload}>Thử lại</button></>;
  const order = result.data;
  const writable = !result.loading && !result.error && can("orders.create") && order.cashierId === profile?.user.id && order.status === "DRAFT";
  const matchingShift = !shift.loading && !shift.error && shift.data?.id === order.shiftId;
  const freeOrder = Number(order.totalNetAmount) === 0;
  const change = cashChange(received, order.totalNetAmount);
  const cashValid = freeOrder || method !== "CASH" || change !== null;
  const completed = order.status === "COMPLETED";
  const customerReturns = order.customerReturns || [];
  const returnedByItemId = new Map<string, number>();
  for (const ret of customerReturns) {
    if (ret.status !== "COMPLETED") continue;
    for (const ri of ret.customerReturnItems) {
      if (ri.orderItemId) {
        returnedByItemId.set(ri.orderItemId, (returnedByItemId.get(ri.orderItemId) ?? 0) + ri.returnQty);
      }
    }
  }
  const totalReturnedAmount = customerReturns
    .filter((r) => r.status === "COMPLETED")
    .reduce((sum, r) => sum + Number(r.totalRefundAmount || 0), 0);
  const refresh = () => { setConfirmed(false); result.reload(); if (needsShift) shift.reload(); };
  return <div className="sales-receipt-view">
    <div className="sales-no-print"><Back to="/sales">Đơn bán hàng</Back></div>
    <Heading title={order.orderCode} description={`${date(order.createdAt)} · ${order.customer?.name || "Khách vãng lai"}${order.customer ? ` · ${order.customer.phone}` : ""}`}>
      <span className={`purchase-status ${order.status.toLowerCase()}`}>{completed ? "Đã thanh toán" : order.status === "DRAFT" ? "Chờ thanh toán" : "Đã hủy"}</span>
      <button className="sales-no-print" disabled={action.busy || result.loading} onClick={refresh}><RefreshCw size={15} /> {result.loading ? "Đang cập nhật…" : "Tải lại"}</button>
      {customerReturns.length > 0 && (
        <button className="sales-no-print" type="button" onClick={() => setShowReturnsModal(true)}>
          <History size={15} /> Lịch sử đổi / trả ({customerReturns.length})
        </button>
      )}
      {completed && <><button className="sales-no-print" disabled={printing || result.loading || !!result.error} onClick={() => {
        setPrintError("");
        const settings = readReceiptPreferences();
        if (settings.automatic) {
          setPrinting(true);
          void printSaleReceiptInFrame(order, settings.width).then(() => setPrintMessage("Đã gọi lệnh in. Vui lòng kiểm tra bill tại máy Epson.")).catch((error: unknown) => setPrintError(error instanceof Error ? error.message : "Không thể gửi in.")).finally(() => setPrinting(false));
          return;
        }
        try { printSaleReceipt(order, settings.width); }
        catch (error) { setPrintError(error instanceof Error ? error.message : "Không thể mở cửa sổ in. Vui lòng thử lại."); }
      }}><Printer size={15} /> {printing ? "Đang gửi in…" : "In hóa đơn / In lại"}</button>{can("orders.create") && <Link className="sales-no-print" to={`/sales/returns?orderCode=${encodeURIComponent(order.orderCode)}`}><RotateCcw size={15} /> Đổi / Trả hàng</Link>}<Link className="purchase-primary sales-no-print" to="/sales/new">+ Đơn mới</Link></>}
    </Heading>
    {order.exchangeFromReturn?.originalOrder && (
      <div className="sales-no-print" style={{ marginBottom: "12px", padding: "10px 14px", borderRadius: "10px", border: "1px solid #b2ddff", background: "#f5faff", fontSize: "13px", color: "#175cd3" }}>
        Đây là <strong>đơn đổi hàng mới</strong> tạo từ phiếu trả <strong>{order.exchangeFromReturn.returnCode}</strong> của đơn gốc{" "}
        <Link to={`/sales/${order.exchangeFromReturn.originalOrder.id}`} style={{ fontWeight: 700, textDecoration: "underline" }}>
          {order.exchangeFromReturn.originalOrder.orderCode}
        </Link>.
      </div>
    )}
    {completed && <p className="purchase-hint sales-no-print">In trên Windows: chọn máy in Epson, khổ giấy tương ứng, tỷ lệ 100% và tắt đầu/chân trang trong hộp thoại in. Nếu hủy hoặc in lỗi, bạn có thể bấm in lại mà không thanh toán lại.</p>}
    <ErrorBox error={printError} />
    {printMessage && <p role="status" className="purchase-hint sales-no-print">{printMessage}</p>}
    {!completed && checkoutNotice && <ErrorBox error={checkoutNotice} />}
    <ErrorBox error={result.error} />
    <ErrorBox error={action.error} />{action.error && <p className="purchase-hint">Tải lại đơn để kiểm tra kết quả trước khi thử lại. Nếu đã nhận tiền, đối chiếu ca và tồn kho trước khi xử lý tiếp.</p>}
    {completed && <div className="sales-completed" role="status"><CheckCircle2 size={25} /><div><strong>{freeOrder ? "Đơn hàng đã hoàn tất" : "Thanh toán thành công"}</strong><p>{freeOrder ? "Đơn được thanh toán toàn bộ bằng khuyến mãi; hàng đã xuất kho." : "Đã ghi nhận tiền và xuất kho cho đơn hàng này."}</p></div></div>}
    <div className="sales-detail">
      <section className="purchase-panel">
        <div className="sales-section-title"><h3>Sản phẩm trong đơn</h3><small>{order.orderItems.reduce((sum, l) => sum + l.quantity, 0)} sản phẩm</small></div>
        <div className="purchase-table"><table><thead><tr><th>Sản phẩm / SKU</th><th>Lô / Hạn dùng</th><th>SL</th><th>Đơn giá</th><th>Tạm tính</th><th>Giảm giá</th></tr></thead><tbody>{order.orderItems.map(l => {
          const returnedQty = returnedByItemId.get(l.id) ?? 0;
          return <tr key={l.id}><td><strong>{l.variant?.template.name || "Sản phẩm"}</strong><small>{l.variant?.sku || l.variantId}</small>{returnedQty > 0 && <div style={{ marginTop: "4px", fontSize: "11px", fontWeight: 600, color: "#b54708" }}>Đã trả {returnedQty}/{l.quantity}</div>}</td><td>{l.lotItem ? <>{l.lotItem.lot.lotNumber}<small>{date(l.lotItem.expirationDate)}</small></> : "—"}</td><td>{l.quantity}</td><td>{money(l.unitPrice)}</td><td>{money(l.subtotal)}</td><td>{Number(l.discountAmount) > 0 ? `−${money(l.discountAmount)}` : "—"}</td></tr>;
        })}</tbody></table></div>
        <p className="purchase-hint">Sản phẩm theo lô được xuất từ lô còn hạn có hạn dùng gần nhất khi thanh toán.</p>
        {!!order.orderPayments.length && <section className="sales-history"><h3>Lịch sử thanh toán</h3>{order.orderPayments.map(p => <div className="sales-payment-record" key={p.id}><span className="sales-payment-icon">{p.paymentMethod === "CASH" ? <Banknote size={21} /> : p.paymentMethod === "PROMOTION" ? <CheckCircle2 size={21} /> : <CreditCard size={21} />}</span><div><strong>{p.paymentMethod === "CASH" ? "Tiền mặt" : p.paymentMethod === "PROMOTION" ? "Khuyến mãi thanh toán toàn bộ" : "Chuyển khoản"}</strong><small>{date(p.createdAt)}{p.paymentReference ? ` · ${p.paymentReference}` : ""}</small></div><strong>{money(p.amount)}</strong></div>)}</section>}
        {customerReturns.length > 0 && (
          <section className="sales-history sales-no-print">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: "8px" }}>
              <h3>Lịch sử đổi / trả hàng ({customerReturns.length})</h3>
              <button type="button" onClick={() => setShowReturnsModal(true)} style={{ fontSize: "12px", fontWeight: 600, color: "#0f4c3a", background: "transparent", border: "none", cursor: "pointer", padding: 0 }}>
                Mở modal chi tiết
              </button>
            </div>
            {customerReturns.map((ret) => (
              <div className="sales-payment-record" key={ret.id}>
                <span className="sales-payment-icon"><RotateCcw size={18} /></span>
                <div>
                  <strong>{ret.returnCode} · {refundMethodLabel(ret.refundMethod)}</strong>
                  <small>
                    {date(ret.createdAt)} · {ret.cashier?.fullName || ret.cashier?.email || "—"} · {ret.customerReturnItems.reduce((s, i) => s + i.returnQty, 0)} SP trả
                  </small>
                  {ret.orders.length > 0 && (
                    <small style={{ display: "block", color: "#0f4c3a" }}>
                      Đơn đổi mới: {ret.orders.map((eo) => (
                        <Link key={eo.id} to={`/sales/${eo.id}`} style={{ fontWeight: 600, marginRight: "6px" }}>
                          {eo.orderCode}
                        </Link>
                      ))}
                    </small>
                  )}
                </div>
                <strong style={{ color: "#b42318" }}>{money(ret.totalRefundAmount)}</strong>
              </div>
            ))}
          </section>
        )}
        {completed && <details className="sales-ledger sales-no-print" open={ledgerOpen} onToggle={event => { setLedgerOpen(event.currentTarget.open); if (event.currentTarget.open) setLedgerRequested(true); }}><summary>Đối chiếu xuất kho{ledgerOpen && !result.loading && !result.error ? ` · ${order.inventoryLedger.length} bút toán` : ""}</summary>{ledgerOpen && (result.loading ? <p>Đang tải bút toán xuất kho…</p> : !result.error && <div className="purchase-table"><table><thead><tr><th>SKU</th><th>Ngày xuất</th><th>Số lượng xuất</th><th>Tồn sau xuất</th></tr></thead><tbody>{order.inventoryLedger.map(l => <tr key={l.id}><td>{order.orderItems.find(i => i.variantId === l.variantId)?.variant?.sku || l.variantId}</td><td>{date(l.createdAt)}</td><td>{l.quantityChanged}</td><td>{l.balanceAfter}</td></tr>)}</tbody></table>{!order.inventoryLedger.length && <Empty>Chưa có bút toán xuất kho.</Empty>}</div>)}</details>}
      </section>
      <aside className="purchase-panel sales-payment">
        <h3>{completed ? "Tổng thanh toán" : "Thanh toán đơn hàng"}</h3>
        <div className="sales-total"><span>Tạm tính</span><strong>{money(order.totalGrossAmount)}</strong></div>
        {Number(order.discountAmount) > 0 && <div className="sales-total is-discount"><span>{order.promotionSnapshot?.name || "Khuyến mãi"}</span><strong>−{money(order.discountAmount)}</strong></div>}
        <div className={`sales-total ${completed ? "is-settled" : "is-due"}`}><span>{completed ? "Đã thu" : "Tổng cần thu"}</span><strong>{money(order.totalNetAmount)}</strong></div>
        {totalReturnedAmount > 0 && (
          <div className="sales-total" style={{ color: "#b42318" }}>
            <span>Giá trị đã đổi / hoàn</span>
            <strong>−{money(totalReturnedAmount)}</strong>
          </div>
        )}
        {order.orderPayments.filter(p => p.paymentMethod === "CASH" && p.cashReceived != null && p.changeAmount != null).map(p => <div key={p.id}>
          <div className="sales-total"><span>Tiền khách đưa</span><strong>{money(p.cashReceived!)}</strong></div>
          <div className="sales-total"><span>Tiền thối lại</span><strong>{money(p.changeAmount!)}</strong></div>
        </div>)}
        {writable ? <><ErrorBox error={shift.error} />{shift.loading ? <p className="purchase-hint">Đang kiểm tra ca bán…</p> : !matchingShift && <ErrorBox error="Đơn cần thanh toán trong ca gốc đang mở của người tạo. Kiểm tra lại ca trước khi thu tiền." />}
          <form onSubmit={e => { e.preventDefault(); void action.run(async () => {
            if (!confirmed || !matchingShift || !cashValid) throw new Error("Kiểm tra ca, số tiền khách đưa và xác nhận đã nhận đủ tiền.");
            if (!freeOrder && method === "CASH") validateMoney(received);
            await salesApi.pay(id, method, order.totalNetAmount, method === "BANK_TRANSFER" ? reference : "", !freeOrder && method === "CASH" ? received : undefined);
            setAutomaticRequested(true);
            refresh();
          }); }}><fieldset disabled={action.busy}>
            {!freeOrder && <><div className="sales-methods">{([["CASH", "Tiền mặt", Banknote], ["BANK_TRANSFER", "Chuyển khoản", CreditCard]] as const).map(([value, label, Icon]) => <button type="button" key={value} aria-pressed={method === value} className={method === value ? "selected" : ""} onClick={() => { setMethod(value); setConfirmed(false); }}><Icon size={21} />{label}</button>)}</div>
            {method === "CASH" ? <><Field label="Tiền khách đưa (₫)"><MoneyInput required value={received} min={order.totalNetAmount} max="9999999999.99" onValueChange={value => { setReceived(value); setConfirmed(false); }} placeholder="Nhập số tiền đã nhận" /></Field><div className="sales-cash-shortcuts"><button type="button" onClick={() => { setReceived(order.totalNetAmount); setConfirmed(false); }}>Đủ tiền</button>{[50000, 100000, 200000, 500000].filter(v => v > Number(order.totalNetAmount)).slice(0, 3).map(v => <button type="button" key={v} onClick={() => { setReceived(String(v)); setConfirmed(false); }}>{money(v)}</button>)}</div><div className="sales-change" aria-live="polite"><span>Tiền trả lại khách</span><strong>{change === null ? "—" : money(change)}</strong></div>{received && change === null && <p className="sales-out">Tiền khách đưa chưa đủ hoặc không hợp lệ.</p>}<p className="purchase-hint">Tiền khách đưa và tiền thối lại được lưu cùng đơn và in trên bill.</p></> : <><Field label="Mã giao dịch (nếu có)"><input maxLength={100} value={reference} onChange={e => { setReference(e.target.value); setConfirmed(false); }} placeholder="Nhập mã giao dịch ngân hàng" /></Field><p className="purchase-hint">Kiểm tra tiền đã vào tài khoản. Chuyển khoản được xác nhận thủ công tại quầy.</p></>}</>}
            {freeOrder && <p className="purchase-hint">Khuyến mãi thanh toán toàn bộ đơn hàng. Không cần thu tiền.</p>}
            <label className="sales-check"><input type="checkbox" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} /><span>{freeOrder ? "Tôi xác nhận hoàn tất đơn được giảm 100%." : <>Tôi đã kiểm tra và nhận đủ <strong>{money(order.totalNetAmount)}</strong> từ khách.</>}</span></label>
            <button className="purchase-primary sales-full" disabled={!confirmed || !matchingShift || !cashValid}>{action.busy ? "Đang xử lý…" : freeOrder ? "Xác nhận đơn miễn phí" : "Xác nhận thanh toán"}</button><p className="purchase-hint">Xác nhận sẽ hoàn tất đơn và trừ kho.</p>
            <button className="purchase-danger sales-full" type="button" onClick={() => setCancel(true)}>Hủy đơn nháp</button>
          </fieldset></form>
          {cancel && <div className="purchase-confirm" role="region" aria-label="Xác nhận hủy đơn"><p>Hủy đơn {order.orderCode}? Đơn chưa thanh toán sẽ không trừ kho.</p><div className="purchase-actions"><button disabled={action.busy} onClick={() => setCancel(false)}>Quay lại</button><button className="purchase-danger" disabled={action.busy} onClick={() => void action.run(async () => { await salesApi.cancel(id); setCancel(false); refresh(); })}>Xác nhận hủy</button></div></div>}
        </> : <p className="purchase-hint">{order.status === "DRAFT" ? "Chỉ người tạo đơn có quyền bán hàng mới được thanh toán hoặc hủy đơn nháp." : completed ? "Đơn đã hoàn tất và ghi nhận đủ tiền." : "Đơn đã hủy, không phát sinh thu tiền hoặc xuất kho."}</p>}
      </aside>
    </div>

    <Modal
      open={showReturnsModal}
      size="wide"
      title={`Lịch sử đổi / trả hàng · ${order.orderCode}`}
      onClose={() => setShowReturnsModal(false)}
    >
      <div className="space-y-4">
        {customerReturns.map((ret) => (
          <div key={ret.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 pb-2">
              <div>
                <strong className="text-[14px] text-[#0f4c3a]">{ret.returnCode}</strong>
                <span className="ml-2 text-[12px] text-slate-500">
                  {date(ret.createdAt)} · {ret.cashier?.fullName || ret.cashier?.email || "—"}
                </span>
              </div>
              <div className="flex items-center gap-2 text-[13px]">
                <span className="rounded-full bg-white px-2.5 py-0.5 text-[12px] font-medium text-slate-700 border border-slate-200">
                  {refundMethodLabel(ret.refundMethod)}
                </span>
                <strong className="text-[#b42318]">{money(ret.totalRefundAmount)}</strong>
              </div>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-[13px]">
                <thead>
                  <tr className="border-b border-slate-200 text-left text-[12px] text-slate-500">
                    <th className="py-1.5 pr-3">Sản phẩm / SKU</th>
                    <th className="py-1.5 pr-3">SL</th>
                    <th className="py-1.5 pr-3">Đơn giá hoàn</th>
                    <th className="py-1.5 pr-3">Tình trạng</th>
                    <th className="py-1.5 pr-3">Lý do</th>
                    <th className="py-1.5 text-right">Thành tiền</th>
                  </tr>
                </thead>
                <tbody>
                  {ret.customerReturnItems.map((ri) => (
                    <tr key={ri.id} className="border-b border-slate-100">
                      <td className="py-2 pr-3">
                        <div className="font-medium text-slate-900">{ri.variant?.template.name || "Sản phẩm"}</div>
                        <div className="text-[12px] text-slate-500">
                          {ri.variant?.sku}
                          {ri.lotItem?.lot?.lotNumber ? ` · Lô ${ri.lotItem.lot.lotNumber}` : ""}
                        </div>
                      </td>
                      <td className="py-2 pr-3 font-medium">{ri.returnQty}</td>
                      <td className="py-2 pr-3">{money(ri.refundUnitPrice)}</td>
                      <td className="py-2 pr-3">
                        {ri.itemCondition === "DAMAGED_QUARANTINE" ? (
                          <span className="text-[#b42318] font-medium">Cách ly hàng lỗi</span>
                        ) : (
                          <span className="text-[#065f46] font-medium">Nhập lại kho bán</span>
                        )}
                      </td>
                      <td className="py-2 pr-3 text-slate-600">{ri.returnReason}</td>
                      <td className="py-2 text-right font-semibold">{money(ri.refundAmount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {ret.orders.length > 0 && (
              <div className="mt-3 border-t border-slate-200 pt-2 text-[12px] text-slate-700">
                <strong>Đơn đổi hàng mới phát sinh:</strong>{" "}
                {ret.orders.map((eo) => (
                  <Link
                    key={eo.id}
                    to={`/sales/${eo.id}`}
                    onClick={() => setShowReturnsModal(false)}
                    className="mr-3 font-semibold text-[#0f4c3a] underline"
                  >
                    {eo.orderCode} ({money(eo.totalNetAmount)})
                  </Link>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </Modal>
  </div>;
}
