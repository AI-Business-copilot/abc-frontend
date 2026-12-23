import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";
import { purchasesApi, type Supplier, type SupplierImportMapping, type SupplierImportPreview, type SupplierImportPriceBasis } from "@/api/purchases";
import { PurchaseDialog } from "./purchase-dialog";
import { Field, money } from "./shared";

const fields = [["sku", "SKU nội bộ *"], ["name", "Tên sản phẩm *"], ["price", "Giá chào *"], ["supplierSku", "Mã hàng NCC"], ["unit", "Đơn vị tồn kho"], ["unitsPerPurchase", "Số sản phẩm mỗi thùng/lô"], ["purchaseUnit", "Tên thùng/lô (tùy chọn)"], ["suggestedRetailPrice", "Giá bán đề xuất của NCC (tùy chọn)"]] as const;
export function SupplierImport({ supplier, onClose, onSaved }: { supplier: Supplier; onClose: () => void; onSaved: (message: string) => void }) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<SupplierImportPreview | null>(null);
  const [mapping, setMapping] = useState<SupplierImportMapping>({});
  const [showMapping, setShowMapping] = useState(false);
  const mappingPanelId = useId();
  const [priceBasis, setPriceBasis] = useState<SupplierImportPriceBasis>("base");
  const [operation, setOperation] = useState<"preview" | "confirm" | null>(null);
  const busy = operation !== null;
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  async function inspect(selected: File, columns?: SupplierImportMapping) {
    setOperation("preview"); setError("");
    if (!columns) setPreview(null);
    try {
      const result = await purchasesApi.previewSupplierImport(supplier.id, selected, columns, priceBasis);
      setPreview(result); setMapping(result.mapping); setDirty(false);
      setShowMapping(!result.mapping.sku || !result.mapping.name || !result.mapping.price || (!!result.mapping.purchaseUnit && !result.mapping.unitsPerPurchase));
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không đọc được file.");
      if (columns) { setDirty(true); setShowMapping(true); }
    }
    finally { setOperation(null); }
  }
  async function confirm() {
    if (!file || !preview || !preview.valid || dirty) return;
    setOperation("confirm"); setError("");
    try {
      const result = await purchasesApi.confirmSupplierImport(supplier.id, file, preview);
      const sellingPrices = result.sellingPricesApplied ?? preview.items.filter(item => item.suggestedRetailPrice != null).length;
      onSaved(`Đã nhập ${result.total} sản phẩm: ${result.created} mới, ${result.linked} liên kết, ${result.updated} cập nhật.${sellingPrices ? ` Đã áp dụng giá bán đề xuất cho ${sellingPrices} SKU.` : ""}${result.sellingPricesPending ? ` ${result.sellingPricesPending} đề xuất giá chờ chủ xác nhận tại Chính sách giá bán.` : ""}`);
    } catch (e) { setError(e instanceof Error ? e.message : "Không thể nhập file."); setDirty(true); }
    finally { setOperation(null); }
  }
  return <PurchaseDialog title="Nhập sản phẩm từ Excel / CSV" description={supplier.name} busy={busy} onClose={onClose}
    footer={<><button disabled={busy} onClick={onClose}>Đóng</button><button className="purchase-primary" disabled={busy || !preview?.valid || dirty} onClick={() => void confirm()}>{operation === "confirm" ? `Đang nhập ${preview?.items.length ?? 0} sản phẩm…` : operation === "preview" ? "Đang kiểm tra…" : `Nhập ${preview?.items.length ?? 0} sản phẩm`}</button></>}>
    <section className="purchase-panel">
      <p>Chọn file .xlsx hoặc CSV UTF-8, tối đa 5 MB và 500 sản phẩm. Hệ thống đọc trang tính đầu tiên, tiêu đề ở dòng 1.</p>
      <p className="purchase-hint">Thêm cột Số sản phẩm mỗi lô vào file để khai báo mỗi lần NCC gửi bao nhiêu sản phẩm của SKU đó. Ví dụ: 20 nghĩa là 1 lô có 20 chai. Có thể thêm cột Đơn vị mua để đặt tên Thùng, Hộp…; nếu không có, hệ thống dùng tên Lô.</p>
      <p className="purchase-hint">Ví dụ giá 135000 đ/chai và 20 chai/lô → giá lô là 2.700.000 đ. Nếu file đã ghi giá cả thùng/lô, chọn đúng cách tính giá bên dưới. File không có cột quy cách giữ thiết lập hiện có; ô quy cách trống chuyển về mua lẻ.</p>
      <Field label="Giá chào trong file tính cho"><select disabled={busy} value={priceBasis} onChange={event => { setPriceBasis(event.target.value as SupplierImportPriceBasis); setDirty(true); }}><option value="base">1 sản phẩm (chai / cái…)</option><option value="purchase">1 thùng / lô</option></select></Field>
      <p className="purchase-hint">SKU mới sẽ được tạo và liên kết với NCC, tồn kho ban đầu 0. SKU đã có sẽ được liên kết hoặc cập nhật giá chào. Kiểm tra SKU nội bộ trước khi nhập để tránh tạo trùng hàng.</p>
      <p className="purchase-hint">Giá bán đề xuất của NCC tính cho 1 sản phẩm, kể cả khi mua theo thùng/lô. SKU đã thiết lập Chính sách giá bán sẽ áp dụng đúng chính sách: giữ giá chủ đặt, tự nhận giá NCC phù hợp hoặc lưu đề xuất chờ chủ duyệt. SKU chưa thiết lập giữ cách nhập hiện tại. Ô giá đề xuất trống giữ giá bán; SKU mới chưa có giá dùng 0đ. Nhập báo giá không tăng tồn hoặc thay đổi giá vốn.</p>
      <Field label="File danh sách sản phẩm"><input type="file" accept=".xlsx,.csv" disabled={busy} onChange={event => {
        const selected = event.target.files?.[0] ?? null; setFile(selected); setPreview(null); setMapping({}); setShowMapping(false); setDirty(false); setError("");
        if (selected) {
          if (selected.size > 5 * 1024 * 1024) { setError("File tối đa 5 MB."); return; }
          void inspect(selected);
        }
      }} /></Field>
      {error && <p role="alert">{error}</p>}
      {busy && <p role="status">{operation === "confirm" ? `Đang lưu ${preview?.items.length ?? 0} sản phẩm vào danh mục nhà cung cấp…` : "Đang đọc file và kiểm tra sản phẩm…"}</p>}
      {preview && <>
        <div className="purchase-actions supplier-import-column-actions">
          <button type="button" className="supplier-import-column-toggle" disabled={busy} aria-expanded={showMapping} aria-controls={mappingPanelId} onClick={() => setShowMapping(current => !current)}>Chỉnh cột Excel<ChevronDown size={16} aria-hidden="true" /></button>
          {(showMapping || dirty) && <button type="button" disabled={busy || !file} onClick={() => file && void inspect(file, mapping)}>Kiểm tra và xem trước lại</button>}
        </div>
        {showMapping && <div id={mappingPanelId} className="supplier-import-column-panel"><p className="purchase-hint">Chọn cột tương ứng trong file nếu hệ thống chưa nhận đúng. SKU, tên sản phẩm và giá chào là bắt buộc.</p><div className="purchase-grid">{fields.map(([key, label]) => <Field key={key} label={label}><select disabled={busy} value={mapping[key] ?? ""} onChange={event => {
          const value = event.target.value;
          setMapping(current => { const next = { ...current }; if (value) next[key] = Number(value); else delete next[key]; return next; }); setDirty(true);
        }}><option value="">Chọn cột</option>{preview.headers.map((header, i) => <option key={i} value={i + 1}>{i + 1}. {header}</option>)}</select></Field>)}</div></div>}
        {dirty && <p role="status">Hãy xem trước lại sau khi thay đổi cột hoặc dữ liệu.</p>}
        {preview.issues.map((issue, i) => <p role="alert" key={i}>{issue}</p>)}
        <p>{preview.items.length} dòng · {preview.items.filter(item => !!item.error).length} dòng lỗi. Sửa file rồi tải lại nếu có lỗi.</p>
        <div className="purchase-table"><table><thead><tr><th>SKU</th><th>Tên hàng NCC</th><th>Mỗi lần gửi</th><th>Giá chào</th><th>Giá bán sau nhập</th></tr></thead><tbody>{preview.items.map(item => <tr key={item.row}>
          <td>{item.sku}</td>
          <td>{item.name}{item.currentName && item.currentName !== item.name && <small> · Hàng nội bộ: {item.currentName}</small>}{item.error && <small className="supplier-import-row-error" role="alert">{item.error}</small>}</td>
          <td>{item.purchaseUnit ? `1 ${item.purchaseUnit} = ${item.unitsPerPurchase} ${item.unit}` : `Mua lẻ theo ${item.unit || "sản phẩm"}`}</td>
          <td>{item.price ? <>{money(item.purchasePrice ?? item.basePrice ?? item.price)}<small>/ {item.purchaseUnit || item.unit || "sản phẩm"}</small>{item.purchaseUnit && item.basePrice && <small>{money(item.basePrice)} / {item.unit}</small>}</> : "—"}</td>
          <td>{money(item.plannedSellingPrice ?? item.suggestedRetailPrice ?? item.currentSellingPrice ?? "0")}<small>/ {item.unit || "sản phẩm"}</small>{item.pricingNotice ? <small>{item.pricingNotice}{item.suggestedRetailPrice != null && ` · NCC đề xuất: ${money(item.suggestedRetailPrice)}`}</small> : item.suggestedRetailPrice != null
            ? <small>Áp dụng giá NCC đề xuất{item.currentSellingPrice != null && ` · Hiện tại: ${money(item.currentSellingPrice)}`}</small>
            : <small>{item.action === "create" ? "Chưa có giá đề xuất, dùng giá bán 0" : "Giữ nguyên giá bán hiện tại"}</small>}</td>
        </tr>)}</tbody></table></div>
      </>}
    </section>
  </PurchaseDialog>;
}
