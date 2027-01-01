import { AlertTriangle, ArrowRight, Clock } from "lucide-react";
import { Suspense, useId, useMemo, useState } from "react";
import { Link } from "react-router-dom";

import { aiInsightsApi, type ForecastDetail, type Insight, type InventoryOutlookItem, type StockProjectionResult, type SupplyView } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { money, useLoad } from "@/pages/purchases/shared";
import { supplyActions, supplyStamp } from "../supply/supply-text";
import { Replenishment, StockChart, fmt } from "./detail-parts";
import { describeFinding, formatDate, shortDate, valueNote, type FindingAction } from "./describe-finding";
import { quantityExplanation } from "./stock-evidence";
import { OrderProgressBlock } from "./order-progress-view";
import { otherAlertsKey } from "./other-alerts";
import { OtherAlertsBlock } from "./other-alerts-view";
import { withPlannedOrder } from "./next-order";
import { MARK_NOTE, STALE_PLAN, orderTerms, planCost, planDay, planWarnings, serverLineFor, shortBeforeLanding, type PlanDay } from "./order-plan";
import {
  compareLines, ordersOutcome, ordersScenario, planChart, planOutcome, planRisk, planRiskFacts, scenarioLines, scheduleBasis, scheduleView, termsEffect, timingOf, type ScheduleView,
} from "./plan-schedule";
import { shopToday } from "../hide-utils";
import { STALE_TEXT, whyBasis } from "./why-order";
import { actionStory, doubtsQuantity, forecastTrust, qtyText, revenueBeyondRun, sellableNow, sellableSplit, shortageFacts, unitOf } from "./stock-summary";
import { overviewFigures, overviewLines, whyRow } from "./stock-overview";
import { orderDecision, type DecisionCard, type DecisionOrder, type DecisionRisk, type DecisionTiming, type OrderDecision } from "./order-decision";
import { GuideLinkRow, GuideRow, Spoken, SummaryBlock } from "./summary-block";
import { GuideLink } from "./guide-link";
import { waitContext, type WaitContext } from "./sales-overview";
import { reorderPointCheck, type Fact } from "./quantity-breakdown";
import { quantitySplit } from "./quantity-split";
import { QuantitySplitView } from "./quantity-split-view";

type Row = "why" | "chart" | "waiting" | "reorder" | "qty" | "plan";
type Projection = { data: StockProjectionResult | null | undefined; loading: boolean; error: unknown; reload?: () => void };

/**
 * The stock alert, from the basics to the detail: the opening says how much is left, when it runs out and what to do, with
 * rows that lead to why (the pace of sales, the delivery time and the stock chart), why this quantity, and the plan of the
 * orders. The grounds, the orders placed and the related alerts follow as their own blocks.
 */
