import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";

import type { Insight } from "@/api/ai-insights";
import { Modal } from "@/components/ui/modal";
import { ErrorBox } from "@/pages/purchases/shared";
import { HideControl } from "../hide-control";
import { expectedStockoutDate, hideReminder, isHidden, shopToday } from "../hide-utils";
import { ForecastSummary, useForecast } from "./detail-parts";
import { SeverityBadge } from "./finding-card";
import { AdjustTab } from "./adjust-tab";
import { ForecastTab, type AdjustTarget } from "./forecast-tab";
import type { LatestRun } from "./forecast-summary";
import { unitOf } from "./stock-summary";
import type { WaitContext } from "./sales-overview";
import { GROUP_OF_TYPE, TYPE_LABELS } from "./labels";
import { StockDetail, type ShowForecast } from "./stock-detail";
import { InlineExpandContext } from "./summary-block";
import { DeclineDetail } from "./decline-detail";
import { ExcessDetail } from "./excess-detail";
import { ExpiryDetail } from "./expiry-detail";

type HideHandlers = { onHide: (item: Insight, days: number) => void; onUnhide: (item: Insight) => void };
type Forecast = ReturnType<typeof useForecast>;
/** Opens the forecast tab; from the alert tab's waiting demand, with that figure to carry over. */

export const DETAIL_TABS = [
  { id: "alert", label: "Cảnh báo & xử lý" },
  { id: "forecast", label: "Dự báo bán hàng" },
  { id: "adjust", label: "Điều chỉnh theo cửa hàng" },
] as const;
type TabId = (typeof DETAIL_TABS)[number]["id"];

/** The tabs as a tablist: arrows, Home and End move between them, as the ARIA pattern has it. */
function DetailTabs({ active, onChange, idOf }: { active: TabId; onChange: (tab: TabId) => void; idOf: (tab: TabId, part: "tab" | "panel") => string }) {
  const refs = useRef<Record<TabId, HTMLButtonElement | null>>({ alert: null, forecast: null, adjust: null });
  const move = (event: KeyboardEvent) => {
    const index = DETAIL_TABS.findIndex((tab) => tab.id === active);
    const next = event.key === "ArrowRight" ? (index + 1) % DETAIL_TABS.length
      : event.key === "ArrowLeft" ? (index - 1 + DETAIL_TABS.length) % DETAIL_TABS.length
        : event.key === "Home" ? 0 : event.key === "End" ? DETAIL_TABS.length - 1 : null;
    if (next === null) return;
    event.preventDefault();
    onChange(DETAIL_TABS[next].id);
    refs.current[DETAIL_TABS[next].id]?.focus();
  };
  return (
    <div aria-label="Nội dung căn cứ" className="td-detail-tabs" onKeyDown={move} role="tablist">
      {DETAIL_TABS.map((tab) => (
        <button
          aria-controls={idOf(tab.id, "panel")} aria-selected={active === tab.id} className={`td-detail-tab${active === tab.id ? " active" : ""}`}
          id={idOf(tab.id, "tab")} key={tab.id} onClick={() => onChange(tab.id)} ref={(element) => { refs.current[tab.id] = element; }}
          role="tab" tabIndex={active === tab.id ? 0 : -1} type="button"
        >{tab.label}</button>
      ))}
    </div>
  );
}

/**
 * What every alert shows around its evidence: who it is about, a warning when it may be out of date, the three tabs (the
 * alert and what to do; the forecast; what the shop's own history adjusted in it) and how to hide it. The forecast is read
 * once for all tabs; each forecast tab is only built the first time it is opened.
 */
