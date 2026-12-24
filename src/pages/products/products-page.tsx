import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { productsListApi, type CategoryOption, type ProductItem, type ProductListResponse, type ProductSku } from "@/api/products-list";
import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";
import { CatalogHeader } from "@/pages/products/catalog-header";
import { Icon } from "@/pages/products/ui-icon";
import { BarcodeScannerModal, stopAllGlobalMediaStreams } from "@/pages/products/barcode-scanner-modal";
import { BarcodePrintModal, type PrintableVariant } from "@/pages/products/barcode-print-modal";
import { ProductEditModal } from "@/pages/products/product-edit-modal";
import { ProductExcelModal } from "@/pages/products/product-excel-modal";
import { SellingPriceDefaultsDialog } from "@/pages/products/selling-price-defaults-dialog";
import { vnd } from "./model/catalog-format";
import { StatCard } from "./components/catalog-stat-card";
import { ProductCard } from "./components/product-card";
import { SkuModal } from "./components/sku-modal";
import { VariantLotsModal } from "./components/variant-lots-modal";
import { QuickCategoryModal } from "./components/quick-category-modal";

export default function ProductsPage() {
  const { profile } = useAuth();
  return <ProductsWorkspace key={`${profile?.user.id}:${profile?.business?.id}`} />;
}