export function StockDetail({ finding, forecast, onShowForecast }: {
  finding: Insight;
  /** The product's forecast, read once for both tabs of the alert. */
  forecast: { data: ForecastDetail | null | undefined; loading: boolean; failed?: boolean; reload?: () => void };
  /** Opens the forecast tab, with the waiting demand shown here when it is read from that forecast. */
  onShowForecast: (context?: WaitContext | null) => void;
}) {
  const projection = useLoad(() => aiInsightsApi.stockProjection(finding.id), [finding.id]);
  const outlook = useLoad(() => aiInsightsApi.inventoryOutlook({ search: "", type: "", priority: "", page: 1, pageSize: 1, variantId: finding.variantId }), [finding.variantId]);
  const item = outlook.data?.state === "READY" ? outlook.data.items.find((entry) => entry.variantId === finding.variantId) ?? null : null;
  const view = describeFinding(finding);
  const { supply } = finding;
  const actions = supply ? supplyActions(supply, finding.variantId) : [];
  const unit = unitOf(finding);
  // What the owner types in the plan instead of the suggested quantity (null: the suggested one). The plan and the chart
  // follow a valid one; with an invalid one the chart draws no new order at all.
  const [planText, setPlanText] = useState<string | null>(null);
  const suggestion = supply?.suggestion && supply.suggestion.qty > 0 ? supply.suggestion : null;
  const typed = planText === null ? null : Number(planText);
  const planValid = planText === null || (planText.trim() !== "" && Number.isInteger(typed) && typed! > 0);
  const planQty: number | null | undefined = !suggestion ? undefined : !planValid ? null : typed !== null && typed !== suggestion.qty ? typed : undefined;
  // A suggestion and a projected stock read on different days are not one plan: the chart then draws no order on it.
  const planMismatch = Boolean(supply && suggestion && planDay(projection.data, supply).mismatch);

  const [open, setOpen] = useState<ReadonlySet<Row>>(new Set());
  const toggle = (row: Row) => setOpen((rows) => {
    const next = new Set(rows);
    if (next.has(row)) next.delete(row); else next.add(row);
    return next;
  });
  const chartId = useId();
  // Which plan the chart draws: opened from "Kế hoạch nhập hàng", the plan tried there with its own marks; from anywhere
  // else, the stock as it stands (with the line of an order drawn as before).
  const [chartPlan, setChartPlan] = useState(false);
  // Open the stock chart where it lives, under "Vì sao…", bring it into view and put the focus on its row.
  const showChart = (plan: boolean) => {
    setChartPlan(plan);
    setOpen((rows) => new Set([...rows, "why", "chart"]));
    requestAnimationFrame(() => {
      const section = document.getElementById(chartId)?.parentElement;
      section?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      section?.querySelector<HTMLButtonElement>(".sb-guide-row")?.focus({ preventScroll: true });
    });
  };

  // One reading of what to do, by when and what ordering today leads to, for the opening and "Vì sao…" alike.
  const decision = orderDecision(finding, projection);
  const why = whyRow(supply);
  const quantity = quantitySplit(supply, unit);
  // From "Vì sao đề xuất nhập…": open the plan where it is, bring it into view and put the focus on it. The quantity tried
  // there stays as it was.
  const planId = useId();
  const showPlanRow = () => {
    setOpen((rows) => new Set([...rows, "plan"]));
    requestAnimationFrame(() => {
      const section = document.getElementById(planId)?.parentElement;
      section?.scrollIntoView?.({ behavior: "smooth", block: "start" });
      section?.querySelector<HTMLButtonElement>(".sb-guide-row")?.focus({ preventScroll: true });
    });
  };
  const showPlan = Boolean(supply && (suggestion || plansFromOrders(supply, projection.data)));
  // From the opening, with several orders on the way: bring "Tình hình nhập hàng" into view and put the focus on its title.
  // Nothing else opens or closes, nothing is loaded.
  const ordersId = useId();
  const showOrders = () => {
    const block = document.getElementById(ordersId);
    block?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    const title = block?.querySelector<HTMLElement>("h4");
    if (title) { title.tabIndex = -1; title.focus({ preventScroll: true }); }
  };

  return (
    <div className="sb-stack">
      <SummaryBlock title="Tình hình tồn kho">
        {decision ? <DecisionView actions={actions} decision={decision} onShowOrders={showOrders} /> : (
          <StaleOpening
            finding={finding} item={item} primary={view.primary}
            source={{ loading: outlook.loading, error: Boolean(outlook.error), retry: outlook.reload }}
          />
        )}
        <div className="sb-guides">
          <GuideRow description={why.description} onToggle={() => toggle("why")} open={open.has("why")} title={why.title}>
            <WhyDetail
              chartId={chartId} chartOpen={open.has("chart")} decision={decision} finding={finding} forecast={forecast}
              chartPlan={chartPlan && Boolean(suggestion)} onBaseChart={() => setChartPlan(false)}
              onChart={() => { setChartPlan(false); toggle("chart"); }} onReorder={() => toggle("reorder")} onShowForecast={onShowForecast} onWaiting={() => toggle("waiting")} waitingOpen={open.has("waiting")}
              planMismatch={planMismatch} planQty={planQty} projection={projection} reorderOpen={open.has("reorder")}
            />
          </GuideRow>
          {quantity && (
            <GuideRow
              description="Nhu cầu bán, dự phòng và quy cách"
              onToggle={() => toggle("qty")} open={open.has("qty")} title={`Vì sao đề xuất nhập ${qtyText(quantity.qty, unit)}?`}
            >
              <QuantitySplitView
                key={`${finding.id}|${supply?.evaluatedAt ?? ""}|${quantity.qty}`}
                older={!quantity.sales && supply && quantityExplanation(supply, unit) ? <OlderQuantityDetail finding={finding} /> : undefined}
                onShowPlan={showPlan ? showPlanRow : undefined} split={quantity}
              />
            </GuideRow>
          )}
          {showPlan && (
            <GuideRow id={planId} description={suggestion ? "Thử số lượng và xem thời điểm cần nhập tiếp" : "Xem thời điểm dự kiến cần nhập tiếp"} onToggle={() => toggle("plan")} open={open.has("plan")} title="Kế hoạch nhập hàng">
              <PlanDetail finding={finding} onShowChart={showChart} onText={setPlanText} projection={projection} text={planText} />
            </GuideRow>
          )}
        </div>
      </SummaryBlock>

      {supply && <OrderProgressBlock id={ordersId} key={`${finding.id}|${supply.evaluatedAt ?? ""}`} onShowChart={() => showChart(false)} projection={projection.data} summarized={Boolean(decision && decision.incoming.length > 0)} supply={supply} unit={unit} />}

      {outlook.loading && <p className="bd-modal-note" role="status">Đang tải các cảnh báo khác…</p>}
      {!outlook.loading && outlook.error && <p className="bd-modal-note" role="alert">Chưa tải được các cảnh báo khác.</p>}
      {!outlook.loading && item && <OtherAlertsBlock item={item} key={otherAlertsKey(finding.id, item)} openingAtMark={supply ? sellableSplit(supply).atMark : 0} skipId={finding.id} skipType={finding.type} suggested={supply ? Boolean(suggestion) : Boolean(item.replenishment?.current && item.replenishment.suggestedQty > 0)} unit={unit} />}
      {/* Said once for the whole modal: which numbers are live and how far the forecast goes. */}
      {supply && <p className="bd-modal-note sb-stamp">{supplyStamp(supply)}.</p>}
    </div>
  );
}