function DetailFrame({ finding, canManage, busy, error, onHide, onUnhide, renderEvidence, latestRun = null }: {
  finding: Insight; canManage: boolean; busy: boolean; error: string; latestRun?: LatestRun;
  renderEvidence: (forecast: Forecast, showForecast: ShowForecast) => ReactNode;
} & HideHandlers) {
  const today = shopToday();
  const hidden = isHidden(finding.hiddenUntil, today);
  const reminder = hideReminder(finding.hiddenUntil, expectedStockoutDate(finding.metrics, today), today);
  const forecast = useForecast(finding.variantId);
  const [tab, setTab] = useState<TabId>("alert");
  const [opened, setOpened] = useState<ReadonlySet<TabId>>(new Set());
  const base = useId();
  const idOf = (id: TabId, part: "tab" | "panel") => `${base}-${id}-${part}`;
  const change = (next: TabId) => {
    setTab(next);
    setOpened((seen) => (seen.has(next) ? seen : new Set([...seen, next])));
  };
  // The alert tab's waiting demand, shown atop the forecast tab only right after its link: choosing a tab drops it.
  const [waitContext, setWaitContext] = useState<WaitContext | null>(null);
  const choose = (next: TabId) => { setWaitContext(null); change(next); };
  const top = useRef<HTMLDivElement>(null);
  // A link to another tab opens it from its start, as choosing the tab does, not at the depth the link was read at.
  const goTo = (next: TabId) => { change(next); top.current?.scrollIntoView?.({ block: "start" }); };
  // A link to one block of the forecast tab ("Xem chất lượng dự báo") brings that block into view once the tab is built.
  const [section, setSection] = useState<"quality" | null>(null);
  const showForecast: ShowForecast = (context, target) => { setWaitContext(context ?? null); setSection(target ?? null); goTo("forecast"); };
  const forecastPanel = idOf("forecast", "panel");
  useEffect(() => {
    if (tab !== "forecast" || !section) return;
    let frame = 0;
    let tries = 0;
    const find = () => {
      const block = document.getElementById(forecastPanel)?.querySelector<HTMLElement>(".fq-block");
      if (block) {
        block.scrollIntoView?.({ block: "start" });
        const title = block.querySelector<HTMLElement>("h4");
        if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
        setSection(null);
      } else if (tries++ < 60) frame = requestAnimationFrame(find);
      else setSection(null);
    };
    frame = requestAnimationFrame(find);
    return () => cancelAnimationFrame(frame);
  }, [tab, section, forecastPanel]);
  // A link of block 2 may open one part of tab 3's block A: each ask is counted, so the same one asked again opens it again.
  const [adjustAsk, setAdjustAsk] = useState<{ target: AdjustTarget; n: number } | null>(null);
  const showAdjust = (target?: AdjustTarget) => {
    if (target) setAdjustAsk((value) => ({ target, n: (value?.n ?? 0) + 1 }));
    goTo("adjust");
  };
  const stockAlert = GROUP_OF_TYPE[finding.type] === "out_of_stock";
  return (
    <div className="bd-modal-content td-detail" ref={top}>
      <div className="bd-modal-intro">
        <div>
          <h3>{finding.productName}</h3>
          <p>{finding.sku}{finding.lotNumber ? ` · Lô ${finding.lotNumber}` : ""}{finding.category ? ` · ${finding.category}` : ""} · {TYPE_LABELS[finding.type]}</p>
        </div>
        <SeverityBadge severity={finding.severity} />
      </div>
      {!finding.current && <p className="inventory-stale">Thông tin này có thể đã thay đổi hoặc chưa được cập nhật ở lần phân tích mới nhất. Hãy phân tích lại và kiểm tra thực tế trước khi xử lý.</p>}
      <DetailTabs active={tab} idOf={idOf} onChange={choose} />
      <div aria-labelledby={idOf("alert", "tab")} className="td-detail-panel" hidden={tab !== "alert"} id={idOf("alert", "panel")} role="tabpanel">
        {renderEvidence(forecast, showForecast)}
        {/* The stock alert places the forecast in its own reading order; the others end with it. */}
        {!stockAlert && <ForecastSummary detail={forecast.data ?? null} loading={forecast.loading} onShowForecast={() => showForecast()} />}
      </div>
      <div aria-labelledby={idOf("forecast", "tab")} className="td-detail-panel" hidden={tab !== "forecast"} id={idOf("forecast", "panel")} role="tabpanel">
        {opened.has("forecast") && <ForecastTab detail={forecast.data ?? forecast.kept?.detail ?? null} failed={forecast.failed && !forecast.kept} loading={forecast.loading && !forecast.kept} onRetry={forecast.reload} refresh={forecast.kept ? { readAt: forecast.kept.readAt, busy: forecast.loading } : null} latestRun={latestRun} onShowAdjust={showAdjust} product={{ name: finding.productName, sku: finding.sku }} unit={unitOf(finding)} variantId={finding.variantId} waitContext={waitContext} />}
      </div>
      <div aria-labelledby={idOf("adjust", "tab")} className="td-detail-panel" hidden={tab !== "adjust"} id={idOf("adjust", "panel")} role="tabpanel">
        {opened.has("adjust") && <AdjustTab ask={adjustAsk} detail={forecast.data ?? null} loading={forecast.loading} unit={unitOf(finding)} variantId={finding.variantId} />}
      </div>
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
function Evidence({ finding, canManage, onLotChanged, forecast, onShowForecast }: {
  finding: Insight; canManage: boolean; onLotChanged?: (message: string) => void; forecast: Forecast; onShowForecast: ShowForecast;
}) {
  switch (GROUP_OF_TYPE[finding.type]) {
    case "out_of_stock": return <InlineExpandContext.Provider value><StockDetail finding={finding} forecast={forecast} onShowForecast={onShowForecast} /></InlineExpandContext.Provider>;
    case "declining": return <DeclineDetail finding={finding} />;
    case "excess": return <ExcessDetail finding={finding} />;
    case "expiry": return <ExpiryDetail canManage={canManage} finding={finding} onLotChanged={onLotChanged} />;
  }
}

export function ProductDetail({ finding, canManage, busy, error, onClose, onHide, onUnhide, onLotChanged, latestRun = null }: {
  finding: Insight | null; canManage: boolean; busy: boolean; error: string; onClose: () => void;
  /** The latest analysis the page already read: tells a forecast of an earlier one in the forecast tab. */
  latestRun?: LatestRun;
  onLotChanged?: (message: string) => void;
} & HideHandlers) {
  return (
    <Modal onClose={onClose} open={finding !== null} size="insight" title="Căn cứ của cảnh báo">
      {finding && (
        <DetailFrame
          busy={busy} canManage={canManage} error={error} finding={finding} key={finding.id} latestRun={latestRun} onHide={onHide} onUnhide={onUnhide}
          renderEvidence={(forecast, showForecast) => (
            <Evidence canManage={canManage} finding={finding} forecast={forecast} onLotChanged={onLotChanged} onShowForecast={showForecast} />
          )}
        />
      )}
    </Modal>
  );
}
