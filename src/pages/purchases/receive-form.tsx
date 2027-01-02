import { orderReceiving } from "./receiving-policy";
import { policyDescription, assertSupplierPaymentMinimum, supplierPaymentMinimum } from "./payment-policy";
import { ReceiptPhotoPicker, receiptPhotoManifest } from "./receipt-photos";
import { ReceiptSellingPriceReview } from "./receipt-selling-price-review";
import type { PriceChoice } from "@/api/selling-price-policy";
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
  const { isOwner, can } = usePermissions(); const finance = can("finance.read");
  const action = useAction();
  const formId = useId();
  const receiptProgress = orderReceiving(order);
  const receiptLimitReached = receiptProgress.limitReached;
  const [receiptCode] = useState(() => code("PR"));
  const [receivedAt, setReceivedAt] = useState(purchaseTimeInput);
  const [deliveryNote, setDeliveryNote] = useState("");
  const [showDeliveryNote, setShowDeliveryNote] = useState(false);
  const [photos, setPhotos] = useState<File[]>([]);
  const [initialMethod, setInitialMethod] = useState<"CASH" | "CASH_EXTERNAL" | "BANK_TRANSFER">("CASH"); const [bankSource, setBankSource] = useState(""); const [proofIndexes, setProofIndexes] = useState<number[]>([]);
  const [paymentReference, setPaymentReference] = useState("");
  const [paid, setPaid] = useState("0");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [priceChoices, setPriceChoices] = useState<PriceChoice[]>([]);
  const [now, setNow] = useState(Date.now());
  const newLine = (item: Order["purchaseOrderItems"][number]): CountLine => ({ key: crypto.randomUUID(), poItemId: item.id, qty: "0", price: item.purchasePrice ?? item.unitPrice, lot: "", expiration: "", manufacturing: "", ...purchaseUnitInput(item), extraQty: item.extraQty ? "0" : undefined, extraPrice: item.extraQty ? item.extraPrice ?? item.unitPrice : undefined });
  const remainingItems = order.purchaseOrderItems.filter(item => item.remainingQty > 0);
  const policies = useLoad(() => order.purchaseOrderItems.some(item => item.variant.template.hasLotTracking) ? purchasesApi.returnPolicies(order.supplierId) : Promise.resolve(null), [order.supplierId]);
  const [lines, setLines] = useState<CountLine[]>(() => remainingItems.map(newLine));
  useEffect(() => { if (!draft) return; const timer = window.setInterval(() => setNow(Date.now()), 1000); return () => window.clearInterval(timer); }, [draft]);
  const expired = draft ? now >= new Date(draft.expiresAt).getTime() : false;
  const sum = total(lines);
  const effectivePaid = isOwner ? paid : "0";
  const hasQuantity = (line: CountLine) => Number(line.qty) > 0 || Number(line.extraQty) > 0;
  const change = (key: string, patch: Partial<CountLine>) => setLines(current => current.map(line => line.key === key ? { ...line, ...patch } : line));
  const submit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void action.run(async () => {
      if (receiptLimitReached) throw new Error("Đơn đã hết số đợt nhận. Chủ cửa hàng cần cho nhận thêm đợt hoặc đóng phần giao thiếu.");
      const payload = buildReceiptPayload(order, receiptCode, effectivePaid, lines);
      if (order.paymentPolicy) assertSupplierPaymentMinimum(effectivePaid, sum);
      if (!photos.length) throw new Error("Đính kèm ít nhất 1 ảnh giao nhận trước khi tiếp tục.");
      if (Number(effectivePaid) > 0 && !proofIndexes.length) throw new Error("Chọn ít nhất 1 ảnh làm minh chứng khoản trả trong bộ ảnh giao nhận.");
      const manifest = await receiptPhotoManifest(photos);
      const body = { ...payload, receivedAt: purchaseTimeIso(receivedAt), deliveryReference: null, deliveryNote: deliveryNote.trim() || null, photoManifest: manifest, ...(Number(effectivePaid) > 0 ? { initialPayment: { paymentMethod: initialMethod === "BANK_TRANSFER" ? "BANK_TRANSFER" as const : "CASH" as const, ...(initialMethod !== "BANK_TRANSFER" ? { cashSource: initialMethod === "CASH_EXTERNAL" ? "OUTSIDE_SHIFT" as const : "SHIFT" as const } : {}), bankSource: bankSource.trim() || undefined, evidencePhotoHashes: manifest.filter((_, index) => proofIndexes.includes(index)).map(p => p.sha256), paidAt: purchaseTimeIso(receivedAt), ...(initialMethod === "BANK_TRANSFER" ? { paymentReference: paymentReference.trim() } : {}) } } : {}) };
      const preview = await purchasesApi.preview(order.id, body);
      setNow(Date.now()); setPriceChoices([]); setDraft(preview);
    });
  };
  const footer = <div className="purchase-receive-footer">
    <div className="purchase-editor-total"><span>Tiền hàng thực nhận</span><strong>{money(draft?.totalAmount ?? sum)}</strong>{finance && <><small>Trả ngay: {money(draft?.receipt.paidAmount ?? effectivePaid)}</small><small>Còn nợ: {money(draft?.debtAmount ?? receiptDebt(sum, effectivePaid))}</small></>}</div>
    <div className="purchase-actions">{draft ? <><button type="button" disabled={action.busy} onClick={() => setDraft(null)}>Quay lại kiểm đếm</button><button type="button" disabled={action.busy || expired || receiptLimitReached} className="purchase-primary" onClick={() => void action.run(async () => { if (receiptLimitReached) throw new Error("Đơn đã hết số đợt nhận. Tải lại đơn để xem quyết định của chủ cửa hàng."); const saved = await purchasesApi.confirm(order.id, draft.draftToken, photos, priceChoices); onSaved(saved.id); })}>{action.busy ? "Đang ghi nhận…" : isOwner ? "Xác nhận nhập kho & thanh toán" : "Xác nhận nhập kho"}</button></> : <><button type="button" disabled={action.busy} onClick={onClose}>Hủy</button><button className="purchase-primary" form={formId} type="submit" disabled={action.busy || !lines.some(hasQuantity) || receiptLimitReached}>{action.busy ? "Đang kiểm tra…" : "Tiếp tục: kiểm tra phiếu nhận"}</button></>}</div>
  </div>;
  return <PurchaseDialog className="purchase-receive-dialog" title="Kiểm đếm & nhận hàng" description={`${order.poCode} · ${order.supplier.name}`} busy={action.busy} onClose={onClose} footer={footer}>
    <section className="purchase-panel purchase-editor-panel purchase-receive-panel">
      <ErrorBox error={action.error || (receiptLimitReached ? "Đã hết số đợt nhận cho đơn này. Chủ cửa hàng cần cho nhận thêm hoặc đóng phần giao thiếu." : "")} />
      {!receiptLimitReached && <p className="purchase-receiving-round">Đợt nhận thứ {receiptProgress.receiptCount + 1}{receiptProgress.maxReceipts == null ? " · Không giới hạn số đợt" : ` / ${receiptProgress.maxReceipts} đợt được phép`}.</p>}
      {!receiptLimitReached && receiptProgress.remainingReceipts === 1 && <p className="purchase-receiving-last" role="status">Đây là đợt nhận cuối theo kế hoạch. Nếu vẫn còn thiếu hàng sau đợt này, chủ cửa hàng cần cho nhận thêm đợt hoặc đóng phần giao thiếu.</p>}
      {finance && order.paymentPolicy && <p className="purchase-approval-terms">{policyDescription(order.paymentPolicy, order.maxPayments)}</p>}{action.error && <p className="purchase-hint">Nếu mất kết nối lúc xác nhận, tra cứu mã phiếu {receiptCode} trong danh sách phiếu nhận trước khi thử lại.</p>}
      {!draft && Number(effectivePaid) > 0 && initialMethod === "CASH" && <ShiftPanel />}
      {!draft && initialMethod === "CASH_EXTERNAL" && <p className="purchase-hint">Ghi nhận tiền mặt đã trả từ nguồn có sẵn ngoài ca. Khoản này không trừ tiền trong ca.</p>}
      <PurchaseForm id={formId} hidden={!!draft} className="purchase-receive-form" onSubmit={submit} validateControl={control => {
        const row = control.closest<HTMLElement>("[data-receive-line]");
        if (!row || control.hasAttribute("data-purchase-quantity")) return true;
        const line = lines.find(line => line.key === row.dataset.receiveLine);
        return !!line && hasQuantity(line);
      }}><fieldset disabled={action.busy || !!draft || receiptLimitReached}>
        {isOwner && <div className="purchase-grid purchase-receive-document"><Field label="Trả ngay NCC (đ)"><MoneyInput aria-label="Trả ngay NCC (đ)" aria-describedby={`${formId}-payment-hint`} required min="0" max={sum} value={effectivePaid} onValueChange={setPaid} /><small id={`${formId}-payment-hint`}>{order.paymentPolicy ? `Để 0 nếu trả sau. ${Number(sum) <= 100000 ? "Nếu trả ngay, trả hết tiền hàng." : `Từ ${money(supplierPaymentMinimum(sum))}/lần hoặc trả hết nợ.`}` : "Nhập số tiền đã trả theo phương thức đã chọn. Để 0 nếu trả sau. Khoản trả được lưu kèm người ghi nhận theo tài khoản đăng nhập."}</small></Field></div>}
        <div className="purchase-grid">{isOwner && <Field label="Phương thức trả ngay"><select value={initialMethod} onChange={e => setInitialMethod(e.target.value as typeof initialMethod)}><option value="CASH">Tiền mặt từ ca</option><option value="CASH_EXTERNAL">Tiền mặt có sẵn ngoài ca</option><option value="BANK_TRANSFER">Chuyển khoản đã thực hiện</option></select></Field>}{Number(effectivePaid) > 0 && initialMethod === "BANK_TRANSFER" && <><Field label="Mã giao dịch chuyển khoản *"><input required maxLength={255} value={paymentReference} onChange={e => setPaymentReference(e.target.value)} /></Field><Field label="Tài khoản nguồn trả ngay *"><input required maxLength={255} value={bankSource} onChange={e => setBankSource(e.target.value)} /></Field></>}<Field label={Number(effectivePaid) > 0 ? "Ngày giờ nhận hàng / trả ngay (giờ Việt Nam) *" : "Ngày giờ nhận hàng (giờ Việt Nam) *"}><input required type="datetime-local" max={purchaseTimeInput()} value={receivedAt} onChange={event => setReceivedAt(event.target.value)} /></Field></div>
        <ReceiptPhotoPicker files={photos} onChange={next => { setPhotos(next); setProofIndexes([]); }} extraActions={<button type="button" aria-expanded={showDeliveryNote} aria-controls={`${formId}-delivery-note`} onClick={() => setShowDeliveryNote(value => !value)}>{showDeliveryNote ? "Ẩn ghi chú" : "Thêm ghi chú giao thiếu / sai lệch"}</button>}>{showDeliveryNote && <Field label="Ghi chú giao thiếu / sai lệch"><textarea id={`${formId}-delivery-note`} autoFocus maxLength={1000} value={deliveryNote} onChange={event => setDeliveryNote(event.target.value)} /></Field>}</ReceiptPhotoPicker>{Number(effectivePaid) > 0 && !!photos.length && <div className="purchase-confirm"><strong>Chọn ảnh làm minh chứng khoản trả (tối đa 5)</strong>{photos.map((_, index) => <label className="purchase-review-check" key={index}><input type="checkbox" checked={proofIndexes.includes(index)} onChange={e => setProofIndexes(current => e.target.checked ? [...current, index] : current.filter(i => i !== index))} /><span>Ảnh {index + 1} · Minh chứng trả tiền</span></label>)}<p>Chỉ chọn ảnh biên nhận/chuyển khoản của lần trả này. Ảnh giao hàng không tự chứng minh đã trả tiền.</p></div>}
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
      {draft && <div className="purchase-confirm purchase-receive-review"><h3>Xác nhận phiếu {draft.receipt.receiptCode}</h3><p>Thực nhận: {receivedAt.replace("T", " ")} (giờ Việt Nam)</p><p>{draft.receipt.deliveryNote}</p>{draft.receipt.initialPayment && <p>{draft.receipt.initialPayment.paymentMethod === "BANK_TRANSFER" ? "Chuyển khoản" : draft.receipt.initialPayment.cashSource === "OUTSIDE_SHIFT" ? "Tiền mặt có sẵn ngoài ca" : "Tiền mặt từ ca"} trả NCC {order.supplier.name} · Căn cứ: {draft.receipt.initialPayment.paymentReference || "Ảnh minh chứng đã chọn"}</p>}<p>{draft.receipt.items.length} dòng · Tiền hàng {money(draft.totalAmount)}{finance && <> · Trả ngay {money(draft.receipt.paidAmount)} · Còn nợ {money(draft.debtAmount)}</>}</p>{!!photos.length && <ReceiptPhotoPicker files={photos} onChange={setPhotos} review />}<ul>{draft.receipt.items.map((line, index) => { const item = order.purchaseOrderItems.find(item => item.id === line.poItemId)!; return <li key={index}>{item.variant.sku}: {line.purchaseQty != null ? `${line.purchaseQty} ${line.purchaseUnit} × ${line.unitsPerPurchase} → ` : ""}{line.receivedQty} {item.variant.template.unitOfMeasure}{line.lotNumber ? ` · Lô ${line.lotNumber} · ${returnTermsText(line)}` : ""}</li>; })}</ul><p role="status">{expired ? "Bản kiểm đếm đã hết hạn. Quay lại để kiểm tra lại." : `Còn ${Math.ceil((new Date(draft.expiresAt).getTime() - now) / 60000)} phút để xác nhận.`}</p></div>}
      {draft && finance && <ReceiptSellingPriceReview proposals={draft.receipt.sellingPriceSnapshot ?? []} choices={priceChoices} onChange={setPriceChoices} isOwner={isOwner} disabled={action.busy || expired} />}
    </section>
  </PurchaseDialog>;
}
