import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { CheckCircle2, Eye, PackageCheck, Plus, Search, Trash2, Truck } from "lucide-react";
import { inventoryApi, type SearchVariantItem } from "@/api/inventory";
import { purchasesApi, type Receipt, type ReceiptDetail, type ReceiptItem } from "@/api/purchases";
import { returnsApi, type VendorReturnLotSource, type VendorReturnRecord } from "@/api/returns";
import { Modal } from "@/components/ui/modal";
import { formatDateTimeVi, formatDateVi } from "@/lib/format";
import { usePermissions } from "@/hooks/use-permissions";
import { money as formatVnd, useLoad } from "@/pages/purchases/shared";
import { lotReturnPrefill, parseRefundPct, type LotReturnPrefill } from "./lot-prefill";

interface VendorReturnLine {
  key: string;
  variant: SearchVariantItem;
  source: "SELLABLE" | "DAMAGED_STOCK";
  lotId: string;
  availableLots: Array<{
    id: string;
    lotNumber: string;
    expirationDate: string | null;
    quantityOnHand: number;
    damagedQuantity?: number;
  }>;
  returnQty: number;
  returnUnitPrice: number;
}

function getLineAvailableStock(line: VendorReturnLine): { sellable: number; damaged: number; active: number } {
  if (line.variant.hasLotTracking && line.lotId) {
    const lot = line.availableLots.find((l) => l.id === line.lotId);
    const sellable = lot?.quantityOnHand ?? 0;
    const damaged = lot?.damagedQuantity ?? 0;
    return {
      sellable,
      damaged,
      active: line.source === "DAMAGED_STOCK" ? damaged : sellable,
    };
  }
  const sellable = line.variant.onHand ?? 0;
  const damaged = line.variant.damagedQuantity ?? 0;
  return {
    sellable,
    damaged,
    active: line.source === "DAMAGED_STOCK" ? damaged : sellable,
  };
}

