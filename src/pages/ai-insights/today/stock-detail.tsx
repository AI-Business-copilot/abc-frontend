import { Link } from "react-router-dom";

import { aiInsightsApi, type Insight } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { DetailLine } from "@/pages/business-data/shared";
import { ErrorBox, useLoad } from "@/pages/purchases/shared";
import { SupplyPanel } from "../supply/supply-panel";
import { noSuggestionNote, supplyActions, supplyHeadline, supplyTodo } from "../supply/supply-text";
import { DemandPart, ExplainPart, OtherSignals, Replenishment, fmt, useForecast } from "./detail-parts";
import { describeFinding, formatDate, valueNote } from "./describe-finding";
import { CompareBars } from "./finding-card";
import { confidenceSentence, incomingCard, quantityExplanation, rateCard, stockCard, type EvidenceCard } from "./stock-evidence";

function EvidenceCards({ cards }: { cards: EvidenceCard[] }) {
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

/**
 * The evidence of a stock-risk alert in the order an owner reads it: the conclusion, the three things it rests on,
 * the sales and forecast, then what to order and why. Explanations are folded away until asked for.
 */
export function StockDetail({ finding }: { finding: Insight }) {
  const forecast = useForecast(finding.variantId);
  const outlook = useLoad(() => aiInsightsApi.inventoryOutlook({ search: "", type: "", priority: "", page: 1, pageSize: 1, variantId: finding.variantId }), [finding.variantId]);
  const item = outlook.data?.state === "READY" ? outlook.data.items.find((entry) => entry.variantId === finding.variantId) ?? null : null;
  const view = describeFinding(finding);
  const { supply } = finding;
  const covered = supply?.state === "COVERED";
  const detail = forecast.data ?? null;
  const actions = supply ? supplyActions(supply, finding.variantId) : [];
  const note = supply ? noSuggestionNote(supply) : null;
  const quantity = quantityExplanation(supply);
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

      <section className="td-detail-section">
        <h4>Bán hàng gần đây và dự báo</h4>
        {forecast.loading
          ? <p className="bd-modal-note" role="status">Đang tải lịch sử bán và dự báo…</p>
          : <>
            <DemandPart detail={detail} finding={finding} />
            {detail && <>
              {confidence && <p className="td-confidence">{confidence}</p>}
              <details className="ai-details"><summary>Vì sao dự báo như vậy và độ tin cậy</summary><ExplainPart detail={detail} /></details>
            </>}
          </>}
      </section>

      <section className="td-detail-section">
        <h4>{supply ? "Tình hình nhập hàng và số lượng nên nhập" : "Nhập hàng"}</h4>
        {supply ? <>
          <p className="td-todo"><strong>Nên làm:</strong> {supplyTodo(supply.state)}.</p>
          <SupplyPanel showIncoming={false} supply={supply} />
          {note && <p className="td-no-suggestion">{note}</p>}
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
              {quantity.formula && <p className="td-formula"><span>Phép tính:</span> <code>{quantity.formula}</code> <small>(nhu cầu + tồn dự phòng − hàng có sẵn và đang về)</small></p>}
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
