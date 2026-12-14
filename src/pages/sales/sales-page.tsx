import { useEffect, useState } from "react";
import { Link, Navigate, Route, Routes, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { Eye, Info, RotateCcw, ShoppingBag } from "lucide-react";
import { salesApi, type Sale } from "@/api/sales";
import { formatDateTimeVi, formatVnd } from "@/lib/format";
import { usePermissions } from "@/hooks/use-permissions";
import { useAuth } from "@/hooks/use-auth";
import { CatalogHeader } from "@/pages/products/catalog-header";
import { Empty, ErrorBox, Field, Heading, Pager, total, useAction, useLoad } from "@/pages/purchases/shared";
import "@/pages/purchases/purchases.css";
import "./sales.css";
import { SaleEditor } from "./sale-editor";
import { SaleDetail } from "./sale-detail";
import { ReceiptSettings } from "./receipt-settings";
import { Modal } from "@/components/ui/modal";
import { BankSettingsForm } from "@/pages/business/bank-settings-page";

const labels = { DRAFT: "Chờ thanh toán", COMPLETED: "Đã thanh toán", CANCELLED: "Đã hủy" };

function SaleStatus({ value }: { value: Sale["status"] }) {
  return <span className={`purchase-status ${value.toLowerCase()}`}>{labels[value]}</span>;
}

export function SalesPage() {
  const { can, isOwner } = usePermissions();
  const { profile } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [keyword, setKeyword] = useState("");
  const [bankSettingsOpen, setBankSettingsOpen] = useState(false);
  useEffect(() => {
    if (!isOwner) return;
    const open = () => setBankSettingsOpen(true);
    window.addEventListener("store-bank-settings-open", open);
    return () => window.removeEventListener("store-bank-settings-open", open);
  }, [isOwner]);
  const active = location.pathname === "/sales/new"
    ? "pos"
    : location.pathname.startsWith("/sales/customers")
      ? "customers"
      : "sales";
  const isOrderDetail = active === "sales" && location.pathname !== "/sales" && location.pathname !== "/sales/";

  return <div className="purchase-workspace" key={profile?.business?.id}>
    <CatalogHeader
      mode="sales"
      showBackLink={!isOrderDetail}
      onBankSettings={() => setBankSettingsOpen(true)}
      active={active}
      keyword={keyword}
      onKeywordChange={setKeyword}
      onSearch={() => navigate(`/sales${active === "customers" ? "/customers" : active === "pos" ? "/new" : ""}?${new URLSearchParams({ search: keyword.trim() })}`)}
    />
    <main id="workspace-content" tabIndex={-1} className="purchases sales">
      {!isOrderDetail && <div className="purchase-breadcrumb"><Link to="/app/orders">Đơn hàng &amp; thanh toán</Link><span>›</span><strong>Bán lẻ &amp; thanh toán</strong></div>}
      {can("orders.read") && !isOrderDetail && <ReceiptSettings />}
      {!can("orders.read") ? <Navigate replace to="/app" /> : <Routes key={`${profile?.business?.id}:${location.pathname}${active === "pos" ? "" : location.search}`}>
        <Route index element={<SaleList />} />
        <Route path="new" element={<SaleEditor />} />
        <Route path="customers" element={<Customers />} />
        <Route path=":id" element={<SaleDetail />} />
        <Route path="*" element={<Empty>Không tìm thấy trang. <Link to="/sales">Về đơn bán</Link></Empty>} />
      </Routes>}
    </main>
    {isOwner && bankSettingsOpen && <Modal open title="Ngân hàng nhận tiền" onClose={() => setBankSettingsOpen(false)}><BankSettingsForm onSaved={() => setBankSettingsOpen(false)} /></Modal>}
  </div>;
}

function SaleList() {
  const { can } = usePermissions();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState(params.get("search") || "");
  const page = Math.max(1, Number(params.get("page")) || 1);
  const result = useLoad(
    () => salesApi.orders({ page, search: params.get("search") || "", status: params.get("status") || "", from: params.get("from") || "", to: params.get("to") || "" }),
    [params.toString()],
  );
  const filter = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    next.set(key, value);
    next.delete("page");
    setParams(next);
  };
  const paymentLabel = (method: string) => method === "CASH" ? "Tiền mặt" : method === "PROMOTION" ? "Khuyến mãi 100%" : "Chuyển khoản";

  return <>
    <div style={{ display: "flex", gap: "20px", borderBottom: "1px solid #eaecf0", marginBottom: "16px" }}>
      <Link
        to="/sales"
        style={{
          padding: "10px 2px",
          fontSize: "14px",
          fontWeight: 600,
          color: "var(--erp-primary)",
          borderBottom: "2px solid var(--erp-primary)",
          textDecoration: "none",
        }}
      >
        Đơn bán hàng
      </Link>
      <Link
        to="/sales/returns"
        style={{
          padding: "10px 2px",
          fontSize: "14px",
          fontWeight: 500,
          color: "#667085",
          borderBottom: "2px solid transparent",
          textDecoration: "none",
        }}
      >
        Đổi / Trả hàng &amp; Hoàn tiền
      </Link>
    </div>
    <Heading title="Đơn bán hàng" description="Theo dõi đơn tại quầy, đơn chờ thanh toán và lịch sử thu tiền.">
      {can("orders.create") && <Link className="purchase-primary" to="/sales/new">+ Bán tại quầy</Link>}
    </Heading>
    {result.data && (() => {
      const s = result.data.summary;
      const totalOrders = s?.totalOrders ?? result.data.pagination.total;
      const draftAmount = s
        ? s.draftAmount
        : Number(total(result.data.items.filter(o => o.status === "DRAFT").map(o => ({ qty: "1", price: o.totalNetAmount }))));
      const draftCount = s?.draftCount ?? result.data.items.filter(o => o.status === "DRAFT").length;
      const completedAmount = s
        ? s.completedAmount
        : Number(total(result.data.items.filter(o => o.status === "COMPLETED").map(o => ({ qty: "1", price: o.totalNetAmount }))));
      const completedCount = s?.completedCount ?? result.data.items.filter(o => o.status === "COMPLETED").length;
      const returnedAmount = s?.returnedAmount ?? 0;
      const netCompletedAmount = s?.netCompletedAmount ?? Math.max(0, completedAmount - returnedAmount);

      return <div className="sales-stats">
        <div className="sales-stat">
          <span>Đơn phù hợp bộ lọc</span>
          <strong>{totalOrders}</strong>
          <small style={{ color: "#667085", fontSize: "12px" }}>Toàn bộ kết quả lọc</small>
        </div>
        <div className="sales-stat">
          <span>Chờ thu · theo bộ lọc</span>
          <strong>{formatVnd(draftAmount)}</strong>
          <small style={{ color: "#667085", fontSize: "12px" }}>{draftCount} đơn chưa thanh toán</small>
        </div>
        <div className="sales-stat">
          <span style={{ display: "inline-flex", alignItems: "center", gap: "5px" }}>
            Đã thu · theo bộ lọc
            <span
              title="Tổng thanh toán gồm Tiền mặt, Chuyển khoản và Khuyến mãi 100% trên toàn bộ đơn phù hợp bộ lọc (không phải số dư két tiền mặt trong ca)."
              aria-label="Giải thích cách tính doanh thu đã thu"
              style={{ display: "inline-flex", color: "#667085", cursor: "help" }}
            >
              <Info size={14} />
            </span>
          </span>
          <strong>{formatVnd(completedAmount)}</strong>
          <small style={{ color: returnedAmount > 0 ? "#b54708" : "#667085", fontSize: "12px" }}>
            {returnedAmount > 0
              ? `Sau hoàn (${completedCount} đơn): ${formatVnd(netCompletedAmount)}`
              : `${completedCount} đơn đã hoàn tất`}
          </small>
        </div>
      </div>;
    })()}
    <form className="purchase-filters" onSubmit={e => { e.preventDefault(); filter("search", search); }}>
      <Field label="Tìm đơn bán"><input value={search} maxLength={255} onChange={e => setSearch(e.target.value)} placeholder="Nhập mã đơn bán…" /></Field>
      <Field label="Trạng thái"><select value={params.get("status") || ""} onChange={e => filter("status", e.target.value)}><option value="">Tất cả trạng thái</option>{Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></Field>
      <Field label="Từ ngày"><input type="date" value={params.get("from") || ""} onChange={e => filter("from", e.target.value)} /></Field>
      <Field label="Đến ngày"><input type="date" min={params.get("from") || undefined} value={params.get("to") || ""} onChange={e => filter("to", e.target.value)} /></Field>
      <button>Tìm kiếm</button>
    </form>
    <ErrorBox error={result.error} />
    {result.error && <button onClick={result.reload}>Thử lại</button>}
    {result.loading ? <Empty>Đang tải đơn bán…</Empty> : result.data && <>
      <div className="purchase-table"><table>
        <thead><tr><th>Mã đơn / Sản phẩm</th><th>Khách hàng</th><th>Ngày giờ tạo</th><th>Trạng thái</th><th>Tổng tiền</th><th>Thanh toán</th><th>Thao tác</th></tr></thead>
        <tbody>{result.data.items.map(order => {
          const returned = order.returnedAmount ?? 0;
          const netAfterReturn = Math.max(0, Math.round(Number(order.totalNetAmount)) - returned);
          return <tr key={order.id}>
            <td>
              <Link to={`/sales/${order.id}`} style={{ textDecoration: "underline", textUnderlineOffset: "2px" }}>
                {order.orderCode}
              </Link>
              {order.itemsSummary && (
                <small style={{ color: "#475467", display: "block" }}>{order.itemsSummary}</small>
              )}
              {(order.returnCount ?? 0) > 0 && (
                <small style={{ color: "#b54708", fontWeight: 600 }}>Có đổi/trả ({order.returnCount})</small>
              )}
            </td>
            <td>{order.customer?.name || "Khách vãng lai"}</td>
            <td>
              <span>{formatDateTimeVi(order.createdAt)}</span>
              {order.cashier?.fullName && (
                <small style={{ color: "#667085", display: "block" }}>TN: {order.cashier.fullName}</small>
              )}
            </td>
            <td><SaleStatus value={order.status} /></td>
            <td>
              <strong>{formatVnd(order.totalNetAmount)}</strong>
              {returned > 0 && (
                <small style={{ color: "#b54708", fontWeight: 600, display: "block" }}>
                  Sau hoàn: {formatVnd(netAfterReturn)}
                </small>
              )}
            </td>
            <td>{order.orderPayments.map(p => paymentLabel(p.paymentMethod)).join(", ") || "—"}</td>
            <td>
              <div style={{ display: "inline-flex", alignItems: "center", gap: "10px", whiteSpace: "nowrap" }}>
                <Link to={`/sales/${order.id}`} title="Xem chi tiết đơn" style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
                  <Eye size={14} /> Xem
                </Link>
                {order.status === "COMPLETED" && can("orders.create") && (
                  <Link
                    to={`/sales/returns?orderCode=${encodeURIComponent(order.orderCode)}`}
                    style={{ display: "inline-flex", alignItems: "center", gap: "4px", color: "#b54708", fontWeight: 600 }}
                  >
                    <RotateCcw size={14} /> Đổi / Trả
                  </Link>
                )}
              </div>
            </td>
          </tr>;
        })}</tbody>
      </table>
      {!result.data.items.length && <Empty><ShoppingBag size={30} className="sales-empty-icon" />Chưa có đơn bán phù hợp.</Empty>}
      </div>
      <Pager data={result.data} page={page} setPage={value => {
        const next = new URLSearchParams(params);
        next.set("page", String(value));
        setParams(next);
      }} />
    </>}
  </>;
}

function Customers() {
  const { can } = usePermissions();
  const [params] = useSearchParams();
  const [search, setSearch] = useState(params.get("search") || "");
  const [term, setTerm] = useState(params.get("search") || "");
  const [page, setPage] = useState(1);
  const result = useLoad(() => salesApi.customers({ search: term, page, pageSize: 20 }), [term, page]);
  const action = useAction();
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  return <>
    <Heading title="Khách hàng" description="Lưu thông tin khách để gắn vào đơn bán tại quầy." />
    <ErrorBox error={action.error} />
    {can("orders.create") && <section className="purchase-panel">
      <h3>Thêm khách hàng</h3>
      <form onSubmit={e => {
        e.preventDefault();
        void action.run(async () => {
          await salesApi.createCustomer(name, phone);
          setName("");
          setPhone("");
          setPage(1);
          setTerm("");
          setSearch("");
          result.reload();
        });
      }}>
        <fieldset className="purchase-filters" disabled={action.busy}>
          <Field label="Tên khách hàng"><input required maxLength={150} value={name} onChange={e => setName(e.target.value)} /></Field>
          <Field label="Số điện thoại"><input required type="tel" maxLength={20} value={phone} onChange={e => setPhone(e.target.value)} /></Field>
          <button className="purchase-primary">{action.busy ? "Đang lưu…" : "Thêm khách hàng"}</button>
        </fieldset>
      </form>
    </section>}
    <form className="purchase-filters" onSubmit={e => { e.preventDefault(); setTerm(search); setPage(1); }}>
      <Field label="Tìm khách hàng"><input maxLength={255} value={search} onChange={e => setSearch(e.target.value)} placeholder="Tên hoặc số điện thoại" /></Field>
      <button>Tìm kiếm</button>
    </form>
    <ErrorBox error={result.error} />
    {result.error && <button onClick={result.reload}>Thử lại</button>}
    {result.loading ? <Empty>Đang tải khách hàng…</Empty> : result.data && <>
      <div className="purchase-table"><table>
        <thead><tr><th>Tên khách hàng</th><th>Số điện thoại</th></tr></thead>
        <tbody>{result.data.items.map(customer => <tr key={customer.id}><td>{customer.name}</td><td>{customer.phone}</td></tr>)}</tbody>
      </table>
      {!result.data.items.length && <Empty>Chưa có khách hàng phù hợp.</Empty>}
      </div>
      <Pager data={result.data} page={page} setPage={setPage} />
    </>}
  </>;
}
