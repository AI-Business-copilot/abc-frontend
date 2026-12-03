import { useState } from "react";
import { Search, Settings2 } from "lucide-react";
import { useSearchParams } from "react-router-dom";

import { aiInsightsApi, type Insight, type InsightGroup, type InsightSettings, type InsightSeverity } from "@/api/ai-insights";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { usePermissions } from "@/hooks/use-permissions";
import { PaginationSize } from "@/pages/business-data/shared";
import { ErrorBox, money, useAction, useLoad } from "@/pages/purchases/shared";
import { DataStatusBar, dataStatus } from "../data-status-bar";
import { isHidden, readShowHidden, shopToday, writeShowHidden } from "../hide-utils";
import { isCovered } from "../supply/supply-text";
import { ExpiredLotsPanel } from "./expired-lots-panel";
import { FindingCard } from "./finding-card";
import { GroupCards, summarySentence } from "./group-cards";
import { BUCKET_LABELS, GROUP_INFO, GROUP_OF_TYPE, GROUP_ORDER, SEVERITY_LABELS, SEVERITY_ORDER } from "./labels";
import { ProductDetail } from "./product-detail";
import { SettingsDialog } from "./settings-dialog";
import "@/pages/purchases/purchases.css";
import "@/pages/business-data/business-data.css";
import "../ai-insights.css";
import "./today.css";

