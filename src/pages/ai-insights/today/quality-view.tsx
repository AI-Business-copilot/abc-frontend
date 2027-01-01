import { Suspense, lazy, useState } from "react";

import { Button } from "@/components/ui/button";
import { GuideLink } from "./guide-link";
import { type QualityBlock } from "./quality-block";
import { GuideRow, Spoken } from "./summary-block";

const ReplayWeeksChart = lazy(() => import("../charts/replay-weeks-chart").then((module) => ({ default: module.ReplayWeeksChart })));

const num = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

type Row = "detail" | "methods";
type Detail = NonNullable<QualityBlock["detail"]>;

/** The weeks checked, newest first: the forecast and what sold over the same scored days, the gap in units; the totals under them. */
function WeeksTable({ detail, unit }: { detail: Detail; unit: string }) {
  return (
    <>
      <p className="fq-unit">Đơn vị: {unit}</p>
      <div className="fq-table-wrap">
        <table className="fq-table fq-weeks">
          <caption className="sr-only">{detail.forecastName} và số thực bán của từng tuần được kiểm tra</caption>
          {detail.withDays
            ? <colgroup><col style={{ width: "22%" }} /><col style={{ width: "15%" }} /><col style={{ width: "16%" }} /><col style={{ width: "16%" }} /><col style={{ width: "31%" }} /></colgroup>
            : <colgroup><col style={{ width: "26%" }} /><col style={{ width: "20%" }} /><col style={{ width: "18%" }} /><col style={{ width: "36%" }} /></colgroup>}
          <thead><tr><th scope="col">Tuần</th>{detail.withDays && <th className="fq-num" scope="col">Ngày được tính</th>}<th className="fq-num" scope="col">Dự báo</th><th className="fq-num" scope="col">Thực bán</th><th scope="col">Chênh lệch</th></tr></thead>
          <tbody>{detail.weeks.map((week) => (
            <tr key={week.key}>
              <th scope="row">{week.span}</th>
              {detail.withDays && <td className="fq-num">{week.days}</td>}
              <td className="fq-num">{num(week.predicted)}{week.raw !== null && <span className="fq-raw">Dự báo gốc: {num(week.raw)}</span>}</td>
              <td className="fq-num">{num(week.actual)}</td>
              <td>{week.gap}</td>
            </tr>
          ))}</tbody>
          {detail.totals && (
            <tfoot><tr><th scope="row">Tổng</th>{detail.withDays && <td />}<td className="fq-num">{num(detail.totals.forecast)}</td><td className="fq-num">{num(detail.totals.actual)}</td><td /></tr></tfoot>
          )}
        </table>
      </div>
      {detail.weekNotes.map((note) => <p className="fq-note" key={note}>{note}</p>)}
    </>
  );
}

/** Layer 2's one row: where the figures come from, the weeks, the measures, how the weeks were checked. Nothing opens under it. */
function CheckDetail({ detail, unit }: { detail: Detail; unit: string }) {
  return (
    <div className="fq-detail">
      <p className="fq-lead">{detail.lead}</p>
      {detail.weeks.length > 0 && <WeeksTable detail={detail} unit={unit} />}
      {detail.measures.length > 0 && (
        <section aria-label="Chỉ số kiểm tra" className="fq-group">
          <h5>Chỉ số kiểm tra</h5>
          <dl className="fq-measures">
            {detail.measures.map((measure) => (
              <div key={measure.key}>
                <dt><strong>{measure.name}</strong><span>{measure.note}</span></dt>
                <dd>{measure.value}</dd>
              </div>
            ))}
          </dl>
          {detail.measureNotes.map((note) => <p className="fq-note" key={note}>{note}</p>)}
        </section>
      )}
      {detail.scopeLines.length > 0 && (
        <section aria-label="Cách kiểm tra" className="fq-group">
          <h5>Cách kiểm tra</h5>
          <ul className="fq-list">{detail.scopeLines.map((line) => <li key={line}>{line}</li>)}</ul>
        </section>
      )}
      {detail.notes.length > 0 && (
        <section aria-label="Lưu ý về kết quả" className="fq-group">
          <h5>Lưu ý về kết quả</h5>
          <ul className="fq-list">{detail.notes.map((note) => <li key={note}>{note}</li>)}</ul>
        </section>
      )}
      <GuideLink section="quy-trinh-kiem-chung" small>Tìm hiểu cách hệ thống kiểm tra dự báo</GuideLink>
    </div>
  );
}

