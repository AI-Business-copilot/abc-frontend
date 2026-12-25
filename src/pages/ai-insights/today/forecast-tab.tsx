import { Fragment, Suspense, lazy, useId, useState, type ReactNode } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";

import { aiInsightsApi, type ForecastCorrection, type ForecastDetail, type ForecastHistory } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { useLoad } from "@/pages/purchases/shared";
import { shopToday } from "../hide-utils";
import { ForecastCheck } from "../replenishment/forecast-check-section";
import { formatDate } from "./describe-finding";
import { LEVEL_EXPLANATION, decisionLabel, levelCorrectionView } from "./level-correction";
import { addDays } from "../charts/chart-utils";
import { leanText } from "../replenishment/forecast-methods";
import { buildDemandPlan, periodText } from "./demand-table";
import { adjustmentComment, factorDays, methodChoiceNote, productMethodRows, productMethodSummary, type Explanation, type Fact } from "./forecast-model";
import {
  CHECK_DAYS_EXPLAIN, CHECK_DAYS_NOTE, CHECK_SCOPE_NOTE, checkFacts, checkMetrics, effectText, factorSections, forecastFactors, USUAL_EXPLAIN, USUAL_TERM, metricCards, replayMetrics, replayWeeks, salesDetail, salesOutlook, technicalView, trustView,
  type FactorCard, type MetricCard, type ReplayWeek, type SalesCompare, type SalesOutlook, type TraitCard,
} from "./forecast-summary";
import { adjustWeeks, adjustWeeksLead, splitFactorCards, weekChangeParts, weekChangeText, weekGapText, weekSpan, weeksInOneYear, type AdjustWeek } from "./adjust-summary";
import type { CheckWeekBar } from "../charts/check-weeks-chart";
import { GuideLink } from "./guide-link";
import { ExplainButton, ExplainPanel, ExplainRow, Spoken, SummaryBlock } from "./summary-block";

const CheckWeeksChart = lazy(() => import("../charts/check-weeks-chart").then((module) => ({ default: module.CheckWeeksChart })));
const SalesForecastChart = lazy(() => import("../charts/sales-forecast-chart").then((module) => ({ default: module.SalesForecastChart })));

const percent = (value: number) => `${Math.round(Math.abs(value) * 100)}%`;
const num = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
/** A method's short name for a one-line hint: "Làm mượt mũ (SES)" reads "SES". */
const shortMethod = (label: string) => /\(([^)]+)\)$/.exec(label)?.[1] ?? label;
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

/** Each checked week with the forecast before and after the adjustments of that week's time; the first adjusted week is marked. */
export function AdjustWeeksTable({ weeks, unit }: { weeks: AdjustWeek[]; unit: string }) {
  const first = weeks.find((week) => week.adjusted);
  const withYear = !weeksInOneYear(weeks);
  // Without any adjusted week the "after" columns would only repeat the forecast: they are left out.
  return (
    <>
      <div className="bd-table-wrap td-demand-wrap">
        <table className="bd-table td-demand-table fc-weeks-table">
          <caption className="sr-only">Số thực bán, dự báo gốc và dự báo sau điều chỉnh của từng tuần được kiểm tra</caption>
          <thead><tr>
            <th>Tuần kiểm tra</th><th>Số ngày</th><th>Thực bán</th><th>{first ? "Dự báo gốc" : "Dự báo"}</th>
            {first && <><th>Sau điều chỉnh</th><th>Mức điều chỉnh</th></>}
          </tr></thead>
          <tbody>{[...weeks].reverse().map((week) => {
            const parts = weekChangeParts(week);
            return (
              <tr key={week.from}>
                <th scope="row">
                  {weekSpan(week.from, week.to, withYear)}
                  {week === first && <span className="fc-recent">Bắt đầu có điều chỉnh</span>}
                </th>
                <td data-label="Số ngày">{week.days}/7</td>
                <td data-label="Thực bán">{num(week.actual)}</td>
                <td data-label={first ? "Dự báo gốc" : "Dự báo"}><WeekValue actual={week.actual} value={week.base} /></td>
                {first && <>
                  <td data-label="Sau điều chỉnh"><WeekValue actual={week.actual} value={week.adjusted ? week.served : week.base} /></td>
                  <td data-label="Mức điều chỉnh"><span className="fc-week-cell">{weekChangeText(week)}{parts && <small className="fc-week-sub">{parts}</small>}</span></td>
                </>}
              </tr>
            );
          })}</tbody>
        </table>
      </div>
      <p className="bd-modal-note">{weeksUnitNote(unit)}</p>
    </>
  );
}

