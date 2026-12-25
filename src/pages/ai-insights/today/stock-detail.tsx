import { Suspense, useId, useState } from "react";
import { Link } from "react-router-dom";

import { aiInsightsApi, type ForecastDetail, type Insight, type StockProjectionResult } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { ErrorBox, money, useLoad } from "@/pages/purchases/shared";
import { lateOrderNote, noSuggestionNote, supplyActions, supplyStamp } from "../supply/supply-text";
import { EvidenceCards, GoToAlert, OtherSignals, Replenishment, StockChart, fmt } from "./detail-parts";
import { describeFinding, formatDate, valueNote } from "./describe-finding";
import { afterOrderCheck, incomingCard, quantityExplanation, rateCard, stockCard } from "./stock-evidence";
import { OrderProgressDetail, OrderProgressSummary } from "./order-progress-view";
import { MilestoneStrip, type Milestone } from "../charts/milestones";
import { shortDay } from "../charts/stock-chart-data";
import { addDays } from "../charts/chart-utils";
import { nextOrderIfOrdered, withPlannedOrder, type NextOrder } from "./next-order";
import { StockTimeline } from "./stock-timeline";
import { actionStory, doubtsQuantity, forecastTrust, otherProblems, reasonLines, shortageFacts, stockStoryParts, unitOf } from "./stock-summary";
import { ReasonLines, Spoken, SummaryBlock } from "./summary-block";