const PRIORITY_COUNT = 5;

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
  const [settings, setSettings] = useState<InsightSettings | null>(null);
  const [notice, setNotice] = useState("");
  const [showHidden, setShowHidden] = useState(readShowHidden);

  const summary = useLoad(() => aiInsightsApi.summary(), []);
  const list = useLoad(() => aiInsightsApi.list({ group, severity, search, includeHidden: showHidden, page, pageSize }), [group, severity, search, showHidden, page, pageSize]);
  const refresh = () => { summary.reload(); list.reload(); };
  const filtered = group !== "" || severity !== "" || search !== "";
  const totalPages = Math.max(1, Math.ceil((list.data?.total ?? 0) / pageSize));
  const state = dataStatus(summary.data, summary.loading);
  const hasRun = summary.data?.latestRun != null;
  const hidden = summary.data?.hidden;

  const select = <T,>(setter: (value: T) => void) => (value: T) => { setter(value); setPage(1); };
  const toggleHidden = (value: boolean) => { writeShowHidden(value); setShowHidden(value); setPage(1); };

  const runAnalysis = () => action.run(async () => {
    setNotice("");
    const result = await aiInsightsApi.run();
    setNotice(`Đã phân tích xong: ${result.findings} cảnh báo (${result.created} mới, ${result.resolved} đã hết).`);
    refresh();
  });

  // Hiding only changes how an alert is shown: it keeps updating and moves to the end of the list.
  const hide = (item: Insight, days: number) => action.run(async () => {
    await aiInsightsApi.hide({ variantId: item.variantId, group: GROUP_OF_TYPE[item.type], lotItemId: item.lotItemId, days });
    setDetail(null);
    refresh();
  });
  const unhide = (item: Insight) => action.run(async () => {
    if (item.hideId) await aiInsightsApi.unhide(item.hideId);
    setDetail(null);
    refresh();
  });

  const openSettings = () => action.run(async () => setSettings(await aiInsightsApi.settings()));
  const saveSettings = () => action.run(async () => {
    if (!settings) return;
    await aiInsightsApi.saveSettings(settings);
    setSettings(null);
    setNotice("Đã lưu ngưỡng cảnh báo. Ngưỡng mới được áp dụng ở lần phân tích tiếp theo.");
  });

  const items = list.data?.items ?? [];
  const today = shopToday();
  // Stock-risk alerts that stock or orders on the way now cover are not an open problem; they wait in their own list.
  const coveredItems = items.filter(isCovered);
  const openItems = items.filter((item) => !isCovered(item));
  // The priority list holds only alerts that are not hidden; hidden ones follow at the end.
  const visibleItems = openItems.filter((item) => !isHidden(item.hiddenUntil, today));
  const showPriority = !filtered && page === 1 && visibleItems.length > 0;
  const priorityItems = showPriority ? visibleItems.slice(0, PRIORITY_COUNT) : [];
  const restItems = showPriority ? openItems.filter((item) => !priorityItems.includes(item)) : openItems;
  const capital = summary.data?.capital;
  const card = (item: Insight) => <FindingCard busy={action.busy} canManage={canManage} item={item} key={item.id} onHide={(entry, days) => void hide(entry, days)} onOpen={setDetail} onUnhide={(entry) => void unhide(entry)} />;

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

      <DataStatusBar busy={action.busy} canManage={canManage} loading={summary.loading} onRun={() => void runAnalysis()} summary={summary.data} />
      <ErrorBox error={action.error || summary.error || list.error} />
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
          {(hidden?.count ?? 0) > 0 || !showHidden ? (
            <label className="td-show-hidden">
              <input checked={showHidden} onChange={(event) => toggleHidden(event.target.checked)} type="checkbox" />
              Hiện cảnh báo đã ẩn{hidden && hidden.count > 0 ? ` (${hidden.count.toLocaleString("vi-VN")})` : ""}
            </label>
          ) : <span />}
          <div className="td-toolbar-side">
            <form className="td-search" onSubmit={(event) => { event.preventDefault(); select(setSearch)(searchInput.trim()); }}>
              <Search aria-hidden="true" size={15} />
              <input aria-label="Tìm sản phẩm hoặc mã hàng" maxLength={100} onChange={(event) => setSearchInput(event.target.value)} placeholder="Tìm sản phẩm hoặc mã hàng…" value={searchInput} />
            </form>
            <select aria-label="Mức độ" onChange={(event) => select(setSeverity)(event.target.value as InsightSeverity | "")} value={severity}>
              <option value="">Mọi mức độ</option>
              {SEVERITY_ORDER.map((level) => <option key={level} value={level}>{SEVERITY_LABELS[level]}</option>)}
            </select>
            <PaginationSize onChange={select(setPageSize)} value={pageSize} />
          </div>
        </div>
        {filtered && (
          <p className="td-filter-note">
            Đang lọc{group ? `: ${GROUP_INFO[group].title}` : ""}{severity ? ` · mức ${SEVERITY_LABELS[severity].toLocaleLowerCase("vi")}` : ""}{search ? ` · “${search}”` : ""}.{" "}
            <button onClick={() => { setGroup(""); setSeverity(""); setSearch(""); setSearchInput(""); setPage(1); }} type="button">Xóa bộ lọc</button>
          </p>
        )}

        {list.loading && <p className="bd-range-caption" role="status">Đang tải cảnh báo…</p>}
        {priorityItems.length > 0 && <>
          <h2 className="td-section-title">Ưu tiên hôm nay</h2>
          <p className="td-section-note">Những việc nên xem trước, xếp theo mức độ và giá trị bị ảnh hưởng. Hãy kiểm tra thực tế trước khi làm theo gợi ý.</p>
          <div className="td-cards">{priorityItems.map(card)}</div>
        </>}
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
        {list.data && list.data.total > 0 && <div className="bd-pagination"><Pagination onPageChange={setPage} page={page} total={list.data.total} totalPages={totalPages} /></div>}

        {list.data && items.length === 0 && (
          <div className="bd-empty-state compact">
            {filtered
              ? <><h3>Không có cảnh báo nào ở bộ lọc này</h3><p>Thử đổi bộ lọc hoặc bấm “Xóa bộ lọc”.</p></>
              : state === "never" || !hasRun
                ? <><h3>Chưa có dữ liệu phân tích</h3><p>{canManage ? "Bấm “Phân tích lần đầu” ở thanh trạng thái phía trên." : "Hãy nhờ chủ cửa hàng chạy phân tích lần đầu."}</p></>
                : <><h3>Chưa phát hiện vấn đề nào cần chú ý</h3><p>Không có cảnh báo không có nghĩa là đã kiểm tra được mọi rủi ro; thiếu dữ liệu vẫn có thể làm bỏ sót.</p></>}
          </div>
        )}
      </section>

      {capital && capital.totalCapital > 0 && (
        <details className="ai-capital">
          <summary>Xem vốn tồn kho của sản phẩm được phân tích · {money(capital.totalCapital)}</summary>
          <p>Giá trị theo giá vốn và hàng có thể bán tại lần phân tích gần nhất; không bao gồm sản phẩm mới chưa đủ thời gian theo ngưỡng cảnh báo hoặc sản phẩm ngừng hoạt động.</p>
          <div className="ai-capital-grid">
            {capital.byDaysOfCover.map((bucket) => (
              <div className="ai-capital-tile" key={bucket.bucket}>
                <span>{BUCKET_LABELS[bucket.bucket] ?? bucket.bucket}</span><strong>{money(bucket.capital)}</strong>
                <em>{bucket.sharePct}% vốn được phân tích</em><i style={{ width: `${Math.min(100, bucket.sharePct)}%` }} />
              </div>
            ))}
          </div>
          <p>Nhóm giữ nhiều vốn nhất: <strong>{capital.byCategory[0]?.category ?? "—"}</strong>; sản phẩm: <strong>{capital.topProducts[0]?.name ?? "—"}</strong>.</p>
        </details>
      )}

      <ProductDetail busy={action.busy} canManage={canManage} error={action.error} finding={detail} onClose={() => setDetail(null)} onHide={(entry, days) => void hide(entry, days)} onUnhide={(entry) => void unhide(entry)} />
      <SettingsDialog busy={action.busy} error={action.error} onChange={setSettings} onClose={() => setSettings(null)} onSave={() => void saveSettings()} settings={settings} />
    </main>
  );
}

export function TodayPage() {
  const { can } = usePermissions();
  return (
    <AppLayout contentClassName="ai-insights-content">
      {can("analytics.read")
        ? <TodayWorkspace />
        : can("inventory.lot.read")
          ? <StaffExpiryView />
          : <main className="bd-page"><div className="bd-notice warning" role="alert">Bạn cần quyền xem phân tích hoặc xem lô hàng để xem trang này.</div></main>}
    </AppLayout>
  );
}

/** What staff see here: only the lots that have expired, so they can deal with them quickly. */
function StaffExpiryView() {
  return (
    <main className="bd-page today-page">
      <header className="ai-header">
        <div className="ai-header-main">
          <h1>Lô hàng hết hạn cần xử lý</h1>
          <p>Những lô đã hết hạn còn tồn trong kho. Mở lô để kiểm tra, ngừng bán và lập phiếu hủy hàng.</p>
        </div>
      </header>
      <ExpiredLotsPanel />
    </main>
  );
}
