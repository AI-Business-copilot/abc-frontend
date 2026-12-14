import { AlertTriangle, ArrowRight, Boxes, ClipboardCheck, Clock, PackageX, RefreshCcw, ShoppingCart, Sparkles, Truck } from "lucide-react";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import { usePermissions } from "@/hooks/use-permissions";
import type { OwnerDashboardData } from "@/types/dashboard";

interface OwnerDashboardViewProps {
  data: OwnerDashboardData | null;
  loading: boolean;
  error: string | null;
  period: string;
  onPeriodChange: (period: string) => void;
  onRefresh: () => void;
}
const money = (value: number) => new Intl.NumberFormat("vi-VN", { style: "currency", currency: "VND" }).format(value);

function QueueRow({ icon, label, count, to, tone = "" }: { icon: ReactNode; label: string; count: number; to?: string; tone?: string }) {
  const content = <>{icon}<span>{label}</span><strong className={count > 0 ? tone : ""}>{count}</strong>{to && <ArrowRight size={14} aria-hidden="true" />}</>;
  return to ? <Link className="erp-queue-row" to={to}>{content}</Link> : <div className="erp-queue-row">{content}</div>;
}

export function OwnerDashboardView({ data, loading, error, period, onPeriodChange, onRefresh }: OwnerDashboardViewProps) {
  const { can } = usePermissions();
  if (loading && !data) return <div className="flex min-h-[300px] flex-col items-center justify-center gap-3" role="status"><Spinner /><p>Đang tổng hợp dữ liệu kinh doanh…</p></div>;
  if (!data) return <Alert variant={error ? "destructive" : "default"}><span>{error || "Chưa có dữ liệu kinh doanh."}</span><Button onClick={onRefresh} size="sm" variant="outline" className="ml-3">Thử lại</Button></Alert>;
  const { financials: fin, inventory: inv, pendingApprovals: approvals, aiInsights: ai, topProducts } = data;
  const canPurchase = can("inventory.read") && can("finance.read");
  const periodLabel = period === "today" ? "Hôm nay" : period === "7d" ? "7 ngày qua" : "30 ngày qua";
  return <div aria-busy={loading}>
    <div className="erp-dashboard-controls">
      <div><span className="text-xs text-slate-600">Kỳ báo cáo</span><div className="erp-segment" aria-label="Kỳ báo cáo">{[{ id: "today", label: "Hôm nay" }, { id: "7d", label: "7 ngày qua" }, { id: "30d", label: "30 ngày qua" }].map((item) => <button key={item.id} type="button" aria-pressed={period === item.id} onClick={() => onPeriodChange(item.id)}>{item.label}</button>)}</div></div>
      <div>{can("orders.read") && can("orders.create") && <Button asChild size="sm"><Link to="/sales/new"><ShoppingCart size={15} />Bán tại quầy</Link></Button>}<Button size="sm" variant="outline" onClick={onRefresh} disabled={loading} aria-label="Làm mới dữ liệu"><RefreshCcw size={15} className={loading ? "animate-spin" : ""} /><span>Làm mới</span></Button></div>
    </div>
    {error && <Alert variant="destructive" className="mb-4">{error} Dữ liệu bên dưới là lần tải thành công gần nhất.</Alert>}
    <section className="erp-kpis" aria-label={`Chỉ số kinh doanh · ${periodLabel}`}>
      <div className="erp-kpi"><span>Doanh thu thuần</span><strong>{money(fin.netRevenue)}</strong><small>{fin.orderCount} đơn hàng · Đơn trung bình {money(fin.aov)}</small></div>
      <div className="erp-kpi accent"><span>Lợi nhuận gộp</span><strong>{money(fin.grossProfit)}</strong><small>Giá vốn {money(fin.totalCogs)}<br />Lãi ròng ước tính {money(fin.estNetProfit)}</small></div>
      <div className="erp-kpi"><span>Tiền mặt tại két · Hiện tại</span><strong>{money(fin.currentCashInDrawer)}</strong><small>{fin.hasOpenShift ? "Có ca đang trực" : "Đã chốt hết ca"}{can("cash.shift.read") && <> · <Link className="underline" to="/app/cash-shifts">Xem ca</Link></>}</small></div>
      <div className="erp-kpi"><span>Công nợ nhà cung cấp · Hiện tại</span><strong>{money(fin.totalSupplierDebt)}</strong><small>Chi phí trong kỳ {money(fin.operatingExpenses)}{canPurchase && <> · <Link className="underline" to="/purchases/suppliers">Xem công nợ</Link></>}</small></div>
    </section>
    <div className="erp-dashboard-grid">
      <div className="erp-dashboard-main">
      <section className="erp-section" aria-label="Sản phẩm bán chạy">
        <div className="erp-section-heading"><div><h2>Sản phẩm bán chạy</h2><small>Theo số lượng bán · {periodLabel}</small></div>{can("products.read") && <Link to="/products">Danh mục<ArrowRight size={14} /></Link>}</div>
        {topProducts.length ? <div className="erp-section-scroll"><table><caption className="sr-only">Sản phẩm bán chạy trong kỳ báo cáo</caption><thead><tr><th scope="col">Sản phẩm / SKU</th><th scope="col" className="number">Đã bán</th><th scope="col" className="number">Doanh thu</th></tr></thead><tbody>{topProducts.map((product) => <tr key={product.variantId}><td><strong className="font-medium">{product.name}</strong><small>{product.sku}</small></td><td className="number">{new Intl.NumberFormat("vi-VN").format(product.unitsSold)}</td><td className="number">{money(product.salesAmount)}</td></tr>)}</tbody></table></div> : <p className="erp-section-empty">Chưa có đơn bán hoàn tất trong kỳ này. Chọn kỳ báo cáo khác để xem dữ liệu.</p>}
      </section>
      <section className="erp-section" aria-label="Chi tiết kết quả kinh doanh">
        <div className="erp-section-heading"><h2>Kết quả trong kỳ</h2><small>{periodLabel}</small></div>
        <dl className="erp-financial-summary">
          <div><dt>Doanh thu thuần</dt><dd>{money(fin.netRevenue)}</dd></div>
          <div><dt>Giá vốn hàng bán</dt><dd>{money(fin.totalCogs)}</dd></div>
          <div><dt>Lợi nhuận gộp</dt><dd>{money(fin.grossProfit)}</dd></div>
          <div><dt>Chi phí hoạt động</dt><dd>{money(fin.operatingExpenses)}</dd></div>
          <div className="total"><dt>Lợi nhuận ròng ước tính</dt><dd>{money(fin.estNetProfit)}</dd></div>
        </dl>
      </section>
      </div>
      <div className="erp-queues">
        <section className="erp-section" aria-label="Cần chú ý"><div className="erp-section-heading"><h2>Cần chú ý</h2><small>{inv.totalVariants} SKU · Hiện tại</small></div>
          <QueueRow icon={<AlertTriangle size={17} />} label="Tồn dưới ngưỡng an toàn" count={inv.lowStockCount} tone="warning" to={can("products.read") ? "/products" : undefined} />
          <QueueRow icon={<Clock size={17} />} label="Lô cận hạn trong 30 ngày" count={inv.nearExpiryLotsCount} tone="warning" to={can("inventory.lot.read") ? "/inventory/lots" : undefined} />
          <QueueRow icon={<PackageX size={17} />} label="Lô đã quá hạn" count={inv.expiredLotsCount} tone="danger" to={can("inventory.lot.read") ? "/inventory/lots" : undefined} />
        </section>
        <section className="erp-section" aria-label="Công việc đang chờ"><div className="erp-section-heading"><h2>Công việc đang chờ</h2><small>Hiện tại</small></div>
          <QueueRow icon={<ClipboardCheck size={17} />} label="Kiểm kê đang đếm / chờ chốt" count={approvals.pendingAuditsCount} to={can("inventory.read") ? "/inventory/audit" : undefined} />
          <QueueRow icon={<Boxes size={17} />} label="Phiếu hủy chờ duyệt" count={approvals.pendingScrapCount} to={can("inventory.lot.read") ? "/inventory/scrap" : undefined} />
          <QueueRow icon={<Truck size={17} />} label="Đơn mua chờ giao" count={approvals.pendingIncomingPOCount} to={canPurchase ? "/purchases" : undefined} />
        </section>
      </div>
    </div>
    {can("analytics.read") && <aside className="erp-copilot-panel"><Sparkles size={25} /><div><h2>AI Copilot · {ai.openInsightsCount} phát hiện đang mở</h2><p>Xem cảnh báo, dữ liệu giải thích và gợi ý nhập hàng. Bạn quyết định trước khi thực hiện.</p></div><Link to="/app/today">Xem cảnh báo →</Link><Link to="/app/replenishment">Gợi ý nhập hàng →</Link></aside>}
    <p className="erp-dashboard-note">Số liệu tài chính theo kỳ đã chọn; tồn kho, tiền tại két, công nợ và công việc là trạng thái hiện tại. Lợi nhuận ròng là ước tính từ dữ liệu hệ thống.</p>
  </div>;
}
