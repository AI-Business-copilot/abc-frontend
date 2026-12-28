import { AlertTriangle, ArrowRight, ChevronDown, Clock } from "lucide-react";
import { Fragment, Suspense, useId, useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { aiInsightsApi, type ForecastDetail, type Insight, type InventoryOutlookItem, type StockProjectionResult } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { money, useLoad } from "@/pages/purchases/shared";
import { supplyActions, supplyStamp } from "../supply/supply-text";
import { Replenishment, StockChart, fmt } from "./detail-parts";
import { describeFinding, formatDate, shortDate, valueNote, type FindingAction } from "./describe-finding";
import { quantityExplanation } from "./stock-evidence";
import { OrderProgressBlock } from "./order-progress-view";
import { OtherAlertsBlock } from "./other-alerts-view";
import { stockWithOrder, withPlannedOrder } from "./next-order";
import {
  MARK_NOTE, STALE_PLAN, comparePlans, nextBox, orderTerms, planAssumptions, planBasis, planCost, planDay, planFromOrders, planResult, planWarnings, planWhen,
  serverLineFor, shortBeforeLanding, type PlanBasis, type PlanBox, type PlanDay,
} from "./order-plan";
import { STALE_TEXT, whyOrderView, type WhyScenario } from "./why-order";
import { doubtsQuantity, forecastTrust, qtyText, rateTrust, sellableNow, sellableSplit, shortageFacts, unitOf } from "./stock-summary";
import { actionCard, overviewFigures, overviewLines, overviewMarkLine, whyRow, type ActionCard, type OrderPart } from "./stock-overview";
import { GuideLinkRow, GuideRow, Spoken, SummaryBlock } from "./summary-block";
import { GuideLink } from "./guide-link";
import { waitContext, type WaitContext } from "./sales-overview";
import { ROUNDING_UNKNOWN, quantityView, reorderPointCheck, type Amount, type Fact, type QuantitySheet, type QuantityView } from "./quantity-breakdown";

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
  forecast: { data: ForecastDetail | null | undefined; loading: boolean };
  /** Opens the forecast tab, with the waiting demand shown here when it is read from that forecast. */
  onShowForecast: (context?: WaitContext | null) => void;
}) {
  const projection = useLoad(() => aiInsightsApi.stockProjection(finding.id), [finding.id]);
  const outlook = useLoad(() => aiInsightsApi.inventoryOutlook({ search: "", type: "", priority: "", page: 1, pageSize: 1, variantId: finding.variantId }), [finding.variantId]);
  const item = outlook.data?.state === "READY" ? outlook.data.items.find((entry) => entry.variantId === finding.variantId) ?? null : null;
  const view = describeFinding(finding);
  const { supply } = finding;
  const detail = forecast.data ?? null;
  const actions = supply ? supplyActions(supply, finding.variantId) : [];
  const unit = unitOf(finding);
  const lowConfidence = doubtsQuantity(forecastTrust(detail, finding.metrics, forecast.loading));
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
  // From the plan: open the stock chart where it lives, under "Vì sao…", and bring it into view.
  const showChart = () => {
    setOpen((rows) => new Set([...rows, "why", "chart"]));
    requestAnimationFrame(() => document.getElementById(chartId)?.parentElement?.scrollIntoView?.({ behavior: "smooth", block: "start" }));
  };

  const figures = overviewFigures(finding);
  const markLine = overviewMarkLine(finding);
  const { warning, lines } = overviewLines(finding);
  const card = actionCard(supply, unit, { lowConfidence });
  const why = whyRow(supply);
  const quantity = quantityView(supply, unit);
  const showPlan = Boolean(supply && (suggestion || planFromOrders(supply, projection.data)));

  return (
    <div className="sb-stack">
      <SummaryBlock title="Tình hình tồn kho">
        <dl aria-label="Tồn kho và ngày hết hàng" className="ov-figures">
          {figures.map((figure) => (
            <div key={figure.label}><dt>{figure.label}</dt><dd><strong>{figure.value}</strong>{figure.note && <small>{figure.note}</small>}</dd></div>
          ))}
        </dl>
        {markLine && <p className="ov-note">{markLine}</p>}
        {warning && (
          <div className="ov-warning" role="note">
            <AlertTriangle aria-hidden="true" size={16} />
            <div>
              <p className="ov-warning-title">{warning.title}</p>
              {warning.lines.map((line) => <p key={line}>{line}</p>)}
            </div>
          </div>
        )}
        {lines.map((line) => <Spoken className="sb-lead" key={line} text={line} />)}
        <ActionCardView
          actions={actions} card={card} item={supply ? null : item} primary={supply ? null : view.primary}
          source={supply ? null : { loading: outlook.loading, error: Boolean(outlook.error), retry: outlook.reload }}
        />
        <div className="sb-guides">
          <GuideRow description={why.description} onToggle={() => toggle("why")} open={open.has("why")} title={why.title}>
            <WhyDetail
              chartId={chartId} chartOpen={open.has("chart")} doubtSaid={(card.kind === "order" || Boolean(card.more)) && lowConfidence} finding={finding} forecast={forecast}
              onChart={() => toggle("chart")} onReorder={() => toggle("reorder")} onShowForecast={onShowForecast} onWaiting={() => toggle("waiting")} waitingOpen={open.has("waiting")}
              planMismatch={planMismatch} planQty={planQty} projection={projection} reorderOpen={open.has("reorder")}
            />
          </GuideRow>
          {quantity && (
            <GuideRow
              description={quantity.rounding.kind === "steps" && !quantity.rounding.byRules ? "Lượng cần bổ sung và cách tính" : "Lượng cần bổ sung và quy cách đặt hàng"}
              onToggle={() => toggle("qty")} open={open.has("qty")} title={`Vì sao đề xuất nhập ${qtyText(quantity.qty, unit)}?`}
            >
              <QuantityDetail finding={finding} key={finding.id} unit={unit} view={quantity} />
            </GuideRow>
          )}
          {showPlan && (
            <GuideRow description={suggestion ? "Thử số lượng và xem thời điểm cần nhập tiếp" : "Xem thời điểm dự kiến cần nhập tiếp"} onToggle={() => toggle("plan")} open={open.has("plan")} title="Kế hoạch nhập hàng">
              <PlanDetail finding={finding} onShowChart={showChart} onText={setPlanText} projection={projection} text={planText} />
            </GuideRow>
          )}
        </div>
      </SummaryBlock>

      {supply && <OrderProgressBlock onShowChart={showChart} projection={projection.data} supply={supply} unit={unit} />}

      {outlook.loading && <p className="bd-modal-note" role="status">Đang tải các cảnh báo khác…</p>}
      {!outlook.loading && outlook.error && <p className="bd-modal-note" role="alert">Chưa tải được các cảnh báo khác.</p>}
      {!outlook.loading && item && <OtherAlertsBlock item={item} key={finding.id} openingAtMark={supply ? sellableSplit(supply).atMark : 0} skipId={finding.id} unit={unit} />}
      {/* Said once for the whole modal: which numbers are live and how far the forecast goes. */}
      {supply && <p className="bd-modal-note sb-stamp">{supplyStamp(supply)}.</p>}
    </div>
  );
}