/**
 * The stock alert as four questions an owner asks, each answered in plain words first, with the full detail behind its icon:
 * what is happening, what the system rests on, what to do, and what else is wrong with the product.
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
  const covered = supply?.state === "COVERED";
  const detail = forecast.data ?? null;
  const actions = supply ? supplyActions(supply, finding.variantId) : [];
  const others = item ? item.signals.filter((signal) => signal.id !== finding.id) : [];
  const unit = unitOf(finding);
  const lowConfidence = doubtsQuantity(forecastTrust(detail, finding.metrics, forecast.loading));
  // A quantity the owner tries instead of the suggested one: the plan, the dates, the cost and the check follow it.
  const [tryQty, setTryQty] = useState<number | null>(null);
  const planQty = supply?.suggestion && supply.suggestion.qty > 0 && tryQty !== null ? tryQty : undefined;
  const other = others.length ? otherProblems(others.map((signal) => signal.type)) : null;

  return (
    <div className="sb-stack">
      <SummaryBlock detail={<WhatDetail finding={finding} planQty={planQty} projection={projection} />} title="Tình hình tồn kho">
        {stockStoryParts(finding).map((part) => <Spoken className="sb-lead" key={part} text={part} />)}
        {!covered && view.bar && <StockTimeline bar={view.bar} finding={finding} />}
      </SummaryBlock>

      <SummaryBlock
        detail={(
          <>
            <EvidenceCards cards={[stockCard(finding), rateCard(finding, detail, forecast.loading, false), incomingCard(finding)]} />
            <Button className="sb-link" onClick={onShowForecast} size="sm" type="button" variant="link">Xem dự báo chi tiết →</Button>
          </>
        )}
        title="Căn cứ cảnh báo"
      >
        <ReasonLines label="Các căn cứ" lines={reasonLines(finding, detail, forecast.loading)} />
      </SummaryBlock>

      {supply && (
        <SummaryBlock detail={<OrderProgressDetail supply={supply} unit={unit} />} title="Tình hình nhập hàng">
          <OrderProgressSummary planQty={planQty} projection={projection.data} supply={supply} unit={unit} />
        </SummaryBlock>
      )}

      <SummaryBlock detail={<ActionDetail finding={finding} onTryQty={setTryQty} projection={projection} tryQty={planQty ?? null} />} title="Đề xuất nhập hàng">
        {supply || !item?.replenishment ? <Spoken className="sb-lead" text={actionStory(supply, unit, { lowConfidence })} /> : <Replenishment item={item} />}
        {actions.length > 0 ? (
          <div className="td-detail-actions">
            {actions.map((action, index) => <Button asChild key={action.to} size="sm" variant={index === 0 ? "default" : "outline"}><Link to={action.to}>{action.label}</Link></Button>)}
          </div>
        ) : !supply && (
          <div className="td-detail-actions"><Button asChild size="sm"><Link to={view.primary.to}>{view.primary.label}</Link></Button></div>
        )}
      </SummaryBlock>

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

type Projection = { data: StockProjectionResult | null | undefined; loading: boolean; error: unknown };

/** Behind "Tình hình tồn kho": the projected stock, what the money at risk means and when the alert was first raised. */
function WhatDetail({ finding, projection, planQty }: { finding: Insight; projection: Projection; planQty?: number }) {
  const { supply } = finding;
  const facts = shortageFacts(finding, projection.data, money);
  return (
    <>
      <h5>Tồn kho dự kiến</h5>
      {projection.loading && <p className="bd-modal-note" role="status">Đang tính tồn kho dự kiến…</p>}
      {!projection.loading && projection.error && <p className="bd-modal-note" role="alert">Chưa tính được tồn kho dự kiến lúc này.</p>}
      {!projection.loading && !projection.error && (projection.data?.projection
        ? <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}><StockChart currentStock={supply?.stockAvailable ?? null} result={withPlannedOrder(projection.data, supply, planQty)!} unit={unitOf(finding)} /></Suspense>
        : <p className="bd-modal-note">Chưa vẽ được tồn kho dự kiến vì mặt hàng chưa có số liệu bán gần đây hoặc chưa có dự báo (hoặc dự báo đã cũ).</p>)}
      {facts.length > 0 && <>
        <h5>Nguy cơ thiếu hàng</h5>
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

/** Behind "Đề xuất nhập hàng": how the quantity was worked out and what the stock does after it lands. */
function ActionDetail({ finding, projection, tryQty, onTryQty }: {
  finding: Insight; projection: Projection;
  /** The quantity the owner is trying; null for the suggested one. */
  tryQty: number | null; onTryQty: (qty: number | null) => void;
}) {
  const { supply } = finding;
  if (!supply) return <p className="bd-modal-note">Chưa đọc được tồn kho và đơn đang về lúc này; các số liệu là của lần phân tích gần nhất.</p>;
  const unit = unitOf(finding);
  const quantity = quantityExplanation(supply, unit);
  const qty = tryQty ?? supply.suggestion?.qty ?? 0;
  const check = afterOrderCheck(projection.data, supply, unit, qty);
  const late = lateOrderNote(supply);
  const missing = noSuggestionNote(supply);
  if (!late && !missing && !check && !(quantity && supply.suggestion)) return <p className="bd-modal-note">Hiện chưa cần đặt thêm nên không có phép tính số lượng nhập.</p>;
  const suggestion = supply.suggestion;
  return (
    <>
      {late && <p className="sp-late">{late}</p>}
      {missing && <p className="td-no-suggestion">{missing}</p>}
      {quantity && suggestion && <>
        <h5>Căn cứ đề xuất nhập hàng</h5>
        {quantity.whyNow && <p className="td-why">{quantity.whyNow}</p>}
        <OrderCalendar
          next={nextOrderIfOrdered(projection.data, supply, qty)} onQty={onTryQty} qty={qty} supply={supply}
          today={projection.data?.startDate ?? null} unit={unit}
        />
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
        <p className="td-cost">
          {suggestion.amount === null ? "Chi phí chỉ chủ cửa hàng xem được"
            : <>Chi phí nhập dự kiến{qty !== suggestion.qty ? ` cho ${fmt(qty)} ${unit}` : ""}: <strong>{money(qty === suggestion.qty || suggestion.unitCost === null ? suggestion.amount : qty * suggestion.unitCost)}</strong></>}
          {suggestion.supplierName ? ` · ${suggestion.supplierName}` : ""}{supply.onOrder > 0 ? " · đã trừ hàng đang về" : ""}.
        </p>
      </>}
      {check && <p className="td-confidence">{check}</p>}
      {/* A side note, kept apart so the cards and the sum read as one. */}
      {quantity?.levelNote && <p className="bd-modal-note td-level-note">{quantity.levelNote}</p>}
    </>
  );
}

/**
 * "Lịch nhập hàng": order today, goods in, the next order and when it has to land. The next dates come from the stock the
 * order is expected to leave, so a quantity rounded up to the supplier's minimum or multiple pushes them later.
 */
function OrderCalendar({ next, qty, onQty, supply, today, unit }: {
  next: NextOrder | null; qty: number; onQty: (qty: number | null) => void; supply: NonNullable<Insight["supply"]>; today: string | null; unit: string;
}) {
  const inputId = useId();
  // What is typed, kept apart from the quantity so the field can be cleared and retyped; a valid number updates the plan.
  const [text, setText] = useState(String(qty));
  if (!today || !supply.suggestion) return null;
  const suggested = supply.suggestion.qty;
  const tried = qty !== suggested;
  const q = (value: number) => `${fmt(value)} ${unit}`;
  const calc = supply.suggestion.calculation ?? {};
  const review = typeof calc.reviewPeriodDays === "number" ? calc.reviewPeriodDays : null;
  const rawNeed = typeof calc.rawNeed === "number" ? calc.rawNeed : null;
  const min = supply.suggestion.minOrderQty;
  const multiple = supply.suggestion.orderMultiple;
  const terms = [
    min !== null && qty < min ? `thấp hơn mức tối thiểu ${q(min)}` : null,
    multiple !== null && multiple > 1 && qty % multiple !== 0 ? `chưa đúng bội số ${fmt(multiple)}` : null,
  ].filter(Boolean);
  const qtyField = (
    <div className="td-qty">
      <label htmlFor={inputId}>Số lượng dự định đặt</label>
      <input
        id={inputId} min={1}
        onChange={(event) => {
          setText(event.target.value);
          const value = Math.floor(Number(event.target.value));
          if (event.target.value.trim() !== "" && Number.isFinite(value) && value > 0) onQty(value === suggested ? null : value);
        }}
        onBlur={() => setText(String(qty))}
        step={multiple !== null && multiple > 1 ? multiple : 1} type="number" value={text}
      />
      <span>{unit}</span>
      {tried && <Button className="td-related-link" onClick={() => { onQty(null); setText(String(suggested)); }} size="sm" type="button" variant="link">Dùng số lượng đề xuất ({q(suggested)})</Button>}
      {terms.length > 0 && <small className="td-qty-warn">Số lượng này {terms.join(" và ")} theo quy định đặt hàng của nhà cung cấp.</small>}
    </div>
  );
  if (!next) return <section aria-label="Lịch nhập hàng dự kiến" className="td-calendar"><h6>Lịch nhập hàng dự kiến</h6>{qtyField}</section>;
  // The next order can be dated only up to the projection: past it, it is "after" the last day an order could still land in it.
  const latestOrder = addDays(next.horizon, -next.leadTime);
  const items: Milestone[] = [
    { key: "order", day: today, title: "Đặt hàng đợt này", value: q(qty), note: tried ? "Theo số lượng bạn nhập" : "Theo đề xuất", tone: "now" },
    { key: "land", day: next.landing, title: "Dự kiến nhận hàng", value: q(qty), note: `Thời gian giao hàng: ${fmt(next.leadTime)} ngày`, tone: "good" },
    next.orderOn
      ? { key: "next", day: next.orderOn, title: "Đặt hàng đợt sau", note: next.now ? "Ngay khi nhận hàng đợt này" : "Dự kiến", tone: "discount" }
      : { key: "next", day: latestOrder, title: "Đặt hàng đợt sau", value: `Sau ${shortDay(latestOrder)}`, note: "Chưa xác định ngày đặt cụ thể", tone: "discount" },
  ];
  if (next.arriveBy) items.push({ key: "arrive", day: next.arriveBy, title: "Cần nhận hàng đợt sau", note: "Khi tồn kho dự kiến xuống dưới mức dự phòng", tone: "discount" });

  let cover: string;
  if (next.arriveBy && next.coverDays !== null && next.coverDays <= 0) {
    cover = `Với **${q(qty)}**, tồn kho khi nhận hàng vẫn dưới mức dự phòng, nên cần đặt hàng đợt sau ngay.`;
  } else if (next.arriveBy && next.coverDays !== null) {
    const rounded = !tried && rawNeed !== null && qty > Math.ceil(rawNeed);
    const shorter = review !== null && next.coverDays < review;
    const longer = review !== null && next.coverDays > review;
    // The days counted are the landing day up to the day before the stock falls under the reserve, both included.
    const last = addDays(next.arriveBy, -1);
    cover = `Lô hàng này dự kiến đáp ứng nhu cầu bán trong **${fmt(next.coverDays)} ngày** (${shortDay(next.landing)}–${shortDay(last)}) trước khi tồn kho xuống dưới mức dự phòng`
      + (longer && rounded ? `, dài hơn chu kỳ đặt hàng ${fmt(review)} ngày do số lượng đặt được điều chỉnh từ ${q(rawNeed)} lên **${q(qty)}** theo quy định đặt hàng của nhà cung cấp.`
        : longer ? `, dài hơn chu kỳ đặt hàng ${fmt(review)} ngày.`
          : shorter ? `, ngắn hơn chu kỳ đặt hàng ${fmt(review)} ngày nên phải đặt hàng đợt sau sớm hơn.`
            : review !== null && next.coverDays === review ? `, đúng với chu kỳ đặt hàng ${fmt(review)} ngày.` : ".");
  } else cover = `Đến hết ngày **${shortDay(next.horizon)}**, tồn kho dự kiến vẫn không thấp hơn mức dự phòng. Chưa xác định được thời điểm cần nhận hàng tiếp theo.`;

  return (
    <section aria-label="Lịch nhập hàng dự kiến" className="td-calendar">
      <h6>Lịch nhập hàng dự kiến</h6>
      {qtyField}
      <MilestoneStrip items={items} />
      <Spoken className="td-calendar-cover" text={cover} />
      <p className="td-calendar-note">Lịch nhập hàng đợt sau sẽ được tính lại dựa trên ngày nhận hàng và số lượng thực nhận.</p>
    </section>
  );
}

function SumTerm({ label, tone, value }: { label: string; tone: "demand" | "safety" | "stock" | "need"; value: number }) {
  return <div className={`td-sum-term td-tone-${tone}`}><b>{fmt(value)}</b><span>{label}</span></div>;
}
