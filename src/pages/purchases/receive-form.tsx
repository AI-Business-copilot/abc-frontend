import { policyDescription } from "./payment-policy";
import { ReceiptPhotoPicker, receiptPhotoManifest } from "./receipt-photos";
import { usePermissions } from "@/hooks/use-permissions";
import { MoneyInput } from "./money-input";
import { PurchaseForm } from "./purchase-form";
import { PurchaseDialog } from "./purchase-dialog";
import { useEffect, useId, useState, type FormEvent } from "react";
import { purchasesApi, type Draft, type Order } from "@/api/purchases";
import { code, ErrorBox, Field, money, total, useAction, useLoad, validateMoney, purchaseTimeInput, purchaseTimeIso } from "./shared";
import { buildReceiptPayload, purchaseUnitInput, receiptDebt, receiptLineLimits, type CountLine } from "./purchase-input";
import { AddExtraUnits, ExtraUnitFields, PurchaseGroupFields, PurchaseUnitFields } from "./purchase-units";
import { purchaseDefault } from "./supplier-purchase-defaults";
import { CATALOG_CHOICE, returnTermsText, ReturnTermsFields } from "./return-terms";
import { minOrderWarning, policyFor, policyText } from "./return-policy-model";

export function ShiftPanel() {
  const shift = useLoad(purchasesApi.shift, []); const action = useAction(); const [opening, setOpening] = useState("0");
  return <div className="purchase-shift"><div><strong>Ca thanh toán</strong><p>{shift.loading ? "Đang kiểm tra ca…" : shift.data ? "Ca của bạn đang mở · Có thể ghi khoản chi NCC." : "Chưa có ca mở. Mở ca trước khi ghi khoản thanh toán lớn hơn 0."}</p></div><ErrorBox error={shift.error || action.error} />
    {!shift.loading && !shift.data && <PurchaseForm onSubmit={(event) => { event.preventDefault(); void action.run(async () => { await purchasesApi.openShift(validateMoney(opening)); shift.reload(); }); }}><fieldset disabled={action.busy}><Field label="Tiền đầu ca (đ)"><MoneyInput required min="0" max="9999999999.99" value={opening} onValueChange={(value) => setOpening(value)} /></Field><button type="submit">{action.busy ? "Đang mở…" : "Mở / lấy ca hiện có"}</button></fieldset></PurchaseForm>}
    <button type="button" disabled={shift.loading || action.busy} onClick={shift.reload}>Kiểm tra lại ca</button>
  </div>;
}

