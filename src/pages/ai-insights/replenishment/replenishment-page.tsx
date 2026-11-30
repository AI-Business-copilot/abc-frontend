import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Link, useSearchParams } from "react-router-dom";

import { aiInsightsApi, type ReplenishmentItem, type ReplenishmentSupplierOption, type Urgency } from "@/api/ai-insights";
import { AppLayout } from "@/components/layout/app-layout";
import { usePermissions } from "@/hooks/use-permissions";
import { displayDate } from "@/pages/business-data/shared";
import { ErrorBox, money, useAction, useLoad } from "@/pages/purchases/shared";
import { SEVERITY_LABELS } from "../today/labels";
import { CartBar } from "./cart-bar";
import { cartLines, type CartEntry } from "./cart";
import { ItemCard } from "./item-card";
import { ItemDetail } from "./item-detail";
import { ReviewDialog, toDraftInputs } from "./review-dialog";
import "@/pages/purchases/purchases.css";
import "@/pages/business-data/business-data.css";
import "../ai-insights.css";
import "../today/today.css";
import "./replenishment.css";

type Tab = "pending" | "drafts" | "dismissed";
const TABS: Array<{ value: Tab; label: string }> = [
  { value: "pending", label: "Cần nhập" },
  { value: "drafts", label: "Đã tạo đơn nháp" },
  { value: "dismissed", label: "Đã ẩn" },
];
const URGENCY_HINTS: Record<Urgency, string> = { CRITICAL: "Cần xem xét trước", HIGH: "Cần chú ý sớm", MEDIUM: "Nên theo dõi", LOW: "Chưa cần ưu tiên cao" };
const HIDDEN_WARNINGS = new Set(["FORECAST_UNAVAILABLE", "FORECAST_SYNTHETIC_MODEL"]);
const TAB_STATUS: Record<Tab, ReplenishmentItem["status"]> = { pending: "PENDING", drafts: "ORDERED", dismissed: "DISMISSED" };

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const isTab = (value: string | null): value is Tab => TABS.some((tab) => tab.value === value);