/**
 * The action of the opening: the quantity with its deadline, supplier and cost, or what to do instead. Without a live read
 * of the stock, the stored suggestion (`item`) is said, or the alert's own button (`primary`) is offered; `source` is the
 * read of that stored suggestion, so that while it loads or when it fails the card says so instead of seeming to have none.
 */
function ActionCardView({ card, actions, item, primary, source = null }: {
  card: ActionCard; actions: FindingAction[]; item: InventoryOutlookItem | null; primary: FindingAction | null;
  source?: { loading: boolean; error: boolean; retry: () => void } | null;
}) {
  const buttons = actions.length ? actions : primary ? [primary] : [];
  if (source?.loading) return <section aria-label={card.title} className="ov-action"><h5>{card.title}</h5><p className="sb-lead" role="status">Đang tải đề xuất nhập hàng…</p></section>;
  if (source?.error) {
    return (
      <section aria-label={card.title} className="ov-action">
        <h5>{card.title}</h5>
        <p className="sb-lead" role="alert">Chưa tải được đề xuất nhập hàng. Hệ thống chưa thể cho biết mặt hàng này có cần nhập hay không.</p>
        <div className="td-detail-actions"><Button onClick={source.retry} size="sm" type="button" variant="outline">Thử lại</Button></div>
      </section>
    );
  }
  return (
    <section aria-label={card.title} className="ov-action">
      <h5>{card.title}</h5>
      {card.kind === "order" ? <OrderFacts part={card} /> : (
        <>
          {item?.replenishment ? <Replenishment bare item={item} /> : <Spoken className="sb-lead" text={card.story} />}
          {card.more && (
            <div aria-label="Đề xuất đặt thêm" className="ov-more" role="group">
              <small>Đề xuất đặt thêm</small>
              <OrderFacts part={card.more} />
            </div>
          )}
        </>
      )}
      {buttons.length > 0 && (
        <div className="td-detail-actions">
          {buttons.map((action, index) => <Button asChild key={action.to} size="sm" variant={index === 0 ? "default" : "outline"}><Link to={action.to}>{action.label}</Link></Button>)}
        </div>
      )}
    </section>
  );
}

