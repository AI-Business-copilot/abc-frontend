import { Fragment, Suspense, lazy, useState } from "react";

import { aiInsightsApi, type ForecastCorrection, type ForecastDetail, type ForecastHistory } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { useLoad } from "@/pages/purchases/shared";
import { shopToday } from "../hide-utils";
import { formatDate } from "./describe-finding";
import { levelCorrectionView } from "./level-correction";
import { EVENT_NAMES } from "../charts/forecast-explain";
import {
  checkMetrics, effectText, replayMetrics, daySpan, salesOutlook, technicalView, NO_CUTOFF_TEXT, type SalesOutlook, type TechView,
} from "./forecast-summary";
import { basesDescription, rangeDetailText, rangeText, salesBases, salesBlock, waitContextText, type BaseLine, type SalesBases, type SalesBlock, type ShownQty, type WaitContext } from "./sales-overview";
import { adjustWeeks, adjustWeeksLead, calendarSources, dayBreakdowns, dayChange, dayNote, dayTone, type DayBreakdown, decisionCorrection, soldAgainstText, type WeekdayGroup, weekBasisLines, weekChangeText, weekGapText, weekMark, weekSources, weekSpan, weeksCheck, weeksInOneYear, type AdjustWeek, type WeeksCheck } from "./adjust-summary";
import type { CheckWeekBar } from "../charts/check-weeks-chart";
import { GuideLink } from "./guide-link";
import { NO_DAYS_NOTE, qualityBlock } from "./quality-block";
import { ForecastQuality } from "./quality-view";
import { APART, effectWords, factorBlock, LEGACY_NOTE, periodWords, type FactorBlock, type MeasuredRow } from "./factor-block";
import { GuideRow, Spoken, SummaryBlock } from "./summary-block";

const CheckWeeksChart = lazy(() => import("../charts/check-weeks-chart").then((module) => ({ default: module.CheckWeeksChart })));
const SalesForecastChart = lazy(() => import("../charts/sales-forecast-chart").then((module) => ({ default: module.SalesForecastChart })));

const percent = (value: number) => `${Math.round(Math.abs(value) * 100)}%`;
const num = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const loadingChart = <p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>;

/**
 * Each checked week with the forecast before and after the adjustments of that week's time, where each change came from and
 * the weeks the adjustments started or stopped; a week's basis opens under it.
 */
export function AdjustWeeksTable({ weeks, unit }: { weeks: AdjustWeek[]; unit: string }) {
  const [open, setOpen] = useState<string | null>(null);
  const adjusted = weeks.some((week) => week.adjusted);
  const withYear = !weeksInOneYear(weeks);
  // Days not kept for any week: no column of dashes; one kept and the others are dashes.
  const withDays = weeks.some((week) => week.days !== null);
  const columns = (adjusted ? 6 : 4) - (withDays ? 0 : 1);
  // Without any adjusted week the "after" columns would only repeat the forecast: they are left out.
  return (
    <>
      <div className="bd-table-wrap td-demand-wrap">
        <table className="bd-table td-demand-table fc-weeks-table">
          <caption className="sr-only">Số thực bán, dự báo gốc và dự báo sau điều chỉnh của từng tuần được kiểm tra</caption>
          <thead><tr>
            <th>Tuần kiểm tra</th>{withDays && <th>Số ngày</th>}<th>Thực bán</th><th>{adjusted ? "Dự báo gốc" : "Dự báo"}</th>
            {adjusted && <><th>Sau điều chỉnh</th><th>Tổng mức điều chỉnh</th></>}
          </tr></thead>
          <tbody>{weeks.map((week, index) => ({ week, index })).reverse().map(({ week, index }) => {
            const mark = weekMark(weeks, index);
            const sources = weekSources(week);
            const basis = decisionCorrection(week.decision) !== null;
            const shown = open === week.from;
            const basisId = `fc-basis-${week.from}`;
            return (
              <Fragment key={week.from}>
                <tr>
                  <th scope="row">
                    {weekSpan(week.from, week.to, withYear)}
                    {mark && <span className="fc-recent">{mark}</span>}
                  </th>
                  {withDays && <td data-label="Số ngày">{week.days === null ? "—" : `${week.days}/7`}</td>}
                  <td data-label="Thực bán">{num(week.actual)}</td>
                  <td data-label={adjusted ? "Dự báo gốc" : "Dự báo"}><WeekValue actual={week.actual} value={week.base} /></td>
                  {adjusted && <>
                    <td data-label="Sau điều chỉnh"><WeekValue actual={week.actual} value={week.adjusted ? week.served : week.base} /></td>
                    <td data-label="Tổng mức điều chỉnh">
                      <span className="fc-week-cell">
                        {weekChangeText(week)}
                        {sources.map((line) => <small key={line} className="fc-week-sub">{line}</small>)}
                        {basis && (
                          <Button aria-controls={basisId} aria-expanded={shown} className="sb-link fc-basis-toggle" onClick={() => setOpen(shown ? null : week.from)} size="sm" type="button" variant="link">
                            {shown ? "Thu gọn" : "Xem căn cứ"}
                          </Button>
                        )}
                      </span>
                    </td>
                  </>}
                </tr>
                {basis && shown && (
                  <tr className="fc-basis-row" id={basisId}>
                    <td colSpan={columns}><WeekBasis unit={unit} week={week} withYear={withYear} /></td>
                  </tr>
                )}
              </Fragment>
            );
          })}</tbody>
        </table>
      </div>
      {weeks.some((week) => week.days === null) && <p className="bd-modal-note">{NO_DAYS_NOTE}</p>}
      {adjusted && <p className="bd-modal-note">Tổng mức điều chỉnh của mỗi tuần gồm cả tự điều chỉnh mức bán và các yếu tố của cửa hàng, nếu có áp dụng.</p>}
    </>
  );
}

