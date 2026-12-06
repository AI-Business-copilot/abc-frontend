import { Suspense, useMemo } from "react";
import { Link } from "react-router-dom";

import { aiInsightsApi, type Insight } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { ErrorBox, useLoad } from "@/pages/purchases/shared";
import { buildDeclineChart } from "../charts/decline-chart-data";
import { DeclineChart, EvidenceCards, OtherSignals } from "./detail-parts";
import { describeFinding, formatDate } from "./describe-finding";
import { declineEvidence } from "./decline-evidence";
import { PeriodBars } from "./period-bars";

const num = (record: Record<string, unknown>, key: string) => {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

/**
 * The evidence of an alert about falling sales: the conclusion, what the two periods look like and whether running out
 * of stock or a promotion may explain the drop, the days drawn, then what to look at next and what this cannot tell.
 */
export function DeclineDetail({ finding }: { finding: Insight }) {
  const history = useLoad(() => aiInsightsApi.salesHistory(finding.id), [finding.id]);
  const outlook = useLoad(() => aiInsightsApi.inventoryOutlook({ search: "", type: "", priority: "", page: 1, pageSize: 1, variantId: finding.variantId }), [finding.variantId]);
  const item = outlook.data?.state === "READY" ? outlook.data.items.find((entry) => entry.variantId === finding.variantId) ?? null : null;
  const view = describeFinding(finding);
  const model = useMemo(
    () => buildDeclineChart(history.data?.history, num(finding.metrics, "periodDays"), { recentUnits: num(finding.metrics, "recentUnits"), previousUnits: num(finding.metrics, "previousUnits") }),
    [history.data, finding.metrics],
  );
  const evidence = declineEvidence(finding, history.data?.history, model);
  const loading = history.loading;
  const readFailed = !loading && (Boolean(history.error) || !history.data?.history);
  const periods = view.periods;

  return (
    <>
      <section aria-label="Kết luận" className="td-detail-section">
        <h4>{view.title}</h4>
        <p className="td-summary">{view.conclusion ?? view.summary}</p>
        {periods && <PeriodBars periods={periods} />}
        {view.notes.map((note) => <p className="bd-modal-note" key={note}>{note}</p>)}
      </section>

      <section aria-label="Ba căn cứ" className="td-detail-section">
        <h4>Ba căn cứ</h4>
        <EvidenceCards cards={evidence.cards} />
      </section>

      <section className="td-detail-section">
        <h4>Số bán từng ngày</h4>
        {loading && <p className="bd-modal-note" role="status">Đang tải số bán từng ngày…</p>}
        {readFailed && <p className="bd-modal-note" role="status">Chưa đọc được số bán từng ngày lúc này, nên chưa vẽ được biểu đồ. Các số trên là của lần phân tích gần nhất.</p>}
        {!loading && !readFailed && !model && <p className="bd-modal-note">Chưa đủ lịch sử bán để vẽ hai kỳ so sánh.</p>}
        {model && <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}><DeclineChart model={model} /></Suspense>}
        {model && <p className="bd-modal-note">Số bán đã trừ hàng trả. Nền đỏ là những ngày cuối ngày hết hàng.</p>}
      </section>

      <section className="td-detail-section">
        <h4>Nên xem gì tiếp theo</h4>
        <ul className="td-basis">{evidence.guidance.map((line) => <li key={line}>{line}</li>)}</ul>
        {evidence.promotionHint && <p className="td-promo-hint">{evidence.promotionHint}</p>}
        <ul className="td-basis td-limits">{evidence.limits.map((line) => <li key={line}>{line}</li>)}</ul>
        <div className="td-detail-actions">
          <Button asChild size="sm"><Link to={view.primary.to}>{view.primary.label}</Link></Button>
          {evidence.stockMayExplain && <Button asChild size="sm" variant="outline"><Link to={`/app/replenishment?variant=${finding.variantId}`}>Xem gợi ý nhập</Link></Button>}
          {evidence.canSuggestPromotion && <Button asChild size="sm" variant="outline"><Link to={`/app/scenarios?variant=${finding.variantId}`}>Thử giảm giá</Link></Button>}
        </div>
      </section>

      {outlook.loading && <p className="bd-modal-note" role="status">Đang tải các thông tin liên quan…</p>}
      <ErrorBox error={outlook.error} />
      {item && <OtherSignals item={item} skipId={finding.id} />}
      <p className="bd-modal-note">Phát hiện lần đầu: {formatDate(finding.firstDetectedAt)}.</p>
    </>
  );
}