/** The quantity to order, the day to order by, the supplier and the cost, and what to keep in mind. */
function OrderFacts({ part }: { part: OrderPart }) {
  return (
    <>
      <strong className="ov-qty">{part.qty}</strong>
      {part.by && <p className="ov-by">{part.by}</p>}
      {(part.supplier || part.cost !== null) && (
        <dl className="ov-facts">
          {part.supplier && <div><dt>Nhà cung cấp</dt><dd>{part.supplier}</dd></div>}
          {part.cost !== null && <div><dt>Chi phí dự kiến</dt><dd>{money(part.cost)}</dd></div>}
        </dl>
      )}
      {part.notes.map((note) => <p className="ov-note" key={note}>{note}</p>)}
    </>
  );
}

/**
 * "Vì sao cần nhập hàng?": whether what can be sold lasts until goods ordered now arrive (the delivery time, the demand of
 * the waiting days, the day they land and the day the stock runs out), or, with goods on the way, the order the risk rests
 * on; then the walk of the waiting days, the reorder point, the stock chart and the forecast tab, each behind its own row.
 */
function WhyDetail({ finding, forecast, projection, planQty, planMismatch, chartOpen, onChart, waitingOpen, onWaiting, reorderOpen, onReorder, chartId, onShowForecast, doubtSaid }: {
  finding: Insight; forecast: { data: ForecastDetail | null | undefined; loading: boolean }; projection: Projection; planQty?: number | null; planMismatch: boolean;
  chartOpen: boolean; onChart: () => void; waitingOpen: boolean; onWaiting: () => void; reorderOpen: boolean; onReorder: () => void;
  chartId: string; onShowForecast: (context?: WaitContext | null) => void;
  /** The action card already says the forecast behind the quantity is limited: not said again here. */
  doubtSaid: boolean;
}) {
  const detail = forecast.data ?? null;
  const shown = rateTrust(finding, detail, forecast.loading);
  const trust = forecastTrust(detail, finding.metrics, forecast.loading);
  const view = whyOrderView(finding, projection, {
    stale: shown.kind === "status",
    doubt: !doubtSaid && doubtsQuantity(trust) && trust.basis === "FORECAST" ? trust.reasons[0] ?? null : null,
    average: trust.basis === "AVERAGE",
  });
  const waiting = view.waiting ?? view.more?.waiting ?? null;
  const context = waitContext(view.wait ?? view.more?.wait ?? null, projection.data, detail, unitOf(finding));
  const reorder = view.kind === "order" || view.more ? reorderPointCheck(finding.supply, unitOf(finding)) : null;
  return (
    <div className="wo">
      {view.empty && <p className="wo-empty">{view.empty}</p>}
      {view.order && (
        <div className="wo-order">
          {view.order.label && <small>{view.order.label}</small>}
          <strong>{view.order.title}</strong>
          {view.order.lines.map((line) => <span className={line.late ? "late" : undefined} key={line.text}>{line.text}</span>)}
        </div>
      )}
      <WhyScenarioBlock projection={projection} scenario={view} />
      {view.more && <WhyScenarioBlock more projection={projection} scenario={view.more} />}
      {view.alerts.map((alert) => (
        <p className={`wo-alert ${alert.tone}`} key={alert.text} role="note">
          {alert.text === STALE_TEXT
            ? <><Clock aria-hidden="true" size={16} /><span><strong>Dữ liệu chưa cập nhật</strong> {alert.text}</span></>
            : <><AlertTriangle aria-hidden="true" size={16} /><span>{alert.text}</span></>}
        </p>
      ))}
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
            {waiting.notes.map((note) => <p className="bd-modal-note" key={note}>{note}</p>)}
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
          <WhatDetail finding={finding} planMismatch={planMismatch} planQty={planQty} projection={projection} />
        </GuideRow>
        <GuideLinkRow description="Chuyển sang tab Dự báo bán hàng" onClick={() => onShowForecast(context)} title="Xem chi tiết dự báo bán hàng" />
      </div>
    </div>
  );
}

