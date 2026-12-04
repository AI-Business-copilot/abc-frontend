import { Suspense } from "react";
import { Link } from "react-router-dom";

import { aiInsightsApi, type Insight } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { DetailLine } from "@/pages/business-data/shared";
import { ErrorBox, useLoad } from "@/pages/purchases/shared";
import { SupplyPanel } from "../supply/supply-panel";
import { noSuggestionNote, supplyActions, supplyHeadline, supplyTodo } from "../supply/supply-text";
import { DemandPart, EvidenceCards, ExplainPart, OtherSignals, Replenishment, StockChart, fmt, useForecast } from "./detail-parts";
import { describeFinding, formatDate, valueNote } from "./describe-finding";
import { CompareBars } from "./finding-card";
import { afterOrderCheck, confidenceSentence, incomingCard, quantityExplanation, rateCard, stockCard } from "./stock-evidence";

/**
 * The evidence of a stock-risk alert in the order an owner reads it: the conclusion, the three things it rests on,
 * the sales and forecast, then what to order and why. Explanations are folded away until asked for.
 */
export function StockDetail({ finding }: { finding: Insight }) {
  const forecast = useForecast(finding.variantId);
  const projection = useLoad(() => aiInsightsApi.stockProjection(finding.id), [finding.id]);
  const outlook = useLoad(() => aiInsightsApi.inventoryOutlook({ search: "", type: "", priority: "", page: 1, pageSize: 1, variantId: finding.variantId }), [finding.variantId]);
  const item = outlook.data?.state === "READY" ? outlook.data.items.find((entry) => entry.variantId === finding.variantId) ?? null : null;
  const view = describeFinding(finding);
  const { supply } = finding;
  const covered = supply?.state === "COVERED";
  const detail = forecast.data ?? null;
  const actions = supply ? supplyActions(supply, finding.variantId) : [];
  const note = supply ? noSuggestionNote(supply) : null;
  const quantity = quantityExplanation(supply);
  const check = afterOrderCheck(projection.data, supply);
  const confidence = confidenceSentence(detail);
  const cards = [stockCard(finding), rateCard(finding, detail, forecast.loading), incomingCard(finding)];

  return (
    <>
      <section aria-label="Kết luận" className="td-detail-section">
        <h4>{covered ? "Không còn nguy cơ hết hàng" : view.title}</h4>
        <p className="td-summary">{covered && supply ? supplyHeadline(supply) : view.conclusion ?? view.summary}</p>
        {!covered && view.bar && <CompareBars bar={view.bar} />}
        {!covered && finding.valueAtRisk !== null && finding.valueAtRisk > 0 && view.valueLabel && <>
          <DetailLine amount label={view.valueLabel} value={finding.valueAtRisk} />
          <p className="bd-modal-note">{valueNote(finding.type)}</p>
        </>}
      </section>

      <section aria-label="Ba căn cứ" className="td-detail-section">
        <h4>Ba căn cứ</h4>
        <EvidenceCards cards={cards} />
      </section>

      <section aria-label="Tồn kho dự kiến" className="td-detail-section">
        <h4>Tồn kho dự kiến</h4>
        {projection.loading && <p className="bd-modal-note" role="status">Đang tính tồn kho dự kiến…</p>}
        {!projection.loading && projection.error && <p className="bd-modal-note" role="alert">Chưa tính được tồn kho dự kiến lúc này. Các phần còn lại vẫn dùng được.</p>}
        {!projection.loading && !projection.error && (projection.data?.projection
          ? <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}><StockChart currentStock={supply?.stockAvailable ?? null} result={projection.data} /></Suspense>
          : <p className="bd-modal-note">Chưa vẽ được tồn kho dự kiến vì mặt hàng chưa có số liệu bán gần đây hoặc chưa có dự báo (hoặc dự báo đã cũ). Biểu đồ bán hàng bên dưới vẫn dùng được nếu có dữ liệu.</p>)}
      </section>

      <section className="td-detail-section">
        <h4>Bán hàng gần đây và dự báo</h4>
        {forecast.loading
          ? <p className="bd-modal-note" role="status">Đang tải lịch sử bán và dự báo…</p>
          : <>
            <DemandPart detail={detail} foldChart perDay={false} />
            {detail && <>
              {confidence && <p className="td-confidence">{confidence}</p>}
              <details className="ai-details"><summary>Vì sao dự báo như vậy và độ tin cậy</summary><ExplainPart detail={detail} showRange={false} /></details>
            </>}
          </>}
      </section>

      <section className="td-detail-section">
        <h4>{supply ? "Tình hình nhập hàng và số lượng nên nhập" : "Nhập hàng"}</h4>
        {supply ? <>
          <p className="td-todo"><strong>Nên làm:</strong> {supplyTodo(supply.state)}.</p>
          <SupplyPanel showIncoming={false} supply={supply} />
          {note && <p className="td-no-suggestion">{note}</p>}
          {check && <p className="td-confidence">{check}</p>}
          {quantity && supply.suggestion && (
            <details className="ai-details">
              <summary>Vì sao nên nhập {fmt(supply.suggestion.qty)} sản phẩm?</summary>
              {quantity.whyNow && <p className="td-summary">{quantity.whyNow}</p>}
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
            </details>
          )}
          {actions.length > 0 && (
            <div className="td-detail-actions">
              {actions.map((action, index) => <Button asChild key={action.to} size="sm" variant={index === 0 ? "default" : "outline"}><Link to={action.to}>{action.label}</Link></Button>)}
            </div>
          )}
        </> : <>
          <p className="bd-modal-note">Chưa đọc được tồn kho và đơn đang về lúc này; các số liệu là của lần phân tích gần nhất.</p>
          <Button asChild size="sm"><Link to={view.primary.to}>{view.primary.label}</Link></Button>
        </>}
      </section>
      {!supply && item && <Replenishment item={item} />}

      {outlook.loading && <p className="bd-modal-note" role="status">Đang tải các thông tin liên quan…</p>}
      <ErrorBox error={outlook.error} />
      {item && <OtherSignals item={item} skipId={finding.id} />}
      <p className="bd-modal-note">Phát hiện lần đầu: {formatDate(finding.firstDetectedAt)}.</p>
    </>
  );
}
