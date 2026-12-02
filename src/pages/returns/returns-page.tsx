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

      <div className="returns-workspace">
        <header className="returns-header">
          <h1>Đổi trả hàng</h1>
          <p>Xử lý đổi trả hàng cho khách lẻ tại quầy và xuất trả hàng lỗi cho nhà cung cấp.</p>
        </header>

        {/* Segmented Navigation */}
        <div className="returns-nav-segment">
          <button
            type="button"
            className={`returns-nav-item ${activeTab === "customer" ? "active" : ""}`}
            onClick={() => setActiveTab("customer")}
          >
            <RotateCcw size={15} />
            <span>Khách đổi &amp; trả tại quầy</span>
          </button>
          <button
            type="button"
            className={`returns-nav-item ${activeTab === "vendor" ? "active" : ""}`}
            onClick={() => setActiveTab("vendor")}
          >
            <Building2 size={15} />
            <span>Xuất trả nhà cung cấp</span>
          </button>
          <button
            type="button"
            className={`returns-nav-item ${activeTab === "history" ? "active" : ""}`}
            onClick={() => setActiveTab("history")}
          >
            <ReceiptText size={15} />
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
// TAB 1: KHÁCH ĐỔI & TRẢ TẠI QUẦY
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
    <div className="returns-workbench">
      {/* Cột trái: Tra cứu & Thao tác hàng */}
      <div>
        <section className="returns-section">
          <div className="returns-section-header">
            <h2>
              <Search size={17} className="text-[#0f4c3a]" />
              Tra cứu hóa đơn gốc
            </h2>
            {shiftResult.data ? (
              <span className="returns-badge open">
                ● Ca thu ngân đang mở
              </span>
            ) : (
              <span className="returns-badge warn">
                <AlertTriangle size={13} />
                Chưa mở ca thu ngân
              </span>
            )}
          </div>

          <form className="returns-search-dock" onSubmit={handleLookup}>
            <div className="returns-search-input-group">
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
              className="returns-search-btn"
              disabled={lookupAction.busy || !searchOrderCode.trim()}
            >
              {lookupAction.busy ? "Đang tra cứu…" : "Tra cứu đơn"}
            </button>
          </form>

          <ErrorBox error={lookupAction.error} />

          {lookupData ? (
            <>
              {/* Order Overview Banner */}
              <div className="returns-order-overview">
                <div>
                  <div className="returns-order-stat-title">Mã hóa đơn</div>
                  <div className="returns-order-stat-value font-mono">{lookupData.order.orderCode}</div>
                </div>
                <div>
                  <div className="returns-order-stat-title">Khách hàng</div>
                  <div className="returns-order-stat-value truncate">{lookupData.order.customer?.name || "Khách lẻ tại quầy"}</div>
                </div>
                <div>
                  <div className="returns-order-stat-title">Ngày mua</div>
                  <div className="returns-order-stat-value">{date(lookupData.order.createdAt)}</div>
                </div>
                <div>
                  <div className="returns-order-stat-title">Tổng thanh toán</div>
                  <div className="returns-order-stat-value text-[#0f4c3a]">{money(lookupData.order.totalNetAmount)}</div>
                </div>
              </div>

              <div className="mb-2 flex items-center justify-between">
                <h3 className="text-[14px] font-semibold text-slate-900 m-0">
                  Sản phẩm khách muốn trả ({returnItems.length})
                </h3>
                <span className="text-[12px] text-slate-500">
                  Nhập số lượng và xác định tình trạng sản phẩm
                </span>
              </div>

              <div className="returns-data-table-container">
                <table className="returns-data-table">
                  <thead>
                    <tr>
                      <th>Sản phẩm / SKU</th>
                      <th>Đã mua</th>
                      <th>Đã trả</th>
                      <th>Được trả</th>
                      <th>Đơn giá hoàn</th>
                      <th>Số lượng trả</th>
                      <th>Tình trạng hàng nhận</th>
                    </tr>
                  </thead>
                  <tbody>
                    {returnItems.map((item, index) => (
                      <tr key={item.orderItemId}>
                        <td>
                          <div className="font-semibold text-slate-900">{item.name}</div>
                          <div className="text-[11.5px] text-slate-500 flex items-center gap-1.5 mt-0.5">
                            <span className="font-mono">{item.sku}</span>
                            {item.lotId && (
                              <span className="returns-badge warn py-0 px-1 text-[11px]">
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
                          <div className="returns-stepper">
                            <button
                              type="button"
                              className="returns-stepper-btn"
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
                              className="returns-stepper-input"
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
                              className="returns-stepper-btn"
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
                            className="returns-select"
                            value={item.itemCondition}
                            onChange={(e) => {
                              const next = [...returnItems];
                              next[index].itemCondition = e.target.value as any;
                              setReturnItems(next);
                            }}
                          >
                            <option value="RESTOCKABLE">🟢 Nhập lại kho bán</option>
                            <option value="DAMAGED_QUARANTINE">🟠 Cách ly hàng lỗi</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Toggle đổi hàng */}
              <div
                className="returns-exchange-toggle"
                onClick={() => setIsExchange(!isExchange)}
              >
                <label className="returns-exchange-toggle-label" onClick={(e) => e.stopPropagation()}>
                  <input
                    type="checkbox"
                    className="w-4 h-4 rounded text-[#0f4c3a] focus:ring-[#0f4c3a]"
                    checked={isExchange}
                    onChange={(e) => setIsExchange(e.target.checked)}
                  />
                  <ArrowLeftRight size={16} className="text-[#0f4c3a]" />
                  <span>Khách đổi sang sản phẩm khác ngay tại quầy</span>
                </label>
                <span className="text-[12px] font-medium text-slate-500">
                  {isExchange ? "Đang mở trạm chọn hàng đổi" : "Nhấn để kích hoạt"}
                </span>
              </div>

              {/* Khung đổi hàng */}
              {isExchange && (
                <div className="returns-exchange-drawer">
                  <h3 className="text-[14px] font-semibold text-slate-900 m-0 mb-3">
                    Chọn sản phẩm đổi mới cho khách
                  </h3>

                  <div className="returns-search-dock mb-3">
                    <div className="returns-search-input-group">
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
                      className="returns-search-btn"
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
                      <Plus size={15} /> Thêm món đổi
                    </button>
                  </div>

                  {exchangeItems.length > 0 ? (
                    <div className="returns-data-table-container mb-0">
                      <table className="returns-data-table">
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
                                <div className="font-semibold text-slate-900">{item.variant.productName}</div>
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
                                <div className="returns-stepper">
                                  <button
                                    type="button"
                                    className="returns-stepper-btn"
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
                                    className="returns-stepper-input"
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
                                    className="returns-stepper-btn"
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
              Nhập mã hóa đơn gốc hoặc số điện thoại khách hàng phía trên để bắt đầu đối soát đổi trả.
            </div>
          )}
        </section>
      </div>

      {/* Cột phải: Sticky Panel Cân đối thanh toán */}
      <aside className="returns-settlement-panel">
        <h3 className="returns-settlement-header">Tổng kết đổi trả</h3>

        <div className="space-y-1 mb-4">
          <div className="returns-settlement-row">
            <span>Tiền hàng trả (A)</span>
            <strong className="text-rose-600">−{money(totalRefund)}</strong>
          </div>

          {isExchange && (
            <div className="returns-settlement-row">
              <span>Tiền hàng đổi mới (B)</span>
              <strong className="text-emerald-700">+{money(totalExchange)}</strong>
            </div>
          )}
        </div>

        {/* Delta Card */}
        {isExchange ? (
          <div
            className={`returns-delta-box ${
              delta > 0 ? "due-store" : delta < 0 ? "due-customer" : "even"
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
          <div className="returns-delta-box due-customer">
            <span>Tổng số tiền hoàn lại khách</span>
            <strong>{money(totalRefund)}</strong>
          </div>
        )}

        <div className="mb-4">
          <label className="block text-[13px] font-medium text-slate-700 mb-1.5">
            Hình thức hoàn tiền / thanh toán
          </label>
          <select
            value={refundMethod}
            onChange={(e) => setRefundMethod(e.target.value as any)}
            className="returns-select w-full p-2.5 text-[13.5px]"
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
          className="returns-submit-btn"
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
      </aside>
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
    <div className="returns-workbench">
      <div>
        <section className="returns-section">
          <div className="returns-section-header">
            <h2>
              <Building2 size={17} className="text-[#0f4c3a]" />
              Phiếu xuất trả hàng Nhà cung cấp
            </h2>
            {!isOwner && (
              <span className="returns-badge warn">
                <Lock size={12} />
                Chỉ Chủ cửa hàng có quyền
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
                className="returns-select w-full p-2.5 text-[13.5px]"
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
            <div className="returns-order-overview">
              <div>
                <div className="returns-order-stat-title">Điện thoại</div>
                <div className="returns-order-stat-value">{selectedSupplier.phone}</div>
              </div>
              <div>
                <div className="returns-order-stat-title">Người liên hệ</div>
                <div className="returns-order-stat-value">{selectedSupplier.contactPerson || "—"}</div>
              </div>
              <div>
                <div className="returns-order-stat-title">Công nợ hiện tại</div>
                <div className="returns-order-stat-value text-amber-700">{money(selectedSupplier.debtAmount)}</div>
              </div>
              <div>
                <div className="returns-order-stat-title">Mã đối tác</div>
                <div className="returns-order-stat-value font-mono text-slate-600">{selectedSupplier.id.slice(0, 8)}</div>
              </div>
            </div>
          )}

          <div className="mb-2">
            <h3 className="text-[14px] font-semibold text-slate-900 m-0">
              Chọn mặt hàng xuất trả
            </h3>
          </div>

          <div className="returns-search-dock mb-4">
            <div className="returns-search-input-group">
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
              className="returns-search-btn"
              disabled={!isOwner || !searchVariant.trim()}
              onClick={handleAddVariant}
            >
              <Plus size={15} /> Thêm SKU
            </button>
          </div>

          {items.length > 0 ? (
            <div className="returns-data-table-container">
              <table className="returns-data-table">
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
                        <div className="font-semibold text-slate-900">{item.variant.productName}</div>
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
                          className="returns-select"
                        >
                          <option value="SELLABLE">🟢 Tồn bán được</option>
                          <option value="DAMAGED_STOCK">🟠 Hàng hỏng cách ly</option>
                        </select>
                      </td>
                      <td>
                        <div className="returns-stepper">
                          <button
                            type="button"
                            className="returns-stepper-btn"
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
                            className="returns-stepper-input"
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
                            className="returns-stepper-btn"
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
        </section>
      </div>

      {/* Cột phải */}
      <aside className="returns-settlement-panel">
        <h3 className="returns-settlement-header">Tổng kết xuất trả NCC</h3>

        <div className="space-y-1 mb-4">
          <div className="returns-settlement-row">
            <span>Số SKU xuất trả</span>
            <strong>{items.length} SKU</strong>
          </div>
          <div className="returns-settlement-row">
            <span>Tổng số lượng xuất</span>
            <strong>{items.reduce((s, i) => s + i.returnQty, 0)} sản phẩm</strong>
          </div>
        </div>

        <div className="returns-delta-box due-customer">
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
          className="returns-submit-btn"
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
      </aside>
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
    <section className="returns-section">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
        {/* Sub-tab pills */}
        <div className="returns-nav-segment mb-0">
          <button
            type="button"
            className={`returns-nav-item ${subTab === "customer" ? "active" : ""}`}
            onClick={() => {
              setSubTab("customer");
              setPage(1);
            }}
          >
            <RotateCcw size={14} />
            Phiếu Khách trả
          </button>
          <button
            type="button"
            className={`returns-nav-item ${subTab === "vendor" ? "active" : ""}`}
            onClick={() => {
              setSubTab("vendor");
              setPage(1);
            }}
          >
            <Building2 size={14} />
            Phiếu Trả Nhà cung cấp
          </button>
        </div>

        <div className="returns-search-dock mb-0 sm:w-72">
          <div className="returns-search-input-group">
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
            <div className="returns-data-table-container">
              <table className="returns-data-table">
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
                        <span className="returns-badge open">{r.status}</span>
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
          <div className="returns-data-table-container">
            <table className="returns-data-table">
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
                      <span className="returns-badge open">{r.status}</span>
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
    </section>
  );
}