/** Without a live read: the last analysis' stock and shortage, and the stored suggestion (or the alert's own button). */
function StaleOpening({ finding, item, primary, source }: {
  finding: Insight; item: InventoryOutlookItem | null; primary: FindingAction | null;
  /** The read of the stored suggestion: while it loads or when it fails the card says so instead of seeming to have none. */
  source: { loading: boolean; error: boolean; retry: () => void };
}) {
  const figures = overviewFigures(finding);
  const { warning, lines } = overviewLines(finding);
  const title = "Đề xuất nhập hàng";
  return (
    <>
      <dl aria-label="Tồn kho và ngày hết hàng" className="ov-figures">
        {figures.map((figure) => (
          <div key={figure.label}><dt>{figure.label}</dt><dd><strong>{figure.value}</strong>{figure.note && <small>{figure.note}</small>}</dd></div>
        ))}
      </dl>
      {warning && <RiskBox risk={warning} />}
      {lines.map((line) => <Spoken className="sb-lead" key={line} text={line} />)}
      <section aria-label={title} className="ov-action">
        <h5>{title}</h5>
        {source.loading ? <p className="sb-lead" role="status">Đang tải đề xuất nhập hàng…</p>
          : source.error ? (
            <>
              <p className="sb-lead" role="alert">Chưa tải được đề xuất nhập hàng. Hệ thống chưa thể cho biết mặt hàng này có cần nhập hay không.</p>
              <div className="td-detail-actions"><Button onClick={source.retry} size="sm" type="button" variant="outline">Thử lại</Button></div>
            </>
          ) : (
            <>
              {item?.replenishment ? <Replenishment bare item={item} /> : <Spoken className="sb-lead" text={actionStory(null)} />}
              {primary && <ActionButtons actions={[primary]} />}
            </>
          )}
      </section>
    </>
  );
}

function ActionButtons({ actions, outline = false }: { actions: FindingAction[]; outline?: boolean }) {
  if (!actions.length) return null;
  return (
    <div className="td-detail-actions">
      {actions.map((action, index) => <Button asChild key={action.to} size="sm" variant={index === 0 && !outline ? "default" : "outline"}><Link to={action.to}>{action.label}</Link></Button>)}
    </div>
  );
}

/** The red box: the risk in a few words, then what it rests on and what to do. */
function RiskBox({ risk }: { risk: DecisionRisk }) {
  return (
    <div className="ov-warning" role="note">
      <AlertTriangle aria-hidden="true" size={16} />
      <div>
        <p className="ov-warning-title">{risk.title}</p>
        {risk.lines.map((line) => <p key={line}>{line}</p>)}
      </div>
    </div>
  );
}

const isOrderLink = (action: FindingAction) => action.to.startsWith("/app/replenishment");

/**
 * The opening read live: what can be sold and what is on the way, the risk an order on the way leaves, then what to do —
 * the quantity with when to order and what ordering today leads to, in one card before its button.
 */
function DecisionView({ decision, actions, onShowOrders }: { decision: OrderDecision; actions: FindingAction[]; onShowOrders: () => void }) {
  return (
    <>
      <div className="od-now">
        <p className={`od-headline${decision.headline.startsWith("Hiện không") ? " empty" : ""}`}>{decision.headline}</p>
        {decision.incoming.map((line, index) => <p className={index > 0 ? "od-incoming od-incoming-sub" : "od-incoming"} key={line}>{line}</p>)}
        {decision.incomingMany && (
          <button className="od-orders-link" onClick={onShowOrders} type="button">Xem tình hình nhập hàng <ArrowRight aria-hidden="true" size={14} /></button>
        )}
        {decision.mark && <p className="ov-note">{decision.mark}</p>}
      </div>
      {decision.warning && <RiskBox risk={decision.warning} />}
      {decision.covered && (
        <div className="od-covered">
          <p>{decision.covered}</p>
          <ActionButtons actions={actions} outline />
        </div>
      )}
      {decision.card && <DecisionCardView actions={actions} card={decision.card} />}
    </>
  );
}

function DecisionCardView({ card, actions }: { card: DecisionCard; actions: FindingAction[] }) {
  if (card.kind === "order") {
    return (
      <section aria-label={card.title} className="ov-action">
        <h5>{card.title}</h5>
        <OrderFacts part={card} />
        <ActionButtons actions={actions} />
      </section>
    );
  }
  if (card.kind === "story") {
    return (
      <section aria-label={card.title} className="ov-action">
        <h5>{card.title}</h5>
        <Spoken className="sb-lead" text={card.story} />
        {card.lines.map((line) => <p className="ov-note" key={line}>{line}</p>)}
        <ActionButtons actions={actions} />
      </section>
    );
  }
  // An order late or past its day: dealing with it comes first; ordering more is apart, after it.
  const watch = actions.filter((action) => !isOrderLink(action));
  const more = actions.filter(isOrderLink);
  return (
    <section aria-label={card.title} className="ov-action">
      <h5>{card.title}</h5>
      <div className="od-todo">
        <p>{card.todo}</p>
        <ActionButtons actions={watch} />
      </div>
      {card.more && (
        <div aria-label="Đề xuất nhập thêm" className="ov-more" role="group">
          <small>Đề xuất nhập thêm</small>
          <OrderFacts part={card.more} />
          <ActionButtons actions={more} outline />
        </div>
      )}
    </section>
  );
}

/** The quantity to order, the supplier and the cost, the terms that raised it, then when to order and what follows. */
function OrderFacts({ part }: { part: DecisionOrder }) {
  return (
    <>
      <strong className="ov-qty">{part.qty}</strong>
      {(part.supplier || part.cost !== null) && (
        <dl className="ov-facts">
          {part.supplier && <div><dt>Nhà cung cấp</dt><dd>{part.supplier}</dd></div>}
          {part.cost !== null && <div><dt>Chi phí dự kiến</dt><dd>{money(part.cost)}</dd></div>}
        </dl>
      )}
      {part.notes.map((note) => <p className="ov-note" key={note}>{note}</p>)}
      <TimingView timing={part.timing} />
    </>
  );
}

