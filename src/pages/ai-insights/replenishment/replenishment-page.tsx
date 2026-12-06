import { useEffect, useMemo, useRef, useState } from "react";
import { Search } from "lucide-react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";

import { aiInsightsApi, type ReplenishmentItem, type ReplenishmentSupplierOption, type Urgency } from "@/api/ai-insights";
import { AppLayout } from "@/components/layout/app-layout";
import { usePermissions } from "@/hooks/use-permissions";
import { displayDate } from "@/pages/business-data/shared";
import { ErrorBox, money, useAction } from "@/pages/purchases/shared";
import { readShowHidden, writeShowHidden, isHidden, shopToday } from "../hide-utils";
import { useRefreshable } from "../use-refreshable";
import { SEVERITY_LABELS } from "../today/labels";
import { formatDate } from "../today/describe-finding";
import { isCovered, isOrderable, needsAction } from "../supply/supply-text";
import { CartBar } from "./cart-bar";
import { cartLines, type CartEntry } from "./cart";
import { ItemCard } from "./item-card";
import { ItemDetail } from "./item-detail";
import { ReviewDialog, toOrderInputs } from "./review-dialog";
import "@/pages/purchases/purchases.css";
import "@/pages/business-data/business-data.css";
import "../ai-insights.css";
import "../today/today.css";
import "./replenishment.css";

const URGENCY_HINTS: Record<Urgency, string> = { CRITICAL: "Cần xem xét trước", HIGH: "Cần chú ý sớm", MEDIUM: "Nên theo dõi", LOW: "Chưa cần ưu tiên cao" };
const HIDDEN_WARNINGS = new Set(["FORECAST_UNAVAILABLE", "FORECAST_SYNTHETIC_MODEL"]);

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

