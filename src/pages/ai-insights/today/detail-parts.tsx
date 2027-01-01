import { Suspense, createContext, lazy, useContext, useEffect, useRef } from "react";

import { aiInsightsApi, type ForecastDetail, type InsightType, type InventoryOutlookItem } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { registerSessionCache } from "@/lib/session-cache";
import { useLoad } from "@/pages/purchases/shared";
import { demandSummary } from "../charts/chart-utils";
import { ForecastExplain } from "../charts/forecast-explain";
import { shopToday } from "../hide-utils";
import { describeFinding, formatDate } from "./describe-finding";
import { buildDemandPlan, periodText, referenceNote, versusText } from "./demand-table";
import { CompareBars, SeverityBadge } from "./finding-card";
import { forecastHeadline } from "./forecast-model";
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
          {card.facts?.map((group, index) => (
            <dl className="td-evidence-facts" key={index}>
              {group.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
            </dl>
          ))}
          {card.lines.length > 0 && <ul>{card.lines.map((line) => <li key={line}>{line}</li>)}</ul>}
        </article>
      ))}
    </div>
  );
}

/** The sales history and forecast of a product; null when there is none. Read once and shared by the parts below. */
/**
 * The product's forecast: `data` null when it has none (the server answers 404), `failed` when it could not be read, so
 * a failed read is never said as an old or a missing forecast. `reload` reads it again.
 */
export function useForecast(variantId: string) {
  const load = useLoad<{ detail: ForecastDetail | null; failed: boolean }>(() => aiInsightsApi.forecast(variantId).then(
    (detail) => ({ detail, failed: false }),
    (error: unknown) => ({ detail: null, failed: (error as { status?: number })?.status !== 404 }),
  ), [variantId]);
  const result = load.data;
  // The last forecast read for this product is kept for this session; a 404 says it has none, so it is dropped.
  useEffect(() => {
    if (!result) return;
    if (result.detail) keepForecast(variantId, result.detail);
    else if (!result.failed) keptForecasts.delete(variantId);
  }, [result, variantId]);
  // Once a failed read has fallen back on the kept forecast, it stays on view while it is read again.
  const fellBack = useRef<string | null>(null);
  const failed = result?.failed ?? false;
  const stored = keptForecasts.get(variantId) ?? null;
  const onKept = !!stored && !result?.detail && (failed || (load.loading && fellBack.current === variantId));
  fellBack.current = onKept ? variantId : null;
  return {
    data: result ? result.detail : undefined, loading: load.loading, failed, reload: load.reload,
    /** The forecast read earlier in this session, offered only while a new read failed or is being retried after one. */
    kept: onKept ? stored : null,
  };
}

const keptForecasts = new Map<string, { detail: ForecastDetail; readAt: number }>();
registerSessionCache(() => keptForecasts.clear());
function keepForecast(variantId: string, detail: ForecastDetail) {
  keptForecasts.delete(variantId);
  keptForecasts.set(variantId, { detail, readAt: Date.now() });
  if (keptForecasts.size > 20) keptForecasts.delete(keptForecasts.keys().next().value!);
}

