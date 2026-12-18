import { useRef, useState } from 'react';
import {
  productWizardApi,
  type ProductImportMapping,
  type ProductImportPreview,
  type ProductUnitImportMapping,
} from '@/api/product-wizard';
import { Icon } from './ui-icon';

const productFields: readonly [keyof ProductImportMapping, string][] = [
  ['templateCode', 'Mã sản phẩm'],
  ['productName', 'Tên sản phẩm *'],
  ['category', 'Danh mục'],
  ['baseUnit', 'Đơn vị cơ bản'],
  ['hasLotTracking', 'Theo dõi lô'],
  ['sku', 'Mã SKU *'],
  ['barcode', 'Mã vạch'],
  ['attributes', 'Thuộc tính'],
  ['costPrice', 'Đơn giá tồn đầu'],
  ['basePrice', 'Giá bán *'],
  ['stockQuantity', 'Số lượng tồn đầu'],
  ['safetyStockQty', 'Tồn an toàn'],
  ['isActive', 'Đang bán'],
];

const unitFields: readonly [keyof ProductUnitImportMapping, string][] = [
  ['sku', 'Mã SKU *'],
  ['unitName', 'Tên đơn vị *'],
  ['factor', 'Quy đổi *'],
  ['barcode', 'Mã vạch đơn vị'],
  ['salePrice', 'Giá bán đơn vị'],
  ['initialQuantity', 'Tồn ban đầu'],
  ['isActive', 'Đang dùng'],
];

const money = (value: string | number | null | undefined) => {
  if (value === null || value === undefined || value === '') return '—';
  const amount = Number(value);
  return Number.isFinite(amount) ? new Intl.NumberFormat('vi-VN').format(amount) + ' đ' : String(value);
};

const SOURCE_LABEL: Record<'create' | 'update', string> = {
  create: 'Tạo mới',
  update: 'Cập nhật',
};

type Operation = 'preview' | 'confirm' | 'export' | null;

