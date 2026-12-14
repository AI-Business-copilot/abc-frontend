import { ReceiptVoucherButton } from "./receipt-voucher-dialog";
import { ReceiptPhotoGallery } from "./receipt-photos";
import { PurchaseForm } from "./purchase-form";
import { PurchaseUnitFields, PurchaseUnitSummary } from "./purchase-units";
import { convertPurchaseLine, purchaseUnitInput } from "./purchase-input";
import { MoneyInput } from "./money-input";
import { PaymentDialog } from "./payment-dialog";
import { useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import { purchasesApi, type Query, type ReceiptDetail, type ReceiptItem } from "@/api/purchases";
import { choiceOf, returnTermsText, ReturnTermsFields, termsOf } from "./return-terms";
import { usePermissions } from "@/hooks/use-permissions";
import { ListFilters } from "./orders";
import { formatDateTimeVi, formatVnd } from "@/lib/format";
import { Back, date, Empty, ErrorBox, Heading, money, Pager, Status, total, useAction, useLoad, validateMoney } from "./shared";

export function ReceiptList() {
  const { isOwner, can } = usePermissions();
  const [params] = useSearchParams(); const initialSearch = params.get("search") || "";
  const [query, setQuery] = useState<Query>({ search: initialSearch }); const [page, setPage] = useState(1);
  const result = useLoad(() => purchasesApi.receipts({ ...query, page }), [query, page]);
  const canReturnVendor = isOwner || can("vendor_returns.create");
  return <>
    <div style={{ display: "flex", gap: "20px", borderBottom: "1px solid #eaecf0", marginBottom: "16px" }}>
      <Link
        to="/purchases/receipts"
        style={{ padding: "10px 2px", fontSize: "14px", fontWeight: 600, color: "var(--erp-primary)", borderBottom: "2px solid var(--erp-primary)", textDecoration: "none" }}
      >
        Phiếu nhập kho
      </Link>
      <Link
        to="/purchases/returns"
        style={{ padding: "10px 2px", fontSize: "14px", fontWeight: 500, color: "#667085", borderBottom: "2px solid transparent", textDecoration: "none" }}
      >
        Xuất trả hàng NCC
      </Link>
    </div>
    <Heading title="Phiếu nhận & thanh toán" description="Công nợ được tính trên hàng thực tế đã nhận."><button onClick={result.reload}>Tải lại</button></Heading>
    <ListFilters kind="receipts" initialSearch={initialSearch} onChange={(value) => { setQuery(value); setPage(1); }} />
    <ErrorBox error={result.error} />
    {result.loading ? <Empty>Đang tải phiếu nhận…</Empty> : result.data && <><div className="purchase-table"><table><thead><tr><th>Phiếu nhận / Ngày nhận</th><th>Đơn đặt mua</th><th>Nhà cung cấp</th><th>Trạng thái</th><th>Tiền hàng</th><th>Đã trả</th><th>Còn nợ</th><th>Chứng từ / Thao tác</th></tr></thead><tbody>{result.data.items.map((receipt) => <tr key={receipt.id}><td><Link to={`/purchases/receipts/${receipt.id}`}>{receipt.receiptCode}</Link><small>{date(receipt.receivedAt)}</small></td><td><Link to={`/purchases/${receipt.poId}`}>{receipt.po?.poCode || "Xem đơn"}</Link></td><td>{receipt.supplier.name}</td><td><Status value={receipt.status} /></td><td>{money(receipt.totalAmount)}</td><td>{money(receipt.paidAmount)}</td><td>{money(receipt.debtAmount)}</td><td><div className="purchase-actions"><ReceiptVoucherButton receiptId={receipt.id} />{receipt.status === "RECEIVED" && canReturnVendor ? <Link to={`/purchases/returns?supplierId=${encodeURIComponent(receipt.supplier.id)}&receiptId=${encodeURIComponent(receipt.id)}`}>Xuất trả</Link> : <Link to={`/purchases/receipts/${receipt.id}`}>Chi tiết</Link>}</div></td></tr>)}</tbody></table>{!result.data.items.length && <Empty>Chưa có phiếu nhận phù hợp.</Empty>}</div><Pager data={result.data} page={page} setPage={setPage} /></>}
  </>;
}

export function ReceiptView() {
  const { id = "" } = useParams(); const result = useLoad(() => Promise.all([purchasesApi.receipt(id), purchasesApi.payments(id)]), [id]);
  const { isOwner, can } = usePermissions();
  const [paying, setPaying] = useState(false);
  if (result.loading) return <Empty>Đang tải phiếu nhận…</Empty>;
  if (!result.data) return <><Back to="/purchases/receipts" children="Danh sách phiếu nhận" /><ErrorBox error={result.error} /><button onClick={result.reload}>Thử lại</button></>;
  const [receipt, history] = result.data;
  const canReturnVendor = receipt.paymentPolicyAvailable !== false && (isOwner || can("vendor_returns.create"));
  const vendorReturns = receipt.vendorReturns || [];
  const totalVendorReturned = vendorReturns.reduce((s, vr) => s + Number(vr.totalReturnValue || 0), 0);
  return <><Back to="/purchases/receipts" children="Danh sách phiếu nhận" /><Heading title={receipt.receiptCode} description={`${receipt.supplier.name} · Nhận ngày ${date(receipt.receivedAt)}`}><ReceiptVoucherButton receiptId={receipt.id} /><Status value={receipt.status} /><Link to={`/purchases/${receipt.poId}`}>{receipt.po?.poCode || "Đơn đặt mua"}</Link>{receipt.status === "RECEIVED" && canReturnVendor && <Link to={`/purchases/returns?supplierId=${encodeURIComponent(receipt.supplier.id)}&receiptId=${encodeURIComponent(receipt.id)}`}>Xuất trả NCC</Link>}<button onClick={result.reload}>Tải lại</button></Heading>
    {receipt.schemaWarning && <div className="purchase-confirm" role="status">{receipt.schemaWarning}</div>}
    <section className="purchase-panel"><h3>Thông tin nhận hàng</h3><p>Thực nhận: {formatDateTimeVi(receipt.receivedAt)} · Người ghi nhận: {receipt.createdByUser?.fullName || "Chưa rõ"} · Ghi vào hệ thống: {receipt.recordedAt ? formatDateTimeVi(receipt.recordedAt) : "Chưa lưu thời điểm"}</p>{receipt.deliveryReference && <p>Mã phiếu / Người giao: {receipt.deliveryReference}</p>}{receipt.deliveryNote && <p>Ghi chú: {receipt.deliveryNote}</p>}<p>Đối chiếu số lượng và giá từng SKU với chứng từ giao nhận. Nhập sai: dùng điều chỉnh có quyền; nếu đã có xuất/bán/trả hàng sau đó, cần xử lý bằng quy trình điều chỉnh riêng. Phiếu điều chỉnh giữ lịch sử kho.</p></section>
    <ReceiptPhotoGallery receiptId={id} />
    <div className="purchase-metrics">{[["Tổng tiền hàng", receipt.totalAmount], ["Tổng đã trả", receipt.paidAmount], ["Còn nợ", receipt.debtAmount], ...(totalVendorReturned > 0 ? [["Đã xuất trả NCC", String(totalVendorReturned)]] : [])].map(([label, value]) => <div key={label}><span>{label}</span><strong>{money(value)}</strong></div>)}</div>
    {receipt.paymentPolicyAvailable !== false && isOwner && can("inventory.receive") && receipt.status === "RECEIVED" && <><section className="purchase-panel"><Heading title={Number(receipt.debtAmount) > 0 ? "Còn nợ nhà cung cấp" : "Đã thanh toán đủ"} description={`Còn phải trả: ${money(receipt.debtAmount)}`}>{Number(receipt.debtAmount) > 0 && <button className="purchase-primary" onClick={() => setPaying(true)}>Thanh toán</button>}</Heading></section>{paying && <PaymentDialog receiptId={id} onClose={() => setPaying(false)} onSaved={() => { setPaying(false); result.reload(); }} />}</>}
    <section className="purchase-panel"><h3>Hàng đã nhận</h3><div className="purchase-table"><table><thead><tr><th>SKU / Sản phẩm</th><th>Lô / Hạn sử dụng</th><th>Số lượng</th><th>Giá nhận</th><th>Thành tiền</th></tr></thead><tbody>{receipt.purchaseReceiptItems.map((item) => <tr key={item.id}><td><strong>{item.variant.sku}</strong><small>{item.variant.template.name}</small></td><td>{item.lot?.lotNumber || "Không quản lý lô"}<small>{item.lot ? date(item.lot.expirationDate) : ""}</small>{item.lot && <ReturnTermsCell item={item} receiptId={id} editable={receipt.paymentPolicyAvailable !== false && isOwner && can("inventory.receive") && receipt.status === "RECEIVED"} onSaved={result.reload} />}</td><td>{item.receivedQty} {item.variant.template.unitOfMeasure}<PurchaseUnitSummary item={item} baseQty={item.receivedQty} baseUnit={item.variant.template.unitOfMeasure} /></td><td>{money(item.actualCost)}</td><td>{money(item.subtotal)}</td></tr>)}</tbody></table></div></section>
    <section className="purchase-panel"><Heading title={`Lịch sử thanh toán NCC · ${receipt.paymentCount ?? "Chưa rõ số"} lần${receipt.po?.maxPayments ? ` / tối đa ${receipt.po.maxPayments} lần` : ""}`} description={`Đã ghi khoản chi: ${money(history.recordedPaymentAmount)}`} />{!history.historyComplete && <p className="purchase-hint">Có {money(history.untrackedPaidAmount)} đã trả chưa có khoản chi tương ứng trong lịch sử.</p>}<div className="purchase-table"><table><thead><tr><th>Ngày thực trả / Ghi nhận</th><th>Phương thức / Tham chiếu</th><th>Người ghi nhận</th><th>Số tiền chi</th></tr></thead><tbody>{history.items.map((item) => <tr key={item.id}><td>{item.paidAt ? formatDateTimeVi(item.paidAt) : "Chưa lưu ngày thực trả"}<small>Ghi nhận: {formatDateTimeVi(item.createdAt)}</small></td><td>{item.paymentMethod === "CASH" ? "Tiền mặt" : "Chưa lưu phương thức"}<small>{item.paymentReference || "Chưa lưu tham chiếu"}</small></td><td>{item.createdByUser?.fullName || "—"}</td><td>{money(item.amount)}</td></tr>)}</tbody></table>{!history.items.length && <Empty>Chưa có khoản chi NCC.</Empty>}</div></section>
    {vendorReturns.length > 0 && (
      <section className="purchase-panel">
        <Heading title={`Lịch sử xuất trả hàng NCC (${vendorReturns.length})`} description={`Tổng giá trị đã xuất trả: ${formatVnd(totalVendorReturned)}`} />
        <div className="purchase-table">
          <table>
            <thead>
              <tr><th>Mã phiếu trả</th><th>Thời gian</th><th>Người lập</th><th>Mặt hàng xuất trả</th><th>Giá trị trả</th></tr>
            </thead>
            <tbody>
              {vendorReturns.map((vr) => (
                <tr key={vr.id}>
                  <td><strong>{vr.returnCode}</strong></td>
                  <td>{formatDateTimeVi(vr.createdAt)}</td>
                  <td>{vr.createdByUser?.fullName || "—"}</td>
                  <td>{vr.items.map((it) => `${it.productName} (${it.sku}) × ${it.returnQty}${it.lotNumber ? ` · Lô ${it.lotNumber}` : ""}`).join("; ")}</td>
                  <td><strong style={{ color: "#b42318" }}>{formatVnd(vr.totalReturnValue)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    )}
    {receipt.paymentPolicyAvailable !== false && isOwner && can("inventory.receive") && can("inventory.adjust") && receipt.status === "RECEIVED" && <CorrectionForm key={`${id}:${receipt.totalAmount}`} receipt={receipt} onSaved={result.reload} />}
    <section className="purchase-panel"><Heading title="Lịch sử kho của phiếu" description="Số dư sau giao dịch là số liệu lịch sử tại thời điểm ghi nhận." /><div className="purchase-table"><table><thead><tr><th>Ngày</th><th>Loại</th><th>Biến động</th><th>Tồn sau giao dịch</th><th>Giá trị</th></tr></thead><tbody>{receipt.inventoryLedger.map((entry) => <tr key={entry.id}><td>{date(entry.createdAt)}</td><td>{entry.transactionType === "PURCHASE_RECEIPT" ? "Nhận mua" : "Sửa phiếu nhận"}</td><td>{entry.quantityChanged > 0 ? "+" : ""}{entry.quantityChanged}</td><td>{entry.balanceAfter}</td><td>{money(entry.totalCostValue)}</td></tr>)}</tbody></table>{!receipt.inventoryLedger.length && <Empty>Chưa có lịch sử kho.</Empty>}</div></section>
  </>;
}

function CorrectionForm({ receipt, onSaved }: { receipt: ReceiptDetail; onSaved: () => void }) {
  const [editing, setEditing] = useState(false); const [review, setReview] = useState(false); const action = useAction();
  const [lines, setLines] = useState(() => receipt.purchaseReceiptItems.map((item) => ({ id: item.id, qty: String(item.purchaseQty ?? item.receivedQty), price: item.purchasePrice ?? item.actualCost, ...purchaseUnitInput(item) })));
  const change = (index: number, patch: Partial<typeof lines[number]>) => setLines((current) => current.map((line, i) => i === index ? { ...line, ...patch } : line));
  return <section className="purchase-panel"><Heading title="Điều chỉnh phiếu nhận"><button disabled={action.busy} onClick={() => { setEditing((value) => !value); setReview(false); }}> {editing ? "Đóng điều chỉnh" : "Sửa lượng / giá nhận"}</button></Heading>{editing && <><ErrorBox error={action.error} /><PurchaseForm onSubmit={(event) => { event.preventDefault(); void action.run(async () => { lines.forEach(convertPurchaseLine); validateMoney(total(lines), 1_000_000_000_000); if (Number(total(lines)) < Number(receipt.paidAmount)) throw new Error("Tổng sửa không được thấp hơn tiền đã trả."); setReview(true); }); }}><fieldset disabled={action.busy || review}><div className="purchase-table"><table><thead><tr><th>SKU / Lô</th><th>Lượng mua / Quy cách mới</th><th>Giá / đơn vị mua mới (đ)</th></tr></thead><tbody>{lines.map((line, index) => <tr key={line.id}><td>{receipt.purchaseReceiptItems[index].variant.sku}<small>{receipt.purchaseReceiptItems[index].lot?.lotNumber}</small></td><td><input aria-label={`Số lượng dòng ${index + 1}`} required type="number" min="1" max="2147483647" step="1" value={line.qty} onChange={(e) => change(index, { qty: e.target.value })} /><PurchaseUnitFields label={`dòng ${index + 1}`} baseUnit={receipt.purchaseReceiptItems[index].variant.template.unitOfMeasure || "sản phẩm"} value={line} onChange={patch => change(index, patch)} /></td><td><MoneyInput aria-label={`Giá dòng ${index + 1}`} required min="0" max="9999999999.99" value={line.price} onValueChange={(value) => change(index, { price: value })} /></td></tr>)}</tbody></table></div><button type="submit">Xem trước điều chỉnh</button></fieldset></PurchaseForm>{review && <div className="purchase-confirm"><p>Tổng tiền sau điều chỉnh: <strong>{money(total(lines))}</strong>. Thao tác sẽ cập nhật tồn kho, giá vốn, đơn đặt mua và công nợ.</p><div className="purchase-actions"><button disabled={action.busy} onClick={() => setReview(false)}>Quay lại</button><button className="purchase-primary" disabled={action.busy} onClick={() => void action.run(async () => { await purchasesApi.correct(receipt, lines.map((line, index) => { const { baseQty, basePrice, ...units } = convertPurchaseLine(line); return { id: line.id, receivedQty: baseQty, actualCost: basePrice, ...units, expectedReceivedQty: receipt.purchaseReceiptItems[index].receivedQty, expectedActualCost: receipt.purchaseReceiptItems[index].actualCost }; })); onSaved(); })}>{action.busy ? "Đang lưu…" : "Xác nhận điều chỉnh"}</button></div></div>}</>}</section>;
}

/** The near-expiry return terms a lot line was received on, and changing them when they were agreed later. */
function ReturnTermsCell({ item, receiptId, editable, onSaved }: { item: ReceiptItem; receiptId: string; editable: boolean; onSaved: () => void }) {
  const [editing, setEditing] = useState(false);
  const [choice, setChoice] = useState(() => choiceOf(item));
  const action = useAction();
  if (!editing) {
    return <small>{returnTermsText(item)}{editable && <> · <button type="button" className="purchase-link-button" onClick={() => { setChoice(choiceOf(item)); setEditing(true); }}>Sửa</button></>}</small>;
  }
  return <PurchaseForm className="purchase-return-terms" onSubmit={(event) => { event.preventDefault(); void action.run(async () => {
    await purchasesApi.updateReturnTerms(receiptId, item.id, termsOf(choice)!);
    setEditing(false); onSaved();
  }); }}><fieldset disabled={action.busy}>
    <ErrorBox error={action.error} />
    <ReturnTermsFields value={choice} onChange={setChoice} />
    <div className="purchase-actions"><button type="button" onClick={() => setEditing(false)}>Hủy</button><button className="purchase-primary">{action.busy ? "Đang lưu…" : "Lưu"}</button></div>
  </fieldset></PurchaseForm>;
}
