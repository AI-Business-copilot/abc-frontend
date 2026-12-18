import { Suspense } from "react";
import { Link } from "react-router-dom";

import { aiInsightsApi, type ForecastDetail, type Insight, type StockProjectionResult } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { ErrorBox, money, useLoad } from "@/pages/purchases/shared";
import { incomingLine, lateOrderNote, noSuggestionNote, supplyActions, supplyStamp } from "../supply/supply-text";
import { EvidenceCards, OtherSignals, Replenishment, StockChart, fmt } from "./detail-parts";
import { describeFinding, formatDate, valueNote } from "./describe-finding";
import { CompareBars } from "./finding-card";
import { afterOrderCheck, incomingCard, quantityExplanation, rateCard, stockCard } from "./stock-evidence";
import { actionStory, forecastTrust, otherProblems, reasonLines, stockStory, unitOf } from "./stock-summary";
import { ReasonLines, Spoken, SummaryBlock } from "./summary-block";

/**
 * The stock alert as four questions an owner asks, each answered in plain words first, with the full detail behind its icon:
 * what is happening, what the system rests on, what to do, and what else is wrong with the product.
 */
export function StockDetail({ finding, forecast, onShowForecast }: {
  finding: Insight;
  /** The product's forecast, read once for both tabs of the alert. */
  forecast: { data: ForecastDetail | null | undefined; loading: boolean };
  onShowForecast: () => void;
}) {
  const projection = useLoad(() => aiInsightsApi.stockProjection(finding.id), [finding.id]);
  const outlook = useLoad(() => aiInsightsApi.inventoryOutlook({ search: "", type: "", priority: "", page: 1, pageSize: 1, variantId: finding.variantId }), [finding.variantId]);
  const item = outlook.data?.state === "READY" ? outlook.data.items.find((entry) => entry.variantId === finding.variantId) ?? null : null;
  const view = describeFinding(finding);
  const { supply } = finding;
  const covered = supply?.state === "COVERED";
  const detail = forecast.data ?? null;
  const actions = supply ? supplyActions(supply, finding.variantId) : [];
  const others = item ? item.signals.filter((signal) => signal.id !== finding.id) : [];
  const unit = unitOf(finding);
  const lowConfidence = forecastTrust(detail, finding.metrics, forecast.loading).tone !== "good";
  const other = others.length ? otherProblems(others.map((signal) => signal.type)) : null;

  return (
    <div className="sb-stack">
      <SummaryBlock detail={<WhatDetail finding={finding} projection={projection} />} title="Chuyện gì đang xảy ra?">
        <Spoken className="sb-lead" text={stockStory(finding)} />
        {!covered && view.bar && <CompareBars bar={view.bar} />}
      </SummaryBlock>

      <SummaryBlock
        detail={(
          <>
            <EvidenceCards cards={[stockCard(finding), rateCard(finding, detail, forecast.loading, false), incomingCard(finding)]} />
            <Button className="sb-link" onClick={onShowForecast} size="sm" type="button" variant="link">Xem dự báo chi tiết →</Button>
          </>
        )}
        title="Vì sao hệ thống cảnh báo?"
      >
        <ReasonLines label="Các căn cứ" lines={reasonLines(finding, detail, forecast.loading)} />
      </SummaryBlock>

      <SummaryBlock detail={<ActionDetail finding={finding} projection={projection} />} title="Nên làm gì?">
        {supply || !item?.replenishment ? <Spoken className="sb-lead" text={actionStory(supply, unit, { lowConfidence })} /> : <Replenishment item={item} />}
        {actions.length > 0 ? (
          <div className="td-detail-actions">
            {actions.map((action, index) => <Button asChild key={action.to} size="sm" variant={index === 0 ? "default" : "outline"}><Link to={action.to}>{action.label}</Link></Button>)}
          </div>
        ) : !supply && (
          <div className="td-detail-actions"><Button asChild size="sm"><Link to={view.primary.to}>{view.primary.label}</Link></Button></div>
        )}
      </SummaryBlock>

      {outlook.loading && <p className="bd-modal-note" role="status">Đang tải các thông tin liên quan…</p>}
      <ErrorBox error={outlook.error} />
      {item && other && (
        <SummaryBlock detail={<OtherSignals item={item} skipId={finding.id} />} title="Mặt hàng này còn vấn đề gì khác?">
          <Spoken className="sb-lead" text={other.lead} />
          {other.hints.length > 0 && <ul className="sb-points">{other.hints.map((hint) => <li key={hint}>{hint}</li>)}</ul>}
        </SummaryBlock>
      )}
    </div>
  );
}