/** When to order, the delivery time and the stock-out day side by side when tied; then what ordering today leads to. */
function TimingView({ timing }: { timing: DecisionTiming }) {
  return (
    <div aria-label="Thời điểm đặt hàng" className="od-timing" role="group">
      {timing.timeline && (
        <dl aria-label="Hạn đặt, thời gian giao và ngày hết hàng" className="od-timeline">
          {timing.timeline.map((cell, index) => (
            <div className={index === 1 ? "od-lead" : undefined} key={cell.label}>
              <dt>{cell.label}</dt>
              {index === 1
                // The delivery time on the line from the day to order to the stock-out day, at the height of the dates.
                ? <dd><span className="od-track"><span aria-hidden="true" className="od-rail" /><strong>{cell.value}</strong><span aria-hidden="true" className="od-rail od-head" /></span></dd>
                : <dd><strong>{cell.value}</strong>{cell.note && <small>{cell.note}</small>}</dd>}
            </div>
          ))}
        </dl>
      )}
      {timing.compact && (
        <div className="od-compact">
          <p className="od-order">{timing.compact.order}</p>
          <p className="od-line">{timing.compact.line}</p>
        </div>
      )}
      {timing.order && <p className="od-order">{timing.order}</p>}
      {timing.lines.map((line) => <Spoken className="od-line" key={line} text={line} />)}
      {(timing.scenario || timing.landing || timing.conclusion) && (
        <div className={timing.timeline ? "od-today split" : "od-today"}>
          {timing.scenario && <p className="od-scenario">{timing.scenario}</p>}
          {timing.landing && <p className="od-line">{timing.landing}</p>}
          {timing.conclusion && <Spoken className="od-conclusion" text={timing.conclusion} />}
        </div>
      )}
      {timing.risk && <RiskBox risk={timing.risk} />}
    </div>
  );
}

/**
 * "Vì sao cần nhập hàng?" (and its titles by state): the basis the opening rests on, not its answer again — a basis or a
 * doubt on the forecast not said above, then the walk of the waiting days, the reorder point, the stock chart and the
 * forecast tab, each behind its own row.
 */
