import { Suspense, lazy, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { aiInsightsApi, type Insight, type SalesHistoryResult } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { ErrorBox, useLoad } from "@/pages/purchases/shared";
import { addDays } from "../charts/chart-utils";
import { buildExpiryChart } from "../charts/expiry-chart-data";
import { EvidenceCards, OtherSignals } from "./detail-parts";
import { describeFinding, formatDate } from "./describe-finding";
import { expiryEvidence } from "./expiry-evidence";
import { LotHandlingActions, LotHandlingOverview } from "@/pages/inventory/scrap/components/lot-handling";
import { CompareBars, lotAtMark, ReturnInfoBox } from "./finding-card";
import { SkuThresholdEditor } from "./sku-thresholds";
import { thresholdsText } from "./sku-thresholds-model";

const ExpiryChart = lazy(() => import("../charts/expiry-chart").then((module) => ({ default: module.ExpiryChart })));

const num = (record: Record<string, unknown>, key: string) => {
  const value = record[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
};

/**
 * The evidence of an alert about a lot: an expired or unsellable lot gets its facts and what to do with it; a lot that
 * may not sell in time also gets what is left of it day by day until it expires, and what the promotions say.
 */
export function ExpiryDetail({ finding, canManage = false, onLotChanged }: {
  finding: Insight; canManage?: boolean;
  /** After the lot was quarantined from here: the message, and the alert list is read again. */
  onLotChanged?: (message: string) => void;
}) {
  const [editingThresholds, setEditingThresholds] = useState(false);
  const lotHandling = lotAtMark(finding);
  const [lotVersion, setLotVersion] = useState(0);
  const [lotMessage, setLotMessage] = useState("");
  const lot = { id: finding.lotItemId ?? "", lotId: finding.lotId, lotNumber: finding.lotNumber ?? "", sku: finding.sku };
  const lotDone = (message: string) => { setLotMessage(message); setLotVersion((value) => value + 1); onLotChanged?.(message); };
  const atRisk = finding.reasonCode !== "EXPIRED_IN_STOCK" && finding.reasonCode !== "UNSELLABLE_NEAR_EXPIRY";
  // Only a lot that may not sell in time needs the promotions; the others need no extra reading.
  const history = useLoad<SalesHistoryResult | null>(() => (atRisk ? aiInsightsApi.salesHistory(finding.id) : Promise.resolve(null)), [finding.id, atRisk]);
  const outlook = useLoad(() => aiInsightsApi.inventoryOutlook({ search: "", type: "", priority: "", page: 1, pageSize: 1, variantId: finding.variantId }), [finding.variantId]);
  const item = outlook.data?.state === "READY" ? outlook.data.items.find((entry) => entry.variantId === finding.variantId) ?? null : null;
  const view = describeFinding(finding);
  const evidence = expiryEvidence(finding, history.data?.history?.promotions ?? null);
  const loadingPromotions = atRisk && history.loading;
  const m = finding.metrics;
  const customThresholds = m.customThresholds === true && typeof m.planDays === "number" && typeof m.discountDays === "number" && typeof m.clearanceDays === "number"
    ? { planDays: m.planDays, discountDays: m.discountDays, clearanceDays: m.clearanceDays } : null;

  const model = useMemo(() => {
    const expiry = (finding.expirationDate ?? (typeof finding.metrics.expirationDate === "string" ? finding.metrics.expirationDate : null))?.slice(0, 10);
    const daysLeft = num(finding.metrics, "daysToExpiry");
    const lotQuantity = num(finding.metrics, "lotQuantity");
    const left = num(finding.metrics, "atRiskQty");
    const discountDays = num(finding.metrics, "discountDays");
    const clearanceDays = num(finding.metrics, "clearanceDays");
    if (!atRisk || !expiry || daysLeft === null || lotQuantity === null || left === null) return null;
    return buildExpiryChart({
      lotQuantity, atRiskQty: left, daysToExpiry: daysLeft, startDay: addDays(expiry, -daysLeft),
      thresholds: discountDays !== null && clearanceDays !== null ? { discountDays, clearanceDays } : null,
    });
  }, [atRisk, finding.expirationDate, finding.metrics]);

  return (
    <>
      <section aria-label="Kết luận" className="td-detail-section">
        <h4>{view.title}</h4>
        {view.stage && <p><span className={`td-chip stage-${view.stage.key.toLowerCase()}`}>{view.stage.label}</span></p>}
        <p className="td-summary">{view.conclusion ?? view.summary}</p>
        {view.returnInfo && <ReturnInfoBox info={view.returnInfo} />}
        {view.bar && <CompareBars bar={view.bar} />}
        {customThresholds && <p className="bd-modal-note">Sản phẩm này dùng mốc riêng: {thresholdsText(customThresholds)}.</p>}
      </section>

      {lotHandling && finding.lotItemId && (
        <section aria-label="Tình hình xử lý lô" className="td-detail-section">
          <h4>Tình hình xử lý lô</h4>
          <p className="bd-modal-note">
            Đã trả nhà cung cấp bao nhiêu, đã cách ly bao nhiêu (kể cả hàng lỗi), còn lại bao nhiêu và còn trả được bao nhiêu, theo số liệu hiện tại của lô.
            Hàng còn tốt thì lập phiếu trả NCC; hàng lỗi hoặc không kịp trả thì cách ly.
          </p>
          {lotMessage && <p className="td-expired-summary" role="status">{lotMessage}</p>}
          <LotHandlingOverview canEditPolicy={canManage} handling={lotHandling} lotId={finding.lotId} lotItemId={finding.lotItemId} reloadKey={lotVersion} />
          <div className="td-detail-actions"><LotHandlingActions handling={lotHandling} lot={lot} onDone={lotDone} /></div>
        </section>
      )}

      <section aria-label="Ba căn cứ" className="td-detail-section">
        <h4>Ba căn cứ</h4>
        <EvidenceCards cards={evidence.cards} />
      </section>

      {atRisk && m.stage !== "CLEARANCE" && (
        <section className="td-detail-section">
          <h4>Các mốc đến ngày hết hạn</h4>
          {model
            ? <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}><ExpiryChart model={model} /></Suspense>
            : <p className="bd-modal-note">Gần đây chưa có số bán để dự kiến, nên chưa vẽ được biểu đồ. Nếu lô không có người mua, toàn bộ lô sẽ phải trả nhà cung cấp hoặc cách ly ở mốc xử lý.</p>}
        </section>
      )}

      <section className="td-detail-section">
        <h4>Nên làm gì tiếp theo</h4>
        <ul className="td-basis">{evidence.guidance.map((line) => <li key={line}>{line}</li>)}</ul>
        {loadingPromotions && <p className="bd-modal-note" role="status">Đang xem các khuyến mãi…</p>}
        {evidence.promotionHint && <p className="td-promo-hint">{evidence.promotionHint}</p>}
        <ul className="td-basis td-limits">{evidence.limits.map((line) => <li key={line}>{line}</li>)}</ul>
        <div className="td-detail-actions">
          {evidence.lotPromotion && finding.metrics.stage !== "CLEARANCE"
            ? <Button asChild size="sm"><Link to="/promotions">Xem khuyến mãi của lô</Link></Button>
            : <Button asChild size="sm"><Link to={view.primary.to}>{view.primary.label}</Link></Button>}
          {evidence.lotPromotion && finding.metrics.stage === "CLEARANCE" && <Button asChild size="sm" variant="outline"><Link to="/promotions">Xem khuyến mãi của lô</Link></Button>}
          {canManage && <Button aria-expanded={editingThresholds} onClick={() => setEditingThresholds((open) => !open)} size="sm" type="button" variant="outline">Chỉnh mốc cho sản phẩm này</Button>}
          {atRisk && !view.primary.to.startsWith("/inventory/lots") && <Button asChild size="sm" variant="outline"><Link to={finding.lotItemId ? `/inventory/lots?focus=${encodeURIComponent(finding.lotItemId)}` : "/inventory/lots"}>Xem lô hàng</Link></Button>}
        </div>
        {editingThresholds && <SkuThresholdEditor onClose={() => setEditingThresholds(false)} variantId={finding.variantId} />}
      </section>

      {outlook.loading && <p className="bd-modal-note" role="status">Đang tải các thông tin liên quan…</p>}
      <ErrorBox error={outlook.error} />
      {item && <OtherSignals item={item} skipId={finding.id} />}
      <p className="bd-modal-note">Phát hiện lần đầu: {formatDate(finding.firstDetectedAt)}.</p>
    </>
  );
}
