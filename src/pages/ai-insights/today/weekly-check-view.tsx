import { Fragment, Suspense, lazy, useState } from "react";

import { formatDate } from "./describe-finding";
import { levelCorrectionView } from "./level-correction";
import { decisionCorrection, soldAgainstText, weekBasisLines, weekSpan, type AdjustWeek } from "./adjust-summary";
import { LevelChecks } from "./forecast-tab";
import { GuideLink } from "./guide-link";
import { GuideRow } from "./summary-block";
import { JOINT_TEXT, NO_PROMISE_TEXT, RULE_TEXT, SCOPE_TEXT, type CheckMeasures, type CheckRow, type WeeklyCheck } from "./weekly-check";

const CheckWeeksChart = lazy(() => import("../charts/check-weeks-chart").then((module) => ({ default: module.CheckWeeksChart })));

const num = (value: number | null) => (value === null ? "—" : value.toLocaleString("vi-VN", { maximumFractionDigits: 1 }));

/**
 * Block B of Tab 3. Layer 1 says, in units, whether the adjustments brought the forecast closer to what sold in the weeks
 * compared; the weeks open below it by name, and under them the chart and the measures. Everything starts closed, closing a
 * row closes what opened under it, and the parent remounts it (by key) for another product or forecast.
 */
export function WeeklyCheckView({ check, unit }: { check: WeeklyCheck; unit: string }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="wc">
      {check.kind === "NONE" ? (
        <div className="wc-none">{check.lines.map((line, index) => <p className={index ? "wc-sub" : undefined} key={line}>{line}</p>)}</div>
      ) : (
        <>
          <div className="wc-scope">{check.scope.map((line) => <p key={line}>{line}</p>)}</div>
          <div aria-label="Mức lệch trước và sau điều chỉnh" className="wc-box" role="group">
            {check.kind === "ONE" ? <OneWeek check={check} /> : <ManyWeeks check={check} />}
            <div className="wc-verdict">
              <p className="wc-verdict-text">{check.verdict}</p>
              {check.limits.map((line) => <p className="wc-limit" key={line}>{line}</p>)}
            </div>
          </div>
          {check.rounded && <p className="wc-note">{check.rounded}</p>}
        </>
      )}
      <GuideRow description="Số liệu trước và sau điều chỉnh" onToggle={() => setOpen((value) => !value)} open={open} title="Xem kết quả từng tuần">
        <WeeksDetail check={check} unit={unit} />
      </GuideRow>
    </div>
  );
}

function OneWeek({ check }: { check: WeeklyCheck }) {
  const figures = check.figures!;
  return (
    <dl className="wc-grid three">
      <div><dt>Dự báo gốc</dt><dd>{figures.base}</dd><dd className="wc-gap">{figures.beforeGap}</dd></div>
      <div><dt>Sau điều chỉnh</dt><dd>{figures.served}</dd><dd className="wc-gap">{figures.afterGap}</dd></div>
      <div><dt>Thực bán</dt><dd>{figures.actual}</dd></div>
    </dl>
  );
}

function ManyWeeks({ check }: { check: WeeklyCheck }) {
  const figures = check.figures!;
  return (
    <>
      <p className="wc-box-title">Mức lệch trung bình mỗi tuần</p>
      <dl className="wc-grid two">
        <div><dt>Trước điều chỉnh</dt><dd>{figures.base}</dd></div>
        <div><dt>Sau điều chỉnh</dt><dd>{figures.served}</dd></div>
      </dl>
    </>
  );
}

