import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  ArrowLeftRight,
  CheckCircle2,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { inventoryApi, type SearchVariantItem } from "@/api/inventory";
import {
  returnsApi,
  type LookupOrderResult,
  type OrderSearchItem,
  type ReturnableOrderItem,
} from "@/api/returns";
import { formatDateTimeVi, formatVnd } from "@/lib/format";
import { useAuth } from "@/hooks/use-auth";
import { usePermissions } from "@/hooks/use-permissions";
import { useLoad } from "@/pages/purchases/shared";

interface ReturnLineState {
  key: string;
  orderItemId?: string;
  variantId: string;
  sku: string;
  name: string;
  unitOfMeasure: string;
  lotId: string | null;
  lotNumber?: string;
  purchasedQty: number;
  previouslyReturnedQty: number;
  maxQty: number;
  unitPrice: number;
  discountAmount: number;
  netLineTotal: number;
  defaultUnitPrice: number;
  maxTotalRefund: number;
  returnQty: number;
  refundUnitPrice: number;
  priceAdjusted: boolean;
  itemCondition: "RESTOCKABLE" | "DAMAGED_QUARANTINE";
  returnReason: string;
  selected: boolean;
}

interface ExchangeCartLine {
  variant: SearchVariantItem;
  quantity: number;
}

function paymentMethodLabel(method: string): string {
  switch (method) {
    case "CASH":
      return "Tiền mặt";
    case "BANK_TRANSFER":
      return "Chuyển khoản";
    case "EXCHANGE_OFFSET":
      return "Bù trừ đổi hàng";
    case "PROMOTION":
      return "Khuyến mãi 100%";
    case "NONE":
      return "Không phát sinh tiền";
    default:
      return method;
  }
}

function returnStatusLabel(status: string): string {
  switch (status) {
    case "COMPLETED":
      return "Hoàn thành";
    case "DRAFT":
      return "Nháp";
    case "CANCELLED":
      return "Đã hủy";
    default:
      return status;
  }
}

