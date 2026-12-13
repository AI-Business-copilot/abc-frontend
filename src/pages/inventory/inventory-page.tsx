import { useEffect, useRef, useState, type ChangeEvent } from "react";

import { CatalogHeader } from "@/pages/products/catalog-header";
import { Icon } from "@/pages/products/ui-icon";
import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";
import {
  inventoryApi,
  type OpeningStockListResponse,
  type OpeningStockSheetDetail,
} from "@/api/inventory";
import {
  OpeningStockVoucherModal,
  type VoucherItem,
} from "@/pages/products/opening-stock-voucher-modal";
import { StockInModal } from "@/pages/inventory/stock-in-modal";

const vnd = (value: number) =>
  new Intl.NumberFormat("vi-VN").format(Math.round(value || 0)) + " đ";

export function InventoryPage() {
  const { profile } = useAuth();
  // F10: tong gia tri von nap chi Owner (co `finance.read`) moi xem.
  const { can } = usePermissions();
  const finance = can("finance.read");
  const [keyword, setKeyword] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<OpeningStockListResponse | null>(null);
  const [error, setError] = useState("");
  const [showStockInModal, setShowStockInModal] = useState(false);
  const [editingDraftId, setEditingDraftId] = useState<string | null>(null);
  const [applyingSheetId, setApplyingSheetId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importError, setImportError] = useState("");
  const excelInputRef = useRef<HTMLInputElement | null>(null);
  const canReceive = can("inventory.receive");

  // Modal xem trước chứng từ A4
  const [activeSheet, setActiveSheet] = useState<OpeningStockSheetDetail | null>(null);
  const [sheetLoading, setSheetLoading] = useState(false);
  const [applyBusy, setApplyBusy] = useState(false);

  const loadSheets = async () => {
    setLoading(true);
    setError("");
    try {
      const res = await inventoryApi.listSheets({
        search: keyword,
        status: statusFilter,
        pageSize: 50,
      });
      setData(res);
    } catch (err: any) {
      setError(err?.message || "Không thể tải danh sách phiếu nạp tồn.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadSheets();
    }, 200);
    return () => clearTimeout(timer);
  }, [keyword, statusFilter]);

  const handleImportExcel = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!/\.xlsx$/i.test(file.name)) {
      setImportError("Chỉ hỗ trợ file Excel .xlsx.");
      return;
    }

    setImporting(true);
    setImportError("");
    try {
      // Backend tao phieu nhap de nguoi dung xem lai tung dong truoc khi ap dung.
      const sheet = await inventoryApi.importSheet(file);
      setEditingDraftId(sheet.id);
      setShowStockInModal(true);
      await loadSheets();
    } catch (err: unknown) {
      setImportError(err instanceof Error ? err.message : "Không thể nhập file Excel.");
    } finally {
      setImporting(false);
    }
  };

  const viewSheet = async (id: string) => {
    setSheetLoading(true);
    try {
      const detail = await inventoryApi.getSheet(id);
      setActiveSheet(detail);
    } catch (err: any) {
      setError("Lỗi khi tải chi tiết phiếu: " + (err?.message || ""));
    } finally {
      setSheetLoading(false);
    }
  };

  const confirmApplySheet = async () => {
    if (!applyingSheetId) return;
    setApplyBusy(true);
    try {
      await inventoryApi.applySheet(applyingSheetId);
      setActiveSheet(null);
      setApplyingSheetId(null);
      await loadSheets();
    } catch (err: any) {
      setError("Lỗi khi áp dụng phiếu: " + (err?.message || ""));
    } finally {
      setApplyBusy(false);
    }
  };

  const stats = data?.stats || {
    totalSheets: 0,
    appliedSheets: 0,
    draftSheets: 0,
    loadedSkuCount: 0,
    totalSkuCount: 0,
    totalOpeningValue: 0,
  };
  const rows = data?.items || [];

  const voucherItems: VoucherItem[] =
    activeSheet?.items.map((it: any) => ({
      id: it.id,
      sku: it.sku,
      name: it.productName || "Sản phẩm",
      attributeText: it.attributeText || "Mặc định",
      unit: it.unit || it.unitOfMeasure || "Cái",
      cost: Number(it.unitCost) || 0,
      quantity: Number(it.quantity) || 0,
      lotNumber: it.lotNumber || undefined,
      manufacturingDate: it.manufacturingDate ? String(it.manufacturingDate).slice(0, 10) : undefined,
      expirationDate: it.expirationDate && String(it.expirationDate).slice(0, 4) !== "2099"
        ? String(it.expirationDate).slice(0, 10)
        : undefined,
    })) || [];

  return (
    <div className="min-h-screen bg-[#f5f6fa] text-[#101828]">
      <CatalogHeader active="inventory" mode="inventory" keyword={keyword} onKeywordChange={setKeyword} />

      <main className="mx-auto max-w-[1580px] px-6 py-5">
        {/* Header Actions */}
        <div className="flex items-center justify-between flex-wrap gap-4">
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[12px] font-bold tracking-wider text-[#0f4c3a] uppercase bg-[#ecfdf5] px-2 py-0.5 rounded">
                Chứng từ kiểm kê & nạp tồn
              </span>
              <span className="text-[12px] text-[#667085]">Lưu trữ &amp; In ấn chuẩn A4</span>
            </div>
            <h1 className="text-[26px] font-extrabold text-gray-900 mt-1">Phiếu Kiểm Kê &amp; Nạp Tồn Kho</h1>
            <p className="text-[13px] text-[#667085] mt-0.5">
              Quản lý toàn bộ lịch sử các phiếu kiểm kê nạp tồn kho đầu kỳ và kiểm kê định kỳ của doanh nghiệp.
            </p>
          </div>

          <div className="flex items-center gap-3">
            {canReceive && (
              <>
                <input
                  ref={excelInputRef}
                  type="file"
                  accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                  className="hidden"
                  onChange={(event) => void handleImportExcel(event)}
                />
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => excelInputRef.current?.click()}
                  title="File .xlsx cần cột Mã SKU, Số lượng, Số lô, Ngày sản xuất, Hạn sử dụng"
                  className="rounded-lg border border-[#0f4c3a]/30 bg-white px-4 py-2.5 text-[13.5px] font-bold text-[#0f4c3a] hover:bg-[#ecfdf5] disabled:opacity-60 transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <Icon
                    name={importing ? "progress_activity" : "upload_file"}
                    className={`text-[18px] ${importing ? "animate-spin" : ""}`}
                  />
                  {importing ? "Đang đọc Excel..." : "Nhập Excel"}
                </button>
              </>
            )}
            <button
              onClick={() => setShowStockInModal(true)}
              className="rounded-lg bg-[#0f4c3a] px-5 py-2.5 text-[13.5px] font-bold text-white shadow-[0_4px_12px_rgba(79,70,229,0.25)] hover:bg-[#0a3528] transition-colors flex items-center gap-1.5 cursor-pointer"
            >
              <Icon name="add_circle" className="text-[18px]" />
              Nạp tồn kho mới
            </button>
          </div>
        </div>

        {importError && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-[13px] text-red-700">
            <Icon name="error" className="text-[18px] mt-0.5 shrink-0" />
            <span className="flex-1">{importError}</span>
            <button
              type="button"
              onClick={() => setImportError("")}
              className="shrink-0 rounded-md px-2 py-0.5 text-[12px] font-semibold text-red-700 hover:bg-red-100"
            >
              Đóng
            </button>
          </div>
        )}

        {/* 4 Summary Stats Cards */}
        <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-xl bg-white p-5 border border-gray-100 shadow-xs">
            <div className="flex justify-between text-[#667085]">
              <span className="text-[13px] font-medium">Tổng số phiếu</span>
              <span className="rounded-lg bg-[#e6efff] p-2 text-[#0a3528]">
                <Icon name="receipt_long" className="text-[20px]" />
              </span>
            </div>
            <p className="mt-3 text-[26px] font-extrabold text-gray-900">
              {stats.totalSheets} <span className="text-[12px] font-normal text-[#667085]">phiếu</span>
            </p>
          </div>

          <div className="rounded-xl bg-white p-5 border border-gray-100 shadow-xs">
            <div className="flex justify-between text-[#667085]">
              <span className="text-[13px] font-medium">Tổng SKU đã nạp</span>
              <span className="rounded-lg bg-[#ecfdf3] p-2 text-[#027a48]">
                <Icon name="category" className="text-[20px]" />
              </span>
            </div>
            <p className="mt-3 text-[26px] font-extrabold text-[#027a48]">
              {stats.loadedSkuCount} <span className="text-[12px] font-normal text-[#667085]">/ {stats.totalSkuCount} SKU</span>
            </p>
          </div>

          {finance && (
            <div className="rounded-xl bg-white p-5 border border-gray-100 shadow-xs">
              <div className="flex justify-between text-[#667085]">
                <span className="text-[13px] font-medium">Tổng giá trị vốn nạp</span>
                <span className="rounded-lg bg-[#ecfdf5] p-2 text-[#0f4c3a]">
                  <Icon name="account_balance_wallet" className="text-[20px]" />
                </span>
              </div>
              <p className="mt-3 text-[24px] font-extrabold text-[#0f4c3a]">
                {vnd(stats.totalOpeningValue)}
              </p>
            </div>
          )}

          <div className="rounded-xl bg-white p-5 border border-gray-100 shadow-xs">
            <div className="flex justify-between text-[#667085]">
              <span className="text-[13px] font-medium">Phiếu nháp cần duyệt</span>
              <span className="rounded-lg bg-[#fef3f2] p-2 text-[#b42318]">
                <Icon name="pending_actions" className="text-[20px]" />
              </span>
            </div>
            <p className={`mt-3 text-[26px] font-extrabold ${stats.draftSheets > 0 ? "text-[#b42318]" : "text-gray-900"}`}>
              {stats.draftSheets} <span className="text-[12px] font-normal text-[#667085]">phiếu</span>
            </p>
          </div>
        </div>

        {/* Filter Toolbar */}
        <section className="mt-5 rounded-xl bg-white p-4 border border-gray-100 shadow-xs flex items-center gap-3 flex-wrap">
          <div className="relative flex-1 min-w-[260px]">
            <Icon name="search" className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[18px] text-[#5f6b7a]" />
            <input
              value={keyword}
              onChange={(e) => setKeyword(e.target.value)}
              placeholder="Tìm kiếm mã phiếu (OSTK-...), ghi chú, người lập..."
              className="h-10 w-full rounded-lg border border-gray-200 bg-[#f9fafb] pl-10 pr-4 text-[13px] outline-none focus:border-[#0f4c3a] focus:bg-white transition-colors"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-10 rounded-lg border border-gray-200 bg-[#f9fafb] px-3.5 text-[13px] text-gray-700 outline-none focus:border-[#0f4c3a]"
          >
            <option value="">Tất cả trạng thái</option>
            <option value="APPLIED">Đã áp dụng vào kho (APPLIED)</option>
            <option value="DRAFT">Bản nháp (DRAFT)</option>
          </select>

          <button
            onClick={() => void loadSheets()}
            className="h-10 px-4 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-[13px] font-semibold text-gray-700 flex items-center gap-1.5 shadow-xs"
          >
            <Icon name="refresh" className="text-[17px] text-gray-500" />
            Làm mới
          </button>
        </section>

        {/* Table Content */}
        <section className="mt-4 overflow-hidden rounded-xl bg-white border-2 border-slate-300 shadow-xs">
          {loading ? (
            <div className="py-16 text-center text-[#667085] text-[13.5px]">
              <Icon name="progress_activity" className="animate-spin text-[24px] text-[#0f4c3a] mb-2 inline-block" />
              <div>Đang tải danh sách phiếu kiểm kê...</div>
            </div>
          ) : error ? (
            <div className="py-12 text-center text-red-600 text-[13px]">{error}</div>
          ) : rows.length === 0 ? (
            <div className="py-16 text-center text-[#667085]">
              <Icon name="inventory_2" className="text-[44px] text-gray-300 mx-auto mb-2" />
              <p className="font-semibold text-gray-700">Chưa có phiếu nạp tồn nào.</p>
              <p className="text-[12.5px] mt-1 text-gray-500">
                Khi bạn hoàn tất Bước 4 trong trình tạo sản phẩm hoặc tạo phiếu mới, phiếu kiểm kê kho sẽ tự động lưu trữ tại đây.
              </p>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[13px]">
                <thead className="bg-[#f8f9fc] border-b-2 border-slate-300 text-[#475467] font-semibold text-[12px]">
                  <tr>
                    <th className="px-5 py-3.5">Mã phiếu</th>
                    <th className="px-4 py-3.5">Người lập</th>
                    <th className="px-4 py-3.5 text-center">Dòng SKU</th>
                    <th className="px-4 py-3.5 text-right">Tổng SL tồn</th>
                    <th className="px-4 py-3.5 text-right">Tổng giá trị vốn</th>
                    <th className="px-4 py-3.5 text-center">Trạng thái</th>
                    <th className="px-4 py-3.5">Ngày lập</th>
                    <th className="px-5 py-3.5 text-right">Thao tác</th>
                  </tr>
                </thead>
                <tbody className="divide-y-2 divide-slate-300">
                  {rows.map((row) => (
                    <tr key={row.id} className="hover:bg-[#fcfdff] transition-colors">
                      <td className="px-5 py-3.5">
                        <button
                          type="button"
                          onClick={() => {
                            if (row.status === "DRAFT") {
                              setEditingDraftId(row.id);
                              setShowStockInModal(true);
                            } else {
                              void viewSheet(row.id);
                            }
                          }}
                          className="font-mono font-bold text-[#0f4c3a] hover:underline flex items-center gap-1.5"
                          title={row.status === "DRAFT" ? "Bấm để tiếp tục sửa và duyệt bản nháp này" : "Bấm để xem và in phiếu"}
                        >
                          <Icon name="receipt" className="text-[16px]" />
                          {row.code || "OSTK-UNNAMED"}
                        </button>
                        {row.note && (
                          <div className="text-[12px] text-gray-500 truncate max-w-[240px] mt-0.5">
                            {row.note}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3.5">
                        <div className="font-medium text-gray-800">{row.createdByName || "Chủ Cửa Hàng"}</div>
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <span className="rounded-full bg-[#f2f4f7] px-2.5 py-0.5 font-mono text-[12px] font-semibold text-gray-700">
                          {row.itemCount} SKU
                        </span>
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-gray-900">
                        {row.totalQty.toLocaleString("vi-VN")}
                      </td>
                      <td className="px-4 py-3.5 text-right font-bold text-[#0f4c3a]">
                        {vnd(row.totalValue)}
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        {row.status === "APPLIED" ? (
                          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-[12px] font-semibold text-emerald-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Đã áp dụng
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-[12px] font-semibold text-amber-700">
                            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
                            Bản nháp
                          </span>
                        )}
                      </td>
                      <td className="px-4 py-3.5 font-mono text-[12px] text-gray-500">
                        {new Date(row.createdAt).toLocaleDateString("vi-VN", {
                          hour: "2-digit",
                          minute: "2-digit",
                          day: "2-digit",
                          month: "2-digit",
                          year: "numeric",
                        })}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <div className="flex items-center justify-end gap-2">
                          {row.status === "DRAFT" ? (
                            <>
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingDraftId(row.id);
                                  setShowStockInModal(true);
                                }}
                                className="rounded-lg bg-[#0f4c3a] px-3 py-1.5 text-[12px] font-bold text-white shadow-xs hover:bg-[#0a3528] transition-colors flex items-center gap-1 cursor-pointer"
                                title="Mở để tiếp tục chỉnh sửa và duyệt áp dụng phiếu"
                              >
                                <Icon name="edit_document" className="text-[15px]" />
                                Sửa &amp; Duyệt
                              </button>
                              <button
                                type="button"
                                onClick={() => void viewSheet(row.id)}
                                className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[12px] font-medium text-gray-700 hover:bg-gray-50 transition-colors flex items-center gap-1"
                              >
                                <Icon name="visibility" className="text-[15px]" />
                                Xem A4
                              </button>
                            </>
                          ) : (
                            <button
                              type="button"
                              onClick={() => void viewSheet(row.id)}
                              className="rounded-lg border border-emerald-200 bg-emerald-50/60 px-3 py-1.5 text-[12px] font-bold text-[#0f4c3a] hover:bg-indigo-100 transition-colors flex items-center gap-1"
                            >
                              <Icon name="visibility" className="text-[15px]" />
                              Xem &amp; In phiếu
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
        </section>
      </main>

      {/* Loading overlay when loading sheet detail */}
      {sheetLoading && (
        <div className="fixed inset-0 z-50 bg-black/30 backdrop-blur-xs grid place-items-center">
          <div className="rounded-xl bg-white p-6 shadow-xl flex items-center gap-3">
            <Icon name="progress_activity" className="animate-spin text-[24px] text-[#0f4c3a]" />
            <span className="text-[13.5px] font-semibold text-gray-800">Đang nạp chi tiết phiếu kiểm kê...</span>
          </div>
        </div>
      )}

      {/* Modal Nạp tồn kho chuyên dụng độc lập */}
      {showStockInModal && (
        <StockInModal
          initialSheetId={editingDraftId}
          onClose={() => {
            setShowStockInModal(false);
            setEditingDraftId(null);
          }}
          onSuccess={() => {
            setShowStockInModal(false);
            setEditingDraftId(null);
            void loadSheets();
          }}
        />
      )}

      {/* Confirmation Dialog khi áp dụng phiếu vào kho chính thức */}
      {applyingSheetId && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-gray-100">
            <div className="flex items-center gap-3">
              <span className="grid h-10 w-10 place-items-center rounded-xl bg-amber-100 text-amber-700">
                <Icon name="warning" className="text-[22px]" />
              </span>
              <div>
                <h3 className="text-[16px] font-bold text-gray-900">Xác nhận áp dụng phiếu kiểm kê</h3>
                <p className="text-[12px] text-gray-500">Số lượng tồn kho sẽ được cập nhật chính thức vào sổ kho.</p>
              </div>
            </div>
            <p className="mt-4 text-[13px] text-gray-700 leading-relaxed">
              Sau khi áp dụng, các biến thể sẽ được nạp tồn đầu kỳ và không thể chuyển về trạng thái nháp. Bạn có chắc muốn tiếp tục?
            </p>
            <div className="mt-6 flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setApplyingSheetId(null)}
                className="rounded-xl border border-gray-300 px-4 py-2 text-[13px] font-semibold text-gray-700 hover:bg-gray-50"
              >
                Hủy bỏ
              </button>
              <button
                type="button"
                disabled={applyBusy}
                onClick={() => void confirmApplySheet()}
                className="inline-flex items-center gap-2 rounded-xl bg-[#0f4c3a] px-4 py-2 text-[13px] font-bold text-white shadow-sm hover:bg-[#0a3528] disabled:opacity-50"
              >
                {applyBusy ? (
                  <>
                    <Icon name="progress_activity" className="animate-spin text-[16px]" />
                    Đang lưu...
                  </>
                ) : (
                  "Đồng ý Áp dụng"
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* OPENING STOCK VOUCHER MODAL (A4 PRINT & PREVIEW) */}
      {activeSheet && (
        <OpeningStockVoucherModal
          voucherCode={activeSheet.code || "OSTK-001"}
          businessName={profile?.business?.name || "CỬA HÀNG ERP"}
          businessAddress={profile?.business?.address || "Việt Nam"}
          businessPhone={profile?.business?.phone || "0900000000"}
          creatorName={activeSheet.createdBy || profile?.user?.fullName || "Quản trị viên"}
          note={activeSheet.note || "Phiếu nạp tồn kho ban đầu"}
          items={voucherItems}
          hasLotTracking={activeSheet.items.some((it) => Boolean(it.lotNumber))}
          onClose={() => setActiveSheet(null)}
          onConfirmPublish={
            activeSheet.status === "DRAFT"
              ? () => setApplyingSheetId(activeSheet.id)
              : undefined
          }
          isPublishing={applyBusy}
        />
      )}
    </div>
  );
}
