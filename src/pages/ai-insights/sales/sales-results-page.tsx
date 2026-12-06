import { useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { useSearchParams } from "react-router-dom";

import type { PerformanceProduct } from "@/api/product-performance";
import { getSalesResults, type SalesResults } from "@/api/sales-results";
import { AppLayout } from "@/components/layout/app-layout";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/hooks/use-permissions";
import { ErrorBox, today as vietnamToday, useLoad } from "@/pages/purchases/shared";
import type { FlowMetric } from "./chart-data";
import { describeResults } from "./describe-results";
import { OverviewTab } from "./overview-tab";
import { PeriodPicker } from "./period-picker";
import { dayCount, parseRange, type Range } from "./periods";
import { ProductDrawer } from "./product-drawer";
import { ProductsTab } from "./products-tab";
import { SalesStatusBar } from "./status-bar";
import { WhyTab } from "./why-tab";
import "@/pages/purchases/purchases.css";
import "@/pages/business-data/business-data.css";
import "../ai-insights.css";
import "../today/today.css";
import "./sales.css";

type Tab = "overview" | "why" | "products";
// "why" keeps its id so older links still open it; it now holds every detail behind the overview.
const TABS: Array<{ id: Tab; label: string }> = [
  { id: "overview", label: "Tổng quan" },
  { id: "products", label: "Sản phẩm" },
  { id: "why", label: "Chi tiết" },
];
const isTab = (value: string | null): value is Tab => TABS.some((tab) => tab.id === value);
const isFlow = (value: string | null): value is FlowMetric => value === "netRevenue" || value === "grossProfit";

function Workspace() {
  const [params, setParams] = useSearchParams();
  const today = vietnamToday();
  const range = useMemo(() => parseRange(params, today), [params, today]);
  const tab = isTab(params.get("tab")) ? (params.get("tab") as Tab) : "overview";
  const metric: FlowMetric = isFlow(params.get("metric")) ? (params.get("metric") as FlowMetric) : "netRevenue";
  const [detail, setDetail] = useState<PerformanceProduct | null>(null);

  const result = useLoad(() => getSalesResults(range), [range.from, range.to]);
  // Keep showing the previous result while a new period loads, so the page does not flash empty.
  const [previous, setPrevious] = useState<SalesResults | null>(null);
  useEffect(() => { if (result.data) setPrevious(result.data); }, [result.data]);
  const data = result.data ?? previous;

  const update = (changes: Record<string, string | undefined>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined) next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: true });
  };
  const changeRange = (next: Range) => { setDetail(null); update({ from: next.from, to: next.to }); };

  const days = data ? dayCount(data.ranges.current) : dayCount(range);
  const summary = data ? describeResults(data, days) : null;
  const askHref = `/app/assistant?${new URLSearchParams({ from: data?.ranges.current.from ?? range.from, to: data?.ranges.current.to ?? range.to, metric })}`;

  return (
    <main className="bd-page sales-page">
      <header className="ai-header">
        <div className="ai-header-main">
          <h1>Phân tích bán hàng</h1>
          <p>Cửa hàng bán được bao nhiêu, lãi bao nhiêu và vì sao có thay đổi so với kỳ trước. Đây là kết quả bán tại quầy đã ghi nhận, không phải dự báo.</p>
        </div>
        <div className="ai-header-side">
          <Button disabled={result.loading} onClick={result.reload} size="sm" type="button" variant="outline"><RefreshCw size={14} /> Làm mới</Button>
        </div>
      </header>

      <PeriodPicker busy={result.loading} onChange={changeRange} range={range} today={today} />
      {result.loading && <div className="bd-notice" role="status">{data ? "Đang cập nhật kết quả cho kỳ mới…" : "Đang tải kết quả bán hàng…"}</div>}
      <ErrorBox error={result.error} />
      {result.error && <Button onClick={result.reload} size="sm" type="button" variant="outline">Thử lại</Button>}

      {data && <>
        <SalesStatusBar data={data} />
        {summary?.empty ? (
          <div className="bd-empty-state compact">
            <h3>Không có phát sinh bán hàng trong hai kỳ</h3>
            <p>Hãy chọn kỳ khác. Nếu bạn chắc chắn có bán hàng, hãy xem các lưu ý dữ liệu ở trên.</p>
          </div>
        ) : (
          <>
            <div className="sl-tabs" role="tablist" aria-label="Nội dung kết quả">
              {TABS.map((entry) => (
                <button aria-selected={tab === entry.id} className={`sl-tab-button${tab === entry.id ? " active" : ""}`} key={entry.id} onClick={() => update({ tab: entry.id === "overview" ? undefined : entry.id })} role="tab" type="button">{entry.label}</button>
              ))}
            </div>
            <div role="tabpanel">
              {tab === "overview" && <OverviewTab data={data} days={days} onOpen={setDetail} />}
              {tab === "why" && <WhyTab askHref={askHref} data={data} days={days} metric={metric} onMetric={(next) => update({ metric: next })} onOpen={setDetail} />}
              {tab === "products" && <ProductsTab data={data} focusVariant={params.get("variant")} onClearFocus={() => update({ variant: undefined })} onOpen={setDetail} />}
            </div>
          </>
        )}
        <ProductDrawer askHref={askHref} data={data} item={detail} onClose={() => setDetail(null)} />
      </>}
    </main>
  );
}

export function SalesResultsPage() {
  const { can } = usePermissions();
  return (
    <AppLayout contentClassName="ai-insights-content">
      {can("analytics.read") && can("finance.read")
        ? <Workspace />
        : <main className="bd-page"><div className="bd-notice warning" role="alert">Bạn cần quyền xem phân tích và tài chính để xem kết quả bán hàng.</div></main>}
    </AppLayout>
  );
}
