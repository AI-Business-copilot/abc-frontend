import { useEffect, useRef, useState } from "react";
import { Search, Settings2, X } from "lucide-react";
import { useSearchParams, Navigate } from "react-router-dom";

import { aiInsightsApi, type Insight, type InsightGroup, type InsightSeverity, type SettingsScreen } from "@/api/ai-insights";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { usePermissions } from "@/hooks/use-permissions";
import { PaginationSize } from "@/pages/business-data/shared";
import { ErrorBox, money, useAction } from "@/pages/purchases/shared";
import { DataStatusBar, dataStatus } from "../data-status-bar";
import { isHidden, readShowHidden, shopToday, writeShowHidden } from "../hide-utils";
import { isCovered } from "../supply/supply-text";
import { useRefreshable } from "../use-refreshable";
import { ExpiredLotsPanel } from "./expired-lots-panel";
import { GoToAlertContext } from "./detail-parts";
import { FindingCard } from "./finding-card";
import { GroupCards, summarySentence } from "./group-cards";
import { filterInsights, withHide, withoutHide } from "./insight-filter";
import { GROUP_OF_TYPE, GROUP_ORDER, SEVERITY_LABELS, SEVERITY_ORDER } from "./labels";
import { ProductDetail } from "./product-detail";
import { SettingsDialog, type SettingsSaved } from "./settings-dialog";
import "@/pages/purchases/purchases.css";
import "@/pages/business-data/business-data.css";
import "../ai-insights.css";
import "./today.css";

const PRIORITY_COUNT = 5;
const SEARCH_DELAY_MS = 300;

// Capital tied up in products that already carry a Tồn dư/Bán chậm alert, as a share of all capital analyzed.
const CAPITAL_RISK_THRESHOLDS = { attention: 15, concern: 35 };
function capitalRiskTier(sharePct: number): { label: string; cls: "low" | "medium" | "high" } {
  if (sharePct > CAPITAL_RISK_THRESHOLDS.concern) return { label: "Đáng lo ngại", cls: "high" };
  if (sharePct >= CAPITAL_RISK_THRESHOLDS.attention) return { label: "Nên chú ý", cls: "medium" };
  return { label: "Bình thường", cls: "low" };
}

const isGroup = (value: string | null): value is InsightGroup => GROUP_ORDER.some((group) => group === value);

