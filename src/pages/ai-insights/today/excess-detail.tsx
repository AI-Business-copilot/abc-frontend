import { Suspense, lazy, useMemo } from "react";
import { Link } from "react-router-dom";

import { aiInsightsApi, type Insight } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { ErrorBox, useLoad } from "@/pages/purchases/shared";
import { addDays } from "../charts/chart-utils";
import { buildExcessChart } from "../charts/excess-chart-data";
import { MilestoneStrip } from "../charts/milestones";
import { buildSlowChart, buildSlowMilestones } from "../charts/slow-chart-data";
import { shopToday } from "../hide-utils";
import { EvidenceCards, OtherSignals } from "./detail-parts";
import { describeFinding, formatDate } from "./describe-finding";
import { excessEvidence } from "./excess-evidence";
import { CompareBars } from "./finding-card";

const ExcessChart = lazy(() => import("../charts/excess-chart").then((module) => ({ default: module.ExcessChart })));
const SlowChart = lazy(() => import("../charts/slow-chart").then((module) => ({ default: module.SlowChart })));

const num = (record: Record<string, unknown>, key: string) => {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

/**
 * The evidence of an alert about excess or slow stock: the conclusion, the stock and money it holds, how it sells and
 * what is on order, how the stock would shrink (or when it last sold), then what to do and what this cannot tell.
 */
export function ExcessDetail({ finding }: { finding: Insight }) {
  const history = useLoad(() => aiInsightsApi.salesHistory(finding.id), [finding.id]);
  const outlook = useLoad(() => aiInsightsApi.inventoryOutlook({ search: "", type: "", priority: "", page: 1, pageSize: 1, variantId: finding.variantId }), [finding.variantId]);
  const item = outlook.data?.state === "READY" ? outlook.data.items.find((entry) => entry.variantId === finding.variantId) ?? null : null;
  const view = describeFinding(finding);
  const overstock = finding.type === "OVERSTOCK";
  const read = history.data?.history ?? null;
  const loading = history.loading;
  const readFailed = !loading && (Boolean(history.error) || !read);

  const slowModel = useMemo(() => (overstock ? null : buildSlowChart(read)), [overstock, read]);
  const evidence = excessEvidence(finding, read, slowModel);
  const today = read ? addDays(read.asOf, 1) : shopToday();
  const excessModel = useMemo(() => {
    if (!overstock) return null;
    const stock = read?.stockAvailable ?? num(finding.metrics, "stockAvailable");
    const rate = num(finding.metrics, "avgDaily30");
    if (stock === null || rate === null) return null;
    return buildExcessChart({ stock, dailyRate: rate, targetDays: num(finding.metrics, "targetDays"), incoming: read?.incoming ?? [], today });
  }, [overstock, read, finding.metrics, today]);
  const slowDates = useMemo(() => {
    if (overstock) return null;
    const m = finding.metrics;
    return buildSlowMilestones({
      today, neverSold: evidence.neverSold,
      daysWithoutSale: num(m, "daysWithoutSale") ?? read?.daysSinceLastSale ?? null,
      lastSale: slowModel?.lastSale ? { day: slowModel.lastSale.day, units: slowModel.lastSale.units } : null,
      noSaleDays: num(m, "noSaleDays"), maxUnits: num(m, "maxUnitsInWindow"), sold30: num(m, "sold30"), ageDays: num(m, "ageDays"),
      stock: read?.stockAvailable ?? num(m, "stockAvailable"), cost: num(m, "costPrice"),
    });
  }, [overstock, today, evidence.neverSold, read, slowModel, finding.metrics]);

  const chartTitle = overstock ? "Tồn kho nếu bán đều" : evidence.neverSold ? "Các mốc" : "Số bán từng ngày";
  return (
    <>
      <section aria-label="Kết luận" className="td-detail-section">
        <h4>{view.title}</h4>
        <p className="td-summary">{view.conclusion ?? view.summary}</p>
        {view.bar && <CompareBars bar={view.bar} />}
        {view.notes.map((note) => <p className="bd-modal-note" key={note}>{note}</p>)}
      </section>

      <section aria-label="Ba căn cứ" className="td-detail-section">
        <h4>Ba căn cứ</h4>
        <EvidenceCards cards={evidence.cards} />
      </section>

      {evidence.neverSold && slowDates && (
        <section className="td-detail-section">
          <h4>{chartTitle}</h4>
          <MilestoneStrip items={slowDates.milestones} />
        </section>
      )}
      {!evidence.neverSold && (
        <section className="td-detail-section">
          <h4>{chartTitle}</h4>
          {loading && <p className="bd-modal-note" role="status">Đang tải số liệu…</p>}
          {readFailed && <p className="bd-modal-note" role="status">
            {overstock ? "Chưa đọc được các đơn nhập đang về lúc này, nên biểu đồ chưa cộng hàng đang về." : "Chưa đọc được số bán từng ngày lúc này, nên chưa vẽ được biểu đồ."}
          </p>}
          {!loading && overstock && !excessModel && <p className="bd-modal-note">Chưa đủ số liệu để vẽ tồn kho dự kiến.</p>}
          {!loading && !overstock && !readFailed && !slowModel && <p className="bd-modal-note">Chưa đủ lịch sử bán để vẽ biểu đồ.</p>}
          {!loading && excessModel && <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}><ExcessChart model={excessModel} /></Suspense>}
          {slowModel && slowDates && <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}><SlowChart milestones={slowDates.milestones} model={slowModel} thresholdDay={slowDates.thresholdDay} /></Suspense>}
        </section>
      )}

      <section className="td-detail-section">
        <h4>Nên làm gì tiếp theo</h4>
        {evidence.pauseNote && <p className="td-pause" role="status"><strong>Tạm dừng nhập thêm.</strong> {evidence.pauseNote}</p>}
        <ul className="td-basis">{evidence.guidance.map((line) => <li key={line}>{line}</li>)}</ul>
        {evidence.promotionHint && <p className="td-promo-hint">{evidence.promotionHint}</p>}
        <ul className="td-basis td-limits">{evidence.limits.map((line) => <li key={line}>{line}</li>)}</ul>
        <div className="td-detail-actions">
          <Button asChild size="sm"><Link to={view.primary.to}>{view.primary.label}</Link></Button>
          {evidence.firstOrder && <Button asChild size="sm" variant="outline"><Link to={`/purchases/${evidence.firstOrder.poId}`}>Xem đơn {evidence.firstOrder.poCode}</Link></Button>}
        </div>
      </section>

      {outlook.loading && <p className="bd-modal-note" role="status">Đang tải các thông tin liên quan…</p>}
      <ErrorBox error={outlook.error} />
      {item && <OtherSignals item={item} skipId={finding.id} />}
      <p className="bd-modal-note">Phát hiện lần đầu: {formatDate(finding.firstDetectedAt)}.</p>
    </>
  );
}