/** A week's forecast with how it stood against what sold right under it. */
function WeekValue({ value, actual }: { value: number; actual: number | null }) {
  return <span className="fc-week-cell"><span className="fc-week-value">{num(value)}</span><small className="fc-week-sub">{weekGapText(value, actual)}</small></span>;
}

const weeksUnitNote = (unit: string) => `Đơn vị số lượng: ${unit}. Tỷ lệ phần trăm có thể được tính từ giá trị chưa làm tròn.`;

/** The weeks as bars, oldest first, before their table. */
function WeeksChart({ weeks, unit }: { weeks: CheckWeekBar[]; unit: string }) {
  if (weeks.length < 2) return null;
  return <Suspense fallback={loadingChart}><CheckWeeksChart unit={unit} weeks={weeks} /></Suspense>;
}

function adjustBars(weeks: AdjustWeek[]): CheckWeekBar[] {
  const any = weeks.some((week) => week.adjusted);
  const withYear = !weeksInOneYear(weeks);
  return weeks.map((week) => ({ key: week.from, label: weekSpan(week.from, week.to, withYear), base: week.base, served: any ? (week.adjusted ? week.served : week.base) : null, actual: week.actual }));
}

/** How far the forecast was off week by week and from which week it was adjusted, open in the adjustment tab. */
export function AdjustWeeks({ detail, unit }: { detail: ForecastDetail | null; unit: string }) {
  const weeks = adjustWeeks(detail);
  if (!weeks.length) return null;
  return (
    <>
      {adjustWeeksLead(weeks).map((line) => <Spoken key={line} text={line} />)}
      <WeeksChart unit={unit} weeks={adjustBars(weeks)} />
      <AdjustWeeksTable unit={unit} weeks={weeks} />
      <p className="bd-modal-note">
        Mỗi tuần được dự báo lại chỉ với dữ liệu có trước tuần đó, cả các điều chỉnh cũng chỉ học từ những tuần đã qua khi đó, rồi so
        với số bán thực tế. Ngày hết hàng hoặc chưa rõ tồn kho không được tính.
      </p>
    </>
  );
}