export function ReceiveForm({ order, onClose, onSaved }: { order: Order; onClose: () => void; onSaved: (id: string) => void }) {
  const { isOwner } = usePermissions();
  const action = useAction();
  const formId = useId();
  const [receiptCode] = useState(() => code("PR"));
  const [receivedAt, setReceivedAt] = useState(purchaseTimeInput);
  const [deliveryReference, setDeliveryReference] = useState("");
  const [deliveryNote, setDeliveryNote] = useState("");
  const [photos, setPhotos] = useState<File[]>([]);
  const [paid, setPaid] = useState("0");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [now, setNow] = useState(Date.now());
  const newLine = (item: Order["purchaseOrderItems"][number]): CountLine => ({ key: crypto.randomUUID(), poItemId: item.id, qty: "0", price: item.purchasePrice ?? item.unitPrice, lot: "", expiration: "", manufacturing: "", ...purchaseUnitInput(item), extraQty: item.extraQty ? "0" : undefined, extraPrice: item.extraQty ? item.extraPrice ?? item.unitPrice : undefined });
  const remainingItems = order.purchaseOrderItems.filter(item => item.remainingQty > 0);
  const policies = useLoad(() => order.purchaseOrderItems.some(item => item.variant.template.hasLotTracking) ? purchasesApi.returnPolicies(order.supplierId) : Promise.resolve(null), [order.supplierId]);
  const [lines, setLines] = useState<CountLine[]>(() => remainingItems.map(newLine));
  useEffect(() => { if (!draft) return; const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, [draft]);
  const expired = draft ? now >= new Date(draft.expiresAt).getTime() : false;
  const sum = total(lines);
  const mustPayNow = order.paymentPolicy === "FULL_ON_RECEIPT";
  const effectivePaid = !isOwner ? "0" : mustPayNow ? sum : paid;
  const hasQuantity = (line: CountLine) => Number(line.qty) > 0 || Number(line.extraQty) > 0;
  const change = (key: string, patch: Partial<CountLine>) => setLines(current => current.map(line => line.key === key ? { ...line, ...patch } : line));
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void action.run(async () => {
      const body = { ...buildReceiptPayload(order, receiptCode, effectivePaid, lines), receivedAt: purchaseTimeIso(receivedAt), deliveryReference: deliveryReference.trim() || null, deliveryNote: deliveryNote.trim() || null, photoManifest: await receiptPhotoManifest(photos) };
      if (!body.deliveryReference && !photos.length) throw new Error("Đính kèm ảnh giao nhận hoặc nhập mã phiếu giao hàng / người giao.");
      const preview = await purchasesApi.preview(order.id, body);
      setNow(Date.now()); setDraft(preview);
    });
  };
  if (mustPayNow && !isOwner) return <PurchaseDialog title="Đơn yêu cầu trả đủ khi nhận" onClose={onClose}><p className="purchase-approval-waiting">Chủ cửa hàng cần đối chiếu, nhận hàng và xác nhận đủ khoản chi trong cùng phiếu. Nhân viên không thể nhận đợt này với khoản trả bằng 0.</p></PurchaseDialog>;
  const footer = <div className="purchase-receive-footer">
    <div className="purchase-editor-total"><span>Tiền hàng thực nhận</span><strong>{money(draft?.totalAmount ?? sum)}</strong><small>Còn nợ: {money(draft?.debtAmount ?? receiptDebt(sum, effectivePaid))}</small></div>
    <div className="purchase-actions">{draft ? <><button type="button" disabled={action.busy} onClick={() => setDraft(null)}>Quay lại kiểm đếm</button><button type="button" disabled={action.busy || expired} className="purchase-primary" onClick={() => void action.run(async () => { const saved = photos.length ? await purchasesApi.confirm(order.id, draft.draftToken, photos) : await purchasesApi.confirm(order.id, draft.draftToken); onSaved(saved.id); })}>{action.busy ? "Đang ghi nhận…" : isOwner ? "Xác nhận nhập kho & thanh toán" : "Xác nhận nhập kho"}</button></> : <><button type="button" disabled={action.busy} onClick={onClose}>Hủy</button><button className="purchase-primary" form={formId} type="submit" disabled={action.busy || !lines.some(hasQuantity)}>{action.busy ? "Đang kiểm tra…" : "Tiếp tục: kiểm tra phiếu nhận"}</button></>}</div>
  </div>;
  return <PurchaseDialog className="purchase-receive-dialog" title="Kiểm đếm & nhận hàng" description={`${order.poCode} · ${order.supplier.name}`} busy={action.busy} onClose={onClose} footer={footer}>
    <section className="purchase-panel purchase-editor-panel purchase-receive-panel">
      <ErrorBox error={action.error} />{order.paymentPolicy && !mustPayNow && <p className="purchase-approval-terms">{policyDescription(order.paymentPolicy, order.maxPayments)}</p>}{action.error && <p className="purchase-hint">Nếu mất kết nối lúc xác nhận, tra cứu mã phiếu {receiptCode} trong danh sách phiếu nhận trước khi thử lại.</p>}
      {!draft && Number(effectivePaid) > 0 && <ShiftPanel />}
      <PurchaseForm id={formId} hidden={!!draft} className="purchase-receive-form" onSubmit={submit} validateControl={control => {
        const row = control.closest<HTMLElement>("[data-receive-line]");
        if (!row || control.hasAttribute("data-purchase-quantity")) return true;
        const line = lines.find(line => line.key === row.dataset.receiveLine);
        return !!line && hasQuantity(line);
      }}><fieldset disabled={action.busy || !!draft}>
        {isOwner && !mustPayNow && <div className="purchase-grid purchase-receive-document"><Field label="Trả ngay NCC (đ)"><MoneyInput aria-label="Trả ngay NCC (đ)" aria-describedby={`${formId}-payment-hint`} required min="0" max={sum} value={effectivePaid} onValueChange={setPaid} /><small id={`${formId}-payment-hint`}>Ghi nhận tiền mặt đã trả từ ca hiện tại. Để 0 nếu trả sau.</small></Field></div>}
        <div className="purchase-grid"><Field label="Thời điểm thực nhận (giờ Việt Nam) *"><input required type="datetime-local" max={purchaseTimeInput()} value={receivedAt} onChange={event => setReceivedAt(event.target.value)} /></Field><Field label="Mã phiếu giao hàng / Người giao"><input maxLength={255} value={deliveryReference} onChange={event => setDeliveryReference(event.target.value)} placeholder="Tùy chọn khi đã đính kèm ảnh" /></Field><Field label="Ghi chú giao thiếu / sai lệch"><textarea maxLength={1000} value={deliveryNote} onChange={event => setDeliveryNote(event.target.value)} /></Field></div>
        <ReceiptPhotoPicker files={photos} onChange={setPhotos} />
        <div className="purchase-counts">{lines.map((line, index) => {
          const item = order.purchaseOrderItems.find(item => item.id === line.poItemId)!;
          const baseUnit = item.variant.template.unitOfMeasure || "sản phẩm";
          const unit = line.unitsPerPurchase === undefined ? baseUnit : line.purchaseUnit || "thùng/lô";
          const label = `${item.variant.sku} ${index + 1}`;
          const multiple = lines.filter(row => row.poItemId === line.poItemId).length > 1;
          const limits = receiptLineLimits(item.remainingQty, lines, line);
          return <article className="purchase-count purchase-receive-line" data-receive-line={line.key} key={line.key} aria-label={`Dòng nhận ${label}`}>
            <div className="purchase-receive-line-heading"><div><strong>{item.variant.sku} · {item.variant.template.name}</strong><p>Còn thiếu: {item.remainingQty} {baseUnit}{multiple ? ` · Dòng này còn nhận tối đa ${limits.availableQty} ${baseUnit}` : ""}</p></div><button type="button" aria-label={`Bỏ dòng ${label}`} onClick={() => setLines(current => current.filter(row => row.key !== line.key))}>Bỏ dòng</button></div>
            <PurchaseUnitFields expanded receiving defaultPurchase={purchaseDefault(item)} loosePrice={item.unitPrice} looseQty="0" defaultQty="0" label={`${item.variant.sku} dòng ${index + 1}`} baseUnit={baseUnit} value={line} onChange={patch => change(line.key, patch)} />
            <div className="purchase-grid purchase-receive-quantity"><Field label={`Số lượng thực nhận (${unit})`}><input required data-purchase-quantity aria-label={`Thực nhận ${item.variant.sku}${multiple ? ` dòng ${index + 1}` : ""}`} type="number" min="0" max={limits.maxQty} step="1" value={line.qty} onChange={event => change(line.key, { qty: event.target.value })} /><small>Tối đa {limits.maxQty} {unit} trong dòng này.</small><AddExtraUnits label={label} value={line} basePrice={item.extraPrice ?? item.unitPrice} onChange={patch => change(line.key, patch)} /></Field><Field label={`Giá nhận / ${unit} (đ)`}><MoneyInput readOnly={!isOwner} required={hasQuantity(line)} min="0" max="9999999999.99" value={line.price} onValueChange={price => change(line.key, { price })} /></Field></div>
            <ExtraUnitFields label={label} maxQty={limits.maxExtraQty} baseUnit={baseUnit} value={line} onChange={patch => change(line.key, patch)} />
            {item.variant.template.hasLotTracking && <div className="purchase-grid purchase-receive-lot"><Field label="Mã lô sản xuất"><input required={hasQuantity(line)} maxLength={100} value={line.lot} onChange={event => change(line.key, { lot: event.target.value })} /></Field><Field label="Hạn sử dụng"><input required={hasQuantity(line)} type="date" value={line.expiration} onChange={event => change(line.key, { expiration: event.target.value })} /></Field><Field label="Ngày sản xuất"><input type="date" max={line.expiration || undefined} value={line.manufacturing} onChange={event => change(line.key, { manufacturing: event.target.value })} /></Field><ReturnTermsFields catalog value={line.returns ?? CATALOG_CHOICE} onChange={returns => change(line.key, { returns })} />{(line.returns ?? CATALOG_CHOICE).mode === "CATALOG" && (() => { const policy = policyFor(policies.data?.policies ?? [], item.variantId); const short = minOrderWarning(policy, item.orderedQty); return <p className={`purchase-hint purchase-return-applied${short ? " is-warning" : ""}`}>{policies.loading ? "Đang tải chính sách đổi trả của NCC…" : policies.error ? "Không tải được chính sách đổi trả; hệ thống vẫn áp dụng chính sách hiện hành khi lưu." : !policy ? "NCC chưa khai chính sách đổi trả cho SKU này: lô sẽ không được trả và phải cách ly khi đến mốc xử lý." : short ? `Đơn đặt ${item.orderedQty} — chưa đạt điều kiện: ${short} Lô này sẽ được ghi là không trả được.` : `Sẽ áp dụng: ${policyText(policy)}.`}</p>; })()}</div>}
            <div className="purchase-receive-line-total"><span>Thực nhận: {limits.baseQty} {baseUnit}</span><strong>{money(total([line]))}</strong></div>
            <PurchaseGroupFields label={`${item.variant.sku} dòng ${index + 1}`} value={line} onChange={patch => change(line.key, patch)} />
          </article>;
        })}</div>
        <div className="purchase-actions purchase-receive-add-lines">{remainingItems.map(item => <button type="button" key={item.id} onClick={() => setLines(current => [...current, newLine(item)])}>+ Dòng {item.variant.sku}</button>)}</div>
        <p className="purchase-hint">Đổi trả cận date của hàng theo lô tự áp dụng theo chính sách đổi trả của NCC (kể cả điều kiện số lượng đặt tối thiểu); chỉ đổi khi lần nhập này có thỏa thuận khác. Nhận chỉ hàng lẻ: để số thùng bằng 0, bấm Thêm hàng lẻ. Thêm dòng cho cùng SKU khi mã lô hoặc hạn dùng khác nhau. Tổng thùng và hàng lẻ của các dòng không được vượt số còn thiếu.</p>
      </fieldset></PurchaseForm>
      {draft && <div className="purchase-confirm purchase-receive-review"><h3>Xác nhận phiếu {draft.receipt.receiptCode}</h3><p>{draft.receipt.deliveryReference && <>Mã phiếu / Người giao: {draft.receipt.deliveryReference} · </>}Thực nhận: {receivedAt.replace("T", " ")} (giờ Việt Nam)</p><p>{draft.receipt.deliveryNote}</p><p>{draft.receipt.items.length} dòng · Tiền hàng {money(draft.totalAmount)} · Trả ngay {money(draft.receipt.paidAmount)} · Còn nợ {money(draft.debtAmount)}</p>{!!photos.length && <ReceiptPhotoPicker files={photos} onChange={setPhotos} review />}<ul>{draft.receipt.items.map((line, index) => { const item = order.purchaseOrderItems.find(item => item.id === line.poItemId)!; return <li key={index}>{item.variant.sku}: {line.purchaseQty != null ? `${line.purchaseQty} ${line.purchaseUnit} × ${line.unitsPerPurchase} → ` : ""}{line.receivedQty} {item.variant.template.unitOfMeasure}{line.lotNumber ? ` · Lô ${line.lotNumber} · ${returnTermsText(line)}` : ""}</li>; })}</ul><p role="status">{expired ? "Bản kiểm đếm đã hết hạn. Quay lại để kiểm tra lại." : `Còn ${Math.ceil((new Date(draft.expiresAt).getTime() - now) / 60000)} phút để xác nhận.`}</p></div>}
    </section>
  </PurchaseDialog>;
}
