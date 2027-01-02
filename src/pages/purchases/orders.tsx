import { ReceivingLimitPanel, orderReceiving } from "./receiving-policy";
import { ReorderDialog, ReorderNotice, ReorderLineContext, emptyReorderAcknowledgements, type ReorderAcknowledgements } from "./reorder-dialog";
import { OrderConfirmation, OrderEvidence } from "./order-confirmation";
import { formatDateTimeVi } from "@/lib/format";
import { ReceiptVoucherButton, ReceiptVoucherDialog } from "./receipt-voucher-dialog";
import { toast } from "react-toastify";
import { MoneyInput } from "./money-input";
import { PurchaseForm } from "./purchase-form";
import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import { ArrowLeft, Check, Eye, Package, Plus, Search, Trash2, X } from "lucide-react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { purchasesApi, type Order, type OrderPayload, type Query, type SupplierProduct, type Supplier, type ReorderPreview } from "@/api/purchases";
import { usePermissions } from "@/hooks/use-permissions";
import { validateDeliveryDate, convertPurchaseLine, purchaseUnitInput, type PurchaseUnitInput } from "./purchase-input";
import { AddExtraUnits, ExtraUnitFields, PurchaseGroupFields, PurchaseUnitFields, PurchaseUnitSummary } from "./purchase-units";
import { minimumPurchaseQty, purchaseDefault, supplierOrderLine, type PurchaseDefault } from "./supplier-purchase-defaults";
import { ReceiveForm } from "./receive-form";
import { minOrderWarning, policyFor } from "./return-policy-model";
import { PaymentDialog } from "./payment-dialog";
import { PurchaseDialog } from "./purchase-dialog";
import { createdOrdersNotice, parseCreatedIds } from "./created-orders";
import { Back, code, date, Empty, ErrorBox, Field, Heading, money, Pager, Status, statuses, today, total, useAction, useLoad, validateMoney } from "./shared";

export function ListFilters({ kind, onChange, initialSearch = "" }: { kind: "orders" | "receipts"; onChange: (query: Query) => void; initialSearch?: string }) {
  const [search, setSearch] = useState(initialSearch); const [status, setStatus] = useState(""); const [from, setFrom] = useState(""); const [to, setTo] = useState("");
  return <form className="purchase-filters" onSubmit={(event) => { event.preventDefault(); onChange({ search, status, from, to }); }}>
    <Field label="Tìm kiếm"><input maxLength={255} value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Mã chứng từ, nhà cung cấp, SKU" /></Field>
    <Field label="Trạng thái"><select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Tất cả trạng thái</option>{(kind === "orders" ? ["DRAFT", "ORDERED", "PARTIALLY_RECEIVED", "COMPLETED", "CLOSED_SHORT", "CANCELLED"] : ["RECEIVED", "CANCELLED"]).map((s) => <option key={s} value={s}>{statuses[s]}</option>)}</select></Field>
    <Field label="Từ ngày"><input aria-label="Từ ngày" type="date" value={from} max={to || undefined} onChange={(e) => setFrom(e.target.value)} /></Field><Field label="Đến ngày"><input aria-label="Đến ngày" type="date" value={to} min={from || undefined} onChange={(e) => setTo(e.target.value)} /></Field><button type="submit">Lọc dữ liệu</button>
  </form>;
}

