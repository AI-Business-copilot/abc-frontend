import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { sellingPriceApi, type PricePreview, type SellingPriceDetail, type SellingPriceEvent, type SellingPricePolicy } from "@/api/selling-price-policy";
import { usePermissions } from "@/hooks/use-permissions";
import { SellingPriceNumberInput } from "./selling-price-number-input";
import { priceValidationMessages, sellingPriceNumberRules, validateSellingPriceInputs } from "./selling-price-validation";

const money = (value: string | number | null) => value === null ? "—" : Number(value).toLocaleString("vi-VN", { maximumFractionDigits: 2 }) + " đ";
const emptyPolicy: SellingPricePolicy = { mode: "MANUAL", automatic: false, rate: null, referenceCost: null, referencePrice: null, supplierId: null, fixedCost: "0", feeRate: "0", targetRate: "0", rounding: "NEAREST_5000" };
const inputClass = "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-emerald-800 focus:ring-2 focus:ring-emerald-100 disabled:bg-gray-50";
const modes: Record<SellingPricePolicy["mode"], string> = {
  MANUAL: "Giữ giá hiện tại",
  SUPPLIER: "Theo giá nhà cung cấp",
  MARKUP: "Tính giá theo tiền nhập",
  MARGIN: "Tính lãi theo tỷ lệ trên giá bán",
  COST_PLUS: "Tính thêm chi phí và phí bán hàng",
};
const modeDescriptions: Record<SellingPricePolicy["mode"], string> = {
  MANUAL: "Bạn tự quyết định khi nào đổi giá.",
  MARKUP: "Ví dụ: nhập 100.000đ, cộng 25%, bán 125.000đ.",
  SUPPLIER: "Dùng giá bán đề xuất từ nhà cung cấp bạn chọn.",
  MARGIN: "Ví dụ: nhập 100.000đ, lãi 20% trên giá bán thì bán 125.000đ.",
  COST_PLUS: "Tính giá để bù tiền nhập, chi phí thêm, phí và mức lãi mong muốn.",
};
const basicModes = ["MANUAL", "MARKUP", "SUPPLIER"] as const;
const advancedModes = ["MARGIN", "COST_PLUS"] as const;
const statuses: Record<string, string> = { CONFIGURED: "Đã lưu cách tính", APPLIED: "Đã áp dụng", PENDING: "Chờ bạn duyệt", KEPT: "Giữ giá cũ", BLOCKED: "Cần bổ sung dữ liệu" };

function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block text-sm font-medium text-gray-700">{label}{children}</label>;
}

