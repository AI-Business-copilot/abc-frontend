import { useState } from "react";
import { type CategoryOption, type ProductItem } from "@/api/products-list";
import { productWizardApi } from "@/api/product-wizard";
import { Icon } from "@/pages/products/ui-icon";

export function QuickCategoryModal({
  product,
  categories,
  onClose,
  onSaved,
}: {
  product: ProductItem;
  categories: CategoryOption[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [selectedId, setSelectedId] = useState(product.categoryId || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const handleSave = async () => {
    setBusy(true);
    try {
      await productWizardApi.updateTemplate(product.id, { categoryId: selectedId ? selectedId : null });
      onSaved();
    } catch (err: any) {
      setError(err?.message || 'Lỗi khi gán danh mục');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl p-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between pb-3 border-b border-gray-100">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-emerald-50 text-[var(--erp-primary)]"><Icon name="sell" className="text-[20px]" /></span>
            <div>
              <h3 className="text-[16px] font-bold text-gray-900">Gán / Gỡ danh mục sản phẩm</h3>
              <p className="text-[12px] text-gray-500 truncate max-w-[240px]">{product.name}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-700">
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>

        {error && <div className="mt-3 text-[12px] text-red-600 bg-red-50 p-2.5 rounded-lg border border-red-200">{error}</div>}

        <div className="mt-4">
          <label className="text-[12.5px] font-semibold text-gray-700 mb-1.5 block">Chọn danh mục sản phẩm:</label>
          <select
            value={selectedId}
            onChange={(e) => setSelectedId(e.target.value)}
            className="w-full h-11 px-3.5 rounded-xl border border-gray-300 bg-white text-[13.5px] font-medium text-gray-800 outline-none focus:border-[var(--erp-primary)]"
          >
            <option value="">-- Bỏ gán / Xóa danh mục hiện tại (Không gán) --</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.parentName ? `${c.parentName} > ` : ''}{c.name}
              </option>
            ))}
          </select>
          <p className="mt-1.5 text-[12px] text-gray-500">
            Chọn danh mục mới để thay đổi, hoặc chọn &quot;Bỏ gán&quot; để gỡ danh mục khỏi sản phẩm này.
          </p>
        </div>

        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button onClick={onClose} className="px-4 py-2 rounded-xl border border-gray-200 text-[13px] font-semibold text-gray-600 hover:bg-gray-50">Hủy</button>
          <button disabled={busy} onClick={() => void handleSave()} className="px-5 py-2 rounded-xl bg-[var(--erp-primary)] text-white text-[13px] font-bold shadow-md hover:bg-[var(--erp-primary-hover)] disabled:opacity-50">
            {busy ? 'Đang lưu...' : selectedId ? 'Lưu thay đổi danh mục' : 'Xác nhận gỡ danh mục'}
          </button>
        </div>
      </div>
    </div>
  );
}
