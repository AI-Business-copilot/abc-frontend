import { useState } from "react";
import { Link } from "react-router-dom";
import {
  RotateCcw,
  Trash2,
  Lock,
  Search,
  Building2,
  ReceiptText,
  CheckCircle2,
  AlertTriangle,
  Plus,
  Minus,
  ShoppingBag,
  Barcode,
  ArrowLeftRight,
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { AppLayout } from "@/components/layout/app-layout";
import {
  returnsApi,
  type LookupOrderResult,
} from "@/api/returns";
import { salesApi, type SaleVariant } from "@/api/sales";
import {
  money,
  date,
  useLoad,
  useAction,
  ErrorBox,
  Empty,
  Pager,
} from "@/pages/purchases/shared";
import "./returns.css";

function refundAmountForSelection(
  item: {
    subtotal: number;
    discountAmount: number;
    quantity: number;
    previouslyReturnedQty: number;
  },
  returnQty: number,
) {
  if (!returnQty || !item.quantity) return 0;
  const netCents = Math.round((item.subtotal - item.discountAmount) * 100);
  const baseCents = Math.floor(netCents / item.quantity);
  const extraCentUnits = netCents % item.quantity;
  const start = item.previouslyReturnedQty;
  const end = start + returnQty;
  const extraReturned = Math.max(0, Math.min(end, extraCentUnits) - Math.min(start, extraCentUnits));
  return (baseCents * returnQty + extraReturned) / 100;
}

export function ReturnsPage() {
  const { profile } = useAuth();
  const [activeTab, setActiveTab] = useState<"customer" | "vendor" | "history">("customer");
  const isOwner = profile?.business?.role === "OWNER";
  const isStaff = Boolean(profile?.business && profile.business.role !== "OWNER");

  return (
    <AppLayout>
      <div className="dashboard-breadcrumb">
        <span>Không gian làm việc</span>
        <span>/</span>
        <Link to="/app/orders" className="hover:text-[#0f4c3a] transition-colors">Vận hành đơn hàng</Link>
        <span>/</span>
        <strong>Đổi trả hàng</strong>
      </div>

      <div className="returns-page-wrapper">
        <header className="returns-header-bar">
          <div className="returns-header-info">
            <h1>Quản lý Đổi trả hàng</h1>
            <p>Xử lý khách đổi trả hàng tại quầy POS, xuất trả hàng lỗi cho nhà cung cấp và đối soát công nợ.</p>
          </div>
        </header>

        {/* Segmented Pill Tabs */}
        <div className="returns-nav-tabs">
          <button
            type="button"
            className={`returns-nav-tab ${activeTab === "customer" ? "active" : ""}`}
            onClick={() => setActiveTab("customer")}
          >
            <RotateCcw size={16} />
            <span>Khách đổi &amp; trả tại quầy</span>
          </button>
          <button
            type="button"
            className={`returns-nav-tab ${activeTab === "vendor" ? "active" : ""}`}
            onClick={() => setActiveTab("vendor")}
          >
            <Building2 size={16} />
            <span>Xuất trả nhà cung cấp</span>
          </button>
          <button
            type="button"
            className={`returns-nav-tab ${activeTab === "history" ? "active" : ""}`}
            onClick={() => setActiveTab("history")}
          >
            <ReceiptText size={16} />
            <span>Lịch sử phiếu trả</span>
          </button>
        </div>

        {activeTab === "customer" && <CustomerReturnsTab isStaff={isStaff} />}
        {activeTab === "vendor" && <VendorReturnsTab isOwner={isOwner} />}
        {activeTab === "history" && <ReturnsHistoryTab isStaff={isStaff} />}
      </div>
    </AppLayout>
  );
}

// ==========================================
// TAB 1: KHÁCH ĐỔI & TRẢ HÀNG TẠI QUẦY
// ==========================================
function CustomerReturnsTab({ isStaff: _isStaff }: { isStaff: boolean }) {
  const [searchOrderCode, setSearchOrderCode] = useState("");
  const [lookupData, setLookupData] = useState<LookupOrderResult | null>(null);
  const [returnItems, setReturnItems] = useState<
    Array<{
      orderItemId: string;
      variantId: string;
      lotId: string | null;
      name: string;
      sku: string;
      maxQty: number;
      returnQty: number;
      subtotal: number;
      discountAmount: number;
      quantity: number;
      previouslyReturnedQty: number;
      itemCondition: "RESTOCKABLE" | "DAMAGED_QUARANTINE";
      returnReason: string;
    }>
  >([]);

  // Exchange Items
  const [isExchange, setIsExchange] = useState(false);
  const [exchangeSearch, setExchangeSearch] = useState("");
  const [exchangeItems, setExchangeItems] = useState<
    Array<{
      variant: SaleVariant;
      quantity: number;
    }>
  >([]);

  const [refundMethod, setRefundMethod] = useState<"CASH" | "BANK_TRANSFER">("CASH");
  const [successMsg, setSuccessMsg] = useState("");

  const shiftResult = useLoad(returnsApi.shift, []);
  const lookupAction = useAction();
  const submitAction = useAction();

  const handleLookup = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!searchOrderCode.trim()) return;
    setSuccessMsg("");
    await lookupAction.run(async () => {
      const res = await returnsApi.lookupOrder(searchOrderCode.trim());
      setLookupData(res);
      const initial = res.items
        .filter((i) => i.returnableQty > 0)
        .map((i) => ({
          orderItemId: i.id,
          variantId: i.variantId,
          lotId: i.lotId,
          name: i.variant.name,
          sku: i.variant.sku,
          maxQty: i.returnableQty,
          returnQty: 0,
          subtotal: i.subtotal,
          discountAmount: i.discountAmount,
          quantity: i.quantity,
          previouslyReturnedQty: i.previouslyReturnedQty,
          itemCondition: "RESTOCKABLE" as const,
          returnReason: "Khách đổi trả tại quầy",
        }));
      setReturnItems(initial);
    });
  };

  // Calculations
  const totalRefund = returnItems.reduce(
    (sum, item) => sum + refundAmountForSelection(item, item.returnQty),
    0,
  );

  const totalExchange = exchangeItems.reduce(
    (sum, item) => sum + item.quantity * Number(item.variant.basePrice),
    0,
  );

  const delta = totalExchange - totalRefund;

  const handleSubmit = async () => {
    const activeReturnLines = returnItems.filter((i) => i.returnQty > 0);
    if (activeReturnLines.length === 0) {
      submitAction.setError("Vui lòng nhập số lượng trả lớn hơn 0 cho ít nhất một sản phẩm.");
      return;
    }

    if (refundMethod === "CASH" && !shiftResult.data && (totalRefund > 0 || delta < 0)) {
      submitAction.setError("Chưa có ca thu ngân đang mở. Hoàn tiền mặt yêu cầu ca bán đang mở.");
      return;
    }

    await submitAction.run(async () => {
      const body: Parameters<typeof returnsApi.createCustomerReturn>[0] = {
        orderCode: lookupData?.order.orderCode,
        originalOrderId: lookupData?.order.id,
        refundMethod: isExchange && delta >= 0 ? "EXCHANGE_OFFSET" : refundMethod,
        items: activeReturnLines.map((i) => ({
          orderItemId: i.orderItemId,
          variantId: i.variantId,
          lotId: i.lotId,
          returnQty: i.returnQty,
          itemCondition: i.itemCondition,
          returnReason: i.returnReason,
        })),
        ...(isExchange && exchangeItems.length > 0
          ? {
              exchangeItems: exchangeItems.map((e) => ({
                variantId: e.variant.id,
                quantity: e.quantity,
              })),
            }
          : {}),
      };

      const result = await returnsApi.createCustomerReturn(body);
      setSuccessMsg(
        `Tạo phiếu trả thành công! Mã phiếu: ${result.returnCode}${
          result.exchangeOrder ? ` (Kèm đơn đổi mới: ${result.exchangeOrder.orderCode})` : ""
        }`,
      );
      setLookupData(null);
      setReturnItems([]);
      setExchangeItems([]);
      setIsExchange(false);
      setSearchOrderCode("");
    });
  };

  return (
    <div className="returns-layout">
      {/* Cột trái: Tra cứu & Chọn sản phẩm */}
      <div className="space-y-5">
        <div className="returns-card">
          <div className="returns-card-header">
            <h3>
              <Search size={18} className="text-[#0f4c3a]" />
              Tra cứu hóa đơn gốc
            </h3>
            {shiftResult.data ? (
              <span className="returns-pill success">
                ● Ca thu ngân: {shiftResult.data.status}
              </span>
            ) : (
              <span className="returns-pill warning">
                <AlertTriangle size={13} />
                Chưa mở ca thu ngân
              </span>
            )}
          </div>

          <form className="returns-search-wrapper" onSubmit={handleLookup}>
            <div className="returns-input-group">
              <Search size={17} />
              <input
                type="text"
                placeholder="Nhập mã đơn bán (ví dụ: POS-...) hoặc SĐT khách hàng..."
                value={searchOrderCode}
                onChange={(e) => setSearchOrderCode(e.target.value)}
              />
            </div>
            <button
              type="submit"
              className="returns-btn-search"
              disabled={lookupAction.busy || !searchOrderCode.trim()}
            >
              {lookupAction.busy ? "Đang tra cứu…" : "Tra cứu"}
            </button>
          </form>

          <ErrorBox error={lookupAction.error} />

          {lookupData ? (
            <>
              {/* Order Meta Banner */}
              <div className="returns-order-banner">
                <div className="returns-meta-item">
                  <small>Mã đơn bán</small>
                  <strong>{lookupData.order.orderCode}</strong>
                </div>
                <div className="returns-meta-item">
                  <small>Khách hàng</small>
                  <strong>{lookupData.order.customer?.name || "Khách lẻ tại quầy"}</strong>
                </div>
                <div className="returns-meta-item">
                  <small>Ngày mua</small>
                  <strong>{date(lookupData.order.createdAt)}</strong>
                </div>
                <div className="returns-meta-item">
                  <small>Tổng thanh toán</small>
                  <strong className="text-[#0f4c3a]">{money(lookupData.order.totalNetAmount)}</strong>
                </div>
              </div>

              <div className="mb-3 flex items-center justify-between">
                <h4 className="text-[14px] font-semibold text-slate-900">
                  Sản phẩm khách muốn trả ({returnItems.length})
                </h4>
                <span className="text-[12px] text-slate-500">
                  Nhập số lượng cần trả cho từng món bên dưới
                </span>
              </div>

              <div className="returns-table-wrapper">
                <table className="returns-table">
                  <thead>
                    <tr>
                      <th>Sản phẩm / SKU</th>
                      <th>Đã mua</th>
                      <th>Đã trả</th>
                      <th>Còn được trả</th>
                      <th>Đơn giá hoàn</th>
                      <th>SL trả</th>
                      <th>Tình trạng hàng nhận lại</th>
                    </tr>
                  </thead>
                  <tbody>
                    {returnItems.map((item, index) => (
                      <tr key={item.orderItemId}>
                        <td>
                          <strong className="text-slate-900">{item.name}</strong>
                          <div className="text-[11.5px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                            <span className="font-mono">{item.sku}</span>
                            {item.lotId && (
                              <span className="px-1.5 py-0.2 rounded bg-amber-50 text-amber-700 font-semibold border border-amber-200">
                                Có Lô Date
                              </span>
                            )}
                          </div>
                        </td>
                        <td>{lookupData.items.find((i) => i.id === item.orderItemId)?.quantity}</td>
                        <td>{lookupData.items.find((i) => i.id === item.orderItemId)?.previouslyReturnedQty}</td>
                        <td>
                          <span className="font-semibold text-emerald-700">{item.maxQty}</span>
                        </td>
                        <td>
                          <span className="font-medium">
                            {money(
                              item.returnQty
                                ? refundAmountForSelection(item, item.returnQty) / item.returnQty
                                : refundAmountForSelection(item, 1),
                            )}
                          </span>
                        </td>
                        <td>
                          <div className="returns-qty-control">
                            <button
                              type="button"
                              disabled={item.returnQty <= 0}
                              onClick={() => {
                                const next = [...returnItems];
                                next[index].returnQty = Math.max(0, item.returnQty - 1);
                                setReturnItems(next);
                              }}
                            >
                              <Minus size={13} />
                            </button>
                            <input
                              type="number"
                              min="0"
                              max={item.maxQty}
                              value={item.returnQty || 0}
                              onChange={(e) => {
                                const val = Math.min(item.maxQty, Math.max(0, Number(e.target.value) || 0));
                                const next = [...returnItems];
                                next[index].returnQty = val;
                                setReturnItems(next);
                              }}
                            />
                            <button
                              type="button"
                              disabled={item.returnQty >= item.maxQty}
                              onClick={() => {
                                const next = [...returnItems];
                                next[index].returnQty = Math.min(item.maxQty, item.returnQty + 1);
                                setReturnItems(next);
                              }}
                            >
                              <Plus size={13} />
                            </button>
                          </div>
                        </td>
                        <td>
                          <select
                            className="returns-condition-select"
                            value={item.itemCondition}
                            onChange={(e) => {
                              const next = [...returnItems];
                              next[index].itemCondition = e.target.value as any;
                              setReturnItems(next);
                            }}
                          >
                            <option value="RESTOCKABLE">🟢 Hàng nguyên vẹn (Nhập kệ)</option>
                            <option value="DAMAGED_QUARANTINE">🟠 Hàng lỗi/hỏng (Cách ly)</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Toggle đổi hàng */}
              <div
                className="returns-exchange-toggle-box"
                onClick={() => setIsExchange(!isExchange)}
              >
                <label onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    className="w-4 h-4 rounded text-[#0f4c3a] focus:ring-[#0f4c3a]"
                    checked={isExchange}
                    onChange={(e) => setIsExchange(e.target.checked)}
                  />
                  <div className="flex items-center gap-2">
                    <ArrowLeftRight size={17} className="text-[#0f4c3a]" />
                    <span>Khách muốn đổi sang sản phẩm khác ngay tại quầy</span>
                  </div>
                </label>
                <span className="text-[12px] font-medium text-slate-500">
                  {isExchange ? "Đang bật chế độ đổi hàng" : "Nhấn để thêm hàng đổi"}
                </span>
              </div>

              {/* Khung chọn sản phẩm đổi */}
              {isExchange && (
                <div className="returns-exchange-area">
                  <h4>Chọn sản phẩm đổi mới</h4>
                  <div className="returns-search-wrapper mb-3">
                    <div className="returns-input-group">
                      <Barcode size={17} />
                      <input
                        type="text"
                        placeholder="Tìm SKU hoặc tên sản phẩm mới để đổi..."
                        value={exchangeSearch}
                        onChange={(e) => setExchangeSearch(e.target.value)}
                        onKeyDown={async (e) => {
                          if (e.key === "Enter") {
                            e.preventDefault();
                            if (!exchangeSearch.trim()) return;
                            const res = await salesApi.variants(exchangeSearch.trim());
                            if (res.items.length > 0) {
                              const first = res.items[0];
                              if (!exchangeItems.some((item) => item.variant.id === first.id)) {
                                setExchangeItems([...exchangeItems, { variant: first, quantity: 1 }]);
                              }
                              setExchangeSearch("");
                            }
                          }
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      className="returns-btn-search"
                      onClick={async () => {
                        if (!exchangeSearch.trim()) return;
                        const res = await salesApi.variants(exchangeSearch.trim());
                        if (res.items.length > 0) {
                          const first = res.items[0];
                          if (!exchangeItems.some((item) => item.variant.id === first.id)) {
                            setExchangeItems([...exchangeItems, { variant: first, quantity: 1 }]);
                          }
                          setExchangeSearch("");
                        }
                      }}
                    >
                      <Plus size={15} /> Thêm sản phẩm
                    </button>
                  </div>

                  {exchangeItems.length > 0 ? (
                    <div className="returns-table-wrapper">
                      <table className="returns-table">
                        <thead>
                          <tr>
                            <th>Sản phẩm mới</th>
                            <th>Tồn kho</th>
                            <th>Đơn giá</th>
                            <th>SL đổi</th>
                            <th>Thành tiền</th>
                            <th>Xóa</th>
                          </tr>
                        </thead>
                        <tbody>
                          {exchangeItems.map((item, idx) => (
                            <tr key={item.variant.id}>
                              <td>
                                <strong className="text-slate-900">{item.variant.productName}</strong>
                                <div className="text-[11.5px] text-slate-500 font-mono mt-0.5">
                                  {item.variant.sku}
                                </div>
                              </td>
                              <td>
                                <span className={item.variant.onHand > 0 ? "text-emerald-700 font-semibold" : "text-rose-600 font-semibold"}>
                                  {item.variant.onHand} {item.variant.unit}
                                </span>
                              </td>
                              <td>{money(item.variant.basePrice)}</td>
                              <td>
                                <div className="returns-qty-control">
                                  <button
                                    type="button"
                                    disabled={item.quantity <= 1}
                                    onClick={() => {
                                      const next = [...exchangeItems];
                                      next[idx].quantity = Math.max(1, item.quantity - 1);
                                      setExchangeItems(next);
                                    }}
                                  >
                                    <Minus size={13} />
                                  </button>
                                  <input
                                    type="number"
                                    min="1"
                                    value={item.quantity}
                                    onChange={(e) => {
                                      const val = Math.max(1, Number(e.target.value) || 1);
                                      const next = [...exchangeItems];
                                      next[idx].quantity = val;
                                      setExchangeItems(next);
                                    }}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const next = [...exchangeItems];
                                      next[idx].quantity = item.quantity + 1;
                                      setExchangeItems(next);
                                    }}
                                  >
                                    <Plus size={13} />
                                  </button>
                                </div>
                              </td>
                              <td>
                                <strong className="text-slate-900 font-mono">
                                  {money(item.quantity * Number(item.variant.basePrice))}
                                </strong>
                              </td>
                              <td>
                                <button
                                  type="button"
                                  className="text-slate-400 hover:text-rose-600 transition-colors p-1"
                                  onClick={() => setExchangeItems(exchangeItems.filter((_, i) => i !== idx))}
                                >
                                  <Trash2 size={16} />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ) : (
                    <div className="py-6 text-center text-sm text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200">
                      Chưa chọn sản phẩm đổi. Nhập SKU hoặc quét mã vạch ở ô trên để thêm.
                    </div>
                  )}
                </div>
              )}
            </>
          ) : (
            <div className="py-12 text-center text-sm text-slate-500">
              <ShoppingBag size={32} className="mx-auto text-slate-300 mb-2" />
              Nhập mã hóa đơn gốc hoặc số điện thoại khách hàng phía trên để bắt đầu đổi trả.
            </div>
          )}
        </div>
      </div>

      {/* Cột phải: Tổng kết tài chính & Xác nhận */}
      <div className="returns-sidebar-summary">
        <div className="returns-card">
          <div className="returns-card-header">
            <h3>Tổng kết đổi &amp; trả</h3>
          </div>

          <div className="space-y-1">
            <div className="returns-financial-row">
              <span>Tiền hàng trả (A)</span>
              <strong className="text-rose-600">−{money(totalRefund)}</strong>
            </div>

            {isExchange && (
              <div className="returns-financial-row">
                <span>Tiền hàng đổi mới (B)</span>
                <strong className="text-emerald-700">+{money(totalExchange)}</strong>
              </div>
            )}
          </div>

          {/* Delta card */}
          {isExchange ? (
            <div
              className={`returns-delta-card ${
                delta > 0 ? "positive" : delta < 0 ? "negative" : "neutral"
              }`}
            >
              <span>Cân đối thanh toán</span>
              <strong>
                {delta > 0
                  ? `Khách trả thêm: +${money(delta)}`
                  : delta < 0
                    ? `Hoàn lại khách: ${money(Math.abs(delta))}`
                    : "Đổi ngang giá trị (0 đ)"}
              </strong>
            </div>
          ) : (
            <div className="returns-delta-card negative">
              <span>Tổng số tiền hoàn lại khách</span>
              <strong>{money(totalRefund)}</strong>
            </div>
          )}

          <div className="mb-4 mt-3">
            <label className="block text-[13px] font-medium text-slate-700 mb-1.5">
              Hình thức hoàn tiền / thanh toán
            </label>
            <select
              value={refundMethod}
              onChange={(e) => setRefundMethod(e.target.value as any)}
              className="w-full p-2.5 bg-white border border-[#d0d5dd] rounded-lg text-[13.5px] outline-none focus:border-[#0f4c3a]"
            >
              <option value="CASH">Tiền mặt tại quầy (CASH)</option>
              <option value="BANK_TRANSFER">Chuyển khoản ngân hàng (BANK_TRANSFER)</option>
            </select>
            <p className="text-[12px] text-slate-500 mt-1">
              {refundMethod === "CASH"
                ? "Ghi nhận xuất tiền mặt từ ca thu ngân hiện tại."
                : "Hoàn tiền hoặc nhận tiền qua tài khoản ngân hàng."}
            </p>
          </div>

          <ErrorBox error={submitAction.error} />

          {successMsg && (
            <div className="p-3 mb-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] flex items-start gap-2">
              <CheckCircle2 size={16} className="text-emerald-600 mt-0.5 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="button"
            className="returns-action-btn"
            disabled={submitAction.busy || !lookupData || (returnItems.filter((i) => i.returnQty > 0).length === 0)}
            onClick={handleSubmit}
          >
            {submitAction.busy ? (
              "Đang xử lý…"
            ) : (
              <>
                <CheckCircle2 size={17} />
                Xác nhận Đổi / Trả hàng
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// TAB 2: XUẤT TRẢ NHÀ CUNG CẤP
// ==========================================
function VendorReturnsTab({ isOwner }: { isOwner: boolean }) {
  const suppliersResult = useLoad(returnsApi.getSuppliers, []);
  const [selectedSupplierId, setSelectedSupplierId] = useState("");
  const [receiptCode, setReceiptCode] = useState("");
  const [searchVariant, setSearchVariant] = useState("");
  const [items, setItems] = useState<
    Array<{
      variant: SaleVariant;
      returnQty: number;
      returnUnitPrice: number;
      source: "SELLABLE" | "DAMAGED_STOCK";
    }>
  >([]);

  const [successMsg, setSuccessMsg] = useState("");
  const submitAction = useAction();

  const selectedSupplier = suppliersResult.data?.find((s) => s.id === selectedSupplierId);

  const totalReturnValue = items.reduce(
    (sum, i) => sum + i.returnQty * i.returnUnitPrice,
    0,
  );

  const handleAddVariant = async () => {
    if (!searchVariant.trim()) return;
    const res = await salesApi.variants(searchVariant.trim());
    if (res.items.length > 0) {
      const v = res.items[0];
      if (!items.some((i) => i.variant.id === v.id)) {
        setItems([
          ...items,
          {
            variant: v,
            returnQty: 1,
            returnUnitPrice: Number(v.basePrice) * 0.7,
            source: "SELLABLE",
          },
        ]);
      }
      setSearchVariant("");
    }
  };

  const handleSubmit = async () => {
    if (!selectedSupplierId) {
      submitAction.setError("Vui lòng chọn nhà cung cấp.");
      return;
    }
    if (items.length === 0 || items.some((i) => i.returnQty <= 0)) {
      submitAction.setError("Vui lòng thêm sản phẩm và nhập số lượng trả lớn hơn 0.");
      return;
    }

    await submitAction.run(async () => {
      const res = await returnsApi.createVendorReturn({
        supplierId: selectedSupplierId,
        items: items.map((i) => ({
          variantId: i.variant.id,
          returnQty: i.returnQty,
          returnUnitPrice: i.returnUnitPrice,
          source: i.source,
        })),
      });

      setSuccessMsg(`Xuất trả NCC thành công! Mã phiếu: ${res.returnCode}`);
      setItems([]);
      setSelectedSupplierId("");
      setReceiptCode("");
    });
  };

  return (
    <div className="returns-layout">
      {/* Cột trái */}
      <div className="space-y-5">
        <div className="returns-card">
          <div className="returns-card-header">
            <h3>
              <Building2 size={18} className="text-[#0f4c3a]" />
              Phiếu xuất trả hàng Nhà cung cấp
            </h3>
            {!isOwner && (
              <span className="returns-pill warning">
                <Lock size={12} />
                Chỉ Chủ cửa hàng (OWNER) có quyền
              </span>
            )}
          </div>

          {!isOwner && (
            <div className="p-3 mb-4 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[13px] flex items-center gap-2">
              <Lock size={15} className="text-amber-700 shrink-0" />
              <span>Tài khoản hiện tại là Nhân viên (STAFF). Nghiệp vụ xuất trả và cấn trừ công nợ NCC yêu cầu quyền Chủ cửa hàng.</span>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
            <div>
              <label className="block text-[13px] font-medium text-slate-700 mb-1.5">
                Nhà cung cấp tiếp nhận (*)
              </label>
              <select
                disabled={!isOwner}
                value={selectedSupplierId}
                onChange={(e) => setSelectedSupplierId(e.target.value)}
                className="w-full p-2.5 bg-white border border-[#d0d5dd] rounded-lg text-[13.5px] outline-none focus:border-[#0f4c3a]"
              >
                <option value="">-- Chọn Nhà cung cấp --</option>
                {suppliersResult.data?.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.phone})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[13px] font-medium text-slate-700 mb-1.5">
                Mã phiếu nhập gốc (Tùy chọn)
              </label>
              <input
                type="text"
                disabled={!isOwner}
                placeholder="Nhập mã phiếu nhập (REC-...)"
                value={receiptCode}
                onChange={(e) => setReceiptCode(e.target.value)}
                className="w-full p-2.5 bg-white border border-[#d0d5dd] rounded-lg text-[13.5px] outline-none focus:border-[#0f4c3a]"
              />
            </div>
          </div>

          {selectedSupplier && (
            <div className="returns-order-banner">
              <div className="returns-meta-item">
                <small>Điện thoại</small>
                <strong>{selectedSupplier.phone}</strong>
              </div>
              <div className="returns-meta-item">
                <small>Người liên hệ</small>
                <strong>{selectedSupplier.contactPerson || "—"}</strong>
              </div>
              <div className="returns-meta-item">
                <small>Công nợ hiện tại</small>
                <strong className="text-amber-700">{money(selectedSupplier.debtAmount)}</strong>
              </div>
              <div className="returns-meta-item">
                <small>Mã nhà cung cấp</small>
                <strong className="font-mono text-slate-700">{selectedSupplier.id.slice(0, 8)}</strong>
              </div>
            </div>
          )}

          <div className="mb-3 flex items-center justify-between">
            <h4 className="text-[14px] font-semibold text-slate-900">
              Chọn mặt hàng xuất trả
            </h4>
          </div>

          <div className="returns-search-wrapper mb-4">
            <div className="returns-input-group">
              <Search size={17} />
              <input
                type="text"
                disabled={!isOwner}
                placeholder="Tìm sản phẩm theo tên hoặc SKU để xuất trả..."
                value={searchVariant}
                onChange={(e) => setSearchVariant(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") {
                    e.preventDefault();
                    void handleAddVariant();
                  }
                }}
              />
            </div>
            <button
              type="button"
              className="returns-btn-search"
              disabled={!isOwner || !searchVariant.trim()}
              onClick={handleAddVariant}
            >
              <Plus size={15} /> Thêm SKU
            </button>
          </div>

          {items.length > 0 ? (
            <div className="returns-table-wrapper">
              <table className="returns-table">
                <thead>
                  <tr>
                    <th>Sản phẩm</th>
                    <th>Nguồn tồn kho</th>
                    <th>SL xuất trả</th>
                    <th>Đơn giá trả (đ)</th>
                    <th>Thành tiền</th>
                    <th>Xóa</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item, idx) => (
                    <tr key={item.variant.id}>
                      <td>
                        <strong className="text-slate-900">{item.variant.productName}</strong>
                        <div className="text-[11.5px] text-slate-500 font-mono mt-0.5">
                          {item.variant.sku} · Tồn bán: {item.variant.onHand}
                        </div>
                      </td>
                      <td>
                        <select
                          disabled={!isOwner}
                          value={item.source}
                          onChange={(e) => {
                            const next = [...items];
                            next[idx].source = e.target.value as any;
                            setItems(next);
                          }}
                          className="returns-condition-select"
                        >
                          <option value="SELLABLE">🟢 Tồn bán được</option>
                          <option value="DAMAGED_STOCK">🟠 Hàng hỏng cách ly</option>
                        </select>
                      </td>
                      <td>
                        <div className="returns-qty-control">
                          <button
                            type="button"
                            disabled={!isOwner || item.returnQty <= 1}
                            onClick={() => {
                              const next = [...items];
                              next[idx].returnQty = Math.max(1, item.returnQty - 1);
                              setItems(next);
                            }}
                          >
                            <Minus size={13} />
                          </button>
                          <input
                            type="number"
                            min="1"
                            disabled={!isOwner}
                            value={item.returnQty}
                            onChange={(e) => {
                              const val = Math.max(1, Number(e.target.value) || 1);
                              const next = [...items];
                              next[idx].returnQty = val;
                              setItems(next);
                            }}
                          />
                          <button
                            type="button"
                            disabled={!isOwner}
                            onClick={() => {
                              const next = [...items];
                              next[idx].returnQty = item.returnQty + 1;
                              setItems(next);
                            }}
                          >
                            <Plus size={13} />
                          </button>
                        </div>
                      </td>
                      <td>
                        <input
                          type="number"
                          min="0"
                          disabled={!isOwner}
                          value={item.returnUnitPrice}
                          onChange={(e) => {
                            const val = Math.max(0, Number(e.target.value) || 0);
                            const next = [...items];
                            next[idx].returnUnitPrice = val;
                            setItems(next);
                          }}
                          className="w-28 p-1.5 border border-[#d0d5dd] rounded text-right font-mono text-[13px]"
                        />
                      </td>
                      <td>
                        <strong className="text-slate-900 font-mono">
                          {money(item.returnQty * item.returnUnitPrice)}
                        </strong>
                      </td>
                      <td>
                        <button
                          type="button"
                          disabled={!isOwner}
                          className="text-slate-400 hover:text-rose-600 transition-colors p-1"
                          onClick={() => setItems(items.filter((_, i) => i !== idx))}
                        >
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="py-8 text-center text-sm text-slate-500 bg-slate-50 rounded-lg border border-dashed border-slate-200">
              Chưa có sản phẩm nào được chọn. Nhập SKU vào ô trên để thêm hàng xuất trả.
            </div>
          )}
        </div>
      </div>

      {/* Cột phải */}
      <div className="returns-sidebar-summary">
        <div className="returns-card">
          <div className="returns-card-header">
            <h3>Tổng kết xuất trả NCC</h3>
          </div>

          <div className="space-y-1 mb-4">
            <div className="returns-financial-row">
              <span>Số lượng SKU xuất trả</span>
              <strong>{items.length} SKU</strong>
            </div>
            <div className="returns-financial-row">
              <span>Tổng số lượng sản phẩm</span>
              <strong>{items.reduce((s, i) => s + i.returnQty, 0)} cái</strong>
            </div>
          </div>

          <div className="returns-delta-card negative">
            <span>Tổng giá trị hàng xuất trả</span>
            <strong>{money(totalReturnValue)}</strong>
          </div>

          {selectedSupplier && (
            <div className="p-3.5 mb-4 rounded-lg bg-slate-50 border border-slate-200 text-[13px] space-y-1.5">
              <div className="flex justify-between">
                <span className="text-slate-500">Công nợ hiện tại:</span>
                <strong>{money(selectedSupplier.debtAmount)}</strong>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1.5 font-semibold text-emerald-800">
                <span>Công nợ sau cấn trừ:</span>
                <span>{money(Math.max(0, selectedSupplier.debtAmount - totalReturnValue))}</span>
              </div>
            </div>
          )}

          <ErrorBox error={submitAction.error} />

          {successMsg && (
            <div className="p-3 mb-4 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-[13px] flex items-start gap-2">
              <CheckCircle2 size={16} className="text-emerald-600 mt-0.5 shrink-0" />
              <span>{successMsg}</span>
            </div>
          )}

          <button
            type="button"
            className="returns-action-btn"
            disabled={!isOwner || submitAction.busy || items.length === 0}
            onClick={handleSubmit}
          >
            {submitAction.busy ? (
              "Đang xử lý…"
            ) : (
              <>
                <CheckCircle2 size={17} />
                Xác nhận Xuất trả NCC
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

// ==========================================
// TAB 3: LỊCH SỬ PHIẾU TRẢ
// ==========================================
function ReturnsHistoryTab({ isStaff }: { isStaff: boolean }) {
  const [subTab, setSubTab] = useState<"customer" | "vendor">("customer");
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");

  const customerReturns = useLoad(
    () => returnsApi.listCustomerReturns({ page, search, pageSize: 20 }),
    [subTab, page, search],
  );

  const vendorReturns = useLoad(
    () => returnsApi.listVendorReturns({ page, search, pageSize: 20 }),
    [subTab, page, search],
  );

  const customerList: any[] =
    (customerReturns.data as any)?.items ||
    (customerReturns.data as any)?.data ||
    [];
  const vendorList: any[] =
    (vendorReturns.data as any)?.items ||
    (vendorReturns.data as any)?.data ||
    [];

  return (
    <div className="returns-card">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
        {/* Sub-tab pills */}
        <div className="returns-nav-tabs mb-0">
          <button
            type="button"
            className={`returns-nav-tab ${subTab === "customer" ? "active" : ""}`}
            onClick={() => {
              setSubTab("customer");
              setPage(1);
            }}
          >
            <RotateCcw size={15} />
            Phiếu Khách trả
          </button>
          <button
            type="button"
            className={`returns-nav-tab ${subTab === "vendor" ? "active" : ""}`}
            onClick={() => {
              setSubTab("vendor");
              setPage(1);
            }}
          >
            <Building2 size={15} />
            Phiếu Trả Nhà cung cấp
          </button>
        </div>

        <div className="returns-search-wrapper mb-0 sm:w-72">
          <div className="returns-input-group">
            <Search size={16} />
            <input
              type="text"
              placeholder="Tìm mã phiếu, khách, NCC..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
          </div>
        </div>
      </div>

      {subTab === "customer" ? (
        customerReturns.loading ? (
          <Empty>Đang tải danh sách phiếu trả của khách…</Empty>
        ) : (
          <>
            <div className="returns-table-wrapper">
              <table className="returns-table">
                <thead>
                  <tr>
                    <th>Mã phiếu trả</th>
                    <th>Hóa đơn gốc</th>
                    <th>Khách hàng</th>
                    <th>Ngày tạo</th>
                    <th>Hình thức hoàn</th>
                    <th>Tổng tiền hoàn</th>
                    <th>Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {customerList.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <strong className="text-slate-900 font-mono">{r.returnCode}</strong>
                      </td>
                      <td>
                        {r.originalOrder ? (
                          <span className="font-mono text-slate-700">{r.originalOrder.orderCode}</span>
                        ) : (
                          <span className="text-slate-400">Không hóa đơn</span>
                        )}
                      </td>
                      <td>{r.originalOrder?.customer?.name || "Khách lẻ"}</td>
                      <td>{date(r.createdAt)}</td>
                      <td>
                        {r.refundMethod === "CASH"
                          ? "Tiền mặt"
                          : r.refundMethod === "BANK_TRANSFER"
                            ? "Chuyển khoản"
                            : "Cấn trừ đổi hàng"}
                      </td>
                      <td>
                        <strong className="text-rose-700 font-mono">
                          {money(r.totalRefundAmount)}
                        </strong>
                      </td>
                      <td>
                        <span className="returns-pill success">{r.status}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {customerReturns.data && customerList.length === 0 && (
              <Empty>Chưa có phiếu trả hàng của khách nào.</Empty>
            )}
            {customerReturns.data?.pagination && (
              <Pager data={customerReturns.data} page={page} setPage={setPage} />
            )}
          </>
        )
      ) : vendorReturns.loading ? (
        <Empty>Đang tải danh sách phiếu xuất trả NCC…</Empty>
      ) : (
        <>
          <div className="returns-table-wrapper">
            <table className="returns-table">
              <thead>
                <tr>
                  <th>Mã phiếu xuất</th>
                  <th>Nhà cung cấp</th>
                  <th>Người tạo</th>
                  <th>Ngày tạo</th>
                  {!isStaff && <th>Tổng giá trị trả</th>}
                  <th>Trạng thái</th>
                </tr>
              </thead>
              <tbody>
                {vendorList.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong className="text-slate-900 font-mono">{r.returnCode}</strong>
                    </td>
                    <td>{r.supplier?.name}</td>
                    <td>{r.createdByUser?.fullName || r.createdByUser?.email}</td>
                    <td>{date(r.createdAt)}</td>
                    {!isStaff && (
                      <td>
                        <strong className="text-[#0f4c3a] font-mono">
                          {money(r.totalReturnValue ?? 0)}
                        </strong>
                      </td>
                    )}
                    <td>
                      <span className="returns-pill success">{r.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {vendorReturns.data && vendorList.length === 0 && (
            <Empty>Chưa có phiếu xuất trả hàng NCC nào.</Empty>
          )}
          {vendorReturns.data?.pagination && (
            <Pager data={vendorReturns.data} page={page} setPage={setPage} />
          )}
        </>
      )}
    </div>
  );
}