/** One scenario of "Vì sao cần nhập hàng?": its figures, dates, conclusion and notes. */
function WhyScenarioBlock({ scenario, projection, more }: { scenario: WhyScenario; projection: Projection; more?: boolean }) {
  const content = (
    <>
      {(scenario.scenario || scenario.figures.length > 0) && (
        <div className="wo-group">
          {scenario.scenario && <h6 className="wo-scenario">{scenario.scenario}</h6>}
          {scenario.figures.length > 0 && (
            <dl aria-label={scenario.figuresLabel} className="wo-figures">
              {scenario.figures.map((figure) => (
                <div key={figure.label}><dt>{figure.label}</dt><dd><strong>{figure.value}</strong>{figure.note && <small>{figure.note}</small>}</dd></div>
              ))}
            </dl>
          )}
          {scenario.failed && projection.error && projection.reload ? (
            <Button className="wo-retry" onClick={projection.reload} size="sm" type="button" variant="outline">Thử lại</Button>
          ) : null}
        </div>
      )}
      {scenario.dates.length > 0 && (
        <dl aria-label="Mốc ngày dự kiến" className="wo-dates">
          {scenario.dates.map((date) => <div key={date.label}><dt>{date.label}</dt><dd><strong>{date.value}</strong>{date.note && <small>{date.note}</small>}</dd></div>)}
        </dl>
      )}
      {scenario.conclusion && (scenario.conclusion.tone === "danger"
        ? <p className="wo-alert danger" role="note"><AlertTriangle aria-hidden="true" size={16} /><span>{scenario.conclusion.text}</span></p>
        : <Spoken className="wo-conclusion" text={scenario.conclusion.text} />)}
      {scenario.notes.length > 0 && <div className="wo-notes">{scenario.notes.map((note) => <p key={note}>{note}</p>)}</div>}
    </>
  );
  return more ? <div className="wo-more">{content}</div> : content;
}

/** Behind "Xem tồn kho dự kiến": the projected stock, the shortage in figures (even without a chart) and when the alert was first raised. */
function WhatDetail({ finding, projection, planQty, planMismatch }: { finding: Insight; projection: Projection; planQty?: number | null; planMismatch: boolean }) {
  const { supply } = finding;
  const facts = shortageFacts(finding, projection.data, money);
  // The orders whose day is only the system's estimate, so the chart does not call one past it late.
  const estimated = useMemo(() => new Set((supply?.incoming ?? []).filter((order) => order.estimatedArrival).map((order) => order.poCode)), [supply]);
  return (
    <>
      {projection.loading && <p className="bd-modal-note" role="status">Đang tính tồn kho dự kiến…</p>}
      {!projection.loading && projection.error && <p className="bd-modal-note" role="alert">Chưa tính được tồn kho dự kiến lúc này.</p>}
      {!projection.loading && !projection.error && (projection.data?.projection
        ? <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}><StockChart currentStock={supply ? sellableNow(supply) : null} result={withPlannedOrder(projection.data, supply, planMismatch ? null : planQty)!} estimated={estimated} unit={unitOf(finding)} /></Suspense>
        : <p className="bd-modal-note">Chưa vẽ được tồn kho dự kiến vì mặt hàng chưa có số liệu bán gần đây hoặc chưa có dự báo (hoặc dự báo đã cũ).</p>)}
      {!projection.loading && !projection.error && projection.data?.projection && (planMismatch
        ? <p className="bd-modal-note">Đề xuất và tồn kho dự kiến được tính ở hai ngày khác nhau nên biểu đồ chưa vẽ đường tồn kho có đơn mới.</p>
        : planQty === null && <p className="bd-modal-note">Số lượng đang nhập ở Kế hoạch nhập hàng chưa hợp lệ nên biểu đồ chưa vẽ đường tồn kho có đơn mới.</p>)}
      {facts.length > 0 && <>
        <h6 className="ov-sub">Nguy cơ thiếu hàng</h6>
        <dl aria-label="Nguy cơ thiếu hàng" className="fc-facts">
          {facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
        </dl>
      </>}
      {finding.valueAtRisk !== null && finding.valueAtRisk > 0 && (
        <p className="bd-modal-note">{facts.some((fact) => fact.label === "Doanh thu có thể bỏ lỡ") ? "" : `Doanh thu có thể bỏ lỡ: ${money(finding.valueAtRisk)}. `}{valueNote(finding.type)}</p>
      )}
      <p className="bd-modal-note">Cảnh báo lần đầu: {formatDate(finding.firstDetectedAt)} · Lần phân tích gần nhất: {formatDate(finding.lastDetectedAt)}.</p>
    </>
  );
}

