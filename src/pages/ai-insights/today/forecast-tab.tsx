import { Fragment, Suspense, lazy, useId, useState } from "react";

import { aiInsightsApi, type ForecastCorrection, type ForecastDetail, type ForecastFactorsResult, type ForecastHistory } from "@/api/ai-insights";
import { useLoad } from "@/pages/purchases/shared";
import { ForecastExplain } from "../charts/forecast-explain";
import { shopToday } from "../hide-utils";
import { deviationText } from "../replenishment/forecast-check";
import { ForecastCheck, ForecastFactorsPanel } from "../replenishment/forecast-check-section";
import { formatDate } from "./describe-finding";
import { LEVEL_EXPLANATION, decisionLabel, levelCorrectionView } from "./level-correction";
import { addDays } from "../charts/chart-utils";
import { leanText } from "../replenishment/forecast-methods";
import { buildDemandPlan, periodText } from "./demand-table";
import { factorDays, productMethodRows, productMethodSummary, type Fact } from "./forecast-model";
import {
  checkFacts, checkMetrics, effectText, forecastFactors, metricCards, replayMetrics, replayWeeks, salesDetail, salesOutlook, shopTraits, technicalView, trustView,
  type FactorCard, type MetricCard, type ReplayWeek, type SalesCompare, type SalesOutlook, type TraitCard,
} from "./forecast-summary";
import { ExplainButton, ExplainPanel, ExplainRow, Spoken, SummaryBlock } from "./summary-block";

const SalesForecastChart = lazy(() => import("../charts/sales-forecast-chart").then((module) => ({ default: module.SalesForecastChart })));

const percent = (value: number) => `${Math.round(Math.abs(value) * 100)}%`;
const num = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const loadingChart = <p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>;

/** Label and value rows; a row with an explanation gets its question icon, and the explanation opens right under it. */
function Facts({ facts, label }: { facts: Fact[]; label: string }) {
  const [open, setOpen] = useState<number | null>(null);
  const base = useId();
  if (!facts.length) return null;
  return (
    <dl aria-label={label} className="fc-facts">
      {facts.map((fact, index) => (
        <div key={`${fact.label}-${index}`}>
          <dt>
            {fact.label}
            {fact.explain && <ExplainButton controls={`${base}-${index}`} onToggle={() => setOpen((value) => value === index ? null : index)} open={open === index} title={fact.label} />}
          </dt>
          <dd>{fact.value}</dd>
          {fact.explain && open === index && <ExplainPanel explain={fact.explain} id={`${base}-${index}`} onClose={() => setOpen(null)} title={fact.label} />}
        </div>
      ))}
    </dl>
  );
}

/** The weeks the cards above were scored on, each forecast re-made with only what was known before that week. */
function ReplayWeeks({ weeks, unit, past }: { weeks: ReplayWeek[]; unit: string; past?: ForecastCorrection["past"] }) {
  if (!weeks.length) return null;
  const decisionOf = (from: string) => past?.find((entry) => addDays(entry.asOf, 1) === from);
  return (
    <section aria-label="Dự báo từng tuần so với thực tế" className="td-detail-section">
      <h5>Dự báo từng tuần so với thực tế</h5>
      <details className="ai-details">
        <summary>Xem từng tuần</summary>
        <div className="bd-table-wrap td-demand-wrap">
          <table className="bd-table td-demand-table">
            <caption className="sr-only">Dự báo và số thực bán trên các ngày được tính của từng tuần được kiểm chứng</caption>
            <thead><tr>
              <th>Tuần</th><th>Số ngày được tính</th><th>Dự báo ({unit})</th><th>Thực bán ({unit})</th><th>So với thực bán</th>
              {past && <th>Tự điều chỉnh mức bán</th>}
            </tr></thead>
            <tbody>{[...weeks].reverse().map((week) => {
              const decision = decisionOf(week.from);
              return (
                <tr key={week.from}>
                  <th scope="row">{formatDate(week.from)} – {formatDate(week.to)}</th>
                  <td>{week.days}/7</td>
                  <td>{num(week.predicted)}</td>
                  <td>{num(week.actual)}</td>
                  <td>{deviationText(week.predicted, week.actual)}</td>
                  {past && <td>{decision ? decisionLabel(decision.scale, decision.reason) : "—"}</td>}
                </tr>
              );
            })}</tbody>
          </table>
        </div>
      </details>
      <p className="bd-modal-note">
        Mỗi tuần được dự báo lại chỉ với dữ liệu có trước tuần đó, rồi so với số bán thực tế. Ngày hết hàng hoặc chưa rõ tồn kho không được
        tính, cả ở dự báo lẫn số bán; tuần còn dưới 4 ngày được tính thì bỏ qua. Các lần dự báo đã đưa ra trước đây xem trong chi tiết mặt
        hàng ở trang Gợi ý nhập hàng.
      </p>
      {past && (
        <p className="bd-modal-note">
          Cột "Tự điều chỉnh mức bán" cho biết dự báo của tuần đó có được tự điều chỉnh hay không, theo dữ liệu có đến trước tuần đó.
          Dự báo vẫn có thể khác dự báo gốc do yếu tố thứ trong tuần, khuyến mãi hoặc dịp lễ.
        </p>
      )}
    </section>
  );
}

