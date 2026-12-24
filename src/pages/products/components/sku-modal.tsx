import { useMemo, useState } from "react";
import { type ProductItem, type ProductSku } from "@/api/products-list";
import { usePermissions } from "@/hooks/use-permissions";
import { Icon } from "@/pages/products/ui-icon";
import { getAllImages } from "@/lib/image-utils";
import { type PrintableVariant } from "@/pages/products/barcode-print-modal";
import { vnd, compactVnd, unitStockText, shelfText } from "../model/catalog-format";

export function SkuModal({
  product,
  onClose,
  onPrintVariants,
  onOpenLots,
}: {
  product: ProductItem;
  onClose: () => void;
  onPrintVariants: (variants: PrintableVariant[]) => void;
  onOpenLots?: (sku: ProductSku, product: ProductItem) => void;
}) {
  const images = useMemo(() => getAllImages(product.imageUrl), [product.imageUrl]);
  const [previewImage, setPreviewImage] = useState<string | null>(null);
  // F10: gia von chi Owner (co `finance.read`) moi xem.
  const { can } = usePermissions();
  const finance = can('finance.read');

  // Ánh xạ ảnh biến thể cụ thể đã gán (lấy từ localStorage hoặc mặc định)
  const [variantImages, setVariantImages] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const sku of product.skus) {
      const saved = localStorage.getItem(`variant_img_${sku.id}`) || localStorage.getItem(`variant_img_${sku.sku}`);
      if (saved) map[sku.id] = saved;
    }
    return map;
  });

  const [assigningSku, setAssigningSku] = useState<ProductSku | null>(null);

  const handleAssignImage = (skuId: string, imgUrl: string) => {
    setVariantImages((prev) => {
      const next = { ...prev, [skuId]: imgUrl };
      if (imgUrl) {
        localStorage.setItem(`variant_img_${skuId}`, imgUrl);
      } else {
        localStorage.removeItem(`variant_img_${skuId}`);
      }
      return next;
    });
    setAssigningSku(null);
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#101828]/50 backdrop-blur-sm grid place-items-center p-4" onClick={onClose}>
      <div className="w-full max-w-4xl bg-white rounded-2xl shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b border-[#eaecf0] flex items-start justify-between gap-4 bg-gray-50/50">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-mono font-bold tracking-wide text-[var(--erp-primary)] uppercase bg-emerald-50 border border-emerald-100 px-2 py-0.5 rounded">
                {product.code}
              </span>
              <span className="text-[12px] text-[#667085]">{product.categoryPath || 'Chưa phân loại'}</span>
            </div>
            <h2 className="text-[18px] font-extrabold text-[#101828] mt-1">{product.name}</h2>
            <p className="text-[12px] text-[#667085] mt-0.5">
              Danh sách {product.variantCount} biến thể SKU • Có ảnh chụp theo nhiều góc và mã vạch riêng biệt
            </p>
          </div>
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => {
                const printable: PrintableVariant[] = product.skus.map((s, i) => ({
                  id: s.id,
                  sku: s.sku,
                  barcode: s.barcode || s.sku,
                  templateName: product.name,
                  attributeText: `Biến thể #${i + 1}`,
                  price: s.basePrice,
                }));
                onPrintVariants(printable);
              }}
              className="h-8 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--erp-primary)] text-white text-[12px] font-bold shadow-xs hover:bg-[var(--erp-primary-hover)] transition-colors"
            >
              <Icon name="print" className="text-[16px]" />
              In {product.variantCount} tem mã vạch
            </button>
            <button onClick={onClose} className="w-8 h-8 grid place-items-center rounded-lg hover:bg-[#f2f4f7] text-[#667085]">
              <Icon name="close" className="text-[20px]" />
            </button>
          </div>
        </div>

        {/* Thư viện góc chụp đa chiều (Multi-angle photos) */}
        {images.length > 0 && (
          <div className="px-6 py-2.5 bg-emerald-50/30 border-b border-gray-100 flex items-center gap-3 overflow-x-auto">
            <span className="text-[12px] font-bold text-gray-700 shrink-0 flex items-center gap-1">
              <Icon name="photo_camera" className="text-[15px] text-[var(--erp-primary)]" />
              Các góc chụp ({images.length}):
            </span>
            <div className="flex items-center gap-2">
              {images.map((img, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setPreviewImage(img)}
                  className="w-10 h-10 rounded-lg border-2 border-white shadow-xs overflow-hidden hover:border-[var(--erp-primary)] transition-all hover:scale-105 shrink-0"
                  title={`Bấm để xem ảnh phóng to góc chụp #${i + 1}`}
                >
                  <img src={img} alt={`Góc chụp #${i + 1}`} className="w-full h-full object-cover" />
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="max-h-[460px] overflow-auto p-4">
          <table className="w-full text-[12.5px]">
            <thead className="bg-[#f9fafb] sticky top-0 border-b border-gray-200">
              <tr className="text-[#667085]">
                <th className="text-left font-semibold px-3 py-2.5 w-16">Ảnh</th>
                <th className="text-left font-semibold px-3 py-2.5">Mã SKU</th>
                <th className="text-left font-semibold px-3 py-2.5">Mã vạch Barcode</th>
                <th className="text-left font-semibold px-3 py-2.5">Vị trí kệ</th>
                {finance && <th className="text-right font-semibold px-3 py-2.5">Giá vốn</th>}
                <th className="text-right font-semibold px-3 py-2.5">Giá bán</th>
                <th className="text-right font-semibold px-4 py-2.5">Tồn kho</th>
                <th className="text-center font-semibold px-3 py-2.5 w-16">In tem</th>
              </tr>
            </thead>
            <tbody>
              {product.skus.map((sku: ProductSku, idx: number) => {
                const rawImg = variantImages[sku.id] || images[0] || "";
                const variantImg = typeof rawImg === "string" && rawImg.trim().length > 5 ? rawImg.trim() : null;
                const safetyLimit = typeof sku.safetyStockQty === "number" ? sku.safetyStockQty : 0;
                const isLowStock = product.isActive && safetyLimit > 0 && sku.stockQty <= safetyLimit;
                return (
                  <tr key={sku.id} className="border-b border-[#f2f4f7] hover:bg-[#fafbff] transition-colors">
                    <td className="px-3 py-2">
                      <div className="relative group w-10 h-10">
                        {variantImg ? (
                          <button
                            type="button"
                            onClick={() => setPreviewImage(variantImg)}
                            className="w-10 h-10 rounded-lg overflow-hidden border border-gray-200 hover:border-[var(--erp-primary)] shadow-xs block transition-transform group-hover:scale-105"
                            title="Bấm để xem ảnh phóng to"
                          >
                            <img
                              src={variantImg}
                              alt={sku.sku}
                              className="w-full h-full object-cover"
                              onError={(e) => {
                                const target = e.currentTarget;
                                target.style.display = "none";
                                const parent = target.parentElement;
                                if (parent) {
                                  parent.innerHTML = '<div class="w-full h-full flex items-center justify-center bg-gray-100 text-gray-400"><span class="material-symbols-outlined text-[18px]">image</span></div>';
                                }
                              }}
                            />
                          </button>
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-gray-100 grid place-items-center text-gray-400">
                            <Icon name="image" className="text-[18px]" />
                          </div>
                        )}
                        {/* Nút gán ảnh cho biến thể trên hover */}
                        <button
                          type="button"
                          onClick={() => setAssigningSku(sku)}
                          className="absolute inset-0 bg-black/60 rounded-lg opacity-0 group-hover:opacity-100 transition-opacity grid place-items-center text-white text-[12px]"
                          title="Đổi/Gán ảnh đúng góc chụp cho biến thể này"
                        >
                          <Icon name="photo_camera" className="text-[15px]" />
                        </button>
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <div className="font-mono text-[12px] font-bold text-gray-900">{sku.sku}</div>
                      <div className="text-[12px] text-gray-500">Biến thể #{idx + 1}</div>
                    </td>
                    <td className="px-3 py-2 font-mono text-[12px] text-[var(--erp-primary)] font-semibold">
                      {sku.barcode ? (
                        <span className="inline-flex items-center gap-1">
                          <Icon name="qr_code" className="text-[14px]" />
                          {sku.barcode}
                        </span>
                      ) : (
                        <span className="text-gray-400 italic">—</span>
                      )}
                    </td>
                    <td className="px-3 py-2 text-[12px] text-[#475467]">
                      {sku.shelf ? (
                        <span className="inline-flex items-center gap-1 font-semibold text-[var(--erp-primary)]">
                          <Icon name="shelves" className="text-[14px]" />
                          {shelfText(sku.shelf)}
                        </span>
                      ) : (
                        <span className="text-gray-400 italic">Chưa gán kệ</span>
                      )}
                    </td>
                    {finance && <td className="px-3 py-2 text-right text-[#475467]">{vnd(sku.costPrice)}</td>}
                    <td className="px-3 py-2 text-right font-bold text-[var(--erp-primary)]">{vnd(sku.basePrice)}</td>
                    <td className="px-4 py-2 text-right">
                      <div className="flex flex-col items-end">
                        <span className={["font-bold", isLowStock ? "text-red-600 bg-red-50 px-2 py-0.5 rounded text-[12px]" : "text-gray-900"].join(" ")}>
                          {unitStockText(sku.units, sku.unitOfMeasure || product.unitOfMeasure)}
                        </span>
                        {product.hasLotTracking && (
                          <button
                            type="button"
                            onClick={() => onOpenLots?.(sku, product)}
                            className="mt-1 inline-flex items-center gap-1 text-[12px] font-bold text-[var(--erp-primary)] hover:text-[var(--erp-primary-hover)] bg-emerald-50 hover:bg-indigo-100 px-1.5 py-0.5 rounded transition-colors"
                            title="Xem chi tiết phân bổ tồn kho theo từng Lô (FEFO)"
                          >
                            <Icon name="inventory" className="text-[12px]" />
                            <span>Xem lô</span>
                          </button>
                        )}
                        {isLowStock && (
                          <span className="block text-[12px] text-amber-600 font-semibold mt-0.5">
                            Dưới mức tối thiểu (≤ {safetyLimit})
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="px-3 py-2 text-center">
                      <button
                        type="button"
                        onClick={() => {
                          onPrintVariants([{
                            id: sku.id,
                            sku: sku.sku,
                            barcode: sku.barcode || sku.sku,
                            templateName: product.name,
                            attributeText: `Biến thể #${idx + 1}`,
                            price: sku.basePrice,
                          }]);
                        }}
                        className="p-1.5 rounded-lg text-gray-500 hover:text-[var(--erp-primary)] hover:bg-emerald-50 transition-colors"
                        title="In tem mã vạch cho riêng biến thể này"
                      >
                        <Icon name="print" className="text-[16px]" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>

        {/* Modal con gán ảnh cho biến thể trong SkuModal */}
        {assigningSku && (
          <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/60 p-4">
            <div className="w-full max-w-md rounded-2xl bg-white p-5 shadow-2xl border border-gray-100">
              <div className="flex items-center justify-between border-b pb-3">
                <div>
                  <h3 className="text-[15px] font-bold text-gray-900">
                    Chọn ảnh cho biến thể
                  </h3>
                  <p className="font-mono text-[12px] text-[var(--erp-primary)] font-bold mt-0.5">{assigningSku.sku}</p>
                </div>
                <button
                  onClick={() => setAssigningSku(null)}
                  className="rounded p-1 text-gray-400 hover:bg-gray-100"
                >
                  <Icon name="close" className="text-[20px]" />
                </button>
              </div>

              <div className="mt-3">
                <p className="text-[12px] text-gray-600">Chọn ảnh góc chụp tương ứng với biến thể này:</p>
                <div className="mt-2.5 grid grid-cols-4 gap-2.5 max-h-56 overflow-y-auto p-1">
                  {images.map((img, i) => {
                    const isSelected = variantImages[assigningSku.id] === img;
                    return (
                      <button
                        key={i}
                        type="button"
                        onClick={() => handleAssignImage(assigningSku.id, img)}
                        className={["relative h-18 w-full rounded-xl border-2 overflow-hidden hover:scale-105 transition-all", isSelected ? "border-[var(--erp-primary)] shadow-md ring-2 ring-emerald-200" : "border-gray-200"].join(" ")}
                      >
                        <img src={img} alt={`Góc #${i + 1}`} className="w-full h-full object-cover" />
                        {isSelected && (
                          <span className="absolute top-1 right-1 bg-[var(--erp-primary)] text-white rounded-full p-0.5">
                            <Icon name="check" className="text-[12px]" />
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="mt-4 flex items-center justify-between border-t pt-3">
                <button
                  type="button"
                  onClick={() => handleAssignImage(assigningSku.id, "")}
                  className="text-[12px] text-gray-500 hover:text-gray-800"
                >
                  Dùng ảnh chính sản phẩm
                </button>
                <button
                  type="button"
                  onClick={() => setAssigningSku(null)}
                  className="rounded-lg bg-gray-200 px-3.5 py-1.5 text-[12px] font-bold text-gray-700 hover:bg-gray-300"
                >
                  Đóng
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Phóng to ảnh biến thể */}
        {previewImage && (
          <div
            className="fixed inset-0 z-60 bg-black/80 flex items-center justify-center p-4"
            onClick={() => setPreviewImage(null)}
          >
            <div className="relative max-w-lg w-full bg-white rounded-2xl overflow-hidden p-3 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <button
                onClick={() => setPreviewImage(null)}
                className="absolute top-4 right-4 w-8 h-8 rounded-full bg-black/60 text-white grid place-items-center hover:bg-black"
              >
                <Icon name="close" className="text-[18px]" />
              </button>
              <img src={previewImage} alt="Preview" className="w-full max-h-[70vh] object-contain rounded-xl" />
            </div>
          </div>
        )}

        <div className="px-6 py-3 bg-[#f9fafb] border-t border-[#eaecf0] flex items-center justify-between text-[12px] text-[#667085]">
          <span>Tồn kho tổng: <b className="text-[#101828]">{new Intl.NumberFormat('vi-VN').format(product.stockQty)} {product.unitOfMeasure}</b></span>
          {finance && <span>Giá trị tồn (AVCO): <b className="text-[#101828]">{compactVnd(product.stockValue)}</b></span>}
        </div>
      </div>
    </div>
  );
}