/** The methods scored on the same weeks: the one in use first, then by error; why it is kept, said under the table. */
function Methods({ methods }: { methods: NonNullable<QualityBlock["methods"]> }) {
  return (
    <div className="fq-detail">
      {methods.scope && <p className="fq-scope">{methods.scope}</p>}
      <div className="fq-table-wrap">
        <table className="fq-table fq-methods">
          <caption className="sr-only">Tỷ lệ sai số và sai lệch tổng lượng của từng phương pháp trên các tuần được kiểm tra</caption>
          <colgroup><col style={{ width: "50%" }} /><col style={{ width: "20%" }} /><col style={{ width: "30%" }} /></colgroup>
          <thead><tr><th scope="col">Phương pháp</th><th className="fq-num" scope="col">Tỷ lệ sai số</th><th scope="col">Sai lệch tổng lượng</th></tr></thead>
          <tbody>{methods.rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">
                <span className="fq-method-name">{row.name}</span>
                {row.inUse && <span className="fq-tag">Đang dùng</span>}
                {row.lowest && <span className="fq-tag">Sai số thấp nhất trong kỳ kiểm tra</span>}
              </th>
              <td className="fq-num">{row.wape}</td>
              <td>{row.lean}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {methods.lines.map((line) => <p className="fq-note" key={line}>{line}</p>)}
      <GuideLink section="so-sanh-phuong-phap" small>Tìm hiểu các phương pháp được so sánh</GuideLink>
    </div>
  );
}

/**
 * Block 3, "Chất lượng dự báo" (round 3): what was checked, the sales a week beside the gap a week, the side, the chart of the
 * same weeks at once, what the adjustments did with a link to Tab 3's weekly check; then two rows, the figures and the methods,
 * each one layer deep.
 */
export function ForecastQuality({ block, unit, onShowWeeks }: { block: QualityBlock; unit: string; onShowWeeks?: () => void }) {
  const [open, setOpen] = useState<ReadonlySet<Row>>(new Set());
  const flip = (row: Row) => setOpen((value) => { const next = new Set(value); if (!next.delete(row)) next.add(row); return next; });
  const link = onShowWeeks ? block.adjust?.link ?? null : null;
  return (
    <>
      {block.scope && <p className="fq-scope">{block.scope}</p>}
      {block.lead && <Spoken className="fq-line" text={block.lead} />}
      {block.figures && (
        <div aria-label="Kết quả kiểm tra dự báo" className="fq-totals" role="group">
          <dl>
            <div><dt>Bán trung bình / tuần kiểm tra</dt><dd>{block.figures.sold}</dd></div>
            <div><dt>Dự báo lệch trung bình / tuần kiểm tra</dt><dd>{block.figures.miss}</dd></div>
          </dl>
        </div>
      )}
      {block.lines.length > 0 && <div className="fq-lines">{block.lines.map((line) => <Spoken className="fq-line" key={line} text={line} />)}</div>}
      {block.stale && <p className="fq-line">{block.stale}</p>}
      {block.chart && (
        <div className="fq-chart-part">
          <Suspense fallback={<p className="fq-note" role="status">Đang tải biểu đồ…</p>}>
            <ReplayWeeksChart forecastName={block.chart.forecastName} unit={unit} weeks={block.chart.rows.map((row) => ({ key: row.key, label: row.span, full: row.full, days: row.days, predicted: row.predicted, actual: row.actual }))} />
          </Suspense>
          <p className="fq-chart-note">{block.chart.source}{block.chart.gaps ? " Các tuần được kiểm tra không liên tiếp; biểu đồ chỉ gồm những tuần có kết quả." : ""}</p>
          {block.basis && <p className="fq-basis">{block.basis}</p>}
        </div>
      )}
      {!block.chart && block.basis && <p className="fq-basis">{block.basis}</p>}
      {(block.adjust?.text || link) && (
        <div className="fq-adjust">
          {block.adjust?.text && <p className="fq-line">{block.adjust.text}</p>}
          {link && <Button className="sb-link" onClick={onShowWeeks} size="sm" type="button" variant="link">{link}</Button>}
        </div>
      )}
      {(block.detail || block.methods) && (
        <div className="sb-guides fq-guides">
          {block.detail && (
            <GuideRow onToggle={() => flip("detail")} open={open.has("detail")} title="Xem số liệu kiểm tra chi tiết">
              <CheckDetail detail={block.detail} unit={unit} />
            </GuideRow>
          )}
          {block.methods && (
            <GuideRow onToggle={() => flip("methods")} open={open.has("methods")} title="So sánh các phương pháp dự báo">
              <Methods methods={block.methods} />
            </GuideRow>
          )}
        </div>
      )}
    </>
  );
}
