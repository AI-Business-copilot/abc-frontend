import { useEffect, useState } from "react";
import { type ProductItem, type ProductSku } from "@/api/products-list";
import { Icon } from "@/pages/products/ui-icon";
import { inventoryApi } from "@/api/inventory";

export function VariantLotsModal({
  sku,
  product,
  onClose,
}: {
  sku: ProductSku;
  product: ProductItem;
  onClose: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [lots, setLots] = useState<any[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const fetchLots = async () => {
      setLoading(true);
      try {
        const res = await inventoryApi.getVariantLots(sku.id);
        if (active) setLots(res.lots || (res as any).items || []);
      } catch (err: any) {
        if (active) setError(err?.message || 'Không thể tải thông tin lô');
      } finally {
        if (active) setLoading(false);
      }
    };
    void fetchLots();
    return () => {
      active = false;
    };
  }, [sku.id]);

  return (
    <div className="fixed inset-0 z-60 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4" onClick={onClose}>
      <div className="w-full max-w-lg bg-white rounded-2xl shadow-2xl p-6 overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between pb-3 border-b border-gray-100">
          <div className="flex items-center gap-2.5">
            <span className="p-2 rounded-xl bg-purple-50 text-purple-600"><Icon name="inventory" className="text-[20px]" /></span>
            <div>
              <h3 className="text-[16px] font-bold text-gray-900">Chi tiết tồn kho theo Lô (FEFO)</h3>
              <p className="text-[12px] text-gray-500 font-mono">{sku.sku} • {product.name}</p>
            </div>
          </div>
          <button onClick={onClose} className="p-1 rounded-lg hover:bg-gray-100 text-gray-400 hover:text-gray-700">
            <Icon name="close" className="text-[20px]" />
          </button>
        </div>

        {error && <div className="mt-3 text-[12px] text-red-600 bg-red-50 p-2.5 rounded-lg border border-red-200">{error}</div>}

        <div className="mt-4">
          {loading ? (
            <div className="py-8 text-center text-[13px] text-gray-500">
              <div className="inline-block h-5 w-5 animate-spin rounded-full border-2 border-purple-600 border-t-transparent mb-2" />
              <p>Đang truy vấn số dư theo lô...</p>
            </div>
          ) : lots.length === 0 ? (
            <div className="py-8 text-center text-[13px] text-gray-400">
              Chưa có thông tin lô cụ thể nào cho biến thể này. Dữ liệu lô được khởi tạo ở phiếu Nạp tồn (F02) hoặc Nhập mua PO.
            </div>
          ) : (
            <div className="max-h-64 overflow-y-auto rounded-xl border border-gray-200">
              <table className="w-full text-left text-[12px]">
                <thead className="bg-gray-50 text-[12px] uppercase font-bold text-gray-500 border-b">
                  <tr>
                    <th className="px-3.5 py-2">Số Lô</th>
                    <th className="px-3 py-2">Hạn sử dụng (HSD)</th>
                    <th className="px-3 py-2 text-right">Tồn kho</th>
                    <th className="px-3.5 py-2 text-center">Trạng thái</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {lots.map((lot) => {
                    const expiry = lot.expirationDate ? new Date(lot.expirationDate).toLocaleDateString("vi-VN") : "Không hạn dùng";
                    const isExpired = lot.expirationDate && new Date(lot.expirationDate) < new Date();
                    return (
                      <tr key={lot.id} className="hover:bg-purple-50/20">
                        <td className="px-3.5 py-2 font-mono font-bold text-purple-700">{lot.lotNumber}</td>
                        <td className="px-3 py-2 text-gray-700">{expiry}</td>
                        <td className="px-3 py-2 text-right font-bold text-gray-900">{Number(lot.quantityOnHand || 0).toLocaleString("vi-VN")} {product.unitOfMeasure}</td>
                        <td className="px-3.5 py-2 text-center">
                          <span className={`inline-block px-2 py-0.5 rounded-full text-[12px] font-bold ${isExpired ? "bg-red-50 text-red-700 border border-red-200" : "bg-emerald-50 text-emerald-700 border border-emerald-200"}`}>
                            {isExpired ? "Hết hạn" : "Khả dụng"}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="mt-5 flex justify-end">
          <button type="button" onClick={onClose} className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-[12.5px] font-semibold text-gray-700">Đóng</button>
        </div>
      </div>
    </div>
  );
}