/** Layer 2: the weeks, newest first, with the rule of the comparison; the chart and the measures open under them. */
function WeeksDetail({ check, unit }: { check: WeeklyCheck; unit: string }) {
  const [open, setOpen] = useState<ReadonlySet<"chart" | "measures">>(new Set());
  const flip = (which: "chart" | "measures") => setOpen((value) => { const next = new Set(value); if (!next.delete(which)) next.add(which); return next; });
  return (
    <div className="wc-detail">
      <p className="wc-text">{SCOPE_TEXT}</p>
      <WeeksTable check={check} unit={unit} />
      <div className="wc-notes">
        {check.table === "FULL" && <p>{RULE_TEXT}</p>}
        {check.table === "NONE" && <p>Các tuần không có điều chỉnh.</p>}
        {check.table === "HELD" && <p>Tổng dự báo trước và sau điều chỉnh của từng tuần bằng nhau.</p>}
        {check.notes.map((line) => <p key={line}>{line}</p>)}
      </div>
      {check.chart && (
        <GuideRow onToggle={() => flip("chart")} open={open.has("chart")} small title="Xem biểu đồ theo tuần">
          <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}>
            <CheckWeeksChart unit={unit} weeks={check.rows.map((row) => ({
              key: row.asOf, label: row.span, base: row.base, served: row.served, actual: row.actual,
              note: row.state === "COMPARED" ? null : `Không tính vào so sánh chính: ${row.result.charAt(0).toLowerCase()}${row.result.slice(1)}`,
            }))} />
          </Suspense>
        </GuideRow>
      )}
      {check.measures && (
        <GuideRow onToggle={() => flip("measures")} open={open.has("measures")} small title="Xem chỉ số đánh giá">
          <Measures measures={check.measures} />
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
  const full = check.table === "FULL";
  const forecasts = full ? 2 : 1;
  const columns = 1 + (withDays ? 1 : 0) + forecasts + 1 + (full ? 1 : 0);
  return (
    <div className="bd-table-wrap td-demand-wrap">
      <table className="bd-table td-demand-table wc-table">
        <caption className="sr-only">Dự báo trước và sau điều chỉnh và số thực bán của từng tuần được kiểm tra, đơn vị {unit}</caption>
        <thead>
          <tr>
            <th rowSpan={2} scope="col">Tuần</th>
            {withDays && <th rowSpan={2} scope="col">Ngày được tính</th>}
            <th className="wc-group" colSpan={forecasts + 1} scope="colgroup">Số lượng ({unit})</th>
            {full && <th rowSpan={2} scope="col">Kết quả so sánh</th>}
          </tr>
          <tr>
            {full ? <><th className="num" scope="col">Dự báo gốc</th><th className="num" scope="col">Sau điều chỉnh</th></>
              : <th className="num" scope="col">{check.table === "HELD" ? "Dự báo (trước và sau)" : "Dự báo"}</th>}
            <th className="num" scope="col">Thực bán</th>
          </tr>
        </thead>
        <tbody>{rows.map((row) => {
          const shown = basis === row.asOf;
          const id = `wc-basis-${row.asOf}`;
          return (
            <Fragment key={row.asOf}>
              <tr className={row.state === "COMPARED" ? "wc-compared" : undefined}>
                <th scope="row">{row.span}{row.mark && <small className="wc-mark">{row.mark}</small>}</th>
                {withDays && <td data-label="Ngày được tính">{row.days === null ? "—" : `${row.days}/7`}</td>}
                <td className="num" data-label="Dự báo gốc">{num(row.base)}</td>
                {full && <td className="num" data-label="Sau điều chỉnh">{num(row.served)}</td>}
                <td className="num" data-label="Thực bán">{num(row.actual)}</td>
                {full && (
                  <td data-label="Kết quả so sánh">
                    <span className="wc-result">{row.result}</span>
                    {row.basis && (
                      <button
                        aria-controls={id} aria-expanded={shown} aria-label={`${shown ? "Thu gọn" : "Xem"} căn cứ điều chỉnh tuần ${row.span}`}
                        className="wc-basis-toggle" onClick={() => setBasis(shown ? null : row.asOf)} type="button"
                      >
                        {shown ? "Thu gọn" : "Xem căn cứ"}
                      </button>
                    )}
                  </td>
                )}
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

/** Layer 3: the measures over the weeks compared, then over every week with the three figures when that is more. */
function Measures({ measures }: { measures: CheckMeasures }) {
  return (
    <div className="wc-measures">
      <table className="wc-mtable">
        <caption>{measures.title}</caption>
        <thead><tr><th scope="col"><span className="sr-only">Chỉ số</span></th><th scope="col">Trước điều chỉnh</th><th scope="col">Sau điều chỉnh</th></tr></thead>
        <tbody>
          <tr><th scope="row">{measures.maeName}</th><td>{measures.before.mae}</td><td>{measures.after.mae}</td></tr>
          <tr><th scope="row">Tỷ lệ sai số (WAPE)</th><td>{measures.before.wape}</td><td>{measures.after.wape}</td></tr>
          <tr><th scope="row">Sai lệch tổng lượng (Bias)</th><td>{measures.before.bias}</td><td>{measures.after.bias}</td></tr>
        </tbody>
      </table>
      <div className="wc-notes">{measures.notes.map((line) => <p key={line}>{line}</p>)}</div>
      {measures.all && (
        <>
          <table className="wc-mtable">
            <caption>{measures.all.title}</caption>
            <thead><tr><th scope="col"><span className="sr-only">Chỉ số</span></th><th scope="col">Trước điều chỉnh</th><th scope="col">Sau điều chỉnh</th></tr></thead>
            <tbody>
              <tr><th scope="row">Mức lệch trung bình mỗi tuần</th><td>{measures.all.before.mae}</td><td>{measures.all.after.mae}</td></tr>
              <tr><th scope="row">Tổng dự báo</th><td>{measures.all.before.total}</td><td>{measures.all.after.total}</td></tr>
            </tbody>
          </table>
          <div className="wc-notes"><p>Tổng thực bán: {measures.all.sold}.</p></div>
        </>
      )}
      <div className="wc-notes">
        <ul className="wc-defs" aria-label="Cách tính các chỉ số">
          <li>Mức lệch của một tuần: chênh lệch giữa dự báo và thực bán, không phân biệt cao hay thấp.</li>
          <li>Mức lệch trung bình (MAE): tổng mức lệch chia cho số tuần.</li>
          <li>Tỷ lệ sai số (WAPE): tổng mức lệch chia cho tổng thực bán.</li>
          <li>Sai lệch tổng lượng (Bias): tổng dự báo trừ tổng thực bán, chia cho tổng thực bán.</li>
          <li>Khi số bán nhỏ, các tỷ lệ có thể rất lớn.</li>
        </ul>
        <p>{JOINT_TEXT}</p>
        <p>{NO_PROMISE_TEXT}</p>
      </div>
    </div>
  );
}

/** Why a checked week was adjusted as it was: its level decision, the four conditions and the earlier weeks it was read from. */
function WeekBasis({ row, unit, withYear }: { row: CheckRow; unit: string; withYear: boolean }) {
  const week = row.week as AdjustWeek;
  const view = levelCorrectionView(decisionCorrection(week.decision) ?? undefined);
  if (!view) return null;
  return (
    <section aria-label={`Căn cứ điều chỉnh tuần ${row.span}`} className="fc-basis">
      <h6>Căn cứ điều chỉnh tuần {row.span}</h6>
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
        <p>Để quyết định có tự điều chỉnh mức bán cho tuần {row.span} hay không, hệ thống sử dụng các tuần đã kết thúc trước ngày {formatDate(row.from)}.</p>
        {view.weeks.length > 0 ? (
          <div className="bd-table-wrap td-demand-wrap">
            <table className="bd-table td-demand-table">
              <caption className="sr-only">Các tuần dùng để quyết định tự điều chỉnh mức bán cho tuần {row.span}</caption>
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