/** Why a checked week was adjusted as it was: its level decision, the four conditions and the earlier weeks it was read from. */
function WeekBasis({ week, unit, withYear }: { week: AdjustWeek; unit: string; withYear: boolean }) {
  const view = levelCorrectionView(decisionCorrection(week.decision) ?? undefined);
  if (!view) return null;
  const span = weekSpan(week.from, week.to, withYear);
  return (
    <section aria-label={`Căn cứ điều chỉnh tuần ${span}`} className="fc-basis">
      <h6>Căn cứ điều chỉnh tuần {span}</h6>
      <div className="fc-basis-part">
        <strong>Tự điều chỉnh mức bán</strong>
        {weekBasisLines(week).map((line) => <p key={line}>{line}</p>)}
      </div>
      <div className="fc-basis-part">
        <strong>Điều kiện để tự điều chỉnh mức bán</strong>
        <LevelChecks checks={view.checks} />
        <p className="bd-modal-note">Các điều kiện được xét lần lượt. Nếu một điều kiện chưa đạt, hệ thống không xét tiếp các điều kiện còn lại.</p>
      </div>
      <div className="fc-basis-part">
        <strong>Các tuần dùng để đối chiếu</strong>
        <p>Để quyết định có tự điều chỉnh mức bán cho tuần {span} hay không, hệ thống sử dụng các tuần đã kết thúc trước ngày {formatDate(week.from)}.</p>
        {view.weeks.length > 0 ? (
          <div className="bd-table-wrap td-demand-wrap">
            <table className="bd-table td-demand-table">
              <caption className="sr-only">Các tuần dùng để quyết định tự điều chỉnh mức bán cho tuần {span}</caption>
              <thead><tr><th>Tuần</th><th>Số ngày được tính</th><th>Dự báo gốc ({unit})</th><th>Thực bán ({unit})</th><th>Số bán so với dự báo gốc</th></tr></thead>
              <tbody>{view.weeks.map((entry) => (
                <tr key={entry.from}>
                  <th scope="row">{weekSpan(entry.from, entry.to, withYear)}</th>
                  <td data-label="Số ngày được tính">{entry.days}/7</td>
                  <td data-label="Dự báo gốc">{num(entry.predicted)}</td>
                  <td data-label="Thực bán">{num(entry.actual)}</td>
                  <td data-label="Số bán so với dự báo gốc">{soldAgainstText(entry.ratio)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="bd-modal-note">Chưa có tuần hợp lệ nào trước tuần này.</p>}
        <p className="bd-modal-note">
          Chỉ tính những ngày không khuyến mãi, không thuộc dịp lễ và còn hàng để bán. Các tuần dùng để đối chiếu có thể nằm ngoài
          khoảng thời gian của bảng kiểm tra, vì hệ thống chỉ sử dụng số liệu có trước tuần đang xét.
        </p>
      </div>
    </section>
  );
}

/** A week's forecast with how it stood against what sold right under it. */
function WeekValue({ value, actual }: { value: number; actual: number | null }) {
  return <span className="fc-week-cell"><span className="fc-week-value">{num(value)}</span><small className="fc-week-sub">{weekGapText(value, actual)}</small></span>;
}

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
/**
 * Tab 3's weekly check: in layer 1 whether the adjustments brought the forecast closer to what sold and on which side of it
 * each stood; the weeks and the chart each open by name, and each week's basis opens from its row.
 */
export function AdjustWeeks({ detail, unit }: { detail: ForecastDetail | null; unit: string }) {
  const [open, setOpen] = useState<ReadonlySet<"weeks" | "chart">>(new Set());
  const weeks = adjustWeeks(detail);
  if (!weeks.length) return null;
  const flip = (which: "weeks" | "chart") => setOpen((value) => { const next = new Set(value); if (!next.delete(which)) next.add(which); return next; });
  const check = weeksCheck(weeks);
  const byModel = weeks.some((week) => week.byModel);
  const partial = weeks.some((week) => !week.adjusted);
  return (
    <>
      <WeeksCheckCard check={check} />
      <GuideRow description="So sánh dự báo gốc, sau điều chỉnh và thực bán" onToggle={() => flip("weeks")} open={open.has("weeks")} title="Xem kết quả của từng tuần">
        <div className="fc-weeks-detail">
          <p className="bd-modal-note">
            Mỗi tuần được dự báo lại chỉ bằng số liệu có trước tuần đó, rồi so với số bán thực tế. Đây là kết quả kiểm tra lại, không phải
            những lần dự báo đã cung cấp cho cửa hàng trước đây.
          </p>
          {adjustWeeksLead(weeks).map((line) => <Spoken key={line} text={line} />)}
          <AdjustWeeksTable unit={unit} weeks={weeks} />
          {check.before !== null && <>
            <p className="bd-modal-note">Tỷ lệ sai số: cộng mức lệch giữa dự báo và thực bán của từng tuần, không phân biệt cao hay thấp, rồi chia cho tổng số thực bán.</p>
            <p className="bd-modal-note">Kết quả trước và sau điều chỉnh phản ánh tác động chung của các điều chỉnh được áp dụng trong từng tuần, không tách riêng hiệu quả của từng loại.</p>
            {partial && <p className="bd-modal-note">Khi so sánh sai số trước và sau điều chỉnh, hệ thống chỉ tính các tuần có tổng dự báo thay đổi từ 1% trở lên.</p>}
          </>}
          {byModel && <p className="bd-modal-note">Điều chỉnh theo thứ trong tuần chỉ phân bổ lại dự báo giữa các ngày, không làm thay đổi tổng của tuần, nên không được tính là thay đổi tổng dự báo.</p>}
          <p className="bd-modal-note">Ngày hết hàng hoặc chưa rõ tồn kho không được tính.</p>
          <GuideLink section="quy-trinh-kiem-chung" small>Tìm hiểu cách kiểm tra lại dự báo</GuideLink>
        </div>
      </GuideRow>
      {weeks.length >= 2 && (
        <GuideRow description="Diễn biến sai lệch qua từng tuần" onToggle={() => flip("chart")} open={open.has("chart")} title="Xem biểu đồ kết quả kiểm tra">
          <WeeksChart unit={unit} weeks={adjustBars(weeks)} />
        </GuideRow>
      )}
    </>
  );
}

/** Layer 1 of the weekly check: the error shares before and after, the verdict, and the side of the sales each stood on. */
function WeeksCheckCard({ check }: { check: WeeksCheck }) {
  if (check.before === null || check.after === null) {
    return <>{check.title && <p><strong>{check.title}</strong></p>}{check.text && <Spoken text={check.text} />}</>;
  }
  return (
    <div aria-label="Sai số trước và sau điều chỉnh" className="fc-overview-totals fc-check-totals" role="group">
      <p className="fc-overview-period">{check.title}</p>
      <div><span>Sai số dự báo gốc</span><strong>{check.before}%</strong></div>
      <div><span>Sai số sau điều chỉnh</span><strong>{check.after}%</strong></div>
      <p className="fc-check-verdict">{check.verdict}</p>
      {check.change && <p className="fc-check-line">{check.change}</p>}
      {check.single && <p className="fc-check-line bd-modal-note">{check.single}</p>}
      {check.side && (
        <div className="fc-check-side">
          <span>So với số bán thực tế</span>
          <dl>
            <div><dt>Dự báo gốc</dt><dd>{check.side.base}</dd></div>
            <div><dt>Sau điều chỉnh</dt><dd>{check.side.served}</dd></div>
          </dl>
        </div>
      )}
    </div>
  );
}

const CHECK_MARKS = { PASS: "Đạt", FAIL: "Chưa đạt", SKIPPED: "Chưa xét" } as const;

/** The four conditions of a level decision in the order they are checked, each with what it needs and what was found. */
function LevelChecks({ checks }: { checks: LevelCorrectionChecks }) {
  return (
    <ol aria-label="Điều kiện tự điều chỉnh" className="fc-level-checks">
      {checks.map((check) => (
        <li key={check.key} className={check.state.toLowerCase()}>
          <span className="fc-check-state">{CHECK_MARKS[check.state]}</span>
          <span>{check.title}<small>{check.need}</small>{check.detail && check.state !== "SKIPPED" && <small>{check.detail}</small>}</span>
        </li>
      ))}
    </ol>
  );
}
type LevelCorrectionChecks = NonNullable<ReturnType<typeof levelCorrectionView>>["checks"];

const levelTimes = (value: number) => `×${value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}`;

/**
 * What today's level decision rests on, opened from layer 1's card: which days are compared, the four conditions in the order
 * they are checked, the correction applied (and whether it was cut to the limits), then the weeks read. Today's own decision,
 * never the basis of a checked week, even when the two read the same.
 */
export function LevelBasis({ correction, unit }: { correction?: ForecastCorrection; unit: string }) {
  const view = levelCorrectionView(correction);
  if (!view || !correction) return null;
  const passed = view.checks.filter((check) => check.state === "PASS").length;
  // The weeks judged on the direction are marked only when that condition was looked at.
  const judged = view.checks[1]?.state !== "SKIPPED";
  const applied = correction.reason === "APPLIED";
  return (
    <>
      <div className="fc-basis-part">
        <strong>Phạm vi đối chiếu</strong>
        <p>Hệ thống chỉ đối chiếu những ngày không khuyến mãi, không thuộc dịp lễ và còn hàng để bán. Các tuần không đủ điều kiện sẽ được bỏ qua.</p>
      </div>
      <div className="fc-basis-part">
        <strong>Điều kiện tự điều chỉnh mức bán <span className="fc-basis-count">Đạt {passed}/{view.checks.length} điều kiện</span></strong>
        <LevelChecks checks={view.checks} />
        <p className="bd-modal-note">Hệ thống kiểm tra các điều kiện lần lượt. Khi một điều kiện chưa đạt, những điều kiện tiếp theo chưa được xét.</p>
      </div>
      {applied && (
        <div className="fc-basis-part">
          <dl className="fc-facts" aria-label="Mức điều chỉnh thực tế">
            <div><dt>Mức điều chỉnh thực tế</dt><dd>{correction.scale > 1 ? "Tăng" : "Giảm"} {percent(correction.scale - 1)} <small>{levelTimes(correction.scale)}</small></dd></div>
          </dl>
          {view.limited && <p className="bd-modal-note">Mức điều chỉnh được giới hạn để tránh thay đổi dự báo quá mạnh.</p>}
        </div>
      )}
      {view.weeks.length > 0 && (
        <details className="fc-fold">
          <summary><span className="fc-fold-text"><strong>Xem các tuần dùng để đối chiếu</strong></span></summary>
          <div className="fc-fold-body">
            <div className="bd-table-wrap td-demand-wrap">
              <table className="bd-table td-demand-table">
                <caption className="sr-only">Các tuần dùng để quyết định tự điều chỉnh mức bán của dự báo hiện tại</caption>
                <thead><tr><th>Tuần đối chiếu</th><th>Số ngày được tính</th><th>Dự báo gốc ({unit})</th><th>Thực bán ({unit})</th><th>So với dự báo gốc</th></tr></thead>
                <tbody>{view.weeks.map((entry) => (
                  <tr className={judged && entry.recent ? "fc-recent-week" : undefined} key={entry.from}>
                    <th scope="row">{weekSpan(entry.from, entry.to, !weeksInOneYear(view.weeks))}</th>
                    <td data-label="Số ngày được tính">{entry.days}/7</td>
                    <td data-label="Dự báo gốc">{num(entry.predicted)}</td>
                    <td data-label="Thực bán">{num(entry.actual)}</td>
                    <td data-label="So với dự báo gốc">{entry.ratio === null ? "—" : soldAgainstText(entry.ratio).split(" — ")[1]}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
            {judged && view.weeks.some((entry) => entry.recent) && <p className="bd-modal-note">Các tuần in đậm là những tuần được xét ở điều kiện “Sai lệch kéo dài về cùng một phía”.</p>}
          </div>
        </details>
      )}
      <GuideLink section="muc-ban" small>Tìm hiểu cách tính mức điều chỉnh</GuideLink>
    </>
  );
}

/** A cell's figure: "Khoảng" and the unit beside the number, smaller than it. */
function CellFigure({ shown }: { shown: ShownQty }) {
  return (
    <p className="fc-period-figure">
      {shown.lead && <span className="fc-period-lead">{shown.lead} </span>}
      <strong>{shown.figure}</strong> <span className="fc-period-unit">{shown.unit}</span>
    </p>
  );
}

/**
 * The opening of the sales forecast: the 7, 14 and 28 days side by side with their ranges, the one sentence on what they
 * mean and the notes that change how they read, then the rows to the exact figures with the bases and to the chart, folded
 * until asked for. Coming from the alert tab's link, the waiting demand it showed is carried over first.
 */
function SalesOverview({ detail, outlook, unit, context }: { detail: ForecastDetail | null; outlook: SalesOutlook; unit: string; context: WaitContext | null }) {
  const [open, setOpen] = useState<Set<"detail" | "chart">>(new Set());
  const block = salesBlock(detail, unit);
  const bases = salesBases(detail, outlook, unit);
  const words = basesDescription(bases);
  const ranged = !!block && block.cells.some((cell) => cell.range !== null);
  const toggle = (row: "detail" | "chart") => setOpen((rows) => {
    const nextRows = new Set(rows);
    if (nextRows.has(row)) nextRows.delete(row); else nextRows.add(row);
    return nextRows;
  });
  return (
    <>
      {context && <Spoken className="fc-context" text={waitContextText(context)} />}
      {block && outlook.stale && <p className="fc-stale-note" role="status"><strong>Dự báo chưa cập nhật.</strong> Nên phân tích lại trước khi quyết định nhập hàng.</p>}
      {block ? (
        <>
          <ul aria-label="Dự kiến bán theo từng kỳ" className="fc-periods">
            {block.cells.map((cell) => (
              <li className="fc-period" key={cell.key}>
                <h5>{cell.label}</h5>
                {cell.shown ? <CellFigure shown={cell.shown} /> : <p className="fc-period-missing">Chưa có dự báo</p>}
                <p className="fc-period-days">{daySpan(cell.from, cell.to)}</p>
                {ranged && cell.shown && (
                  <div className="fc-period-range">
                    <span>Khoảng có thể bán</span>
                    {cell.range ? <strong>{rangeText(cell.range, unit)}</strong> : <em>Chưa có khoảng ước tính</em>}
                  </div>
                )}
              </li>
            ))}
          </ul>
          <div className="fc-sales-notes">
            <p>{block.note}</p>
            {block.approximate && <p>Khoảng dự báo được ước lượng gần đúng.</p>}
            {block.closed && <p>{block.closed.line}</p>}
          </div>
        </>
      ) : outlook.message && <p className="fc-sales-message">{outlook.message}</p>}
      {(block || (detail && detail.history.length > 0)) && (
        <div className="sb-guides">
          {block && (
            <GuideRow description={words.detail} onToggle={() => toggle("detail")} open={open.has("detail")} title="Xem số liệu chi tiết và đối chiếu">
              <SalesDetail bases={bases} basesWords={words.bases} block={block} ranged={ranged} unit={unit} />
            </GuideRow>
          )}
          {detail && detail.history.length > 0 && (
            <GuideRow description="Diễn biến bán hàng và dự báo theo tuần hoặc theo ngày" onToggle={() => toggle("chart")} open={open.has("chart")} title="Xem biểu đồ bán hàng">
              <Suspense fallback={loadingChart}>
                <SalesForecastChart
                  asOf={detail.asOf} closed={detail.closedRanges ?? []} daily={detail.status === "OK" ? detail.forecast.dailyRates : null} history={detail.history}
                  stale={!!detail.stale} stockoutDays={outlook.stockoutDays} today={shopToday()} unit={unit} unknownDays={outlook.unknownDays}
                />
              </Suspense>
            </GuideRow>
          )}
        </div>
      )}
    </>
  );
}

/**
 * The exact figures of each period, then the two rows under them: the bases the 28 days are held against, and what the range
 * is. Each row's own rows close with it, as they live in it.
 */
function SalesDetail({ block, bases, basesWords, ranged, unit }: { block: SalesBlock; bases: SalesBases | null; basesWords: string | null; ranged: boolean; unit: string }) {
  const [open, setOpen] = useState<"bases" | "range" | null>(null);
  const approximate = block.approximate;
  return (
    <>
      <div className="fc-period-wrap">
        <table className="fc-period-table">
          <caption className="sr-only">Số lượng bán dự kiến theo từng kỳ</caption>
          <thead><tr><th scope="col">Kỳ dự báo</th><th scope="col">Dự kiến bán</th><th scope="col">Khoảng có thể bán</th></tr></thead>
          <tbody>{block.cells.map((cell) => (
            <tr key={cell.key}>
              <th scope="row">{cell.days} ngày · {daySpan(cell.from, cell.to)}</th>
              <td>{cell.value === null ? "Chưa có dự báo" : `${num(cell.value)} ${unit}`}</td>
              <td>{cell.range ? rangeDetailText(cell.range, unit) : "Chưa có"}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="fc-sub-note">Các kỳ đều tính từ ngày bắt đầu dự báo.{block.rounded ? " Số ở phần tổng quan được làm tròn để dễ đọc." : ""}</p>
      {block.closed?.list && <p className="fc-sub-note">{block.closed.list}</p>}
      {!bases && <p className="fc-sub-note">Chưa đủ số liệu để đối chiếu.</p>}
      {(bases || ranged) && (
        <div className="sb-guides fc-sub-guides">
          {bases && (
            <GuideRow description={basesWords ?? undefined} onToggle={() => setOpen((row) => row === "bases" ? null : "bases")} open={open === "bases"} small title="Xem các mốc so sánh">
              <BasesView bases={bases} unit={unit} />
            </GuideRow>
          )}
          {ranged && (
            <GuideRow onToggle={() => setOpen((row) => row === "range" ? null : "range")} open={open === "range"} small title="Hiểu về khoảng có thể bán">
              <p>Khoảng dự báo giúp hình dung nhu cầu bán có thể thấp hơn hoặc cao hơn con số dự kiến. Đây là ước tính, không phải số lượng được bảo đảm.</p>
              {approximate
                ? <p>Với cách tính theo mức bán trung bình, khoảng này chỉ là ước lượng gần đúng.</p>
                : <p>Hệ thống hướng tới khoảng 8 trên 10 kỳ tương ứng có số bán thực tế nằm trong khoảng dự báo.</p>}
              <GuideLink section="khoang-du-bao" small>Tìm hiểu về khoảng có thể bán</GuideLink>
            </GuideRow>
          )}
        </div>
      )}
    </>
  );
}

/** The 28 days against each base, a name and its value a line, with how they compare when that can be said. */
function BasesView({ bases, unit }: { bases: SalesBases; unit: string }) {
  const [open, setOpen] = useState(false);
  const line = (base: BaseLine) => (
    <div key={base.label}>
      <dt>{base.label}</dt>
      <dd>{base.value}</dd>
      {base.compare && <dd className="fc-base-compare">{base.compare}</dd>}
      {base.note && <dd className="fc-base-note">{base.note}</dd>}
    </div>
  );
  return (
    <>
      <h5 className="fc-bases-title">{bases.title}</h5>
      <dl aria-label={bases.title} className="fc-base-list">
        <div className="fc-base-expected"><dt>Dự kiến bán</dt><dd>{bases.expected}</dd></div>
        {bases.past && line(bases.past)}
        {bases.usual && line(bases.usual)}
      </dl>
      {bases.usual && (
        <div className="sb-guides fc-sub-guides">
          <GuideRow onToggle={() => setOpen((value) => !value)} open={open} small title="Xem cách xác định mức bán ngày thường">
            <p>Ước tính lượng bán theo thói quen mua hàng vào các ngày thường, dựa trên những ngày còn hàng và không có khuyến mãi.</p>
            {bases.usualShort.length > 0 && (
              <dl aria-label="Mức bán ngày thường theo kỳ" className="fc-base-list compact">
                {bases.usualShort.map((row) => <div key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
              </dl>
            )}
            <p className="fc-sub-note">Mỗi mốc được so riêng với số dự kiến bán 28 ngày. Nếu chênh lệch không quá 10% hoặc không quá 1 {unit}, hệ thống ghi là gần bằng; nếu không, ghi phần trăm chênh lệch so với mốc.</p>
            <GuideLink section="muc-ban-ngay-thuong" small>Tìm hiểu về mức bán ngày thường</GuideLink>
          </GuideRow>
        </div>
      )}
    </>
  );
}

/** A factor (F2) or a trait (F4): its name, its signed share on the right, and a few points below. */
export function EffectCards({ items, label, neutral = false }: {
  items: Array<{ key: string; title: string; effect: number | null; flat?: boolean; points: string[] }>; label: string;
  /** No green or red: the figure describes how sales behaved, not whether that is good. */
  neutral?: boolean;
}) {
  return (
    <ul aria-label={label} className="fc-effects">
      {items.map((item) => (
        <li className="fc-effect" key={item.key}>
          <div className="fc-effect-head">
            <strong>{item.title}</strong>
            {item.effect !== null
              ? <b className={neutral ? "neutral" : item.effect >= 0 ? "up" : "down"}>{effectText(item.effect)}</b>
              : item.flat ? <b className="flat">Gần như không đổi</b> : null}
          </div>
          {item.points.length > 0 && <ul>{item.points.map((point) => <Spoken as="li" key={point} text={point} />)}</ul>}
        </li>
      ))}
    </ul>
  );
}

/**
 * The next 28 days as a calendar, Monday first, each day with what the shop's factors changed it by: the days a weekly pattern
 * repeats on show at a glance, and the days a promotion or an event moves stand out.
 */
export function FactorDays({ detail, unit = "cái" }: { detail: ForecastDetail; unit?: string }) {
  const days = dayBreakdowns(detail, EVENT_NAMES);
  const [picked, setPicked] = useState<string | null>(null);
  const sources = calendarSources(days);
  if (!days.length || !sources) return null;
  const lead = (new Date(`${days[0].date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const chosen = days.find((day) => day.date === picked) ?? null;
  const title = "Lịch điều chỉnh theo yếu tố của cửa hàng";
  return (
    <section aria-label={title} className="fc-day-section">
      <h5>{title} <small className="fc-day-span">{weekSpan(days[0].date, days[days.length - 1].date)}</small></h5>
      <p>{sources.lead}</p>
      <div aria-label="Mức điều chỉnh theo yếu tố của cửa hàng trong 28 ngày tới" className="fc-day-calendar" role="table">
        <div className="fc-day-row" role="row">{["T2", "T3", "T4", "T5", "T6", "T7", "CN"].map((name) => <span className="fc-day-head" key={name} role="columnheader">{name}</span>)}</div>
        {Array.from({ length: Math.ceil((lead + days.length) / 7) }, (_, week) => (
          <div className="fc-day-row" key={week} role="row">
            {Array.from({ length: 7 }, (_, column) => {
              const day = days[week * 7 + column - lead];
              if (!day) return <span className="fc-day empty" key={column} role="cell" />;
              const label = `${day.date.slice(8, 10)}/${day.date.slice(5, 7)}`;
              return (
                <span key={day.date} role="cell">
                  <button aria-label={`${label}: ${dayChange(day.total)}${day.tag ? `, ${day.tag}` : ""}`} aria-pressed={picked === day.date} className={`fc-day ${dayTone(day.total)}`} onClick={() => setPicked(picked === day.date ? null : day.date)} type="button">
                    <time dateTime={day.date}>{label}</time>
                    <strong>{dayChange(day.total)}</strong>
                    {day.tag && <small className="fc-day-tag">{day.tag}</small>}
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>
      <p className="fc-day-legend">
        <span className="fc-day-key up" /> Tăng từ 5% <span className="fc-day-key flat" /> Thay đổi dưới 5% <span className="fc-day-key down" /> Giảm từ 5%
        {sources.marks.length > 0 && <span className="fc-day-marks">{sources.marks.join(" · ")}</span>}
      </p>
      {chosen && <DayDetail day={chosen} unit={unit} />}
      <p className="bd-modal-note">
        Chọn một ngày để xem chi tiết. Mức phần trăm trên lịch chỉ thể hiện Yếu tố của cửa hàng, không bao gồm Tự điều chỉnh mức bán.
        {sources.combined && " Tổng mức điều chỉnh được tính kết hợp, không cộng trực tiếp các tỷ lệ phần trăm."}
      </p>
    </section>
  );
}

const times = (value: number) => `×${value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}`;
const partChange = (value: number) => (Math.round((value - 1) * 100) === 0 ? "0%" : dayChange(value));

/**
 * One day of the calendar, short: the day and the shop's share in the heading, then its factor (one line with its multiplier)
 * or its factors (each with its share and multiplier), the limit when reached, and the day's forecast step by step, ending on
 * the forecast as served, as the system sent it.
 */
function DayDetail({ day, unit }: { day: DayBreakdown; unit: string }) {
  const date = new Date(`${day.date}T00:00:00Z`);
  const name = `${["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"][date.getUTCDay()]}, ${day.date.slice(8, 10)}/${day.date.slice(5, 7)}`;
  const amount = (value: number) => `${value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} ${unit}`;
  const note = dayNote(day);
  const single = day.parts.length === 1 ? day.parts[0] : null;
  const unexplained = day.parts.some((part) => part.key === "other");
  return (
    <section aria-label={`Chi tiết ngày ${name}`} className="fc-day-detail">
      <h6>{name} <strong>{dayChange(day.total)} theo yếu tố cửa hàng</strong></h6>
      {note && <p>{note}</p>}
      {single && <p>{single.label}{single.key !== "weekday" && single.sub ? ` (${single.sub})` : ""} · {times(single.value)}</p>}
      {day.parts.length > 1 && (
        <ul className="fc-day-parts">
          {day.parts.map((part) => (
            <li key={part.key}>
              <span>{part.label}{part.sub && <small>{part.sub}</small>}</span>
              <span>{partChange(part.value)} <small>{times(part.value)}</small></span>
            </li>
          ))}
        </ul>
      )}
      {unexplained && <p className="bd-modal-note">Chưa xác định đầy đủ các yếu tố tạo nên mức điều chỉnh ngày này.</p>}
      {day.limited !== null && <p className="fc-day-limit">{day.total >= 1 ? "Mức tăng được giới hạn ở 100%." : "Mức giảm được giới hạn ở 50%."}</p>}
      {day.base !== null && day.served !== null && (
        <dl aria-label="Dự báo ngày này" className="fc-facts fc-day-steps">
          <div><dt>Dự báo gốc</dt><dd>{amount(day.base)}</dd></div>
          {day.scale !== 1 && <div><dt>Tự điều chỉnh mức bán</dt><dd>{dayChange(day.scale)}</dd></div>}
          <div><dt>Yếu tố của cửa hàng</dt><dd>{dayChange(day.total)}</dd></div>
          <div className="fc-day-final"><dt>Dự báo sau tất cả điều chỉnh</dt><dd>{amount(day.served)}</dd></div>
        </dl>
      )}
    </section>
  );
}

/** The shop's weekday factors, weekdays with the same one together: shown above the calendar, which adds the other factors. */
export function WeekdayTable({ groups }: { groups: WeekdayGroup[] }) {
  if (!groups.length) return null;
  return (
    <section aria-label="Điều chỉnh theo thứ trong tuần" className="fc-weekday">
      <table className="bd-table fc-weekday-table">
        <caption className="sr-only">Hệ số điều chỉnh theo thứ trong tuần</caption>
        <thead><tr><th>Thứ</th><th>Hệ số</th><th>So với dự báo gốc của ngày đó</th></tr></thead>
        <tbody>{groups.map((group) => (
          <tr key={group.label}>
            <th scope="row">{group.label}</th>
            <td>×{group.value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}</td>
            <td className={dayTone(group.value)}>{group.text}</td>
          </tr>
        ))}</tbody>
      </table>
      <p className="bd-modal-note">
        Hệ số lớn hơn 1 làm tăng dự báo, hệ số nhỏ hơn 1 làm giảm dự báo của ngày tương ứng. Các hệ số này chỉ phân bổ lại số bán
        giữa các thứ, tổng dự báo của mỗi tuần không thay đổi. Lịch ở trên còn tính đến các yếu tố khác của cửa hàng, nếu có.
      </p>
    </section>
  );
}

/** A measured share, neutral (a rise or a fall in sales is not good or bad here), with its period under it. */
function MeasuredList({ rows }: { rows: MeasuredRow[] }) {
  return (
    <ul aria-label="Ảnh hưởng do mô hình ước tính" className="fc-measured">
      {rows.map((row) => (
        <li key={row.key}>
          <div className="fc-measured-name">
            <strong>{row.title}</strong>
            {row.context && <span>{row.context}</span>}
          </div>
          <div className="fc-measured-value">
            <b>{effectWords(row.effect)}</b>
            <span>Kỳ đo: {row.days} ngày</span>
          </div>
        </li>
      ))}
    </ul>
  );
}

/** The second layer: every measured share (any size) with its exact period, then the factors without one. */
function FactorBasis({ block }: { block: FactorBlock }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <div className="fc-period-wrap">
        <table className="fc-period-table fc-basis-table">
          <caption className="sr-only">Căn cứ các yếu tố ảnh hưởng đến dự báo</caption>
          <thead><tr><th scope="col">Yếu tố</th><th scope="col">Ảnh hưởng ước tính</th><th scope="col">Kỳ đo</th></tr></thead>
          <tbody>
            {block.measured.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.title}{row.context && <small>{row.context}</small>}</th>
                <td>{effectWords(row.effect)}{!row.significant && row.effect !== 0 && <small>Dưới 3%</small>}</td>
                <td>{periodWords(row)}</td>
              </tr>
            ))}
            {block.unmeasured.map((row) => (
              <tr key={row.key}>
                <th scope="row">{row.title}{row.context && <small>{row.context}</small>}</th>
                <td className="fc-basis-none">{row.state}</td>
                <td className="fc-basis-none">{row.period}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {block.overlap && <p className="fc-sub-note">{block.overlap}</p>}
      {block.legacy && <p className="fc-sub-note">{LEGACY_NOTE}</p>}
      {block.how.length > 0 && (
        <div className="sb-guides fc-sub-guides">
          <GuideRow onToggle={() => setOpen((value) => !value)} open={open} small title="Xem cách ước tính ảnh hưởng">
            {block.how.map((line) => <p key={line}>{line}</p>)}
            <GuideLink section="yeu-to-anh-huong" small>Tìm hiểu về các yếu tố ảnh hưởng</GuideLink>
          </GuideRow>
        </div>
      )}
    </>
  );
}

/**
 * What moves the forecast, only as far as it is measured or applied: the factors the model measured at 3% or more, each with
 * the days it is measured on, then what the adjustments did to the 28 days, then one row to the basis. The 28-day mean says
 * why it is used instead. Nothing here explains the forecast against past sales: that is the first block's.
 */
function FactorOverview({ detail, unit, onShowAdjust }: { detail: ForecastDetail | null; unit: string; onShowAdjust?: () => void }) {
  const [open, setOpen] = useState(false);
  const block = factorBlock(detail, unit);
  const adjust = block.adjust;
  const showModel = block.byModel && (block.significant.length > 0 || block.status.length > 0);
  return (
    <>
      {block.note && <p>{block.note}</p>}
      {block.fallback && (
        <div className="fc-factor-group">
          <p>{block.fallback}</p>
          {block.status.map((line) => <p key={line}>{line}</p>)}
          <GuideLink section="phuong-phap-thay-the" small>Tìm hiểu phương pháp dự báo</GuideLink>
        </div>
      )}
      {showModel && (
        <section aria-label="Ảnh hưởng do mô hình ước tính" className="fc-factor-group">
          <h5>Ảnh hưởng do mô hình ước tính</h5>
          {block.significant.length > 0 && <MeasuredList rows={block.significant} />}
          {block.status.map((line) => <p key={line}>{line}</p>)}
          {block.apart && <p className="fc-factor-aside">{APART}</p>}
          {block.limits.map((limit) => <p className="fc-note" key={limit}>{limit}</p>)}
        </section>
      )}
      {adjust && (
        <section aria-label="Điều chỉnh đã áp dụng" className="fc-factor-group">
          <h5>Điều chỉnh đã áp dụng</h5>
          {adjust.pair ? (
            <div className="fc-adjust-pair">
              <dl>
                <div><dt>Dự báo gốc 28 ngày</dt><dd>{adjust.pair.model}</dd></div>
                <span aria-hidden="true" className="fc-adjust-arrow">→</span>
                <div><dt>Sau điều chỉnh</dt><dd>{adjust.pair.served}</dd></div>
              </dl>
              <p className="fc-adjust-change">{adjust.change}</p>
              {adjust.source && <p className="fc-adjust-source">{adjust.source}</p>}
            </div>
          ) : <p>{adjust.change}</p>}
          {onShowAdjust && <Button className="sb-link" onClick={onShowAdjust} size="sm" type="button" variant="link">Xem phần điều chỉnh →</Button>}
        </section>
      )}
      {block.measured.length > 0 && (
        <div className="sb-guides">
          <GuideRow description="Mức ảnh hưởng, kỳ đo và cách hệ thống ước tính" onToggle={() => setOpen((value) => !value)} open={open} title="Xem căn cứ các yếu tố">
            <FactorBasis block={block} />
          </GuideRow>
        </div>
      )}
    </>
  );
}

/** The run's id, whole and free to wrap, with a button to copy it for a report; says whether the copy worked. */
function RunIdValue({ id }: { id: string }) {
  const [copied, setCopied] = useState<"idle" | "done" | "failed">("idle");
  const copy = () => {
    if (!navigator.clipboard) { setCopied("failed"); return; }
    void navigator.clipboard.writeText(id).then(() => setCopied("done"), () => setCopied("failed"));
  };
  return (
    <dd className="fi-run-id">
      <code>{id}</code>
      <Button className="sb-link" onClick={copy} size="sm" type="button" variant="link">{copied === "done" ? "Đã sao chép" : "Sao chép"}</Button>
      {copied !== "idle" && <small role="status">{copied === "done" ? "Đã sao chép mã lần dự báo." : "Không sao chép được. Hãy chọn và sao chép mã thủ công."}</small>}
    </dd>
  );
}

/**
 * Block 4: up to which day the sales go; how the forecast was made and what to quote for it behind one row. Keyed by the product
 * and the forecast, so another product or forecast starts folded and with "Sao chép", even when it shares the run's id.
 */
export function ForecastInfo({ tech, variantId }: { tech: TechView; variantId: string }) {
  return <ForecastInfoBody key={`${variantId}:${tech.runId ?? ""}:${tech.saved ?? ""}`} tech={tech} />;
}

function ForecastInfoBody({ tech }: { tech: TechView }) {
  const [open, setOpen] = useState(false);
  if (tech.empty) return <p className="fi-cutoff">{tech.empty}</p>;
  const run = !!(tech.saved || tech.runId);
  return (
    <>
      <p className="fi-cutoff">{tech.cutoff ? <>Dữ liệu bán hàng dùng cho dự báo đến hết ngày <strong>{tech.cutoff}</strong>.</> : NO_CUTOFF_TEXT}</p>
      {(tech.facts.length > 0 || run || tech.warnings.length > 0) && (
        <div className="sb-guides">
          <GuideRow description="Phương pháp, dữ liệu và mã tra cứu" onToggle={() => setOpen((value) => !value)} open={open} title="Xem thông tin kỹ thuật">
            <div className="fi-detail">
              {tech.facts.length > 0 && (
                <section aria-label="Phương pháp và dữ liệu" className="fi-group">
                  <h5>Phương pháp và dữ liệu</h5>
                  <dl className="fi-facts">{tech.facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}</dl>
                  {tech.note && <p className="fi-note">{tech.note}</p>}
                </section>
              )}
              {run && (
                <section aria-label="Thông tin lần dự báo" className="fi-group">
                  <h5>Thông tin lần dự báo</h5>
                  <dl className="fi-facts">
                    {tech.saved && <div><dt>Bản ghi dự báo cập nhật lúc</dt><dd>{tech.saved}</dd></div>}
                    {tech.runId && <div><dt>Mã lần dự báo</dt><RunIdValue id={tech.runId} /></div>}
                  </dl>
                </section>
              )}
              {tech.warnings.length > 0 && (
                <section aria-label="Lưu ý kỹ thuật" className="fi-group">
                  <h5>Lưu ý kỹ thuật</h5>
                  <ul className="fi-warnings">{tech.warnings.map((warning) => <li key={warning}>{warning}</li>)}</ul>
                </section>
              )}
            </div>
          </GuideRow>
        </div>
      )}
    </>
  );
}

/**
 * The forecast side of an alert, in four blocks with the same layout as the alert tab: the sales forecast (F1), what moves
 * it (F2), how far to trust it (F3) and the forecast's own facts (F5). What the shop's own history adjusted is the next tab.
 * Each block says the main point first; its detail is behind its icon, folded until opened.
 */
export function ForecastTab({ detail, loading, variantId, unit = "cái", onShowAdjust, waitContext = null }: {
  detail: ForecastDetail | null; loading: boolean; variantId: string; unit?: string;
  /** The waiting demand the alert tab showed, when the owner came from its link and it is read from this forecast. */
  waitContext?: WaitContext | null;
  /** Opens the tab of the shop's own adjustments. */
  onShowAdjust?: () => void;
  /** The product the tab is about, so the check can say which one it was run on. */
  product?: { name: string; sku: string } | null;
}) {
  const history = useLoad<ForecastHistory | null>(() => aiInsightsApi.forecastHistory(variantId).catch(() => null), [variantId]);
  if (loading) return <p className="bd-modal-note" role="status">Đang tải dự báo…</p>;
  const correction = detail?.forecast.details?.correction;
  const outlook = salesOutlook(detail);
  // The verdict, the totals, the measures and the method table read the same re-run weeks; the forecasts that were given are
  // the check only when there are none, and keep their own section.
  const replay = replayMetrics(detail, 2);
  const metrics = replay ?? checkMetrics(detail, history.data);
  const quality = qualityBlock(detail, metrics, !replay && history.loading, unit, !!detail?.stale && !!salesBlock(detail, unit));
  const tech = technicalView(detail);

  return (
    <div className="sb-stack fc-tab">
      <SummaryBlock title="Dự báo bán hàng">
        <SalesOverview context={waitContext} detail={detail} outlook={outlook} unit={unit} />
      </SummaryBlock>

      <SummaryBlock title="Yếu tố ảnh hưởng đến dự báo">
        <FactorOverview detail={detail} onShowAdjust={onShowAdjust} unit={unit} />
      </SummaryBlock>

      <SummaryBlock badge={quality.label ? { label: quality.label, tone: `q-${quality.tone}` } : undefined} className="fq-block" title="Chất lượng dự báo">
        <ForecastQuality block={quality} correction={correction} history={history.data ?? null} historyLoading={history.loading} key={variantId} unit={unit} variantId={variantId} />
      </SummaryBlock>

      <SummaryBlock className="fi-block" title="Thông tin dự báo">
        <ForecastInfo tech={tech} variantId={variantId} />
      </SummaryBlock>
      <GuideLink section="du-bao-ban-hang">Tìm hiểu cách hệ thống dự báo</GuideLink>
    </div>
  );
}
