import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  BadgeAlert,
  Boxes,
  Calendar,
  Clock,
  DollarSign,
  FileCheck,
  RefreshCcw,
  Scale,
  ShieldAlert,
  ShoppingCart,
  Sparkles,
  TrendingUp,
  Truck,
  Users,
  Wallet,
} from "lucide-react";
import { Link } from "react-router-dom";

import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Spinner } from "@/components/ui/spinner";
import type { OwnerDashboardData } from "@/types/dashboard";

interface OwnerDashboardViewProps {
  data: OwnerDashboardData | null;
  loading: boolean;
  error: string | null;
  period: string;
  onPeriodChange: (period: string) => void;
  onRefresh: () => void;
}

function formatVND(value: number): string {
  return new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(value);
}

export function OwnerDashboardView({
  data,
  loading,
  error,
  period,
  onPeriodChange,
  onRefresh,
}: OwnerDashboardViewProps) {
  if (loading && !data) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[380px] gap-3">
        <Spinner className="w-8 h-8 text-[#0f4c3a]" />
        <p className="text-slate-500 text-sm">Đang tổng hợp dữ liệu kinh doanh &amp; tài chính...</p>
      </div>
    );
  }

  if (error && !data) {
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

  const fin = data?.financials;
  const inv = data?.inventory;
  const approvals = data?.pendingApprovals;
  const ai = data?.aiInsights;
  const topProducts = data?.topProducts ?? [];

  return (
    <div className="space-y-6">
      {/* 1. Thanh lọc kỳ thời gian & Lối tắt điều hành */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 bg-white p-3.5 rounded-2xl border border-slate-200/80 shadow-xs">
        <div className="flex items-center gap-2">
          <Calendar size={17} className="text-slate-500" />
          <span className="text-xs font-semibold text-slate-700 uppercase tracking-wider mr-1">
            Kỳ báo cáo:
          </span>
          <div className="inline-flex rounded-lg bg-transparent p-0.5">
            {[
              { id: "today", label: "Hôm nay" },
              { id: "7d", label: "7 ngày qua" },
              { id: "30d", label: "30 ngày qua" },
            ].map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => onPeriodChange(p.id)}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-all ${
                  period === p.id
                    ? "bg-white text-slate-900 font-semibold shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Button asChild size="sm" className="bg-[#0f4c3a] hover:bg-[#0a3528] text-white shadow-xs">
            <Link to="/sales">
              <ShoppingCart size={15} className="mr-1.5" /> Mở POS Bán hàng
            </Link>
          </Button>
          <Button asChild size="sm" variant="outline">
            <Link to="/app/team">
              <Users size={15} className="mr-1.5" /> Đội ngũ
            </Link>
          </Button>
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={onRefresh}
            className="text-slate-500 hover:text-slate-800"
            title="Làm mới dữ liệu"
          >
            <RefreshCcw size={14} className={loading ? "animate-spin" : ""} />
          </Button>
        </div>
      </div>

      {/* 2. Dải KPI Tài chính Cốt lõi (4 Thẻ chỉ số chuẩn mực) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Doanh thu thuần */}
        <Card className="border-slate-200 shadow-xs hover:border-slate-300 transition-all">
          <CardContent className="pt-5 pb-4">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold tracking-wider">
              <span>DOANH THU THUẦN</span>
              <span className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-700 flex items-center justify-center">
                <DollarSign size={17} />
              </span>
            </div>
            <strong className="block text-2xl font-bold text-slate-900 mt-3 truncate">
              {formatVND(fin?.netRevenue ?? 0)}
            </strong>
            <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
              <span>{fin?.orderCount ?? 0} đơn hàng</span>
              <span>AOV: {formatVND(fin?.aov ?? 0)}</span>
            </div>
          </CardContent>
        </Card>

        {/* Lợi nhuận gộp & ước tính */}
        <Card className="border-slate-200 shadow-xs hover:border-slate-300 transition-all">
          <CardContent className="pt-5 pb-4">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold tracking-wider">
              <span>LỢI NHUẬN GỘP</span>
              <span className="w-8 h-8 rounded-lg bg-teal-50 text-[#0f4c3a] flex items-center justify-center">
                <TrendingUp size={17} />
              </span>
            </div>
            <strong className="block text-2xl font-bold text-[#0f4c3a] mt-3 truncate">
              {formatVND(fin?.grossProfit ?? 0)}
            </strong>
            <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
              <span>Giá vốn: {formatVND(fin?.totalCogs ?? 0)}</span>
              <span className="font-medium text-emerald-800">
                LN ròng ước tính: {formatVND(fin?.estNetProfit ?? 0)}
              </span>
            </div>
          </CardContent>
        </Card>

        {/* Tiền mặt tại két & Ca trực */}
        <Card className="border-slate-200 shadow-xs hover:border-slate-300 transition-all">
          <CardContent className="pt-5 pb-4">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold tracking-wider">
              <span>TIỀN MẶT TẠI KÉT</span>
              <span className="w-8 h-8 rounded-lg bg-blue-50 text-blue-700 flex items-center justify-center">
                <Wallet size={17} />
              </span>
            </div>
            <strong className="block text-2xl font-bold text-slate-900 mt-3 truncate">
              {formatVND(fin?.currentCashInDrawer ?? 0)}
            </strong>
            <div className="mt-2 flex items-center justify-between text-xs">
              <span className="flex items-center gap-1.5 text-slate-600">
                <span
                  className={`w-2 h-2 rounded-full ${
                    fin?.hasOpenShift ? "bg-emerald-600" : "bg-slate-300"
                  }`}
                />
                {fin?.hasOpenShift ? "Có ca đang trực" : "Đã chốt hết ca"}
              </span>
              <Link to="/app/cash-shifts" className="text-[#0f4c3a] font-medium hover:underline">
                Xem ca
              </Link>
            </div>
          </CardContent>
        </Card>

        {/* Chi phí & Công nợ NCC */}
        <Card className="border-slate-200 shadow-xs hover:border-slate-300 transition-all">
          <CardContent className="pt-5 pb-4">
            <div className="flex items-center justify-between text-slate-500 text-xs font-semibold tracking-wider">
              <span>CÔNG NỢ NCC &amp; CHI PHÍ</span>
              <span className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                <Scale size={17} />
              </span>
            </div>
            <strong className="block text-2xl font-bold text-amber-900 mt-3 truncate">
              {formatVND(fin?.totalSupplierDebt ?? 0)}
            </strong>
            <div className="mt-2 flex items-center justify-between text-xs text-slate-500">
              <span>Chi phí kỳ: {formatVND(fin?.operatingExpenses ?? 0)}</span>
              <Link to="/purchases" className="text-amber-800 font-medium hover:underline">
                Công nợ PO
              </Link>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 3. Phân hệ Cảnh báo vận hành (Rule-based) & Hàng đợi phê duyệt */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Cột 1: Cảnh báo Tồn kho & Date (Rule-based Alerts) */}
        <Card className="border-slate-200 shadow-xs">
          <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-semibold text-slate-800 flex items-center gap-2">
              <ShieldAlert size={16} className="text-amber-600" />
              Cảnh báo vận hành kho (Rule-based)
            </CardTitle>
            <span className="text-[12px] text-slate-500 font-medium">
              {inv?.totalVariants ?? 0} SKUs
            </span>
          </CardHeader>
          <CardContent className="pt-4 space-y-3">
            <Link
              to="/products"
              className="flex items-center justify-between p-3 rounded-xl border-0 border-t border-slate-200 bg-transparent hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center">
                  <AlertTriangle size={16} />
                </span>
                <div>
                  <strong className="text-xs font-semibold text-slate-800 block">
                    Tồn dưới ngưỡng an toàn
                  </strong>
                  <span className="text-[12px] text-slate-500">Chạm hoặc thấp hơn safetyStock</span>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                  (inv?.lowStockCount ?? 0) > 0
                    ? "bg-amber-100 text-amber-900"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {inv?.lowStockCount ?? 0} SKU
              </span>
            </Link>

            <Link
              to="/inventory"
              className="flex items-center justify-between p-3 rounded-xl border-0 border-t border-slate-200 bg-transparent hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-teal-100 text-teal-800 flex items-center justify-center">
                  <Clock size={16} />
                </span>
                <div>
                  <strong className="text-xs font-semibold text-slate-800 block">
                    Lô hàng cận hạn (30 ngày)
                  </strong>
                  <span className="text-[12px] text-slate-500">Ưu tiên xuất bán FEFO</span>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                  (inv?.nearExpiryLotsCount ?? 0) > 0
                    ? "bg-teal-100 text-teal-900"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {inv?.nearExpiryLotsCount ?? 0} Lô
              </span>
            </Link>

            <Link
              to="/inventory"
              className="flex items-center justify-between p-3 rounded-xl border-0 border-t border-slate-200 bg-transparent hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-red-100 text-red-800 flex items-center justify-center">
                  <BadgeAlert size={16} />
                </span>
                <div>
                  <strong className="text-xs font-semibold text-slate-800 block">
                    Lô hàng đã quá hạn
                  </strong>
                  <span className="text-[12px] text-slate-500">Cần cách ly và tiêu hủy</span>
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded-full text-xs font-bold ${
                  (inv?.expiredLotsCount ?? 0) > 0
                    ? "bg-red-100 text-red-900"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {inv?.expiredLotsCount ?? 0} Lô
              </span>
            </Link>
          </CardContent>
        </Card>

        {/* Cột 2: Hàng đợi phê duyệt (Human Approval & Traceability) */}
        <Card className="border-slate-200 shadow-xs">
          <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-semibold text-slate-800 flex items-center gap-2">
              <FileCheck size={16} className="text-[#0f4c3a]" />
              Hàng đợi phê duyệt (Human-in-the-loop)
            </CardTitle>
            <span className="text-[12px] text-slate-500">Chờ chủ duyệt</span>
          </CardHeader>
          <CardContent className="pt-4 space-y-3">
            <Link
              to="/inventory"
              className="flex items-center justify-between p-3 rounded-xl border-0 border-t border-slate-200 bg-transparent hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-blue-100 text-blue-800 flex items-center justify-center">
                  <Boxes size={16} />
                </span>
                <div>
                  <strong className="text-xs font-semibold text-slate-800 block">
                    Đợt kiểm kê kho (F07)
                  </strong>
                  <span className="text-[12px] text-slate-500">Đang kiểm đếm / chờ chốt</span>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-blue-100 text-blue-900">
                {approvals?.pendingAuditsCount ?? 0}
              </span>
            </Link>

            <Link
              to="/inventory"
              className="flex items-center justify-between p-3 rounded-xl border-0 border-t border-slate-200 bg-transparent hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-amber-100 text-amber-800 flex items-center justify-center">
                  <AlertTriangle size={16} />
                </span>
                <div>
                  <strong className="text-xs font-semibold text-slate-800 block">
                    Phiếu đề nghị hủy hàng (F08)
                  </strong>
                  <span className="text-[12px] text-slate-500">Hàng hỏng / hết hạn cần duyệt</span>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-amber-100 text-amber-900">
                {approvals?.pendingScrapCount ?? 0}
              </span>
            </Link>

            <Link
              to="/purchases"
              className="flex items-center justify-between p-3 rounded-xl border-0 border-t border-slate-200 bg-transparent hover:bg-slate-50 transition-colors"
            >
              <div className="flex items-center gap-2.5">
                <span className="w-8 h-8 rounded-lg bg-teal-100 text-teal-800 flex items-center justify-center">
                  <Truck size={16} />
                </span>
                <div>
                  <strong className="text-xs font-semibold text-slate-800 block">
                    Đơn đặt hàng NCC (PO)
                  </strong>
                  <span className="text-[12px] text-slate-500">Đang chờ nhà cung cấp giao</span>
                </div>
              </div>
              <span className="px-2.5 py-1 rounded-full text-xs font-bold bg-teal-100 text-teal-900">
                {approvals?.pendingIncomingPOCount ?? 0}
              </span>
            </Link>
          </CardContent>
        </Card>

        {/* Cột 3: AI Business Copilot & Trợ lý Dự báo */}
        <Card className="border-slate-200 shadow-xs bg-gradient-to-br from-white via-slate-50/50 to-emerald-50/30">
          <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
            <CardTitle className="text-sm font-semibold text-slate-800 flex items-center gap-2">
              <Sparkles size={16} className="text-[#0f4c3a]" />
              AI Business Advisor &amp; Dự báo
            </CardTitle>
            <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-[#0f4c3a] font-bold">
              AI Copilot
            </span>
          </CardHeader>
          <CardContent className="pt-4 flex flex-col justify-between h-[calc(100%-57px)] space-y-4">
            <div className="space-y-3">
              <div className="p-3 rounded-xl border-0 border-t border-emerald-100 bg-transparent pt-3">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="font-semibold text-slate-800">Cảnh báo thông minh</span>
                  <span className="font-bold text-[#0f4c3a]">{ai?.openInsightsCount ?? 0} phát hiện</span>
                </div>
                <p className="text-xs text-slate-600">
                  Phân tích tự động rủi ro hết hàng, đọng vốn và xu hướng giảm bán theo thời gian thực.
                </p>
              </div>

              <div className="p-3 rounded-xl border-0 border-t border-slate-200/80 bg-transparent pt-3">
                <strong className="text-xs font-semibold text-slate-800 block mb-1">
                  Dự báo nhu cầu 7d &amp; 14d
                </strong>
                <p className="text-xs text-slate-600">
                  Hỗ trợ tính lượng đặt hàng tối ưu (Replenishment) tránh thiếu hàng và hạn chế chôn vốn.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <Button asChild size="sm" className="bg-[#0f4c3a] hover:bg-[#0a3528] text-white flex-1 shadow-xs">
                <Link to="/ai/replenishment">
                  Gợi ý nhập hàng <ArrowRight size={14} className="ml-1" />
                </Link>
              </Button>
              <Button asChild size="sm" variant="outline" className="border-slate-300">
                <Link to="/ai-insights">AI Insights</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* 4. Top sản phẩm bán chạy nhất trong kỳ */}
      <Card className="border-slate-200 shadow-xs">
        <CardHeader className="pb-3 border-b border-slate-100 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-sm font-semibold text-slate-800">
              Top sản phẩm bán chạy nhất
            </CardTitle>
            <p className="text-xs text-slate-500 mt-0.5">Xếp hạng theo số lượng xuất bán trong kỳ đã chọn</p>
          </div>
          <Link to="/products" className="text-xs text-[#0f4c3a] font-medium hover:underline flex items-center gap-1">
            Xem toàn bộ kho <ArrowUpRight size={13} />
          </Link>
        </CardHeader>
        <CardContent className="pt-3">
          {topProducts.length === 0 ? (
            <p className="text-xs text-slate-500 py-6 text-center">
              Chưa có dữ liệu đơn bán hàng hoàn tất trong kỳ này.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 text-xs">
              {topProducts.map((p, idx) => (
                <div key={p.variantId} className="py-3 flex items-center justify-between">
                  <div className="flex items-center gap-3">
                    <span className="w-6 h-6 rounded-full bg-slate-100 text-slate-700 font-bold flex items-center justify-center text-xs">
                      {idx + 1}
                    </span>
                    <div>
                      <strong className="text-slate-800 font-semibold block">{p.name}</strong>
                      <span className="text-slate-500">Mã SKU: {p.sku}</span>
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="font-bold text-slate-900 block">{p.unitsSold} sản phẩm</span>
                    <small className="text-slate-500">{formatVND(p.salesAmount)}</small>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
