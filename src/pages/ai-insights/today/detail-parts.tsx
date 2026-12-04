import { Suspense, lazy } from "react";

import { aiInsightsApi, type ForecastDetail, type Insight, type InventoryOutlookItem } from "@/api/ai-insights";
import { useLoad } from "@/pages/purchases/shared";
import { demandSummary, findingMarkers } from "../charts/chart-utils";
import { ForecastExplain } from "../charts/forecast-explain";
import { describeFinding, formatDate } from "./describe-finding";
import { CompareBars, SeverityBadge } from "./finding-card";
import { TYPE_LABELS } from "./labels";
import type { EvidenceCard } from "./stock-evidence";

// The chart library is only needed once someone opens the evidence, so it is loaded on demand.
const DemandChart = lazy(() => import("../charts/demand-chart").then((module) => ({ default: module.DemandChart })));
export const StockChart = lazy(() => import("../charts/stock-chart").then((module) => ({ default: module.StockChart })));
export const DeclineChart = lazy(() => import("../charts/decline-chart").then((module) => ({ default: module.DeclineChart })));

export const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

/** The things an alert rests on, each with its value, where it comes from and how far to trust it. */
export function EvidenceCards({ cards }: { cards: EvidenceCard[] }) {
  return (
    <div className="td-evidence">
      {cards.map((card) => (
        <article aria-label={card.title} className="td-evidence-card" key={card.key}>
          <header><h5>{card.title}</h5><span className={`td-badge ${card.badge.tone}`}>{card.badge.label}</span></header>
          <strong>{card.headline}</strong>
          <ul>{card.lines.map((line) => <li key={line}>{line}</li>)}</ul>
        </article>
      ))}
    </div>
  );
}

/** The sales history and forecast of a product; null when there is none. Read once and shared by the parts below. */
export function useForecast(variantId: string) {
  return useLoad<ForecastDetail | null>(() => aiInsightsApi.forecast(variantId).catch(() => null), [variantId]);
}

/** What was sold lately and what is expected, as a sentence and a chart. The chart can be folded away when another chart leads. */
export function DemandPart({ finding, detail, foldChart = false, perDay = true }: { finding: Insight; detail: ForecastDetail | null; foldChart?: boolean; perDay?: boolean }) {
  if (!detail) return <p className="bd-modal-note">Chưa có dữ liệu dự báo cho mặt hàng này. Hệ thống cần đủ lịch sử bán để dự báo.</p>;
  const ready = detail.status === "OK";
  const forecast = ready ? { d7: detail.forecast.totals.d7, d14: detail.forecast.totals.d14, d28: detail.forecast.totals.d28, daily: detail.forecast.dailyRates } : null;
  const summary = demandSummary(detail.history, forecast);
  const chart = (
    <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}>
      <DemandChart asOf={detail.asOf} forecast={forecast} history={detail.history} markers={findingMarkers(finding, detail.asOf)} perDay={perDay} />
    </Suspense>
  );
  return (
    <>
      <p className="td-chart-caption">
        {summary.days > 0
          ? <>{summary.days} ngày gần nhất bán <strong>{fmt(summary.total)}</strong> sản phẩm, trung bình <strong>{summary.average === null ? "—" : fmt(summary.average)}</strong>/ngày.</>
          : "Chưa có dữ liệu bán gần đây."}
        {forecast && <> Dự kiến 7 ngày tới bán khoảng <strong>{fmt(forecast.d7)}</strong>, 28 ngày tới khoảng <strong>{fmt(forecast.d28)}</strong> sản phẩm.</>}
      </p>
      {foldChart ? <details className="ai-details"><summary>Xem biểu đồ bán 28 ngày qua và dự báo</summary>{chart}</details> : chart}
      {!ready && <p className="bd-modal-note">Chưa đủ dữ liệu bán để dự báo mặt hàng này; biểu đồ chỉ hiển thị số đã bán.</p>}
    </>
  );
}

/** Why the forecast is what it is, and how far to trust it. */
export function ExplainPart({ detail }: { detail: ForecastDetail }) {
  const ready = detail.status === "OK";
  return (
    <>
      {ready && <ForecastExplain forecast={detail.forecast} />}
      {detail.stale && ready && <p className="inventory-stale">Dự báo này đã cũ hoặc chưa được cập nhật; không nên dùng riêng để quyết định. Hãy phân tích lại.</p>}
      <p className="bd-modal-note">Dự báo chỉ để tham khảo; lượng bán thực tế có thể khác do khuyến mãi hoặc thay đổi nhu cầu.</p>
    </>
  );
}

/** The other alerts the same product has. */
export function OtherSignals({ item, skipId }: { item: InventoryOutlookItem; skipId: string }) {
  const others = item.signals.filter((signal) => signal.id !== skipId);
  if (!others.length) return null;
  return (
    <section className="td-detail-section">
      <h4>Các vấn đề khác của mặt hàng này</h4>
      {others.map((signal) => {
        const view = describeFinding({ ...signal, variantId: item.variantId, sku: item.sku });
        return (
          <article className="td-mini" key={signal.id}>
            <header>
              <strong>{TYPE_LABELS[signal.type]}{signal.lotNumber ? ` · Lô ${signal.lotNumber}` : ""}</strong>
              <span>{signal.current ? <SeverityBadge severity={signal.severity} /> : <span className="td-chip stale">Thông tin cũ</span>}</span>
            </header>
            <p>{view.summary}</p>
            {view.bar && <CompareBars bar={view.bar} />}
            <p className="td-todo"><strong>Nên cân nhắc:</strong> {view.todo}.</p>
          </article>
        );
      })}
    </section>
  );
}

/** The stored suggestion of a product whose stock and orders could not be read live. */
export function Replenishment({ item }: { item: InventoryOutlookItem }) {
  const suggestion = item.replenishment;
  if (!suggestion) return null;
  const ordered = suggestion.status === "ORDERED";
  const legacyDraft = ordered && suggestion.poStatus === "DRAFT";
  return (
    <section className="td-detail-section">
      <h4>{ordered ? "Đã tạo đơn đặt mua" : "Gợi ý nhập hàng"}</h4>
      <p>
        {ordered
          ? `${suggestion.poCode ? `Đơn ${suggestion.poCode}` : "Đơn đặt mua"} đã được tạo từ gợi ý này.${legacyDraft ? " Đây là đơn nháp cũ chưa xác nhận nên chưa tính là hàng đang về." : ""}`
          : `Hệ thống đề xuất cân nhắc nhập ${suggestion.suggestedQty.toLocaleString("vi-VN")} sản phẩm${suggestion.orderByDate ? `, nên đặt trước ${formatDate(suggestion.orderByDate)}` : ""}${suggestion.supplierName ? ` từ ${suggestion.supplierName}` : ""}.`}
        {!suggestion.current && !ordered && " Gợi ý này có thể đã cũ; hãy phân tích lại trước khi đặt hàng."}
      </p>
    </section>
  );
}
