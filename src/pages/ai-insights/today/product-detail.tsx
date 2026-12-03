import { Suspense, lazy } from "react";
import { Link } from "react-router-dom";

import { aiInsightsApi, type ForecastDetail, type Insight, type InventoryOutlookItem } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { DetailLine } from "@/pages/business-data/shared";
import { ErrorBox, useLoad } from "@/pages/purchases/shared";
import { demandSummary, findingMarkers } from "../charts/chart-utils";
import { ForecastExplain } from "../charts/forecast-explain";
import { describeFinding, formatDate, metricRows, valueNote } from "./describe-finding";
import { CompareBars, SeverityBadge } from "./finding-card";
import { HideControl } from "../hide-control";
import { expectedStockoutDate, hideReminder, isHidden, shopToday } from "../hide-utils";
import { SupplyPanel } from "../supply/supply-panel";
import { supplyTodo } from "../supply/supply-text";
import { TYPE_LABELS } from "./labels";

const SCENARIO_TYPES: ReadonlySet<string> = new Set(["OVERSTOCK", "SLOW_MOVING", "EXPIRATION_RISK"]);

// The chart library is only needed once someone opens the evidence, so it is loaded on demand.
const DemandChart = lazy(() => import("../charts/demand-chart").then((module) => ({ default: module.DemandChart })));

type HideHandlers = { onHide: (item: Insight, days: number) => void; onUnhide: (item: Insight) => void };

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

function ForecastSection({ finding }: { finding: Insight }) {
  const variantId = finding.variantId;
  const result = useLoad<ForecastDetail | null>(() => aiInsightsApi.forecast(variantId).catch(() => null), [variantId]);
  if (result.loading) return <p className="bd-modal-note" role="status">Đang tải lịch sử bán và dự báo…</p>;
  const detail = result.data;
  if (!detail) return <p className="bd-modal-note">Chưa có dữ liệu dự báo cho mặt hàng này. Hệ thống cần đủ lịch sử bán để dự báo.</p>;
  const ready = detail.status === "OK";
  const forecast = ready ? { d7: detail.forecast.totals.d7, d14: detail.forecast.totals.d14, d28: detail.forecast.totals.d28, daily: detail.forecast.dailyRates } : null;
  const summary = demandSummary(detail.history, forecast);
  return (
    <>
      <p className="td-chart-caption">
        {summary.days > 0
          ? <>{summary.days} ngày gần nhất bán <strong>{fmt(summary.total)}</strong> sản phẩm, trung bình <strong>{summary.average === null ? "—" : fmt(summary.average)}</strong>/ngày.</>
          : "Chưa có dữ liệu bán gần đây."}
        {forecast && <> Dự kiến 7 ngày tới bán khoảng <strong>{fmt(forecast.d7)}</strong>, 28 ngày tới khoảng <strong>{fmt(forecast.d28)}</strong> sản phẩm.</>}
      </p>
      <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}>
        <DemandChart asOf={detail.asOf} forecast={forecast} history={detail.history} markers={findingMarkers(finding, detail.asOf)} />
      </Suspense>
      {!ready && <p className="bd-modal-note">Chưa đủ dữ liệu bán để dự báo mặt hàng này; biểu đồ chỉ hiển thị số đã bán.</p>}
      {ready && <ForecastExplain forecast={detail.forecast} />}
      {detail.stale && ready && <p className="inventory-stale">Dự báo này đã cũ hoặc chưa được cập nhật; không nên dùng riêng để quyết định. Hãy phân tích lại.</p>}
      <p className="bd-modal-note">Dự báo chỉ để tham khảo; lượng bán thực tế có thể khác do khuyến mãi hoặc thay đổi nhu cầu.</p>
    </>
  );
}

function OtherSignals({ item, skipId }: { item: InventoryOutlookItem; skipId: string }) {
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

function Replenishment({ item }: { item: InventoryOutlookItem }) {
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
      <Button asChild size="sm" variant="outline"><Link to={`/app/replenishment?variant=${item.variantId}`}>Xem căn cứ gợi ý nhập</Link></Button>
    </section>
  );
}

