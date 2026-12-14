import {
  AlertCircle,
  ArrowRight,
  Boxes,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Flame,
  Percent,
  Play,
  Receipt,
  ShoppingCart,
  Sparkles,
  Truck,
  Wallet,
} from "lucide-react";
import { Link } from "react-router-dom";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import type { StaffDashboardData } from "@/types/dashboard";

interface StaffDashboardViewProps {
  data: StaffDashboardData | null;
  loading: boolean;
  error: string | null;
  onRefresh: () => void;
}

function formatVND(value: number): string {
  return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(value);
}

export function StaffDashboardView({ data, loading, error, onRefresh }: StaffDashboardViewProps) {
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[360px] gap-3">
        <Spinner className="w-8 h-8 text-[var(--erp-primary)]" />
        <p className="text-slate-500 text-sm">Đang tải không gian vận hành nhân viên...</p>
      </div>
    );
  }

  if (error) {
    return (
      <Alert variant="destructive" className="my-6">
        <span>{error}</span>
        <button
          type="button"
          onClick={onRefresh}
          className="ml-3 underline font-semibold text-sm hover:text-red-950"
        >
          Thử lại
        </button>
      </Alert>
    );
  }

  const shift = data?.shift;
  const personal = data?.personalStats;
  const tasks = data?.operationalTasks;
  const alerts = data?.counterAlerts;
  const promotions = data?.activePromotions ?? [];

  return (
    <div className="space-y-6">
      {/* 1. Trạng thái ca làm việc hiện tại */}
      {shift?.isOpen ? (
        <div className="bg-gradient-to-r from-emerald-50 to-teal-50/50 border border-emerald-200/80 rounded-2xl p-5 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <Receipt size={20} />
            </span>
            <div>
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-800">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-600" />
                  Ca trực đang mở
                </span>
                {shift.isMyShift && (
                  <span className="text-xs text-emerald-700 font-medium bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                    Bạn đang trong ca
                  </span>
                )}
              </div>
              <p className="text-slate-700 text-sm mt-1">
                Thu ngân phụ trách: <strong className="font-semibold text-slate-900">{shift.cashierName || "Nhân viên"}</strong> · Tiền đầu ca:{" "}
                <strong className="font-semibold text-emerald-900">{formatVND(shift.openingCash)}</strong>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 w-full md:w-auto">
            <Button asChild className="bg-[var(--erp-primary)] hover:bg-[var(--erp-primary-hover)] text-white flex-1 md:flex-initial shadow-xs">
              <Link to="/sales">
                <ShoppingCart size={16} className="mr-1.5" /> Bán hàng POS
              </Link>
            </Button>
            <Button asChild variant="outline" className="border-slate-300 flex-1 md:flex-initial">
              <Link to="/app/cash-shifts">
                <Wallet size={16} className="mr-1.5" /> Quản lý ca
              </Link>
            </Button>
          </div>
        </div>
      ) : (
        <div className="bg-amber-50/90 border border-amber-200 rounded-2xl p-5 shadow-xs flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
          <div className="flex items-start gap-3.5">
            <span className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
              <AlertCircle size={20} />
            </span>
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-100 text-amber-800">
                Chưa mở ca thu ngân
              </span>
              <p className="text-slate-700 text-sm mt-1">
                Cần mở ca làm việc và nhập số tiền mặt đầu ca trước khi bắt đầu tạo hóa đơn thanh toán tại quầy.
              </p>
            </div>
          </div>
          <Button asChild className="bg-amber-700 hover:bg-amber-800 text-white shrink-0 shadow-xs">
            <Link to="/app/cash-shifts">
              <Play size={16} className="mr-1.5" /> Mở ca làm việc ngay
            </Link>
          </Button>
        </div>
      )}

      {/* 2. Dải chỉ số hoạt động cá nhân trong ca / hôm nay */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="border-slate-200 shadow-xs">
          <CardContent className="pt-5 pb-4">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold tracking-wider">
              <span>ĐƠN BÁN HÔM NAY CỦA BẠN</span>
              <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <CheckCircle2 size={16} />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <strong className="text-2xl font-bold text-slate-900">{personal?.myOrdersCount ?? 0}</strong>
              <span className="text-xs text-slate-500">đơn hoàn tất</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">Ghi nhận bởi tài khoản của bạn</p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-xs">
          <CardContent className="pt-5 pb-4">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold tracking-wider">
              <span>SẢN PHẨM ĐÃ XUẤT QUẦY</span>
              <span className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                <Boxes size={16} />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <strong className="text-2xl font-bold text-slate-900">{personal?.myUnitsSold ?? 0}</strong>
              <span className="text-xs text-slate-500">sản phẩm</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">Tổng sản phẩm xuất bán hôm nay</p>
          </CardContent>
        </Card>

        <Card className="border-slate-200 shadow-xs">
          <CardContent className="pt-5 pb-4">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold tracking-wider">
              <span>TIÊU CHUẨN THAO TÁC</span>
              <span className="w-8 h-8 rounded-lg bg-teal-50 text-[var(--erp-primary)] flex items-center justify-center">
                <Clock size={16} />
              </span>
            </div>
            <div className="mt-3 flex items-baseline gap-2">
              <strong className="text-2xl font-bold text-[var(--erp-primary)]">P95 ≤ 2s</strong>
              <span className="text-xs text-slate-500">thao tác mượt mà</span>
            </div>
            <p className="mt-2 text-xs text-slate-500">Xuất hóa đơn &amp; quét barcode 3 giây</p>
          </CardContent>
        </Card>
      </div>

      {/* 3. Lối tắt tác vụ tác nghiệp hàng ngày */}
      <div>
        <h2 className="text-base font-semibold text-slate-800 mb-3 flex items-center gap-2">
          <CalendarCheck size={18} className="text-[var(--erp-primary)]" />
          Tác vụ vận hành trong ngày
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <Link
            to="/sales"
            className="group block p-4 rounded-xl border border-slate-200 bg-white hover:border-[var(--erp-primary)] hover:shadow-sm transition-all"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center group-hover:scale-105 transition-transform">
                <ShoppingCart size={18} />
              </span>
              <ArrowRight size={15} className="text-slate-400 group-hover:text-[var(--erp-primary)] group-hover:translate-x-0.5 transition-all" />
            </div>
            <strong className="text-sm font-semibold text-slate-900 block group-hover:text-[var(--erp-primary)]">
              POS Bán hàng &amp; Thu ngân
            </strong>
            <p className="text-xs text-slate-500 mt-1 line-clamp-2">
              Quét mã vạch, tự động áp mã giảm giá và tạo đơn thanh toán tại quầy.
            </p>
          </Link>

          <Link
            to="/purchases"
            className="group block p-4 rounded-xl border border-slate-200 bg-white hover:border-amber-500 hover:shadow-sm transition-all relative"
          >
            {(tasks?.incomingPOs.length ?? 0) > 0 && (
              <span className="absolute top-3 right-3 px-2 py-0.5 rounded-full text-[12px] font-bold bg-amber-100 text-amber-800">
                {tasks?.incomingPOs.length} đơn chờ
              </span>
            )}
            <div className="flex items-center justify-between mb-3">
              <span className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center group-hover:scale-105 transition-transform">
                <Truck size={18} />
              </span>
              {(tasks?.incomingPOs.length ?? 0) === 0 && (
                <ArrowRight size={15} className="text-slate-400 group-hover:text-amber-700 group-hover:translate-x-0.5 transition-all" />
              )}
            </div>
            <strong className="text-sm font-semibold text-slate-900 block group-hover:text-amber-800">
              Nhận hàng từ NCC (PO)
            </strong>
            <p className="text-xs text-slate-500 mt-1 line-clamp-2">
              Kiểm đếm hàng thực tế, đối soát số lượng và gán lô date vào hệ thống.
            </p>
          </Link>

          <Link
            to="/inventory"
            className="group block p-4 rounded-xl border border-slate-200 bg-white hover:border-blue-500 hover:shadow-sm transition-all relative"
          >
            {(tasks?.activeAudits.length ?? 0) > 0 && (
              <span className="absolute top-3 right-3 px-2 py-0.5 rounded-full text-[12px] font-bold bg-blue-100 text-blue-800">
                {tasks?.activeAudits.length} đợt đếm
              </span>
            )}
            <div className="flex items-center justify-between mb-3">
              <span className="w-9 h-9 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center group-hover:scale-105 transition-transform">
                <Boxes size={18} />
              </span>
              {(tasks?.activeAudits.length ?? 0) === 0 && (
                <ArrowRight size={15} className="text-slate-400 group-hover:text-blue-700 group-hover:translate-x-0.5 transition-all" />
              )}
            </div>
            <strong className="text-sm font-semibold text-slate-900 block group-hover:text-blue-800">
              Kiểm kho &amp; Tra cứu tồn
            </strong>
            <p className="text-xs text-slate-500 mt-1 line-clamp-2">
              Thực hiện đếm hàng mù (Blind count) và tra cứu số lượng tồn khả dụng.
            </p>
          </Link>

          <Link
            to="/app/cash-shifts"
            className="group block p-4 rounded-xl border border-slate-200 bg-white hover:border-teal-500 hover:shadow-sm transition-all"
          >
            <div className="flex items-center justify-between mb-3">
              <span className="w-9 h-9 rounded-lg bg-teal-50 text-teal-700 flex items-center justify-center group-hover:scale-105 transition-transform">
                <Wallet size={18} />
              </span>
              <ArrowRight size={15} className="text-slate-400 group-hover:text-teal-700 group-hover:translate-x-0.5 transition-all" />
            </div>
            <strong className="text-sm font-semibold text-slate-900 block group-hover:text-teal-800">
              Sổ quỹ ca &amp; Thu chi lẻ
            </strong>
            <p className="text-xs text-slate-500 mt-1 line-clamp-2">
              Ghi nhận phiếu chi tiền mặt mua đồ dùng, bàn giao két và đối soát số dư.
            </p>
          </Link>
        </div>
      </div>

      {/* 4. Hai cột: Cảnh báo tại quầy & Chương trình khuyến mãi đang chạy */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Cột trái: Cảnh báo tác nghiệp tại quầy (Sắp hết & FEFO ưu tiên) */}
        <div className="space-y-4">
          <Card className="border-slate-200 shadow-xs">
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                <Flame size={16} className="text-amber-600" />
                Hàng sắp hết / Hết tại quầy
              </CardTitle>
              <Link to="/products" className="text-xs text-[var(--erp-primary)] font-medium hover:underline">
                Xem kho
              </Link>
            </CardHeader>
            <CardContent className="pt-3">
              {(alerts?.urgentLowStock.length ?? 0) === 0 ? (
                <p className="text-xs text-slate-500 py-3 text-center">
                  Tồn kho tại quầy đang đạt mức an toàn, không có mặt hàng thiếu hụt.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {alerts?.urgentLowStock.map((item) => (
                    <div key={item.variantId} className="py-2.5 flex items-center justify-between">
                      <div>
                        <strong className="text-slate-800 font-semibold block">{item.name}</strong>
                        <span className="text-slate-500">Mã SKU: {item.sku}</span>
                      </div>
                      <div className="text-right">
                        <span
                          className={`inline-block px-2 py-0.5 rounded font-semibold text-[12px] ${
                            item.quantityOnHand <= 0
                              ? "bg-red-100 text-red-800"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {item.quantityOnHand <= 0 ? "Hết hàng" : `Còn ${item.quantityOnHand}`}
                        </span>
                        <small className="block text-slate-400 text-[12px]">
                          Ngưỡng: {item.safetyStockQty}
                        </small>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          <Card className="border-slate-200 shadow-xs">
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                <Clock size={16} className="text-teal-700" />
                Lô hàng ưu tiên xuất trước (FEFO)
              </CardTitle>
              <span className="text-[12px] text-slate-500">Date gần nhất</span>
            </CardHeader>
            <CardContent className="pt-3">
              {(alerts?.priorityLots.length ?? 0) === 0 ? (
                <p className="text-xs text-slate-500 py-3 text-center">
                  Không có lô hàng date ngắn cần xử lý đặc biệt.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {alerts?.priorityLots.map((lot) => (
                    <div key={lot.lotItemId} className="py-2.5 flex items-center justify-between">
                      <div>
                        <strong className="text-slate-800 font-semibold block">{lot.productName}</strong>
                        <span className="text-slate-500">Lô: {lot.lotNumber} ({lot.sku})</span>
                      </div>
                      <div className="text-right">
                        <span className="text-xs font-semibold text-teal-800 bg-teal-50 px-2 py-0.5 rounded border border-teal-200">
                          HSD: {new Date(lot.expirationDate).toLocaleDateString("vi-VN")}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Cột phải: Khuyến mãi đang áp dụng & Đơn PO chờ nhận */}
        <div className="space-y-4">
          <Card className="border-slate-200 shadow-xs">
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                <Sparkles size={16} className="text-[var(--erp-primary)]" />
                Khuyến mãi đang hiệu lực (Tư vấn khách)
              </CardTitle>
              <span className="text-xs px-2 py-0.5 rounded bg-emerald-50 text-[var(--erp-primary)] font-semibold">
                {promotions.length} ưu đãi
              </span>
            </CardHeader>
            <CardContent className="pt-3">
              {promotions.length === 0 ? (
                <p className="text-xs text-slate-500 py-3 text-center">
                  Hiện tại không có chương trình khuyến mãi nào đang kích hoạt.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {promotions.map((p) => (
                    <div
                      key={p.id}
                      className="p-2.5 rounded-lg border border-emerald-100 bg-emerald-50/40 flex items-center justify-between text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <span className="w-7 h-7 rounded bg-emerald-600 text-white flex items-center justify-center shrink-0">
                          <Percent size={13} />
                        </span>
                        <div>
                          <strong className="text-slate-900 font-semibold block">{p.name}</strong>
                          <span className="text-slate-600">
                            {p.minOrderAmount ? `Đơn từ ${formatVND(p.minOrderAmount)}` : "Tất cả đơn hàng"}
                          </span>
                        </div>
                      </div>
                      <span className="font-bold text-[var(--erp-primary)] px-2 py-0.5 rounded bg-emerald-100/70 border border-emerald-200">
                        {p.discountType === "PERCENTAGE" ? `-${p.discountValue}%` : `-${formatVND(p.discountValue)}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Đơn PO đang chờ nhận hàng */}
          <Card className="border-slate-200 shadow-xs">
            <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
              <CardTitle className="text-sm font-semibold text-slate-800 flex items-center gap-2">
                <Truck size={16} className="text-slate-700" />
                Đơn nhập NCC chờ giao tới
              </CardTitle>
              <Link to="/purchases" className="text-xs text-[var(--erp-primary)] font-medium hover:underline">
                Tất cả PO
              </Link>
            </CardHeader>
            <CardContent className="pt-3">
              {(tasks?.incomingPOs.length ?? 0) === 0 ? (
                <p className="text-xs text-slate-500 py-3 text-center">
                  Không có đơn PO nào đang chờ nhận hàng.
                </p>
              ) : (
                <div className="divide-y divide-slate-100 text-xs">
                  {tasks?.incomingPOs.map((po) => (
                    <div key={po.id} className="py-2.5 flex items-center justify-between">
                      <div>
                        <strong className="text-slate-800 font-semibold block">{po.poCode}</strong>
                        <span className="text-slate-500">NCC: {po.supplierName}</span>
                      </div>
                      <div className="text-right">
                        <span className="inline-block px-2 py-0.5 rounded text-[12px] font-semibold bg-amber-100 text-amber-800">
                          {po.status === "ORDERED" ? "Chờ giao" : "Giao một phần"}
                        </span>
                        {po.expectedDeliveryDate && (
                          <small className="block text-slate-400 text-[12px]">
                            Dự kiến: {new Date(po.expectedDeliveryDate).toLocaleDateString("vi-VN")}
                          </small>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
