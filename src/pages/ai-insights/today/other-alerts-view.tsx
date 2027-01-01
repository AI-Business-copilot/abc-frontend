import { ChevronDown } from "lucide-react";
import { useId, useState } from "react";

import type { InsightType, InventoryOutlookItem } from "@/api/ai-insights";
import { GoToAlert } from "./detail-parts";
import { SeverityBadge } from "./finding-card";
import { shopToday } from "../hide-utils";
import { otherAlerts, type OtherAlertEntry, type OtherAlertGroup, type OtherAlertRow } from "./other-alerts";
import { GuideRow, SummaryBlock } from "./summary-block";

/**
 * "Cảnh báo khác của mặt hàng": one list by the kind of work, the lots as one group when there are several, each line with
 * the way to its alert; the ones with old information apart and deeper. Nothing at all when no other alert is left.
 * Every disclosure starts closed and, keyed by the caller, closes again for another product or analysis.
 */
export function OtherAlertsBlock({ item, skipId, skipType, unit, openingAtMark = 0, suggested = true }: {
  item: InventoryOutlookItem; skipId: string; skipType?: InsightType; unit: string; openingAtMark?: number;
  /** Whether a suggestion to order is shown beside the alert being read. */
  suggested?: boolean;
}) {
  const viewed = item.signals.find((signal) => signal.id === skipId);
  const alerts = otherAlerts(item.signals, skipId, unit, shopToday(), { openingAtMark, skipType, suggested, forecast: viewed?.metrics?.rateSource === "FORECAST" });
  const [more, setMore] = useState(false);
  const [staleOpen, setStaleOpen] = useState(false);
  if (!alerts) return null;
  const rest = alerts.current.length - alerts.shown;
  const entries = more ? alerts.current : alerts.current.slice(0, alerts.shown);
  return (
    <SummaryBlock title="Cảnh báo khác của mặt hàng">
      <div className="oa">
        {entries.length > 0 && (
          <ul aria-label="Các cảnh báo khác hiện tại" className="oa-list">
            {entries.map((entry) => <Entry entry={entry} key={entry.kind === "row" ? entry.row.id : entry.group.key} sku={item.sku} />)}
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
              <p className="oa-stale-note">Thông tin này chưa được cập nhật.</p>
              <ul aria-label="Các cảnh báo có thông tin cũ" className="oa-list">
                {alerts.stale.map((row) => <li className="oa-row" key={row.id}><AlertLine row={row} sku={item.sku} stale /></li>)}
              </ul>
            </div>
          </GuideRow>
        )}
      </div>
    </SummaryBlock>
  );
}

function Entry({ entry, sku }: { entry: OtherAlertEntry; sku: string }) {
  if (entry.kind === "group") return <Group group={entry.group} sku={sku} />;
  return <li className="oa-row"><AlertLine row={entry.row} sku={sku} /></li>;
}

/** Several alerts of one kind: the whole head opens them in place; each then has its own link. */
function Group({ group, sku }: { group: OtherAlertGroup; sku: string }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <li className={`oa-row oa-group${open ? " open" : ""}`}>
      <button aria-controls={panel} aria-expanded={open} className="oa-group-btn" onClick={() => setOpen((value) => !value)} type="button">
        <span className="oa-main">
          <span className="oa-title">{group.title}</span>
          {group.summary && <span className="oa-facts">{group.summary}</span>}
        </span>
        <span className="oa-side">
          <SeverityBadge severity={group.severity} />
          <ChevronDown aria-hidden="true" className="oa-chevron" size={18} />
        </span>
      </button>
      <div className="oa-group-panel" hidden={!open} id={panel}>
        {open && (
          <ul aria-label={group.title} className="oa-sublist">
            {group.rows.map((row) => <li className="oa-subrow" key={row.id}><AlertLine row={row} sku={sku} /></li>)}
          </ul>
        )}
      </div>
    </li>
  );
}

/** One alert: what it is, its facts and the sentence its record backs, the way to it below; its level on the right. */
function AlertLine({ row, sku, stale = false }: { row: OtherAlertRow; sku: string; stale?: boolean }) {
  return (
    <div className="oa-line">
      <div className="oa-main">
        <p className="oa-title">{row.title}</p>
        {row.facts.length > 0 && <p className="oa-facts">{row.facts.join(" · ")}</p>}
        {row.note && <p className="oa-note">{row.note}</p>}
        <GoToAlert alert={{ id: row.id, type: row.type, sku }} ariaLabel={row.linkLabel} />
      </div>
      <div className="oa-side">
        {stale ? <span className="oa-old">Thông tin cũ</span> : row.severity && <SeverityBadge severity={row.severity} />}
      </div>
    </div>
  );
}