function DetailBody({ finding, canManage, busy, error, onHide, onUnhide }: {
  finding: Insight; canManage: boolean; busy: boolean; error: string;
} & HideHandlers) {
  const outlook = useLoad(() => aiInsightsApi.inventoryOutlook({ search: "", type: "", priority: "", page: 1, pageSize: 1, variantId: finding.variantId }), [finding.variantId]);
  const item = outlook.data?.state === "READY" ? outlook.data.items.find((entry) => entry.variantId === finding.variantId) ?? null : null;
  const view = describeFinding(finding);
  const rows = metricRows(finding.metrics);
  const today = shopToday();
  const hidden = isHidden(finding.hiddenUntil, today);
  const reminder = hideReminder(finding.hiddenUntil, expectedStockoutDate(finding.metrics, today), today);
  return (
    <div className="bd-modal-content td-detail">
      <div className="bd-modal-intro">
        <div>
          <h3>{finding.productName}</h3>
          <p>{finding.sku}{finding.lotNumber ? ` · Lô ${finding.lotNumber}` : ""}{finding.category ? ` · ${finding.category}` : ""} · {TYPE_LABELS[finding.type]}</p>
        </div>
        <SeverityBadge severity={finding.severity} />
      </div>
      {!finding.current && <p className="inventory-stale">Thông tin này có thể đã thay đổi hoặc chưa được cập nhật ở lần phân tích mới nhất. Hãy phân tích lại và kiểm tra thực tế trước khi xử lý.</p>}
      <section className="td-detail-section">
        <h4>{view.title}</h4>
        <p>{view.summary}</p>
        {view.notes.map((note) => <p className="bd-modal-note" key={note}>{note}</p>)}
        <dl className="td-facts">{view.facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>
        {view.bar && <CompareBars bar={view.bar} />}
        {finding.valueAtRisk !== null && finding.valueAtRisk > 0 && view.valueLabel && <>
          <DetailLine amount label={view.valueLabel} value={finding.valueAtRisk} />
          <p className="bd-modal-note">{valueNote(finding.type)}</p>
        </>}
        <p className="td-todo"><strong>Nên cân nhắc:</strong> {finding.supply ? supplyTodo(finding.supply.state) : view.todo}.</p>
        <Button asChild size="sm"><Link to={view.primary.to}>{view.primary.label}</Link></Button>
        {SCENARIO_TYPES.has(finding.type) && <Button asChild size="sm" variant="outline"><Link to={`/app/scenarios?variant=${finding.variantId}`}>Thử giảm giá để bán nhanh hơn</Link></Button>}
      </section>
      {finding.supply && (
        <section className="td-detail-section">
          <h4>Tình hình nhập hàng hiện tại</h4>
          <SupplyPanel supply={finding.supply} />
          <Button asChild size="sm" variant="outline"><Link to={`/app/replenishment?variant=${finding.variantId}`}>Xem căn cứ gợi ý nhập</Link></Button>
        </section>
      )}
      <section className="td-detail-section">
        <h4>Bán hàng gần đây và dự báo</h4>
        <ForecastSection finding={finding} />
      </section>
      {outlook.loading && <p className="bd-modal-note" role="status">Đang tải các thông tin liên quan…</p>}
      <ErrorBox error={outlook.error} />
      {item && <><OtherSignals item={item} skipId={finding.id} />{!finding.supply && <Replenishment item={item} />}</>}
      {rows.length > 0 && (
        <details className="ai-details">
          <summary>Xem số liệu làm căn cứ</summary>
          <div className="bd-detail-grid">
            {rows.map((row) => <DetailLine key={row.key} label={row.label} value={row.value} />)}
            <DetailLine label="Phát hiện lần đầu" value={formatDate(finding.firstDetectedAt)} />
            {hidden && finding.hiddenUntil && <DetailLine label="Đang ẩn, hiện lại ngày" value={formatDate(finding.hiddenUntil)} />}
          </div>
        </details>
      )}
      <ErrorBox error={error} />
      {reminder && <p className="td-hide-reminder" role="status">{reminder}</p>}
      {canManage && (
        <div className="bd-range-actions">
          <HideControl busy={busy} hiddenUntil={hidden ? finding.hiddenUntil : null} name={finding.productName} onHide={(days) => onHide(finding, days)} onUnhide={() => onUnhide(finding)} />
        </div>
      )}
    </div>
  );
}

export function ProductDetail({ finding, canManage, busy, error, onClose, onHide, onUnhide }: {
  finding: Insight | null; canManage: boolean; busy: boolean; error: string; onClose: () => void;
} & HideHandlers) {
  return (
    <Modal onClose={onClose} open={finding !== null} size="wide" title="Căn cứ của cảnh báo">
      {finding && <DetailBody busy={busy} canManage={canManage} error={error} finding={finding} key={finding.id} onHide={onHide} onUnhide={onUnhide} />}
    </Modal>
  );
}