type Projection = { data: StockProjectionResult | null | undefined; loading: boolean; error: unknown };

/** Behind "Chuyện gì đang xảy ra?": the projected stock, what the money at risk means and when the alert was first raised. */
function WhatDetail({ finding, projection }: { finding: Insight; projection: Projection }) {
  const { supply } = finding;
  return (
    <>
      <h5>Tồn kho dự kiến</h5>
      {projection.loading && <p className="bd-modal-note" role="status">Đang tính tồn kho dự kiến…</p>}
      {!projection.loading && projection.error && <p className="bd-modal-note" role="alert">Chưa tính được tồn kho dự kiến lúc này.</p>}
      {!projection.loading && !projection.error && (projection.data?.projection
        ? <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}><StockChart currentStock={supply?.stockAvailable ?? null} result={projection.data} /></Suspense>
        : <p className="bd-modal-note">Chưa vẽ được tồn kho dự kiến vì mặt hàng chưa có số liệu bán gần đây hoặc chưa có dự báo (hoặc dự báo đã cũ).</p>)}
      {finding.valueAtRisk !== null && finding.valueAtRisk > 0 && (
        <p className="bd-modal-note">Doanh thu có thể bỏ lỡ: {money(finding.valueAtRisk)}. {valueNote(finding.type)}</p>
      )}
      <p className="bd-modal-note">Phát hiện lần đầu: {formatDate(finding.firstDetectedAt)} · Lần phân tích gần nhất: {formatDate(finding.lastDetectedAt)}.</p>
    </>
  );
}

/** Behind "Nên làm gì?": the orders on the way, how the quantity was worked out and what the stock does after it lands. */
function ActionDetail({ finding, projection }: { finding: Insight; projection: Projection }) {
  const { supply } = finding;
  if (!supply) return <p className="bd-modal-note">Chưa đọc được tồn kho và đơn đang về lúc này; các số liệu là của lần phân tích gần nhất.</p>;
  const quantity = quantityExplanation(supply);
  const check = afterOrderCheck(projection.data, supply);
  const late = lateOrderNote(supply);
  const missing = noSuggestionNote(supply);
  return (
    <>
      {supply.incoming.length > 0 && <>
        <h5>Đơn đang về</h5>
        <ul className="sb-list">{[...supply.incoming].sort((a, b) => a.arrivalDate.localeCompare(b.arrivalDate)).map((order) => <li className={order.overdue ? "overdue" : undefined} key={order.poId}>{incomingLine(order)}</li>)}</ul>
        {supply.hasOverdueOrder && <p className="bd-modal-note">Đơn đã quá ngày giao: khi tính, hệ thống tạm giả định hàng về sớm nhất vào ngày mai.</p>}
      </>}
      {late && <p className="sp-late">{late}</p>}
      {missing && <p className="td-no-suggestion">{missing}</p>}
      {quantity && supply.suggestion && <>
        <h5>Vì sao nên nhập {fmt(supply.suggestion.qty)} sản phẩm?</h5>
        {quantity.whyNow && <p>{quantity.whyNow}</p>}
        <div className="td-steps">
          {quantity.steps.map((step) => (
            <article key={step.key}>
              <h5>{step.title}</h5>
              <strong>{step.headline}</strong>
              {step.lines.map((line) => <p key={line}>{line}</p>)}
            </article>
          ))}
        </div>
        {quantity.formula && <p className="td-formula"><span>Phép tính:</span> <code>{quantity.formula}</code> <small>{quantity.formulaNote}</small></p>}
        <p className="bd-modal-note">{supply.suggestion.amount !== null ? `Tạm tính ${money(supply.suggestion.amount)}` : "Chi phí chỉ chủ cửa hàng xem được"}{supply.suggestion.supplierName ? ` · ${supply.suggestion.supplierName}` : ""}{supply.onOrder > 0 ? " · đã trừ hàng đang về" : ""}.</p>
      </>}
      {check && <p className="td-confidence">{check}</p>}
      <p className="bd-modal-note">{supplyStamp(supply)}.</p>
    </>
  );
}