export function OrderList({ initialCreate = false }: { initialCreate?: boolean }) {
  const [params] = useSearchParams(); const initialSearch = params.get("search") || "";
  const { can } = usePermissions(); const finance = can("finance.read"); const [query, setQuery] = useState<Query>({ search: initialSearch }); const [page, setPage] = useState(1);
  const result = useLoad(() => purchasesApi.orderSummaries({ ...query, page }), [query, page]);
  // Orders the system just created (from the replenishment page) are marked, so it is clear they exist.
  const [highlight, setHighlight] = useState(() => parseCreatedIds(params.get("created")));
  const highlightKey = highlight.join(",");
  const created = useLoad(() => (highlight.length ? purchasesApi.orderSummaries({ ids: highlightKey, pageSize: highlight.length }) : Promise.resolve(null)), [highlightKey]);
  const navigate = useNavigate();
  const [creating, setCreating] = useState(initialCreate);
  const [reordering, setReordering] = useState(false);
  const [reorder, setReorder] = useState<ReorderPreview>();
  const scrolled = useRef(false);
  const closeCreate = () => { setCreating(false); setReorder(undefined); if (initialCreate) navigate(`/purchases${params.size ? `?${params}` : ""}`, { replace: true }); };
  const marked = new Set(highlight);
  // A new order normally sits first; if the page or the filters would hide it, it is still shown on top.
  const onPage = new Set(result.data?.items.map((order) => order.id));
  const orders = [...(created.data?.items.filter((order) => !onPage.has(order.id)) ?? []), ...(result.data?.items ?? [])];
  const shownMarked = orders.filter((order) => marked.has(order.id));

  useEffect(() => {
    if (scrolled.current || result.loading || created.loading || !shownMarked.length) return;
    const row = document.getElementById(`po-row-${shownMarked[0].id}`);
    if (!row) return;
    scrolled.current = true;
    row.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [result.loading, created.loading, shownMarked]);

  const clearHighlight = () => setHighlight([]);
  return <><Heading title="Đơn đặt mua hàng" description={finance ? "Theo dõi mua hàng từ nhà cung cấp. Tồn kho và công nợ được ghi nhận khi nhận hàng." : "Lập đề nghị mua, chờ chủ cửa hàng duyệt và nhận hàng từ nhà cung cấp."}>{can("inventory.receive") && <><button className="purchase-primary" onClick={() => { setReorder(undefined); setCreating(true); }}>+ Tạo đơn đặt mua</button>{finance && <button type="button" onClick={() => setReordering(true)}>Đặt lại từ đơn cũ</button>}</>}<button onClick={result.reload}>Tải lại</button></Heading>{creating && can("inventory.receive") && <Editor popup initial={reorder ? reorderInitial(reorder) : undefined} onClose={closeCreate} onSaved={(id) => { setCreating(false); setReorder(undefined); navigate(`/purchases/${id}`); }} />}
    {reordering && finance && can("inventory.receive") && <ReorderDialog onClose={() => setReordering(false)} onSelect={preview => { setReordering(false); setReorder(preview); setCreating(true); }} />}
    {shownMarked.length > 0 && <div className="purchase-success purchase-created" role="status"><span>{createdOrdersNotice(shownMarked.length)}</span><button type="button" onClick={clearHighlight}>Đã hiểu</button></div>}
    <ListFilters kind="orders" initialSearch={initialSearch} onChange={(value) => { clearHighlight(); setQuery(value); setPage(1); }} /><ErrorBox error={result.error} />
    {result.loading ? <Empty>Đang tải đơn đặt mua…</Empty> : result.data && <><div className="purchase-table"><table><thead><tr><th>Mã đơn / Ngày đặt</th><th>Nhà cung cấp</th><th>Trạng thái</th><th>Đã nhận / Đặt</th><th>Giá trị đặt</th>{finance && <th>Công nợ đã nhận</th>}<th>Thao tác</th></tr></thead><tbody>{orders.map((order) => {
      const isNew = marked.has(order.id);
      return <tr aria-current={isNew ? "true" : undefined} className={isNew ? "is-new" : undefined} id={`po-row-${order.id}`} key={order.id}><td><strong>{order.poCode}</strong>{isNew && <span className="purchase-new-chip">Mới tạo</span>}<small>{date(order.orderDate)}</small></td><td>{order.supplier.name}</td><td><Status value={order.status} />{order.receiving?.limitReached && <small className="purchase-line-warning">Đã hết số đợt nhận · Còn thiếu {order.receiving.remainingQty}</small>}</td><td>{order.totals.receivedQty} / {order.totals.orderedQty}</td><td>{money(order.totals.orderedAmount)}</td>{finance && <td>{money(order.totals.debtAmount)}</td>}<td><Link className="purchase-detail-link" to={`/purchases/${order.id}`} aria-label={`Xem chi tiết đơn ${order.poCode}`}><Eye size={16} aria-hidden="true" />Chi tiết</Link></td></tr>;
    })}</tbody></table>{!orders.length && <Empty>Chưa có đơn đặt mua. Tạo đơn mới để bắt đầu.</Empty>}</div><Pager data={result.data} page={page} setPage={(next) => { clearHighlight(); setPage(next); }} /></>}
  </>;
}

export function OrderEditor() {
  const { id } = useParams(); const { can } = usePermissions();
  const result = useLoad(() => id ? purchasesApi.order(id) : Promise.resolve(null), [id]);
  if (!can("inventory.receive")) return <ErrorBox error="Bạn không có quyền tạo hoặc sửa đơn đặt mua." />;
  if (result.loading) return <Empty>Đang tải…</Empty>;
  if (result.error) return <><ErrorBox error={result.error} /><button onClick={result.reload}>Thử lại</button></>;
  const order = result.data;
  if (order?.paymentPolicyAvailable === false) return <><Back to={`/purchases/${order.id}`} /><ErrorBox error={order.schemaWarning || "Cửa hàng đang chờ cập nhật dữ liệu thanh toán."} /></>;
  if (order && (order.status !== "DRAFT" || order.purchaseReceipts.length > 0)) return <><Back to={`/purchases/${order.id}`} /><ErrorBox error="Chỉ sửa được đơn nháp chưa có phiếu nhận. Đơn đã đặt cần hủy và lập lại nếu chưa nhận hàng." /></>;
  return <Editor key={id || "new"} order={order || undefined} />;
}

export type EditorLine = PurchaseUnitInput & { variantId: string; sku: string; name: string; qty: string; price: string; baseUnit?: string; minOrderQty?: number; orderMultiple?: number; defaultPurchase?: PurchaseDefault; loosePrice?: string };
type EditorInitial = { supplier: Supplier; lines: EditorLine[]; reorder?: ReorderPreview };
function reorderInitial(preview: ReorderPreview): EditorInitial {
  return {
    supplier: preview.supplier, reorder: preview,
    lines: preview.items.map(item => ({
      variantId: item.variantId, sku: item.sku, name: item.name,
      qty: String(item.purchaseQty ?? item.orderedQty), price: item.requiresPriceReview ? "" : item.purchasePrice ?? item.unitPrice ?? "",
      baseUnit: item.baseUnit || undefined, minOrderQty: item.minOrderQty, orderMultiple: item.orderMultiple,
      defaultPurchase: item.defaultPurchase ?? undefined, loosePrice: item.loosePrice, ...purchaseUnitInput(item),
    })),
  };
}
export function Editor({ order, initial, popup = false, onClose, onSaved }: { order?: Order; initial?: EditorInitial; popup?: boolean; onClose?: () => void; onSaved?: (id: string) => void }) {
  const navigate = useNavigate(); const action = useAction();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const deliveryHintId = useId();
  const formId = useId();
  useEffect(() => {
    if (!popup || !dialog.current) return;
    const element = dialog.current;
    const previousOverflow = document.body.style.overflow;
    element.showModal(); document.body.style.overflow = "hidden";
    return () => { element.close(); document.body.style.overflow = previousOverflow; };
  }, [popup]);
  const [poCode] = useState(() => order?.poCode || code("PO")); const [supplierId, setSupplierId] = useState(order?.supplierId || initial?.supplier.id || "");
  const [selectedSupplier, setSelectedSupplier] = useState(order?.supplier || initial?.supplier);
  const [reorderPreview, setReorderPreview] = useState(initial?.reorder);
  const [reorderReview, setReorderReview] = useState<ReorderAcknowledgements>(emptyReorderAcknowledgements);
  const reorderSource = !order && reorderPreview?.supplier.id === supplierId ? reorderPreview : undefined;
  const [orderDate] = useState(() => order?.orderDate.slice(0, 10) || today()); const [deliveryDate, setDeliveryDate] = useState(order?.expectedDeliveryDate?.slice(0, 10) || "");
  const [lines, setLines] = useState<EditorLine[]>(order?.purchaseOrderItems.map((item) => ({ variantId: item.variantId, sku: item.variant.sku, name: item.variant.template.name, qty: String(item.purchaseQty ?? item.orderedQty), price: item.purchasePrice ?? item.unitPrice, baseUnit: item.variant.template.unitOfMeasure || undefined, defaultPurchase: purchaseDefault(item), loosePrice: item.unitPrice, ...purchaseUnitInput(item) })) || initial?.lines || []);
  const [activeVariantId, setActiveVariantId] = useState(lines[0]?.variantId || "");
  const [step, setStep] = useState<1 | 2>(lines.length ? 2 : 1);
  const selectionHeading = useRef<HTMLHeadingElement>(null);
  const detailsHeading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    (step === 1 ? selectionHeading : detailsHeading).current?.focus();
  }, [step]);
  const activeIndex = lines.findIndex(line => line.variantId === activeVariantId);
  const detailId = useId();
  const detailHeadingId = useId();
  const [supplierSearch, setSupplierSearch] = useState(""); const [supplierTerm, setSupplierTerm] = useState("");
  const [showSupplierSearch, setShowSupplierSearch] = useState(false);
  const supplierSelectId = useId(); const supplierSearchId = useId(); const skuSearchId = useId();
  const suppliers = useLoad(() => purchasesApi.suppliers({ search: supplierTerm, pageSize: 100, isActive: "true" }), [supplierTerm]);
  const [skuSearch, setSkuSearch] = useState(""); const [skuTerm, setSkuTerm] = useState("");
  const returnPolicies = useLoad(() => supplierId ? purchasesApi.returnPolicies(supplierId) : Promise.resolve(null), [supplierId]);
  const variants = useLoad(() => supplierId ? purchasesApi.supplierProducts(supplierId, { search: skuTerm, pageSize: 100 }) : Promise.resolve(null), [supplierId, skuTerm]);
  const change = (index: number, patch: Partial<EditorLine>) => {
    setLines(current => current.map((line, i) => i === index ? { ...line, ...patch } : line));
    if (["price", "purchaseUnit", "unitsPerPurchase", "purchaseGroup", "extraPrice"].some(key => Object.prototype.hasOwnProperty.call(patch, key))) {
      setReorderReview(current => ({ ...current, reviewedPrices: false, reviewedVariantIds: current.reviewedVariantIds.filter(id => id !== lines[index].variantId) }));
    }
  };
  const add = (variant: SupplierProduct) => {
    setReorderReview(current => ({ ...current, reviewedPrices: false }));
    setLines((current) => current.some((item) => item.variantId === variant.id) ? current : [...current, supplierOrderLine(variant)]);
    setActiveVariantId(variant.id);
  };
  const remove = (index: number) => {
    setReorderReview(current => ({ ...current, reviewedPrices: false, reviewedVariantIds: current.reviewedVariantIds.filter(id => id !== lines[index].variantId) }));
    if (lines[index].variantId === activeVariantId) setActiveVariantId(lines[index + 1]?.variantId || lines[index - 1]?.variantId || "");
    setLines(current => current.filter((_, i) => i !== index));
    if (lines.length === 1) setStep(1);
  };
  const refreshReorder = () => void action.run(async () => {
    if (!reorderSource) return;
    const fresh = await purchasesApi.reorderPreview(reorderSource.source.id);
    const excluded = new Set(fresh.excluded.map(item => item.variantId));
    const nextLines = lines.filter(line => !excluded.has(line.variantId)).map(line => {
      const item = fresh.items.find(item => item.variantId === line.variantId);
      return item ? { ...line, minOrderQty: item.minOrderQty, orderMultiple: item.orderMultiple,
        defaultPurchase: item.defaultPurchase ?? undefined, loosePrice: item.loosePrice } : line;
    });
    setReorderPreview(fresh);
    setReorderReview(emptyReorderAcknowledgements());
    setLines(nextLines);
    if (!nextLines.some(line => line.variantId === activeVariantId)) setActiveVariantId(nextLines[0]?.variantId || "");
    if (!nextLines.length) setStep(1);
  });
  const backToSelection = () => { action.setError(""); setStep(1); };
  const continueToDetails = (event: FormEvent) => {
    event.preventDefault();
    if (!supplierId || !lines.length || lines.length > 500) {
      action.setError("Chọn nhà cung cấp và từ 1 đến 500 sản phẩm để tiếp tục.");
      return;
    }
    action.setError("");
    if (!lines.some(line => line.variantId === activeVariantId)) setActiveVariantId(lines[0].variantId);
    setStep(2);
  };
  const submit = (event: FormEvent) => { event.preventDefault(); if (step !== 2) return; void action.run(async () => {
    if (!supplierId) { setStep(1); throw new Error("Vui lòng chọn nhà cung cấp."); }
    if (!order && orderDate < today()) throw new Error("Ngày đặt không được trước hôm nay.");
    validateDeliveryDate(deliveryDate, orderDate);
    if (!lines.length || lines.length > 500) throw new Error("Đơn đặt mua cần từ 1 đến 500 SKU.");
    if (reorderSource) {
      if (!reorderSource.items.length) throw new Error("Không còn SKU hợp lệ để đặt lại. Mở bản nháp đã có hoặc tạo đơn mua mới.");
      if (reorderSource.excluded.length && !reorderReview.acknowledgeExcluded) throw new Error("Vui lòng xác nhận danh sách SKU bị bỏ khỏi đơn mới.");
      if (reorderSource.openOrderCount && !reorderReview.acknowledgeOpenOrders) throw new Error("NCC còn đơn chờ giao. Vui lòng xác nhận bạn vẫn muốn mua thêm.");
      if (reorderSource.existingDraftCount && !reorderReview.allowAdditionalDraft) throw new Error("Đã có bản nháp từ đơn này. Mở bản nháp hoặc xác nhận chủ động tạo thêm.");
      if (!reorderReview.reviewedPrices) throw new Error("Vui lòng xác nhận đã đối chiếu giá với NCC cho lần mua này.");
    }
    for (const line of lines) {
      try {
        const reviewItem = reorderSource?.items.find(item => item.variantId === line.variantId);
        if (reviewItem?.requiresPriceReview && !reorderReview.reviewedVariantIds.includes(line.variantId)) throw new Error("Vui lòng chọn/nhập lại giá và xác nhận quy cách cho lần mua này.");
        const qty = convertPurchaseLine(line).baseQty;
        if (qty < (line.minOrderQty ?? 1) || qty % (line.orderMultiple ?? 1)) throw new Error("Số lượng quy đổi chưa đúng tối thiểu hoặc bội số đặt.");
      } catch (error) {
        setActiveVariantId(line.variantId);
        throw new Error(`${line.sku}: ${error instanceof Error ? error.message : "Vui lòng kiểm tra thông tin sản phẩm."}`);
      }
    }
    const payload: OrderPayload = { ...(reorderSource ? { sourceOrderId: reorderSource.source.id, reorderReview: { ...reorderReview, reviewFingerprint: reorderSource.reviewFingerprint } } : {}), poCode: poCode.trim(), supplierId, orderDate, expectedDeliveryDate: deliveryDate, items: lines.map((line) => { const { baseQty, basePrice, ...units } = convertPurchaseLine(line); return { variantId: line.variantId, orderedQty: baseQty, unitPrice: basePrice, ...units }; }) };
    validateMoney(total(lines), 1_000_000_000_000);
    const saved = await purchasesApi.saveOrder(payload, order?.id);
    if (onSaved) onSaved(saved.id);
    else navigate(`/purchases/${saved.id}`, { replace: true });
  }); };
  const footer = <div className="purchase-editor-footer" data-step={step}>
    <div className="purchase-editor-total">{step === 1 ? <><span>Bước 1 / 2 · Chọn sản phẩm</span><strong className="purchase-editor-selection-count">Đã chọn {lines.length} sản phẩm</strong></> : <><span>{lines.length} SKU · Tổng giá trị đặt</span><strong>{money(total(lines))}</strong></>}</div>
    <div className="purchase-actions">{popup && <button type="button" disabled={action.busy} onClick={onClose}>Hủy</button>}{step === 2 && <button type="button" disabled={action.busy} onClick={backToSelection}>Quay lại chọn sản phẩm</button>}<button className="purchase-primary" form={step === 1 ? `${formId}-selection` : formId} type="submit" disabled={action.busy || !lines.length || lines.length > 500 || !supplierId || (!!reorderSource && !reorderSource.items.length)}>{step === 1 ? "Tiếp theo: Nhập chi tiết" : action.busy ? "Đang lưu…" : "Lưu đơn nháp"}</button></div>
  </div>;
  const content = <>{!popup && <><Back to={order ? `/purchases/${order.id}` : undefined} /><Heading title={order ? `Sửa ${order.poCode}` : "Tạo đơn đặt mua"} description="Chọn sản phẩm, sau đó nhập chi tiết. Lưu mới tạo đơn nháp; xác nhận với NCC ở bước tiếp theo." /></>}
    {reorderSource && <ReorderNotice preview={reorderSource} review={reorderReview} busy={action.busy} onReviewChange={patch => setReorderReview(current => ({ ...current, ...patch }))} onRefresh={refreshReorder} />}
    <ol className="purchase-editor-steps" aria-label="Các bước tạo đơn đặt mua">
      <li className={step === 1 ? "is-current" : "is-done"} aria-current={step === 1 ? "step" : undefined}><span>{step === 2 ? <Check size={18} aria-hidden="true" /> : "1"}</span><div><strong>Chọn sản phẩm</strong><small>Nhà cung cấp và mặt hàng cần mua</small></div></li>
      <li className={step === 2 ? "is-current" : ""} aria-current={step === 2 ? "step" : undefined}><span>2</span><div><strong>Nhập chi tiết</strong><small>Số lượng, đơn giá và quy cách</small></div></li>
    </ol>
    <ErrorBox error={action.error} />{action.error && step === 2 && !order && <p className="purchase-hint">Nếu mất kết nối khi lưu, tra cứu mã {poCode} trong danh sách trước khi gửi lại.</p>}
    <section className="purchase-panel purchase-editor-panel">
      {step === 1 && <PurchaseForm id={`${formId}-selection`} className="purchase-editor-form purchase-editor-selection-form" onSubmit={continueToDetails}><fieldset disabled={action.busy}>
        <h3 className="purchase-editor-selection-heading" ref={selectionHeading} tabIndex={-1}>Chọn sản phẩm đặt mua</h3>
        <div className="purchase-editor-selection-toolbar">
        <div className="purchase-editor-supplier-choice"><ErrorBox error={suppliers.error} />
        <div className="purchase-field">
          <div className="purchase-picker-heading"><label htmlFor={supplierSelectId}>Nhà cung cấp *</label><button type="button" className="purchase-search-toggle" aria-label={showSupplierSearch ? "Đóng tìm nhà cung cấp" : "Tìm nhà cung cấp"} title={showSupplierSearch ? "Đóng tìm nhà cung cấp" : "Tìm nhà cung cấp"} aria-expanded={showSupplierSearch} aria-controls={supplierSearchId} onClick={() => { setShowSupplierSearch(!showSupplierSearch); if (showSupplierSearch) { setSupplierSearch(""); setSupplierTerm(""); } }}>{showSupplierSearch ? <X size={16} aria-hidden="true" /> : <Search size={16} aria-hidden="true" />}</button></div>
          <select id={supplierSelectId} required value={supplierId} onChange={(e) => { setReorderPreview(undefined); setReorderReview(emptyReorderAcknowledgements()); setLines([]); setActiveVariantId(""); setSkuSearch(""); setSkuTerm(""); setSupplierId(e.target.value); setSelectedSupplier(suppliers.data?.items.find((item) => item.id === e.target.value)); }}><option value="">{suppliers.loading ? "Đang tải…" : "Chọn nhà cung cấp"}</option>{selectedSupplier && !suppliers.data?.items.some((s) => s.id === selectedSupplier.id) && <option value={selectedSupplier.id}>{selectedSupplier.name}</option>}{suppliers.data?.items.map((supplier) => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select>
          {showSupplierSearch && <div id={supplierSearchId} className="purchase-picker-search"><input autoFocus aria-label="Tìm nhà cung cấp" value={supplierSearch} onChange={(e) => setSupplierSearch(e.target.value)} placeholder="Tên hoặc số điện thoại" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setSupplierTerm(supplierSearch.trim()); } }} /><button type="button" aria-label="Tìm nhà cung cấp theo từ khóa" onClick={() => setSupplierTerm(supplierSearch.trim())}><Search size={18} aria-hidden="true" /></button></div>}
        </div>
        </div>
        <div className="purchase-editor-product-search">
        <div className="purchase-picker-heading"><label htmlFor={skuSearchId}>Tìm sản phẩm</label></div>
        <div className="purchase-picker-search"><input id={skuSearchId} aria-label="Tìm SKU" value={skuSearch} onChange={(e) => setSkuSearch(e.target.value)} placeholder="SKU, mã vạch hoặc tên hàng" onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); setSkuTerm(skuSearch.trim()); } }} /><button type="button" aria-label="Tìm SKU theo từ khóa" onClick={() => setSkuTerm(skuSearch.trim())}><Search size={18} aria-hidden="true" /></button></div>
        </div></div>
        {!!lines.length && <details className="purchase-editor-selection-summary"><summary>Đã chọn {lines.length} sản phẩm · Xem / bỏ chọn</summary><div className="purchase-editor-selection-chips" aria-label="Sản phẩm đã chọn">{lines.map((line, index) => <button type="button" key={line.variantId} aria-label={`Bỏ chọn ${line.sku}`} onClick={() => remove(index)}><Check size={15} aria-hidden="true" /><span>{line.sku} · {line.name}</span><X size={15} aria-hidden="true" /></button>)}</div></details>}
        <div className="purchase-editor-catalog"><ErrorBox error={variants.error} />
        <div className="purchase-sku-results" role="group" aria-label="Danh mục sản phẩm của nhà cung cấp">{variants.loading ? <p>Đang tìm SKU…</p> : !supplierId ? <p>Chọn nhà cung cấp để xem sản phẩm có thể đặt mua.</p> : variants.data?.items.map((variant) => {
          const selected = lines.some((line) => line.variantId === variant.id);
          return <button type="button" aria-label={`${variant.sku}: ${variant.productName}. ${selected ? "Bỏ chọn" : "Thêm"}`} className={selected ? "is-selected" : undefined} aria-pressed={selected} disabled={!selected && (!variant.isActive || !variant.catalog?.isActive)} key={variant.id} onClick={() => { if (selected) remove(lines.findIndex(line => line.variantId === variant.id)); else add(variant); }}>
            <span className="purchase-sku-identity"><strong>{variant.sku}</strong><span>{variant.productName}</span></span>
            <span className="purchase-sku-meta">Tồn: {variant.onHand} · Tối thiểu {variant.catalog?.minOrderQty}, bội số {variant.catalog?.orderMultiple}{variant.catalog?.isPreferred ? " · Ưu tiên" : ""}</span>
            <span className="purchase-sku-price">{money(variant.catalog?.purchasePrice ?? variant.supplyPrice ?? "0")}<small>/ {variant.catalog?.purchaseUnit || variant.unitOfMeasure || "sản phẩm"}{variant.catalog?.unitsPerPurchase ? ` (${variant.catalog.unitsPerPurchase} ${variant.unitOfMeasure || "sản phẩm"})` : ""}</small></span>
            <span className="purchase-sku-action">{selected ? <Check size={16} aria-hidden="true" /> : <Plus size={16} aria-hidden="true" />}{selected ? "Đã chọn" : "Chọn"}</span>
          </button>;
        })}{variants.data?.items.length === 0 && <p>Chưa có SKU phù hợp. Khai báo danh mục tại trang Nhà cung cấp.</p>}</div>{((variants.data?.pagination.total ?? 0) > 100 || (suppliers.data?.pagination.total ?? 0) > 100) && <p className="purchase-hint">Hiển thị tối đa 100 SKU và 100 NCC mỗi lần tìm. Bấm biểu tượng kính lúp để tìm thêm.</p>}
        </div>
      </fieldset></PurchaseForm>}
      <PurchaseForm id={formId} hidden={step !== 2} className="purchase-editor-form purchase-editor-details-form" onSubmit={submit}><fieldset disabled={action.busy || step !== 2}>
        <h3 className="purchase-editor-details-heading" ref={detailsHeading} tabIndex={-1}>Nhập chi tiết đặt mua</h3>
        <div className="purchase-editor-order-summary" aria-label="Thông tin đơn hàng">
          <dl><div><dt>Mã đơn</dt><dd>{poCode}</dd></div><div className="purchase-editor-order-supplier"><dt>Nhà cung cấp</dt><dd title={selectedSupplier?.name}>{selectedSupplier?.name}</dd></div><div><dt>Ngày đặt</dt><dd>{date(orderDate)}</dd></div></dl>
          <Field label="Ngày giao dự kiến *"><input required type="date" min={orderDate} value={deliveryDate} aria-describedby={deliveryHintId} onChange={(e) => setDeliveryDate(e.target.value)} /><small id={deliveryHintId} className="purchase-editor-date-hint">Bắt buộc chọn ngày giao dự kiến, không trước ngày đặt.</small></Field>
        </div>
        <div className="purchase-editor-workspace">
        <section className="purchase-editor-master" aria-label="Danh sách hàng đặt mua">
        <div className="purchase-editor-section-heading purchase-editor-items-heading"><h3>Sản phẩm đặt mua <span className="purchase-editor-count">{lines.length}</span></h3></div>
        <p className="purchase-editor-pane-hint">Chọn một sản phẩm để chỉnh chi tiết.</p>
        <div className="purchase-editor-master-list">{lines.map((line, index) => <button type="button" key={line.variantId} className={`purchase-editor-master-item${line.variantId === activeVariantId ? " is-active" : ""}`} aria-label={`Chỉnh ${line.sku}`} aria-pressed={line.variantId === activeVariantId} aria-controls={detailId} onClick={() => setActiveVariantId(line.variantId)}>
          <span className="purchase-editor-item-number">{index + 1}</span>
          <span className="purchase-editor-master-product"><strong>{line.sku}</strong><span>{line.name}</span><small>{line.qty || "0"} {line.unitsPerPurchase === undefined ? line.baseUnit || "sản phẩm" : line.purchaseUnit || "thùng/lô"}{Number(line.extraQty) > 0 ? ` + ${line.extraQty} ${line.baseUnit || "sản phẩm"} lẻ` : ""}</small></span>
          <span className="purchase-editor-master-amount">{money(total([line]))}</span>
        </button>)}{!lines.length && <p className="purchase-editor-pane-hint">Quay lại bước chọn sản phẩm để thêm hàng.</p>}</div>
        <button type="button" className="purchase-editor-change-products" onClick={backToSelection}><Plus size={17} aria-hidden="true" /> Thêm / đổi sản phẩm</button>
        </section>
        <section id={detailId} className="purchase-editor-detail" aria-labelledby={detailHeadingId}>
        <div className="purchase-editor-section-heading"><h3 id={detailHeadingId}>Chi tiết sản phẩm</h3><span>{activeIndex >= 0 ? `${activeIndex + 1} / ${lines.length} SKU` : "Số lượng · Đơn giá · Quy cách"}</span></div>
        <div className="purchase-editor-lines">{lines.map((line, index) => <article className="purchase-editor-line" hidden={line.variantId !== activeVariantId} key={line.variantId} aria-label={`Sản phẩm ${line.sku}`}>
          <fieldset disabled={line.variantId !== activeVariantId}>
          <div className="purchase-editor-product-heading">
            <div className="purchase-editor-product"><strong>{line.sku}</strong><span>{line.name}</span><small>Đơn vị tồn: {line.baseUnit || "sản phẩm"}</small></div>
            <button className="purchase-editor-remove" type="button" aria-label={`Xóa ${line.sku}`} title={`Xóa ${line.sku}`} onClick={() => remove(index)}><Trash2 size={17} aria-hidden="true" /></button>
          </div>
          {reorderSource && <ReorderLineContext item={reorderSource.items.find(item => item.variantId === line.variantId)} reviewed={reorderReview.reviewedVariantIds.includes(line.variantId)} onReviewedChange={checked => setReorderReview(current => ({ ...current, reviewedVariantIds: checked ? [...new Set([...current.reviewedVariantIds, line.variantId])] : current.reviewedVariantIds.filter(id => id !== line.variantId) }))} />}
          <PurchaseUnitFields manualPricing={!!reorderSource} expanded label={line.sku} baseUnit={line.baseUnit} value={line} defaultPurchase={line.defaultPurchase} loosePrice={line.loosePrice} looseQty={minimumPurchaseQty(line.minOrderQty, line.orderMultiple)} defaultQty={minimumPurchaseQty(line.minOrderQty, line.orderMultiple, line.defaultPurchase?.unitsPerPurchase)} onChange={patch => change(index, patch)} />
          <div className="purchase-editor-line-main">
            <Field label={`Số lượng (${line.unitsPerPurchase === undefined ? line.baseUnit || "sản phẩm" : line.purchaseUnit || "thùng/lô"})`}><input aria-label={`Số lượng ${line.sku}`} type="number" min={line.unitsPerPurchase === undefined ? "1" : "0"} max="2147483647" step="1" required placeholder="Nhập số lượng" value={line.qty} onChange={(e) => change(index, { qty: e.target.value })} /><AddExtraUnits label={line.sku} value={line} basePrice={line.loosePrice} onChange={patch => change(index, patch)} />{(() => { const units = Number(line.qty || 0) * (line.unitsPerPurchase === undefined ? 1 : Number(line.unitsPerPurchase) || 0) + Number(line.extraQty || 0); const warning = minOrderWarning(policyFor(returnPolicies.data?.policies ?? [], line.variantId), units); return warning && <small className="purchase-line-warning" role="note">Đổi trả cận date: {warning}</small>; })()}</Field>
            <Field label="Đơn giá (đ)"><MoneyInput aria-label={`Đơn giá ${line.sku}`} min="0" max="9999999999.99" required placeholder="Nhập đơn giá" value={line.price} onValueChange={(value) => change(index, { price: value })} /><small>Giá cho {line.unitsPerPurchase === undefined ? line.baseUnit || "1 sản phẩm" : `1 ${line.purchaseUnit || "đơn vị mua"}`}{line.purchaseGroup ? " · phần SKU này" : ""}</small></Field>
            <div className="purchase-editor-subtotal"><span>Thành tiền</span><strong>{money(total([line]))}</strong></div>
          </div>
          <ExtraUnitFields label={line.sku} baseUnit={line.baseUnit} value={line} onChange={patch => change(index, patch)} />
          <PurchaseGroupFields label={line.sku} value={line} onChange={patch => change(index, patch)} />
          </fieldset>
        </article>)}{!lines.length && <div className="purchase-editor-empty"><Package size={28} aria-hidden="true" /><strong>Chưa có sản phẩm trong đơn</strong><span>Thêm sản phẩm từ danh sách nhà cung cấp để nhập chi tiết.</span></div>}</div>
        {!!lines.length && <details className="purchase-editor-help"><summary>Hướng dẫn mua theo thùng / kiện và kiện trộn SKU</summary><p className="purchase-hint">Mua theo thùng / kiện: khai báo số sản phẩm của SKU trong mỗi đơn vị mua. Kiện trộn màu / size: thêm từng SKU, dùng cùng tên nhóm kiện và nhập giá phần SKU đó trong mỗi kiện.</p></details>}
        </section></div>
      </fieldset></PurchaseForm>{!popup && footer}</section>
  </>;
  if (!popup) return content;
  return <dialog ref={dialog} className="purchase-create-dialog purchase-editor-dialog" data-step={step} aria-labelledby={titleId} onCancel={event => { event.preventDefault(); if (!action.busy) onClose?.(); }}>
    <div className="purchase-dialog-header"><div><h2 id={titleId}>{reorderSource ? `Đặt lại từ ${reorderSource.source.poCode}` : "Tạo đơn đặt mua"}</h2><p>{step === 1 ? "Bước 1: Chọn nhà cung cấp và sản phẩm cần đặt mua." : "Bước 2: Nhập số lượng, giá và quy cách. Đơn được lưu nháp để kiểm tra và xác nhận với NCC sau."}</p></div><button type="button" className="purchase-dialog-close" aria-label="Đóng tạo đơn đặt mua" disabled={action.busy} onClick={onClose}><X size={20} aria-hidden="true" /></button></div>
    <div className="purchase-dialog-body">{content}</div>
    {footer}
  </dialog>;
}