export function CustomerReturnsPage() {
  const [searchParams] = useSearchParams();
  const initialOrderCode = searchParams.get("orderCode") || "";
  const { isOwner } = usePermissions();
  const { profile } = useAuth();

  const [orderQuery, setOrderQuery] = useState(initialOrderCode);
  const [searchResults, setSearchResults] = useState<OrderSearchItem[]>([]);
  const [searchingOrders, setSearchingOrders] = useState(false);

  const [unverifiedMode, setUnverifiedMode] = useState(false);
  const [lookupResult, setLookupResult] = useState<LookupOrderResult | null>(null);
  const [returnLines, setReturnLines] = useState<ReturnLineState[]>([]);

  // Tìm kiếm SKU cho trả không hóa đơn (OWNER)
  const [unverifiedSkuQuery, setUnverifiedSkuQuery] = useState("");
  const [unverifiedSkuResults, setUnverifiedSkuResults] = useState<SearchVariantItem[]>([]);

  // Đổi hàng mới (Exchange)
  const [isExchange, setIsExchange] = useState(false);
  const [exchangeQuery, setExchangeQuery] = useState("");
  const [exchangeCandidates, setExchangeCandidates] = useState<SearchVariantItem[]>([]);
  const [exchangeItems, setExchangeItems] = useState<ExchangeCartLine[]>([]);

  // Thanh toán & xác nhận (checkbox kiểm hàng mặc định BỎ TRỐNG)
  const [payMethod, setPayMethod] = useState<"CASH" | "BANK_TRANSFER">("CASH");
  const [receivedIntoStock, setReceivedIntoStock] = useState(false);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [historySearch, setHistorySearch] = useState("");
  const [historyPage, setHistoryPage] = useState(1);

  const activeShift = useLoad(returnsApi.shift, []);
  const history = useLoad(
    () =>
      returnsApi.listCustomerReturns({
        page: historyPage,
        pageSize: 15,
        search: historySearch,
      }),
    [historyPage, historySearch, notice],
  );

  const loadOrderByCode = async (code: string) => {
    const trimmed = code.trim();
    if (!trimmed) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const res = await returnsApi.lookupOrder(trimmed);
      setUnverifiedMode(false);
      setLookupResult(res);
      setSearchResults([]);
      setOrderQuery(res.order.orderCode);
      setReceivedIntoStock(false);
      setReturnLines(
        res.items.map((item: ReturnableOrderItem) => {
          const fallbackLineNet = Math.round(Number(item.subtotal) - Number(item.discountAmount));
          const netLineTotal = item.netLineTotal ?? fallbackLineNet;
          const remainingRefund = item.remainingRefundAmount ?? Math.round((netLineTotal * item.returnableQty) / Math.max(1, item.quantity));
          const defaultUnit =
            item.defaultRefundUnitPrice ??
            Math.round(netLineTotal / Math.max(1, item.quantity));

          return {
            key: item.id,
            orderItemId: item.id,
            variantId: item.variantId,
            sku: item.variant.sku,
            name: item.variant.name,
            unitOfMeasure: item.variant.unitOfMeasure,
            lotId: item.lotId,
            lotNumber: item.lot?.lotNumber,
            purchasedQty: item.quantity,
            previouslyReturnedQty: item.previouslyReturnedQty,
            maxQty: item.returnableQty,
            unitPrice: Math.round(Number(item.unitPrice)),
            discountAmount: Math.round(Number(item.discountAmount)),
            netLineTotal,
            defaultUnitPrice: defaultUnit,
            maxTotalRefund: remainingRefund,
            returnQty: item.returnableQty > 0 ? 1 : 0,
            refundUnitPrice: defaultUnit,
            priceAdjusted: false,
            itemCondition: "RESTOCKABLE",
            returnReason: "Khách đổi ý / không vừa",
            selected: false,
          };
        }),
      );
      setExchangeItems([]);
      // Gợi ý kênh hoàn mặc định khớp với phương thức thanh toán gốc của đơn
      const originalMethods = (res.order.orderPayments || []).map((p) => p.paymentMethod);
      if (originalMethods.length === 1 && originalMethods[0] === "BANK_TRANSFER") {
        setPayMethod("BANK_TRANSFER");
      } else {
        setPayMethod("CASH");
      }
    } catch (err: any) {
      setError(err?.message || "Không tìm thấy đơn hàng.");
      setLookupResult(null);
      setReturnLines([]);
    } finally {
      setBusy(false);
    }
  };

  useEffect(() => {
    if (initialOrderCode) {
      void loadOrderByCode(initialOrderCode);
    }
  }, [initialOrderCode]);

  const handleSearchOrders = async () => {
    setSearchingOrders(true);
    setError("");
    try {
      const res = await returnsApi.searchOrders(orderQuery);
      setSearchResults(res.items);
      if (res.items.length === 1 && orderQuery.trim()) {
        await loadOrderByCode(res.items[0].orderCode);
      } else if (res.items.length === 0) {
        setError("Không tìm thấy đơn hàng hoàn thành nào khớp mã đơn hoặc SĐT/tên khách.");
      }
    } catch (err: any) {
      setError(err?.message || "Lỗi tìm kiếm đơn hàng.");
    } finally {
      setSearchingOrders(false);
    }
  };

  // Autocomplete SKU cho trả không hóa đơn
  useEffect(() => {
    if (!unverifiedMode) {
      setUnverifiedSkuResults([]);
      return;
    }
    const timer = setTimeout(() => {
      if (!unverifiedSkuQuery.trim()) {
        setUnverifiedSkuResults([]);
        return;
      }
      void inventoryApi
        .searchVariants({ search: unverifiedSkuQuery.trim(), limit: 15 })
        .then((res) => setUnverifiedSkuResults(res.items))
        .catch(() => setUnverifiedSkuResults([]));
    }, 220);
    return () => clearTimeout(timer);
  }, [unverifiedMode, unverifiedSkuQuery]);

  // Autocomplete SKU cho hàng đổi mới (Exchange)
  useEffect(() => {
    if (!isExchange) {
      setExchangeCandidates([]);
      return;
    }
    const timer = setTimeout(() => {
      if (!exchangeQuery.trim()) {
        setExchangeCandidates([]);
        return;
      }
      void inventoryApi
        .searchVariants({ search: exchangeQuery.trim(), limit: 15 })
        .then((res) => setExchangeCandidates(res.items))
        .catch(() => setExchangeCandidates([]));
    }, 220);
    return () => clearTimeout(timer);
  }, [isExchange, exchangeQuery]);

  const addUnverifiedVariant = (v: SearchVariantItem) => {
    const baseVnd = Math.round(Number(v.basePrice) || 0);
    setReturnLines((prev) => {
      if (prev.some((l) => l.variantId === v.id)) return prev;
      return [
        ...prev,
        {
          key: v.id,
          variantId: v.id,
          sku: v.sku,
          name: `${v.productName}${v.attributeText ? ` (${v.attributeText})` : ""}`,
          unitOfMeasure: v.unit || "Cái",
          lotId: null,
          purchasedQty: 1,
          previouslyReturnedQty: 0,
          maxQty: 999,
          unitPrice: baseVnd,
          discountAmount: 0,
          netLineTotal: baseVnd,
          defaultUnitPrice: baseVnd,
          maxTotalRefund: baseVnd * 999,
          returnQty: 1,
          refundUnitPrice: baseVnd,
          priceAdjusted: false,
          itemCondition: "RESTOCKABLE",
          returnReason: "Trả hàng không có hóa đơn",
          selected: true,
        },
      ];
    });
    setUnverifiedSkuQuery("");
    setUnverifiedSkuResults([]);
  };

  const addExchangeVariant = (v: SearchVariantItem) => {
    if (v.onHand <= 0) {
      setError(`Sản phẩm "${v.productName} (${v.sku})" hiện đã hết hàng trong kho.`);
      return;
    }
    setError("");
    setExchangeItems((prev) => {
      const idx = prev.findIndex((x) => x.variant.id === v.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          quantity: Math.min(v.onHand, next[idx].quantity + 1),
        };
        return next;
      }
      return [...prev, { variant: v, quantity: 1 }];
    });
    setExchangeQuery("");
    setExchangeCandidates([]);
  };

  const calcLineRefund = (l: ReturnLineState): number => {
    if (!l.selected || l.returnQty <= 0) return 0;
    if (l.priceAdjusted || unverifiedMode) {
      return Math.round(l.returnQty * l.refundUnitPrice);
    }
    // Nếu trả hết toàn bộ phần còn lại của dòng có hóa đơn, dùng đúng số tiền nguyên đồng còn lại (cộng đủ 100% thực thu)
    if (l.returnQty === l.maxQty && l.maxTotalRefund > 0) {
      return l.maxTotalRefund;
    }
    return Math.round(l.returnQty * l.defaultUnitPrice);
  };

  const selectedReturnLines = useMemo(
    () => returnLines.filter((l) => l.selected && l.returnQty > 0),
    [returnLines],
  );

  const totalRefund = useMemo(
    () => selectedReturnLines.reduce((sum, l) => sum + calcLineRefund(l), 0),
    [selectedReturnLines, unverifiedMode],
  );

  const totalExchange = useMemo(() => {
    if (!isExchange) return 0;
    return exchangeItems.reduce((sum, x) => sum + x.quantity * Math.round(Number(x.variant.basePrice)), 0);
  }, [isExchange, exchangeItems]);

  const delta = totalExchange - totalRefund;
  const hasActiveOrderContext = Boolean(lookupResult || unverifiedMode);

  const toggleUnverifiedMode = () => {
    if (!isOwner) return;
    setUnverifiedMode((prev) => !prev);
    setLookupResult(null);
    setReturnLines([]);
    setSearchResults([]);
    setReceivedIntoStock(false);
    setError("");
    setNotice("");
  };

  const handleSubmit = async () => {
    setError("");
    setNotice("");

    if (selectedReturnLines.length === 0) {
      setError("Vui lòng chọn ít nhất một sản phẩm cần hoàn trả.");
      return;
    }
    if (!receivedIntoStock) {
      setError("Vui lòng tự kiểm tra hàng hóa và tick xác nhận đã nhận hàng trả lại trước khi hoàn tiền.");
      return;
    }
    for (const l of selectedReturnLines) {
      if (l.priceAdjusted && !l.returnReason.trim()) {
        setError(`Vui lòng nhập lý do cụ thể khi điều chỉnh đơn giá hoàn cho "${l.name}".`);
        return;
      }
    }
    if (isExchange && exchangeItems.length === 0) {
      setError("Bạn đang bật chế độ Đổi hàng — vui lòng chọn ít nhất 1 sản phẩm đổi mới hoặc tắt chế độ Đổi hàng.");
      return;
    }

    const needsCashShift =
      (isExchange && delta !== 0 && payMethod === "CASH") ||
      (!isExchange && totalRefund > 0 && payMethod === "CASH");
    if (needsCashShift && !activeShift.data) {
      setError("Cần mở Ca thu ngân trước khi thực hiện thu/chi tiền mặt.");
      return;
    }

    setBusy(true);
    try {
      const payload: Parameters<typeof returnsApi.createCustomerReturn>[0] = {
        ...(unverifiedMode
          ? { isUnverifiedOrigin: true }
          : {
              orderCode: lookupResult?.order.orderCode,
              originalOrderId: lookupResult?.order.id,
            }),
        refundMethod: isExchange
          ? delta < 0
            ? payMethod
            : "EXCHANGE_OFFSET"
          : payMethod,
        ...(isExchange && delta > 0 ? { exchangePaymentMethod: payMethod } : {}),
        items: selectedReturnLines.map((l) => ({
          orderItemId: l.orderItemId,
          variantId: l.variantId,
          lotId: l.lotId,
          returnQty: l.returnQty,
          ...(l.priceAdjusted || unverifiedMode ? { refundUnitPrice: Math.round(l.refundUnitPrice) } : {}),
          itemCondition: l.itemCondition,
          returnReason: l.returnReason.trim() || "Khách trả hàng",
        })),
        ...(isExchange && exchangeItems.length > 0
          ? {
              exchangeItems: exchangeItems.map((x) => ({
                variantId: x.variant.id,
                quantity: x.quantity,
              })),
            }
          : {}),
      };

      const res = await returnsApi.createCustomerReturn(payload);
      setNotice(`Đã xử lý thành công phiếu ${res.returnCode}.`);
      setLookupResult(null);
      setReturnLines([]);
      setExchangeItems([]);
      setIsExchange(false);
      setUnverifiedMode(false);
      setReceivedIntoStock(false);
      setOrderQuery("");
      activeShift.reload();
    } catch (err: any) {
      setError(err?.message || "Không thể hoàn tất phiếu trả hàng.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#f8fafc] p-4 sm:p-6">
      <div className="mx-auto max-w-[1360px] space-y-5">
        {/* Thanh tab gộp chung trong module Đơn bán hàng */}
        <div className="flex items-center gap-6 border-b border-[#eaecf0]">
          <Link
            to="/sales"
            className="border-b-2 border-transparent py-2.5 text-[14px] font-medium text-[#667085] hover:text-[#344054]"
          >
            Đơn bán hàng
          </Link>
          <Link
            to="/sales/returns"
            className="border-b-2 border-[var(--erp-primary)] py-2.5 text-[14px] font-semibold text-[var(--erp-primary)]"
          >
            Đổi / Trả hàng &amp; Hoàn tiền
          </Link>
        </div>

        {/* Header gọn gàng, bỏ thuật ngữ nội bộ */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[20px] font-bold text-[#101828]">Đổi / Trả hàng &amp; Hoàn tiền</h1>
            <p className="text-[13px] text-[#667085]">
              Tra cứu hóa đơn gốc để hoàn tiền hoặc đổi sản phẩm.
            </p>
          </div>
          {isOwner && (
            <button
              type="button"
              onClick={toggleUnverifiedMode}
              className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-[13px] font-medium transition ${
                unverifiedMode
                  ? "border-[#b54708] bg-[#fffaeb] text-[#b54708]"
                  : "border-[#d0d5dd] bg-white text-[#344054] hover:bg-[#f9fafb]"
              }`}
            >
              <ShieldAlert size={15} />
              {unverifiedMode ? "Đang chọn: Trả không hóa đơn" : "Trả không có hóa đơn gốc"}
            </button>
          )}
        </div>

        {!activeShift.loading && !activeShift.data && (
          <div className="rounded-xl border border-[#fec84b] bg-[#fffaeb] px-4 py-3 text-[13px] text-[#b54708]">
            Chưa có ca thu ngân đang mở cho tài khoản <strong>{profile?.user.fullName}</strong>. Nếu thu/chi bằng{" "}
            <strong>Tiền mặt</strong>, vui lòng mở ca tại{" "}
            <Link to="/app/cash-shifts" className="font-semibold underline">
              Ca thu ngân
            </Link>{" "}
            trước (hoặc chọn Chuyển khoản).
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

        {/* Bố cục: chỉ mở cột phải tóm tắt khi đã chọn hóa đơn hoặc đang ở chế độ trả không hóa đơn */}
        <div
          className={`grid grid-cols-1 gap-5 ${
            hasActiveOrderContext ? "lg:grid-cols-[minmax(0,1fr)_350px]" : ""
          }`}
        >
          {/* CỘT TRÁI */}
          <div className="space-y-5">
            {!unverifiedMode ? (
              <section className="rounded-xl border border-[#eaecf0] bg-white p-5 shadow-xs">
                <h2 className="mb-3 text-[15px] font-semibold text-[#101828]">1. Tra cứu đơn hàng gốc</h2>
                <div className="flex flex-wrap gap-2">
                  <div className="relative flex-1 min-w-[260px]">
                    <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#5f6b7a]" />
                    <input
                      type="text"
                      value={orderQuery}
                      onChange={(e) => setOrderQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          void handleSearchOrders();
                        }
                      }}
                      placeholder="Nhập mã hóa đơn (POS-...), SĐT hoặc tên khách hàng..."
                      className="h-10 w-full rounded-lg border border-[#d0d5dd] pl-9 pr-3 text-[13px] outline-none focus:border-[var(--erp-primary)]"
                    />
                  </div>
                  <button
                    type="button"
                    disabled={searchingOrders || busy}
                    onClick={() => void handleSearchOrders()}
                    className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--erp-primary)] px-4 text-[13px] font-semibold text-white hover:bg-[#0b3b2c] disabled:opacity-50"
                  >
                    {searchingOrders ? "Đang tìm..." : "Tìm đơn hàng"}
                  </button>
                </div>

                {/* Danh sách gợi ý đơn (không dùng hộp cuộn lồng chật chội, hiển thị tóm tắt SP & giờ mua) */}
                {searchResults.length > 0 && (
                  <div className="mt-4 overflow-hidden rounded-lg border border-[#eaecf0]">
                    <div className="flex items-center justify-between bg-[#f9fafb] px-3.5 py-2 text-[12px] font-semibold text-[#475467]">
                      <span>Tìm thấy {searchResults.length} đơn hoàn thành — bấm để chọn:</span>
                      <button
                        type="button"
                        onClick={() => setSearchResults([])}
                        className="text-[12px] font-normal text-[#667085] hover:text-[#101828]"
                      >
                        Đóng gợi ý
                      </button>
                    </div>
                    <div className="divide-y divide-[#f2f4f7]">
                      {searchResults.map((ord) => (
                        <button
                          key={ord.id}
                          type="button"
                          onClick={() => void loadOrderByCode(ord.orderCode)}
                          className="flex w-full flex-wrap items-center justify-between gap-2 px-3.5 py-3 text-left text-[13px] hover:bg-[#f9fafb]"
                        >
                          <div className="space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <strong className="text-[var(--erp-primary)]">{ord.orderCode}</strong>
                              <span className="text-[#344054]">
                                {ord.customer ? `${ord.customer.name} (${ord.customer.phone})` : "Khách lẻ"}
                              </span>
                              {(ord.returnCount ?? 0) > 0 && (
                                <span className="rounded-full bg-[#fffaeb] px-2 py-0.5 text-[12px] font-semibold text-[#b54708] border border-[#fedf89]">
                                  Đã trả một phần ({ord.returnCount})
                                </span>
                              )}
                            </div>
                            <div className="text-[12px] text-[#667085]">
                              {ord.itemsSummary || `${ord.itemCount} SP`} · {formatDateTimeVi(ord.createdAt)}
                              {ord.paymentMethods?.length
                                ? ` · ${ord.paymentMethods.map(paymentMethodLabel).join(", ")}`
                                : ""}
                            </div>
                          </div>
                          <div className="text-right">
                            <div className="font-semibold text-[#101828]">{formatVnd(ord.totalNetAmount)}</div>
                            {(ord.returnedAmount ?? 0) > 0 && (
                              <div className="text-[12px] text-[#b54708]">
                                Đã hoàn: {formatVnd(ord.returnedAmount)}
                              </div>
                            )}
                          </div>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Khung thông tin Đơn hàng gốc sau khi chọn (đầy đủ ngữ cảnh tài chính) */}
                {lookupResult && (
                  <div className="mt-4 rounded-xl border border-[#eaecf0] bg-[#f9fafb] p-4 text-[13px] space-y-3">
                    <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
                      <div>
                        <span className="block text-[12px] text-[#667085]">Mã đơn gốc</span>
                        <strong className="text-[var(--erp-primary)]">{lookupResult.order.orderCode}</strong>
                        <span className="block text-[12px] text-[#667085]">
                          {formatDateTimeVi(lookupResult.order.createdAt)}
                        </span>
                      </div>
                      <div>
                        <span className="block text-[12px] text-[#667085]">Khách hàng</span>
                        <strong>
                          {lookupResult.order.customer
                            ? `${lookupResult.order.customer.name} (${lookupResult.order.customer.phone})`
                            : "Khách vãng lai"}
                        </strong>
                        {lookupResult.order.cashier?.fullName && (
                          <span className="block text-[12px] text-[#667085]">
                            Thu ngân bán: {lookupResult.order.cashier.fullName}
                          </span>
                        )}
                      </div>
                      <div>
                        <span className="block text-[12px] text-[#667085]">Thanh toán gốc</span>
                        <strong>
                          {lookupResult.order.orderPayments?.length
                            ? lookupResult.order.orderPayments
                                .map((p) => paymentMethodLabel(p.paymentMethod))
                                .join(", ")
                            : "—"}
                        </strong>
                      </div>
                      <div>
                        <span className="block text-[12px] text-[#667085]">Giá trị hóa đơn</span>
                        <strong>Thực thu: {formatVnd(lookupResult.order.totalNetAmount)}</strong>
                        {lookupResult.order.discountAmount > 0 && (
                          <span className="block text-[12px] text-[#667085]">
                            Tổng gốc: {formatVnd(lookupResult.order.totalGrossAmount)} · Giảm:{" "}
                            −{formatVnd(lookupResult.order.discountAmount)}
                          </span>
                        )}
                      </div>
                    </div>

                    {(lookupResult.order.previousReturns?.length ?? 0) > 0 && (
                      <div className="border-t border-[#eaecf0] pt-2.5 text-[12px] text-[#b54708]">
                        <strong>Đã trả trước đó trên đơn này:</strong>{" "}
                        {lookupResult.order.previousReturns!.map((pr) => (
                          <span
                            key={pr.id}
                            className="mr-2 inline-flex items-center rounded-full bg-[#fffaeb] px-2.5 py-0.5 font-medium border border-[#fedf89]"
                          >
                            {pr.returnCode} ({formatVnd(pr.totalRefundAmount)})
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </section>
            ) : (
              <section className="rounded-xl border border-[#fec84b] bg-white p-5 shadow-xs">
                <h2 className="mb-2 text-[15px] font-semibold text-[#b54708]">
                  1. Trả hàng không có hóa đơn gốc (Chế độ Chủ cửa hàng)
                </h2>
                <div className="relative">
                  <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#5f6b7a]" />
                  <input
                    type="text"
                    value={unverifiedSkuQuery}
                    onChange={(e) => setUnverifiedSkuQuery(e.target.value)}
                    placeholder="Gõ tên sản phẩm hoặc mã SKU / Barcode để thêm vào danh sách trả..."
                    className="h-10 w-full rounded-lg border border-[#d0d5dd] pl-9 pr-3 text-[13px] outline-none focus:border-[var(--erp-primary)]"
                  />
                  {unverifiedSkuResults.length > 0 && (
                    <div className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-[#d0d5dd] bg-white shadow-lg">
                      {unverifiedSkuResults.map((v) => (
                        <button
                          key={v.id}
                          type="button"
                          onClick={() => addUnverifiedVariant(v)}
                          className="flex w-full items-center justify-between border-b border-[#f2f4f7] px-3 py-2 text-left text-[13px] hover:bg-[#f9fafb]"
                        >
                          <div>
                            <div className="font-medium text-[#101828]">
                              {v.productName} {v.attributeText ? `· ${v.attributeText}` : ""}
                            </div>
                            <div className="text-[12px] text-[#667085]">SKU: {v.sku}</div>
                          </div>
                          <span className="font-semibold text-[var(--erp-primary)]">{formatVnd(v.basePrice)}</span>
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </section>
            )}

            {/* Bảng sản phẩm trả */}
            {returnLines.length > 0 && (
              <section className="rounded-xl border border-[#eaecf0] bg-white p-5 shadow-xs">
                <h2 className="mb-3 text-[15px] font-semibold text-[#101828]">2. Chọn sản phẩm khách trả</h2>
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[780px] border-collapse text-[13px]">
                    <thead>
                      <tr className="border-b border-[#eaecf0] bg-[#f9fafb] text-left text-[12px] font-semibold text-[#475467]">
                        <th className="p-2.5 w-10 text-center">Chọn</th>
                        <th className="p-2.5 min-w-[230px]">Sản phẩm / Đối chiếu SL</th>
                        <th className="p-2.5 w-20">SL trả</th>
                        <th className="p-2.5 w-40">Đơn giá hoàn</th>
                        <th className="p-2.5 w-40">Tình trạng</th>
                        <th className="p-2.5 min-w-[200px]">Lý do</th>
                        <th className="p-2.5 text-right w-28">Thành tiền</th>
                      </tr>
                    </thead>
                    <tbody>
                      {returnLines.map((line, idx) => {
                        const exhausted = !unverifiedMode && line.maxQty <= 0;
                        const lineTotal = calcLineRefund(line);
                        return (
                          <tr
                            key={line.key}
                            className={`border-b border-[#f2f4f7] ${exhausted ? "bg-[#f9fafb] opacity-65" : ""}`}
                          >
                            <td className="p-2.5 text-center align-top">
                              <input
                                type="checkbox"
                                className="mt-1 h-4 w-4 accent-[var(--erp-primary)]"
                                disabled={exhausted}
                                checked={line.selected}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setReturnLines((prev) =>
                                    prev.map((row, i) => (i === idx ? { ...row, selected: checked } : row)),
                                  );
                                }}
                              />
                            </td>
                            <td className="p-2.5 align-top">
                              <div className="font-medium text-[#101828]">{line.name}</div>
                              <div className="text-[12px] text-[#667085]">
                                {line.sku}
                                {line.lotNumber ? ` · Lô: ${line.lotNumber}` : ""}
                              </div>
                              {!unverifiedMode && (
                                <div className="mt-1 text-[12px] text-[#344054]">
                                  Mua: <strong>{line.purchasedQty}</strong> · Đã trả:{" "}
                                  <strong>{line.previouslyReturnedQty}</strong> · Còn lại:{" "}
                                  <strong className={exhausted ? "text-[#b42318]" : "text-[#065f46]"}>
                                    {line.maxQty}
                                  </strong>
                                </div>
                              )}
                              {!unverifiedMode && line.discountAmount > 0 && (
                                <div className="text-[12px] text-[#667085]">
                                  Giá tem: {formatVnd(line.unitPrice)} · Giảm phân bổ: −{formatVnd(line.discountAmount)}
                                </div>
                              )}
                            </td>

                            {exhausted ? (
                              <td colSpan={5} className="p-2.5 text-[12px] font-medium text-[#667085]">
                                Sản phẩm này đã được trả hết số lượng trên hóa đơn gốc.
                              </td>
                            ) : (
                              <>
                                <td className="p-2 align-top">
                                  <input
                                    type="number"
                                    min={1}
                                    max={line.maxQty || 1}
                                    disabled={!line.selected}
                                    value={line.returnQty}
                                    onChange={(e) => {
                                      const val = Math.max(1, Math.min(line.maxQty, Number(e.target.value) || 1));
                                      setReturnLines((prev) =>
                                        prev.map((row, i) => (i === idx ? { ...row, returnQty: val } : row)),
                                      );
                                    }}
                                    className="h-8 w-16 rounded border border-[#d0d5dd] px-2 text-[13px] disabled:bg-[#f9fafb]"
                                  />
                                </td>
                                <td className="p-2 align-top">
                                  {line.priceAdjusted || unverifiedMode ? (
                                    <div className="space-y-1">
                                      <input
                                        type="number"
                                        min={0}
                                        max={unverifiedMode ? undefined : line.maxTotalRefund}
                                        disabled={!line.selected}
                                        value={line.refundUnitPrice}
                                        onChange={(e) => {
                                          const raw = Math.max(0, Math.round(Number(e.target.value) || 0));
                                          const capped = unverifiedMode
                                            ? raw
                                            : Math.min(line.maxTotalRefund, raw);
                                          setReturnLines((prev) =>
                                            prev.map((row, i) =>
                                              i === idx ? { ...row, refundUnitPrice: capped } : row,
                                            ),
                                          );
                                        }}
                                        className="h-8 w-28 rounded border border-[var(--erp-primary)] px-2 text-[13px] disabled:bg-[#f9fafb]"
                                      />
                                      <div className="flex items-center justify-between text-[12px] text-[#667085]">
                                        <span>{formatVnd(line.refundUnitPrice)}</span>
                                        {!unverifiedMode && (
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setReturnLines((prev) =>
                                                prev.map((row, i) =>
                                                  i === idx
                                                    ? {
                                                        ...row,
                                                        priceAdjusted: false,
                                                        refundUnitPrice: row.defaultUnitPrice,
                                                      }
                                                    : row,
                                                ),
                                              )
                                            }
                                            className="text-[#b42318] hover:underline"
                                          >
                                            Mặc định
                                          </button>
                                        )}
                                      </div>
                                    </div>
                                  ) : (
                                    <div>
                                      <div className="pt-1 font-medium text-[#101828]">
                                        {formatVnd(line.defaultUnitPrice)}
                                      </div>
                                      {isOwner && line.selected && (
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setReturnLines((prev) =>
                                              prev.map((row, i) =>
                                                i === idx
                                                  ? { ...row, priceAdjusted: true, returnReason: "" }
                                                  : row,
                                              ),
                                            )
                                          }
                                          className="mt-0.5 inline-flex items-center gap-1 text-[12px] font-medium text-[var(--erp-primary)] hover:underline"
                                        >
                                          <Pencil size={11} /> Điều chỉnh giá
                                        </button>
                                      )}
                                    </div>
                                  )}
                                </td>
                                <td className="p-2 align-top">
                                  <select
                                    disabled={!line.selected}
                                    value={line.itemCondition}
                                    onChange={(e) =>
                                      setReturnLines((prev) =>
                                        prev.map((row, i) =>
                                          i === idx ? { ...row, itemCondition: e.target.value as any } : row,
                                        ),
                                      )
                                    }
                                    className="h-8 w-full rounded border border-[#d0d5dd] bg-white px-2 text-[12px] disabled:bg-[#f9fafb]"
                                  >
                                    <option value="RESTOCKABLE">Nhập lại kho bán</option>
                                    <option value="DAMAGED_QUARANTINE">Hàng lỗi / Hư hỏng</option>
                                  </select>
                                </td>
                                <td className="p-2 align-top">
                                  <input
                                    type="text"
                                    disabled={!line.selected}
                                    placeholder={line.priceAdjusted ? "Bắt buộc nhập lý do giảm giá..." : "Lý do trả..."}
                                    value={line.returnReason}
                                    onChange={(e) =>
                                      setReturnLines((prev) =>
                                        prev.map((row, i) =>
                                          i === idx ? { ...row, returnReason: e.target.value } : row,
                                        ),
                                      )
                                    }
                                    className="h-8 w-full min-w-[180px] rounded border border-[#d0d5dd] px-2.5 text-[12px] disabled:bg-[#f9fafb]"
                                  />
                                </td>
                                <td className="p-2.5 align-top text-right font-semibold text-[#101828]">
                                  {line.selected ? formatVnd(lineTotal) : "—"}
                                </td>
                              </>
                            )}
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Khối Đổi sản phẩm mới */}
                <div className="mt-5 border-t border-[#eaecf0] pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="inline-flex cursor-pointer items-center gap-2 text-[14px] font-semibold text-[#101828]">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-[var(--erp-primary)]"
                        checked={isExchange}
                        onChange={(e) => setIsExchange(e.target.checked)}
                      />
                      <ArrowLeftRight size={16} className="text-[var(--erp-primary)]" />
                      Khách muốn đổi sang sản phẩm khác ngay
                    </label>
                  </div>

                  {isExchange && (
                    <div className="mt-3 space-y-3">
                      <div className="relative">
                        <Plus size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#5f6b7a]" />
                        <input
                          type="text"
                          value={exchangeQuery}
                          onChange={(e) => setExchangeQuery(e.target.value)}
                          placeholder="Tìm theo Tên, SKU hoặc Barcode sản phẩm khách muốn lấy thêm / đổi sang..."
                          className="h-10 w-full rounded-lg border border-[#d0d5dd] pl-9 pr-3 text-[13px] outline-none focus:border-[var(--erp-primary)]"
                        />
                        {exchangeCandidates.length > 0 && (
                          <div className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-[#d0d5dd] bg-white shadow-lg">
                            {exchangeCandidates.map((v) => {
                              const outOfStock = v.onHand <= 0;
                              return (
                                <button
                                  key={v.id}
                                  type="button"
                                  disabled={outOfStock}
                                  onClick={() => addExchangeVariant(v)}
                                  className="flex w-full items-center justify-between border-b border-[#f2f4f7] px-3 py-2 text-left text-[13px] hover:bg-[#f9fafb] disabled:cursor-not-allowed disabled:opacity-50"
                                >
                                  <div>
                                    <div className="font-medium text-[#101828]">
                                      {v.productName} {v.attributeText ? `· ${v.attributeText}` : ""}
                                    </div>
                                    <div className="text-[12px] text-[#667085]">
                                      SKU: {v.sku} · Tồn bán:{" "}
                                      <strong className={outOfStock ? "text-[#b42318]" : "text-[#065f46]"}>
                                        {v.onHand}
                                      </strong>
                                    </div>
                                  </div>
                                  <span className="font-semibold text-[var(--erp-primary)]">{formatVnd(v.basePrice)}</span>
                                </button>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {exchangeItems.length > 0 && (
                        <div className="overflow-x-auto rounded-lg border border-[#eaecf0]">
                          <table className="w-full border-collapse text-[13px]">
                            <thead>
                              <tr className="border-b border-[#eaecf0] bg-[#f9fafb] text-left text-[12px] text-[#475467]">
                                <th className="p-2.5">Sản phẩm đổi mới</th>
                                <th className="p-2.5 w-28">SL xuất (Tồn)</th>
                                <th className="p-2.5 text-right">Đơn giá</th>
                                <th className="p-2.5 text-right">Thành tiền</th>
                                <th className="p-2.5 w-12"></th>
                              </tr>
                            </thead>
                            <tbody>
                              {exchangeItems.map((ex, idx) => (
                                <tr key={ex.variant.id} className="border-b border-[#f2f4f7]">
                                  <td className="p-2.5">
                                    <div className="font-medium text-[#101828]">{ex.variant.productName}</div>
                                    <div className="text-[12px] text-[#667085]">
                                      {ex.variant.sku} {ex.variant.attributeText ? `· ${ex.variant.attributeText}` : ""}
                                    </div>
                                  </td>
                                  <td className="p-2">
                                    <input
                                      type="number"
                                      min={1}
                                      max={ex.variant.onHand}
                                      value={ex.quantity}
                                      onChange={(e) => {
                                        const val = Math.max(
                                          1,
                                          Math.min(ex.variant.onHand, Number(e.target.value) || 1),
                                        );
                                        setExchangeItems((prev) =>
                                          prev.map((row, i) => (i === idx ? { ...row, quantity: val } : row)),
                                        );
                                      }}
                                      className="h-8 w-20 rounded border border-[#d0d5dd] px-2 text-[13px]"
                                    />
                                    <span className="ml-1.5 text-[12px] text-[#667085]">/ {ex.variant.onHand}</span>
                                  </td>
                                  <td className="p-2.5 text-right">{formatVnd(ex.variant.basePrice)}</td>
                                  <td className="p-2.5 text-right font-semibold">
                                    {formatVnd(ex.quantity * Math.round(Number(ex.variant.basePrice)))}
                                  </td>
                                  <td className="p-2.5 text-center">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExchangeItems((prev) => prev.filter((_, i) => i !== idx))
                                      }
                                      className="text-[#b42318] hover:opacity-75"
                                      title="Bỏ sản phẩm"
                                    >
                                      <Trash2 size={15} />
                                    </button>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </section>
            )}
          </div>

          {/* CỘT PHẢI: Chỉ hiển thị tóm tắt thanh toán sau khi đã chọn hóa đơn hoặc chế độ trả không hóa đơn */}
          {hasActiveOrderContext && (
            <aside className="space-y-4">
              <section className="rounded-xl border border-[#eaecf0] bg-white p-5 shadow-xs">
                <h3 className="mb-3 flex items-center gap-2 text-[15px] font-semibold text-[#101828]">
                  <RotateCcw size={16} className="text-[var(--erp-primary)]" />
                  {isExchange ? "Tóm tắt đổi hàng & chênh lệch" : "Tóm tắt hoàn tiền"}
                </h3>

                <dl className="space-y-2.5 text-[13px]">
                  <div className="flex justify-between">
                    <dt className="text-[#667085]">Số sản phẩm trả:</dt>
                    <dd className="font-semibold text-[#101828]">
                      {selectedReturnLines.reduce((s, l) => s + l.returnQty, 0)} SP ({selectedReturnLines.length} dòng)
                    </dd>
                  </div>

                  {isExchange ? (
                    <>
                      <div className="flex justify-between">
                        <dt className="text-[#667085]">Tiền hàng trả lại:</dt>
                        <dd className="font-semibold text-[#101828]">{formatVnd(totalRefund)}</dd>
                      </div>
                      <div className="flex justify-between">
                        <dt className="text-[#667085]">Tiền hàng đổi mới:</dt>
                        <dd className="font-semibold text-[#101828]">{formatVnd(totalExchange)}</dd>
                      </div>
                      <div className="border-t border-[#eaecf0] pt-3">
                        {delta > 0 ? (
                          <div className="flex items-center justify-between text-[#065f46]">
                            <span className="font-semibold">Khách cần trả thêm:</span>
                            <strong className="text-[18px]">{formatVnd(delta)}</strong>
                          </div>
                        ) : delta < 0 ? (
                          <div className="flex items-center justify-between text-[#b42318]">
                            <span className="font-semibold">Hoàn lại khách:</span>
                            <strong className="text-[18px]">{formatVnd(Math.abs(delta))}</strong>
                          </div>
                        ) : (
                          <div className="flex items-center justify-between text-[var(--erp-primary)]">
                            <span className="font-semibold">Đổi ngang giá:</span>
                            <strong className="text-[16px]">0 ₫</strong>
                          </div>
                        )}
                      </div>
                    </>
                  ) : (
                    <div className="border-t border-[#eaecf0] pt-3">
                      <div className="flex items-center justify-between text-[#b42318]">
                        <span className="font-semibold">Tổng tiền hoàn lại khách:</span>
                        <strong className="text-[18px]">{formatVnd(totalRefund)}</strong>
                      </div>
                    </div>
                  )}
                </dl>

                {((isExchange && delta !== 0) || (!isExchange && totalRefund > 0)) && (
                  <div className="mt-4 space-y-1.5">
                    <label className="block text-[12px] font-semibold text-[#344054]">
                      {isExchange && delta > 0 ? "Phương thức thu thêm tiền" : "Phương thức hoàn tiền"}
                    </label>
                    <select
                      value={payMethod}
                      onChange={(e) => setPayMethod(e.target.value as any)}
                      className="h-9 w-full rounded-lg border border-[#d0d5dd] bg-white px-2.5 text-[13px]"
                    >
                      <option value="CASH">Tiền mặt (Ghi nhận vào Ca hiện tại)</option>
                      <option value="BANK_TRANSFER">Chuyển khoản ngân hàng</option>
                    </select>
                    {payMethod === "CASH" && (
                      <div className="rounded-md bg-[#f9fafb] px-2.5 py-1.5 text-[12px] text-[#475467]">
                        {activeShift.data ? (
                          <>
                            Ca đang mở: <strong>{formatDateTimeVi(activeShift.data.openedAt)}</strong> · Thu ngân:{" "}
                            <strong>{profile?.user.fullName || profile?.user.email}</strong>
                          </>
                        ) : (
                          <span className="text-[#b54708]">Chưa mở ca thu ngân để hạch toán tiền mặt.</span>
                        )}
                      </div>
                    )}
                  </div>
                )}

                <label className="mt-4 flex cursor-pointer items-start gap-2 rounded-lg border border-[#eaecf0] bg-[#f9fafb] p-2.5 text-[12px] text-[#344054]">
                  <input
                    type="checkbox"
                    className="mt-0.5 h-4 w-4 accent-[var(--erp-primary)]"
                    checked={receivedIntoStock}
                    onChange={(e) => setReceivedIntoStock(e.target.checked)}
                  />
                  <span>Tôi xác nhận đã kiểm tra thực tế và nhận lại đủ hàng trả vào kho.</span>
                </label>

                <button
                  type="button"
                  disabled={busy || selectedReturnLines.length === 0 || !receivedIntoStock}
                  onClick={() => void handleSubmit()}
                  className="mt-4 inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-[var(--erp-primary)] py-2.5 text-[13px] font-semibold text-white hover:bg-[#0b3b2c] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  <CheckCircle2 size={16} />
                  {busy ? "Đang xử lý..." : "Xác nhận Hoàn / Đổi hàng"}
                </button>
              </section>
            </aside>
          )}
        </div>

        {/* Lịch sử phiếu khách đổi / trả */}
        <section className="rounded-xl border border-[#eaecf0] bg-white p-5 shadow-xs">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-[15px] font-semibold text-[#101828]">Lịch sử phiếu đổi / trả</h2>
            <input
              type="text"
              value={historySearch}
              onChange={(e) => {
                setHistorySearch(e.target.value);
                setHistoryPage(1);
              }}
              placeholder="Lọc theo mã trả, mã đơn, SĐT khách..."
              className="h-9 w-full max-w-xs rounded-lg border border-[#d0d5dd] px-3 text-[13px]"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[820px] border-collapse text-[13px]">
              <thead>
                <tr className="border-b border-[#eaecf0] bg-[#f9fafb] text-left text-[12px] font-semibold text-[#475467]">
                  <th className="p-2.5">Mã phiếu / Thời gian</th>
                  <th className="p-2.5">Loại phiếu</th>
                  <th className="p-2.5">Sản phẩm trả</th>
                  <th className="p-2.5">Đơn gốc</th>
                  <th className="p-2.5">Thu ngân</th>
                  <th className="p-2.5">Phương thức</th>
                  <th className="p-2.5">Trạng thái</th>
                  <th className="p-2.5 text-right">Giá trị hoàn</th>
                </tr>
              </thead>
              <tbody>
                {(history.data?.items || []).map((ret) => {
                  const hasExchangeOrder = (ret.orders?.length ?? 0) > 0 || ret.refundMethod === "EXCHANGE_OFFSET";
                  const itemPreview = ret.customerReturnItems
                    .map((i) => `${i.variant?.name || "SP"} (×${i.returnQty})`)
                    .join(", ");
                  return (
                    <tr key={ret.id} className="border-b border-[#f2f4f7]">
                      <td className="p-2.5">
                        <div className="font-semibold text-[var(--erp-primary)]">{ret.returnCode}</div>
                        <div className="text-[12px] text-[#667085]">{formatDateTimeVi(ret.createdAt)}</div>
                      </td>
                      <td className="p-2.5">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[12px] font-semibold ${
                            hasExchangeOrder
                              ? "bg-[#eff8ff] text-[#175cd3]"
                              : "bg-[#fef3f2] text-[#b42318]"
                          }`}
                        >
                          {hasExchangeOrder ? "Đổi hàng" : "Trả hàng"}
                        </span>
                        {ret.orders?.map((eo) => (
                          <div key={eo.id} className="mt-0.5 text-[12px]">
                            <Link to={`/sales/${eo.id}`} className="font-medium text-[var(--erp-primary)] hover:underline">
                              → {eo.orderCode}
                            </Link>
                          </div>
                        ))}
                      </td>
                      <td className="p-2.5 text-[#344054] max-w-[240px]">
                        <div className="line-clamp-2" title={itemPreview}>
                          {itemPreview || "—"}
                        </div>
                      </td>
                      <td className="p-2.5">
                        {ret.originalOrder ? (
                          <Link to={`/sales/${ret.originalOrder.id}`} className="font-medium text-[#101828] hover:underline">
                            {ret.originalOrder.orderCode}
                            {ret.originalOrder.customer && (
                              <span className="block text-[12px] text-[#667085]">
                                {ret.originalOrder.customer.name}
                              </span>
                            )}
                          </Link>
                        ) : (
                          <span className="rounded-full bg-[#fffaeb] px-2 py-0.5 text-[12px] font-medium text-[#b54708]">
                            Không hóa đơn
                          </span>
                        )}
                      </td>
                      <td className="p-2.5">{ret.cashier?.fullName || "—"}</td>
                      <td className="p-2.5">{paymentMethodLabel(ret.refundMethod)}</td>
                      <td className="p-2.5">
                        <span className="rounded-full bg-[#ecfdf5] px-2 py-0.5 text-[12px] font-semibold text-[#065f46]">
                          {returnStatusLabel(ret.status)}
                        </span>
                      </td>
                      <td className="p-2.5 text-right font-semibold">{formatVnd(ret.totalRefundAmount)}</td>
                    </tr>
                  );
                })}
                {!history.loading && (history.data?.items.length ?? 0) === 0 && (
                  <tr>
                    <td colSpan={8} className="p-6 text-center text-[#667085]">
                      Chưa có phiếu đổi trả nào.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </section>
      </div>
    </div>
  );
}