/** The weeks the cards above were scored on, each forecast re-made with only what was known before that week. */
function ReplayWeeks({ weeks, unit, past, adjust, onShowAdjust }: { weeks: ReplayWeek[]; unit: string; past?: ForecastCorrection["past"]; adjust: AdjustWeek[]; onShowAdjust?: () => void }) {
  if (!weeks.length) return null;
  const both = adjust.length > 0;
  const withYear = !weeksInOneYear(weeks);
  const replayBars = (list: ReplayWeek[]): CheckWeekBar[] => list.map((week) => ({ key: week.from, label: weekSpan(week.from, week.to, withYear), base: week.predicted, served: null, actual: week.actual }));
  const decisionOf = (from: string) => past?.find((entry) => addDays(entry.asOf, 1) === from);
  return (
    <section aria-label="Kết quả kiểm tra từng tuần" className="td-detail-section">
      <WeeksChart unit={unit} weeks={both ? adjustBars(adjust) : replayBars(weeks)} />
      {both ? <AdjustWeeksTable unit={unit} weeks={adjust} /> : <>
        <div className="bd-table-wrap td-demand-wrap">
          <table className="bd-table td-demand-table fc-weeks-table">
            <caption className="sr-only">Số thực bán và dự báo trên các ngày được tính của từng tuần được kiểm tra</caption>
            <thead><tr>
              <th>Tuần kiểm tra</th><th>Số ngày</th><th>Thực bán</th><th>Dự báo</th>
              {past && <th>Tự điều chỉnh mức bán</th>}
            </tr></thead>
            <tbody>{[...weeks].reverse().map((week) => {
              const decision = decisionOf(week.from);
              return (
                <tr key={week.from}>
                  <th scope="row">{weekSpan(week.from, week.to, withYear)}</th>
                  <td data-label="Số ngày">{week.days}/7</td>
                  <td data-label="Thực bán">{num(week.actual)}</td>
                  <td data-label="Dự báo"><WeekValue actual={week.actual} value={week.predicted} /></td>
                  {past && <td data-label="Tự điều chỉnh mức bán">{decision ? decisionLabel(decision.scale, decision.reason) : "—"}</td>}
                </tr>
              );
            })}</tbody>
          </table>
        </div>
        <p className="bd-modal-note">{weeksUnitNote(unit)}</p>
      </>}
      <p className="bd-modal-note">
        Hệ thống dự báo lại từng tuần bằng dữ liệu có trước tuần đó, sau đó so với số bán thực tế. Đây là kết quả kiểm tra lại, không phải
        những lần dự báo đã cung cấp cho cửa hàng trước đây.
      </p>
      {/* The weeks show what the adjustments did: the way on is to the adjustments themselves. */}
      {onShowAdjust && <Button className="sb-link" onClick={onShowAdjust} size="sm" type="button" variant="link">Xem phần điều chỉnh →</Button>}
      {past && !both && (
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
export function LevelCorrection({ correction, unit }: { correction?: ForecastCorrection; unit: string }) {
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

/**
 * F1's comparison sentence; the first time it names the usual level, a "?" right after the words opens what that level is,
 * since a first-time reader meets it here before the facts below explain it.
 */
function ChangeLine({ text, className }: { text: string; className: string }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  const at = text.indexOf(USUAL_TERM);
  if (at < 0) return <Spoken className={className} text={text} />;
  const cut = at + USUAL_TERM.length;
  return (
    <>
      <p className={className}>
        <Spoken as="span" text={text.slice(0, cut)} />
        <ExplainButton controls={id} onToggle={() => setOpen((value) => !value)} open={open} title="Mức bán ngày thường" />
        <Spoken as="span" text={text.slice(cut)} />
      </p>
      {open && <ExplainPanel explain={USUAL_EXPLAIN} id={id} onClose={() => setOpen(false)} title="Mức bán ngày thường" />}
    </>
  );
}

/** The expected sales over 7, 14 and 28 days with their range and the usual sales over as many days. */
function PeriodTable({ detail, unit }: { detail: ForecastDetail; unit: string }) {
  const plan = buildDemandPlan(detail);
  if (!plan) return null;
  const usual = plan.rows.some((row) => row.reference !== null);
  // The usual level unrounded, with one decimal as in the sentence and the facts above (10,9, not 11).
  const reference = detail.forecast.details?.reference?.totals;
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
            {usual && <td>{row.reference === null ? "Chưa có" : `${num(reference?.[row.key] ?? row.reference)} ${unit}`}</td>}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/** A factor (F2) or a trait (F4): its name, its signed share on the right, and a few points below. */
export function EffectCards({ items, label }: { items: Array<{ key: string; title: string; effect: number | null; flat?: boolean; points: string[] }>; label: string }) {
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
export function FactorDays({ detail }: { detail: ForecastDetail }) {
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
  const comment = adjustmentComment(rows);
  const choice = methodChoiceNote(rows, backtest.count, details!.selectionReason === "MODEL", replayMetrics(detail, 2)?.soldPerWeek ?? null);
  return (
    <>
      <p>{productMethodSummary(rows, backtest.count)}</p>
      {choice && <section aria-label={choice.title} className="fc-method-choice"><h5>{choice.title}</h5><p>{choice.text}</p></section>}
      <div className="bd-table-wrap">
        <table className="bd-table fc-method-table">
          <caption className="sr-only">Sai số của từng phương pháp trên các tuần gần nhất của mặt hàng này</caption>
          <thead><tr><th>Phương pháp</th><th>Tỷ lệ sai số (WAPE)</th><th>Xu hướng sai lệch (Bias)</th></tr></thead>
          <tbody>{rows.map((row) => (
            <Fragment key={row.method}>
              <tr>
                <th scope="row">
                  {row.label}
                  {row.sub && <small className="fc-method-sub">{row.sub}</small>}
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
      {comment && <p><strong>Nhận xét:</strong> {comment} Kết quả chỉ phản ánh các tuần đã kiểm tra, không bảo đảm phương pháp có sai số thấp nhất sẽ luôn dự báo tốt hơn trong tương lai.</p>}
      <p className="bd-modal-note">
        Các phương pháp được kiểm tra trên cùng những tuần và cùng dữ liệu bán hàng. Khi dự báo lại một tuần, mỗi phương pháp chỉ được sử
        dụng những thông tin đã có trước tuần đó.
      </p>
    </>
  );
}

/** A part of F3's second layer folded under its name and what it holds, so the block opens on short lines only. */
function Fold({ title, hint, children }: { title: string; hint: string | null; children: ReactNode }) {
  return (
    <details className="fc-fold">
      <summary>
        <span className="fc-fold-text"><strong>{title}</strong>{hint && <small>{hint}</small>}</span>
        <ChevronDown aria-hidden="true" className="fc-fold-icon" size={18} />
      </summary>
      <div className="fc-fold-body">{children}</div>
    </details>
  );
}

/** A note that matters to how the figures read: in bold, with what it rests on behind its question icon. */
function KeyNote({ text, title, explain }: { text: string; title: string; explain: Explanation }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <>
      <p className="fc-key-note"><strong>{text}</strong><ExplainButton controls={id} onToggle={() => setOpen((value) => !value)} open={open} title={title} /></p>
      {open && <ExplainPanel explain={explain} id={id} onClose={() => setOpen(false)} title={title} />}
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
          <article aria-label={card.term} className="fc-metric" key={card.key}>
            <h5>{card.term}<ExplainButton controls={id} onToggle={() => setOpen((value) => value === card.key ? null : card.key)} open={open === card.key} title={card.term} /></h5>
            <strong>{card.value}</strong><span>{card.note}</span>
          </article>
        ))}
      </div>
      {shown && <ExplainPanel explain={shown.explain} id={id} onClose={() => setOpen(null)} title={shown.term} />}
    </>
  );
}

export function TraitTable({ cards }: { cards: TraitCard[] }) {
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
 * The forecast side of an alert, in four blocks with the same layout as the alert tab: the sales forecast (F1), what moves
 * it (F2), how far to trust it (F3) and the technical facts (F5). What the shop's own history adjusted is the next tab.
 * Each block says the main point first; its detail is behind its icon, folded until opened.
 */
export function ForecastTab({ detail, loading, variantId, unit = "cái", product = null, onShowAdjust }: {
  detail: ForecastDetail | null; loading: boolean; variantId: string; unit?: string;
  /** Opens the tab of the shop's own adjustments. */
  onShowAdjust?: () => void;
  /** The product the tab is about, so the check can say which one it was run on. */
  product?: { name: string; sku: string } | null;
}) {
  const history = useLoad<ForecastHistory | null>(() => aiInsightsApi.forecastHistory(variantId).catch(() => null), [variantId]);
  if (loading) return <p className="bd-modal-note" role="status">Đang tải dự báo…</p>;
  const ready = detail?.status === "OK";
  const correction = detail?.forecast.details?.correction;
  const outlook = salesOutlook(detail, unit);
  const sales = salesDetail(detail, outlook, unit);
  const factorView = forecastFactors(detail);
  const split = splitFactorCards(factorView.cards);
  const sections = factorSections(detail, unit, { planFactors: split.model.length > 0, shopLine: split.shopLine });
  // The summary, the cards and the method table read the same re-run weeks; the forecasts that were given are the fallback
  // when there are none, and stay in their own section below.
  const replay = replayMetrics(detail, 2);
  const metrics = replay ?? checkMetrics(detail, history.data);
  const trust = trustView(detail, metrics, !replay && history.loading, unit);
  const tech = technicalView(detail);
  const allNotes = [...trust.notes, ...trust.more];
  const methodRows = ready && detail.forecast.details ? productMethodRows(detail.forecast.details.backtest, detail.forecast.details.selectionReason) : null;
  const bestMethod = methodRows?.find((row) => row.best) ?? null;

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
        {outlook.change && <ChangeLine className={`fc-change ${outlook.change.kind.toLowerCase()}`} text={outlook.change.text} />}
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
            {factorView.method && <Facts facts={[{ label: "Phương pháp dự báo", value: factorView.method }]} label="Phương pháp dự báo" />}
            {factorView.reason && <p>{factorView.reason}</p>}
            <GuideLink section="mo-hinh" small>Tìm hiểu phương pháp dự báo</GuideLink>
            {split.model.length > 0 && <FactorTable cards={split.model} />}
            {split.model.some((card) => card.effect !== null) && (
              <p className="bd-modal-note">Mức ảnh hưởng được ước tính bằng cách bỏ từng yếu tố ra rồi tính lại dự báo; các tỷ lệ không cộng trực tiếp với nhau.</p>
            )}
          </>
        ) : undefined}
        title="Yếu tố ảnh hưởng đến dự báo"
      >
        {split.model.length > 0 && <EffectCards items={split.model.slice(0, 3)} label="Yếu tố ảnh hưởng chính" />}
        {factorView.note && <p>{factorView.note}</p>}
        {sections.map((section) => (
          <section aria-label={section.title} className="fc-factor-section" key={section.key}>
            <h5>{section.title}</h5>
            <Spoken text={section.text} />
            {section.key === "adjust" && onShowAdjust && <Button className="sb-link" onClick={onShowAdjust} size="sm" type="button" variant="link">Xem phần điều chỉnh →</Button>}
          </section>
        ))}
      </SummaryBlock>

      <SummaryBlock
        badge={{ label: trust.label, tone: trust.tone }}
        title="Chất lượng dự báo"
      >
        {trust.period && <p className="fc-check-period">{trust.period}</p>}
        {metrics && (metrics.wape !== null || metrics.mae !== null) && <MetricCards cards={metricCards(metrics, unit)} />}
        {trust.lines.length > 0 && <Spoken text={trust.lines[0]} />}
        {trust.lines.length > 1 && <div className="fc-check-note">{trust.lines.slice(1).map((line) => <Spoken key={line} text={line} />)}</div>}
        {trust.stale && <p className="inventory-stale">{trust.stale}</p>}
        {trust.notes.length > 0 && <ul className="fc-notes">{trust.notes.map((note) => <li key={note}>{note}</li>)}</ul>}
        {detail && <div className="fc-folds">
          <Fold hint="Phạm vi, thời gian và cách kiểm tra" title="Thông tin kiểm tra dự báo">
            <Facts facts={checkFacts(metrics, product)} label="Thông tin kiểm tra dự báo" />
            {metrics && <><KeyNote explain={CHECK_DAYS_EXPLAIN} text={CHECK_DAYS_NOTE} title="Ngày đủ điều kiện" /><p className="bd-modal-note">{CHECK_SCOPE_NOTE}</p></>}
            {allNotes.length > 0 && <>
              <h5>Lưu ý về dự báo</h5>
              <ul className="fc-notes">{allNotes.map((note) => <li key={note}>{note}</li>)}</ul>
            </>}
          </Fold>
          {ready && methodRows && (
            <Fold hint={bestMethod ? `Phương pháp có sai số thấp nhất: ${shortMethod(bestMethod.label)} (${percent(bestMethod.wape)})` : null} title="So sánh các phương pháp dự báo">
              <MethodScores detail={detail} />
            </Fold>
          )}
          <Fold hint="So sánh dự báo gốc, sau điều chỉnh và thực bán" title="Kết quả kiểm tra từng tuần">
            {replay
              ? <ReplayWeeks adjust={adjustWeeks(detail)} onShowAdjust={onShowAdjust} past={correction?.past} unit={unit} weeks={replayWeeks(detail)} />
              : <ForecastCheck correction={correction} history={history.data} loading={history.loading} heading={false} variantId={variantId} withShop={false} />}
          </Fold>
          <div className="fc-quality-guide"><GuideLink section="kiem-chung" small>Tìm hiểu cách hệ thống kiểm tra dự báo</GuideLink><ChevronRight aria-hidden="true" size={16} /></div>
        </div>}
      </SummaryBlock>

      <SummaryBlock
        detail={tech.facts.length ? (
          <>
            <Facts facts={tech.facts} label="Thông tin kỹ thuật" />
            {tech.note && <p className="bd-modal-note">{tech.note}</p>}
            {tech.warnings.length > 0 && <><h5>Lưu ý</h5><ul className="fc-notes">{tech.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul></>}
          </>
        ) : undefined}
        title="Thông tin kỹ thuật"
      >
        <Spoken text={tech.line} />
      </SummaryBlock>
      <GuideLink section="du-bao">Tìm hiểu cách hệ thống dự báo</GuideLink>
    </div>
  );
}
