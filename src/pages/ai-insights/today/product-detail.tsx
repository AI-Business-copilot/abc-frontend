import type { ReactNode } from "react";

import type { Insight } from "@/api/ai-insights";
import { Modal } from "@/components/ui/modal";
import { ErrorBox } from "@/pages/purchases/shared";
import { HideControl } from "../hide-control";
import { ProductForecastCheck } from "../replenishment/forecast-check-section";
import { expectedStockoutDate, hideReminder, isHidden, shopToday } from "../hide-utils";
import { SeverityBadge } from "./finding-card";
import { GROUP_OF_TYPE, TYPE_LABELS } from "./labels";
import { StockDetail } from "./stock-detail";
import { DeclineDetail } from "./decline-detail";
import { ExcessDetail } from "./excess-detail";
import { ExpiryDetail } from "./expiry-detail";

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
      <ProductForecastCheck variantId={finding.variantId} />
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

/** The evidence of an alert, laid out for the kind of problem it is about. */
function Evidence({ finding, canManage, onLotChanged }: { finding: Insight; canManage: boolean; onLotChanged?: (message: string) => void }) {
  switch (GROUP_OF_TYPE[finding.type]) {
    case "out_of_stock": return <StockDetail finding={finding} />;
    case "declining": return <DeclineDetail finding={finding} />;
    case "excess": return <ExcessDetail finding={finding} />;
    case "expiry": return <ExpiryDetail canManage={canManage} finding={finding} onLotChanged={onLotChanged} />;
  }
}

export function ProductDetail({ finding, canManage, busy, error, onClose, onHide, onUnhide, onLotChanged }: {
  finding: Insight | null; canManage: boolean; busy: boolean; error: string; onClose: () => void;
  onLotChanged?: (message: string) => void;
} & HideHandlers) {
  return (
    <Modal onClose={onClose} open={finding !== null} size="wide" title="Căn cứ của cảnh báo">
      {finding && (
        <DetailFrame busy={busy} canManage={canManage} error={error} finding={finding} key={finding.id} onHide={onHide} onUnhide={onUnhide}>
          <Evidence canManage={canManage} finding={finding} onLotChanged={onLotChanged} />
        </DetailFrame>
      )}
    </Modal>
  );
}
