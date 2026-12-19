import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";

import type { Insight, InsightSeverity } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { money } from "@/pages/purchases/shared";
import { HideControl } from "../hide-control";
import { expectedStockoutDate, hideReminder, isHidden, shopToday } from "../hide-utils";
import { SupplyPanel } from "../supply/supply-panel";
import { SUPPLY_STATE_LABELS, noSuggestionNote, supplyActions } from "../supply/supply-text";
import { LotHandlingActions } from "@/pages/inventory/scrap/components/lot-handling";
import { describeFinding, handlingOf, valueNote, type CompareBar, type ReturnInfo } from "./describe-finding";
import { GROUP_OF_TYPE, SEVERITY_LABELS } from "./labels";
import { PeriodBars } from "./period-bars";
import { closeShortOrder, orderProgressLine } from "./order-progress";
import { CloseShortHint } from "./order-progress-view";
import { StockTimeline } from "./stock-timeline";
import { cardTodo, stockStory, unitOf } from "./stock-summary";
import { Spoken } from "./summary-block";

export function SeverityBadge({ severity }: { severity: InsightSeverity }) {
  return <span className={`ai-sev ai-sev-${severity.toLowerCase()}`}>{SEVERITY_LABELS[severity]}</span>;
}

export function CompareBars({ bar }: { bar: CompareBar }) {
  const scale = Math.max(bar.a.days, bar.b.days, 1);
  const width = (days: number) => `${Math.max(2, (Math.max(days, 0) / scale) * 100)}%`;
  const Icon = bar.short ? AlertTriangle : CheckCircle2;
  return (
    <div className="td-compare" role="group" aria-label={`${bar.a.label} so với ${bar.b.label}`}>
      <div className="td-compare-row">
        <span>{bar.a.label}</span>
        <div className="td-track"><i className={bar.short ? "bad" : "good"} style={{ width: width(bar.a.days) }} /></div>
        <strong>{bar.a.days === 0 ? "Trong ngày" : `${bar.a.days.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ngày`}</strong>
      </div>
      <div className="td-compare-row">
        <span>{bar.b.label}</span>
        <div className="td-track"><i className="ref" style={{ width: width(bar.b.days) }} /></div>
        <strong>{bar.b.days.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ngày</strong>
      </div>
      <p className={`td-verdict ${bar.short ? "bad" : "good"}`}><Icon aria-hidden="true" size={14} /> {bar.verdict}</p>
    </div>
  );
}

/** What happens to the lot at its handling mark, so the owner knows before it gets there whether it goes back or is lost. */
export function ReturnInfoBox({ info }: { info: ReturnInfo }) {
  return (
    <div aria-label="Đổi trả với nhà cung cấp" className={`td-return td-return-${info.tone}`} role="note">
      <strong>{info.title}</strong>
      <span>{info.text}</span>
      <Link className="td-return-link" to={info.link.to}>{info.link.label}</Link>
    </div>
  );
}

type HideHandlers = { onHide: (item: Insight, days: number) => void; onUnhide: (item: Insight) => void };

/** The lot's handling when the alert is about a lot at its mark: the card then offers both the return slip and quarantine. */
export function lotAtMark(item: Insight) {
  const handling = item.type === "EXPIRATION_RISK" && item.metrics.stage === "CLEARANCE" && item.lotItemId ? handlingOf(item.metrics.lotHandling) : null;
  return handling && handling.stage === "AT_MARK" ? handling : null;
}

export function FindingCard({ item, canManage, busy, onOpen, onHide, onUnhide, onLotChanged, focused = false }: {
  item: Insight; canManage: boolean; busy: boolean; onOpen: (item: Insight) => void;
  /** The card the owner was just sent to from another alert: it stands out for a moment. */
  focused?: boolean;
  /** After the lot was quarantined from the card: the message to show, and the alerts are read again. */
  onLotChanged?: (message: string) => void;
} & HideHandlers) {
  const view = describeFinding(item);
  const today = shopToday();
  const hidden = isHidden(item.hiddenUntil, today);
  const reminder = hideReminder(item.hiddenUntil, expectedStockoutDate(item.metrics, today), today);
  const { supply } = item;
  const covered = supply?.state === "COVERED";
  // Every card shows one conclusion, one small visual and the main button; a stock-risk card's button follows where the
  // orders stand.
  const group = GROUP_OF_TYPE[item.type];
  const stock = group === "out_of_stock";
  const action = stock && supply ? supplyActions(supply, item.variantId)[0] ?? null : view.primary;
  const missingNote = stock && supply && !action ? noSuggestionNote(supply) : null;
  // A stock card tells its story in one sentence (with the money at risk) and one line on what to do.
  const todo = stock ? cardTodo(supply, unitOf(item)) : null;
  const orderLine = stock ? orderProgressLine(supply, unitOf(item)) : null;
  const closeShort = stock ? closeShortOrder(supply) : null;
  const lotHandling = lotAtMark(item);
  const lot = { id: item.lotItemId ?? "", lotId: item.lotId, lotNumber: item.lotNumber ?? "", sku: item.sku };
  return (
    <article className={`td-card sev-${(covered ? "low" : item.severity.toLowerCase())}${hidden ? " is-hidden" : ""}${covered ? " is-covered" : ""}${focused ? " is-focused" : ""}`} data-insight-id={item.id}>
      <header className="td-card-head">
        <div className="td-card-product">
          <strong>{item.productName}</strong>
          <small>{item.sku}{item.lotNumber ? ` · Lô ${item.lotNumber}` : ""}{item.category ? ` · ${item.category}` : ""}</small>
        </div>
        <div className="td-card-badges">
          {!item.current && <span className="td-chip stale" title="Thông tin này có thể đã thay đổi. Hãy phân tích lại trước khi quyết định.">Thông tin cũ</span>}
          {view.stage && !covered && <span className={`td-chip stage-${view.stage.key.toLowerCase()}`}>{view.stage.label}</span>}
          {covered ? <span className="td-chip covered">Đã đủ hàng</span> : <SeverityBadge severity={item.severity} />}
        </div>
      </header>
      <h3>{covered ? "Không còn nguy cơ hết hàng" : view.title}</h3>
      {stock
        ? <Spoken className="td-summary" text={stockStory(item)} />
        : !covered && <p className="td-summary">{view.conclusion ?? view.summary}</p>}
      {!covered && view.returnInfo && <ReturnInfoBox info={view.returnInfo} />}
      {!covered && view.bar && (stock ? <StockTimeline bar={view.bar} finding={item} /> : <CompareBars bar={view.bar} />)}
      {!covered && view.periods && <PeriodBars periods={view.periods} />}
      {!covered && !stock && view.notes.map((note) => <p className="td-no-suggestion" key={note}>{note}</p>)}
      {stock && todo && <p className={`td-todo-line sp-${supply!.state.toLowerCase().replace("_", "-")}`}><span className="sp-chip">{SUPPLY_STATE_LABELS[supply!.state]}</span> <Spoken as="span" text={todo} /></p>}
      {stock && !covered && orderLine && <p className="td-order-line">{orderLine}</p>}
      {stock && !covered && closeShort && <CloseShortHint className="td-close-hint" poCode={closeShort.poCode} poId={closeShort.poId} />}
      {!stock && supply && <SupplyPanel compact supply={supply} />}
      {!stock && missingNote && <p className="td-no-suggestion">{missingNote}</p>}
      {!stock && !covered && item.valueAtRisk !== null && item.valueAtRisk > 0 && view.valueLabel && (
        <p className="td-value"><span>{view.valueLabel}</span> <strong>{money(item.valueAtRisk)}</strong><small>{valueNote(item.type)}</small></p>
      )}
      {reminder && !covered && <p className="td-hide-reminder" role="status">{reminder}</p>}
      <footer className="td-card-actions">
        {lotHandling
          ? <LotHandlingActions fallback={<Button asChild size="sm"><Link to={`/inventory/lots?focus=${encodeURIComponent(lot.id)}`}>Xem lô hàng</Link></Button>} handling={lotHandling} lot={lot} onDone={onLotChanged} />
          : action && <Button asChild size="sm"><Link aria-label={`${action.label} ${item.productName}`} to={action.to}>{action.label}</Link></Button>}
        <Button aria-label={`Xem căn cứ ${item.productName}`} onClick={() => onOpen(item)} size="sm" type="button" variant={action || lotHandling ? "outline" : "default"}>Xem căn cứ</Button>
        {canManage && (!covered || hidden) && (
          <HideControl busy={busy} hiddenUntil={hidden ? item.hiddenUntil : null} name={item.productName} onHide={(days) => onHide(item, days)} onUnhide={() => onUnhide(item)} />
        )}
      </footer>
    </article>
  );
}
