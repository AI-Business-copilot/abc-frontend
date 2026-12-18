import { Suspense, lazy } from "react";

import { aiInsightsApi, type ForecastDetail, type InventoryOutlookItem } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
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
          : `Hệ thống đề xuất cân nhắc nhập ${suggestion.suggestedQty.toLocaleString("vi-VN")} sản phẩm${suggestion.orderByDate ? (suggestion.orderByDate.slice(0, 10) <= shopToday() ? ", nên đặt ngay hôm nay" : `, nên đặt trước ${formatDate(suggestion.orderByDate)}`) : ""}${suggestion.supplierName ? ` từ ${suggestion.supplierName}` : ""}.`}
        {!suggestion.current && !ordered && " Gợi ý này có thể đã cũ; hãy phân tích lại trước khi đặt hàng."}
      </p>
    </section>
  );
}
