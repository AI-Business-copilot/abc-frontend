import { Fragment, useId, useState, type KeyboardEvent } from "react";

import { Button } from "@/components/ui/button";

import { soldAgainstText, weekSpan } from "./adjust-summary";
import { GuideLink } from "./guide-link";
import { CHECK_RULE } from "./quality-block";
import { GuideRow, InlineExpandContext } from "./summary-block";
import {
  chartScale, JOINT_TEXT, NO_PROMISE_TEXT, weekBasis, type CheckRow, type MeasureTable, type WeeklyCheck,
} from "./weekly-check";

const num = (value: number | null) => (value === null ? "—" : value.toLocaleString("vi-VN", { maximumFractionDigits: 1 }));
const CHECK_MARKS = { PASS: "Đạt", FAIL: "Chưa đạt", SKIPPED: "Chưa xét" } as const;
/** Below this share of the axis the move from before to after is too short for an arrow: the markers and the words say it. */
const ARROW_MIN = 0.04;

/**
 * Block B of Tab 3: in how many weeks the adjustments brought the forecast closer to what sold, how the mean gap changed, and
 * each week on one shared axis; the exact figures, each week's own basis and the measures behind one row. With nothing to
 * compare, one or two sentences and no row. The parent remounts it (by key) for another product or forecast.
 */
export function WeeklyCheckView({ check, unit, onShowCurrent = null }: {
  check: WeeklyCheck; unit: string;
  /** Block A's current layout of the days, when there is one to see: offered only when every total was held. */
  onShowCurrent?: (() => void) | null;
}) {
  const [open, setOpen] = useState(false);
  if (check.kind === "NONE") {
    return (
      <div className="wc">
        <div className="wc-none">{check.lines.map((line, index) => <p className={index ? "wc-sub" : undefined} key={line}>{line}</p>)}</div>
        {check.held && onShowCurrent && (
          <Button className="sb-link wc-link" onClick={onShowCurrent} size="sm" type="button" variant="link">Xem cách phân bổ dự báo của kỳ hiện tại →</Button>
        )}
      </div>
    );
  }
  const pair = check.pair!;
  return (
    <InlineExpandContext.Provider value>
      <div className="wc">
        <p className="wc-head">{check.head}</p>
        <div className="wc-summary">
          {check.tally.length > 0 && (
            <ul aria-label="Số tuần theo kết quả" className="wc-tally">
              {check.tally.map((item) => (
                <li className={`wc-tile ${item.move.toLowerCase()}`} key={item.move}><strong>{item.weeks} tuần</strong><span>{item.label}</span></li>
              ))}
            </ul>
          )}
          <div aria-label="Mức lệch trước và sau điều chỉnh" className="wc-pair" role="group">
            <p className="wc-pair-label">{pair.label}</p>
            <div className="wc-pair-row">
              <div><span>Trước điều chỉnh</span><strong>{pair.before}</strong></div>
              <span aria-hidden="true" className="wc-arrow">→</span>
              <div><span>Sau điều chỉnh</span><strong>{pair.after}</strong></div>
            </div>
            <p className="wc-verdict">{check.verdict}</p>
            {check.rounded && <p className="wc-note">{check.rounded}</p>}
            {check.limits.map((line) => <p className="wc-note" key={line}>{line}</p>)}
          </div>
        </div>
        {check.allLine && <p className="wc-all">{check.allLine}</p>}
        <WeekGapChart rows={check.rows} unit={unit} />
        <p className="wc-chart-note">{CHECK_RULE.REPLAY}</p>
        {check.detail && (
          <GuideRow onToggle={() => setOpen((value) => !value)} open={open} title={check.detail === "BASIS" ? "Xem số liệu và căn cứ từng tuần" : "Xem số liệu từng tuần"}>
            <WeeksDetail check={check} unit={unit} />
          </GuideRow>
        )}
      </div>
    </InlineExpandContext.Provider>
  );
}

/* ------------------------------------------------------------------ the chart */

/** What a week's row says after its markers: "Sát hơn 0,4 cái", "Tổng không đổi". */
function resultWords(row: CheckRow, unit: string): string {
  if (row.state === "COMPARED" && row.move !== "SAME") return `${row.result} ${unit}`;
  return row.result;
}

