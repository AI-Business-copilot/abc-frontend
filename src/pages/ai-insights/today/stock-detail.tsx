import { AlertTriangle, ArrowRight, ChevronDown, Clock } from "lucide-react";
import { Suspense, useId, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { aiInsightsApi, type ForecastDetail, type Insight, type InventoryOutlookItem, type StockProjectionResult } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { ErrorBox, money, useLoad } from "@/pages/purchases/shared";
import { readDay, supplyActions, supplyStamp } from "../supply/supply-text";
import { shopToday } from "../hide-utils";
import { GoToAlert, OtherSignals, Replenishment, StockChart, fmt } from "./detail-parts";
import { describeFinding, formatDate, valueNote, type FindingAction } from "./describe-finding";
import { afterOrderFigures, quantityExplanation } from "./stock-evidence";
import { OrderProgressBlock } from "./order-progress-view";
import { nextOrderIfOrdered, withPlannedOrder } from "./next-order";
import { MARK_NOTE, takesOutAtMark, nextBatch, planFromOrders, planOutcome, planWarnings, thisBatch, type Batch } from "./order-plan";
import { STALE_TEXT, whyOrderView, type WhyScenario } from "./why-order";
import { doubtsQuantity, forecastTrust, otherProblems, qtyText, rateTrust, sellableNow, shortageFacts, unitOf } from "./stock-summary";
import { actionCard, overviewFigures, overviewLines, overviewMarkLine, whyRow, type ActionCard, type OrderPart } from "./stock-overview";
import { GuideLinkRow, GuideRow, Spoken, SummaryBlock } from "./summary-block";
import { GuideLink } from "./guide-link";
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
  onShowForecast: () => void;
}) {
  const projection = useLoad(() => aiInsightsApi.stockProjection(finding.id), [finding.id]);
  const outlook = useLoad(() => aiInsightsApi.inventoryOutlook({ search: "", type: "", priority: "", page: 1, pageSize: 1, variantId: finding.variantId }), [finding.variantId]);
  const item = outlook.data?.state === "READY" ? outlook.data.items.find((entry) => entry.variantId === finding.variantId) ?? null : null;
  const view = describeFinding(finding);
  const { supply } = finding;
  const detail = forecast.data ?? null;
  const actions = supply ? supplyActions(supply, finding.variantId) : [];
  const others = item ? item.signals.filter((signal) => signal.id !== finding.id) : [];
  const unit = unitOf(finding);
  const lowConfidence = doubtsQuantity(forecastTrust(detail, finding.metrics, forecast.loading));
  // A quantity the owner tries instead of the suggested one: the plan, the dates, the cost, the check and the chart follow it.
  const [tryQty, setTryQty] = useState<number | null>(null);
  const suggestion = supply?.suggestion && supply.suggestion.qty > 0 ? supply.suggestion : null;
  const planQty = suggestion && tryQty !== null ? tryQty : undefined;
  const other = others.length ? otherProblems(others.map((signal) => signal.type)) : null;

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
        {warning && <p className="ov-warning"><AlertTriangle aria-hidden="true" size={16} /> <span>{warning}</span></p>}
        {lines.map((line) => <Spoken className="sb-lead" key={line} text={line} />)}
        <ActionCardView actions={actions} card={card} item={supply ? null : item} primary={supply ? null : view.primary} />
        <div className="sb-guides">
          <GuideRow description={why.description} onToggle={() => toggle("why")} open={open.has("why")} title={why.title}>
            <WhyDetail
              chartId={chartId} chartOpen={open.has("chart")} doubtSaid={(card.kind === "order" || Boolean(card.more)) && lowConfidence} finding={finding} forecast={forecast}
              onChart={() => toggle("chart")} onReorder={() => toggle("reorder")} onShowForecast={onShowForecast} onWaiting={() => toggle("waiting")} waitingOpen={open.has("waiting")}
              planQty={planQty} projection={projection} reorderOpen={open.has("reorder")}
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
            <GuideRow description="Xem lịch đặt và nhận hàng các đợt" onToggle={() => toggle("plan")} open={open.has("plan")} title="Kế hoạch nhập hàng">
              <PlanDetail finding={finding} onShowChart={showChart} onTryQty={setTryQty} planQty={planQty} projection={projection} />
            </GuideRow>
          )}
        </div>
      </SummaryBlock>

      {supply && <OrderProgressBlock onShowChart={showChart} projection={projection.data} supply={supply} unit={unit} />}

      {outlook.loading && <p className="bd-modal-note" role="status">Đang tải các thông tin liên quan…</p>}
      <ErrorBox error={outlook.error} />
      {item && other && (
        // One other alert: the sentence and the way to it. Several: each one, briefly, behind the icon, each with its own way.
        <SummaryBlock detail={others.length > 1 ? <OtherSignals compact heading="Chi tiết cảnh báo" item={item} skipId={finding.id} unit={unit} /> : undefined} title="Cảnh báo liên quan">
          <Spoken className="sb-lead" text={other.lead} />
          {other.hints.length > 0 && <ul className="sb-points">{other.hints.map((hint) => <li key={hint}>{hint}</li>)}</ul>}
          {others.length === 1 && others[0].current && <GoToAlert alert={{ id: others[0].id, type: others[0].type, sku: item.sku }} />}
        </SummaryBlock>
      )}
      {/* Said once for the whole modal: which numbers are live and how far the forecast goes. */}
      {supply && <p className="bd-modal-note sb-stamp">{supplyStamp(supply)}.</p>}
    </div>
  );
}

