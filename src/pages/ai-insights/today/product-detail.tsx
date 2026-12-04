import { Link } from "react-router-dom";
import type { ReactNode } from "react";

import { aiInsightsApi, type Insight } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { DetailLine } from "@/pages/business-data/shared";
import { ErrorBox, useLoad } from "@/pages/purchases/shared";
import { HideControl } from "../hide-control";
import { expectedStockoutDate, hideReminder, isHidden, shopToday } from "../hide-utils";
import { DemandPart, ExplainPart, OtherSignals, Replenishment, useForecast } from "./detail-parts";
import { describeFinding, formatDate, metricRows, valueNote } from "./describe-finding";
import { CompareBars, SeverityBadge } from "./finding-card";
import { GROUP_OF_TYPE, TYPE_LABELS } from "./labels";
import { StockDetail } from "./stock-detail";

const SCENARIO_TYPES: ReadonlySet<string> = new Set(["OVERSTOCK", "SLOW_MOVING", "EXPIRATION_RISK"]);

type HideHandlers = { onHide: (item: Insight, days: number) => void; onUnhide: (item: Insight) => void };

/** What every alert shows around its evidence: who it is about, a warning when it may be out of date, and how to hide it. */
function DetailFrame({ finding, canManage, busy, error, onHide, onUnhide, children }: {
  finding: Insight; canManage: boolean; busy: boolean; error: string; children: ReactNode;
} & HideHandlers) {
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
      {children}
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

/** Evidence of the alerts about slow, excess, expiring and falling sales. */
function GenericSections({ finding }: { finding: Insight }) {
  const outlook = useLoad(() => aiInsightsApi.inventoryOutlook({ search: "", type: "", priority: "", page: 1, pageSize: 1, variantId: finding.variantId }), [finding.variantId]);
  const forecast = useForecast(finding.variantId);
  const item = outlook.data?.state === "READY" ? outlook.data.items.find((entry) => entry.variantId === finding.variantId) ?? null : null;
  const view = describeFinding(finding);
  const rows = metricRows(finding.metrics);
  const hidden = isHidden(finding.hiddenUntil, shopToday());
  return (
    <>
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
        <p className="td-todo"><strong>Nên cân nhắc:</strong> {view.todo}.</p>
        <Button asChild size="sm"><Link to={view.primary.to}>{view.primary.label}</Link></Button>
        {SCENARIO_TYPES.has(finding.type) && <Button asChild size="sm" variant="outline"><Link to={`/app/scenarios?variant=${finding.variantId}`}>Thử giảm giá để bán nhanh hơn</Link></Button>}
      </section>
      <section className="td-detail-section">
        <h4>Bán hàng gần đây và dự báo</h4>
        {forecast.loading
          ? <p className="bd-modal-note" role="status">Đang tải lịch sử bán và dự báo…</p>
          : <><DemandPart detail={forecast.data ?? null} finding={finding} />{forecast.data && <ExplainPart detail={forecast.data} />}</>}
      </section>
      {outlook.loading && <p className="bd-modal-note" role="status">Đang tải các thông tin liên quan…</p>}
      <ErrorBox error={outlook.error} />
      {item && <><OtherSignals item={item} skipId={finding.id} /><Replenishment item={item} /></>}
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
    </>
  );
}

export function ProductDetail({ finding, canManage, busy, error, onClose, onHide, onUnhide }: {
  finding: Insight | null; canManage: boolean; busy: boolean; error: string; onClose: () => void;
} & HideHandlers) {
  return (
    <Modal onClose={onClose} open={finding !== null} size="wide" title="Căn cứ của cảnh báo">
      {finding && (
        <DetailFrame busy={busy} canManage={canManage} error={error} finding={finding} key={finding.id} onHide={onHide} onUnhide={onUnhide}>
          {GROUP_OF_TYPE[finding.type] === "out_of_stock" ? <StockDetail finding={finding} /> : <GenericSections finding={finding} />}
        </DetailFrame>
      )}
    </Modal>
  );
}