/** A week in words, for a screen reader and the tooltip alike. */
function weekWords(row: CheckRow, unit: string): string {
  const figures = row.state === "HELD"
    ? `dự báo trước và sau điều chỉnh ${num(row.base)}, thực bán ${num(row.actual)} ${unit}`
    : `trước điều chỉnh ${num(row.base)}, sau điều chỉnh ${num(row.served)}, thực bán ${num(row.actual)} ${unit}`;
  const gaps = row.gaps ? `; mức lệch ${row.gaps} ${unit}` : row.state === "HELD" ? `; mức lệch ${num(row.before === null ? null : Math.round(row.before * 10) / 10)} ${unit}` : "";
  return `Tuần ${row.fullSpan}: ${figures}${gaps}; ${resultWords(row, unit).toLowerCase()}.`;
}

/**
 * The weeks, oldest first, on one axis from 0: before (open blue), after (solid purple), sold (teal mark). The arrow only shows
 * how the forecast moved; closer or farther is the words at the end of the row, worked out from the two gaps. Each row opens
 * its exact figures on hover, focus or a tap; Esc closes them.
 */
function WeekGapChart({ rows, unit }: { rows: readonly CheckRow[]; unit: string }) {
  const { top, ticks } = chartScale(rows);
  const at = (value: number) => `${(value / top) * 100}%`;
  const [hover, setHover] = useState<string | null>(null);
  const [pinned, setPinned] = useState<string | null>(null);
  const shown = pinned ?? hover;
  const tipBase = useId();
  const held = rows.some((row) => row.state === "HELD");
  const onKey = (event: KeyboardEvent) => {
    if (event.key !== "Escape") return;
    setPinned(null);
    setHover(null);
  };
  return (
    <div aria-label={`Biểu đồ so sánh từng tuần: dự báo trước điều chỉnh, sau điều chỉnh và thực bán, đơn vị ${unit}`} className={`wg${rows.some((row) => row.span.length > 11) ? " long" : ""}`} role="group">
      <div aria-hidden="true" className="wg-legend">
        <span><i className="wg-key before" />Trước điều chỉnh</span>
        <span><i className="wg-key after" />Sau điều chỉnh</span>
        <span><i className="wg-key actual" />Thực bán</span>
        {held && <span><i className="wg-key held" />Dự báo không đổi</span>}
      </div>
      <ol className="wg-rows">
        {rows.map((row) => {
          const key = row.asOf;
          const tip = `${tipBase}-${key}`;
          const missing = row.state === "MISSING";
          const tone = missing ? "missing" : row.state === "COMPARED" ? (row.move ?? "").toLowerCase() : "neutral";
          const moved = row.base !== null && row.served !== null && row.state !== "HELD";
          const arrow = moved && Math.abs(row.served! - row.base!) / top >= ARROW_MIN;
          return (
            <li className={`wg-row ${tone}${row.state === "SMALL" ? " small" : ""}`} key={key}>
              <button
                aria-describedby={shown === key ? tip : undefined} aria-expanded={pinned === key} aria-label={weekWords(row, unit)}
                className="wg-hit" onBlur={() => setHover(null)} onClick={() => setPinned((value) => (value === key ? null : key))}
                onFocus={() => setHover(key)} onKeyDown={onKey} onMouseEnter={() => setHover(key)} onMouseLeave={() => setHover(null)} type="button"
              >
                <span className="wg-week">{row.span}</span>
                <span className="wg-track">
                  <span className="wg-plot">
                    {ticks.map((value) => <i className="wg-grid" key={value} style={{ left: at(value) }} />)}
                    {missing ? <span className="wg-empty">Chưa đủ số liệu so sánh</span> : (
                      <>
                        <i className="wg-actual" style={{ left: at(row.actual!) }} />
                        {arrow && (
                          <i className={`wg-move ${row.served! > row.base! ? "up" : "down"}`} style={{ left: at(Math.min(row.base!, row.served!)), width: at(Math.abs(row.served! - row.base!)) }} />
                        )}
                        {row.state === "HELD" ? <i className="wg-dot held" style={{ left: at(row.base!) }} /> : (
                          <>
                            <i className="wg-dot before" style={{ left: at(row.base!) }} />
                            <i className="wg-dot after" style={{ left: at(row.served!) }} />
                          </>
                        )}
                      </>
                    )}
                  </span>
                </span>
                <span className="wg-result">
                  {missing ? "—" : <strong>{resultWords(row, unit)}</strong>}
                  {row.gaps && <small>Mức lệch {row.gaps}</small>}
                </span>
              </button>
              {shown === key && (
                <div className="wg-tip" id={tip} role="tooltip">
                  <strong>Tuần {row.fullSpan}</strong>
                  <dl>
                    {row.state === "HELD"
                      ? <div><dt>Dự báo trước và sau điều chỉnh</dt><dd>{num(row.base)} {unit}</dd></div>
                      : <><div><dt>Trước điều chỉnh</dt><dd>{num(row.base)} {unit}</dd></div><div><dt>Sau điều chỉnh</dt><dd>{num(row.served)} {unit}</dd></div></>}
                    <div><dt>Thực bán</dt><dd>{num(row.actual)} {unit}</dd></div>
                    {row.gaps && <div><dt>Mức lệch</dt><dd>{row.gaps} {unit}</dd></div>}
                  </dl>
                  <p>{resultWords(row, unit)}</p>
                </div>
              )}
            </li>
          );
        })}
      </ol>
      <div aria-hidden="true" className="wg-axis">
        <span className="wg-week" />
        <span className="wg-track"><span className="wg-plot">{ticks.map((value) => <span key={value} style={{ left: at(value) }}>{num(value)}</span>)}</span></span>
        <span className="wg-result">Đơn vị: {unit}</span>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------------ the deep layer */

/** The exact figures of every week kept, newest first, each week's own basis under it; the measures one row deeper. */
function WeeksDetail({ check, unit }: { check: WeeklyCheck; unit: string }) {
  const [measuresOpen, setMeasuresOpen] = useState(false);
  return (
    <div className="wc-detail">
      <WeeksTable check={check} unit={unit} />
      {check.notes.length > 0 && <div className="wc-notes">{check.notes.map((line) => <p key={line}>{line}</p>)}</div>}
      {check.measures.length > 0 && (
        <GuideRow onToggle={() => setMeasuresOpen((value) => !value)} open={measuresOpen} small title="Xem chỉ số đánh giá">
          <Measures tables={check.measures} />
        </GuideRow>
      )}
      <GuideLink section="quy-trinh-kiem-chung" small>Tìm hiểu cách kiểm tra lại dự báo</GuideLink>
    </div>
  );
}

function WeeksTable({ check, unit }: { check: WeeklyCheck; unit: string }) {
  const [basis, setBasis] = useState<string | null>(null);
  const rows = [...check.rows].reverse();
  const withDays = rows.some((row) => row.days !== null);
  const columns = 5 + (withDays ? 1 : 0);
  return (
    <div className="bd-table-wrap td-demand-wrap">
      <table className="bd-table td-demand-table wc-table">
        <caption className="sr-only">Dự báo trước và sau điều chỉnh và số thực bán của từng tuần được kiểm tra, đơn vị {unit}</caption>
        <thead>
          <tr>
            <th rowSpan={2} scope="col">Tuần</th>
            {withDays && <th rowSpan={2} scope="col">Ngày được tính</th>}
            <th className="wc-group" colSpan={3} scope="colgroup">Số lượng ({unit})</th>
            <th rowSpan={2} scope="col">Kết quả</th>
          </tr>
          <tr>
            <th className="num" scope="col">Trước điều chỉnh</th>
            <th className="num" scope="col">Sau điều chỉnh</th>
            <th className="num" scope="col">Thực bán</th>
          </tr>
        </thead>
        <tbody>{rows.map((row) => {
          const shown = basis === row.asOf;
          const id = `wc-basis-${row.asOf}`;
          return (
            <Fragment key={row.asOf}>
              <tr className={row.state === "COMPARED" ? "wc-compared" : undefined}>
                <th scope="row">
                  {row.span}
                  {row.mark && <small className="wc-mark">{row.mark}</small>}
                  {row.used && <small className="wc-used">{row.used}</small>}
                </th>
                {withDays && <td data-label="Ngày được tính">{row.days === null ? "—" : `${row.days}/7`}</td>}
                <td className="num" data-label="Trước điều chỉnh">{num(row.base)}</td>
                <td className="num" data-label="Sau điều chỉnh">{num(row.served)}</td>
                <td className="num" data-label="Thực bán">{num(row.actual)}</td>
                <td data-label="Kết quả">
                  <span className={`wc-result ${row.state === "COMPARED" ? (row.move ?? "").toLowerCase() : ""}`}>{row.result}</span>
                  {row.gaps && <small className="wc-gaps">Mức lệch {row.gaps}</small>}
                  {row.basis && (
                    <button
                      aria-controls={id} aria-expanded={shown} aria-label={`${shown ? "Thu gọn" : "Xem"} căn cứ điều chỉnh tuần ${row.span}`}
                      className="wc-basis-toggle" onClick={() => setBasis(shown ? null : row.asOf)} type="button"
                    >
                      {shown ? "Thu gọn" : "Xem căn cứ"}
                    </button>
                  )}
                </td>
              </tr>
              {row.basis && shown && (
                <tr className="fc-basis-row" id={id}><td colSpan={columns}><WeekBasis row={row} unit={unit} withYear={check.withYear} /></td></tr>
              )}
            </Fragment>
          );
        })}</tbody>
      </table>
    </div>
  );
}

/** A checked week's own decision, dated: a few sentences, the conditions and the weeks it read one row deeper. */
function WeekBasis({ row, unit, withYear }: { row: CheckRow; unit: string; withYear: boolean }) {
  const [open, setOpen] = useState(false);
  const view = weekBasis(row);
  if (!view) return null;
  return (
    <section aria-label={view.title} className="wc-basis">
      <h6>{view.title}</h6>
      {view.asOf && <p className="wc-basis-date">{view.asOf}</p>}
      {view.lines.map((line) => <p key={line}>{line}</p>)}
      <GuideRow onToggle={() => setOpen((value) => !value)} open={open} small title="Xem các tuần đối chiếu và điều kiện">
        <div className="wc-basis-more">
          <ol aria-label="Điều kiện tự điều chỉnh" className="wc-checks">
            {view.checks.map((check) => (
              <li className={check.state.toLowerCase()} key={check.key}>
                <span className="fc-check-state">{CHECK_MARKS[check.state]}</span>
                <span>{check.title}{check.detail && check.state !== "SKIPPED" ? `: ${check.detail}` : ""}</span>
              </li>
            ))}
          </ol>
          <p className="wc-notes">Các tuần đối chiếu là các tuần đã kết thúc trước tuần {row.span}, khác với các tuần kiểm tra ở bảng trên. Chỉ tính những ngày không khuyến mãi, không thuộc dịp lễ và còn hàng để bán.</p>
          {view.view.weeks.length > 0 ? (
            <div className="bd-table-wrap td-demand-wrap">
              <table className="bd-table td-demand-table wc-table">
                <caption className="sr-only">Các tuần dùng để quyết định tự điều chỉnh mức bán cho tuần {row.span}</caption>
                <thead><tr><th scope="col">Tuần đối chiếu</th><th scope="col">Số ngày được tính</th><th className="num" scope="col">Dự báo gốc ({unit})</th><th className="num" scope="col">Thực bán ({unit})</th><th scope="col">Số bán so với dự báo gốc</th></tr></thead>
                <tbody>{view.view.weeks.map((entry) => (
                  <tr key={entry.from}>
                    <th scope="row">{weekSpan(entry.from, entry.to, withYear)}</th>
                    <td data-label="Số ngày được tính">{entry.days}/7</td>
                    <td className="num" data-label="Dự báo gốc">{num(entry.predicted)}</td>
                    <td className="num" data-label="Thực bán">{num(entry.actual)}</td>
                    <td data-label="Số bán so với dự báo gốc">{soldAgainstText(entry.ratio)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          ) : <p className="wc-notes">Chưa có tuần hợp lệ nào trước tuần này.</p>}
        </div>
      </GuideRow>
    </section>
  );
}

/** The measures on the weeks compared, then on every week with the three figures when that is more; each table named. */
function Measures({ tables }: { tables: readonly MeasureTable[] }) {
  return (
    <div className="wc-measures">
      {tables.map((table) => (
        <Fragment key={table.title}>
          <table className="wc-mtable">
            <caption>{table.title}</caption>
            <thead><tr><th scope="col"><span className="sr-only">Chỉ số</span></th><th scope="col">Trước điều chỉnh</th><th scope="col">Sau điều chỉnh</th></tr></thead>
            <tbody>
              <tr><th scope="row">{table.maeName}</th><td>{table.before.mae}</td><td>{table.after.mae}</td></tr>
              <tr><th scope="row">Tỷ lệ sai số (WAPE)</th><td>{table.before.wape}</td><td>{table.after.wape}</td></tr>
              <tr><th scope="row">Sai lệch tổng lượng (Bias)</th><td>{table.before.bias}</td><td>{table.after.bias}</td></tr>
            </tbody>
          </table>
          <div className="wc-notes">{table.notes.map((line) => <p key={line}>{line}</p>)}</div>
        </Fragment>
      ))}
      <div className="wc-notes">
        <p>Khi số bán nhỏ, các tỷ lệ có thể rất lớn.</p>
        <p>{JOINT_TEXT}</p>
        <p>{NO_PROMISE_TEXT}</p>
      </div>
    </div>
  );
}