/** A short table of label and value, as the parts of a figure. */
function FactList({ facts, label }: { facts: Fact[]; label: string }) {
  return <dl aria-label={label} className="fc-facts">{facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>;
}

type Part = "demand" | "safety" | "safetyBasis" | "have" | "haveSource" | "calc" | "rounding" | "older";

/** A figure with its words around it: "Khoảng **2,3** cái". */
function AmountText({ amount }: { amount: Amount }) {
  return <><small>{amount.prefix}</small> <b>{amount.value}</b> <span>{amount.unit}</span></>;
}

/** Name–value rows; a note under a value says what it is made of. */
function Facts({ facts, label }: { facts: Fact[]; label: string }) {
  return (
    <dl aria-label={label} className="qx-facts">
      {facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}{fact.note && <small>{fact.note}</small>}</dd></div>)}
    </dl>
  );
}

/** A row opening a further step in place; its content is built only while it is open. */
function DeepRow({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <div className={`qx-deep${open ? " open" : ""}`}>
      <button aria-controls={id} aria-expanded={open} className="qx-deep-row" onClick={onToggle} type="button">
        <span>{title}</span><ChevronDown aria-hidden="true" size={15} />
      </button>
      <div className="qx-deep-panel" hidden={!open} id={id}>{open && children}</div>
    </div>
  );
}

/**
 * "Vì sao đề xuất nhập X?": always the suggested quantity (a quantity tried in the plan changes the plan, not this). First
 * the gap and the quantity with the rule between them and the day they are counted for; then, each behind its row, how the
 * gap is worked out and the steps from it to the quantity.
 */
function QuantityDetail({ finding, view, unit }: { finding: Insight; view: QuantityView; unit: string }) {
  const [open, setOpen] = useState<ReadonlySet<Part>>(new Set());
  const toggle = (part: Part) => setOpen((parts) => {
    const next = new Set(parts);
    if (next.has(part)) next.delete(part); else next.add(part);
    return next;
  });
  const { rounding, need } = view;
  // Two figures only when the gap and the quantity differ; the same number twice is said once.
  const two = need !== null && !(rounding.kind === "steps" && !rounding.changed);
  const older = !view.sheet && finding.supply ? quantityExplanation(finding.supply, unit) : null;
  return (
    <div className="qx">
      <section aria-label="Số lượng đề xuất nhập" className="qx-result">
        <div className={`qx-figures${two ? "" : " one"}`}>
          {two && need && <div className="qx-need"><span className="qx-label">Lượng cần bổ sung</span><strong><AmountText amount={need} /></strong></div>}
          {two && <ArrowRight aria-hidden="true" className="qx-arrow" size={18} />}
          <div className="qx-qty"><span className="qx-label">Số lượng đề xuất</span><strong><b>{fmt(view.qty)}</b> <span>{unit}</span></strong></div>
        </div>
        {rounding.kind === "steps" && rounding.reason && <p className="qx-reason">{rounding.reason}</p>}
        {rounding.kind === "rules" && <Facts facts={rounding.rules} label="Quy cách đặt hàng" />}
        {rounding.kind === "unknown" && two && <p className="qx-reason">{ROUNDING_UNKNOWN}</p>}
        {!view.sheet && <p className="qx-reason">Chưa có đủ số liệu chi tiết cho cách tính này.</p>}
      </section>
      {view.basis.length > 0 && <div className="qx-basis">{view.basis.map((line) => <p key={line}>{line}</p>)}</div>}
      <div className="sb-guides">
        {view.sheet && (
          <GuideRow description="Nhu cầu bán, dự phòng và lượng hàng dự kiến có" onToggle={() => toggle("calc")} open={open.has("calc")} small title="Xem cách tính lượng cần bổ sung">
            <QuantityCalc open={open} sheet={view.sheet} toggle={toggle} unit={unit} />
          </GuideRow>
        )}
        {rounding.kind === "steps" && rounding.byRules && (
          <GuideRow description="Các bước điều chỉnh số lượng" onToggle={() => toggle("rounding")} open={open.has("rounding")} small title="Xem quy cách đặt hàng">
            <dl aria-label="Các bước điều chỉnh số lượng" className="qx-steps">
              {rounding.steps.map((step) => <div key={step.label}><dt>{step.label}</dt><dd>{step.value}</dd></div>)}
              <div className="result"><dt>Số lượng đề xuất</dt><dd>{qtyText(view.qty, unit)}</dd></div>
            </dl>
            {rounding.notes.map((note) => <p className="qx-note" key={note}>{note}</p>)}
          </GuideRow>
        )}
        {/* Whether these numbers were stored by an older way of counting or only lack a field cannot be told: said neutrally. */}
        {older && (
          <GuideRow onToggle={() => toggle("older")} open={open.has("older")} small title="Xem thông tin tính toán hiện có">
            <OlderQuantityDetail finding={finding} />
          </GuideRow>
        )}
      </div>
    </div>
  );
}