/**
 * The action of the opening: the quantity with its deadline, supplier and cost, or what to do instead. Without a live read
 * of the stock, the stored suggestion (`item`) is said, or the alert's own button (`primary`) is offered.
 */
function ActionCardView({ card, actions, item, primary }: { card: ActionCard; actions: FindingAction[]; item: InventoryOutlookItem | null; primary: FindingAction | null }) {
  const buttons = actions.length ? actions : primary ? [primary] : [];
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
function WhyDetail({ finding, forecast, projection, planQty, chartOpen, onChart, waitingOpen, onWaiting, reorderOpen, onReorder, chartId, onShowForecast, doubtSaid }: {
  finding: Insight; forecast: { data: ForecastDetail | null | undefined; loading: boolean }; projection: Projection; planQty?: number;
  chartOpen: boolean; onChart: () => void; waitingOpen: boolean; onWaiting: () => void; reorderOpen: boolean; onReorder: () => void;
  chartId: string; onShowForecast: () => void;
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
          <WhatDetail finding={finding} planQty={planQty} projection={projection} />
        </GuideRow>
        <GuideLinkRow description="Chuyển sang tab Dự báo bán hàng" onClick={onShowForecast} title="Xem chi tiết dự báo bán hàng" />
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
function WhatDetail({ finding, projection, planQty }: { finding: Insight; projection: Projection; planQty?: number }) {
  const { supply } = finding;
  const facts = shortageFacts(finding, projection.data, money);
  return (
    <>
      {projection.loading && <p className="bd-modal-note" role="status">Đang tính tồn kho dự kiến…</p>}
      {!projection.loading && projection.error && <p className="bd-modal-note" role="alert">Chưa tính được tồn kho dự kiến lúc này.</p>}
      {!projection.loading && !projection.error && (projection.data?.projection
        ? <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}><StockChart currentStock={supply ? sellableNow(supply) : null} result={withPlannedOrder(projection.data, supply, planQty)!} unit={unitOf(finding)} /></Suspense>
        : <p className="bd-modal-note">Chưa vẽ được tồn kho dự kiến vì mặt hàng chưa có số liệu bán gần đây hoặc chưa có dự báo (hoặc dự báo đã cũ).</p>)}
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

const VERDICT = {
  above: "Trong kỳ kiểm tra, tồn kho dự kiến luôn cao hơn mức dự phòng.",
  notBelow: "Trong kỳ kiểm tra, tồn kho dự kiến không thấp hơn mức dự phòng.",
  below: "Trong kỳ kiểm tra, tồn kho dự kiến có lúc thấp hơn mức dự phòng.",
} as const;

/** One order of the plan: its days and what is special about them. */
function BatchCard({ title, batch }: { title: string; batch: Batch | null }) {
  if (!batch) return null;
  return (
    <article aria-label={title} className="pl-batch">
      <strong>{title}</strong>
      {batch.facts.length > 0 && <dl>{batch.facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>}
      {batch.note && <p>{batch.note}</p>}
    </article>
  );
}

/**
 * "Kế hoạch nhập hàng": a place to try a quantity and see what it leads to. The option (the quantity, its cost, the
 * supplier's rules and what is wrong with it), the stretch the stock stays above the reserve, this order and the next, then
 * the check over one cycle behind its row and the way to the chart. The field stays usable while the plan is worked out;
 * everything below it follows the quantity in it. With nothing to order, only the next order from the orders on the way.
 */
function PlanDetail({ finding, projection, planQty, onTryQty, onShowChart }: {
  finding: Insight; projection: Projection; planQty?: number; onTryQty: (qty: number | null) => void; onShowChart: () => void;
}) {
  const supply = finding.supply!;
  const suggestion = supply.suggestion && supply.suggestion.qty > 0 ? supply.suggestion : null;
  const today = projection.data?.startDate ?? readDay(supply) ?? shopToday();
  const footer = (
    <>
      <Button className="sb-link" onClick={onShowChart} size="sm" type="button" variant="link">Xem tồn kho sau khi nhập →</Button>
      <p className="bd-modal-note">Kế hoạch sẽ được tính lại dựa trên ngày nhận hàng và số lượng thực nhận.</p>
    </>
  );
  if (!suggestion) {
    const plan = planFromOrders(supply, projection.data);
    return (
      <>
        {plan && (
          <section aria-label="Lịch nhập hàng dự kiến" className="pl-calendar">
            <h6>Lịch nhập hàng dự kiến</h6>
            <div className="pl-batches"><BatchCard batch={nextBatch(plan.next, today)} title="Đợt nhập tiếp theo" /></div>
            <p className="ov-note">{plan.basis}</p>
          </section>
        )}
        {footer}
      </>
    );
  }
  return <PlanOption finding={finding} footer={footer} onTryQty={onTryQty} planQty={planQty} projection={projection} today={today} />;
}

function PlanOption({ finding, projection, planQty, onTryQty, today, footer }: {
  finding: Insight; projection: Projection; planQty?: number; onTryQty: (qty: number | null) => void; today: string; footer: ReactNode;
}) {
  const supply = finding.supply!;
  const unit = unitOf(finding);
  const suggestion = supply.suggestion!;
  const suggested = suggestion.qty;
  const qty = planQty ?? suggested;
  const inputId = useId();
  // What is typed, kept apart from the quantity: a whole number above 0 updates the plan, anything else is only pointed out.
  const [text, setText] = useState(String(qty));
  const [checkOpen, setCheckOpen] = useState(false);
  const typed = Number(text);
  const valid = text.trim() !== "" && Number.isInteger(typed) && typed > 0;
  const tried = qty !== suggested;
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const min = suggestion.minOrderQty;
  const multiple = suggestion.orderMultiple;
  const terms = [min !== null && min > 1 ? `Đặt tối thiểu ${q(min)}` : null, multiple !== null && multiple > 1 ? `Bội số ${q(multiple)}` : null].filter(Boolean);
  const data = projection.data;
  const next = data?.projection ? nextOrderIfOrdered(data, supply, qty) : null;
  const outcome = planOutcome(next, supply, qty, unit);
  const check = afterOrderFigures(data, supply, qty);
  const warnings = planWarnings(supply, qty, data, unit);
  return (
    <>
      <section aria-label="Phương án nhập hàng" className="pl-option">
        <p className="pl-suggested">Số lượng hệ thống đề xuất: <strong>{q(suggested)}</strong></p>
        <div className="td-qty">
          <label htmlFor={inputId}>Số lượng dự định đặt</label>
          <input
            id={inputId} min={1}
            onChange={(event) => {
              setText(event.target.value);
              const value = Number(event.target.value);
              if (event.target.value.trim() !== "" && Number.isInteger(value) && value > 0) onTryQty(value === suggested ? null : value);
            }}
            step={multiple !== null && multiple > 1 ? multiple : 1} type="number" value={text}
          />
          <span>{unit}</span>
          {tried
            ? <Button className="td-related-link" onClick={() => { onTryQty(null); setText(String(suggested)); }} size="sm" type="button" variant="link">Dùng số lượng đề xuất ({q(suggested)})</Button>
            : valid && <small>Theo đề xuất</small>}
        </div>
        {!valid && <p className="td-qty-warn" role="alert">Nhập số nguyên lớn hơn 0.</p>}
        {valid && tried && <p className="bd-modal-note pl-tried">Đây là phương án đang thử, chưa tạo đơn nhập hàng. Nút “Nhập hàng” sử dụng số lượng đề xuất {q(suggested)}. Bạn có thể sửa số lượng trước khi tạo đơn tại trang Nhập hàng.</p>}
        {valid && (
          <>
            <dl className="pl-cost">
              <div>
                <dt>Chi phí nhập dự kiến{suggestion.supplierName ? <small>{suggestion.supplierName}</small> : null}</dt>
                <dd>{suggestion.amount === null ? "Chỉ chủ cửa hàng xem được" : money(qty === suggested || suggestion.unitCost === null ? suggestion.amount : qty * suggestion.unitCost)}</dd>
              </div>
            </dl>
            {terms.length > 0 && <p className="bd-modal-note">{terms.join(" · ")}</p>}
            {warnings.length > 0 && <ul aria-label="Lưu ý về phương án" className="pl-warnings">{warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>}
          </>
        )}
      </section>
      {valid && (projection.loading ? <p className="bd-modal-note" role="status">Đang tính kế hoạch theo số lượng bạn chọn…</p>
        : projection.error ? (
          <div className="pl-error" role="alert">
            <p>Chưa tính được kế hoạch lúc này.</p>
            {projection.reload && <Button onClick={projection.reload} size="sm" type="button" variant="outline">Thử lại</Button>}
          </div>
        )
          // The server leaves the projection out only with neither a usable forecast nor any sale in the last 30 days.
          : !data?.projection ? <p className="bd-modal-note">{data ? "Chưa đủ số liệu bán gần đây để tính kế hoạch nhập hàng." : "Chưa đủ số liệu để tính kế hoạch nhập hàng."}</p>
            : (
              <>
                {outcome && (
                  <section aria-label="Kết quả dự kiến sau khi nhận hàng" className={`pl-outcome pl-${outcome.kind}`}>
                    <h6>Kết quả dự kiến sau khi nhận hàng</h6>
                    {outcome.kind === "days" ? (
                      <>
                        <strong className="pl-days">{fmt(outcome.days)} ngày</strong>
                        <p>{outcome.text}</p>
                        {outcome.compare && <small>{outcome.compare}</small>}
                        {outcome.notes.map((line) => <p key={line}>{line}</p>)}
                      </>
                    ) : <p>{outcome.text}</p>}
                    {takesOutAtMark(data) && <p className="bd-modal-note">{MARK_NOTE}</p>}
                  </section>
                )}
                <section aria-label="Lịch nhập hàng dự kiến" className="pl-calendar">
                  <h6>Lịch nhập hàng dự kiến</h6>
                  <div className="pl-batches">
                    <BatchCard batch={thisBatch(supply, next)} title="Đợt nhập này" />
                    <BatchCard batch={nextBatch(next, today)} title="Đợt nhập tiếp theo" />
                  </div>
                </section>
                {check && (
                  <div className="sb-guides">
                    <GuideRow description="Kiểm tra lượng tồn kho trong một chu kỳ đặt hàng" onToggle={() => setCheckOpen((value) => !value)} open={checkOpen} small title="Xem chi tiết kết quả sau khi nhập">
                      <p className="bd-modal-note">Kỳ kiểm tra: {check.landsOn}–{check.lastOn} · {fmt(check.days)} ngày</p>
                      <FactList facts={[
                        { label: "Tồn thấp nhất", value: q(check.low) }, { label: "Tồn cao nhất", value: q(check.high) }, { label: "Mức dự phòng", value: q(check.safety) },
                      ]} label="Kết quả kiểm tra sau khi nhận hàng" />
                      <p>{VERDICT[check.verdict]}</p>
                    </GuideRow>
                  </div>
                )}
              </>
            ))}
      {footer}
    </>
  );
}

function SumTerm({ label, tone, value }: { label: string; tone: "demand" | "safety" | "stock" | "need"; value: number }) {
  return <div className={`td-sum-term td-tone-${tone}`}><b>{fmt(value)}</b><span>{label}</span></div>;
}