function WhyDetail({ finding, decision, forecast, projection, planQty, planMismatch, chartPlan, onBaseChart, chartOpen, onChart, waitingOpen, onWaiting, reorderOpen, onReorder, chartId, onShowForecast }: {
  finding: Insight; decision: OrderDecision | null; forecast: { data: ForecastDetail | null | undefined; loading: boolean; failed?: boolean; reload?: () => void }; projection: Projection;
  planQty?: number | null; planMismatch: boolean; chartPlan: boolean; onBaseChart: () => void;
  chartOpen: boolean; onChart: () => void; waitingOpen: boolean; onWaiting: () => void; reorderOpen: boolean; onReorder: () => void;
  chartId: string; onShowForecast: (context?: WaitContext | null) => void;
}) {
  const detail = forecast.data ?? null;
  const trust = forecastTrust(detail, finding.metrics, forecast.loading);
  // What became of the forecast's read, each said as what it is: a failed read is not an old or a missing forecast.
  const read = forecast.loading ? "loading" : forecast.failed ? "failed" : !detail || detail.status !== "OK" ? "none" : detail.stale ? "stale" : "ok";
  const view = whyBasis(finding, decision?.window ?? null, {
    stale: read === "stale",
    doubt: doubtsQuantity(trust) && trust.basis === "FORECAST" ? trust.reasons[0] ?? null : null,
    average: trust.basis === "AVERAGE",
  });
  const { waiting } = view;
  const context = waitContext(view.wait, projection.data, detail, unitOf(finding));
  const state = finding.supply?.state;
  const reorder = state === "NEEDS_ORDER" || state === "ORDER_PARTIAL" || state === "ORDER_LATE" ? reorderPointCheck(finding.supply, unitOf(finding)) : null;
  return (
    <div className="wo">
      {view.basis.map((line) => <p className="wo-basis" key={line}>{line}</p>)}
      {read === "loading" && <p className="wo-basis" role="status">Đang tải chi tiết dự báo bán hàng…</p>}
      {read === "none" && <p className="wo-basis">Chưa có dự báo bán hàng cho mặt hàng này.</p>}
      {read === "failed" && (
        <div className="wo-basis" role="alert">
          <p>Chưa tải được chi tiết dự báo bán hàng.</p>
          {forecast.reload && <Button className="wo-retry" onClick={forecast.reload} size="sm" type="button" variant="outline">Thử lại</Button>}
        </div>
      )}
      {view.alerts.map((alert) => (
        <p className={`wo-alert ${alert.tone}`} key={alert.text} role="note">
          {alert.text === STALE_TEXT
            ? <><Clock aria-hidden="true" size={16} /><span><strong>Dữ liệu dự báo chưa được cập nhật.</strong> {alert.text}</span></>
            : <><AlertTriangle aria-hidden="true" size={16} /><span>{alert.text}</span></>}
        </p>
      ))}
      {view.waitingNote && (
        <div className="wo-basis">
          <p>{view.waitingNote}</p>
          {view.failed && projection.error && projection.reload ? <Button className="wo-retry" onClick={projection.reload} size="sm" type="button" variant="outline">Thử lại</Button> : null}
        </div>
      )}
      <div className="sb-guides">
        {waiting && (
          <GuideRow onToggle={onWaiting} open={waitingOpen} small title="Xem nhu cầu và lượng hàng trước khi nhận">
            <p className="wo-range">{waiting.range}</p>
            <dl aria-label="Nhu cầu và lượng hàng trước khi nhận" className="wo-sheet">
              {waiting.rows.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
              <div className="result"><dt>{waiting.result.label}</dt><dd>{waiting.result.value}</dd></div>
            </dl>
            {waiting.extra.length > 0 && (
              <dl aria-label="Nhu cầu chưa được đáp ứng" className="wo-sheet">
                {waiting.extra.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
              </dl>
            )}
            {waiting.rounding && <p className="wo-fine">{waiting.rounding}</p>}
            <details className="wo-how">
              <summary>Cách hệ thống tính thời gian chờ</summary>
              {waiting.notes.map((note) => <p key={note}>{note}</p>)}
            </details>
          </GuideRow>
        )}
        {reorder && (
          <GuideRow description="Hàng hiện có và đang về đã chạm hoặc thấp hơn mức cần đặt hàng" onToggle={onReorder} open={reorderOpen} small title="Xem mức cần đặt hàng">
            <p>{reorder.what}</p>
            <FactList facts={reorder.facts} label="Mức cần đặt hàng" />
            <p className="bd-modal-note">{reorder.note}</p>
          </GuideRow>
        )}
        <GuideRow description="Diễn biến tồn kho và nguy cơ thiếu hàng" id={chartId} onToggle={onChart} open={chartOpen} small title="Xem tồn kho có thể bán dự kiến">
          <WhatDetail finding={finding} onBase={onBaseChart} plan={chartPlan} planMismatch={planMismatch} planQty={planQty} projection={projection} />
        </GuideRow>
        <GuideLinkRow description="Chuyển sang tab Dự báo bán hàng" onClick={() => onShowForecast(context)} title="Xem chi tiết dự báo bán hàng" />
      </div>
    </div>
  );
}

/** Behind "Xem tồn kho dự kiến": the projected stock, the shortage in figures (even without a chart) and when the alert was first raised. */
function WhatDetail({ finding, projection, planQty, planMismatch, plan, onBase }: { finding: Insight; projection: Projection; planQty?: number | null; planMismatch: boolean; plan: boolean; onBase: () => void }) {
  const { supply } = finding;
  const unit = unitOf(finding);
  // The plan's chart only for a valid quantity on one reading; else the stock as it stands.
  const planQtyNow = supply?.suggestion && supply.suggestion.qty > 0 && plan && !planMismatch && planQty !== null ? planQty ?? supply.suggestion.qty : null;
  const chartPlan = useMemo(
    () => (planQtyNow !== null && supply ? planChart(planOutcome(projection.data, supply, planQtyNow, shopToday()), planQtyNow, unit, planRisk(projection.data, supply, planQtyNow, finding.valueAtRisk)) : null),
    [planQtyNow, supply, projection.data, unit, finding.valueAtRisk],
  );
  // Every figure under the chart follows the scenario it draws: a plan's own runs, or those of ordering nothing.
  const planOutcomeNow = chartPlan && supply ? planOutcome(projection.data, supply, chartPlan.qty, shopToday()) : null;
  const planFacts = chartPlan?.risk && planOutcomeNow ? planRiskFacts(chartPlan.risk, planOutcomeNow, chartPlan.qty, unit, money) : null;
  const facts = chartPlan ? planFacts?.facts ?? [] : shortageFacts(finding, projection.data, money);
  const planMoney = facts.some((fact) => fact.label === "Doanh thu có thể bỏ lỡ trước khi nhận");
  // The orders whose day is only the system's estimate, so the chart does not call one past it late.
  const estimated = useMemo(() => new Set((supply?.incoming ?? []).filter((order) => order.estimatedArrival).map((order) => order.poCode)), [supply]);
  return (
    <>
      {projection.loading && <p className="bd-modal-note" role="status">Đang tính tồn kho dự kiến…</p>}
      {!projection.loading && projection.error && <p className="bd-modal-note" role="alert">Chưa tính được tồn kho dự kiến lúc này.</p>}
      {chartPlan && !projection.loading && !projection.error && projection.data?.projection && (
        <div className="pl-chart-context">
          <div>
            <p className="pl-chart-title">{chartPlan.heading}</p>
            <p>{chartPlan.when}</p>
          </div>
          <button className="pl-reset" onClick={onBase} type="button">Xem kịch bản không đặt thêm</button>
        </div>
      )}
      {!projection.loading && !projection.error && (projection.data?.projection
        ? <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}><StockChart currentStock={supply ? sellableNow(supply) : null} plan={chartPlan} result={withPlannedOrder(projection.data, supply, planMismatch ? null : planQty)!} estimated={estimated} unit={unit} /></Suspense>
        : <p className="bd-modal-note">Chưa vẽ được tồn kho dự kiến vì mặt hàng chưa có số liệu bán gần đây hoặc chưa có dự báo (hoặc dự báo đã cũ).</p>)}
      {!projection.loading && !projection.error && projection.data?.projection && (planMismatch
        ? <p className="bd-modal-note">Đề xuất và tồn kho dự kiến được tính ở hai ngày khác nhau nên biểu đồ chưa vẽ đường tồn kho có đơn mới.</p>
        : planQty === null && <p className="bd-modal-note">Số lượng đang nhập ở Kế hoạch nhập hàng chưa hợp lệ nên biểu đồ chưa vẽ đường tồn kho có đơn mới.</p>)}
      {facts.length > 0 && <>
        <h6 className="ov-sub">{chartPlan ? `Nguy cơ thiếu hàng nếu nhập ${fmt(chartPlan.qty)} ${unit}` : "Nguy cơ thiếu hàng"}</h6>
        <dl aria-label={chartPlan ? `Nguy cơ thiếu hàng nếu nhập ${fmt(chartPlan.qty)} ${unit}` : "Nguy cơ thiếu hàng"} className="fc-facts">
          {facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
        </dl>
      </>}
      {chartPlan && planFacts?.note && <p className="bd-modal-note">{planFacts.note}</p>}
      {chartPlan && planMoney && <p className="bd-modal-note">{valueNote(finding.type)}</p>}
      {!chartPlan && finding.valueAtRisk !== null && finding.valueAtRisk > 0 && !revenueBeyondRun(finding) && (
        <p className="bd-modal-note">{facts.some((fact) => fact.label.startsWith("Doanh thu có thể bỏ lỡ")) ? "" : `Doanh thu có thể bỏ lỡ: ${money(finding.valueAtRisk)}. `}{valueNote(finding.type)}</p>
      )}
      <p className="bd-modal-note">Cảnh báo lần đầu: {formatDate(finding.firstDetectedAt)} · Lần phân tích gần nhất: {formatDate(finding.lastDetectedAt)}.</p>
    </>
  );
}

/** A short table of label and value, as the parts of a figure. */
function FactList({ facts, label }: { facts: Fact[]; label: string }) {
  return <dl aria-label={label} className="fc-facts">{facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>;
}

/** A suggestion stored without the day it lands: its three steps and the formula, as before. */
function OlderQuantityDetail({ finding }: { finding: Insight }) {
  const supply = finding.supply!;
  const unit = unitOf(finding);
  const quantity = quantityExplanation(supply, unit);
  const suggestion = supply.suggestion;
  if (!quantity || !suggestion) return null;
  return (
    <>
      <div className="td-steps">
        {quantity.steps.map((step) => (
          <article className={`td-step td-step-${step.key}`} key={step.key}>
            <h6>{step.title}</h6>
            <Spoken className="td-step-head" text={step.headline} />
            {step.lines.length > 0 && <ul>{step.lines.map((line) => <Spoken as="li" key={line} text={line} />)}</ul>}
          </article>
        ))}
      </div>
      {!quantity.sum && quantity.formula && <p className="td-formula"><span>Cách tính số lượng cần nhập:</span> <code>{quantity.formula}</code> <small>{quantity.formulaNote}</small></p>}
      {quantity.sum && (
        <section aria-label="Cách tính số lượng cần nhập" className="td-sum">
          <h6>Cách tính số lượng cần nhập</h6>
          <div className="td-sum-row">
            <SumTerm label="Nhu cầu bán dự kiến" tone="demand" value={quantity.sum.demand} />
            <span aria-hidden className="td-sum-op">+</span>
            <SumTerm label="Tồn kho dự phòng" tone="safety" value={quantity.sum.safety} />
            <span aria-hidden className="td-sum-op">−</span>
            <SumTerm label="Tồn kho khi hàng về" tone="stock" value={quantity.sum.have} />
            <span aria-hidden className="td-sum-op">=</span>
            <SumTerm label="Số lượng cần bổ sung" tone="need" value={quantity.sum.need} />
          </div>
          <div className="td-sum-result">
            <div>
              <strong>Số lượng đề xuất nhập</strong>
              <small>{suggestion.qty === Math.ceil(quantity.sum.need) ? "Làm tròn lên số nguyên gần nhất." : "Sau khi áp dụng quy định đặt hàng của nhà cung cấp."}</small>
            </div>
            <b>{fmt(suggestion.qty)} {unit}</b>
          </div>
        </section>
      )}
      {quantity.levelNote && <p className="bd-modal-note td-level-note">{quantity.levelNote}</p>}
    </>
  );
}

/**
 * "Kế hoạch nhập hàng": what ordering a quantity leads to. The quantity with its cost and order rules; when another one is
 * tried, one group set against the suggested quantity; the day the order is placed and lands with the orders and guesses
 * the line rests on; then the next order — the day to order and the day it has to land by, joined by the delivery time,
 * with why — and apart from it the empty day if nothing more is ordered. The grounds sit behind one row; the chart opens on
 * the same plan. With nothing to order, only the next order after the orders on the way.
 */
function PlanDetail({ finding, projection, text, onText, onShowChart }: {
  finding: Insight; projection: Projection; text: string | null; onText: (text: string | null) => void; onShowChart: (plan: boolean) => void;
}) {
  const supply = finding.supply!;
  const suggestion = supply.suggestion && supply.suggestion.qty > 0 ? supply.suggestion : null;
  if (suggestion) return <PlanOption finding={finding} onShowChart={() => onShowChart(true)} onText={onText} projection={projection} text={text} />;
  return <PlanFromOrders finding={finding} onShowChart={() => onShowChart(false)} projection={projection} />;
}

/** A plan read on another day than the suggestion: not put together as one. */
function PlanMismatch({ day }: { day: PlanDay }) {
  if (!day.mismatch) return null;
  return <p className="pl-day-note" role="note">Đề xuất được tính theo ngày {shortDate(day.mismatch.suggestion)}, tồn kho dự kiến theo ngày {shortDate(day.mismatch.projection)}. {STALE_PLAN}</p>;
}

/** With nothing to order: shown only when the orders on the way give a next order to tell (as before). */
function plansFromOrders(supply: SupplyView, result: StockProjectionResult | null | undefined): boolean {
  const outcome = ordersOutcome(result, supply, shopToday());
  return Boolean(outcome && outcome.mark.state === "known" && timingOf(outcome));
}

function PlanFromOrders({ finding, projection, onShowChart }: { finding: Insight; projection: Projection; onShowChart: () => void }) {
  const supply = finding.supply!;
  const unit = unitOf(finding);
  const [basisOpen, setBasisOpen] = useState(false);
  const data = projection.data;
  const day = planDay(data, supply);
  const outcome = ordersOutcome(data, supply, shopToday());
  if (!outcome || !data) return null;
  if (day.mismatch) return <PlanMismatch day={day} />;
  return (
    <div className="pl">
      <div className="pl-when">
        {ordersScenario(outcome, data, supply, unit).map((line, index) => <p className={index === 0 ? undefined : "pl-assume"} key={line}>{line}</p>)}
        {day.stale && <p className="pl-day-note">{STALE_PLAN}</p>}
      </div>
      <ScheduleBox view={scheduleView(outcome, unit, true)} />
      <PlanBasisRow basis={scheduleBasis(outcome, unit, true)} mark={outcome.writeOff} onToggle={() => setBasisOpen((value) => !value)} open={basisOpen} />
      {data.projection && <PlanChartLink label="Xem biểu đồ tồn kho có thể bán" onClick={onShowChart} />}
    </div>
  );
}

function PlanOption({ finding, projection, text, onText, onShowChart }: {
  finding: Insight; projection: Projection; text: string | null; onText: (text: string | null) => void; onShowChart: () => void;
}) {
  const supply = finding.supply!;
  const unit = unitOf(finding);
  const suggestion = supply.suggestion!;
  const suggested = suggestion.qty;
  const inputId = useId();
  const errorId = useId();
  const [basisOpen, setBasisOpen] = useState(false);
  const [termsOpen, setTermsOpen] = useState(false);
  const q = (value: number) => qtyText(value, unit);
  // What is typed is kept as typed: a whole number above 0 is the plan, anything else is only pointed out.
  const shown = text ?? String(suggested);
  const typed = Number(shown);
  const qty = shown.trim() !== "" && Number.isInteger(typed) && typed > 0 ? typed : null;
  const tried = qty !== null && qty !== suggested;
  const changed = shown !== String(suggested);
  const data = projection.data;
  const today = shopToday();
  const day = planDay(data, supply, today);
  const terms = orderTerms(suggestion, unit);
  const warnings = qty !== null ? planWarnings(supply, qty, unit) : [];
  const cost = qty !== null ? planCost(suggestion, qty) : null;
  const ready = !projection.loading && !projection.error && Boolean(data?.projection) && !day.mismatch;
  const outcome = ready && qty !== null ? planOutcome(data, supply, qty, today) : null;
  // The suggested quantity is compared with only on the server's own line for it.
  const base = outcome && tried && serverLineFor(data, suggested) ? planOutcome(data, supply, suggested, today) : null;
  const compare = tried && outcome && serverLineFor(data, suggested) ? compareLines(outcome, base, qty!, suggested, supply, unit) : null;
  const scenario = outcome && data ? scenarioLines(outcome, data, supply, qty!, unit) : null;
  const effect = ready && !tried && qty === suggested ? termsEffect(data, supply, today, unit) : null;
  return (
    <div className="pl">
      <section aria-label="Phương án nhập hàng" className="pl-option">
        <div className="pl-inputs">
          <div className="pl-qty">
            <label htmlFor={inputId}>Số lượng dự định đặt</label>
            <div className="pl-qty-field">
              <input
                aria-describedby={qty === null ? errorId : undefined} aria-invalid={qty === null} id={inputId} min={1}
                onChange={(event) => onText(event.target.value === String(suggested) ? null : event.target.value)}
                step={1} type="number" value={shown}
              />
              <span>{unit}</span>
            </div>
            {qty === null && <p className="pl-qty-error" id={errorId} role="alert">Nhập số nguyên lớn hơn 0.</p>}
            {changed
              ? <button className="pl-reset" onClick={() => onText(null)} type="button">Dùng lại đề xuất ({q(suggested)})</button>
              : <small className="pl-by">Theo đề xuất của hệ thống</small>}
          </div>
          {cost && (
            <div className="pl-cost">
              <span className="pl-label">Chi phí nhập dự kiến</span>
              {cost.kind === "amount" ? <strong>{money(cost.amount)}</strong>
                : <p className="pl-cost-text">{cost.kind === "hidden" ? "Chỉ chủ cửa hàng xem được" : cost.kind === "noPrice" ? "Chưa có giá nhập" : "Chưa tính được chi phí."}</p>}
              {cost.kind === "noPrice" && <small>Chưa tính được chi phí.</small>}
              {suggestion.supplierName && <small>{suggestion.supplierName}</small>}
            </div>
          )}
        </div>
        {compare && (
          <div aria-label={`So với đề xuất ${q(suggested)}`} className="pl-vs" role="group">
            <span className="pl-label">So với đề xuất {q(suggested)}</span>
            {compare.map((line) => <Spoken key={line} text={line} />)}
          </div>
        )}
        {terms && <p className="pl-terms">{terms}</p>}
        {warnings.length > 0 && <ul aria-label="Lưu ý về số lượng" className="pl-warnings">{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
        {tried && <p className="pl-tried">Số đang thử chỉ dùng để xem trước. Trang Nhập hàng vẫn sử dụng số lượng đề xuất của hệ thống.</p>}
      </section>
      {projection.loading ? <p className="bd-modal-note" role="status">Đang tính kế hoạch theo số lượng bạn chọn…</p>
        : projection.error ? (
          <div className="pl-error" role="alert">
            <p>Chưa tính được kế hoạch lúc này.</p>
            {projection.reload && <Button onClick={projection.reload} size="sm" type="button" variant="outline">Thử lại</Button>}
          </div>
        )
          // The server leaves the projection out only with neither a usable forecast nor any sale in the last 30 days.
          : !data?.projection ? <p className="bd-modal-note">{data ? "Chưa đủ số liệu bán gần đây để tính kế hoạch nhập hàng." : "Chưa đủ số liệu để tính kế hoạch nhập hàng."}</p>
            : day.mismatch ? <PlanMismatch day={day} />
              : qty === null ? null
                : (
                  <>
                    <div className="pl-when">
                      {scenario ? <p>{scenario.main}</p> : <p>Chưa xác định ngày nhận hàng.</p>}
                      {day.stale && <p className="pl-day-note">{STALE_PLAN}</p>}
                      {scenario?.orders.map((line) => <p className="pl-assume" key={line}>{line}</p>)}
                      {outcome && shortBeforeLanding(data, outcome.landing) && (
                        <p className="pl-short" role="note">
                          <AlertTriangle aria-hidden="true" size={16} />
                          <span>Có thể thiếu hàng trước ngày nhận. Thay đổi số lượng không làm hàng về sớm hơn.</span>
                        </p>
                      )}
                    </div>
                    <section aria-label="Đợt nhập sau" className="pl-next">
                      <h6>Đợt nhập sau</h6>
                      <ScheduleBox view={scheduleView(outcome, unit)} />
                      {tried && <p className="pl-estimate">Kết quả thử là ước tính từ số liệu đã làm tròn.</p>}
                    </section>
                    {effect && (
                      <div className="sb-guides">
                        <GuideRow description="So với lượng cần bổ sung trước quy cách" onToggle={() => setTermsOpen((value) => !value)} open={termsOpen} small title="Xem ảnh hưởng của quy cách đặt hàng">
                          <div className="pl-basis">{effect.map((line) => <p key={line}>{line}</p>)}</div>
                        </GuideRow>
                      </div>
                    )}
                    <PlanBasisRow basis={scheduleBasis(outcome, unit)} mark={Boolean(outcome?.writeOff)} onToggle={() => setBasisOpen((value) => !value)} open={basisOpen} />
                    <PlanChartLink label="Xem biểu đồ tồn kho theo phương án này" onClick={onShowChart} />
                  </>
                )}
    </div>
  );
}

/**
 * The next order in one light frame: the day to order and the day it has to land by, joined by the delivery time (the
 * line carries no length of time), why that day, then apart from it the empty day if nothing more is ordered.
 */
function ScheduleBox({ view }: { view: ScheduleView }) {
  return (
    <div className="pl-sched">
      {view.pair && (
        <div aria-label="Ngày nên đặt đợt sau và ngày cần nhận" className="pl-pair" role="group">
          <div className="pl-end">
            <span className="pl-label">Nên đặt đợt sau</span>
            <strong>{view.pair.orderOn}</strong>
            {view.pair.orderNote && <small>{view.pair.orderNote}</small>}
          </div>
          <div aria-label={view.pair.lead} className="pl-lead-track">
            <span aria-hidden="true" className="pl-rail" />
            <span className="pl-lead-text">{view.pair.lead}</span>
            <span aria-hidden="true" className="pl-rail pl-head" />
          </div>
          <div className="pl-end right">
            <span className="pl-label">Cần nhận chậm nhất</span>
            <strong>{view.pair.arriveBy}</strong>
            {view.pair.arriveNote && <small>{view.pair.arriveNote}</small>}
          </div>
        </div>
      )}
      {/* At narrow widths the pair is said in two sentences instead of the arrow. */}
      {view.pair && <p className="pl-pair-text">Nên đặt đợt sau ngày {view.pair.orderOn}. {view.pair.lead} để nhận chậm nhất {view.pair.arriveBy}.</p>}
      {view.lines.map((line) => <p className="pl-why" key={line}>{line}</p>)}
      {view.empty && (
        <div className="pl-empty">
          <span className="pl-label">{view.empty.label}</span>
          {view.empty.value && <strong>{view.empty.value}</strong>}
          {view.empty.text && <p>{view.empty.text}</p>}
        </div>
      )}
    </div>
  );
}

/** Behind "Xem căn cứ lịch nhập tiếp theo": how the day is found and what the line covers, nothing said above. */
function PlanBasisRow({ basis, mark, open, onToggle }: { basis: { description: string; lines: string[] } | null; mark: boolean; open: boolean; onToggle: () => void }) {
  if (!basis) return null;
  return (
    <div className="sb-guides">
      <GuideRow description={basis.description} onToggle={onToggle} open={open} small title="Xem căn cứ lịch nhập tiếp theo">
        <div className="pl-basis">
          {basis.lines.map((line) => <p key={line}>{line}</p>)}
          {mark && <p className="bd-modal-note">{MARK_NOTE}</p>}
          <GuideLink section="ton-kho-du-phong" small>Tìm hiểu về tồn kho dự phòng</GuideLink>
        </div>
      </GuideRow>
    </div>
  );
}

function PlanChartLink({ label, onClick }: { label: string; onClick: () => void }) {
  return <button className="pl-chart-link" onClick={onClick} type="button">{label} <ArrowRight aria-hidden="true" size={16} /></button>;
}

function SumTerm({ label, tone, value }: { label: string; tone: "demand" | "safety" | "stock" | "need"; value: number }) {
  return <div className={`td-sum-term td-tone-${tone}`}><b>{fmt(value)}</b><span>{label}</span></div>;
}
