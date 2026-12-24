import { useEffect, useMemo, useState } from "react";
import { type ProductItem } from "@/api/products-list";
import { usePermissions } from "@/hooks/use-permissions";
import { Icon } from "@/pages/products/ui-icon";
import { getAllImages } from "@/lib/image-utils";
import { vnd, unitStockText } from "../model/catalog-format";

export function ProductCard({
  product,
  onView,
  onEdit,
  onDelete,
  onQuickCategory,
  onPrintBarcode,
}: {
  product: ProductItem;
  onView: (p: ProductItem) => void;
  onEdit: (p: ProductItem) => void;
  onDelete: (p: ProductItem) => void;
  onQuickCategory: (p: ProductItem) => void;
  onPrintBarcode: (p: ProductItem) => void;
}) {
  // F10: gia von va loi nhuan chi Owner (co `finance.read`) moi xem; nut sua/xoa
  // chi hien khi co `products.manage`.
  const { can } = usePermissions();
  const finance = can('finance.read');
  const manage = can('products.manage');
  const missingCategory = !product.categoryId;
  const images = useMemo(() => getAllImages(product.imageUrl), [product.imageUrl]);
  const [currentIdx, setCurrentIdx] = useState(0);
  const [isHovered, setIsHovered] = useState(false);

  // Hiệu ứng tự động lướt qua các ảnh biến thể / góc chụp khi hover
  useEffect(() => {
    if (!isHovered || images.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentIdx((prev) => (prev + 1) % images.length);
    }, 1200);
    return () => clearInterval(timer);
  }, [isHovered, images.length]);

  return (
    <article
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => {
        setIsHovered(false);
        setCurrentIdx(0);
      }}
      className="bg-white rounded-xl border border-[#e8eaf0] overflow-hidden flex flex-col shadow-[0_1px_2px_rgba(16,24,40,0.04)] hover:shadow-[0_8px_24px_rgba(16,24,40,0.1)] transition-all duration-300 group"
    >
      <div className="relative h-[200px] bg-[#f2f4f7] overflow-hidden">
        {images.length > 0 && images[currentIdx] ? (
          <img
            src={images[currentIdx]}
            alt={product.name}
            className="w-full h-full object-cover transition-all duration-500 transform group-hover:scale-105"
            loading="lazy"
            onError={(e) => {
              const target = e.currentTarget;
              target.style.display = "none";
              const parent = target.parentElement;
              if (parent) {
                parent.innerHTML = '<div class="w-full h-full flex items-center justify-center bg-[#f2f4f7] text-[#5f6b7a]"><span class="material-symbols-outlined text-[40px]">image</span></div>';
              }
            }}
          />
        ) : (
          <div className="w-full h-full grid place-items-center text-[#5f6b7a]">
            <Icon name="image" className="text-[40px]" />
          </div>
        )}

        {/* Thanh chấm tròn chuyển góc chụp / màu sắc biến thể */}
        {images.length > 1 && (
          <div className="absolute bottom-2.5 inset-x-0 flex items-center justify-center gap-1.5 z-10 pointer-events-auto">
            {images.map((_, idx) => (
              <button
                key={idx}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setCurrentIdx(idx);
                }}
                className={[
                  "h-1.5 rounded-full transition-all duration-300 shadow",
                  idx === currentIdx ? "w-5 bg-white" : "w-1.5 bg-white/60 hover:bg-white",
                ].join(" ")}
                title={`Góc chụp / Màu #${idx + 1}`}
              />
            ))}
          </div>
        )}

        <span className="absolute top-2.5 left-2.5 inline-flex items-center gap-1.5 bg-white/95 backdrop-blur px-2.5 h-[22px] rounded-md text-[12px] font-semibold text-[#344054] shadow-sm">
          <span className={['w-1.5 h-1.5 rounded-full', product.isActive ? 'bg-[#16a34a]' : 'bg-[#98a2b3]'].join(' ')} />
          {product.isActive ? 'Active' : 'Ngừng bán'}
        </span>

        {/* Cảnh báo tồn kho thấp hoặc hết hàng */}
        {product.stockQty === 0 ? (
          <span className="absolute top-9 left-2.5 inline-flex items-center gap-1 bg-red-600/95 text-white px-2 h-[20px] rounded-md text-[12px] font-bold shadow-sm">
            Hết hàng
          </span>
        ) : product.stockQty <= 10 ? (
          <span className="absolute top-9 left-2.5 inline-flex items-center gap-1 bg-amber-700/95 text-white px-2 h-[20px] rounded-md text-[12px] font-bold shadow-sm">
            <Icon name="warning" className="text-[12px]" /> Tồn thấp ({product.stockQty})
          </span>
        ) : null}

        <span className="absolute top-2.5 right-2.5 inline-flex items-center h-[22px] px-2.5 rounded-md bg-[var(--erp-primary)] text-white text-[12px] font-semibold shadow-sm">
          {product.variantCount} Biến thể SKU
        </span>

        <span className="absolute bottom-2.5 left-2.5 inline-flex items-center h-[22px] px-2 rounded bg-[#101828]/85 text-white text-[12px] font-semibold tracking-wide font-mono z-10">
          {product.code}
        </span>
      </div>

      <div className="p-3.5 flex flex-col flex-1">
        {missingCategory ? (
          <button
            type="button"
            onClick={() => onQuickCategory(product)}
            className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[#b54708] bg-amber-50 hover:bg-amber-100 px-2 py-0.5 rounded transition-colors"
            title="Bấm để gán danh mục cho sản phẩm này"
          >
            <Icon name="error" className="text-[15px] text-[#f04438]" />
            <span>Chưa phân loại danh mục</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onQuickCategory(product)}
            className="inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--erp-primary)] bg-emerald-50 hover:bg-indigo-100 px-2 py-0.5 rounded transition-colors"
            title="Bấm để thay đổi hoặc gỡ danh mục này"
          >
            <Icon name="sell" className="text-[15px]" />
            <span>{product.categoryPath}</span>
            <Icon name="edit" className="text-[12px] opacity-70" />
          </button>
        )}

        <h2 className="mt-1.5 text-[15.5px] leading-snug font-bold text-[#101828] line-clamp-2">{product.name}</h2>
        <p className="mt-1 text-[12px] leading-[1.55] text-[#667085] line-clamp-2 min-h-[36px]">{product.description}</p>

        <div className="mt-2.5 rounded-lg bg-[#ecfdf5] px-3 py-2">
          {finance && (
            <div className="flex items-center justify-between text-[12px]">
              <span className="text-[#667085]">Giá vốn (AVCO):</span>
              <span className="font-semibold text-[#344054]">{vnd(product.avgCost)}</span>
            </div>
          )}
          <div className={finance ? "mt-1 flex items-center justify-between text-[12px]" : "flex items-center justify-between text-[12px]"}>
            <span className="text-[#667085]">Giá bán lẻ niêm yết:</span>
            <span className="font-bold text-[var(--erp-primary)]">{vnd(product.avgPrice)}</span>
          </div>
        </div>

        <div className="mt-2.5 flex flex-wrap items-center justify-between gap-x-2 gap-y-2">
          <span className="inline-flex items-center gap-1 text-[12px] text-[#667085] whitespace-nowrap">
            <Icon name="inventory_2" className="text-[14px]" />
            Tồn kho: <b className="font-semibold text-[#344054]">{unitStockText(product.units, product.unitOfMeasure)}</b>
          </span>

          <div className="flex items-center gap-1.5 ml-auto">
            {missingCategory ? (
              <button
                type="button"
                onClick={() => onQuickCategory(product)}
                className="h-8 px-2.5 inline-flex items-center justify-center gap-1 rounded-md bg-[#ecfdf5] text-[var(--erp-primary)] text-[12px] font-bold whitespace-nowrap hover:bg-[#d1fae5] shadow-2xs"
              >
                <Icon name="sell" className="text-[15px]" />
                Gán Danh Mục Nhanh
              </button>
            ) : (
              <button
                onClick={() => onView(product)}
                className="h-8 px-2.5 inline-flex items-center justify-center gap-1 rounded-md bg-white border border-[#d7d9e6] text-[var(--erp-primary)] text-[12px] font-semibold whitespace-nowrap hover:bg-[#ecfdf5]"
              >
                <Icon name="sell" className="text-[15px]" />
                Xem {product.variantCount} SKU
              </button>
            )}

            {/* Nút In tem mã vạch Barcode */}
            <button
              type="button"
              onClick={() => onPrintBarcode(product)}
              aria-label="In tem mã vạch" title="In tem mã vạch Barcode cho sản phẩm này"
              className="w-8 h-8 grid place-items-center rounded-md border border-[#d7d9e6] text-[#475467] hover:bg-[#ecfdf5] hover:text-[var(--erp-primary)] transition-colors"
            >
              <Icon name="print" className="text-[15px]" />
            </button>

            {/* Nút Chỉnh sửa hoạt động */}
            {manage && (
              <button
                onClick={() => onEdit(product)}
                aria-label="Chỉnh sửa sản phẩm" title="Chỉnh sửa sản phẩm"
                className="w-8 h-8 grid place-items-center rounded-md border border-[#d7d9e6] text-[#475467] hover:bg-[#ecfdf5] hover:text-[var(--erp-primary)] transition-colors"
              >
                <Icon name="edit" className="text-[15px]" />
              </button>
            )}

            {/* Nút Xóa hoạt động */}
            {manage && (
              <button
                onClick={() => onDelete(product)}
                aria-label="Xóa sản phẩm" title="Xóa sản phẩm"
                className="w-8 h-8 grid place-items-center rounded-md border border-[#d7d9e6] text-[#475467] hover:bg-[#fef3f2] hover:text-[#b42318] transition-colors"
              >
                <Icon name="delete" className="text-[15px]" />
              </button>
            )}
          </div>
        </div>
      </div>
    </article>
  );
}