export function ProductExcelModal({
  onClose,
  onSaved,
}: {
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<ProductImportPreview | null>(null);
  const [productMapping, setProductMapping] = useState<ProductImportMapping>({});
  const [unitMapping, setUnitMapping] = useState<ProductUnitImportMapping>({});
  const [showMapping, setShowMapping] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [operation, setOperation] = useState<Operation>(null);
  const [shelfBusy, setShelfBusy] = useState(false);
  const shelfInputRef = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const busy = operation !== null;

  async function inspect(selected: File, product?: ProductImportMapping, unit?: ProductUnitImportMapping) {
    setOperation('preview');
    setError('');
    if (!product && !unit) {
      setPreview(null);
      setProductMapping({});
      setUnitMapping({});
    }
    try {
      const result = await productWizardApi.previewImport(selected, product, unit);
      setPreview(result);
      setProductMapping(result.mapping);
      setUnitMapping(result.unitMapping);
      setDirty(false);
      setShowMapping(
        result.issues.length > 0 ||
          !result.mapping.sku ||
          !result.mapping.basePrice ||
          (!result.mapping.productName && !result.mapping.templateCode),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không đọc được file.');
      if (product || unit) {
        setDirty(true);
        setShowMapping(true);
      }
    } finally {
      setOperation(null);
    }
  }

  async function confirm() {
    if (!file || !preview || !preview.valid || dirty) return;
    setOperation('confirm');
    setError('');
    try {
      const result = await productWizardApi.confirmImport(file, preview);
      onSaved(
        `Đã nhập ${result.total} dòng: ${result.templatesCreated} sản phẩm cha mới, ` +
          `${result.variantsCreated} biến thể tạo mới, ${result.variantsUpdated} biến thể cập nhật, ` +
          `${result.unitsCreated + result.unitsUpdated} đơn vị quy đổi.` +
          (result.openingSheetId ? ` Đã tạo phiếu tồn đầu ${result.openingSheetId}.` : '') +
          (result.openingStockApplied ? ` Đã cộng tồn ban đầu cho ${result.openingStockApplied} đơn vị.` : '') +
          (result.skipped ? ` Bỏ qua ${result.skipped} dòng thiếu SKU.` : '') +
          (result.warnings?.length ? ` Lưu ý: ${result.warnings.join(" ")}` : ''),
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể nhập file.');
      setDirty(true);
    } finally {
      setOperation(null);
    }
  }

  async function exportShelfFile() {
    setShelfBusy(true);
    setError('');
    try {
      const blob = await productWizardApi.exportShelfExcel();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `vi-tri-ke-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xuất được file vị trí kệ.');
    } finally {
      setShelfBusy(false);
    }
  }

  async function importShelfFile(selected: File) {
    setShelfBusy(true);
    setError('');
    try {
      const result = await productWizardApi.importShelf(selected);
      const note = [
        result.errors.length ? `${result.errors.length} dòng lỗi` : '',
        result.unmatched.length ? `không thấy SKU: ${result.unmatched.join(', ')}` : '',
      ]
        .filter(Boolean)
        .join(' · ');
      onSaved(result.message + (note ? ` (${note})` : ''));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không nhập được file vị trí kệ.');
    } finally {
      setShelfBusy(false);
      if (shelfInputRef.current) shelfInputRef.current.value = '';
    }
  }

  async function exportFile() {
    setOperation('export');
    setError('');
    try {
      const blob = await productWizardApi.exportExcel();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `san-pham-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không xuất được file Excel.');
    } finally {
      setOperation(null);
    }
  }

  const errorItems = preview ? preview.items.filter((item) => !!item.error).length : 0;
  const errorUnits = preview ? preview.units.filter((unit) => !!unit.error).length : 0;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="product-excel-title"
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-gray-100 bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-gray-200 bg-gray-50/70 px-6 py-4">
          <div className="flex items-center gap-3">
            <span className="grid h-10 w-10 place-items-center rounded-xl bg-[var(--erp-primary)] text-white">
              <Icon name="table_view" className="text-[20px]" />
            </span>
            <div>
              <h2 id="product-excel-title" className="text-[18px] font-extrabold text-gray-900">
                Nhập / Xuất Excel sản phẩm
              </h2><p className="mt-1 max-w-xl text-xs text-slate-600">Cột đơn giá và số lượng chỉ dùng để tạo phiếu tồn đầu cho SKU chưa có biến động kho. Khi cập nhật danh mục, để trống số lượng tồn; giá vốn hiện có được giữ nguyên. SKU quản lý lô nhập tồn bằng phiếu có mã lô và hạn sử dụng.</p>
              <p className="text-[12px] text-gray-500">
                Sản phẩm, biến thể, mã vạch và đơn vị quy đổi trong một file.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label="Đóng"
            className="rounded-lg p-2 text-gray-400 hover:bg-gray-200 hover:text-gray-700 disabled:opacity-50"
          >
            <Icon name="close" className="text-[22px]" />
          </button>
        </div>

        <div className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          <section className="rounded-xl border border-[#a7f3d0] bg-[#f6fef9] p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-[13.5px] font-bold text-[var(--erp-primary)]">Xuất danh mục hiện tại</h3>
                <p className="mt-1 text-[12px] text-[#475467]">
                  Tải toàn bộ sản phẩm, biến thể và đơn vị quy đổi kèm sheet hướng dẫn. Có thể sửa file rồi nhập lại.
                </p>
              </div>
              <button
                type="button"
                disabled={busy}
                onClick={() => void exportFile()}
                className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[var(--erp-primary)] bg-white px-3.5 text-[12.5px] font-semibold text-[var(--erp-primary)] hover:bg-[#ecfdf5] disabled:opacity-50"
              >
                <Icon name="download" className="text-[18px]" />
                {operation === 'export' ? 'Đang xuất…' : 'Tải file Excel'}
              </button>
            </div>
          </section>

          <section className="rounded-xl border border-[#e8eaf0] bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-[13.5px] font-bold text-[#101828]">Vị trí kệ mặc định theo SKU</h3>
                <p className="mt-1 text-[12px] text-[#475467]">
                  Tải file mẫu (SKU, Kệ, Tầng, Ô), điền vị trí rồi nhập lại. Kệ chưa có sẽ được tạo tự động; lô hàng
                  chưa gán vị trí sẽ nhận kệ mặc định này.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  ref={shelfInputRef}
                  type="file"
                  accept=".xlsx,.csv"
                  className="hidden"
                  onChange={(event) => {
                    const selected = event.target.files?.[0];
                    if (selected) void importShelfFile(selected);
                  }}
                />
                <button
                  type="button"
                  disabled={busy || shelfBusy}
                  onClick={() => void exportShelfFile()}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-[#d0d5dd] bg-white px-3.5 text-[12.5px] font-semibold text-[#344054] hover:bg-[#f9fafb] disabled:opacity-50"
                >
                  <Icon name="download" className="text-[18px]" />
                  {shelfBusy ? 'Đang xử lý…' : 'Tải file kệ'}
                </button>
                <button
                  type="button"
                  disabled={busy || shelfBusy}
                  onClick={() => shelfInputRef.current?.click()}
                  className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--erp-primary)] px-3.5 text-[12.5px] font-semibold text-white hover:bg-[var(--erp-primary-hover)] disabled:opacity-50"
                >
                  <Icon name="upload" className="text-[18px]" />
                  Nhập file kệ
                </button>
              </div>
            </div>
          </section>

          <section className="space-y-3">
            <div>
              <h3 className="text-[13.5px] font-bold text-[#101828]">Nhập từ Excel / CSV</h3>
              <p className="mt-1 text-[12px] text-[#667085]">
                Tối đa 5 MB, 500 dòng sản phẩm và 1.000 dòng đơn vị. Tiêu đề ở dòng 1; sheet sản phẩm đặt tên
                &quot;San pham&quot;, sheet đơn vị quy đổi (tùy chọn) đặt tên &quot;Don vi quy doi&quot;.
              </p>
            </div>

            <label className="block text-[12.5px] font-semibold text-[#344054]">
              File danh sách sản phẩm
              <input
                type="file"
                accept=".xlsx,.csv"
                disabled={busy}
                className="mt-1.5 block w-full rounded-lg border border-[#d0d5dd] bg-white px-3 py-2 text-[12.5px] file:mr-3 file:rounded-md file:border-0 file:bg-[#ecfdf5] file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-[var(--erp-primary)]"
                onChange={(event) => {
                  const selected = event.target.files?.[0] ?? null;
                  setFile(selected);
                  setPreview(null);
                  setProductMapping({});
                  setUnitMapping({});
                  setShowMapping(false);
                  setDirty(false);
                  setError('');
                  if (!selected) return;
                  if (selected.size > 5 * 1024 * 1024) {
                    setError('File tối đa 5 MB.');
                    return;
                  }
                  void inspect(selected);
                }}
              />
            </label>

            {error && (
              <p role="alert" className="rounded-lg border border-[#fecdca] bg-[#fef3f2] px-3 py-2 text-[12.5px] text-[#b42318]">
                {error}
              </p>
            )}
            {busy && (
              <p role="status" className="text-[12.5px] text-[#475467]">
                {operation === 'confirm'
                  ? `Đang lưu ${preview?.items.length ?? 0} dòng vào danh mục sản phẩm…`
                  : operation === 'export'
                    ? 'Đang tạo file Excel…'
                    : 'Đang đọc file và kiểm tra dữ liệu…'}
              </p>
            )}

            {preview && (
              <>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    aria-expanded={showMapping}
                    onClick={() => setShowMapping((current) => !current)}
                    className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[#d0d5dd] bg-white px-3 text-[12.5px] font-semibold text-[#344054] hover:bg-[#f9fafb] disabled:opacity-50"
                  >
                    <Icon name="view_column" className="text-[16px]" />
                    Chỉnh cột Excel
                    <Icon name={showMapping ? 'expand_less' : 'expand_more'} className="text-[16px]" />
                  </button>
                  {(showMapping || dirty) && (
                    <button
                      type="button"
                      disabled={busy || !file}
                      onClick={() => file && void inspect(file, productMapping, unitMapping)}
                      className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-[var(--erp-primary)] bg-white px-3 text-[12.5px] font-semibold text-[var(--erp-primary)] hover:bg-[#ecfdf5] disabled:opacity-50"
                    >
                      <Icon name="refresh" className="text-[16px]" />
                      Xem trước lại
                    </button>
                  )}
                  {dirty && <span className="text-[12px] text-[#b54708]">Đổi cột xong cần xem trước lại.</span>}
                </div>

                {showMapping && (
                  <div className="space-y-4 rounded-xl border border-[#e8eaf0] bg-[#fcfcfd] p-4">
                    <div>
                      <p className="mb-2 text-[12px] font-bold text-[#344054]">Sheet sản phẩm</p>
                      <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                        {productFields.map(([key, label]) => (
                          <label key={key} className="block text-[12px] font-semibold text-[#475467]">
                            {label}
                            <select
                              disabled={busy}
                              value={productMapping[key] ?? ''}
                              className="mt-1 block w-full rounded-lg border border-[#d0d5dd] bg-white px-2 py-1.5 text-[12px]"
                              onChange={(event) => {
                                const value = event.target.value;
                                setProductMapping((current) => {
                                  const next = { ...current };
                                  if (value) next[key] = Number(value);
                                  else delete next[key];
                                  return next;
                                });
                                setDirty(true);
                              }}
                            >
                              <option value="">Chọn cột</option>
                              {preview.headers.map((header, index) => (
                                <option key={index} value={index + 1}>
                                  {index + 1}. {header}
                                </option>
                              ))}
                            </select>
                          </label>
                        ))}
                      </div>
                    </div>
                    {preview.unitHeaders.length > 0 && (
                      <div>
                        <p className="mb-2 text-[12px] font-bold text-[#344054]">Sheet đơn vị quy đổi</p>
                        <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                          {unitFields.map(([key, label]) => (
                            <label key={key} className="block text-[12px] font-semibold text-[#475467]">
                              {label}
                              <select
                                disabled={busy}
                                value={unitMapping[key] ?? ''}
                                className="mt-1 block w-full rounded-lg border border-[#d0d5dd] bg-white px-2 py-1.5 text-[12px]"
                                onChange={(event) => {
                                  const value = event.target.value;
                                  setUnitMapping((current) => {
                                    const next = { ...current };
                                    if (value) next[key] = Number(value);
                                    else delete next[key];
                                    return next;
                                  });
                                  setDirty(true);
                                }}
                              >
                                <option value="">Chọn cột</option>
                                {preview.unitHeaders.map((header, index) => (
                                  <option key={index} value={index + 1}>
                                    {index + 1}. {header}
                                  </option>
                                ))}
                              </select>
                            </label>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {preview.issues.map((issue, index) => (
                  <p
                    role="alert"
                    key={index}
                    className="rounded-lg border border-[#fecdca] bg-[#fef3f2] px-3 py-2 text-[12.5px] text-[#b42318]"
                  >
                    {issue}
                  </p>
                ))}

                <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                  <div className="rounded-lg border border-[#e8eaf0] bg-white px-3 py-2">
                    <p className="text-[12px] text-[#667085]">Sản phẩm cha mới</p>
                    <p className="text-[15px] font-bold text-[#101828]">{preview.summary.newTemplates}</p>
                  </div>
                  <div className="rounded-lg border border-[#e8eaf0] bg-white px-3 py-2">
                    <p className="text-[12px] text-[#667085]">Biến thể tạo mới</p>
                    <p className="text-[15px] font-bold text-[#101828]">{preview.summary.createProducts}</p>
                  </div>
                  <div className="rounded-lg border border-[#e8eaf0] bg-white px-3 py-2">
                    <p className="text-[12px] text-[#667085]">Biến thể cập nhật</p>
                    <p className="text-[15px] font-bold text-[#101828]">{preview.summary.updateProducts}</p>
                  </div>
                  <div className="rounded-lg border border-[#e8eaf0] bg-white px-3 py-2">
                    <p className="text-[12px] text-[#667085]">Đơn vị quy đổi</p>
                    <p className="text-[15px] font-bold text-[#101828]">
                      {preview.summary.units}
                      <span className="ml-1 text-[12px] font-semibold text-[#667085]">
                        ({preview.summary.createUnits} mới · {preview.summary.updateUnits} cập nhật)
                      </span>
                    </p>
                  </div>
                </div>

                <p className="text-[12.5px] text-[#475467]">
                  {preview.items.length} dòng sản phẩm · {errorItems} dòng lỗi
                  {preview.units.length > 0 ? ` · ${preview.units.length} dòng đơn vị` : ''}
                  {errorUnits > 0 ? ` (${errorUnits} lỗi)` : ''}. Sửa file rồi tải lại nếu còn lỗi.
                </p>

                {preview.items.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-[#e8eaf0]">
                    <table className="w-full min-w-[720px] text-left text-[12px]">
                      <thead className="bg-[#f9fafb] text-[12px] uppercase tracking-wide text-[#667085]">
                        <tr>
                          <th className="px-3 py-2">Dòng</th>
                          <th className="px-3 py-2">SKU</th>
                          <th className="px-3 py-2">Sản phẩm</th>
                          <th className="px-3 py-2">Thuộc tính</th>
                          <th className="px-3 py-2" title="Chỉ dùng cho tồn đầu của SKU chưa có giao dịch; không ghi đè giá vốn SKU hiện có.">Đơn giá tồn đầu</th>
                          <th className="px-3 py-2">Giá bán</th>
                          <th className="px-3 py-2">Số lượng tồn đầu</th>
                          <th className="px-3 py-2">Tồn an toàn</th>
                          <th className="px-3 py-2">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.items.map((item) => (
                          <tr key={item.row} className="border-t border-[#eef0f4] align-top">
                            <td className="px-3 py-2 text-[#5f6b7a]">{item.row}</td>
                            <td className="px-3 py-2 font-mono text-[12px] font-semibold text-[#101828]">{item.sku}</td>
                            <td className="px-3 py-2">
                              <span className="font-semibold text-[#344054]">{item.productName || '—'}</span>
                              {item.category && <small className="block text-[#5f6b7a]">{item.category}</small>}
                              {item.error && (
                                <small className="mt-1 block font-semibold text-[#b42318]" role="alert">
                                  {item.error}
                                </small>
                              )}
                            </td>
                            <td className="px-3 py-2 text-[#475467]">
                              {item.attributes.length
                                ? item.attributes.map((attribute) => `${attribute.name}: ${attribute.value}`).join(' · ')
                                : '—'}
                            </td>
                            <td className="px-3 py-2 text-[#475467]">{money(item.costPrice)}</td>
                            <td className="px-3 py-2 font-semibold text-[#101828]">{money(item.basePrice)}</td>
                            <td className="px-3 py-2 text-[#475467]">
                              {item.stockQuantity === null || item.stockQuantity === undefined ? '—' : item.stockQuantity}
                            </td>
                            <td className="px-3 py-2 text-[#475467]">{item.safetyStockQty}</td>
                            <td className="px-3 py-2">
                              <span
                                className={[
                                  'inline-flex rounded-md px-2 py-0.5 text-[12px] font-bold',
                                  item.error
                                    ? 'bg-[#fee4e2] text-[#b42318]'
                                    : item.action === 'update'
                                      ? 'bg-[#eff8ff] text-[#175cd3]'
                                      : 'bg-[#ecfdf3] text-[#065f46]',
                                ].join(' ')}
                              >
                                {item.error ? 'Lỗi' : SOURCE_LABEL[item.action]}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {preview.units.length > 0 && (
                  <div className="overflow-x-auto rounded-xl border border-[#e8eaf0]">
                    <table className="w-full min-w-[640px] text-left text-[12px]">
                      <thead className="bg-[#f9fafb] text-[12px] uppercase tracking-wide text-[#667085]">
                        <tr>
                          <th className="px-3 py-2">Dòng</th>
                          <th className="px-3 py-2">SKU</th>
                          <th className="px-3 py-2">Đơn vị</th>
                          <th className="px-3 py-2">Quy đổi</th>
                          <th className="px-3 py-2">Mã vạch</th>
                          <th className="px-3 py-2">Giá bán đơn vị</th>
                          <th className="px-3 py-2">Tồn ban đầu</th>
                          <th className="px-3 py-2">Trạng thái</th>
                        </tr>
                      </thead>
                      <tbody>
                        {preview.units.map((unit) => (
                          <tr key={`${unit.row}-${unit.sku}`} className="border-t border-[#eef0f4] align-top">
                            <td className="px-3 py-2 text-[#5f6b7a]">{unit.row}</td>
                            <td className="px-3 py-2 font-mono text-[12px] font-semibold text-[#101828]">{unit.sku}</td>
                            <td className="px-3 py-2">
                              <span className="font-semibold text-[#344054]">{unit.unitName}</span>
                              {unit.error && (
                                <small className="mt-1 block font-semibold text-[#b42318]" role="alert">
                                  {unit.error}
                                </small>
                              )}
                            </td>
                            <td className="px-3 py-2 text-[#475467]">1 {unit.unitName} = {unit.factor}</td>
                            <td className="px-3 py-2 font-mono text-[12px] text-[#475467]">{unit.barcode || '—'}</td>
                            <td className="px-3 py-2 font-semibold text-[#101828]">{money(unit.salePrice)}</td>
                            <td className="px-3 py-2 text-[#475467]">
                              {unit.initialQuantity === null || unit.initialQuantity === undefined
                                ? '—'
                                : `${unit.initialQuantity} ${unit.unitName}`}
                            </td>
                            <td className="px-3 py-2">
                              <span
                                className={[
                                  'inline-flex rounded-md px-2 py-0.5 text-[12px] font-bold',
                                  unit.error
                                    ? 'bg-[#fee4e2] text-[#b42318]'
                                    : unit.action === 'update'
                                      ? 'bg-[#eff8ff] text-[#175cd3]'
                                      : 'bg-[#ecfdf3] text-[#065f46]',
                                ].join(' ')}
                              >
                                {unit.error ? 'Lỗi' : SOURCE_LABEL[unit.action]}
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}

                {preview.skipped.length > 0 && (
                  <p className="text-[12px] text-[#b54708]">
                    Bỏ qua {preview.skipped.length} dòng thiếu mã SKU (thường là dòng mô tả sản phẩm cha).
                  </p>
                )}
              </>
            )}
          </section>
        </div>

        <div className="flex items-center justify-end gap-2.5 border-t border-gray-200 bg-gray-50/70 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="rounded-xl border border-gray-200 px-4 py-2 text-[13px] font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
          >
            Đóng
          </button>
          <button
            type="button"
            disabled={busy || !preview?.valid || dirty}
            onClick={() => void confirm()}
            className="rounded-xl bg-[var(--erp-primary)] px-5 py-2 text-[13px] font-bold text-white shadow-md hover:bg-[var(--erp-primary-hover)] disabled:opacity-50"
          >
            {operation === 'confirm'
              ? 'Đang nhập…'
              : `Nhập ${preview?.items.length ?? 0} sản phẩm${preview?.units.length ? ` · ${preview.units.length} đơn vị` : ''}`}
          </button>
        </div>
      </div>
    </div>
  );
}