/** The gap from its parts: demand after the order lands + reserve − goods there will be, each opening in place. */
function QuantityCalc({ sheet, unit, open, toggle }: { sheet: QuantitySheet; unit: string; open: ReadonlySet<Part>; toggle: (part: Part) => void }) {
  const id = useId();
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const line = (part: "demand" | "safety" | "have", label: string, sub: string, value: string, body: ReactNode) => (
    <div className={`qx-line${open.has(part) ? " open" : ""}`}>
      <button aria-controls={`${id}-${part}`} aria-expanded={open.has(part)} className="qx-row" onClick={() => toggle(part)} type="button">
        <span className="qx-row-label"><strong>{label}</strong><small>{sub}</small></span>
        <b className="qx-row-value">{value}</b>
        <ChevronDown aria-hidden="true" className="qx-chevron" size={16} />
      </button>
      <div className="qx-detail" hidden={!open.has(part)} id={`${id}-${part}`}>{open.has(part) && body}</div>
    </div>
  );
  const { demand, safety, have } = sheet;
  return (
    <>
      <p className="qx-period">{sheet.period}</p>
      <section aria-label="Cách tính lượng cần bổ sung" className="qx-sheet">
        {line("demand", "Nhu cầu bán sau khi nhận hàng", "Trong kỳ trên", q(demand.value), (
          <>
            <Facts facts={demand.facts} label="Kỳ tính nhu cầu bán" />
            <p>{demand.note}</p>
          </>
        ))}
        {line("safety", "Tồn kho dự phòng", "Hàng giữ thêm để hạn chế thiếu hàng", safety.value > 0 ? `+${q(safety.value)}` : q(0), (
          <>
            {safety.lines.map((text) => <p key={text}>{text}</p>)}
            {safety.basis ? (
              <DeepRow onToggle={() => toggle("safetyBasis")} open={open.has("safetyBasis")} title="Xem căn cứ tính dự phòng">
                <Facts facts={safety.basis.facts} label="Căn cứ tính dự phòng" />
                {safety.basis.lines.map((text) => <p key={text}>{text}</p>)}
                <GuideLink section="ton-kho-du-phong" small>Tìm hiểu cách tính tồn kho dự phòng</GuideLink>
              </DeepRow>
            ) : <GuideLink section="ton-kho-du-phong" small>Tìm hiểu cách tính tồn kho dự phòng</GuideLink>}
          </>
        ))}
        {line("have", "Hàng dự kiến có để bán", "Không tính đơn đang đề xuất", have.value > 0 ? `−${q(have.value)}` : q(have.value), (
          <>
            {have.text && <p>{have.text}</p>}
            {have.rows.length > 0 && (
              <dl aria-label="Hàng dự kiến có để bán trong kỳ" className="qx-steps">
                {have.rows.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
                {have.total && <div className="result"><dt>{have.total.label}</dt><dd>{have.total.value}</dd></div>}
              </dl>
            )}
            {have.lines.map((text) => <p key={text}>{text}</p>)}
            {have.source.length > 0 && (
              <DeepRow onToggle={() => toggle("haveSource")} open={open.has("haveSource")} title="Xem cách xác định hàng có thể bán">
                <Facts facts={have.source} label="Cách xác định hàng có thể bán" />
              </DeepRow>
            )}
          </>
        ))}
        <div className="qx-total"><span>Cần bổ sung</span><b><AmountText amount={sheet.need} /></b></div>
      </section>
      {sheet.drift && <p className="qx-note">Số liệu đã làm tròn nên phép cộng trừ có thể chênh nhẹ.</p>}
      <GuideLink section="so-luong-de-xuat-nhap" small>Tìm hiểu cách tính số lượng nhập</GuideLink>
    </>
  );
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
 * "Kế hoạch nhập hàng": a place to try the quantity the owner means to buy. One field with its cost and order rules, the
 * day the plan is counted from and the day it lands, then two results — when to order next to keep the reserve and when
 * the shelf runs empty without a next order — each set against the suggested quantity's when another one is tried. The
 * grounds of the next order sit behind one row; the chart is the one under "Vì sao…". With nothing to order, only the next
 * order from the orders on the way.
 */
function PlanDetail({ finding, projection, text, onText, onShowChart }: {
  finding: Insight; projection: Projection; text: string | null; onText: (text: string | null) => void; onShowChart: () => void;
}) {
  const supply = finding.supply!;
  const suggestion = supply.suggestion && supply.suggestion.qty > 0 ? supply.suggestion : null;
  if (suggestion) return <PlanOption finding={finding} onShowChart={onShowChart} onText={onText} projection={projection} text={text} />;
  return <PlanFromOrders finding={finding} onShowChart={onShowChart} projection={projection} />;
}

/** A plan read on another day than the suggestion: not put together as one. */
function PlanMismatch({ day }: { day: PlanDay }) {
  if (!day.mismatch) return null;
  return <p className="pl-day-note" role="note">Đề xuất được tính theo ngày {shortDate(day.mismatch.suggestion)}, tồn kho dự kiến theo ngày {shortDate(day.mismatch.projection)}. {STALE_PLAN}</p>;
}

function PlanFromOrders({ finding, projection, onShowChart }: { finding: Insight; projection: Projection; onShowChart: () => void }) {
  const supply = finding.supply!;
  const unit = unitOf(finding);
  const [basisOpen, setBasisOpen] = useState(false);
  const data = projection.data;
  const plan = planFromOrders(supply, data);
  const day = planDay(data, supply);
  if (!plan) return null;
  if (day.mismatch) return <PlanMismatch day={day} />;
  const basis = planBasis(plan.next, data, supply, unit);
  return (
    <div className="pl">
      <div className="pl-lead">
        <p>{plan.basis}</p>
        {planAssumptions(data, supply).map((line) => <p className="pl-assume" key={line}>{line}</p>)}
        {day.stale && <p className="pl-day-note">{STALE_PLAN}</p>}
      </div>
      <div className="pl-boxes one"><PlanBoxView box={nextBox(plan.next, day, true)} title="Nên đặt đợt tiếp theo" wide /></div>
      <PlanBasisRow basis={basis} onToggle={() => setBasisOpen((value) => !value)} open={basisOpen} />
      {data?.projection && <PlanChartLink label="Xem biểu đồ tồn kho có thể bán" onClick={onShowChart} />}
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
  const q = (value: number) => qtyText(value, unit);
  // What is typed is kept as typed: a whole number above 0 is the plan, anything else is only pointed out.
  const shown = text ?? String(suggested);
  const typed = Number(shown);
  const qty = shown.trim() !== "" && Number.isInteger(typed) && typed > 0 ? typed : null;
  const tried = qty !== null && qty !== suggested;
  const changed = shown !== String(suggested);
  const data = projection.data;
  const day = planDay(data, supply);
  const terms = orderTerms(suggestion, unit);
  const warnings = qty !== null ? planWarnings(supply, qty, unit) : [];
  const cost = qty !== null ? planCost(suggestion, qty) : null;
  const ready = !projection.loading && !projection.error && Boolean(data?.projection) && !day.mismatch;
  // The day the order lands is the same whatever the quantity: read from the line of the suggested one.
  const landing = ready ? stockWithOrder(data, supply, suggested)?.landing ?? null : null;
  const own = ready && qty !== null ? planResult(data, supply, qty, day) : null;
  const base = own && tried && serverLineFor(data, suggested) ? planResult(data, supply, suggested, day) : null;
  const result = own ? comparePlans(own, base, suggested, unit) : null;
  const basis = own ? planBasis(own.nextOrder, data, supply, unit, own.emptyOn) : null;
  const assumptions = ready ? planAssumptions(data, supply) : [];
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
              {cost.kind === "amount" && cost.diff !== null && cost.diff !== 0 && (
                <small>{cost.diff > 0 ? "Nhiều hơn" : "Ít hơn"} {money(Math.abs(cost.diff))} so với đề xuất</small>
              )}
            </div>
          )}
        </div>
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
              : (
                <>
                  <div className="pl-when">
                    <p>{planWhen(day, landing)}</p>
                    {day.stale && <p className="pl-day-note">{STALE_PLAN}</p>}
                    {landing !== null && shortBeforeLanding(data, landing) && (
                      <p className="pl-short" role="note">
                        <AlertTriangle aria-hidden="true" size={16} />
                        <span>Có thể thiếu hàng trước ngày nhận. Thay đổi số lượng không làm hàng về sớm hơn.</span>
                      </p>
                    )}
                  </div>
                  {result && qty !== null && (
                    <section aria-label="Kết quả của phương án" className="pl-result">
                      <h6>Kết quả của phương án {q(qty)}</h6>
                      <div className="pl-boxes">
                        <PlanBoxView box={result.next} title="Nên đặt đợt tiếp theo" />
                        <PlanBoxView box={result.out} title="Dự kiến hết hàng" />
                      </div>
                      {assumptions.length > 0 && <div className="pl-assumptions">{assumptions.map((line) => <p key={line}>{line}</p>)}</div>}
                      {tried && <p className="pl-estimate">Kết quả phương án thử là ước tính từ số liệu đã làm tròn.</p>}
                    </section>
                  )}
                  {qty !== null && <PlanBasisRow basis={basis} onToggle={() => setBasisOpen((value) => !value)} open={basisOpen} />}
                  {qty !== null && <PlanChartLink label="Xem biểu đồ tồn kho theo phương án này" onClick={onShowChart} />}
                </>
              )}
    </div>
  );
}