function TodayWorkspace() {
  const { can } = usePermissions();
  const canManage = can("ai_insights.manage");
  const [params] = useSearchParams();
  const action = useAction();
  const [group, setGroup] = useState<InsightGroup | "">(() => { const value = params.get("group"); return isGroup(value) ? value : ""; });
  const [severity, setSeverity] = useState<InsightSeverity | "">("");
  const [searchInput, setSearchInput] = useState(() => params.get("q") ?? "");
  const [search, setSearch] = useState(() => params.get("q") ?? "");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [detail, setDetail] = useState<Insight | null>(null);
  const [settings, setSettings] = useState<SettingsScreen | null>(null);
  const [notice, setNotice] = useState("");
  const [showHidden, setShowHidden] = useState(readShowHidden);
  // The alert the owner was sent to from another one ("Đi đến cảnh báo"), highlighted for a few seconds.
  const [focusId, setFocusId] = useState<string | null>(null);
  const scrolledTo = useRef<string | null>(null);

  const summary = useRefreshable(() => aiInsightsApi.summary(), []);
  // Every alert is read once and filtered here, so changing a filter or a page never waits for the server. Only when
  // there are too many alerts for that does the page fall back to asking the server for each filter and page.
  const everything = useRefreshable(() => aiInsightsApi.listAll(), []);
  const serverMode = everything.data?.truncated === true;
  const serverList = useRefreshable(
    () => aiInsightsApi.list({ group, severity, search, includeHidden: showHidden, page, pageSize }),
    [group, severity, search, showHidden, page, pageSize],
    { enabled: serverMode },
  );
  // A hide or unhide shows at once on the loaded alerts; the answer that follows replaces them.
  const [patched, setPatched] = useState<{ source: unknown; items: Insight[] } | null>(null);
  const loaded = everything.data && !serverMode ? (patched && patched.source === everything.data ? patched.items : everything.data.items) : [];
  const refresh = () => { summary.reload(); everything.reload(); if (serverMode) serverList.reload(); };
  const filtered = group !== "" || severity !== "" || search !== "";
  const today = shopToday();
  const matching = serverMode ? [] : filterInsights(loaded, { group, severity, search, showHidden }, today);
  const total = serverMode ? serverList.data?.total ?? 0 : matching.length;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const currentPage = Math.min(page, totalPages);
  const items = serverMode ? serverList.data?.items ?? [] : matching.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const listReady = serverMode ? serverList.data !== undefined : everything.data !== undefined;
  const listLoading = everything.loading || (serverMode && serverList.loading);
  const refreshing = everything.refreshing || serverList.refreshing || summary.refreshing;
  const listError = everything.error || serverList.error;
  const state = dataStatus(summary.data, summary.loading);
  const hasRun = summary.data?.latestRun != null;
  const hidden = summary.data?.hidden;

  const select = <T,>(setter: (value: T) => void) => (value: T) => { setter(value); setPage(1); };
  const toggleHidden = (value: boolean) => { writeShowHidden(value); setShowHidden(value); setPage(1); };

  // The search follows the typing after a short pause; Enter searches at once.
  const startSearch = (text: string) => { setSearch(text); setPage(1); };
  useEffect(() => {
    const text = searchInput.trim();
    if (text === search) return;
    const timer = setTimeout(() => startSearch(text), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  const runAnalysis = () => action.run(async () => {
    setNotice("");
    const result = await aiInsightsApi.run();
    setNotice(`Đã phân tích xong: ${result.findings} cảnh báo (${result.created} mới, ${result.resolved} đã hết).`);
    refresh();
  });

  // Hiding only changes how an alert is shown: it keeps updating and moves to the end of the list.
  const hide = (item: Insight, days: number) => action.run(async () => {
    const saved = await aiInsightsApi.hide({ variantId: item.variantId, group: GROUP_OF_TYPE[item.type], lotItemId: item.lotItemId, days });
    if (saved && everything.data && !serverMode) setPatched({ source: everything.data, items: withHide(loaded, saved, today) });
    setDetail(null);
    refresh();
  });
  const unhide = (item: Insight) => action.run(async () => {
    if (item.hideId) {
      await aiInsightsApi.unhide(item.hideId);
      if (everything.data && !serverMode) setPatched({ source: everything.data, items: withoutHide(loaded, item.hideId, today) });
    }
    setDetail(null);
    refresh();
  });

  // "Đi đến cảnh báo": close the alert being read, show the list the other one is in, on its page, and point at it.
  const goToAlert = ({ id, type, sku }: { id: string; type: Insight["type"]; sku: string }) => {
    setDetail(null);
    setSeverity("");
    setGroup(GROUP_OF_TYPE[type]);
    scrolledTo.current = null;
    if (serverMode) {
      // Without every alert at hand, the product's code narrows the list enough to find it.
      setSearchInput(sku);
      setSearch(sku);
      setPage(1);
      setFocusId(id);
      return;
    }
    const target = loaded.find((entry) => entry.id === id);
    if (!target) {
      setNotice("Cảnh báo này không còn trong danh sách hiện tại, có thể đã hết sau lần phân tích gần nhất.");
      return;
    }
    const showAll = showHidden || isHidden(target.hiddenUntil, today);
    const list = filterInsights(loaded, { group: GROUP_OF_TYPE[type], severity: "", search: "", showHidden: showAll }, today);
    const index = list.findIndex((entry) => entry.id === id);
    setSearchInput("");
    setSearch("");
    if (showAll !== showHidden) setShowHidden(true);
    setPage(index < 0 ? 1 : Math.floor(index / pageSize) + 1);
    setFocusId(id);
  };
  useEffect(() => {
    if (!focusId) return;
    const timer = setTimeout(() => setFocusId(null), 5000);
    return () => clearTimeout(timer);
  }, [focusId]);
  // Once the card is on screen (the list may still be loading), bring it into view once; inside the closed covered list it opens that first.
  useEffect(() => {
    if (!focusId || scrolledTo.current === focusId) return;
    const element = document.querySelector(`[data-insight-id="${focusId}"]`);
    if (!element) return;
    element.closest("details")?.setAttribute("open", "");
    element.scrollIntoView?.({ behavior: "smooth", block: "center" });
    scrolledTo.current = focusId;
  });

  // A lot was quarantined from an alert: say so, and read the alerts again so they show the new counts.
  const lotChanged = (message: string) => { setNotice(message); refresh(); };

  const openSettings = () => action.run(async () => setSettings(await aiInsightsApi.settings()));
  const settingsSaved = ({ message }: SettingsSaved) => {
    setSettings(null);
    setNotice(message);
    // The stock-risk thresholds apply right away, so the lists are read again whether or not an analysis ran.
    refresh();
  };

  // Stock-risk alerts that stock or orders on the way now cover are not an open problem; they wait in their own list.
  const coveredItems = items.filter(isCovered);
  const openItems = items.filter((item) => !isCovered(item));
  // The priority list holds only alerts that are not hidden; hidden ones follow at the end.
  const visibleItems = openItems.filter((item) => !isHidden(item.hiddenUntil, today));
  const showPriority = !filtered && currentPage === 1 && visibleItems.length > 0;
  const priorityItems = showPriority ? visibleItems.slice(0, PRIORITY_COUNT) : [];
  const restItems = showPriority ? openItems.filter((item) => !priorityItems.includes(item)) : openItems;
  const capital = summary.data?.capital;
  const card = (item: Insight) => <FindingCard busy={action.busy} focused={item.id === focusId} canManage={canManage} item={item} key={item.id} onHide={(entry, days) => void hide(entry, days)} onLotChanged={lotChanged} onOpen={setDetail} onUnhide={(entry) => void unhide(entry)} />;

  return (
    <main className="bd-page today-page">
      <header className="ai-header">
        <div className="ai-header-main">
          <h1>Cảnh báo & ưu tiên</h1>
          <p>Những việc cần chú ý để không hết hàng, không đọng vốn và không để hàng hết hạn. Mỗi cảnh báo đều có căn cứ từ số liệu bán hàng và tồn kho.</p>
        </div>
        {canManage && <div className="ai-header-side">
          <Button disabled={action.busy} onClick={() => void openSettings()} type="button" variant="outline"><Settings2 size={15} /> Cài đặt cảnh báo</Button>
        </div>}
      </header>

      {capital && capital.totalCapital > 0 && (() => {
        const tier = capitalRiskTier(capital.atRiskSharePct);
        return (
          <details className="ai-capital">
            <summary>Tổng quan vốn tồn kho · {money(capital.totalCapital)}</summary>
            <p>Số tiền đang nằm trong kho tính theo giá vốn, chỉ gồm sản phẩm đang hoạt động và đã đủ dữ liệu để phân tích.</p>
            <p className={`ai-capital-risk ${tier.cls}`}>
              <strong>{tier.label}:</strong> {capital.atRiskSharePct}% ({money(capital.atRiskCapital)}) vốn tồn kho đang nằm ở sản phẩm đang bị cảnh báo Tồn dư & bán chậm.
            </p>
            <p>
              Nhóm giữ nhiều vốn nhất: <strong>{capital.byCategory[0] ? `${capital.byCategory[0].category} (${money(capital.byCategory[0].capital)})` : "—"}</strong>;{" "}
              sản phẩm: <strong>{capital.topProducts[0] ? `${capital.topProducts[0].name} (${money(capital.topProducts[0].capital)})` : "—"}</strong>.
            </p>
          </details>
        );
      })()}

      <DataStatusBar busy={action.busy} canManage={canManage} loading={summary.loading} onRun={() => void runAnalysis()} summary={summary.data} />
      <ErrorBox error={action.error || summary.error || listError} />
      {(everything.stale || serverList.stale || summary.stale) && <p className="bd-range-caption" role="status">Chưa cập nhật được, đang hiển thị dữ liệu trước đó.</p>}
      {notice && <div className="bd-notice success" role="status">{notice}</div>}

      <section aria-labelledby="today-summary" className="td-summary-block">
        <h2 id="today-summary">{summary.data && hasRun ? summarySentence(summary.data) : "Chưa có kết quả phân tích để tóm tắt."}</h2>
        {summary.data && hasRun && summary.data.totalActive > 0 && <p>Một sản phẩm có thể có nhiều cảnh báo. Bấm một nhóm để xem chi tiết.</p>}
        {hidden && hidden.count > 0 && (
          <p className="td-hidden-note">
            {hidden.count.toLocaleString("vi-VN")} cảnh báo đã ẩn{(hidden.bySeverity.CRITICAL ?? 0) > 0 ? `, trong đó ${hidden.bySeverity.CRITICAL} khẩn cấp` : ""}. Cảnh báo ẩn vẫn được cập nhật và sẽ tự hiện lại sau số ngày bạn chọn.
          </p>
        )}
        <GroupCards active={group} onSelect={select(setGroup)} summary={hasRun ? summary.data : undefined} />
      </section>

      <section className="td-list">
        <div className="td-toolbar">
          <div className="td-priority-head">
            <h2 className="td-section-title">Ưu tiên hôm nay</h2>
            <p className="td-section-note">Những việc nên xem trước, xếp theo mức độ và giá trị bị ảnh hưởng. Hãy kiểm tra thực tế trước khi làm theo gợi ý.</p>
          </div>
          <div className="td-toolbar-side">
            {(hidden?.count ?? 0) > 0 || !showHidden ? (
              <label className="td-show-hidden">
                <input checked={showHidden} onChange={(event) => toggleHidden(event.target.checked)} type="checkbox" />
                Hiện cảnh báo đã ẩn{hidden && hidden.count > 0 ? ` (${hidden.count.toLocaleString("vi-VN")})` : ""}
              </label>
            ) : null}
            <form className="td-search" onSubmit={(event) => { event.preventDefault(); startSearch(searchInput.trim()); }}>
              <Search aria-hidden="true" size={15} />
              <input aria-label="Tìm sản phẩm hoặc mã hàng" maxLength={100} onChange={(event) => setSearchInput(event.target.value)} placeholder="Tìm sản phẩm hoặc mã hàng…" value={searchInput} />
              {searchInput && <button aria-label="Xóa nội dung tìm kiếm" className="td-search-clear" onClick={() => { setSearchInput(""); startSearch(""); }} type="button"><X aria-hidden="true" size={14} /></button>}
            </form>
            <select aria-label="Mức độ" onChange={(event) => select(setSeverity)(event.target.value as InsightSeverity | "")} value={severity}>
              <option value="">Mọi mức độ</option>
              {SEVERITY_ORDER.map((level) => <option key={level} value={level}>{SEVERITY_LABELS[level]}</option>)}
            </select>
            <PaginationSize onChange={select(setPageSize)} value={pageSize} />
          </div>
        </div>

        {listLoading && <p className="bd-range-caption" role="status">Đang tải cảnh báo…</p>}
        {refreshing && !listLoading && <p className="bd-range-caption" role="status">Đang cập nhật…</p>}
        {priorityItems.length > 0 && <div className="td-cards">{priorityItems.map(card)}</div>}
        {restItems.length > 0 && <>
          {showPriority && <h2 className="td-section-title">Các cảnh báo khác</h2>}
          <div className="td-cards">{restItems.map(card)}</div>
        </>}
        {coveredItems.length > 0 && (
          <details className="td-covered">
            <summary>Đã có đơn hoặc tồn đủ hàng ({coveredItems.length.toLocaleString("vi-VN")})</summary>
            <p className="td-section-note">Các sản phẩm này từng có cảnh báo hết hàng nhưng hàng đang về hoặc tồn kho hiện đã đủ. Chúng không tính vào số cảnh báo và sẽ biến mất sau lần phân tích tiếp theo.</p>
            <div className="td-cards">{coveredItems.map(card)}</div>
          </details>
        )}
        {listReady && total > 0 && <div className="bd-pagination"><Pagination onPageChange={setPage} page={currentPage} total={total} totalPages={totalPages} /></div>}

        {listReady && items.length === 0 && (
          <div className="bd-empty-state compact">
            {filtered
              ? <><h3>Không có cảnh báo nào ở bộ lọc này</h3><p>Thử đổi bộ lọc, hoặc bấm lại vào ô nhóm cảnh báo đang chọn để bỏ lọc.</p></>
              : state === "never" || !hasRun
                ? <><h3>Chưa có dữ liệu phân tích</h3><p>{canManage ? "Bấm “Phân tích lần đầu” ở thanh trạng thái phía trên." : "Hãy nhờ chủ cửa hàng chạy phân tích lần đầu."}</p></>
                : <><h3>Chưa phát hiện vấn đề nào cần chú ý</h3><p>Không có cảnh báo không có nghĩa là đã kiểm tra được mọi rủi ro; thiếu dữ liệu vẫn có thể làm bỏ sót.</p></>}
          </div>
        )}
      </section>

      <GoToAlertContext.Provider value={goToAlert}>
        <ProductDetail busy={action.busy} canManage={canManage} error={action.error} finding={detail} latestRun={summary.data?.latestRun ?? null} onClose={() => setDetail(null)} onLotChanged={lotChanged} onHide={(entry, days) => void hide(entry, days)} onUnhide={(entry) => void unhide(entry)} />
      </GoToAlertContext.Provider>
      <SettingsDialog onClose={() => setSettings(null)} onSaved={settingsSaved} screen={settings} />
    </main>
  );
}

export function TodayPage() {
  const { can } = usePermissions();
  // F10: guard im lang — thieu quyen thi ve `/app`, khong hien thong bao.
  if (!can("analytics.read") && !can("inventory.lot.read")) return <Navigate replace to="/app" />;
  return (
    <AppLayout contentClassName="ai-insights-content">
      {can("analytics.read") ? <TodayWorkspace /> : <StaffExpiryView />}
    </AppLayout>
  );
}

/** What staff see here: only the lots that have expired or reached their near-expiry mark, so they can deal with them quickly. */
function StaffExpiryView() {
  return (
    <main className="bd-page today-page">
      <header className="ai-header">
        <div className="ai-header-main">
          <h1>Lô hàng cận date và hết hạn cần xử lý</h1>
          <p>Lô đến mốc cận date: tạo phiếu trả nhà cung cấp nếu đủ điều kiện, nếu không thì cách ly khỏi kệ. Lô đã hết hạn: ngừng bán và lập phiếu hủy hàng.</p>
        </div>
      </header>
      <ExpiredLotsPanel />
    </main>
  );
}