export function VendorReturnsPage() {
  const [searchParams] = useSearchParams();
  // An alert about a lot that reached its handling mark opens this page with the lot: ?lotItemId=&refundPct=
  const lotItemId = searchParams.get("lotItemId") || "";
  const refundPct = parseRefundPct(searchParams.get("refundPct"));
  const [lotPrefill, setLotPrefill] = useState<{ source: VendorReturnLotSource; plan: LotReturnPrefill } | null>(null);
  const initialSupplierId = searchParams.get("supplierId") || lotPrefill?.plan.supplierId || "";
  const initialReceiptId = searchParams.get("receiptId") || lotPrefill?.plan.receiptId || "";

  const { isOwner, can } = usePermissions();
  const canCreate = isOwner || can("vendor_returns.create");

  const suppliersResult = useLoad(returnsApi.getSuppliers, []);
  const [selectedSupplierId, setSelectedSupplierId] = useState(initialSupplierId);
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [selectedReceiptId, setSelectedReceiptId] = useState(initialReceiptId);
  const [receiptDetail, setReceiptDetail] = useState<ReceiptDetail | null>(null);
  const [loadingReceiptDetail, setLoadingReceiptDetail] = useState(false);

  const [skuQuery, setSkuQuery] = useState("");
  const [skuCandidates, setSkuCandidates] = useState<SearchVariantItem[]>([]);
  const [items, setItems] = useState<VendorReturnLine[]>([]);
  const [confirmedHandover, setConfirmedHandover] = useState(false);

  const [busy, setBusy] = useState(false);
  const [returnRequestId, setReturnRequestId] = useState(() => crypto.randomUUID());
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [historySearch, setHistorySearch] = useState("");

  // Modal chi tiết phiếu xuất trả
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [detailRecord, setDetailRecord] = useState<VendorReturnRecord | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const history = useLoad(
    () => returnsApi.listVendorReturns({ page: 1, pageSize: 20, search: historySearch }),
    [historySearch, notice],
  );

  const selectedSupplier = useMemo(
    () => suppliersResult.data?.find((s) => s.id === selectedSupplierId) || null,
    [suppliersResult.data, selectedSupplierId],
  );

  useEffect(() => {
    if (initialSupplierId) setSelectedSupplierId(initialSupplierId);
  }, [initialSupplierId]);

  // Nạp danh sách phiếu nhập ĐÃ NHẬN theo NCC đã chọn
  useEffect(() => {
    if (!selectedSupplierId) {
      setReceipts([]);
      setSelectedReceiptId("");
      setReceiptDetail(null);
      return;
    }
    void purchasesApi
      .receipts({ supplierId: selectedSupplierId, status: "RECEIVED", pageSize: 30 })
      .then((res) => {
        setReceipts(res.items);
        if (initialReceiptId && res.items.some((r) => r.id === initialReceiptId)) {
          setSelectedReceiptId(initialReceiptId);
        } else {
          setSelectedReceiptId((prev) => (res.items.some((r) => r.id === prev) ? prev : ""));
        }
      })
      .catch(() => setReceipts([]));
  }, [selectedSupplierId, initialReceiptId]);

  // Tự động tải chi tiết phiếu nhập gốc khi chọn receiptId để cho phép chọn nhanh hàng đã nhập
  useEffect(() => {
    if (!selectedReceiptId) {
      setReceiptDetail(null);
      return;
    }
    let cancelled = false;
    setLoadingReceiptDetail(true);
    void purchasesApi
      .receipt(selectedReceiptId)
      .then((detail) => {
        if (!cancelled) setReceiptDetail(detail);
      })
      .catch(() => {
        if (!cancelled) setReceiptDetail(null);
      })
      .finally(() => {
        if (!cancelled) setLoadingReceiptDetail(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedReceiptId]);

  // Autocomplete SKU từ kho
  useEffect(() => {
    if (!canCreate) return;
    const timer = setTimeout(() => {
      if (!skuQuery.trim()) {
        setSkuCandidates([]);
        return;
      }
      void inventoryApi
        .searchVariants({ search: skuQuery.trim(), limit: 15 })
        .then((res) => setSkuCandidates(res.items))
        .catch(() => setSkuCandidates([]));
    }, 220);
    return () => clearTimeout(timer);
  }, [skuQuery, canCreate]);

  const addVariantLine = async (
    v: SearchVariantItem,
    overrides?: { unitCost?: number; preferredLotNumber?: string; maxSuggestedQty?: number },
  ) => {
    setError("");
    const lineKey = overrides?.preferredLotNumber ? `${v.id}:${overrides.preferredLotNumber}` : v.id;
    if (items.some((x) => x.key === lineKey || (x.variant.id === v.id && !overrides?.preferredLotNumber))) {
      setSkuQuery("");
      setSkuCandidates([]);
      return;
    }

    let availableLots: VendorReturnLine["availableLots"] = [];
    if (v.hasLotTracking) {
      try {
        const res = await inventoryApi.getVariantLots(v.id);
        availableLots = res.lots;
      } catch {
        availableLots = [];
      }
    }

    const matchedLot = overrides?.preferredLotNumber
      ? availableLots.find((l) => l.lotNumber === overrides.preferredLotNumber)
      : availableLots.find((l) => l.quantityOnHand > 0 || (l.damagedQuantity ?? 0) > 0) || availableLots[0];

    const defaultCost = Math.round(overrides?.unitCost ?? (Number(v.costPrice) || 0));
    const initQty = overrides?.maxSuggestedQty
      ? Math.max(1, Math.min(overrides.maxSuggestedQty, matchedLot ? matchedLot.quantityOnHand : v.onHand || 1))
      : 1;

    setItems((prev) => [
      ...prev,
      {
        key: lineKey,
        variant: v,
        source: "SELLABLE",
        lotId: matchedLot?.id || "",
        availableLots,
        returnQty: initQty,
        returnUnitPrice: defaultCost,
      },
    ]);
    setSkuQuery("");
    setSkuCandidates([]);
  };

  const handleAddFromReceiptItem = async (ri: ReceiptItem) => {
    setError("");
    try {
      const searchRes = await inventoryApi.searchVariants({ search: ri.variant.sku, limit: 10 });
      const exact = searchRes.items.find((x) => x.id === ri.variant.id || x.sku === ri.variant.sku);
      if (!exact) {
        setError(`Không tìm thấy thông tin tồn kho cho SKU ${ri.variant.sku}.`);
        return;
      }
      await addVariantLine(exact, {
        unitCost: Math.round(Number(ri.actualCost)),
        preferredLotNumber: ri.lot?.lotNumber,
        maxSuggestedQty: ri.receivedQty,
      });
    } catch (err: any) {
      setError(err?.message || "Không thể thêm sản phẩm từ phiếu nhập.");
    }
  };

  const handleAddAllFromReceipt = async () => {
    if (!receiptDetail) return;
    for (const ri of receiptDetail.purchaseReceiptItems) {
      await handleAddFromReceiptItem(ri);
    }
  };

  const lotPrefilled = useRef(false);
  useEffect(() => {
    if (!lotItemId || !canCreate || lotPrefilled.current) return;
    lotPrefilled.current = true;
    void (async () => {
      try {
        const source = await returnsApi.lotSource(lotItemId);
        const plan = lotReturnPrefill(source, refundPct);
        setLotPrefill({ source, plan });
        if (!plan.canReturn) return;
        const found = await inventoryApi.searchVariants({ search: source.sku, limit: 10 });
        const variant = found.items.find((item) => item.id === source.variantId);
        if (!variant) {
          setError(`Không tìm thấy sản phẩm ${source.sku} trong kho.`);
          return;
        }
        await addVariantLine(variant, { unitCost: plan.unitPrice, preferredLotNumber: source.lotNumber, maxSuggestedQty: plan.qty });
      } catch (err: any) {
        setError(err?.message || "Không tải được thông tin lô hàng.");
      }
    })();
    // The lot is read once when the page opens; later edits belong to the owner.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lotItemId, canCreate]);

  const totalReturnValue = useMemo(
    () => items.reduce((sum, x) => sum + x.returnQty * Math.round(x.returnUnitPrice * 100), 0) / 100,
    [items],
  );

  const invalidStockLine = useMemo(
    () =>
      items.find((line) => {
        const stock = getLineAvailableStock(line);
        if (line.variant.hasLotTracking && !line.lotId) return true;
        return line.returnQty <= 0 || line.returnQty > stock.active;
      }) || null,
    [items],
  );

  const currentDebt = Math.round(Number(selectedSupplier?.debtAmount ?? 0));
  const projectedDebt = currentDebt - totalReturnValue;

  const handleOpenDetail = async (id: string) => {
    setDetailModalOpen(true);
    setLoadingDetail(true);
    setDetailRecord(null);
    try {
      const rec = await returnsApi.getVendorReturn(id);
      setDetailRecord(rec);
    } catch (err: any) {
      setError(err?.message || "Không tải được chi tiết phiếu xuất trả.");
      setDetailModalOpen(false);
    } finally {
      setLoadingDetail(false);
    }
  };

  const handleSubmit = async () => {
    setError("");
    setNotice("");
    if (!selectedSupplierId) {
      setError("Vui lòng chọn Nhà cung cấp.");
      return;
    }
    if (!selectedReceiptId) { setError("Chọn phiếu nhập gốc trước khi xuất trả."); return; }
    if (items.length === 0) {
      setError("Vui lòng thêm ít nhất một sản phẩm cần xuất trả.");
      return;
    }
    if (invalidStockLine) {
      const stock = getLineAvailableStock(invalidStockLine);
      setError(
        invalidStockLine.variant.hasLotTracking && !invalidStockLine.lotId
          ? `Sản phẩm "${invalidStockLine.variant.productName}" quản lý theo lô nhưng chưa có lô khả dụng để xuất trả.`
          : `Số lượng xuất trả của "${invalidStockLine.variant.productName}" vượt tồn kho hiện tại (${stock.active}).`,
      );
      return;
    }
    if (!confirmedHandover) {
      setError("Vui lòng tick xác nhận đã kiểm tra hàng xuất trả trước khi hoàn tất.");
      return;
    }

    setBusy(true);
    try {
      const res = await returnsApi.createVendorReturn({
        requestId: returnRequestId,
        supplierId: selectedSupplierId,
        receiptId: selectedReceiptId || null,
        items: items.map((x) => ({
          variantId: x.variant.id,
          lotId: x.variant.hasLotTracking && x.lotId ? x.lotId : null,
          returnQty: x.returnQty,
          returnUnitPrice: x.returnUnitPrice,
          source: x.source,
          itemCondition: x.source === "DAMAGED_STOCK" ? "DAMAGED_QUARANTINE" : "RESTOCKABLE",
        })),
      });

      setNotice(`Đã xuất trả NCC thành công phiếu ${res.returnCode} và cập nhật công nợ.`);
      setItems([]);
      setReturnRequestId(crypto.randomUUID());
      setSelectedReceiptId("");
      setConfirmedHandover(false);
      suppliersResult.reload();
    } catch (err: any) {
      setError(err?.message || "Không thể tạo phiếu trả hàng NCC.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] p-4 sm:p-6">
      <div className="mx-auto max-w-[1360px] space-y-5">
        {/* Thanh tab gộp chung trong module Phiếu nhập kho */}
        <div className="flex items-center gap-6 border-b border-[#eaecf0]">
          <Link
            to="/purchases/receipts"
            className="border-b-2 border-transparent py-2.5 text-[14px] font-medium text-[#667085] hover:text-[#344054]"
          >
            Phiếu nhập kho
          </Link>
          <Link
            to="/purchases/returns"
            className="border-b-2 border-[var(--erp-primary)] py-2.5 text-[14px] font-semibold text-[var(--erp-primary)]"
          >
            Xuất trả hàng NCC
          </Link>
        </div>

        <div>
          <h1 className="text-[20px] font-bold text-[#101828]">Xuất trả hàng Nhà cung cấp</h1>
          <p className="text-[13px] text-[#667085]">
            Chọn Nhà cung cấp và phiếu nhập gốc để xuất trả hàng và giảm trừ công nợ.
          </p>
        </div>

        {!canCreate && (
          <div className="rounded-xl border border-[#fda29b] bg-[#fef3f2] px-4 py-3 text-[13px] font-medium text-[#b42318]">
            Tài khoản hiện tại không có quyền tạo phiếu xuất trả Nhà cung cấp (`vendor_returns.create`).
          </div>
        )}
        {lotPrefill && (
          <div className="rounded-xl border border-[#b2ddff] bg-[#eff8ff] px-4 py-3 text-[13px] font-medium text-[#175cd3]" role="status">
            {lotPrefill.plan.note}
          </div>
        )}
        {lotPrefill?.plan.warning && (
          <div className="rounded-xl border border-[#fedf89] bg-[#fffaeb] px-4 py-3 text-[13px] font-medium text-[#b54708]" role="alert">
            {lotPrefill.plan.warning}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-[#fda29b] bg-[#fef3f2] px-4 py-3 text-[13px] font-medium text-[#b42318]">
            {error}
          </div>
        )}
        {notice && (
          <div className="rounded-xl border border-[#a7f3d0] bg-[#ecfdf5] px-4 py-3 text-[13px] font-medium text-[#065f46]">
            {notice}
          </div>
        )}

        <div
          className={`grid grid-cols-1 gap-5 ${
            selectedSupplierId ? "lg:grid-cols-[minmax(0,1fr)_340px]" : ""
          }`}
        >
          {/* CỘT TRÁI */}
          <div className="space-y-5">
            <section className="rounded-xl border border-[#eaecf0] bg-white p-5 shadow-xs">
              <h2 className="mb-3 text-[15px] font-semibold text-[#101828]">1. Nhà cung cấp &amp; Phiếu nhập gốc</h2>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-[13px] font-medium text-[#344054]">
                    Nhà cung cấp <span className="text-[#b42318]">*</span>
                  </label>
                  <select
                    disabled={!canCreate}
                    value={selectedSupplierId}
                    onChange={(e) => {
                      setSelectedSupplierId(e.target.value);
                      setItems([]);
                      setConfirmedHandover(false);
                    }}
                    className="h-10 w-full rounded-lg border border-[#d0d5dd] bg-white px-3 text-[13px]"
                  >
                    <option value="">-- Chọn Nhà cung cấp --</option>
                    {suppliersResult.data?.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} {s.phone ? `(${s.phone})` : ""}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="mb-1.5 block text-[13px] font-medium text-[#344054]">
                    Phiếu nhập gốc (Bắt buộc)
                  </label>
                  <select
                    disabled={!canCreate || !selectedSupplierId}
                    value={selectedReceiptId}
                    onChange={(e) => { setSelectedReceiptId(e.target.value); setItems([]); setConfirmedHandover(false); }}
                    className="h-10 w-full rounded-lg border border-[#d0d5dd] bg-white px-3 text-[13px]"
                  >
                    <option value="">-- Chọn phiếu nhập gốc --</option>
                    {receipts.map((rec) => (
                      <option key={rec.id} value={rec.id}>
                        {rec.receiptCode} · {formatDateVi(rec.receivedAt)} · Tổng {formatVnd(rec.totalAmount)}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {selectedSupplier && (
                <div className="mt-4 grid grid-cols-1 gap-3 rounded-lg border border-[#eaecf0] bg-[#f9fafb] p-3 text-[13px] md:grid-cols-3">
                  <div>
                    <span className="block text-[12px] text-[#667085]">Điện thoại</span>
                    <strong>{selectedSupplier.phone || "—"}</strong>
                  </div>
                  <div>
                    <span className="block text-[12px] text-[#667085]">Người liên hệ</span>
                    <strong>{selectedSupplier.contactPerson || "—"}</strong>
                  </div>
                  <div>
                    <span className="block text-[12px] text-[#667085]">Công nợ hiện tại</span>
                    <strong className="text-[var(--erp-primary)]">{formatVnd(selectedSupplier.debtAmount)}</strong>
                  </div>
                </div>
              )}

              {/* Gợi ý nhanh mặt hàng từ Phiếu nhập gốc */}
              {selectedReceiptId && (
                <div className="mt-4 rounded-xl border border-[#d1e9ff] bg-[#f5faff] p-3.5">
                  <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[13px] font-semibold text-[#175cd3]">
                      <PackageCheck size={15} />
                      {loadingReceiptDetail
                        ? "Đang tải mặt hàng từ phiếu nhập..."
                        : `Mặt hàng từ phiếu nhập ${receiptDetail?.receiptCode || ""}`}
                    </div>
                    {receiptDetail && receiptDetail.purchaseReceiptItems.length > 0 && canCreate && (
                      <button
                        type="button"
                        onClick={() => void handleAddAllFromReceipt()}
                        className="inline-flex h-7 items-center gap-1 rounded-md bg-[#175cd3] px-2.5 text-[12px] font-semibold text-white hover:opacity-90"
                      >
                        <Plus size={13} /> Chọn toàn bộ phiếu nhập
                      </button>
                    )}
                  </div>
                  {receiptDetail && (
                    <div className="divide-y divide-[#e0effe] rounded-lg bg-white border border-[#d1e9ff]">
                      {receiptDetail.purchaseReceiptItems.map((ri) => (
                        <div key={ri.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[12px]">
                          <div>
                            <strong className="text-[#101828]">{ri.variant.template.name}</strong>
                            <span className="ml-2 text-[#667085]">
                              {ri.variant.sku}
                              {ri.lot ? ` · Lô: ${ri.lot.lotNumber}` : ""}
                              {` · SL nhập: ${ri.receivedQty}`}
                            </span>
                          </div>
                          <div className="flex items-center gap-3">
                            <span className="text-[#344054]">
                              Giá nhập: <strong>{formatVnd(ri.actualCost)}</strong>
                            </span>
                            {canCreate && (
                              <button
                                type="button"
                                onClick={() => void handleAddFromReceiptItem(ri)}
                                className="rounded border border-[#b2ddff] bg-[#eff8ff] px-2 py-0.5 font-semibold text-[#175cd3] hover:bg-[#d1e9ff]"
                              >
                                + Thêm trả
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </section>

            <section className="rounded-xl border border-[#eaecf0] bg-white p-5 shadow-xs">
              <h2 className="mb-3 text-[15px] font-semibold text-[#101828]">2. Mặt hàng xuất trả</h2>
              <div className="relative mb-4">
                <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#5f6b7a]" />
                <input
                  type="text"
                  disabled={!canCreate}
                  value={skuQuery}
                  onChange={(e) => setSkuQuery(e.target.value)}
                  placeholder="Tìm kiếm thêm sản phẩm theo tên, mã SKU hoặc Barcode..."
                  className="h-10 w-full rounded-lg border border-[#d0d5dd] pl-9 pr-3 text-[13px] outline-none focus:border-[var(--erp-primary)]"
                />
                {skuCandidates.length > 0 && (
                  <div className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-[#d0d5dd] bg-white shadow-lg">
                    {skuCandidates.map((v) => (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => void addVariantLine(v)}
                        className="flex w-full items-center justify-between border-b border-[#f2f4f7] px-3 py-2 text-left text-[13px] hover:bg-[#f9fafb]"
                      >
                        <div>
                          <div className="font-medium text-[#101828]">
                            {v.productName} {v.attributeText ? `· ${v.attributeText}` : ""}
                          </div>
                          <div className="text-[12px] text-[#667085]">
                            SKU: {v.sku} · Tồn bán: <strong>{v.onHand}</strong> · Tồn lỗi:{" "}
                            <strong className={(v.damagedQuantity ?? 0) > 0 ? "text-[#b54708]" : ""}>
                              {v.damagedQuantity ?? 0}
                            </strong>
                          </div>
                        </div>
                        <div className="text-right">
                          <div className="text-[12px] text-[#667085]">Giá vốn</div>
                          <span className="font-semibold text-[var(--erp-primary)]">{v.costPrice == null ? "—" : formatVnd(v.costPrice)}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {items.length > 0 ? (
                <div className="overflow-x-auto rounded-lg border border-[#eaecf0]">
                  <table className="w-full min-w-[740px] border-collapse text-[13px]">
                    <thead>
                      <tr className="border-b border-[#eaecf0] bg-[#f9fafb] text-left text-[12px] font-semibold text-[#475467]">
                        <th className="p-2.5">Sản phẩm / Lô &amp; Tồn kho</th>
                        <th className="p-2.5 w-44">Nguồn xuất</th>
                        <th className="p-2.5 w-28">SL trả</th>
                        <th className="p-2.5 w-36">Đơn giá trả (₫)</th>
                        <th className="p-2.5 text-right w-32">Thành tiền</th>
                        <th className="p-2.5 w-10"></th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item, idx) => {
                        const stock = getLineAvailableStock(item);
                        const overStock = item.returnQty > stock.active || stock.active <= 0;
                        return (
                          <tr key={item.key} className="border-b border-[#f2f4f7]">
                            <td className="p-2.5">
                              <div className="font-medium text-[#101828]">{item.variant.productName}</div>
                              <div className="text-[12px] text-[#667085]">
                                {item.variant.sku} · Tồn bán: <strong>{stock.sellable}</strong> · Tồn lỗi:{" "}
                                <strong>{stock.damaged}</strong>
                              </div>
                              {item.variant.hasLotTracking && (
                                item.availableLots.length > 0 ? (
                                  <select
                                    value={item.lotId}
                                    onChange={(e) =>
                                      setItems((prev) =>
                                        prev.map((row, i) => (i === idx ? { ...row, lotId: e.target.value } : row)),
                                      )
                                    }
                                    className="mt-1.5 h-7 rounded border border-[#d0d5dd] bg-white px-2 text-[12px]"
                                  >
                                    {item.availableLots.map((lot) => (
                                      <option key={lot.id} value={lot.id}>
                                        Lô {lot.lotNumber} (Bán: {lot.quantityOnHand} · Lỗi: {lot.damagedQuantity ?? 0})
                                      </option>
                                    ))}
                                  </select>
                                ) : (
                                  <div className="mt-1 text-[12px] font-medium text-[#b42318]">
                                    Chưa có lô tồn kho để xuất trả.
                                  </div>
                                )
                              )}
                            </td>
                            <td className="p-2">
                              <select
                                value={item.source}
                                onChange={(e) =>
                                  setItems((prev) =>
                                    prev.map((row, i) =>
                                      i === idx ? { ...row, source: e.target.value as any } : row,
                                    ),
                                  )
                                }
                                className="h-8 w-full rounded border border-[#d0d5dd] bg-white px-2 text-[12px]"
                              >
                                <option value="SELLABLE">Tồn kho bán được ({stock.sellable})</option>
                                <option value="DAMAGED_STOCK">Kho hàng lỗi ({stock.damaged})</option>
                              </select>
                            </td>
                            <td className="p-2">
                              <input
                                type="number"
                                min={1}
                                max={Math.max(1, stock.active)}
                                value={item.returnQty}
                                onChange={(e) => {
                                  const val = Math.max(1, Math.trunc(Number(e.target.value) || 1));
                                  setItems((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, returnQty: val } : row)),
                                  );
                                }}
                                className={`h-8 w-20 rounded border px-2 text-[13px] ${
                                  overStock ? "border-[#b42318] bg-[#fef3f2]" : "border-[#d0d5dd]"
                                }`}
                              />
                              {overStock && (
                                <div className="mt-0.5 text-[12px] font-medium text-[#b42318]">
                                  Tối đa: {stock.active}
                                </div>
                              )}
                            </td>
                            <td className="p-2">
                              <input
                                type="number"
                                min={0}
                                value={item.returnUnitPrice}
                                onChange={(e) => {
                                  const val = Math.max(0, Math.round(Number(e.target.value) || 0));
                                  setItems((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, returnUnitPrice: val } : row)),
                                  );
                                }}
                                className="h-8 w-28 rounded border border-[#d0d5dd] px-2 text-[13px]"
                              />
                              <div className="mt-0.5 text-[12px] text-[#667085]">{formatVnd(item.returnUnitPrice)}</div>
                            </td>
                            <td className="p-2.5 text-right font-semibold">
                              {formatVnd(item.returnQty * item.returnUnitPrice)}
                            </td>
                            <td className="p-2.5 text-center">
                              <button
                                type="button"
                                onClick={() => setItems((prev) => prev.filter((_, i) => i !== idx))}
                                className="text-[#b42318] hover:opacity-75"
                                title="Xóa dòng"
                              >
                                <Trash2 size={15} />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="rounded-lg border border-dashed border-[#d0d5dd] bg-[#f9fafb] p-6 text-center text-[13px] text-[#667085]">
                  Tìm mã SKU bên trên hoặc chọn hàng từ Phiếu nhập gốc để đưa vào danh sách xuất trả.
                </div>
              )}
            </section>
          </div>

          {/* CỘT PHẢI: Chỉ hiện khi đã chọn Nhà cung cấp */}
          {selectedSupplierId && (
            <aside>
              <section className="rounded-xl border border-[#eaecf0] bg-white p-5 shadow-xs">
                <h3 className="mb-3 flex items-center gap-2 text-[15px] font-semibold text-[#101828]">
                  <Truck size={16} className="text-[var(--erp-primary)]" />
                  Tóm tắt xuất trả NCC
                </h3>
                <dl className="space-y-2.5 text-[13px]">
                  <div className="flex justify-between">
                    <dt className="text-[#667085]">Nhà cung cấp:</dt>
                    <dd className="font-medium text-[#101828]">{selectedSupplier?.name || "—"}</dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#667085]">Số mặt hàng trả:</dt>
                    <dd className="font-semibold text-[#101828]">
                      {items.reduce((s, x) => s + x.returnQty, 0)} SP ({items.length} dòng)
                    </dd>
                  </div>
                  <div className="flex justify-between">
                    <dt className="text-[#667085]">Công nợ hiện tại:</dt>
                    <dd className="font-medium text-[#101828]">{formatVnd(currentDebt)}</dd>
                  </div>
                  <div className="flex justify-between border-t border-[#eaecf0] pt-3">
                    <dt className="font-semibold text-[#101828]">Giá trị phiếu xuất trả:</dt>
                    <dd className="text-[18px] font-bold text-[var(--erp-primary)]">{formatVnd(totalReturnValue)}</dd>
                  </div>
                  <div className="flex justify-between text-[12px]">
                    <dt className="text-[#667085]">Công nợ dự kiến sau trả:</dt>
                    <dd className={`font-semibold ${projectedDebt < 0 ? "text-[#b54708]" : "text-[#344054]"}`}>
                      {formatVnd(projectedDebt)}
                    </dd>
                  </div>
                </dl>

                {totalReturnValue > currentDebt && items.length > 0 && (
                  <div className="mt-3 rounded-lg border border-[#fedf89] bg-[#fffaeb] p-2.5 text-[12px] text-[#b54708]">
                    Giá trị xuất trả lớn hơn công nợ hiện tại ({formatVnd(currentDebt)}). Phần chênh lệch{" "}
                    <strong>{formatVnd(totalReturnValue - currentDebt)}</strong> sẽ được ghi nhận là số dư NCC nợ lại cửa hàng.
                  </div>
                )}

                <label className="mt-4 flex cursor-pointer items-start gap-2 rounded-lg border border-[#eaecf0] bg-[#f9fafb] p-2.5 text-[12px] text-[#344054]">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-[var(--erp-primary)]"
                    checked={confirmedHandover}
                    onChange={(e) => setConfirmedHandover(e.target.checked)}
                  />
                  <span>Tôi xác nhận đã kiểm đếm hàng xuất trả và đối chiếu xong với Nhà cung cấp.</span>
                </label>

                <button
                  type="button"
                  disabled={
                    !canCreate ||
                    !selectedReceiptId ||
                    busy ||
                    items.length === 0 ||
                    Boolean(invalidStockLine) ||
                    !confirmedHandover
                  }
                  onClick={() => void handleSubmit()}
                  className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--erp-primary)] py-2.5 text-[13px] font-semibold text-white hover:bg-[#0b3b2c] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <CheckCircle2 size={16} />
                  {busy ? "Đang xử lý..." : "Xác nhận Xuất trả NCC"}
                </button>
              </section>
            </aside>
          )}
        </div>

        {/* Lịch sử xuất trả NCC */}
        <section className="rounded-xl border border-[#eaecf0] bg-white p-5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[15px] font-semibold text-[#101828]">Lịch sử xuất trả Nhà cung cấp</h2>
            <input
              type="text"
              value={historySearch}
              onChange={(e) => setHistorySearch(e.target.value)}
              placeholder="Lọc theo mã trả, mã phiếu nhập hoặc NCC..."
              className="h-9 w-full max-w-xs rounded-lg border border-[#d0d5dd] px-3 text-[13px]"
            />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[780px] border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[#eaecf0] bg-[#f9fafb] text-left text-[12px] font-semibold text-[#475467]">
                  <th className="p-2.5">Mã phiếu / Thời gian</th>
                  <th className="p-2.5">Nhà cung cấp / Phiếu nhập</th>
                  <th className="p-2.5">Sản phẩm xuất trả</th>
                  <th className="p-2.5">Người lập</th>
                  <th className="p-2.5">Trạng thái</th>
                  <th className="p-2.5 text-right">Tổng giá trị</th>
                  <th className="p-2.5 text-center w-24">Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {(history.data?.items || []).map((vr) => {
                  const preview = vr.items
                    .map((i) => `${i.variant?.name || i.variant?.sku || "SP"} (×${i.returnQty})`)
                    .join(", ");
                  return (
                    <tr key={vr.id} className="border-b border-[#f2f4f7]">
                      <td className="p-2.5">
                        <div className="font-semibold text-[var(--erp-primary)]">{vr.returnCode}</div>
                        <div className="text-[12px] text-[#667085]">{formatDateTimeVi(vr.createdAt)}</div>
                      </td>
                      <td className="p-2.5">
                        <div className="font-medium text-[#101828]">{vr.supplier?.name || "—"}</div>
                        {vr.receipt && (
                          <Link
                            to={`/purchases/receipts/${vr.receipt.id}`}
                            className="text-[12px] font-medium text-[#175cd3] hover:underline"
                          >
                            Phiếu nhập: {vr.receipt.receiptCode}
                          </Link>
                        )}
                      </td>
                      <td className="p-2.5 max-w-[240px] text-[#344054]">
                        <div className="line-clamp-2" title={preview}>
                          {preview || "—"}
                        </div>
                      </td>
                      <td className="p-2.5">{vr.createdByUser?.fullName || "—"}</td>
                      <td className="p-2.5">
                        <span className="rounded-full bg-[#ecfdf5] px-2 py-0.5 text-[12px] font-semibold text-[#065f46]">
                          Hoàn thành
                        </span>
                      </td>
                      <td className="p-2.5 text-right font-semibold">
                        {vr.totalReturnValue !== undefined ? formatVnd(vr.totalReturnValue) : "Đã ẩn"}
                      </td>
                      <td className="p-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => void handleOpenDetail(vr.id)}
                          className="inline-flex items-center gap-1 rounded border border-[#d0d5dd] bg-white px-2.5 py-1 text-[12px] font-medium text-[#344054] hover:bg-[#f9fafb]"
                        >
                          <Eye size={13} /> Chi tiết
                        </button>
                      </td>
                    </tr>
                  );
                })}
                {!history.loading && (history.data?.items.length ?? 0) === 0 && (
                  <tr>
                    <td colSpan={7} className="p-6 text-center text-[#667085]">
                      Chưa có phiếu xuất trả NCC nào.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Modal xem chi tiết phiếu xuất trả NCC */}
        <Modal
          open={detailModalOpen}
          size="wide"
          title={detailRecord ? `Chi tiết phiếu xuất trả · ${detailRecord.returnCode}` : "Chi tiết phiếu xuất trả NCC"}
          onClose={() => setDetailModalOpen(false)}
        >
          {loadingDetail ? (
            <div className="py-6 text-center text-[13px] text-slate-500">Đang tải chi tiết phiếu...</div>
          ) : detailRecord ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 rounded-xl border border-slate-200 bg-slate-50 p-3.5 text-[13px] md:grid-cols-4">
                <div>
                  <span className="block text-[12px] text-slate-500">Nhà cung cấp</span>
                  <strong>{detailRecord.supplier?.name || "—"}</strong>
                </div>
                <div>
                  <span className="block text-[12px] text-slate-500">Thời gian lập</span>
                  <strong>{formatDateTimeVi(detailRecord.createdAt)}</strong>
                </div>
                <div>
                  <span className="block text-[12px] text-slate-500">Phiếu nhập gốc</span>
                  {detailRecord.receipt ? (
                    <Link
                      to={`/purchases/receipts/${detailRecord.receipt.id}`}
                      onClick={() => setDetailModalOpen(false)}
                      className="font-semibold text-[var(--erp-primary)] underline"
                    >
                      {detailRecord.receipt.receiptCode}
                    </Link>
                  ) : (
                    <strong>Không liên kết</strong>
                  )}
                </div>
                <div>
                  <span className="block text-[12px] text-slate-500">Tổng giá trị trả</span>
                  <strong className="text-[var(--erp-primary)]">
                    {detailRecord.totalReturnValue !== undefined ? formatVnd(detailRecord.totalReturnValue) : "Đã ẩn"}
                  </strong>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-[13px]">
                  <thead>
                    <tr className="border-b border-slate-200 text-left text-[12px] text-slate-500">
                      <th className="py-2 pr-3">Sản phẩm / SKU</th>
                      <th className="py-2 pr-3">Lô hàng</th>
                      <th className="py-2 pr-3">SL trả</th>
                      <th className="py-2 pr-3">Giá NCC chấp nhận / sp</th>
                      <th className="py-2 text-right">Giảm nợ / tín dụng NCC</th><th className="py-2 text-right">Giá vốn đã lưu / Chênh lệch</th>
                    </tr>
                  </thead>
                  <tbody>
                    {detailRecord.items.map((item) => (
                      <tr key={item.id} className="border-b border-slate-100">
                        <td className="py-2 pr-3">
                          <div className="font-medium text-slate-900">{item.variant?.name || "Sản phẩm"}</div>
                          <div className="text-[12px] text-slate-500">{item.variant?.sku}</div>
                        </td>
                        <td className="py-2 pr-3 text-slate-600">
                          {item.lot ? `Lô ${item.lot.lotNumber}` : "Không theo lô"}
                        </td>
                        <td className="py-2 pr-3 font-medium">{item.returnQty}</td>
                        <td className="py-2 pr-3">
                          {item.returnUnitPrice !== undefined ? formatVnd(item.returnUnitPrice) : "Đã ẩn"}
                        </td>
                        <td className="py-2 text-right font-semibold">
                          {item.returnUnitPrice !== undefined
                            ? formatVnd(item.returnQty * item.returnUnitPrice)
                            : "—"}
                        </td>
                        <td className="py-2 text-right">{item.stockCostValue == null ? "Chưa có giá vốn lưu" : <>{formatVnd(item.stockCostValue)}<div className="text-xs text-slate-500">Chênh lệch: {formatVnd(item.costDifference ?? 0)}</div></>}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </Modal>
      </div>
    </div>
  );
}