/** One result of the plan: its day (or state), what it means, and, for a tried quantity, the suggested one's. */
function PlanBoxView({ title, box, wide = false }: { title: string; box: PlanBox; wide?: boolean }) {
  return (
    <article aria-label={title} className={`pl-box${wide ? " wide" : ""}`}>
      <span className="pl-box-title">{title}</span>
      <strong className={box.date ? "pl-date" : "pl-state"}>{box.value}</strong>
      {wide
        ? <p>{box.lines.map((line, index) => <Fragment key={line.text}>{index > 0 && " · "}<span className={line.strong ? "strong" : undefined}>{line.text}</span></Fragment>)}</p>
        : box.lines.map((line) => <p className={line.strong ? "strong" : undefined} key={line.text}>{line.text}</p>)}
      {box.compare && <p className="pl-compare">{box.compare}</p>}
    </article>
  );
}

/** Behind "Xem căn cứ lịch nhập tiếp theo": the reserve, how long it holds and why the next order falls on its day. */
function PlanBasisRow({ basis, open, onToggle }: { basis: PlanBasis | null; open: boolean; onToggle: () => void }) {
  if (!basis || (basis.facts.length === 0 && basis.lines.length === 0)) return null;
  return (
    <div className="sb-guides">
      <GuideRow description="Mức dự phòng và thời điểm cần nhập tiếp" onToggle={onToggle} open={open} small title="Xem căn cứ lịch nhập tiếp theo">
        <div className="pl-basis">
          {basis.facts.length > 0 && <dl aria-label="Căn cứ lịch nhập tiếp theo">{basis.facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>}
          {basis.lines.map((line) => <p key={line}>{line}</p>)}
          {basis.mark && <p className="bd-modal-note">{MARK_NOTE}</p>}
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
