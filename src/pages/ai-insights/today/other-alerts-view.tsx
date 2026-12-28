import { ChevronDown } from "lucide-react";
import { useState } from "react";

import type { InventoryOutlookItem } from "@/api/ai-insights";
import { GoToAlert } from "./detail-parts";
import { SeverityBadge } from "./finding-card";
import { shopToday } from "../hide-utils";
import { otherAlerts, type OtherAlertRow } from "./other-alerts";
import { GuideRow, SummaryBlock } from "./summary-block";

/**
 * "Cảnh báo khác của mặt hàng": a short list, one line per other alert of the product with the way to it; the current ones
 * by their level, the ones with old information apart and deeper. Nothing at all when the product has no other alert.
 */
export function OtherAlertsBlock({ item, skipId, unit, openingAtMark = 0 }: { item: InventoryOutlookItem; skipId: string; unit: string; openingAtMark?: number }) {
  const alerts = otherAlerts(item.signals, skipId, unit, shopToday(), openingAtMark);
  const [more, setMore] = useState(false);
  const [staleOpen, setStaleOpen] = useState(false);
  if (!alerts) return null;
  const rest = alerts.current.length - alerts.shown;
  const rows = more ? alerts.current : alerts.current.slice(0, alerts.shown);
  return (
    <SummaryBlock title="Cảnh báo khác của mặt hàng">
      <div className="oa">
        {rows.length > 0 && (
          <ul aria-label="Các cảnh báo khác hiện tại" className="oa-list">
            {rows.map((row) => <AlertLine key={row.id} row={row} sku={item.sku} />)}
            {rest > 0 && (
              <li className="oa-more-row">
                <button aria-expanded={more} className={`oa-more${more ? " open" : ""}`} onClick={() => setMore((value) => !value)} type="button">
                  {more ? "Thu gọn" : `Xem thêm ${rest} cảnh báo`} <ChevronDown aria-hidden="true" size={15} />
                </button>
              </li>
            )}
          </ul>
        )}
        {alerts.stale.length > 0 && (
          <GuideRow onToggle={() => setStaleOpen((value) => !value)} open={staleOpen} small title={`Xem ${alerts.stale.length} cảnh báo có thông tin cũ`}>
            <div className="oa-stale">
              <p className="oa-stale-note">Cần cập nhật hoặc kiểm tra lại dữ liệu trước khi dùng những thông tin này để quyết định.</p>
              <ul aria-label="Các cảnh báo có thông tin cũ" className="oa-list">
                {alerts.stale.map((row) => <AlertLine key={row.id} row={row} sku={item.sku} stale />)}
              </ul>
            </div>
          </GuideRow>
        )}
      </div>
    </SummaryBlock>
  );
}

function AlertLine({ row, sku, stale = false }: { row: OtherAlertRow; sku: string; stale?: boolean }) {
  return (
    <li aria-label={row.title} className="oa-row">
      <div className="oa-main">
        <p className="oa-title">{row.title}</p>
        {row.facts.length > 0 && <p className="oa-facts">{row.facts.join(" · ")}</p>}
      </div>
      <div className="oa-side">
        {stale ? <span className="oa-old">Thông tin cũ</span> : row.severity && <SeverityBadge severity={row.severity} />}
        <GoToAlert alert={{ id: row.id, type: row.type, sku }} ariaLabel={row.linkLabel} />
      </div>
    </li>
  );
}