/** What was sold lately and what is expected: the sales of the last days, the expected sales over the next 7, 14 and 28 days with their range, and the days the shop is closed. The chart can be folded away when another chart leads. */
export function DemandPart({ detail, foldChart = false, perDay = true, showChart = true }: { detail: ForecastDetail | null; foldChart?: boolean; perDay?: boolean; showChart?: boolean }) {
  if (!detail) return <p className="bd-modal-note">Chưa có dữ liệu dự báo cho mặt hàng này. Hệ thống cần đủ lịch sử bán để dự báo.</p>;
  const ready = detail.status === "OK";
  const forecast = ready ? { d7: detail.forecast.totals.d7, d14: detail.forecast.totals.d14, d28: detail.forecast.totals.d28, daily: detail.forecast.dailyRates } : null;
  const summary = demandSummary(detail.history, forecast);
  const plan = buildDemandPlan(detail);
  const usual = plan?.rows.some((row) => row.reference !== null) ?? false;
  const note = usual ? referenceNote(plan, detail.forecast.details) : null;
  const reference = ready && perDay ? detail.forecast.details?.reference?.daily ?? null : null;
  // The dates of the alert are on the stock chart; this one is only the sales and the forecast.
  const chart = (
    <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}>
      <DemandChart asOf={detail.asOf} forecast={forecast} history={detail.history} perDay={perDay} reference={reference} />
    </Suspense>
  );
  return (
    <>
      <p className="td-chart-caption">
        {summary.days > 0
          ? <>{summary.days} ngày gần nhất đã bán <strong>{fmt(summary.total)}</strong> sản phẩm (khoảng <strong>{summary.average === null ? "—" : fmt(summary.average)}</strong>/ngày, chưa trừ hàng trả).</>
          : "Chưa có dữ liệu bán gần đây."}
      </p>
      {plan && (
        <div className="bd-table-wrap td-demand-wrap">
          <table className="bd-table td-demand-table">
            <caption className="sr-only">Số sản phẩm dự kiến bán trong 7, 14 và 28 ngày tới</caption>
            <thead><tr><th>Dự kiến bán trong</th><th>Số sản phẩm</th><th>Khả năng cao (80%) trong khoảng</th>{usual && <th>Mức bán thường lệ</th>}</tr></thead>
            <tbody>
              {plan.rows.map((row) => (
                <tr key={row.key}>
                  <th scope="row">{row.label}<small>{periodText(row.from, row.to)}{row.closedDays > 0 ? ` · gồm ${fmt(row.closedDays)} ngày nghỉ` : ""}</small></th>
                  <td><strong>{fmt(row.expected)}</strong></td>
                  <td>{row.low === null || row.high === null ? "—" : `${fmt(row.low)} – ${fmt(row.high)}`}</td>
                  {usual && <td>{row.reference === null ? "—" : <>{fmt(row.reference)}{row.versus && <small className={`td-versus ${row.versus.kind.toLowerCase()}`}>{versusText(row.versus)}</small>}</>}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {usual && (
        <p className="bd-modal-note td-reference-note">
          {note && <>{note} </>}
          Mức bán thường lệ là số bán trung bình của từng thứ trong tuần vào những ngày không khuyến mãi và còn hàng (8 tuần gần nhất),
          chưa tính khuyến mãi hay ngày lễ sắp tới; chênh nhau không quá 10% (hoặc 1 sản phẩm) được coi là tương đương.
        </p>
      )}
      {plan && plan.closed.length > 0 && (
        <p className="td-closure">
          Cửa hàng nghỉ {plan.closed.map((period) => `${periodText(period.from, period.to)}${period.note ? ` (${period.note})` : ""}`).join("; ")}: {fmt(plan.closedDays)} ngày đó dự kiến không bán.
          {plan.openPerDay !== null && <> Những ngày mở bán dự kiến bán khoảng <strong>{fmt(plan.openPerDay)}</strong> sản phẩm/ngày.</>}
        </p>
      )}
      {showChart && (foldChart ? <details className="ai-details"><summary>Xem biểu đồ bán 28 ngày qua và dự báo</summary>{chart}</details> : chart)}
      {!ready && <p className="bd-modal-note">Chưa đủ dữ liệu bán để dự báo mặt hàng này; biểu đồ chỉ hiển thị số đã bán.</p>}
    </>
  );
}

/**
 * The forecast in a few lines on the alert tab: what sold lately, the next 14 days against the usual sales and how sure it is,
 * with the way to the forecast tab for everything else.
 */
export function ForecastSummary({ detail, loading, onShowForecast, title = "Dự báo bán hàng" }: {
  detail: ForecastDetail | null; loading: boolean; onShowForecast: () => void; title?: string;
}) {
  const summary = detail ? demandSummary(detail.history, null) : null;
  const headline = forecastHeadline(detail);
  return (
    <section aria-label={title} className="td-detail-section td-forecast-summary">
      <h4>{title}</h4>
      {loading ? <p className="bd-modal-note" role="status">Đang tải lịch sử bán và dự báo…</p> : <>
        {summary && summary.days > 0 && (
          <p className="td-chart-caption">
            {summary.days} ngày gần nhất đã bán <strong>{fmt(summary.total)}</strong> sản phẩm (khoảng <strong>{summary.average === null ? "—" : fmt(summary.average)}</strong>/ngày, chưa trừ hàng trả).
          </p>
        )}
        <p>{headline ?? "Chưa có dự báo cho mặt hàng này. Hệ thống cần đủ lịch sử bán để dự báo."}</p>
        {detail?.stale && detail.status === "OK" && <p className="inventory-stale">Dự báo này đã cũ hoặc chưa được cập nhật; hãy phân tích lại trước khi dựa vào.</p>}
        <Button onClick={onShowForecast} size="sm" type="button" variant="outline">Xem chi tiết dự báo và mô hình AI →</Button>
      </>}
    </section>
  );
}

/** Why the forecast is what it is, and how far to trust it. The range is left out when it is already given next to the sales. */
export function ExplainPart({ detail, showRange = true }: { detail: ForecastDetail; showRange?: boolean }) {
  const ready = detail.status === "OK";
  return (
    <>
      {ready && <ForecastExplain closedRanges={detail.closedRanges} forecast={detail.forecast} showRange={showRange} />}
      {detail.stale && ready && <p className="inventory-stale">Dự báo này đã cũ hoặc chưa được cập nhật; không nên dùng riêng để quyết định. Hãy phân tích lại.</p>}
      <p className="bd-modal-note">Dự báo chỉ để tham khảo; lượng bán thực tế có thể khác do khuyến mãi hoặc thay đổi nhu cầu.</p>
    </>
  );
}

/** Closes the alert being read and takes the owner to another alert in the list, which is then highlighted. */
export const GoToAlertContext = createContext<((alert: { id: string; type: InsightType; sku: string }) => void) | null>(null);

/** "Đi đến cảnh báo": a link-style button to another alert of the list; nothing when the page cannot navigate. */
export function GoToAlert({ alert, label = "Đi đến cảnh báo →", ariaLabel }: { alert: { id: string; type: InsightType; sku: string }; label?: string; ariaLabel?: string }) {
  const goTo = useContext(GoToAlertContext);
  if (!goTo) return null;
  return <Button aria-label={ariaLabel} className="td-related-link" onClick={() => goTo(alert)} size="sm" type="button" variant="link">{label}</Button>;
}

/** What to do about another alert of the product, said with the order in mind; kinds not listed keep their own action. */
const RELATED_TODO: Partial<Record<InsightType, string>> = {
  DECLINING_SALES: "Kiểm tra nguyên nhân giảm số lượng bán trước khi quyết định nhập thêm hàng",
};

/** The other alerts the same product has. */
export function OtherSignals({ item, skipId, heading = "Các vấn đề khác của mặt hàng này", unit }: {
  item: InventoryOutlookItem; skipId: string; heading?: string; unit?: string;
}) {
  const others = item.signals.filter((signal) => signal.id !== skipId);
  if (!others.length) return null;
  return (
    <section className="td-detail-section">
      <h4>{heading}</h4>
      {others.map((signal) => {
        const view = describeFinding({ ...signal, variantId: item.variantId, sku: item.sku, unitName: unit });
        const todo = RELATED_TODO[signal.type] ?? view.todo;
        return (
          <article className="td-mini" key={signal.id}>
            <header>
              <strong>{TYPE_LABELS[signal.type]}{signal.lotNumber ? ` · Lô ${signal.lotNumber}` : ""}</strong>
              <span>{signal.current ? <SeverityBadge severity={signal.severity} /> : <span className="td-chip stale">Thông tin cũ</span>}</span>
            </header>
            <p>{view.summary}</p>
            {view.bar && <CompareBars bar={view.bar} />}
            {<p className="td-todo"><strong>Khuyến nghị:</strong> {todo}.</p>}
            {signal.current && <GoToAlert alert={{ id: signal.id, type: signal.type, sku: item.sku }} />}
          </article>
        );
      })}
    </section>
  );
}

/** The stored suggestion of a product whose stock and orders could not be read live. */
/** `bare`: only the sentence, for a card that has its own title. */
export function Replenishment({ item, bare = false }: { item: InventoryOutlookItem; bare?: boolean }) {
  const suggestion = item.replenishment;
  if (!suggestion) return null;
  const ordered = suggestion.status === "ORDERED";
  const legacyDraft = ordered && suggestion.poStatus === "DRAFT";
  const text = (
      <p>
        {ordered
          ? `${suggestion.poCode ? `Đơn ${suggestion.poCode}` : "Đơn đặt mua"} đã được tạo từ gợi ý này.${legacyDraft ? " Đây là đơn nháp cũ chưa xác nhận nên chưa tính là hàng đang về." : ""}`
          : `Hệ thống đề xuất cân nhắc nhập ${suggestion.suggestedQty.toLocaleString("vi-VN")} sản phẩm${suggestion.orderByDate ? (suggestion.orderByDate.slice(0, 10) <= shopToday() ? ", nên đặt ngay hôm nay" : `, nên đặt trước ${formatDate(suggestion.orderByDate)}`) : ""}${suggestion.supplierName ? ` từ ${suggestion.supplierName}` : ""}.`}
        {!suggestion.current && !ordered && " Gợi ý này có thể đã cũ; hãy phân tích lại trước khi đặt hàng."}
      </p>
  );
  if (bare) return text;
  return (
    <section className="td-detail-section">
      <h4>{ordered ? "Đã tạo đơn đặt mua" : "Gợi ý nhập hàng"}</h4>
      {text}
    </section>
  );
}
