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
import { FindingCard } from "./finding-card";
import { GroupCards, summarySentence } from "./group-cards";
import { BUCKET_LABELS, GROUP_INFO, GROUP_ORDER, SEVERITY_LABELS, SEVERITY_ORDER } from "./labels";
import { ProductDetail } from "./product-detail";
import { SettingsDialog } from "./settings-dialog";
import "@/pages/purchases/purchases.css";
import "@/pages/business-data/business-data.css";
import "../ai-insights.css";
import "./today.css";

const STATUS_TABS: Array<{ value: string; label: string }> = [
  { value: "", label: "Đang mở" },
  { value: "OPEN", label: "Chưa xem" },
  { value: "ACKNOWLEDGED", label: "Đang xử lý" },
  { value: "DISMISSED", label: "Đang nhắc lại sau" },
];
const PRIORITY_COUNT = 5;

const isGroup = (value: string | null): value is InsightGroup => GROUP_ORDER.some((group) => group === value);

function TodayWorkspace() {
  const { can } = usePermissions();
  const canManage = can("ai_insights.manage");
  const [params] = useSearchParams();
  const action = useAction();
  const [group, setGroup] = useState<InsightGroup | "">(() => { const value = params.get("group"); return isGroup(value) ? value : ""; });
  const [severity, setSeverity] = useState<InsightSeverity | "">("");
  const [status, setStatus] = useState("");
  const [searchInput, setSearchInput] = useState(() => params.get("q") ?? "");
  const [search, setSearch] = useState(() => params.get("q") ?? "");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [detail, setDetail] = useState<Insight | null>(null);
  const [settings, setSettings] = useState<InsightSettings | null>(null);
  const [notice, setNotice] = useState("");

  const summary = useLoad(() => aiInsightsApi.summary(), []);
  const list = useLoad(() => aiInsightsApi.list({ group, severity, status, search, page, pageSize }), [group, severity, status, search, page, pageSize]);
  const refresh = () => { summary.reload(); list.reload(); };
  const filtered = group !== "" || severity !== "" || status !== "" || search !== "";
  const totalPages = Math.max(1, Math.ceil((list.data?.total ?? 0) / pageSize));
  const state = dataStatus(summary.data, summary.loading);
  const hasRun = summary.data?.latestRun != null;

  const select = <T,>(setter: (value: T) => void) => (value: T) => { setter(value); setPage(1); };

  const runAnalysis = () => action.run(async () => {
    setNotice("");
    const result = await aiInsightsApi.run();
    setNotice(`Đã phân tích xong: ${result.findings} cảnh báo (${result.created} mới, ${result.resolved} đã hết).`);
    refresh();
  });

  const updateStatus = (item: Insight, next: "ACKNOWLEDGED" | "DISMISSED" | "OPEN", snoozeDays?: number) => action.run(async () => {
    const updated = await aiInsightsApi.update(item.id, { status: next, snoozeDays });
    setDetail((current) => (current?.id === updated.id ? updated : current));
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
  const showPriority = !filtered && page === 1 && items.length > 0;
  const priorityItems = showPriority ? items.slice(0, PRIORITY_COUNT) : [];
  const restItems = showPriority ? items.slice(PRIORITY_COUNT) : items;
  const capital = summary.data?.capital;
  const card = (item: Insight) => <FindingCard busy={action.busy} canManage={canManage} item={item} key={item.id} onOpen={setDetail} onStatus={(entry, next, days) => void updateStatus(entry, next, days)} />;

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
        <GroupCards active={group} onSelect={select(setGroup)} summary={hasRun ? summary.data : undefined} />
      </section>

      <section className="td-list">
        <div className="td-toolbar">
          <div className="ai-chips" role="group" aria-label="Trạng thái xử lý">
            {STATUS_TABS.map((tab) => (
              <button aria-pressed={status === tab.value} className={`ai-chip${status === tab.value ? " active" : ""}`} key={tab.value || "all"} onClick={() => select(setStatus)(tab.value)} type="button">{tab.label}</button>
            ))}
          </div>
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
            <button onClick={() => { setGroup(""); setSeverity(""); setStatus(""); setSearch(""); setSearchInput(""); setPage(1); }} type="button">Xóa bộ lọc</button>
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

      <ProductDetail busy={action.busy} canManage={canManage} error={action.error} finding={detail} onClose={() => setDetail(null)} onStatus={(entry, next, days) => void updateStatus(entry, next, days)} />
      <SettingsDialog busy={action.busy} error={action.error} onChange={setSettings} onClose={() => setSettings(null)} onSave={() => void saveSettings()} settings={settings} />
    </main>
  );
}

export function TodayPage() {
  const { can } = usePermissions();
  return (
    <AppLayout contentClassName="ai-insights-content">
      {can("analytics.read") ? <TodayWorkspace /> : <main className="bd-page"><div className="bd-notice warning" role="alert">Bạn cần quyền xem phân tích để xem trang này.</div></main>}
    </AppLayout>
  );
}