function Workspace() {
  const { can } = usePermissions();
  const canManage = can("ai_insights.manage");
  const canOrder = canManage && can("inventory.receive");
  // The purchases page needs both; without them the owner stays here and is shown the order codes.
  const canOpenPurchases = can("inventory.read") && can("finance.read");
  const action = useAction();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [showHidden, setShowHidden] = useState(readShowHidden);
  // Hidden suggestions are always read and only left out of the view here, so the switch never waits for the server.
  const list = useRefreshable(() => aiInsightsApi.replenishment({ includeHidden: true }), []);
  const [picked, setPicked] = useState<Record<string, CartEntry>>({});
  const [search, setSearch] = useState("");
  const [urgency, setUrgency] = useState<Urgency | "">("");
  const [bySupplier, setBySupplier] = useState(false);
  const [detail, setDetail] = useState<ReplenishmentItem | null>(null);
  const [reviewing, setReviewing] = useState(false);
  const [notice, setNotice] = useState<string[]>([]);
  const [coveredOpen, setCoveredOpen] = useState(false);

  // Links from "Cảnh báo & ưu tiên" arrive with ?variant=<id>: that product's suggestion is marked and scrolled to.
  const linkedVariant = params.get("variant");
  const [linked, setLinked] = useState<string | null>(linkedVariant);
  useEffect(() => { setLinked(linkedVariant); }, [linkedVariant]);
  const linkedItem = linked ? list.data?.items.find((entry) => entry.variantId === linked) ?? null : null;
  const linkedId = linkedItem?.id ?? null;
  const clearLinked = () => {
    if (linked === null) return;
    setLinked(null);
    if (params.has("variant")) {
      const next = new URLSearchParams(params);
      next.delete("variant");
      setParams(next, { replace: true });
    }
  };

  // The marked suggestion always stays in the list, even when it is hidden or the filters would leave it out.
  const items = (list.data?.items ?? []).filter((item) => showHidden || item.hiddenUntil === null || item.id === linkedId);
  const summary = list.data?.summary;
  const forecastReady = list.data?.forecastReady ?? false;
  const pending = useMemo(() => items.filter(isOrderable), [items]);
  const needle = search.trim().toLocaleLowerCase("vi");
  const visibleItems = items.filter((item) => item.id === linkedId || (
    (!urgency || (needsAction(item) && item.urgency === urgency)) &&
    (!needle || item.productName.toLocaleLowerCase("vi").includes(needle) || item.sku.toLocaleLowerCase("vi").includes(needle))));
  const visibleOrderable = visibleItems.filter((item) => isOrderable(item) && item.supplierId);
  // Products that stock or the orders on the way already cover wait in their own list; nothing is left to order.
  const activeVisible = visibleItems.filter((item) => !isCovered(item));
  const coveredVisible = visibleItems.filter(isCovered);
  const allVisibleSelected = visibleOrderable.length > 0 && visibleOrderable.every((item) => item.id in picked);
  const lines = useMemo(() => cartLines(pending, picked), [pending, picked]);
  const visibleIds = new Set(visibleItems.map((item) => item.id));
  const hiddenSelected = lines.filter((line) => !visibleIds.has(line.item.id)).length;
  const dataWarnings = list.data?.warnings.filter((warning) => !HIDDEN_WARNINGS.has(warning.code)) ?? [];
  const hiddenCount = summary?.hiddenCount ?? 0;

  const toggleHidden = (value: boolean) => { writeShowHidden(value); setShowHidden(value); };

  const groups = useMemo(() => {
    if (!bySupplier) return [{ key: "all", name: null as string | null, items: activeVisible }];
    const map = new Map<string, { key: string; name: string | null; items: ReplenishmentItem[] }>();
    for (const item of activeVisible) {
      const key = item.supplierId ?? "none";
      const group = map.get(key) ?? { key, name: item.supplierName, items: [] };
      group.items.push(item);
      map.set(key, group);
    }
    return [...map.values()].sort((a, b) => Number(a.key === "none") - Number(b.key === "none") || (a.name ?? "").localeCompare(b.name ?? "", "vi"));
  }, [bySupplier, activeVisible]);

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

  // The marked suggestion is brought to the middle of the screen once; a refresh of the list does not pull the page back.
  // A covered one waits in the collapsed list, so that list is opened first.
  const linkedCovered = linkedItem ? isCovered(linkedItem) : false;
  const scrolledTo = useRef<string | null>(null);
  useEffect(() => { if (linkedCovered) setCoveredOpen(true); }, [linkedCovered, linkedId]);
  useEffect(() => {
    if (!linkedId || scrolledTo.current === linkedId || (linkedCovered && !coveredOpen)) return;
    const row = document.getElementById(`rp-row-${linkedId}`);
    if (!row) return;
    scrolledTo.current = linkedId;
    row.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [linkedId, linkedCovered, coveredOpen, list.data]);

  const createOrders = (confirmed: boolean) => action.run(async () => {
    setNotice([]);
    const result = await aiInsightsApi.createOrders(toOrderInputs(lines), confirmed);
    setPicked({});
    setReviewing(false);
    if (canOpenPurchases) {
      // The owner lands on the order list with the new orders marked, so it is clear the system created them.
      navigate(`/purchases?created=${result.orders.map((order) => order.id).join(",")}`);
      return;
    }
    setNotice(result.orders.map((order) => order.poCode));
    list.reload();
  });

  // Hiding only changes how a suggestion is shown: it keeps updating and moves to the end of the list.
  const hide = (item: ReplenishmentItem, days: number) => action.run(async () => {
    await aiInsightsApi.hide({ variantId: item.variantId, group: "out_of_stock", days });
    if (item.variantId === linked) clearLinked();
    setPicked((current) => { const next = { ...current }; delete next[item.id]; return next; });
    setDetail(null);
    list.reload();
  });
  const unhide = (item: ReplenishmentItem) => action.run(async () => {
    if (item.hideId) await aiInsightsApi.unhide(item.hideId);
    setDetail(null);
    list.reload();
  });

  const card = (item: ReplenishmentItem) => (
    <ItemCard busy={action.busy} canManage={canManage} canOrder={canOrder} entry={picked[item.id]} forecastReady={forecastReady} item={item} key={item.id} linked={item.id === linkedId} onHide={(entry, days) => void hide(entry, days)} onOpen={openDetail} onQty={setQty} onSupplier={setSupplier} onToggle={toggle} onUnhide={(entry) => void unhide(entry)} />
  );

  return (
    <main className="bd-page replenishment-page">
      <header className="ai-header">
        <div className="ai-header-main">
          <h1>Gợi ý nhập hàng</h1>
          <p>Xem mặt hàng nên cân nhắc nhập thêm, vì sao, số lượng và chi phí dự kiến. Bạn có thể chỉnh số lượng, đổi nhà cung cấp rồi tạo đơn đặt mua.</p>
          <p className="bd-range-caption">Gợi ý chỉ để tham khảo; hãy kiểm tra tồn kho, đơn đang đặt và kế hoạch bán trước khi quyết định.</p>
        </div>
      </header>

      {!reviewing && <ErrorBox error={action.error || list.error} />}
      {linked && list.data && !linkedItem && (
        <div className="bd-notice warning" role="status">
          Chưa có gợi ý nhập cho mặt hàng bạn chọn. Có thể hàng chưa cần nhập thêm hoặc hệ thống chưa dự báo được. <Link to="/app/today">Về Cảnh báo &amp; ưu tiên</Link>
        </div>
      )}
      {list.data && !forecastReady && (
        <div className="bd-notice warning" role="status">
          Dự báo chưa cập nhật hoặc dịch vụ dự báo không khả dụng. Các gợi ý bên dưới có thể đã cũ; hãy phân tích lại trước khi tạo đơn.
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
          Đã tạo {notice.length} đơn đặt mua: {notice.join(", ")}. Hãy liên hệ nhà cung cấp để xác nhận đơn.
        </div>
      )}
      {summary && summary.noSupplierCount > 0 && (
        <div className="bd-notice warning" role="status">{summary.noSupplierCount} mặt hàng chưa có nhà cung cấp nên chưa thể tạo đơn. <Link to="/purchases/suppliers">Thêm sản phẩm vào danh sách của nhà cung cấp</Link> rồi phân tích lại.</div>
      )}
      {pending.some((item) => item.unitCost === 0) && <div className="bd-notice warning" role="status">Có sản phẩm có giá nhập bằng 0. Hãy kiểm tra giá trước khi quyết định; chi phí dự kiến có thể chưa đầy đủ.</div>}

      {list.loading && <div className="bd-notice" role="status">Đang tải gợi ý nhập hàng…</div>}
      {list.refreshing && <p className="bd-range-caption" role="status">Đang cập nhật…</p>}
      {summary && <section className="ai-workspace">
        <div className="ai-priority-intro">
          <div><h2>Những mặt hàng cần cân nhắc</h2><p>{list.data?.forecastAsOf ? `Dự báo dựa trên số bán đến hết ${displayDate(list.data.forecastAsOf)}. ` : ""}{items.some((item) => item.supply) ? "Tồn kho và đơn đang về được đọc trực tiếp khi bạn mở trang, nên số lượng cần nhập đã trừ hàng bạn vừa đặt." : "Tồn kho là số liệu tại lần phân tích, không phải tồn hiện tại."}</p></div>
          <p>{forecastReady ? "Chọn mức ưu tiên để xem các gợi ý đang chờ." : "Các mức ưu tiên có thể đã cũ; chọn một mức để xem gợi ý đang chờ."}</p>
        </div>
        <div className="ai-kpis">
          <div className="ai-kpi"><span>Gợi ý đang chờ</span><strong>{summary.pendingCount} mã hàng</strong><small>Còn cần nhập thêm{hiddenCount > 0 ? ` · ${hiddenCount} đã ẩn, không tính` : ""}{(summary.coveredCount ?? 0) > 0 ? ` · ${summary.coveredCount} đã đủ hàng` : ""}</small></div>
          <div className="ai-kpi"><span>Tạm tính nếu nhập tất cả</span><strong>{money(summary.pendingAmount)}</strong><small>Theo giá nhà cung cấp hoặc giá vốn nếu chưa có; chưa gồm phí khác</small></div>
          {(["CRITICAL", "HIGH", "MEDIUM", "LOW"] as Urgency[]).map((key) => (
            <button aria-pressed={urgency === key} className={`ai-sev-card ${key.toLowerCase()}${urgency === key ? " active" : ""}`} key={key} onClick={() => { setUrgency(urgency === key ? "" : key); clearLinked(); }} type="button">
              <span>{SEVERITY_LABELS[key]}</span><strong>{summary.byUrgency[key] ?? 0}</strong><small>{URGENCY_HINTS[key]}</small>
            </button>
          ))}
        </div>

        <div className="ai-list-panel rp-panel">
          {linkedItem && (
            <div className="rp-linked-note" role="status">
              <p>
                Đã đánh dấu <strong>{linkedItem.productName}</strong> từ cảnh báo bạn vừa xem.{" "}
                {isHidden(linkedItem.hiddenUntil, shopToday()) && linkedItem.hiddenUntil ? `Gợi ý này đang ẩn đến ${formatDate(linkedItem.hiddenUntil)}; hệ thống vẫn cập nhật nó. ` : ""}
                {linkedCovered ? "Mặt hàng này đã đủ hàng nên không còn số lượng cần nhập thêm."
                  : canOrder && isOrderable(linkedItem) ? "Chọn mặt hàng, chỉnh số lượng rồi tạo đơn nếu bạn muốn nhập."
                    : "Bạn có thể xem căn cứ của gợi ý này."}
              </p>
              <button onClick={clearLinked} type="button">Bỏ đánh dấu</button>
            </div>
          )}
          <div className="td-toolbar">
            {hiddenCount > 0 || !showHidden ? (
              <label className="td-show-hidden">
                <input checked={showHidden} onChange={(event) => toggleHidden(event.target.checked)} type="checkbox" />
                Hiện gợi ý đã ẩn{hiddenCount > 0 ? ` (${hiddenCount})` : ""}
              </label>
            ) : <span />}
            <div className="td-toolbar-side">
              <label className="td-search"><Search aria-hidden="true" size={15} /><input aria-label="Tìm sản phẩm hoặc mã hàng" onChange={(event) => { setSearch(event.target.value); clearLinked(); }} placeholder="Tìm sản phẩm hoặc mã hàng…" value={search} /></label>
              <label className="rp-toggle"><input checked={bySupplier} onChange={(event) => setBySupplier(event.target.checked)} type="checkbox" /> Nhóm theo nhà cung cấp</label>
              {urgency && <button className="ai-chip" onClick={() => { setUrgency(""); clearLinked(); }} type="button">Xem tất cả mức ưu tiên</button>}
            </div>
          </div>
          {canOrder && visibleOrderable.length > 0 && (
            <label className="rp-select-all">
              <input aria-label="Chọn tất cả mặt hàng đang hiển thị" checked={allVisibleSelected} disabled={!forecastReady || action.busy} onChange={toggleAll} type="checkbox" />
              Chọn tất cả {fmt(visibleOrderable.length)} mặt hàng đang hiển thị
            </label>
          )}
          {!canOrder && visibleItems.length > 0 && <p className="bd-range-caption">Bạn có thể xem căn cứ của từng gợi ý; việc tạo đơn cần quyền quản lý nhập hàng.</p>}

          {visibleItems.length > 0 ? <>
            {groups.map((group) => (
              <div className="rp-group" key={group.key}>
                {bySupplier && <h3 className="rp-group-title">{group.name ?? "Chưa có nhà cung cấp"} <small>{group.items.length} mặt hàng · gợi ý khoảng {money(group.items.reduce((sum, item) => sum + item.amount, 0))}</small></h3>}
                <div className="rp-list">{group.items.map(card)}</div>
              </div>
            ))}
            {coveredVisible.length > 0 && (
              <details className="td-covered" onToggle={(event) => setCoveredOpen(event.currentTarget.open)} open={coveredOpen}>
                <summary>Đã có đơn hoặc tồn đủ hàng ({coveredVisible.length.toLocaleString("vi-VN")})</summary>
                <p className="td-section-note">Hàng đang về hoặc tồn kho hiện đã đủ cho các mặt hàng này, nên không còn số lượng cần nhập thêm.</p>
                <div className="rp-list">{coveredVisible.map(card)}</div>
              </details>
            )}
          </> : (
            <div className="bd-empty-state compact">
              <h3>{items.length ? "Không có mặt hàng phù hợp" : "Chưa có gợi ý nhập hàng"}</h3>
              <p>{items.length ? "Thử đổi từ khóa hoặc mức ưu tiên." : "Điều này không đảm bảo cửa hàng không có rủi ro. Hãy xem lưu ý dữ liệu hoặc chạy lại phân tích ở trang Cảnh báo & ưu tiên."}</p>
            </div>
          )}
        </div>
      </section>}

      <CartBar busy={action.busy} forecastReady={forecastReady} hiddenCount={hiddenSelected} lines={lines} onClear={() => setPicked({})} onReview={() => { setNotice([]); setReviewing(true); }} />
      <ReviewDialog busy={action.busy} error={action.error} lines={lines} onClose={() => setReviewing(false)} onConfirm={(acknowledged) => void createOrders(acknowledged)} open={reviewing} />
      <ItemDetail busy={action.busy} canManage={canManage} error={action.error} forecastReady={forecastReady} item={detail} onClose={() => setDetail(null)} onHide={(item, days) => void hide(item, days)} onUnhide={(item) => void unhide(item)} />
    </main>
  );
}

export function ReplenishmentPage() {
  return <AppLayout contentClassName="ai-insights-content"><Workspace /></AppLayout>;
}