export function SellingPricePolicyDialog({ variantId, sku, productName, sellingPrice, costPrice, disabled = false, onPriceApplied }: {
  variantId: string; sku: string; productName?: string; sellingPrice: number; costPrice: number; disabled?: boolean; onPriceApplied: (price: number) => void;
}) {
  const { can } = usePermissions();
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<SellingPriceDetail | null>(null);
  const [policy, setPolicy] = useState<SellingPricePolicy>({ ...emptyPolicy });
  const [cost, setCost] = useState(() => String(costPrice));
  const [useTrialCost, setUseTrialCost] = useState(false);
  const [preview, setPreview] = useState<PricePreview | null>(null);
  const [applyNow, setApplyNow] = useState(false);
  const [listPrice, setListPrice] = useState("");
  const [discountRate, setDiscountRate] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [editingSeparate, setEditingSeparate] = useState(false);
  const [deriveChecked, setDeriveChecked] = useState(false);
  const dialog = useRef<HTMLElement>(null);
  const operation = useRef(false);
  const titleId = useId();
  const canManage = Boolean(data?.canManage && can("products.manage"));
  const canEditPricing = canManage && (data?.policySource !== "STORE" || editingSeparate);
  const manual = policy.mode === "MANUAL";
  const advanced = policy.mode === "MARGIN" || policy.mode === "COST_PLUS";
  const previewPrice = preview?.calculation.price ?? null;
  const pendingEvents = data?.events.filter(event => event.status === "PENDING") ?? [];
  const numberRules = sellingPriceNumberRules(policy, deriveChecked);
  const inputErrors = validateSellingPriceInputs(policy, { cost, listPrice, discountRate });
  const deriveErrors = validateSellingPriceInputs(policy, { cost, listPrice, discountRate }, true);
  const displayedErrors = deriveChecked ? { ...inputErrors, ...deriveErrors } : inputErrors;
  const validationMessages = priceValidationMessages(displayedErrors);
  const hasInputErrors = priceValidationMessages(inputErrors).length > 0;

  useEffect(() => {
    if (!open) return;
    let active = true;
    const previous = document.activeElement as HTMLElement | null;
    setData(null); setPreview(null); setApplyNow(false); setError(""); setNotice("");
    setListPrice(""); setDiscountRate("");
    setUseTrialCost(false);
    setEditingSeparate(false);
    setDeriveChecked(false);
    sellingPriceApi.detail(variantId).then(value => {
      if (!active) return;
      setData(value);
      setPolicy(value.policy ?? { ...emptyPolicy, referencePrice: String(sellingPrice) });
      setCost(value.latestCost ?? String(costPrice));
    }).catch(err => { if (active) setError(err instanceof Error ? err.message : "Không tải được thiết lập giá bán."); });
    dialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => { active = false; previous?.focus(); };
  }, [open, variantId, costPrice]);

  const change = (patch: Partial<SellingPricePolicy>) => {
    setPolicy(current => ({ ...current, ...patch })); setPreview(null); setNotice(""); setApplyNow(false);
    if (patch.mode !== undefined) setDeriveChecked(false);
  };
  const run = async (work: () => Promise<void>) => {
    if (operation.current) return;
    operation.current = true; setBusy(true); setError(""); setNotice("");
    try { await work(); } catch (err) { setError(err instanceof Error ? err.message : "Không thể cập nhật thiết lập giá."); }
    finally { operation.current = false; setBusy(false); }
  };
  const inspect = (deriveRate = false) => {
    setDeriveChecked(deriveRate);
    if (priceValidationMessages(deriveRate ? deriveErrors : inputErrors).length) return;
    return run(async () => {
      const result = await sellingPriceApi.preview(variantId, {
        policy: { ...policy, deriveRate }, cost: cost || "0",
        ...(listPrice !== "" && discountRate !== "" ? { listPrice, discountRate } : {}),
      });
      setPolicy(result.policy); setPreview(result); setDeriveChecked(false);
    });
  };
  const save = () => run(async () => {
    if (!data || validationMessages.length > 0) return;
    if (applyNow && previewPrice === null) throw new Error("Xem trước lại giá trước khi áp dụng.");
    const saved = await sellingPriceApi.save(variantId, { policy, cost: cost || "0", expectedFingerprint: data.fingerprint, applyNow });
    setData(saved); setPolicy(saved.policy ?? emptyPolicy);
    setEditingSeparate(false);
    if (!useTrialCost) setCost(saved.latestCost ?? String(costPrice));
    if (applyNow) onPriceApplied(Number(saved.basePrice));
    setApplyNow(false); setPreview(null);
    setNotice(`Đã lưu thiết lập giá riêng cho mặt hàng này. ${applyNow ? "Đã đổi giá bán sang" : "Giá bán vẫn là"} ${money(saved.basePrice)}. ${saved.policy?.automatic ? "Đã bật tự cập nhật giá cho các lần tiếp theo." : "Chưa bật tự động đổi giá."} Thông tin sản phẩm khác vẫn lưu bằng nút Lưu thay đổi ở màn trước.`);
  });
  const review = (eventId: string, apply: boolean, fingerprint: string) => run(async () => {
    const saved = await sellingPriceApi.review(variantId, eventId, apply, fingerprint);
    setData(saved); setPolicy(saved.policy ?? emptyPolicy); setPreview(null); setApplyNow(false);
    setDeriveChecked(false);
    if (!useTrialCost) setCost(saved.latestCost ?? String(costPrice));
    if (apply) onPriceApplied(Number(saved.basePrice));
    setNotice(`${apply ? "Đã áp dụng giá bán" : "Đã giữ giá hiện tại"}: ${money(saved.basePrice)}. Đơn bán đã lưu vẫn giữ đơn giá cũ.`);
  });
  const loadHistory = (offset: number) => run(async () => {
    const page = await sellingPriceApi.detail(variantId, offset);
    // Paging history must not replace the fingerprint of an unsaved policy form.
    setData(current => current ? { ...current, events: page.events, offset: page.offset } : page);
  });
  const useStoreDefault = () => run(async () => {
    if (!data) return;
    const saved = await sellingPriceApi.inherit(variantId, data.fingerprint);
    setData(saved); setPolicy(saved.policy ?? emptyPolicy); setEditingSeparate(false);
    setDeriveChecked(false);
    setCost(saved.latestCost ?? String(costPrice)); setUseTrialCost(false); setPreview(null); setApplyNow(false);
    setNotice(`Đã dùng lại thiết lập chung của cửa hàng. Giá đang bán vẫn là ${money(saved.basePrice)}.`);
  });
  const close = () => { if (!operation.current) setOpen(false); };

  const modeChoice = (mode: SellingPricePolicy["mode"]) => <label key={mode} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 transition-colors ${policy.mode === mode ? "border-emerald-700 bg-emerald-50 ring-1 ring-emerald-700" : "border-gray-200 bg-white hover:border-emerald-300"}`}>
    <input type="radio" name={`${titleId}-mode`} value={mode} checked={policy.mode === mode} onChange={() => change({ mode })} className="mt-1 accent-emerald-800" />
    <span><span className="block font-semibold text-gray-900">{modes[mode]}</span><span className="mt-1 block text-xs leading-relaxed text-gray-600">{modeDescriptions[mode]}</span></span>
  </label>;

  const historyEvent = (event: SellingPriceEvent, actionable = false) => <li key={event.id} className={`rounded-xl border p-4 ${actionable ? "border-amber-200 bg-white" : "border-gray-200"}`}>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <b>{event.sourceType === "PURCHASE_RECEIPT" ? "Nhận hàng" : event.sourceType === "SUPPLIER_IMPORT" ? "Giá nhà cung cấp đề xuất" : event.sourceType === "GLOBAL_CONFIGURATION" ? "Áp dụng giá từ thiết lập chung" : event.sourceType === "STORE_INHERITANCE" ? "Dùng lại thiết lập chung" : "Thiết lập giá riêng"}</b>
      <span className={`rounded-full px-2.5 py-1 text-xs font-medium ${event.status === "PENDING" ? "bg-amber-100 text-amber-900" : "bg-gray-100 text-gray-700"}`}>{statuses[event.status] ?? event.status}</span>
    </div>
    {event.status === "CONFIGURED" ? <p className="mt-2 font-semibold">Giữ giá {money(event.decision.oldPrice)}{event.decision.price !== null ? ` · Giá tính thử: ${money(event.decision.price)}` : ""}</p> : <p className="mt-2 text-base font-semibold">{money(event.decision.oldPrice)} → {event.decision.price !== null ? money(event.decision.price) : "Giữ giá hiện tại"}</p>}
    <p className="mt-1 text-xs text-gray-600">{modes[event.decision.policy.mode]} · {new Date(event.createdAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })}</p>
    {event.status === "CONFIGURED" && <p className="mt-1 text-xs text-gray-500">Chỉ lưu cách tính; chưa áp dụng giá tính thử.</p>}
    <details className="mt-3 text-xs text-gray-500">
      <summary className="cursor-pointer font-medium">Xem cách tính và thông tin ghi nhận</summary>
      <div className="mt-2 space-y-1 leading-relaxed">
        <p>{event.decision.formula || event.decision.notice}</p>
        <p className="break-all">Nguồn: {event.sourceId}</p>
        <p>Giá nhập: {money(event.decision.cost)} · Số lượng: {event.decision.quantity} · Phiên bản thiết lập: {event.policyVersion}</p>
        <p>Người ghi nhận: {event.createdBy ?? "Chưa có dữ liệu"}</p>
        {event.reviewedAt && <p>Duyệt: {new Date(event.reviewedAt).toLocaleString("vi-VN", { timeZone: "Asia/Ho_Chi_Minh" })} · {event.reviewedBy}</p>}
      </div>
    </details>
    {actionable && canManage && <div className="mt-3 flex flex-wrap gap-2">
      <button type="button" disabled={busy || event.decision.price === null} className="rounded-lg bg-emerald-800 px-3 py-2 font-semibold text-white disabled:opacity-50" onClick={() => void review(event.id, true, event.expectedFingerprint)}>Áp dụng giá {money(event.decision.price)}</button>
      <button type="button" disabled={busy} className="rounded-lg border border-gray-300 px-3 py-2 font-medium disabled:opacity-50" onClick={() => void review(event.id, false, event.expectedFingerprint)}>Giữ giá hiện tại</button>
    </div>}
  </li>;

  if (!can("finance.read")) return null;

  return <>
    <button type="button" disabled={disabled} className="rounded border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-xs font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50" onClick={() => setOpen(true)}>Thiết lập giá riêng</button>
    {open && createPortal(<div className="fixed inset-0 z-[120] flex justify-end bg-black/50" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
      <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex h-full w-full max-w-4xl flex-col overflow-hidden bg-white text-left text-sm font-normal text-gray-800 shadow-2xl sm:rounded-l-2xl" onKeyDown={event => {
        event.stopPropagation();
        if (event.key === "Escape") { event.preventDefault(); close(); }
        if (event.key === "Tab") {
          const controls = Array.from(dialog.current?.querySelectorAll<HTMLElement>('button, input, select, summary, [tabindex="0"]') ?? [])
            .filter(control => !control.matches(':disabled, [tabindex="-1"]') && control.getClientRects().length > 0);
          if (!controls.length) return;
          const first = controls[0], last = controls[controls.length - 1];
          if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
          else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
        }
      }}>
        <header className="flex items-start justify-between gap-4 border-b px-5 py-4 sm:px-7">
          <div className="min-w-0"><h2 id={titleId} className="text-xl font-bold text-emerald-950">Thiết lập giá của mặt hàng</h2>{productName && <p className="mt-1 break-words font-medium text-gray-800">{productName}</p>}<p className="mt-1 break-all text-xs text-gray-500">Mã mặt hàng: {sku} · Chỉ áp dụng cho mặt hàng này</p></div>
          <button type="button" disabled={busy} onClick={close} className="shrink-0 rounded-lg px-3 py-2 font-medium hover:bg-gray-100 disabled:opacity-50">Đóng</button>
        </header>
        <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5 sm:p-7">
          {error && <p role="alert" className="rounded-xl bg-red-50 p-4 text-red-700">{error}<button type="button" disabled={busy} className="ml-3 underline" onClick={() => void run(async () => { const value = await sellingPriceApi.detail(variantId); setData(value); setPolicy(value.policy ?? { ...emptyPolicy, referencePrice: String(sellingPrice) }); setCost(value.latestCost ?? String(costPrice)); setUseTrialCost(false); setDeriveChecked(false); setPreview(null); setApplyNow(false); })}>Tải lại dữ liệu</button></p>}
          {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 leading-relaxed text-emerald-900">{notice}</p>}
          {data && canEditPricing && validationMessages.length > 0 && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800"><p className="font-semibold">Cần sửa thông tin trước khi tính giá hoặc lưu.</p><ul className="mt-2 list-disc space-y-1 pl-5">{validationMessages.map(message => <li key={message}>{message}</li>)}</ul></div>}
          {!data && !error && <p role="status">Đang tải thiết lập giá…</p>}
          {data && <>
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-emerald-950 p-5 text-white">
              <div><p className="text-sm text-emerald-100">Giá đang bán đã lưu</p><p className="mt-1 text-3xl font-bold tabular-nums">{money(data.basePrice)}</p></div>
              <div className="space-y-2"><p className="font-medium">{modes[data.policy?.mode ?? "MANUAL"]}</p><span className="inline-block rounded-full bg-white/15 px-3 py-1 text-xs">{data.policy?.automatic ? "Đang bật tự cập nhật giá" : "Bạn quyết định khi đổi giá"}</span></div>
            </div>
            {!canManage && <p className="rounded-xl bg-amber-50 p-4 text-amber-900">Chỉ chủ cửa hàng có quyền quản lý sản phẩm được thay đổi thiết lập hoặc duyệt giá.</p>}
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-gray-200 bg-gray-50 p-4">
              <div><p className="font-semibold text-gray-900">{data.policySource === "STORE" ? "Đang dùng thiết lập chung của cửa hàng" : data.policySource === "CUSTOM" ? "Đang dùng thiết lập riêng cho mặt hàng này" : "Chưa có thiết lập giá cho mặt hàng"}</p><p className="mt-1 text-xs text-gray-500">{data.policySource === "STORE" ? "Thay đổi thiết lập chung sẽ áp dụng cho mặt hàng này. Bạn có thể đặt cách tính riêng khi cần." : "Thiết lập riêng được ưu tiên và được giữ nguyên khi cửa hàng thay đổi cách tính chung."}</p></div>
              {data.policySource === "STORE" && canManage && !editingSeparate && <button type="button" disabled={busy} className="rounded-lg border border-emerald-300 bg-white px-3 py-2 font-semibold text-emerald-900 disabled:opacity-50" onClick={() => setEditingSeparate(true)}>Đặt riêng cho món này</button>}
              {data.policySource === "STORE" && editingSeparate && <button type="button" disabled={busy} className="rounded-lg border bg-white px-3 py-2 disabled:opacity-50" onClick={() => { setPolicy(data.policy ?? emptyPolicy); setEditingSeparate(false); setDeriveChecked(false); setPreview(null); setApplyNow(false); }}>Hủy đặt riêng</button>}
              {data.policySource === "CUSTOM" && data.hasStorePolicy && canManage && <button type="button" disabled={busy} className="rounded-lg border border-emerald-300 bg-white px-3 py-2 font-semibold text-emerald-900 disabled:opacity-50" onClick={() => void useStoreDefault()}>Dùng lại thiết lập chung</button>}
            </div>
            {pendingEvents.length > 0 && <section aria-labelledby={`${titleId}-pending`} className="space-y-3 rounded-2xl border border-amber-200 bg-amber-50 p-4">
              <div><h3 id={`${titleId}-pending`} className="font-bold text-amber-950">Có đề xuất giá chờ bạn duyệt</h3><p className="mt-1 text-xs text-amber-900">Giá đang bán được giữ nguyên cho đến khi bạn áp dụng. Hiển thị đề xuất trong trang lịch sử đang xem.</p></div>
              <ul className="space-y-3">{pendingEvents.map(event => historyEvent(event, true))}</ul>
            </section>}

            <fieldset disabled={busy || !canEditPricing} className="min-w-0 space-y-4">
              <legend className="mb-3 text-base font-bold text-gray-900">1. Bạn muốn đặt giá theo cách nào?</legend>
              <div className="grid gap-3 sm:grid-cols-3">{basicModes.map(modeChoice)}</div>
              <details open={advanced} className="rounded-xl border border-gray-200 p-4">
                <summary className="cursor-pointer font-medium text-emerald-900">Cách tính nâng cao{advanced ? ` · ${modes[policy.mode]}` : ""}</summary>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">{advancedModes.map(modeChoice)}</div>
              </details>
            </fieldset>

            {manual ? <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-5">
              <h3 className="font-bold text-emerald-950">Tiếp tục bán với giá {money(data.basePrice)}</h3>
              <p className="mt-2 leading-relaxed text-emerald-900">Giá nhập thay đổi sẽ không tự đổi giá bán. Khi muốn sửa giá, bạn nhập tại ô Giá bán lẻ ở màn trước và bấm Lưu thay đổi.</p>
            </div> : <>
              <fieldset disabled={busy || !canEditPricing} className="min-w-0 space-y-4 rounded-2xl border border-gray-200 p-4 sm:p-5">
                <legend className="px-1 text-base font-bold text-gray-900">2. Nhập thông tin để tính giá</legend>
                {policy.mode === "SUPPLIER" && <Field label="Nhà cung cấp dùng để lấy giá bán">
                  <select className={inputClass} value={policy.supplierId ?? ""} onChange={event => change({ supplierId: event.target.value || null })}><option value="">Chọn nhà cung cấp của mặt hàng này</option>{data.suppliers.map(supplier => <option key={supplier.id} value={supplier.id}>{supplier.name}</option>)}</select>
                  <small className="mt-2 block leading-relaxed text-gray-500">Dùng nguyên giá bán do nhà cung cấp này đề xuất. Giá từ nhà cung cấp khác sẽ không tự ghi đè.</small>
                </Field>}
                <div className="space-y-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-medium text-gray-700">Tiền nhập một sản phẩm</p><span className="rounded-full bg-emerald-100 px-2.5 py-1 text-xs font-medium text-emerald-900">Đã lấy tự động</span></div>
                  <p className="text-2xl font-bold tabular-nums text-emerald-950">{money(data.latestCost ?? costPrice)}</p>
                  <p className="text-xs leading-relaxed text-gray-600">{data.latestCost !== null ? `Lấy từ phiếu nhận hàng gần nhất${data.latestReceiptCode ? ` (${data.latestReceiptCode})` : ""}.` : `Chưa có giá từ phiếu nhận hàng; đang dùng giá vốn hiện tại của sản phẩm (${money(costPrice)}).`}</p>
                  <button type="button" aria-expanded={useTrialCost} aria-controls={`${titleId}-trial-cost`} className="text-sm font-medium text-emerald-900 underline underline-offset-2" onClick={() => { setUseTrialCost(current => !current); setCost(data.latestCost ?? String(costPrice)); setPreview(null); setApplyNow(false); }}>{useTrialCost ? "Dùng lại tiền nhập tự động" : "Nhập giá khác để tính thử"}</button>
                  {useTrialCost && <div id={`${titleId}-trial-cost`} className="space-y-2 border-t border-emerald-100 pt-3"><Field label="Tiền nhập dùng để tính thử (đ)"><SellingPriceNumberInput rules={numberRules.cost} error={inputErrors.cost} className={inputClass} value={cost} onChange={event => { setCost(event.target.value); setPreview(null); setApplyNow(false); }} /></Field><p className="text-xs text-gray-500">Đang dùng số bạn nhập để tính thử thay cho tiền nhập tự động.</p></div>}
                  <p className="text-xs text-gray-500">Xem và tính thử không thay đổi tồn kho hay giá vốn đã ghi nhận.</p>
                </div>
                {(policy.mode === "MARKUP" || policy.mode === "MARGIN") && <Field label={policy.mode === "MARGIN" ? "Lãi mong muốn trên giá bán (%)" : "Cộng thêm trên tiền nhập (%)"}>
                  <SellingPriceNumberInput rules={numberRules.rate} error={inputErrors.rate} className={inputClass} placeholder={policy.mode === "MARGIN" ? "Ví dụ: 20" : "Ví dụ: 25"} value={policy.rate ?? ""} onChange={event => change({ rate: event.target.value || null })} />
                  <small className="mt-2 block text-gray-500">{modeDescriptions[policy.mode]} Chưa trừ chi phí bán hàng khác.</small>
                </Field>}
                {policy.mode === "COST_PLUS" && <div className="grid gap-4 sm:grid-cols-3">
                  <Field label="Chi phí thêm mỗi sản phẩm (đ)"><SellingPriceNumberInput rules={numberRules.fixedCost} error={inputErrors.fixedCost} className={inputClass} value={policy.fixedCost} onChange={event => change({ fixedCost: event.target.value })} /></Field>
                  <Field label="Tổng phí trên giá bán (%)"><SellingPriceNumberInput rules={numberRules.feeRate} error={inputErrors.feeRate} className={inputClass} value={policy.feeRate} onChange={event => change({ feeRate: event.target.value })} /></Field>
                  <Field label="Lãi mong muốn trên giá bán (%)"><SellingPriceNumberInput rules={numberRules.targetRate} error={inputErrors.targetRate} className={inputClass} value={policy.targetRate} onChange={event => change({ targetRate: event.target.value })} /></Field>
                </div>}
                <details className="rounded-xl bg-gray-50 p-4">
                  <summary className="cursor-pointer font-medium text-emerald-900">Tùy chọn thêm: làm tròn{policy.mode !== "COST_PLUS" ? ", tính tỷ lệ từ giá mẫu" : ""} và chiết khấu</summary>
                  <div className="mt-4 space-y-4">
                    {policy.mode === "SUPPLIER" && <Field label="Khi thiếu giá đề xuất, cộng thêm trên tiền nhập (%)">
                      <SellingPriceNumberInput rules={numberRules.rate} error={inputErrors.rate} className={inputClass} value={policy.rate ?? ""} onChange={event => change({ rate: event.target.value || null })} />
                      <small className="mt-2 block text-gray-500">Có thể để trống. Nếu thiếu cả giá đề xuất và tỷ lệ này, hệ thống giữ giá đang bán.</small>
                    </Field>}
                    {policy.mode !== "COST_PLUS" && <div className="space-y-3">
                      <p className="font-medium">Bạn đã biết một cặp giá nhập và giá bán?</p>
                      <div className="grid gap-3 sm:grid-cols-2"><Field label="Giá nhập mẫu (đ/sản phẩm)"><SellingPriceNumberInput rules={numberRules.referenceCost} error={displayedErrors.referenceCost} className={inputClass} value={policy.referenceCost ?? ""} onChange={event => change({ referenceCost: event.target.value || null })} /></Field><Field label="Giá bán mẫu (đ/sản phẩm)"><SellingPriceNumberInput rules={numberRules.referencePrice} error={displayedErrors.referencePrice} className={inputClass} value={policy.referencePrice ?? ""} onChange={event => change({ referencePrice: event.target.value || null })} /></Field></div>
                      <button type="button" onClick={() => void inspect(true)} className="rounded-lg border border-emerald-200 bg-white px-3 py-2 font-medium text-emerald-900">Tính tỷ lệ từ hai giá mẫu</button>
                      <p className="text-xs leading-relaxed text-gray-500">Nhập 100.000đ, bán 125.000đ tương đương cộng 25% trên tiền nhập hoặc lãi 20% trên giá bán. Dùng giá mẫu chưa làm tròn và giá nhập lớn hơn 0.</p>
                    </div>}
                    <Field label="Làm tròn giá tự tính"><select className={inputClass} value={policy.rounding} onChange={event => change({ rounding: event.target.value as SellingPricePolicy["rounding"] })}><option value="NONE">Không làm tròn theo bước</option><option value="NEAREST_1000">Về mức 1.000đ gần nhất</option><option value="NEAREST_5000">Về mức 5.000đ gần nhất</option><option value="UP_5000">Luôn làm tròn lên mức 5.000đ tiếp theo</option></select>
                      <small className="mt-2 block leading-relaxed text-gray-500">Làm tròn 1.000đ: 130.769,23đ → 131.000đ. Làm tròn 5.000đ: 137.200đ → 135.000đ; 137.500đ → 140.000đ. Làm tròn có thể giảm tỷ lệ lãi. Giá nhà cung cấp đề xuất được giữ nguyên.</small>
                    </Field>
                    <details className="border-t border-gray-200 pt-3">
                      <summary className="cursor-pointer font-medium text-emerald-900">Ước tính tiền nhập sau chiết khấu nhà cung cấp</summary>
                      <div className="mt-3 grid gap-3 sm:grid-cols-2"><Field label="Giá niêm yết nhà cung cấp (đ)"><SellingPriceNumberInput rules={numberRules.listPrice} error={inputErrors.listPrice} className={inputClass} value={listPrice} onChange={event => { setListPrice(event.target.value); setPreview(null); setApplyNow(false); }} /></Field><Field label="Chiết khấu (%)"><SellingPriceNumberInput rules={numberRules.discountRate} error={inputErrors.discountRate} className={inputClass} value={discountRate} onChange={event => { setDiscountRate(event.target.value); setPreview(null); setApplyNow(false); }} /></Field></div>
                      <p className="mt-2 text-xs leading-relaxed text-gray-500">Giá sau chiết khấu = giá niêm yết × (1 − chiết khấu). Kết quả chỉ để tham khảo; muốn dùng tính giá bán, chọn Nhập giá khác để tính thử rồi điền kết quả. Không thay giá trên phiếu nhận hàng.</p>
                    </details>
                  </div>
                </details>
                <p className="text-xs text-gray-500">Làm tròn đang chọn: {policy.rounding === "NONE" ? "Không làm tròn theo bước" : policy.rounding === "NEAREST_1000" ? "Về mức 1.000đ gần nhất" : policy.rounding === "UP_5000" ? "Luôn làm tròn lên mức 5.000đ" : "Về mức 5.000đ gần nhất"}.{policy.mode === "SUPPLIER" ? " Chỉ áp dụng khi tự tính từ tiền nhập." : ""}</p>
                {policy.mode === "SUPPLIER" && <p className="rounded-lg bg-amber-50 p-3 text-xs leading-relaxed text-amber-900">Tính thử tại đây dùng tỷ lệ dự phòng và tiền nhập đang chọn. Giá bán nhà cung cấp đề xuất được xử lý khi nhận báo giá hoặc nhận hàng phù hợp.</p>}
                <button type="button" disabled={hasInputErrors} onClick={() => void inspect()} className="w-full rounded-xl border border-emerald-700 bg-emerald-50 px-4 py-3 font-semibold text-emerald-900 hover:bg-emerald-100 disabled:opacity-50 sm:w-auto">{busy ? "Đang xử lý…" : "Tính thử giá bán"}</button>
                {preview && <div aria-live="polite" className="space-y-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4">
                  {previewPrice !== null ? <>
                    <div><p className="font-medium text-emerald-900">Giá bán đề xuất{policy.mode === "SUPPLIER" ? " theo tỷ lệ dự phòng" : ""}</p><p className="mt-1 text-3xl font-bold tabular-nums text-emerald-950">{money(previewPrice)}</p><p className="mt-2 text-sm text-gray-600">Giá đang bán: {money(data.basePrice)} → {money(previewPrice)}</p></div>
                    <div className="rounded-lg bg-white p-3"><p>Chênh lệch so với tiền nhập: <b>{money(Number(previewPrice) - Number(cost || "0"))}/sản phẩm</b></p><p className="mt-1 text-xs text-gray-500">Chưa trừ chi phí và phí bán hàng.</p></div>
                    {preview.calculation.actualNetRate != null && <p className="text-sm text-emerald-950">Lãi sau các chi phí đã khai báo: <b>{preview.calculation.actualNetRate}% trên giá bán</b>. Mục tiêu: {policy.targetRate}%. Chỉ tính các chi phí bạn đã nhập.</p>}
                  </> : <p className="font-medium text-amber-900">{preview.calculation.notice}</p>}
                  {preview.reverseCost !== null && <p>Tiền nhập dự kiến sau chiết khấu: <b>{money(preview.reverseCost)}</b>. Chọn Nhập giá khác để tính thử nếu muốn dùng số này.</p>}
                  {previewPrice !== null && <details className="text-xs leading-relaxed text-gray-600"><summary className="cursor-pointer font-medium">Xem cách tính chi tiết</summary><div className="mt-2 space-y-2"><p>{preview.calculation.formula}</p><p>Trước làm tròn: {money(preview.calculation.rawPrice)}</p><p>Chênh lệch trên tiền nhập: {preview.calculation.actualMarkup ?? "—"}% · Chênh lệch trên giá bán: {preview.calculation.actualMargin ?? "—"}%</p><p>{preview.calculation.notice}</p></div></details>}
                </div>}
              </fieldset>

              <fieldset disabled={busy || !canEditPricing} className="min-w-0 space-y-4 rounded-2xl border border-gray-200 p-4 sm:p-5">
                <legend className="px-1 text-base font-bold text-gray-900">3. Khi có giá nhập hoặc báo giá mới</legend>
                <label className="flex cursor-pointer items-start gap-3"><input type="radio" name={`${titleId}-automatic`} checked={!policy.automatic} onChange={() => change({ automatic: false })} className="mt-1 accent-emerald-800" /><span><b className="block">Để tôi duyệt trước khi đổi giá</b><small className="mt-1 block text-gray-500">Giữ giá đang bán, tạo đề xuất để bạn xem và quyết định.</small></span></label>
                <label className="flex cursor-pointer items-start gap-3"><input type="radio" name={`${titleId}-automatic`} checked={policy.automatic} onChange={() => change({ automatic: true })} className="mt-1 accent-emerald-800" /><span><b className="block">Tự cập nhật giá theo cách tính đã lưu</b><small className="mt-1 block text-gray-500">Áp dụng khi xác nhận nhận hàng hoặc nhận giá nhà cung cấp phù hợp.</small></span></label>
                <div className="space-y-3 border-t border-gray-200 pt-4">
                  <p className="font-semibold">Trong lần lưu này</p>
                  <label className="flex cursor-pointer items-start gap-3"><input type="radio" name={`${titleId}-apply`} checked={!applyNow} onChange={() => setApplyNow(false)} className="mt-1 accent-emerald-800" /><span>Chỉ lưu cách tính, giữ giá đang bán {money(data.basePrice)}.</span></label>
                  <label className={`flex items-start gap-3 ${previewPrice === null ? "text-gray-400" : "cursor-pointer"}`}><input type="radio" name={`${titleId}-apply`} disabled={previewPrice === null} checked={applyNow} onChange={() => setApplyNow(true)} className="mt-1 accent-emerald-800" /><span>{previewPrice !== null ? `Lưu và đổi giá ngay sang ${money(previewPrice)}.` : "Tính thử giá bán để có thể đổi giá ngay."}</span></label>
                  <p className="text-xs text-gray-500">Đơn bán đã lưu vẫn giữ đơn giá cũ.</p>
                </div>
              </fieldset>
            </>}

            <details className="rounded-xl border border-gray-200 p-4">
              <summary className="cursor-pointer font-semibold text-gray-800">Lịch sử thay đổi giá và thông tin thiết lập</summary>
              <div className="mt-4 space-y-3">
                <p className="text-xs leading-relaxed text-gray-500">Phiên bản thiết lập: {data.version || "Chưa thiết lập"}. Lịch sử bắt đầu từ khi sử dụng tính năng này.</p>
                <ul className="space-y-3">{data.events.map(event => historyEvent(event))}</ul>
                {!data.events.length && <p className="text-gray-500">Chưa có thay đổi nào được ghi nhận.</p>}
                <div className="flex items-center justify-between gap-3"><button type="button" disabled={busy || !data.offset} className="rounded-lg border px-3 py-2 disabled:opacity-40" onClick={() => void loadHistory(Math.max(0, data.offset - 20))}>Mới hơn</button><span className="text-xs text-gray-500">Trang {Math.floor(data.offset / 20) + 1}</span><button type="button" disabled={busy || data.events.length < 20} className="rounded-lg border px-3 py-2 disabled:opacity-40" onClick={() => void loadHistory(data.offset + 20)}>Cũ hơn</button></div>
              </div>
            </details>
          </>}
        </div>
        <footer className="flex flex-col gap-3 border-t bg-gray-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7">
          <div aria-live="polite" className="min-w-0"><p className="font-semibold text-gray-900">{data ? applyNow && previewPrice !== null ? `Giá sau khi lưu: ${money(previewPrice)}` : `Giữ giá đang bán: ${money(data.basePrice)}` : "Thiết lập riêng cho mặt hàng này"}</p><p className="mt-1 text-xs leading-relaxed text-gray-500">Lưu tại đây có hiệu lực riêng. Thông tin sản phẩm khác vẫn lưu ở màn trước.</p></div>
          <button type="button" disabled={busy || !canEditPricing || !data || validationMessages.length > 0 || (applyNow && previewPrice === null)} onClick={() => void save()} className="shrink-0 rounded-xl bg-emerald-900 px-5 py-3 font-semibold text-white hover:bg-emerald-800 disabled:opacity-50">{busy ? "Đang xử lý…" : data?.policySource === "STORE" && !editingSeparate ? "Đang dùng thiết lập chung" : applyNow && previewPrice !== null ? `Áp dụng giá ${money(previewPrice)}` : manual ? "Lưu: giữ giá hiện tại" : "Lưu cách tính riêng"}</button>
        </footer>
      </section>
    </div>, document.body)}
  </>;
}