function ProductsWorkspace() {
  const navigate = useNavigate();
  const location = useLocation();
  const [notice, setNotice] = useState((location.state as { notice?: string } | null)?.notice || '');
  const { profile } = useAuth();
  // F10: so lieu tai chinh (gia von, loi nhuan) chi Owner (co `finance.read`) moi xem;
  // nut tao/sua/xoa san pham chi hien khi co `products.manage`.
  const { can } = usePermissions();
  const finance = can('finance.read');
  const manage = can('products.manage');
  const business = profile?.business ?? null;

  const [data, setData] = useState<ProductListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const filterKey = `abc:products:filters:${profile?.user.id}:${business?.id}`;
  const savedFilters = useMemo(() => {
    try {
      const value: unknown = JSON.parse(sessionStorage.getItem(filterKey) || '{}');
      return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
    }
    catch { return {}; }
  }, [filterKey]);
  const savedText = (key: string) => typeof savedFilters[key] === 'string' ? savedFilters[key] as string : '';
  const [keyword, setKeyword] = useState(() => savedText('keyword'));
  const [debouncedKeyword, setDebouncedKeyword] = useState(() => savedText('keyword'));
  const [categoryId, setCategoryId] = useState(() => savedText('categoryId'));
  const [status, setStatus] = useState(() => savedText('status'));
  const [page, setPage] = useState(() => Math.max(1, Math.trunc(Number(savedFilters.page) || 1)));
  const [pageSize, setPageSize] = useState(() => [6, 12, 24, 48].includes(Number(savedFilters.pageSize)) ? Number(savedFilters.pageSize) : 12);
  const [view, setView] = useState<'grid' | 'table'>(() => savedFilters.view === 'grid' ? 'grid' : 'table');
  useEffect(() => {
    try { sessionStorage.setItem(filterKey, JSON.stringify({ keyword, categoryId, status, page, pageSize, view })); }
    catch { /* Browsing remains available when session storage is full or blocked. */ }
  }, [filterKey, keyword, categoryId, status, page, pageSize, view]);
  const [selected, setSelected] = useState<ProductItem | null>(null);

  // Modal Xóa sản phẩm
  const [deletingProduct, setDeletingProduct] = useState<ProductItem | null>(null);
  const [editingProduct, setEditingProduct] = useState<ProductItem | null>(null);
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [showScannerModal, setShowScannerModal] = useState(false);
  const [showExcelModal, setShowExcelModal] = useState(false);
  const [showPriceDefaults, setShowPriceDefaults] = useState(false);
  const [quickCategoryProduct, setQuickCategoryProduct] = useState<ProductItem | null>(null);
  const [barcodeVariants, setBarcodeVariants] = useState<PrintableVariant[] | null>(null);
  const [viewingLots, setViewingLots] = useState<{ sku: ProductSku; product: ProductItem } | null>(null);

  // Debounce gọi server ở mức thấp (100ms) để không spam network
  useEffect(() => {
    const t = setTimeout(() => setDebouncedKeyword(keyword.trim()), 100);
    return () => clearTimeout(t);
  }, [keyword]);

  const previousFilters = useRef({ q: debouncedKeyword, categoryId, status, pageSize });
  useEffect(() => {
    const previous = previousFilters.current;
    if (previous.q !== debouncedKeyword || previous.categoryId !== categoryId || previous.status !== status || previous.pageSize !== pageSize) setPage(1);
    previousFilters.current = { q: debouncedKeyword, categoryId, status, pageSize };
  }, [debouncedKeyword, categoryId, status, pageSize]);

  const fetchProducts = async () => {
    setLoading(true);
    setError('');
    try {
      const res = await productsListApi.list({ q: debouncedKeyword, categoryId, status, page, pageSize });
      setData(res.data);
    } catch (err: any) {
      setError(err?.message || 'Không tải được dữ liệu sản phẩm');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchProducts();
  }, [debouncedKeyword, categoryId, status, page, pageSize]);

  const stats = data?.stats;
  const categories: CategoryOption[] = data?.categories ?? [];
  const rawItems = data?.items ?? [];
  const pagination = data?.pagination ?? { page: 1, pageSize, total: 0, totalPages: 1 };

  // The API searches the full dataset and owns category/status semantics and totals.
  const items = rawItems;

  const rangeFrom = pagination.total === 0 ? 0 : (pagination.page - 1) * pagination.pageSize + 1;
  const rangeTo = Math.min(pagination.page * pagination.pageSize, pagination.total);

  const pageNumbers = useMemo(() => {
    const total = pagination.totalPages;
    const current = pagination.page;
    if (total <= 7) return Array.from({ length: total }, (_, i) => i + 1);
    const pages: (number | '…')[] = [1];
    if (current > 3) pages.push('…');
    for (let p = Math.max(2, current - 1); p <= Math.min(total - 1, current + 1); p++) pages.push(p);
    if (current < total - 2) pages.push('…');
    pages.push(total);
    return pages;
  }, [pagination.page, pagination.totalPages]);

  // ==========================================
  // MỤC 9: HÀNH ĐỘNG CHỈNH SỬA & XÓA SẢN PHẨM
  // ==========================================
  const handleEditProduct = (product: ProductItem) => {
    setEditingProduct(product);
  };

  const handleOpenDelete = (product: ProductItem) => {
    setDeletingProduct(product);
  };

  const handleConfirmDelete = async () => {
    if (!deletingProduct) return;
    setDeleteBusy(true);
    setError('');
    try {
      const result = await productsListApi.delete(deletingProduct.id);
      setNotice(result.message || `Đã xóa sản phẩm “${deletingProduct.name}”.`);
      setDeletingProduct(null);
      await fetchProducts();
    } catch (err: any) {
      setError(err?.message || 'Lỗi khi xóa sản phẩm');
    } finally {
      setDeleteBusy(false);
    }
  };

  const handlePrintAll = () => {
    const allVariants: PrintableVariant[] = items.flatMap((p) =>
      p.skus.map((s, idx) => ({
        id: s.id,
        sku: s.sku,
        barcode: s.barcode || s.sku,
        templateName: p.name,
        attributeText: `Biến thể #${idx + 1}`,
        price: s.basePrice,
      })),
    );
    if (allVariants.length === 0) {
      setError('Chưa có sản phẩm hoặc biến thể nào để in tem mã vạch.');
      return;
    }
    setBarcodeVariants(allVariants);
  };

  const handlePrintProduct = (product: ProductItem) => {
    const printable: PrintableVariant[] = product.skus.map((s, idx) => ({
      id: s.id,
      sku: s.sku,
      barcode: s.barcode || s.sku,
      templateName: product.name,
      attributeText: `Biến thể #${idx + 1}`,
      price: s.basePrice,
    }));
    if (printable.length === 0) {
      setError(`Sản phẩm “${product.name}” chưa có biến thể nào.`);
      return;
    }
    setBarcodeVariants(printable);
  };

  return (
    <div className="abc-products min-h-screen bg-[#f5f6fa] text-[#101828]">
      <CatalogHeader active="products" keyword={keyword} onKeywordChange={setKeyword} />

      <main id="workspace-content" tabIndex={-1} aria-busy={loading} className="max-w-[1560px] mx-auto px-6 py-5">
        {/* Title */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div>
            <nav className="mb-1 flex items-center gap-1.5 text-[12px] text-[#5f6b7a]" aria-label="Breadcrumb">
              <Link className="hover:text-[var(--erp-primary)]" to="/app/products">Vận hành</Link>
              <span>/</span>
              <span className="font-semibold text-[#475467]">Sản phẩm</span>
              {business && <><span>•</span><span>{business.name}</span></>}
            </nav>
            <h1 className="text-[26px] leading-tight font-extrabold tracking-tight">Sản phẩm</h1>
            <p className="mt-1 text-[12.5px] text-[#667085]">
              Danh mục sản phẩm, biến thể, giá bán và tình trạng tồn kho.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Link
              to="/inventory"
              className="h-10 px-3.5 inline-flex items-center gap-1.5 rounded-lg border border-[#a7f3d0] bg-white text-[var(--erp-primary)] text-[12.5px] font-semibold hover:bg-[#ecfdf5] shadow-sm transition-colors"
            >
              <Icon name="receipt_long" className="text-[18px]" />
              Phiếu kiểm kê kho
            </Link>
            <button
              type="button"
              onClick={handlePrintAll}
              className="h-10 px-3.5 inline-flex items-center gap-1.5 rounded-lg border border-[#a7f3d0] bg-white text-[var(--erp-primary)] text-[12.5px] font-semibold hover:bg-[#ecfdf5] shadow-sm transition-colors"
            >
              <Icon name="print" className="text-[18px]" />
              In tem mã vạch
            </button>
            <button
              type="button"
              onClick={() => setShowScannerModal(true)}
              className="h-10 px-3.5 inline-flex items-center gap-1.5 rounded-lg border border-[#a7f3d0] bg-white text-[var(--erp-primary)] text-[12.5px] font-semibold hover:bg-[#ecfdf5] shadow-sm transition-colors"
            >
              <Icon name="qr_code_scanner" className="text-[18px]" />
              Quét mã vạch
            </button>
            <button
              type="button"
              onClick={() => setShowExcelModal(true)}
              className="h-10 px-3.5 inline-flex items-center gap-1.5 rounded-lg border border-[#d0d5dd] bg-white text-[#344054] text-[12.5px] font-semibold hover:bg-[#f9fafb]"
            >
              <Icon name="download" className="text-[18px]" />
              Nhập/Xuất Excel
              <Icon name="expand_more" className="text-[17px] text-[#5f6b7a]" />
            </button>
            {finance && manage && (
              <button type="button" onClick={() => setShowPriceDefaults(true)} className="h-10 px-3.5 inline-flex items-center gap-1.5 rounded-lg border border-[#a7f3d0] bg-white text-[var(--erp-primary)] text-[12.5px] font-semibold hover:bg-[#ecfdf5]">
                <Icon name="sell" className="text-[18px]" />
                Thiết lập giá chung
              </button>
            )}
            {manage && (
              <button onClick={() => navigate('/products/new')} className="h-10 px-4 inline-flex items-center gap-1.5 rounded-lg bg-[var(--erp-primary)] text-white text-[12.5px] font-semibold  hover:bg-[var(--erp-primary-hover)]">
                <Icon name="add_circle" className="text-[18px]" />
                Thêm sản phẩm mới
              </button>
            )}
          </div>
        </div>

        {notice && (
          <div className="mt-4 rounded-lg bg-[#ecfdf3] border border-[#abefc6] text-[#065f46] text-[12.5px] px-4 py-2.5 flex items-center justify-between">
            <span>{notice}</span>
            <button aria-label="Đóng thông báo" onClick={() => setNotice('')} className="text-[#065f46] hover:opacity-75">✕</button>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-lg bg-[#fef3f2] border border-[#fecdca] text-[#b42318] text-[12.5px] px-4 py-2.5">
            {error}
          </div>
        )}

        {/* Stats */}
        <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <StatCard label="Tổng sản phẩm" value={String(stats?.totalTemplates ?? 0)} suffix="mẫu hàng" icon="inventory_2">
            <div className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-[var(--erp-primary)] bg-[#ecfdf5] rounded-md px-2.5 py-1.5">
              <span className="w-1.5 h-1.5 rounded-full bg-[var(--erp-primary)]" />
              {stats?.totalVariants ?? 0} Biến thể SKU
            </div>
          </StatCard>

          <StatCard label="Cơ cấu danh mục" value={String(stats?.totalCategories ?? 0)} suffix="Danh mục cấp 1 & 2" icon="category">
            <div className="flex items-center justify-between gap-2 text-[12px]">
              <span className="inline-flex items-center gap-1 text-[#667085] truncate">
                <span className="w-1.5 h-1.5 rounded-full bg-[var(--erp-primary)]" />
                {(stats?.topCategories ?? []).map((c) => `${c.name} (${c.count})`).join(' • ') || 'Chưa có danh mục'}
              </span>
              <span className="font-bold text-[#101828] whitespace-nowrap">{stats?.activePercent ?? 0}% đang bán</span>
            </div>
          </StatCard>

          {finance && (
            <StatCard label="Tổng giá vốn tồn kho (AVCO)" value={vnd(stats?.totalStockValue ?? 0)} icon="payments">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[12px] text-[#667085]">Bình quân gia quyền thực tế</span>
                <span className="text-[12px] font-semibold text-[#065f46] bg-[#ecfdf3] rounded px-2 py-1 whitespace-nowrap">
                  Lợi nhuận gộp ~{stats?.grossMarginPercent ?? 0}%
                </span>
              </div>
            </StatCard>
          )}

          <StatCard label="Cảnh báo" value={String(stats?.missingCategoryCount ?? 0)} suffix="Sản phẩm chưa phân loại" icon="warning" tone="warning">
            <button
              onClick={() => setStatus('missing-category')}
              className="inline-flex items-center gap-1.5 text-[12px] font-bold text-[#b42318] bg-[#fee4e2] rounded-md px-2.5 py-1.5 hover:bg-[#fdd8d5]"
            >
              Gán ngay
              <Icon name="arrow_forward" className="text-[12px]" />
            </button>
          </StatCard>
        </div>

        {/* Filters */}
        <div className="mt-4 bg-white rounded-xl border border-[#e8eaf0] p-3 flex flex-wrap items-center gap-2.5 shadow-sm">
          <div className="relative flex-1 min-w-[260px]">
            <Icon name="search" className="absolute left-3 top-1/2 -translate-y-1/2 text-[18px] text-[#5f6b7a]" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              aria-label="Tìm sản phẩm" placeholder="Tìm tên sản phẩm, mã hàng hoặc SKU…"
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-[#e4e7ec] text-[12.5px] outline-none focus:border-[var(--erp-primary)] focus:ring-2 focus:ring-[#a7f3d0] placeholder:text-[#5f6b7a]"
            />
          </div>

          <div className="relative">
            <select
              aria-label="Lọc theo danh mục" value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
              className="h-10 min-w-[190px] appearance-none pl-9 pr-9 rounded-lg border border-[#e4e7ec] bg-white text-[12.5px] font-medium text-[#344054] outline-none focus:border-[var(--erp-primary)]"
            >
              <option value="">Tất cả danh mục ({stats?.totalCategories ?? 0})</option>
              {categories
                .filter((c) => !c.parentId)
                .map((parent) => (
                  <optgroup key={parent.id} label={parent.name}>
                    <option value={parent.id}>{parent.name} (tất cả)</option>
                    {categories
                      .filter((c) => c.parentId === parent.id)
                      .map((child) => (
                        <option key={child.id} value={child.id}>
                          {child.name} ({child.count})
                        </option>
                      ))}
                  </optgroup>
                ))}
            </select>
            <Icon name="filter_alt" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[17px] text-[#5f6b7a] pointer-events-none" />
            <Icon name="expand_more" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[17px] text-[#5f6b7a] pointer-events-none" />
          </div>

          <div className="relative">
            <select
              aria-label="Lọc theo trạng thái" value={status}
              onChange={(e) => setStatus(e.target.value)}
              className="h-10 min-w-[175px] appearance-none pl-9 pr-9 rounded-lg border border-[#e4e7ec] bg-white text-[12.5px] font-medium text-[#344054] outline-none focus:border-[var(--erp-primary)]"
            >
              <option value="">Tất cả trạng thái</option>
              <option value="active">Đang bán</option>
              <option value="inactive">Ngừng bán</option>
              <option value="missing-category">Chưa phân loại</option>
            </select>
            <Icon name="toggle_on" className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[17px] text-[#5f6b7a] pointer-events-none" />
            <Icon name="expand_more" className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[17px] text-[#5f6b7a] pointer-events-none" />
          </div>

          <div className="ml-auto flex items-center gap-1 bg-white rounded-lg border border-[#e4e7ec] p-1">
            <button
              aria-pressed={view === 'grid'} onClick={() => setView('grid')}
              className={[
                'h-8 px-3 inline-flex items-center gap-1.5 rounded-md text-[12px] font-semibold',
                view === 'grid' ? 'bg-[#ecfdf5] text-[var(--erp-primary)]' : 'text-[#667085] hover:bg-[#f9fafb]',
              ].join(' ')}
            >
              <Icon name="grid_view" className="text-[16px]" />
              Lưới thẻ
            </button>
            <button
              aria-pressed={view === 'table'} onClick={() => setView('table')}
              className={[
                'h-8 px-3 inline-flex items-center gap-1.5 rounded-md text-[12px] font-semibold',
                view === 'table' ? 'bg-[#ecfdf5] text-[var(--erp-primary)]' : 'text-[#667085] hover:bg-[#f9fafb]',
              ].join(' ')}
            >
              <Icon name="table_rows" className="text-[16px]" />
              Bảng danh sách
            </button>
          </div>
        </div>

        {/* Content */}
        {loading && !data ? (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="bg-white rounded-xl border border-[#e8eaf0] h-[390px] animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="mt-4 bg-white rounded-xl border border-[#e8eaf0] py-20 text-center">
            <Icon name="inventory_2" className="text-[44px] text-[#d0d5dd]" />
            <p className="mt-2 text-[13.5px] font-semibold text-[#344054]">Không tìm thấy sản phẩm phù hợp</p>
            <p className="text-[12px] text-[#5f6b7a]">Thử đổi từ khóa hoặc bộ lọc danh mục.</p>
          </div>
        ) : view === 'grid' ? (
          <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
            {items.map((product) => (
              <ProductCard
                key={product.id}
                product={product}
                onView={setSelected}
                onEdit={handleEditProduct}
                onDelete={handleOpenDelete}
                onQuickCategory={(p) => setQuickCategoryProduct(p)}
                onPrintBarcode={handlePrintProduct}
              />
            ))}
          </div>
        ) : (
          <div className="erp-product-table mt-4 bg-white rounded-xl border border-[#e8eaf0] overflow-x-auto shadow-sm" tabIndex={0} role="region" aria-label="Danh sách sản phẩm · cuộn ngang để xem thêm cột">
            <table className="w-full text-[12.5px]">
              <thead className="bg-[#f9fafb] text-[#667085]">
                <tr>
                  <th className="text-left font-medium px-4 py-3">Mã sản phẩm</th>
                  <th className="text-left font-medium px-4 py-3">Tên sản phẩm</th>
                  <th className="text-left font-medium px-4 py-3">Danh mục</th>
                  {finance && <th className="text-right font-medium px-4 py-3">Giá vốn</th>}
                  <th className="text-right font-medium px-4 py-3">Giá bán</th>
                  <th className="text-right font-medium px-4 py-3">Biến thể</th>
                  <th className="text-right font-medium px-4 py-3">Tồn kho</th>
                  <th className="text-center font-medium px-4 py-3">Trạng thái</th>
                  <th className="text-right font-medium px-4 py-3">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {items.map((product) => (
                  <tr key={product.id} className="border-t border-[#f2f4f7] hover:bg-[#fafbff]">
                    <td className="px-4 py-3 font-mono text-[12px] font-semibold text-[var(--erp-primary)]">{product.code}</td>
                    <td className="px-4 py-3 font-semibold text-[#101828]">
                      <button
                        onClick={() => setSelected(product)}
                        className="text-left hover:text-[var(--erp-primary)]"
                      >
                        {product.name}
                      </button>
                    </td>
                    <td className="px-4 py-3 text-[#667085]">
                      {product.categoryPath ? (
                        product.categoryPath
                      ) : (
                        <button
                          type="button"
                          onClick={() => setQuickCategoryProduct(product)}
                          className="inline-flex items-center gap-1 text-[12px] font-bold text-[#e64a19] bg-orange-50 border border-orange-200 px-2 py-0.5 rounded hover:bg-orange-100 transition-colors"
                        >
                          <Icon name="sell" className="text-[13px]" /> Gán ngay
                        </button>
                      )}
                    </td>
                    {finance && <td className="px-4 py-3 text-right text-[#475467]">{vnd(product.avgCost)}</td>}
                    <td className="px-4 py-3 text-right font-semibold text-[var(--erp-primary)]">{vnd(product.avgPrice)}</td>
                    <td className="px-4 py-3 text-right">{product.variantCount}</td>
                    <td className="px-4 py-3 text-right">{product.stockQty}</td>
                    <td className="px-4 py-3 text-center">
                      <span
                        className={[
                          'inline-flex items-center gap-1.5 px-2 py-0.5 rounded text-[12px] font-semibold',
                          product.isActive ? 'bg-[#ecfdf3] text-[#065f46]' : 'bg-[#f2f4f7] text-[#667085]',
                        ].join(' ')}
                      >
                        <span className={['w-1.5 h-1.5 rounded-full', product.isActive ? 'bg-[#12b76a]' : 'bg-[#98a2b3]'].join(' ')} />
                        {product.isActive ? 'Đang bán' : 'Ngừng bán'}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="flex items-center justify-end gap-1.5">
                        <button
                          onClick={() => handlePrintProduct(product)}
                          aria-label="In tem mã vạch" title="In tem mã vạch Barcode"
                          className="w-7 h-7 grid place-items-center rounded border border-[#d7d9e6] text-[#475467] hover:bg-[#ecfdf5] hover:text-[var(--erp-primary)]"
                        >
                          <Icon name="print" className="text-[14px]" />
                        </button>
                        {manage && (
                          <button
                            onClick={() => handleEditProduct(product)}
                            aria-label="Chỉnh sửa sản phẩm" title="Chỉnh sửa sản phẩm"
                            className="w-7 h-7 grid place-items-center rounded border border-[#d7d9e6] text-[#475467] hover:bg-[#ecfdf5] hover:text-[var(--erp-primary)]"
                          >
                            <Icon name="edit" className="text-[14px]" />
                          </button>
                        )}
                        {manage && (
                          <button
                            onClick={() => handleOpenDelete(product)}
                            aria-label="Xóa sản phẩm" title="Xóa sản phẩm"
                            className="w-7 h-7 grid place-items-center rounded border border-[#d7d9e6] text-[#475467] hover:bg-[#fef3f2] hover:text-[#b42318]"
                          >
                            <Icon name="delete" className="text-[14px]" />
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        <div className="mt-4 bg-white rounded-xl border border-[#e8eaf0] px-4 py-3 flex flex-wrap items-center gap-4">
          <div className="text-[12px] text-[#667085]">
            Hiển thị <b className="text-[#344054]">{rangeFrom}–{rangeTo}</b> trong tổng số{' '}
            <b className="text-[#344054]">{pagination.total}</b> sản phẩm ({stats?.totalVariants ?? 0} SKU)
          </div>

          <div className="flex items-center gap-2 text-[12px] text-[#667085]">
            Hiển thị mỗi trang:
            <select
              aria-label="Số sản phẩm mỗi trang" value={pageSize}
              onChange={(e) => setPageSize(Number(e.target.value))}
              className="h-8 px-2 rounded-md border border-[#e4e7ec] bg-white text-[12px] font-semibold text-[#344054] outline-none"
            >
              {[6, 12, 24, 48].map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>

          <div className="ml-auto flex items-center gap-1">
            <button
              aria-label="Trang trước"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={pagination.page <= 1}
              className="w-8 h-8 grid place-items-center rounded-md text-[#667085] hover:bg-[#f2f4f7] disabled:opacity-40 disabled:hover:bg-transparent"
            >
              <Icon name="chevron_left" className="text-[18px]" />
            </button>
            {pageNumbers.map((p, idx) =>
              p === '…' ? (
                <span key={`e${idx}`} className="w-8 h-8 grid place-items-center text-[#5f6b7a]">…</span>
              ) : (
                <button
                  key={p}
                  onClick={() => setPage(p)}
                  className={[
                    'min-w-8 h-8 px-2 rounded-md text-[12.5px] font-semibold',
                    p === pagination.page ? 'bg-[var(--erp-primary)] text-white' : 'text-[#475467] hover:bg-[#f2f4f7]',
                  ].join(' ')}
                >
                  {p}
                </button>
              )
            )}
            <button
              aria-label="Trang tiếp theo"
              onClick={() => setPage((p) => Math.min(pagination.totalPages, p + 1))}
              disabled={pagination.page >= pagination.totalPages}
              className="w-8 h-8 grid place-items-center rounded-md text-[#667085] hover:bg-[#f2f4f7] disabled:opacity-40 disabled:hover:bg-transparent"
            >
              <Icon name="chevron_right" className="text-[18px]" />
            </button>
          </div>
        </div>
      </main>

      {selected && (
        <SkuModal
          product={selected}
          onClose={() => setSelected(null)}
          onPrintVariants={(v) => setBarcodeVariants(v)}
          onOpenLots={(sku, prod) => setViewingLots({ sku, product: prod })}
        />
      )}

      {viewingLots && (
        <VariantLotsModal
          sku={viewingLots.sku}
          product={viewingLots.product}
          onClose={() => setViewingLots(null)}
        />
      )}

      {/* MODAL IN TEM MÃ VẠCH TẬP TRUNG */}
      {barcodeVariants && (
        <BarcodePrintModal
          shopName={business?.name || "CỬA HÀNG ERP"}
          variants={barcodeVariants}
          onClose={() => setBarcodeVariants(null)}
        />
      )}

      {showScannerModal && (
        <BarcodeScannerModal
          products={rawItems}
          onClose={() => {
            stopAllGlobalMediaStreams();
            setShowScannerModal(false);
          }}
          onSelectProduct={(p) => setSelected(p)}
        />
      )}

      {showPriceDefaults && (
        <SellingPriceDefaultsDialog onClose={() => setShowPriceDefaults(false)} onSaved={(message) => { setNotice(message); void fetchProducts(); }} />
      )}

      {showExcelModal && (
        <ProductExcelModal
          onClose={() => setShowExcelModal(false)}
          onSaved={(message) => {
            setShowExcelModal(false);
            setNotice(message);
            void fetchProducts();
          }}
        />
      )}

      {/* MODAL CHỈNH SỬA NHANH SẢN PHẨM & BIẾN THỂ */}
      {editingProduct && (
        <ProductEditModal
          product={editingProduct}
          categories={categories}
          onClose={() => setEditingProduct(null)}
          onSaved={() => {
            setNotice(`Đã cập nhật thông tin sản phẩm “${editingProduct.name}”.`);
            setEditingProduct(null);
            void fetchProducts();
          }}
        />
      )}

      {/* MODAL GÁN NHANH DANH MỤC (1-CLICK KHÔNG CẦN QUA WIZARD) */}
      {quickCategoryProduct && (
        <QuickCategoryModal
          product={quickCategoryProduct}
          categories={categories}
          onClose={() => setQuickCategoryProduct(null)}
          onSaved={() => {
            setNotice(`Đã gán danh mục thành công cho “${quickCategoryProduct.name}”.`);
            setQuickCategoryProduct(null);
            void fetchProducts();
          }}
        />
      )}

      {/* MODAL XÁC NHẬN XÓA SẢN PHẨM CHA */}
      {deletingProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600 mb-4">
              <Icon name="delete_forever" className="text-[26px]" />
            </div>
            <h3 className="text-[18px] font-bold text-gray-900">Xóa sản phẩm</h3>
            <p className="mt-2 text-[14px] leading-relaxed text-gray-600">
              Bạn có chắc chắn muốn xóa sản phẩm <b className="text-gray-900 font-semibold">“{deletingProduct.name}”</b> ({deletingProduct.code})?
            </p>
            <div className="mt-3 rounded-lg bg-amber-50 border border-amber-200 p-3 text-[12px] text-amber-800">
              <b>Lưu ý:</b> Nếu sản phẩm chưa có giao dịch kho, hệ thống sẽ xóa hoàn toàn cả {deletingProduct.variantCount} biến thể. Nếu đã phát sinh giao dịch, hệ thống sẽ tự động chuyển sang trạng thái <b>Ngừng bán</b> để đảm bảo toàn vẹn số liệu kế toán.
            </div>
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => setDeletingProduct(null)}
                className="rounded-xl border border-gray-300 bg-white px-4 py-2.5 text-[13px] font-semibold text-gray-700 hover:bg-gray-50"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={deleteBusy}
                onClick={() => void handleConfirmDelete()}
                className="rounded-xl bg-red-600 px-5 py-2.5 text-[13px] font-bold text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deleteBusy ? 'Đang xử lý...' : 'Xác nhận xóa'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