function Workspace() {
  const { can } = usePermissions();
  const canManage = can("ai_insights.manage");
  const canOrder = canManage && can("inventory.receive");
  const action = useAction();
  const [params] = useSearchParams();
  const [tab, setTab] = useState<Tab>(() => { const value = params.get("tab"); return isTab(value) ? value : "pending"; });
  const list = useLoad(() => aiInsightsApi.replenishment(), []);
  const dismissed = useLoad(() => (tab === "dismissed" ? aiInsightsApi.replenishment("DISMISSED") : Promise.resolve(null)), [tab]);
  const [picked, setPicked] = useState<Record<string, CartEntry>>({});
  const [search, setSearch] = useState("");
  const [urgency, setUrgency] = useState<Urgency | "">("");
  const [bySupplier, setBySupplier] = useState(false);
  const [detail, setDetail] = useState<ReplenishmentItem | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [notice, setNotice] = useState<{ code: string; id: string }[]>([]);
  const [linkedMissing, setLinkedMissing] = useState(false);

  const items = list.data?.items ?? [];
  const shown = tab === "dismissed" ? dismissed.data?.items ?? [] : items;
  const inTab = shown.filter((item) => item.status === TAB_STATUS[tab]);
  const summary = list.data?.summary;
  const forecastReady = list.data?.forecastReady ?? false;
  const pending = useMemo(() => items.filter((item) => item.status === "PENDING"), [items]);
  const needle = search.trim().toLocaleLowerCase("vi");
  const visibleItems = inTab.filter((item) =>
    (!urgency || (item.status === "PENDING" && item.urgency === urgency)) &&
    (!needle || item.productName.toLocaleLowerCase("vi").includes(needle) || item.sku.toLocaleLowerCase("vi").includes(needle)));
  const visibleOrderable = visibleItems.filter((item) => item.status === "PENDING" && item.supplierId);
  const allVisibleSelected = visibleOrderable.length > 0 && visibleOrderable.every((item) => item.id in picked);
  const lines = useMemo(() => cartLines(pending, picked), [pending, picked]);
  const visibleIds = new Set(visibleItems.map((item) => item.id));
  const hiddenSelected = lines.filter((line) => !visibleIds.has(line.item.id)).length;
  const dataWarnings = list.data?.warnings.filter((warning) => !HIDDEN_WARNINGS.has(warning.code)) ?? [];

  const groups = useMemo(() => {
    if (!bySupplier) return [{ key: "all", name: null as string | null, items: visibleItems }];
    const map = new Map<string, { key: string; name: string | null; items: ReplenishmentItem[] }>();
    for (const item of visibleItems) {
      const key = item.supplierId ?? "none";
      const group = map.get(key) ?? { key, name: item.supplierName, items: [] };
      group.items.push(item);
      map.set(key, group);
    }
    return [...map.values()].sort((a, b) => Number(a.key === "none") - Number(b.key === "none") || (a.name ?? "").localeCompare(b.name ?? "", "vi"));
  }, [bySupplier, visibleItems]);

  const toggle = (item: ReplenishmentItem) => setPicked((current) => {
    const next = { ...current };
    if (item.id in next) delete next[item.id];
    else next[item.id] = { qty: item.suggestedQty };
    return next;
  });
  const setQty = (item: ReplenishmentItem, qty: number) => setPicked((current) => ({ ...current, [item.id]: { ...current[item.id], qty } }));
  const setSupplier = (item: ReplenishmentItem, supplier: ReplenishmentSupplierOption | undefined, qty: number) =>
    setPicked((current) => ({ ...current, [item.id]: { qty, supplier } }));
  const toggleAll = () => setPicked((current) => {
    const next = { ...current };
    for (const item of visibleOrderable) {
      if (allVisibleSelected) delete next[item.id];
      else if (!(item.id in next)) next[item.id] = { qty: item.suggestedQty };
    }
    return next;
  });

  const openDetail = (item: ReplenishmentItem) => { setDetail(item); };

  // Links from "Cảnh báo & ưu tiên" arrive with ?variant=<id>: open that product's evidence straight away.
  const linkedVariant = params.get("variant");
  const linkedHandled = useRef<string | null>(null);
  useEffect(() => {
    if (!linkedVariant || linkedHandled.current === linkedVariant || !list.data) return;
    linkedHandled.current = linkedVariant;
    const match = list.data.items.find((entry) => entry.variantId === linkedVariant);
    if (match) setDetail(match);
    else setLinkedMissing(true);
  }, [linkedVariant, list.data]);

  const createDrafts = () => action.run(async () => {
    setNotice([]);
    const result = await aiInsightsApi.createDraftOrders(toDraftInputs(lines));
    setNotice(result.orders.map((order) => ({ code: order.poCode, id: order.id })));
    setPicked({});
    setReviewing(false);
    list.reload();
  });

  const dismiss = (item: ReplenishmentItem, snoozeDays?: number) => action.run(async () => {
    await aiInsightsApi.setReplenishmentStatus(item.id, { status: "DISMISSED", snoozeDays });
    setPicked((current) => { const next = { ...current }; delete next[item.id]; return next; });
    setDetail(null);
    list.reload();
    dismissed.reload();
  });

  const card = (item: ReplenishmentItem) => (
    <ItemCard busy={action.busy} canOrder={canOrder} entry={picked[item.id]} forecastReady={forecastReady} item={item} key={item.id} onOpen={openDetail} onQty={setQty} onSupplier={setSupplier} onToggle={toggle} />
  );

  return (
    <main className="bd-page replenishment-page">
      <header className="ai-header">
        <div className="ai-header-main">
          <h1>Gợi ý nhập hàng</h1>
          <p>Xem mặt hàng nên cân nhắc nhập thêm, vì sao, số lượng và chi phí dự kiến. Bạn có thể chỉnh số lượng, đổi nhà cung cấp rồi tạo đơn nháp.</p>
          <p className="bd-range-caption">Gợi ý chỉ để tham khảo; hãy kiểm tra tồn kho, đơn đang đặt và kế hoạch bán trước khi quyết định.</p>
        </div>
      </header>

      {!reviewing && <ErrorBox error={action.error || list.error || dismissed.error} />}
      {linkedMissing && <div className="bd-notice warning" role="status">Mặt hàng bạn chọn hiện chưa có gợi ý nhập. Có thể hệ thống chưa dự báo được hoặc hàng chưa cần nhập thêm.</div>}
      {list.data && !forecastReady && (
        <div className="bd-notice warning" role="status">
          Dự báo chưa cập nhật hoặc dịch vụ dự báo không khả dụng. Các gợi ý bên dưới có thể đã cũ; hãy phân tích lại trước khi tạo đơn nháp.
          {list.data.forecastAsOf ? ` Dữ liệu dự báo gần nhất đến hết ${displayDate(list.data.forecastAsOf)}.` : ""}
        </div>
      )}
      {dataWarnings.length > 0 && <details className="ai-data-warnings">
        <summary>Có {dataWarnings.length} lưu ý về dữ liệu có thể ảnh hưởng đến gợi ý</summary>
        <ul>{dataWarnings.map((warning, index) => <li key={`${warning.code}-${index}`}>{warning.code === "FORECAST_OVERDUE_PO" ?
          `${warning.count ? `${warning.count} đơn hàng đang về đã quá hạn` : "Có đơn hàng đang về đã quá hạn"}. Khi tính gợi ý, hệ thống giả định hàng về sớm nhất vào ngày sau lần phân tích, chưa được nhà cung cấp xác nhận.` :
          warning.message}</li>)}</ul>
      </details>}
      {notice.length > 0 && (
        <div className="bd-notice success" role="status">
          Đã tạo {notice.length} đơn nháp: {notice.map((order, index) => <span key={order.id}>{index > 0 ? ", " : ""}
            <Link to={`/purchases/${order.id}`}>Mở đơn nhập hàng {order.code}</Link></span>)}.
          Mở đơn để kiểm tra và bấm “Xác nhận đặt hàng”.
        </div>
      )}
      {summary && summary.noSupplierCount > 0 && (
        <div className="bd-notice warning" role="status">{summary.noSupplierCount} mặt hàng chưa có nhà cung cấp nên chưa thể tạo đơn. <Link to="/purchases/suppliers">Thêm sản phẩm vào danh sách của nhà cung cấp</Link> rồi phân tích lại.</div>
      )}
      {pending.some((item) => item.unitCost === 0) && <div className="bd-notice warning" role="status">Có sản phẩm có giá nhập bằng 0. Hãy kiểm tra giá trước khi quyết định; chi phí dự kiến có thể chưa đầy đủ.</div>}

      {list.loading && <div className="bd-notice" role="status">Đang tải gợi ý nhập hàng…</div>}
      {summary && <section className="ai-workspace">
        <div className="ai-priority-intro">
          <div><h2>Những mặt hàng cần cân nhắc</h2><p>{list.data?.forecastAsOf ? `Dữ liệu của dự báo gần nhất đến hết ${displayDate(list.data.forecastAsOf)}. ` : ""}Tồn kho là số liệu tại lần phân tích, không phải tồn hiện tại.</p></div>
          <p>{forecastReady ? "Chọn mức ưu tiên để xem các gợi ý đang chờ." : "Các mức ưu tiên có thể đã cũ; chọn một mức để xem gợi ý đang chờ."}</p>
        </div>
        <div className="ai-kpis">
          <div className="ai-kpi"><span>Gợi ý đang chờ</span><strong>{summary.pendingCount} mã hàng</strong><small>Chưa tạo đơn nháp</small></div>
          <div className="ai-kpi"><span>Tạm tính nếu nhập tất cả</span><strong>{money(summary.pendingAmount)}</strong><small>Theo giá nhà cung cấp hoặc giá vốn nếu chưa có; chưa gồm phí khác</small></div>
          {(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as Urgency[]).map((key) => (
            <button aria-pressed={urgency === key} className={`ai-sev-card ${key.toLowerCase()}${urgency === key ? " active" : ""}`} key={key} onClick={() => { setTab("pending"); setUrgency(urgency === key ? "" : key); }} type="button">
              <span>{SEVERITY_LABELS[key]}</span><strong>{summary.byUrgency[key] ?? 0}</strong><small>{URGENCY_HINTS[key]}</small>
            </button>
          ))}
        </div>

        <div className="ai-list-panel rp-panel">
          <div className="td-toolbar">
            <div className="ai-chips" role="group" aria-label="Nhóm gợi ý">
              {TABS.map((entry) => (
                <button aria-pressed={tab === entry.value} className={`ai-chip${tab === entry.value ? " active" : ""}`} key={entry.value} onClick={() => setTab(entry.value)} type="button">{entry.label}</button>
              ))}
            </div>
            <div className="td-toolbar-side">
              <label className="td-search"><Search aria-hidden="true" size={15} /><input aria-label="Tìm sản phẩm hoặc mã hàng" onChange={(event) => setSearch(event.target.value)} placeholder="Tìm sản phẩm hoặc mã hàng…" value={search} /></label>
              <label className="rp-toggle"><input checked={bySupplier} onChange={(event) => setBySupplier(event.target.checked)} type="checkbox" /> Nhóm theo nhà cung cấp</label>
              {urgency && <button className="ai-chip" onClick={() => setUrgency("")} type="button">Xem tất cả mức ưu tiên</button>}
            </div>
          </div>
          {canOrder && tab === "pending" && visibleOrderable.length > 0 && (
            <label className="rp-select-all">
              <input aria-label="Chọn tất cả mặt hàng đang hiển thị" checked={allVisibleSelected} disabled={!forecastReady || action.busy} onChange={toggleAll} type="checkbox" />
              Chọn tất cả {fmt(visibleOrderable.length)} mặt hàng đang hiển thị
            </label>
          )}
          {!canOrder && tab === "pending" && visibleItems.length > 0 && <p className="bd-range-caption">Bạn có thể xem căn cứ của từng gợi ý; việc tạo đơn nháp cần quyền quản lý nhập hàng.</p>}

          {dismissed.loading && tab === "dismissed" && <p className="bd-range-caption" role="status">Đang tải gợi ý đã ẩn…</p>}
          {visibleItems.length > 0 ? groups.map((group) => (
            <div className="rp-group" key={group.key}>
              {bySupplier && <h3 className="rp-group-title">{group.name ?? "Chưa có nhà cung cấp"} <small>{group.items.length} mặt hàng · gợi ý khoảng {money(group.items.reduce((sum, item) => sum + item.amount, 0))}</small></h3>}
              <div className="rp-list">{group.items.map(card)}</div>
            </div>
          )) : (
            <div className="bd-empty-state compact">
              <h3>{inTab.length ? "Không có mặt hàng phù hợp" : tab === "pending" ? "Chưa có gợi ý nhập hàng" : "Chưa có mặt hàng nào ở nhóm này"}</h3>
              <p>{inTab.length ? "Thử đổi từ khóa, mức ưu tiên hoặc nhóm gợi ý." : tab === "pending" ? "Điều này không đảm bảo cửa hàng không có rủi ro. Hãy xem lưu ý dữ liệu hoặc chạy lại phân tích ở trang Cảnh báo & ưu tiên." : "Các mặt hàng bạn đã tạo đơn nháp hoặc tạm ẩn sẽ hiện ở đây."}</p>
            </div>
          )}
        </div>
      </section>}

      <CartBar busy={action.busy} forecastReady={forecastReady} hiddenCount={hiddenSelected} lines={lines} onClear={() => setPicked({})} onReview={() => { setNotice([]); setReviewing(true); }} />
      <ReviewDialog busy={action.busy} error={action.error} lines={lines} onClose={() => setReviewing(false)} onConfirm={() => void createDrafts()} open={reviewing} />
      <ItemDetail busy={action.busy} canManage={canManage} error={action.error} forecastReady={forecastReady} item={detail} onClose={() => setDetail(null)} onDismiss={(item, days) => void dismiss(item, days)} />
    </main>
  );
}

export function ReplenishmentPage() {
  return <AppLayout contentClassName="ai-insights-content"><Workspace /></AppLayout>;
}
