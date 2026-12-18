import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { sellingPriceApi, type SellingPricePolicy, type StoreSellingPriceDetail, type StoreSellingPricePreview } from "@/api/selling-price-policy";
import { usePermissions } from "@/hooks/use-permissions";
import { SellingPriceNumberInput } from "./selling-price-number-input";
import { priceValidationMessages, sellingPriceNumberRules, validateSellingPriceInputs } from "./selling-price-validation";

const money = (value: string | null) => value === null ? "—" : `${Number(value).toLocaleString("vi-VN", { maximumFractionDigits: 2 })} đ`;
const initialPolicy: SellingPricePolicy = { mode: "MARKUP", automatic: false, rate: null, referenceCost: null, referencePrice: null, supplierId: null, fixedCost: "0", feeRate: "0", targetRate: "0", rounding: "UP_5000" };
function policyForEditing(saved: SellingPricePolicy | null): SellingPricePolicy {
  if (!saved) return { ...initialPolicy };
  if (saved.mode === "MANUAL" || saved.mode === "MARKUP" || saved.mode === "MARGIN") {
    return { ...saved, rounding: "UP_5000" };
  }
  return { ...saved };
}
const inputClass = "mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 outline-none focus:border-emerald-800 focus:ring-2 focus:ring-emerald-100 disabled:bg-gray-50";
const modeLabels: Record<SellingPricePolicy["mode"], string> = {
  MANUAL: "Tôi tự đặt giá từng món", MARKUP: "Cộng phần trăm trên tiền nhập", SUPPLIER: "Theo giá nhà cung cấp",
  MARGIN: "Lãi theo tỷ lệ trên giá bán", COST_PLUS: "Tính thêm chi phí và phí bán hàng",
};
const roundingLabels: Record<SellingPricePolicy["rounding"], string> = {
  NONE: "Không làm tròn theo bước", NEAREST_1000: "Về mức 1.000đ gần nhất", NEAREST_5000: "Về mức 5.000đ gần nhất", UP_5000: "Làm tròn lên mức 5.000đ",
};
type PreviewStatus = StoreSellingPricePreview["rows"][number]["status"];
const rowLabels: Record<PreviewStatus, string> = {
  CUSTOM: "Giữ thiết lập riêng", KEEP: "Tự đặt giá từng món", SUPPLIER_MISMATCH: "Chưa liên kết nhà cung cấp",
  MISSING_COST: "Thiếu tiền nhập hoặc đang 0đ", REVIEW: "Cần xem xét giá",
  BLOCKED: "Chưa thể tính giá", UNCHANGED: "Giá không đổi", CHANGE: "Sẽ đổi giá",
};
function Field({ label, children }: { label: string; children: ReactNode }) {
  return <label className="block font-medium text-gray-700">{label}{children}</label>;
}