const CHECK_MARKS = { PASS: "Đạt", FAIL: "Chưa đạt", SKIPPED: "Chưa xét" } as const;

/** Whether today's forecast was moved by how this product's own past forecasts compared with sales, and why or why not. */
function LevelCorrection({ correction, unit }: { correction?: ForecastCorrection; unit: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const view = levelCorrectionView(correction);
  if (!view) return null;
  const title = "Tự điều chỉnh mức bán";
  return (
    <section aria-label={title} className="td-detail-section">
      <h5>{title} <ExplainButton controls={id} onToggle={() => setOpen((value) => !value)} open={open} title={title} /></h5>
      {open && <ExplainPanel explain={LEVEL_EXPLANATION} id={id} onClose={() => setOpen(false)} title={title} />}
      <p>{view.lead}</p>
      <ol aria-label="Điều kiện tự điều chỉnh" className="fc-level-checks">
        {view.checks.map((check) => (
          <li key={check.key} className={check.state.toLowerCase()}>
            <span className="fc-check-state">{CHECK_MARKS[check.state]}</span>
            <span>{check.title}{check.detail && check.state !== "SKIPPED" && <small>{check.detail}</small>}</span>
          </li>
        ))}
      </ol>
      {view.weeks.length > 0 && (
        <details className="ai-details">
          <summary>Xem các tuần dùng để đối chiếu</summary>
          <div className="bd-table-wrap td-demand-wrap">
            <table className="bd-table td-demand-table">
              <caption className="sr-only">Các tuần dùng để quyết định tự điều chỉnh mức bán</caption>
              <thead><tr><th>Tuần</th><th>Số ngày được tính</th><th>Dự báo gốc ({unit})</th><th>Thực bán ({unit})</th><th>Số bán so với dự báo</th></tr></thead>
              <tbody>{view.weeks.map((week) => (
                <tr key={week.from}>
                  <th scope="row">
                    {formatDate(week.from)} – {formatDate(week.to)}
                    {week.recent && <span className="fc-recent">xét chiều lệch</span>}
                  </th>
                  <td>{week.days}/7</td>
                  <td>{num(week.predicted)}</td>
                  <td>{num(week.actual)}</td>
                  <td>{week.ratio === null ? "—" : `${Math.round(week.ratio * 100)}%`}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          <p className="bd-modal-note">
            Chỉ tính những ngày không khuyến mãi, không dịp lễ và còn hàng; tuần có dưới 3 ngày như vậy không được dùng, nên các tuần
            có thể không liền nhau. Dự báo gốc là dự báo đã đưa ra khi đó, trước khi tự điều chỉnh.
          </p>
        </details>
      )}
    </section>
  );
}

/** The period sold and the period ahead side by side, each column named with its dates. */
function SalesCompareTable({ compare }: { compare: SalesCompare }) {
  return (
    <div className="bd-table-wrap">
      <table className="bd-table fc-compare-table">
        <caption className="sr-only">So sánh số lượng đã bán và dự kiến bán</caption>
        <thead><tr>
          <td />
          {compare.columns.map((column) => (
            <th key={column.key} className={column.key} scope="col">
              <span className="fc-col-head">{column.title}</span>
              <small>({column.period})</small>
            </th>
          ))}
        </tr></thead>
        <tbody>{compare.rows.map((row) => (
          <tr key={row.label}>
            <th scope="row">{row.label}</th>
            {row.values.map((value, index) => <td className={compare.columns[index].key} key={compare.columns[index].key}>{value}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/** F1's two cards: what sold over the last days and what is expected over the next ones. */
function SalesCards({ outlook, unit }: { outlook: SalesOutlook; unit: string }) {
  const { past, next } = outlook;
  if (!past && !next) return null;
  return (
    <div className="fc-pair">
      {past && (
        <article aria-label={`Đã bán trong ${past.days} ngày qua`} className="fc-num-card actual">
          <h5>Đã bán trong {past.days} ngày qua</h5>
          <strong>{num(past.total)} {unit}</strong>
          <span>Trung bình: {num(past.perDay)} {unit}/ngày</span>
        </article>
      )}
      {next && (
        <article aria-label={`Dự kiến bán trong ${next.days} ngày tới`} className="fc-num-card forecast">
          <h5>Dự kiến bán trong {next.days} ngày tới</h5>
          <strong>Khoảng {num(next.total)} {unit}</strong>
          <span>Trung bình: {num(next.perDay)} {unit}/ngày</span>
        </article>
      )}
    </div>
  );
}

/** The expected sales over 7, 14 and 28 days with their range and the usual sales over as many days. */
function PeriodTable({ detail, unit }: { detail: ForecastDetail; unit: string }) {
  const plan = buildDemandPlan(detail);
  if (!plan) return null;
  const usual = plan.rows.some((row) => row.reference !== null);
  return (
    <div className="bd-table-wrap">
      <table className="bd-table fc-period-table">
        <caption className="sr-only">Số lượng bán dự kiến theo từng kỳ</caption>
        <thead><tr><th>Kỳ dự báo</th><th>Dự kiến bán</th><th>Khoảng có thể bán</th>{usual && <th>Mức bán ngày thường</th>}</tr></thead>
        <tbody>{plan.rows.map((row) => (
          <tr key={row.key}>
            <th scope="row">{row.label}<small>{periodText(row.from, row.to)}{row.closedDays > 0 ? ` · gồm ${row.closedDays} ngày nghỉ` : ""}</small></th>
            <td><strong className="fc-forecast-num">{num(detail.forecast.totals[row.key])} {unit}</strong></td>
            <td>{row.low === null || row.high === null ? "Chưa có" : `${num(row.low)}–${num(row.high)} ${unit}`}</td>
            {usual && <td>{row.reference === null ? "Chưa có" : `${num(row.reference)} ${unit}`}</td>}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/** A factor (F2) or a trait (F4): its name, its signed share on the right, and a few points below. */
function EffectCards({ items, label }: { items: Array<{ key: string; title: string; effect: number | null; flat?: boolean; points: string[] }>; label: string }) {
  return (
    <ul aria-label={label} className="fc-effects">
      {items.map((item) => (
        <li className="fc-effect" key={item.key}>
          <div className="fc-effect-head">
            <strong>{item.title}</strong>
            {item.effect !== null
              ? <b className={item.effect >= 0 ? "up" : "down"}>{effectText(item.effect)}</b>
              : item.flat ? <b className="flat">Gần như không đổi</b> : null}
          </div>
          {item.points.length > 0 && <ul>{item.points.map((point) => <Spoken as="li" key={point} text={point} />)}</ul>}
        </li>
      ))}
    </ul>
  );
}

/** The days the shop's own factors moved, as periods with their multiplier. */
function FactorDays({ detail }: { detail: ForecastDetail }) {
  const days = factorDays(detail);
  const runs: Array<{ from: string; to: string; value: number }> = [];
  for (const day of days) {
    const last = runs[runs.length - 1];
    if (last && Math.abs(last.value - day.value) < 0.005) last.to = day.date;
    else runs.push({ from: day.date, to: day.date, value: day.value });
  }
  const moved = runs.filter((run) => Math.abs(run.value - 1) > 0.005);
  if (!moved.length) return null;
  return (
    <>
      <h5>Những ngày được điều chỉnh theo đặc điểm của cửa hàng</h5>
      <ul aria-label="Các ngày được chỉnh theo đặc điểm của cửa hàng" className="fc-factor-days">
        {moved.map((run) => <li key={run.from}><span>{periodText(run.from, run.to)}</span><strong>×{run.value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}</strong></li>)}
      </ul>
    </>
  );
}

function FactorTable({ cards }: { cards: FactorCard[] }) {
  return (
    <div className="bd-table-wrap">
      <table className="bd-table fc-factor-table">
        <caption className="sr-only">Chi tiết từng yếu tố ảnh hưởng đến dự báo</caption>
        <thead><tr><th>Yếu tố</th><th>Mức ảnh hưởng</th><th>Kỳ áp dụng</th><th>Nguồn căn cứ</th></tr></thead>
        <tbody>{cards.map((card) => (
          <tr key={card.key}>
            <th scope="row">{card.title}</th>
            <td>{card.effect === null ? "Chưa xác định" : <b className={`fc-effect-num ${card.effect >= 0 ? "up" : "down"}`}>{effectText(card.effect)}</b>}</td>
            <td>{card.scope ?? "Toàn bộ kỳ dự báo"}</td>
            <td>{card.source}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/** Every method on the same past weeks of this product: the table, a sentence on what it says, and week by week. */
function MethodScores({ detail }: { detail: ForecastDetail }) {
  const details = detail.forecast.details;
  const backtest = details?.backtest;
  const rows = details ? productMethodRows(backtest, details.selectionReason) : null;
  const [open, setOpen] = useState<string | null>(null);
  const base = useId();
  if (!rows || !backtest) return null;
  return (
    <>
      <h5>So sánh các phương pháp trên các tuần gần nhất</h5>
      <p>{productMethodSummary(rows, backtest.count)}</p>
      <div className="bd-table-wrap">
        <table className="bd-table fc-method-table">
          <caption className="sr-only">Sai số của từng phương pháp trên các tuần gần nhất của mặt hàng này</caption>
          <thead><tr><th>Phương pháp</th><th>Tỷ lệ sai số (WAPE)</th><th>Xu hướng sai lệch (Bias)</th></tr></thead>
          <tbody>{rows.map((row) => (
            <Fragment key={row.method}>
              <tr>
                <th scope="row">
                  {row.label}
                  <ExplainButton controls={`${base}-${row.method}`} onToggle={() => setOpen((value) => value === row.method ? null : row.method)} open={open === row.method} title={row.label} />
                  {row.inUse && <small className="fc-in-use">đang dùng</small>}
                </th>
                <td>{percent(row.wape)}{row.best && <small className="fc-best">sai số thấp nhất</small>}</td>
                <td>{leanText(row.bias)}</td>
              </tr>
              {open === row.method && <ExplainRow columns={3} explain={row.explain} id={`${base}-${row.method}`} onClose={() => setOpen(null)} title={row.label} />}
            </Fragment>
          ))}</tbody>
        </table>
      </div>
      <p className="bd-modal-note">
        Mỗi phương pháp chỉ dùng số liệu có trước tuần được chấm để dự báo tổng 7 ngày của tuần đó, rồi so với số lượng bán thực tế; tuần
        có ngày hết hàng không được chấm.
      </p>
    </>
  );
}

/** MAE, WAPE and bias side by side; each one's explanation opens under the three. */
function MetricCards({ cards }: { cards: MetricCard[] }) {
  const [open, setOpen] = useState<MetricCard["key"] | null>(null);
  const id = useId();
  const shown = cards.find((card) => card.key === open);
  return (
    <>
      <div className="fc-metrics">
        {cards.map((card) => (
          <article aria-label={card.title} className="fc-metric" key={card.key}>
            <h5>{card.title}<ExplainButton controls={id} onToggle={() => setOpen((value) => value === card.key ? null : card.key)} open={open === card.key} title={card.title} /></h5>
            <strong>{card.value}</strong><span>{card.note}</span>
          </article>
        ))}
      </div>
      {shown && <ExplainPanel explain={shown.explain} id={id} onClose={() => setOpen(null)} title={shown.title} />}
    </>
  );
}

function TraitTable({ cards }: { cards: TraitCard[] }) {
  return (
    <div className="bd-table-wrap">
      <table className="bd-table fc-trait-table">
        <caption className="sr-only">Chi tiết đặc điểm bán hàng</caption>
        <thead><tr><th>Đặc điểm</th><th>Phạm vi</th><th>Số lần quan sát</th><th>Thay đổi so với ngày thường</th><th>Trạng thái</th></tr></thead>
        <tbody>{cards.map((card) => (
          <tr key={card.key}>
            <th scope="row">{card.title}<small><Spoken as="span" text={card.text} /></small></th>
            <td>{card.scope}</td>
            <td>{card.observations}</td>
            <td>{card.change === null ? "Gần như không đổi" : <b className={`fc-effect-num ${card.change >= 0 ? "up" : "down"}`}>{effectText(card.change)}</b>}</td>
            <td>{card.applied ? "Đang áp dụng trong dự báo" : "Chưa áp dụng trong dự báo này"}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/**
 * The forecast side of an alert, in five blocks with the same layout as the alert tab: the sales forecast (F1), what moves
 * it (F2), how far to trust it (F3), the shop's selling traits (F4) and the technical facts (F5). Each says the main point
 * first; its detail is behind its icon, folded until opened.
 */
export function ForecastTab({ detail, loading, variantId, unit = "cái", product = null }: {
  detail: ForecastDetail | null; loading: boolean; variantId: string; unit?: string;
  /** The product the tab is about, so the check can say which one it was run on. */
  product?: { name: string; sku: string } | null;
}) {
  const history = useLoad<ForecastHistory | null>(() => aiInsightsApi.forecastHistory(variantId).catch(() => null), [variantId]);
  const factors = useLoad<ForecastFactorsResult | null>(() => aiInsightsApi.forecastFactors().catch(() => null), []);
  if (loading) return <p className="bd-modal-note" role="status">Đang tải dự báo…</p>;
  const ready = detail?.status === "OK";
  const correction = detail?.forecast.details?.correction;
  const outlook = salesOutlook(detail, unit);
  const sales = salesDetail(detail, outlook, unit);
  const factorView = forecastFactors(detail);
  // The summary, the cards and the method table read the same re-run weeks; the forecasts that were given are the fallback
  // when there are none, and stay in their own section below.
  const replay = replayMetrics(detail, 2);
  const metrics = replay ?? checkMetrics(detail, history.data);
  const trust = trustView(detail, metrics, !replay && history.loading, unit);
  const traits = shopTraits(factors.data?.factors, variantId, detail);
  const tech = technicalView(detail);
  const allNotes = [...trust.notes, ...trust.more];

  return (
    <div className="sb-stack fc-tab">
      <SummaryBlock
        detail={detail ? (
          <>
            {sales.compare && <SalesCompareTable compare={sales.compare} />}
            <Facts facts={sales.facts} label="Chi tiết dự báo bán hàng" />
            {ready && <><h5>Dự kiến bán theo từng kỳ</h5><PeriodTable detail={detail} unit={unit} /></>}
            {outlook.next && <p className="bd-modal-note">Số lượng dự kiến là nhu cầu nếu có đủ hàng để bán. Khoảng dự báo là ước tính, không bảo đảm số lượng bán thực tế nằm trong khoảng này.</p>}
          </>
        ) : undefined}
        title="Dự báo bán hàng"
      >
        <SalesCards outlook={outlook} unit={unit} />
        {outlook.message && <p className="bd-modal-note">{outlook.message}</p>}
        {outlook.change && <Spoken className={`fc-change ${outlook.change.kind.toLowerCase()}`} text={outlook.change.text} />}
        {outlook.range && <Spoken text={outlook.range.text} />}
        {outlook.closed && <p>{outlook.closed.text}</p>}
        {detail && detail.history.length > 0 && (
          <Suspense fallback={loadingChart}>
            <SalesForecastChart asOf={detail.asOf} closed={detail.closedRanges ?? []} daily={ready ? detail.forecast.dailyRates : null} history={detail.history} today={shopToday()} unit={unit} />
          </Suspense>
        )}
      </SummaryBlock>

      <SummaryBlock
        detail={ready ? (
          <>
            <Facts
              facts={[
                ...(factorView.method ? [{ label: "Phương pháp dự báo", value: factorView.method }] : []),
                ...(factorView.reason ? [{ label: "Lý do lựa chọn", value: factorView.reason }] : []),
              ]}
              label="Phương pháp dự báo"
            />
            {factorView.cards.length > 0 && <FactorTable cards={factorView.cards} />}
            <ForecastExplain closedRanges={detail.closedRanges} forecast={detail.forecast} />
            <FactorDays detail={detail} />
            {factorView.cards.some((card) => card.effect !== null) && (
              <p className="bd-modal-note">Mức ảnh hưởng được ước tính bằng cách bỏ từng yếu tố ra rồi tính lại dự báo; các tỷ lệ không cộng trực tiếp với nhau.</p>
            )}
          </>
        ) : undefined}
        title="Yếu tố ảnh hưởng đến dự báo"
      >
        {factorView.cards.length > 0 && <EffectCards items={factorView.cards.slice(0, 3)} label="Yếu tố ảnh hưởng chính" />}
        {factorView.note && <p>{factorView.note}</p>}
      </SummaryBlock>

      <SummaryBlock
        badge={{ label: trust.label, tone: trust.tone }}
        detail={detail ? (
          <>
            <MetricCards cards={metricCards(metrics, unit)} />
            <Facts facts={checkFacts(metrics, product)} label="Kết quả kiểm chứng dự báo" />
            {allNotes.length > 0 && <>
              <h5>Lưu ý về dự báo</h5>
              <ul className="fc-notes">{allNotes.map((note) => <li key={note}>{note}</li>)}</ul>
            </>}
            {ready && <MethodScores detail={detail} />}
            {replay
              ? <ReplayWeeks past={correction?.past} unit={unit} weeks={replayWeeks(detail)} />
              : <ForecastCheck correction={correction} history={history.data} loading={history.loading} variantId={variantId} withShop={false} />}
            {ready && <LevelCorrection correction={correction} unit={unit} />}
          </>
        ) : undefined}
        title="Độ tin cậy của dự báo"
      >
        {trust.lines.map((line) => <Spoken key={line} text={line} />)}
        {trust.stale && <p className="inventory-stale">{trust.stale}</p>}
        {trust.notes.length > 0 && <ul className="fc-notes">{trust.notes.map((note) => <li key={note}>{note}</li>)}</ul>}
      </SummaryBlock>

      <SummaryBlock
        detail={factors.loading ? undefined : (
          <>
            {traits.cards.length > 0 && <TraitTable cards={traits.cards} />}
            <ForecastFactorsPanel bare correction={correction} data={factors.data ?? null} variantId={variantId} />
          </>
        )}
        title="Đặc điểm bán hàng của cửa hàng"
      >
        {factors.loading ? <p className="bd-modal-note" role="status">Đang tải…</p> : <>
          <Spoken text={traits.intro} />
          {traits.cards.length > 0 && (
            <EffectCards
              items={traits.cards.slice(0, 4).map((card) => ({ key: card.key, title: card.title, effect: card.change, flat: card.change === null, points: [card.source] }))}
              label="Đặc điểm bán hàng đã ghi nhận"
            />
          )}
        </>}
      </SummaryBlock>

      <SummaryBlock
        detail={tech.facts.length ? (
          <>
            <Facts facts={tech.facts} label="Thông tin kỹ thuật" />
            {tech.warnings.length > 0 && <><h5>Lưu ý</h5><ul className="fc-notes">{tech.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></>}
          </>
        ) : undefined}
        title="Thông tin kỹ thuật"
      >
        <Spoken text={tech.line} />
      </SummaryBlock>
    </div>
  );
}