export function OrderDetail() {
  const { id = "" } = useParams(); const { can, isOwner } = usePermissions(); const finance = can("finance.read"); const action = useAction();
  const [finishReason, setFinishReason] = useState("");
  const [paymentId, setPaymentId] = useState(""); const [choosingPayment, setChoosingPayment] = useState(false);
  const result = useLoad(() => purchasesApi.order(id), [id]); const [receiving, setReceiving] = useState(false); const [voucherId, setVoucherId] = useState(""); const [finish, setFinish] = useState<"cancel" | "close" | null>(null);
  const voucher = voucherId && <ReceiptVoucherDialog receiptId={voucherId} onClose={() => setVoucherId("")} />;
  const order = result.data;
  if (result.loading) return <>{voucher}<Empty>Đang tải chi tiết đơn…</Empty></>;
  if (!order) return <>{voucher}<Link className="workspace-back" to="/purchases"><ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" /><span>Quay lại danh sách đơn đặt mua</span></Link><ErrorBox error={result.error} /><button onClick={result.reload}>Thử lại</button></>;
  const writable = can("inventory.receive") && order.supplierLedgerAvailable !== false && order.paymentPolicyAvailable !== false; const open = ["ORDERED", "PARTIALLY_RECEIVED"].includes(order.status);
  const receiptProgress = orderReceiving(order);
  const received = order.purchaseReceipts.filter((receipt) => receipt.status === "RECEIVED");
  const unpaid = received.filter((receipt) => Number(receipt.debtAmount) > 0);
  const progress = <section className="purchase-flow" aria-label="Tiến trình mua hàng">
    <ol className="purchase-steps">
      <li className={order.status === "CANCELLED" ? "" : "is-done"}><span>1</span><div><strong>{order.status === "CANCELLED" ? "Đơn đã hủy" : "Đã duyệt mua"}</strong><small>{date(order.orderDate)}</small></div></li>
      <li className={open ? "is-current" : received.length ? "is-done" : ""}><span>2</span><div><strong>Nhận hàng</strong><small>{order.totals.receivedQty} / {order.totals.orderedQty} sản phẩm đã nhận</small></div></li>
      {finance && <li className={received.length && !unpaid.length ? "is-done" : unpaid.length ? "is-current" : ""}><span>3</span><div><strong>Thanh toán</strong><small>{unpaid.length ? `${unpaid.length} phiếu còn nợ` : received.length ? "Đã thanh toán đủ hàng đã nhận" : "Sau khi nhận hàng"}</small></div></li>}
    </ol>
    <div className="purchase-next-action"><div><strong>{order.status === "CANCELLED" ? "Đơn đặt mua đã hủy" : receiptProgress.limitReached ? `Đã hết ${receiptProgress.maxReceipts} đợt nhận hàng` : !received.length ? "Bước tiếp theo: nhận hàng từ nhà cung cấp" : finance && unpaid.length ? "Bạn có khoản cần thanh toán" : open ? "Tiếp tục nhận phần hàng còn lại" : "Đã xử lý xong phần hàng thực nhận"}</strong><p>{order.status === "CANCELLED" ? "Không thể nhận hàng cho đơn này." : receiptProgress.limitReached ? `Còn thiếu ${receiptProgress.remainingQty} sản phẩm. Chủ cửa hàng chọn cho nhận thêm đợt hoặc đóng phần giao thiếu trong Kế hoạch nhận hàng bên dưới.` : !received.length ? "Khi hàng được giao, bấm Nhận hàng để nhập số lượng thực nhận. Nhân viên ghi nhận hàng; chủ cửa hàng kiểm tra và xác nhận khoản chi." : finance && unpaid.length ? "Chủ cửa hàng chọn Thanh toán ở phiếu nhận bên dưới. Mỗi đợt nhận hàng có số tiền và lịch sử thanh toán riêng." : open ? (finance ? "Các phiếu đã nhận không còn khoản phải trả. Bạn có thể ghi nhận đợt giao tiếp theo." : "Bạn có thể ghi nhận đợt giao tiếp theo cho phần hàng còn thiếu.") : (finance ? "Xem lại từng phiếu nhận để kiểm tra hàng hóa và lịch sử trả tiền." : "Xem lại từng phiếu nhận để kiểm tra hàng hóa đã nhập kho.")}</p></div><div className="purchase-actions">{writable && open && !receiptProgress.limitReached && <button type="button" className="purchase-primary" onClick={() => setReceiving(!receiving)}>{receiving ? "Đóng nhận hàng" : received.length ? "Nhận thêm hàng" : "Nhận hàng"}</button>}{writable && isOwner && unpaid.length > 0 && <button type="button" className="purchase-primary" onClick={() => { if (unpaid.length === 1) setPaymentId(unpaid[0].id); else setChoosingPayment(true); }}>Thanh toán</button>}</div></div>
  </section>;
  return <>{voucher}<Link className="workspace-back" to="/purchases"><ArrowLeft size={16} strokeWidth={1.8} aria-hidden="true" /><span>Quay lại danh sách đơn đặt mua</span></Link><Heading title={order.poCode} description={`${order.supplier.name} · Ngày đặt ${date(order.orderDate)} · Dự kiến giao ${date(order.expectedDeliveryDate)}`}><Status value={order.status} /><button disabled={action.busy} onClick={() => { setReceiving(false); setFinish(null); result.reload(); }}>Tải lại</button>{writable && order.status === "DRAFT" && !order.purchaseReceipts.length && <Link to={`/purchases/${id}/edit`}>Sửa đơn</Link>}</Heading>
    {order.supplierLedgerAvailable === false && <p role="status">Cửa hàng đang chờ cập nhật dữ liệu công nợ và minh chứng NCC. Tạm thời chỉ xem đơn.</p>}{order.schemaWarning && <div className="purchase-confirm" role="status">{order.schemaWarning}</div>}
    {order.status === "DRAFT" && order.supplierLedgerAvailable !== false && order.paymentPolicyAvailable !== false && <OrderConfirmation order={order} writable={writable} onSaved={result.reload} />}

    {order.status !== "DRAFT" && progress}
    {order.status !== "DRAFT" && <ReceivingLimitPanel key={`${order.id}:${receiptProgress.maxReceipts}:${receiptProgress.receiptCount}`} order={order} writable={writable && isOwner} onSaved={() => { setReceiving(false); result.reload(); }} />}
    <div className="purchase-metrics">{[["Giá trị đặt", order.totals.orderedAmount], ["Giá trị đã nhận", order.totals.receivedAmount], ...(finance ? [["Đã thanh toán", order.totals.paidAmount], ["Còn nợ NCC", order.totals.debtAmount]] : [])].map(([label, value]) => <div key={label}><span>{label}</span><strong>{money(value)}</strong></div>)}</div>
    <section id="order-items" className="purchase-panel"><h3>Chi tiết SKU</h3><div className="purchase-table"><table><thead><tr><th>SKU / Sản phẩm / Quy cách mua</th><th>Đặt</th><th>Đã nhận</th><th>Còn thiếu</th><th>Giá / đơn vị tồn</th><th>Thành tiền</th></tr></thead><tbody>{order.purchaseOrderItems.map((item) => <tr key={item.id}><td><strong>{item.variant.sku}</strong><small>{item.variant.template.name}</small><PurchaseUnitSummary item={item} baseQty={item.orderedQty} baseUnit={item.variant.template.unitOfMeasure} /></td><td>{item.orderedQty} {item.variant.template.unitOfMeasure}</td><td>{item.receivedQty}</td><td>{item.remainingQty}</td><td>{money(item.unitPrice)}</td><td>{money(item.subtotal)}</td></tr>)}</tbody></table></div></section>
    {receiving && writable && open && !receiptProgress.limitReached && <ReceiveForm key={order.id} order={order} onClose={() => setReceiving(false)} onSaved={(receiptId) => { setReceiving(false); setVoucherId(receiptId); toast.success(finance ? "Đã lưu phiếu nhập hàng. Bạn có thể in phiếu hoặc thanh toán sau." : "Đã xác nhận nhập kho. Bạn có thể xem và in phiếu nhận."); result.reload(); }} />}
    {paymentId && writable && isOwner && <PaymentDialog receiptId={paymentId} onClose={() => setPaymentId("")} onSaved={() => { setPaymentId(""); toast.success("Đã ghi nhận thanh toán nhà cung cấp."); result.reload(); }} />}
    {choosingPayment && writable && isOwner && <PurchaseDialog compact title="Chọn phiếu cần thanh toán" onClose={() => setChoosingPayment(false)}><div className="purchase-receipt-choices">{unpaid.map((receipt) => <button key={receipt.id} type="button" onClick={() => { setChoosingPayment(false); setPaymentId(receipt.id); }}><span><strong>{receipt.receiptCode}</strong><small>{date(receipt.receivedAt)}</small></span><span>Còn nợ {money(receipt.debtAmount)}</span></button>)}</div></PurchaseDialog>}
    <section id="order-receipts" className="purchase-panel"><Heading title="Các đợt nhận hàng" description={finance ? "Mở phiếu nhận để xem chi tiết, lịch sử kho và thanh toán." : "Mở phiếu nhận để xem hàng hóa và ảnh giao nhận."} /><div className="purchase-table"><table><thead><tr><th>Phiếu nhận</th><th>Thời điểm / Người ghi nhận</th><th>Căn cứ giao nhận</th><th>Trạng thái</th><th>Tiền hàng</th>{finance && <><th>Đã trả</th><th>Còn nợ</th></>}<th aria-label="Thao tác" /></tr></thead><tbody>{order.purchaseReceipts.map((receipt) => <tr key={receipt.id}><td><Link to={`/purchases/receipts/${receipt.id}`}>{receipt.receiptCode}</Link></td><td>{formatDateTimeVi(receipt.receivedAt)}<small>{receipt.createdByUser?.fullName || "Chưa rõ người ghi nhận"}</small></td><td>{receipt.deliveryReference || <Link to={`/purchases/receipts/${receipt.id}`}>Xem ảnh giao nhận</Link>}</td><td><Status value={receipt.status} /></td><td>{money(receipt.totalAmount)}</td>{finance && <><td>{money(receipt.paidAmount)}</td><td>{money(receipt.debtAmount)}{Number(receipt.creditAmount) > 0 && <small>Tín dụng: {money(receipt.creditAmount!)}</small>}</td></>}<td><div className="purchase-actions">{writable && isOwner && receipt.status === "RECEIVED" && Number(receipt.debtAmount) > 0 ? <button type="button" className="purchase-primary" onClick={() => setPaymentId(receipt.id)}>Thanh toán</button> : <Link to={`/purchases/receipts/${receipt.id}`}>Xem phiếu</Link>}<ReceiptVoucherButton receiptId={receipt.id} /></div></td></tr>)}</tbody>{finance && order.purchaseReceipts.length > 0 && <tfoot className="purchase-receipts-total"><tr><th scope="row" colSpan={4}>Tổng công nợ đơn mua<small>{received.length} phiếu đã nhận{received.length < order.purchaseReceipts.length ? " · Không tính phiếu đã hủy" : ""}</small></th><td><strong>{money(order.totals.receivedAmount)}</strong></td><td><strong>{money(order.totals.paidAmount)}</strong></td><td><strong>{money(order.totals.debtAmount)}</strong>{Number(order.totals.creditAmount) > 0 && <small>Tín dụng: {money(order.totals.creditAmount!)}</small>}</td><td /></tr></tfoot>}</table>{!order.purchaseReceipts.length && <Empty>Đơn chưa nhận hàng.</Empty>}</div></section>
    {writable && (isOwner || order.status === "DRAFT") && (open || order.status === "DRAFT") && <section className="purchase-panel"><div className="purchase-actions">{["ORDERED", "DRAFT"].includes(order.status) && <button disabled={action.busy || receiving} className="purchase-danger" onClick={() => { setFinishReason(""); setFinish("cancel"); }}>{order.status === "DRAFT" ? "Hủy đơn nháp" : "Hủy đơn đặt mua"}</button>}{order.status === "PARTIALLY_RECEIVED" && order.totals.receivedQty < order.totals.orderedQty && <button disabled={action.busy || receiving} onClick={() => { setFinishReason(""); setFinish("close"); }}>Đóng phần giao thiếu</button>}</div>{finish && <div className="purchase-confirm"><p>{finish === "cancel" ? "Hủy đơn này? Đơn sẽ không thể nhận hàng." : "Đóng phần còn thiếu? Giữ nguyên hàng đã nhận và công nợ, dừng nhận thêm."}</p><Field label="Lý do hủy / đóng phần thiếu *"><textarea required maxLength={1000} value={finishReason} onChange={event => setFinishReason(event.target.value)} /></Field><div className="purchase-actions"><button disabled={action.busy} onClick={() => setFinish(null)}>Quay lại</button><button className="purchase-danger" disabled={action.busy || !finishReason.trim()} onClick={() => void action.run(async () => { await purchasesApi.finishOrder(id, finish, finishReason.trim()); setFinish(null); result.reload(); })}>Xác nhận {finish === "cancel" ? "hủy đơn" : "đóng phần thiếu"}</button></div></div>}<ErrorBox error={action.error} /></section>}
    <OrderEvidence order={order} />
  </>;
}