export function SellingPriceDefaultsDialog({ onClose, onSaved }: { onClose: () => void; onSaved: (message: string) => void }) {
  const { can } = usePermissions();
  const [data, setData] = useState<StoreSellingPriceDetail | null>(null);
  const [policy, setPolicy] = useState<SellingPricePolicy>({ ...initialPolicy });
  const [preview, setPreview] = useState<StoreSellingPricePreview | null>(null);
  const [applyNow, setApplyNow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [page, setPage] = useState(0);
  const [keyword, setKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState<PreviewStatus | "ALL">("ALL");
  const dialog = useRef<HTMLElement>(null);
  const operation = useRef(false);
  const titleId = useId();
  const canManage = Boolean(data?.canManage && can("products.manage") && can("finance.read"));
  const legacyMode = policy.mode === "SUPPLIER" || policy.mode === "COST_PLUS";
  const numberRules = sellingPriceNumberRules(policy);
  const inputErrors = validateSellingPriceInputs(policy);
  const validationMessages = priceValidationMessages(inputErrors);
  const hasInputErrors = validationMessages.length > 0;
  const canSave = canManage && !legacyMode && !hasInputErrors;

  useEffect(() => {
    let active = true;
    const previous = document.activeElement as HTMLElement | null;
    sellingPriceApi.storeDetail().then(value => {
      if (!active) return;
      setData(value); setPolicy(policyForEditing(value.policy));
    }).catch(err => { if (active) setError(err instanceof Error ? err.message : "Không tải được thiết lập giá chung."); });
    dialog.current?.querySelector<HTMLButtonElement>("button")?.focus();
    return () => { active = false; previous?.focus(); };
  }, []);

  const close = () => { if (!operation.current) onClose(); };
  const change = (patch: Partial<SellingPricePolicy>) => {
    setPolicy(current => ({ ...current, ...patch })); setPreview(null); setApplyNow(false); setNotice(""); setPage(0);
  };
  const changeMode = (mode: "MANUAL" | "MARKUP" | "MARGIN") => {
    // Percentages on cost and on selling price have different meanings; ask for a new rate.
    change({ mode, rate: null, automatic: mode === "MANUAL" ? false : policy.automatic,
      supplierId: null, referenceCost: null, referencePrice: null, fixedCost: "0", feeRate: "0", targetRate: "0" });
  };
  const run = async (work: () => Promise<void>) => {
    if (operation.current) return;
    operation.current = true; setBusy(true); setError(""); setNotice("");
    try { await work(); } catch (err) { setError(err instanceof Error ? err.message : "Không thể lưu thiết lập giá chung."); }
    finally { operation.current = false; setBusy(false); }
  };
  const inspect = () => run(async () => {
    if (hasInputErrors) return;
    setPreview(null); setApplyNow(false);
    const result = await sellingPriceApi.storePreview(policy);
    setPolicy(result.policy); setPreview(result); setPage(0); setKeyword(""); setStatusFilter("ALL");
  });
  const save = () => run(async () => {
    if (!data || hasInputErrors) return;
    if (legacyMode) throw new Error("Chọn cách tính chung theo phần trăm hoặc tự đặt giá. Thiết lập nhà cung cấp và chi phí được điều chỉnh riêng ở từng món.");
    if (applyNow && (!preview || preview.summary.changes === 0)) throw new Error("Xem trước giá mới trước khi áp dụng.");
    const result = await sellingPriceApi.storeSave({ policy, expectedFingerprint: data.fingerprint, applyNow,
      ...(applyNow && preview ? { expectedDigest: preview.digest } : {}) });
    const message = applyNow
      ? `Đã lưu thiết lập chung và cập nhật giá cho ${result.applied} mặt hàng. Các món đặt riêng, thiếu dữ liệu hoặc cần xem xét được giữ nguyên.`
      : policy.mode === "MANUAL"
        ? "Đã lưu cách tự đặt giá từng món. Giữ nguyên toàn bộ giá đang bán và không tự đổi giá khi nhận hàng."
        : "Đã lưu cách tính chung, giữ nguyên toàn bộ giá đang bán. Mỗi món sẽ tính theo tiền nhập riêng khi có lần nhận hàng mới.";
    setData(result.detail); setPolicy(result.detail.policy ?? { ...initialPolicy });
    setPreview(null); setApplyNow(false); setNotice(message); onSaved(message);
  });
  const filteredRows = preview?.rows.filter(row =>
    (statusFilter === "ALL" || row.status === statusFilter)
    && `${row.name} ${row.sku}`.toLocaleLowerCase("vi-VN").includes(keyword.trim().toLocaleLowerCase("vi-VN"))) ?? [];
  const pageRows = filteredRows.slice(page * 20, (page + 1) * 20);
  const otherBlocked = preview ? preview.summary.blocked - preview.summary.missingCost - preview.summary.review : 0;

  return createPortal(<div className="fixed inset-0 z-[120] flex justify-end bg-black/50" onMouseDown={event => { if (event.target === event.currentTarget) close(); }}>
    <section ref={dialog} role="dialog" aria-modal="true" aria-labelledby={titleId} className="flex h-full w-full max-w-5xl flex-col overflow-hidden bg-white text-sm text-gray-800 shadow-2xl sm:rounded-l-2xl" onKeyDown={event => {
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
        <div><h2 id={titleId} className="text-xl font-bold text-emerald-950">Thiết lập giá chung</h2><p className="mt-1 text-gray-600">Lưu một cách tính · Mỗi mặt hàng dùng tiền nhập riêng</p></div>
        <button type="button" disabled={busy} onClick={close} className="rounded-lg px-3 py-2 font-medium hover:bg-gray-100 disabled:opacity-50">Đóng</button>
      </header>
      <div className="min-h-0 flex-1 space-y-6 overflow-y-auto p-5 sm:p-7">
        {error && <div role="alert" className="rounded-xl bg-red-50 p-4 text-red-800"><p>{error}</p><button type="button" disabled={busy} className="mt-2 underline" onClick={() => void run(async () => { const value = await sellingPriceApi.storeDetail(); setData(value); setPolicy(policyForEditing(value.policy)); setPreview(null); setApplyNow(false); setPage(0); })}>Tải lại thiết lập</button></div>}
        {notice && <p role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 leading-relaxed text-emerald-900">{notice}</p>}
        {data && !legacyMode && hasInputErrors && <div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-4 text-red-800"><p className="font-semibold">Cần sửa thông tin trước khi tính giá hoặc lưu.</p><ul className="mt-2 list-disc space-y-1 pl-5">{validationMessages.map(message => <li key={message}>{message}</li>)}</ul></div>}
        {!data && !error && <p role="status">Đang tải thiết lập và phạm vi áp dụng…</p>}
        {data && <>
          <section aria-labelledby={`${titleId}-scope`} className="space-y-4">
            <div className="rounded-xl bg-emerald-950 p-4 text-white"><h3 id={`${titleId}-scope`} className="font-bold">1. Phạm vi áp dụng</h3><p className="mt-1 text-emerald-100">{data.policy ? `Đang dùng: ${modeLabels[data.policy.mode]}` : "Chưa lưu cách tính chung cho cửa hàng"}</p></div>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-xl border p-4"><p className="text-gray-500">Mặt hàng đang kinh doanh</p><b className="mt-1 block text-2xl">{data.scope.total}</b></div>
              <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4"><p className="text-emerald-900">Trong phạm vi dùng chung</p><b className="mt-1 block text-2xl text-emerald-950">{data.scope.inherited}</b></div>
              <div className="rounded-xl border p-4"><p className="text-gray-500">Giữ thiết lập riêng</p><b className="mt-1 block text-2xl">{data.scope.custom}</b></div>
            </div>
            <p className="text-xs leading-relaxed text-gray-500">Đếm theo từng mã mặt hàng trên toàn cửa hàng, bao gồm mã mới dùng chung. Đây là phạm vi cấu hình; số món thực sự đổi giá sẽ hiện sau khi xem trước. Giữ nguyên các món đặt riêng và bỏ qua món ngừng kinh doanh khi áp dụng giá ngay.</p>
          </section>
          {!canManage && <p className="rounded-xl bg-amber-50 p-4 text-amber-900">Chỉ chủ cửa hàng có quyền quản lý sản phẩm được thay đổi thiết lập giá chung.</p>}
          <fieldset disabled={busy || !canManage} className="min-w-0 space-y-4">
            <legend className="mb-3 text-base font-bold">2. Cách tính chung</legend>
            <div className="grid gap-3 sm:grid-cols-2">{(["MANUAL", "MARKUP"] as const).map(mode => <label key={mode} className={`flex cursor-pointer items-start gap-3 rounded-xl border p-4 ${policy.mode === mode ? "border-emerald-700 bg-emerald-50 ring-1 ring-emerald-700" : "border-gray-200"}`}>
              <input type="radio" name={`${titleId}-mode`} checked={policy.mode === mode} onChange={() => changeMode(mode)} className="mt-1 accent-emerald-800" />
              <span><b className="block">{modeLabels[mode]}</b><small className="mt-1 block leading-relaxed text-gray-600">{mode === "MANUAL" ? "Làm tròn giá đang bán lên mức 5.000đ; bạn tự sửa giá khi cần." : "Mỗi món lấy tiền nhập của chính nó rồi cộng cùng một tỷ lệ."}</small></span>
            </label>)}</div>
            <details open={policy.mode === "MARGIN"} className="rounded-xl border p-4"><summary className="cursor-pointer font-medium text-emerald-900">Cách tính nâng cao</summary><label className="mt-3 flex cursor-pointer items-start gap-3"><input type="radio" name={`${titleId}-mode`} checked={policy.mode === "MARGIN"} onChange={() => changeMode("MARGIN")} className="mt-1 accent-emerald-800" /><span><b className="block">Lãi theo tỷ lệ trên giá bán</b><small className="mt-1 block text-gray-600">Nhập 100.000đ, lãi 20% trên giá bán thì bán 125.000đ. Khác với cộng 20% trên tiền nhập.</small></span></label></details>
            {legacyMode ? <div className="space-y-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-amber-950">
              <p className="font-bold">Đang giữ thiết lập đã lưu trước đây: {modeLabels[policy.mode]}</p>
              <p className="leading-relaxed">Thiết lập này vẫn có hiệu lực. Các thông tin bên dưới chỉ để xem. Chọn một cách tính chung ở trên nếu muốn thay thế; hoặc đóng màn này để giữ nguyên.</p>
              <dl className="grid gap-3 sm:grid-cols-2">
                {policy.mode === "SUPPLIER" ? <><div><dt className="text-xs">Nhà cung cấp</dt><dd className="mt-1 font-semibold">{data.suppliers.find(supplier => supplier.id === policy.supplierId)?.name ?? "Nhà cung cấp đã lưu"}</dd></div><div><dt className="text-xs">Tỷ lệ cộng dự phòng</dt><dd className="mt-1 font-semibold">{policy.rate === null ? "Chưa đặt" : `${policy.rate}%`}</dd></div></> : <><div><dt className="text-xs">Chi phí thêm mỗi sản phẩm</dt><dd className="mt-1 font-semibold">{money(policy.fixedCost)}</dd></div><div><dt className="text-xs">Phí / lãi mục tiêu trên giá bán</dt><dd className="mt-1 font-semibold">{policy.feeRate}% / {policy.targetRate}%</dd></div></>}
                <div><dt className="text-xs">Làm tròn</dt><dd className="mt-1 font-semibold">{roundingLabels[policy.rounding]}</dd></div><div><dt className="text-xs">Khi có giá mới</dt><dd className="mt-1 font-semibold">{policy.automatic ? "Tự cập nhật giá phù hợp" : "Chờ bạn duyệt"}</dd></div>
              </dl>
            </div> : policy.mode === "MANUAL" ? <p className="rounded-xl bg-emerald-50 p-4 text-emerald-900">Khi áp dụng, làm tròn giá đang bán lên bội số 5.000đ. Giá đã tròn giữ nguyên. Không tự đổi giá khi tiền nhập thay đổi.</p> : <div className="space-y-4 rounded-xl border p-4">
              <Field label={policy.mode === "MARGIN" ? "Lãi mong muốn trên giá bán (%)" : "Cộng thêm trên tiền nhập (%)"}><SellingPriceNumberInput rules={numberRules.rate} error={inputErrors.rate} className={inputClass} placeholder={policy.mode === "MARGIN" ? "Ví dụ: 20" : "Ví dụ: 10"} value={policy.rate ?? ""} onChange={event => change({ rate: event.target.value || null })} /><small className="mt-2 block leading-relaxed text-gray-500">{policy.mode === "MARGIN" ? "Nhập 100.000đ, lãi 20% trên giá bán thì bán 125.000đ, trước làm tròn." : "Cùng cộng 10%: món nhập 50.000đ bán 55.000đ; món nhập 100.000đ bán 110.000đ, trước làm tròn."} Chưa trừ chi phí bán hàng khác.</small></Field>
              <div className="rounded-xl bg-gray-50 p-3"><p className="font-medium text-gray-700">Làm tròn giá sau khi tính: Luôn lên bội số 5.000đ</p></div>
            </div>}
          </fieldset>
          {!legacyMode && policy.mode !== "MANUAL" && <fieldset disabled={busy || !canManage} className="min-w-0 space-y-3 rounded-xl border p-4">
            <legend className="px-1 text-base font-bold">3. Khi tiền nhập từng món thay đổi</legend>
            <label className="flex cursor-pointer items-start gap-3"><input type="radio" name={`${titleId}-automatic`} checked={!policy.automatic} onChange={() => change({ automatic: false })} className="mt-1 accent-emerald-800" /><span><b className="block">Để tôi duyệt trước khi đổi giá</b><small className="mt-1 block text-gray-500">Khi xác nhận nhận hàng, giữ giá đang bán và tạo đề xuất cho bạn quyết định.</small></span></label>
            <label className="flex cursor-pointer items-start gap-3"><input type="radio" name={`${titleId}-automatic`} checked={policy.automatic} onChange={() => change({ automatic: true })} className="mt-1 accent-emerald-800" /><span><b className="block">Tự cập nhật theo cách tính chung</b><small className="mt-1 block text-gray-500">Dùng tiền nhập thực nhận của từng món. Giá thấp hơn tiền nhập vẫn chuyển sang chờ duyệt.</small></span></label>
          </fieldset>}
          <section aria-labelledby={`${titleId}-preview`} className="space-y-4 rounded-xl border p-4">
            <div><h3 id={`${titleId}-preview`} className="text-base font-bold">{!legacyMode && policy.mode !== "MANUAL" ? "4" : "3"}. Xem trước và áp dụng</h3><p className="mt-2 leading-relaxed text-gray-600">{policy.mode === "MANUAL" ? "Lấy giá đang bán của từng món để làm tròn lên bội số 5.000đ. Không cần có tiền nhập để làm tròn." : "Hệ thống tự lấy tiền nhập riêng của mỗi món, tính giá rồi làm tròn lên bội số 5.000đ."}</p></div>
            <details className="rounded-lg bg-gray-50 p-3"><summary className="cursor-pointer font-medium text-emerald-900">Tiền nhập lấy từ đâu?</summary><div className="mt-2 space-y-2 text-xs leading-relaxed text-gray-600"><p>Ưu tiên tiền nhập trên phiếu nhận hàng gần nhất của từng mã mặt hàng. Chưa có giá từ phiếu nhận thì dùng giá vốn hiện tại và ghi rõ nguồn trong bảng.</p><p>{policy.mode === "MANUAL" ? "Tiền nhập chỉ dùng đối chiếu giá; giá bằng 0 hoặc thiếu tiền nhập vẫn có thể làm tròn từ giá đang bán." : "Giá nhập lần gần nhất có thể khác giá vốn bình quân. Không lấy báo giá làm giá đã nhận hàng. Giá bằng 0 hoặc thiếu dữ liệu được giữ nguyên."}</p>{legacyMode && policy.mode === "SUPPLIER" && <p>Thiết lập nhà cung cấp cũ được xem trước theo tỷ lệ dự phòng; giá đề xuất mới tiếp tục xử lý trong luồng nhận báo giá.</p>}</div></details>
            <button type="button" disabled={busy || !canManage || hasInputErrors} className="rounded-lg border border-emerald-700 bg-emerald-50 px-4 py-2.5 font-semibold text-emerald-900 disabled:opacity-50" onClick={() => void inspect()}>Xem trước giá toàn cửa hàng</button>
            {preview && <div aria-live="polite" className="space-y-4">
              <div className="flex flex-wrap gap-2 text-xs"><span className="rounded-full bg-emerald-100 px-3 py-2 text-emerald-950">{preview.summary.changes} món sẽ đổi giá</span><span className="rounded-full bg-gray-100 px-3 py-2">{preview.summary.unchanged} món giữ giá</span><span className="rounded-full bg-gray-100 px-3 py-2">{preview.summary.custom} món đặt riêng</span><span className="rounded-full bg-amber-100 px-3 py-2 text-amber-950">{preview.summary.missingCost} món thiếu tiền nhập / 0đ</span><span className="rounded-full bg-amber-100 px-3 py-2 text-amber-950">{preview.summary.review} món cần xem xét</span>{otherBlocked > 0 && <span className="rounded-full bg-amber-100 px-3 py-2 text-amber-950">{otherBlocked} món chưa thể tính vì lý do khác</span>}</div>
              <div className="grid gap-3 sm:grid-cols-2"><Field label="Tìm mặt hàng"><input className={inputClass} value={keyword} onChange={event => { setKeyword(event.target.value); setPage(0); }} placeholder="Tên hoặc mã mặt hàng" /></Field><Field label="Lọc kết quả"><select className={inputClass} value={statusFilter} onChange={event => { setStatusFilter(event.target.value as PreviewStatus | "ALL"); setPage(0); }}><option value="ALL">Tất cả mặt hàng</option>{Object.entries(rowLabels).filter(([status]) => preview.rows.some(row => row.status === status)).map(([status, label]) => <option key={status} value={status}>{label}</option>)}</select></Field></div>
              <div className="overflow-x-auto rounded-xl border"><table className="w-full min-w-[680px] text-left text-xs"><thead className="bg-gray-50"><tr><th className="p-3">Mặt hàng</th><th className="p-3 text-right">Giá làm căn cứ / sản phẩm</th><th className="p-3 text-right">Giá đang bán</th><th className="p-3 text-right">Giá sau áp dụng</th><th className="p-3">Xử lý</th></tr></thead><tbody>{pageRows.map(row => <tr key={row.variantId} className="border-t align-top"><td className="p-3"><b className="block">{row.name}</b><span className="mt-1 block text-gray-500">{row.sku}</span></td><td className="p-3 text-right tabular-nums">{money(row.cost)}<span className="mt-1 block text-gray-500">{row.costSource === "RECEIPT" ? `Phiếu ${row.receiptCode || "nhận gần nhất"}` : "Giá vốn hiện tại"}</span></td><td className="p-3 text-right tabular-nums">{money(row.oldPrice)}</td><td className="p-3 text-right tabular-nums"><b className={row.status === "CHANGE" ? "text-emerald-900" : "text-gray-700"}>{money(row.price ?? row.oldPrice)}</b>{row.status === "REVIEW" && <span className="mt-1 block text-amber-900">Giữ nguyên · Giá tính thử: {money(row.calculation.price)}</span>}</td><td className="max-w-64 p-3"><b className={row.status === "REVIEW" || row.status === "MISSING_COST" ? "text-amber-900" : "text-gray-700"}>{rowLabels[row.status]}</b>{(row.status === "REVIEW" || row.status === "MISSING_COST") && <p className="mt-1 leading-relaxed text-gray-600">{row.notice}</p>}<details className="mt-2 text-gray-500"><summary className="cursor-pointer">Xem chi tiết</summary><p className="mt-1 leading-relaxed">{row.notice}</p>{row.status !== "CUSTOM" && row.calculation.formula && <p className="mt-1 break-words">{row.calculation.formula}</p>}</details></td></tr>)}</tbody></table></div>
              {!filteredRows.length && <p className="text-gray-500">Không có mặt hàng phù hợp.</p>}
              {filteredRows.length > 20 && <div className="flex items-center justify-between"><button type="button" disabled={page === 0} className="rounded-lg border px-3 py-2 disabled:opacity-40" onClick={() => setPage(current => current - 1)}>Trang trước</button><span className="text-xs text-gray-500">Trang {page + 1}/{Math.ceil(filteredRows.length / 20)}</span><button type="button" disabled={(page + 1) * 20 >= filteredRows.length} className="rounded-lg border px-3 py-2 disabled:opacity-40" onClick={() => setPage(current => current + 1)}>Trang sau</button></div>}
              <p className="text-xs text-gray-500">Tìm kiếm và bộ lọc chỉ giúp xem kết quả. Khi áp dụng, hệ thống cập nhật toàn bộ {preview.summary.changes} món có giá mới trên toàn cửa hàng.</p>
            </div>}
            <fieldset disabled={busy || !canSave} className="min-w-0 space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-4"><legend className="px-1 font-bold">Trong lần lưu này</legend>
              <label className="flex cursor-pointer items-start gap-3"><input type="radio" name={`${titleId}-apply`} checked={!applyNow} onChange={() => setApplyNow(false)} className="mt-1 accent-emerald-800" /><span>Chỉ lưu cách tính chung, giữ toàn bộ giá đang bán.</span></label>
              <label className={`flex items-start gap-3 ${!preview?.summary.changes ? "text-gray-400" : "cursor-pointer"}`}><input type="radio" name={`${titleId}-apply`} disabled={!preview?.summary.changes} checked={applyNow} onChange={() => setApplyNow(true)} className="mt-1 accent-emerald-800" /><span>{preview?.summary.changes ? `Lưu và áp dụng ngay cho ${preview.summary.changes} món có giá mới đã xem trước.` : "Xem trước giá mới để có thể áp dụng ngay."}</span></label>
              <p className="text-xs leading-relaxed text-gray-600">Món đặt riêng, cần xem xét hoặc chưa thể tính giá đều được giữ nguyên. Không sửa tồn kho, giá vốn hay giá trên đơn bán đã lưu.</p>
            </fieldset>
          </section>
        </>}
      </div>
      <footer className="flex flex-col gap-3 border-t bg-gray-50 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-7"><p className="text-xs leading-relaxed text-gray-600">{legacyMode ? "Thiết lập cũ đang được giữ nguyên. Chọn cách tính chung mới nếu muốn thay thế." : applyNow && preview ? `Sẽ đổi giá ${preview.summary.changes} món trên toàn cửa hàng; các món còn lại giữ nguyên.` : "Chỉ lưu cách tính chung sẽ giữ nguyên toàn bộ giá đang bán."}</p><button type="button" disabled={busy || !data || !canSave || (applyNow && !preview?.summary.changes)} onClick={() => void save()} className="shrink-0 rounded-xl bg-emerald-900 px-5 py-3 font-semibold text-white disabled:opacity-50">{busy ? "Đang xử lý…" : legacyMode ? "Đang giữ thiết lập đã lưu" : applyNow && preview ? `Áp dụng giá cho ${preview.summary.changes} món` : "Lưu cách tính chung"}</button></footer>
    </section>
  </div>, document.body);
}
