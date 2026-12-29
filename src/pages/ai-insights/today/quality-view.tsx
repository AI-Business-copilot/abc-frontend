import { Suspense, lazy, useState } from "react";

import type { ForecastCorrection, ForecastHistory } from "@/api/ai-insights";
import { ForecastCheck } from "../replenishment/forecast-check-section";
import { checkWeeks } from "../replenishment/forecast-check";
import { GuideLink } from "./guide-link";
import { REPLAY_LEAD, type QualityBlock } from "./quality-block";
import { GuideRow, Spoken } from "./summary-block";

const ReplayWeeksChart = lazy(() => import("../charts/replay-weeks-chart").then((module) => ({ default: module.ReplayWeeksChart })));

const num = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

type Row = "weeks" | "chart" | "measures" | "methods" | "choice";
/** Each row's parent: closing a row closes what opened under it. */
const PARENT: Partial<Record<Row, Row>> = { chart: "weeks", measures: "weeks", choice: "methods" };

/** The re-run weeks, newest first: the forecast re-made for each and what sold, over the same scored days, and the gap in units. */
function WeeksTable({ block, unit }: { block: QualityBlock; unit: string }) {
  return (
    <>
      <p className="fq-unit">Đơn vị: {unit}</p>
      <div className="fq-table-wrap">
        <table className="fq-table fq-weeks">
          <caption className="sr-only">Dự báo kiểm tra lại và số thực bán của từng tuần được kiểm tra</caption>
          {block.withDays
            ? <colgroup><col style={{ width: "22%" }} /><col style={{ width: "15%" }} /><col style={{ width: "16%" }} /><col style={{ width: "16%" }} /><col style={{ width: "31%" }} /></colgroup>
            : <colgroup><col style={{ width: "26%" }} /><col style={{ width: "20%" }} /><col style={{ width: "18%" }} /><col style={{ width: "36%" }} /></colgroup>}
          <thead><tr><th scope="col">Tuần kiểm tra</th>{block.withDays && <th className="fq-num" scope="col">Ngày được tính</th>}<th className="fq-num" scope="col">Dự báo kiểm tra lại</th><th className="fq-num" scope="col">Thực bán</th><th scope="col">Chênh lệch</th></tr></thead>
          <tbody>{block.weeks.map((week) => (
            <tr key={week.key}>
              <th scope="row">{week.span}</th>
              {block.withDays && <td className="fq-num">{week.days}</td>}
              <td className="fq-num">{num(week.predicted)}</td>
              <td className="fq-num">{num(week.actual)}</td>
              <td>{week.gap}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {block.weekNotes.map((note) => <p className="fq-note" key={note}>{note}</p>)}
    </>
  );
}

/** MAE, WAPE and the lean of the totals, one row each, then the scope and what else holds the result back. */
function Measures({ block }: { block: QualityBlock }) {
  return (
    <div className="fq-deep">
      {block.measures.length > 0 && (
        <section aria-label="Chỉ số kiểm tra" className="fq-group">
          <dl className="fq-measures">
            {block.measures.map((measure) => (
              <div key={measure.key}>
                <dt><strong>{measure.name}</strong><span>{measure.note}</span></dt>
                <dd>{measure.value}</dd>
              </div>
            ))}
          </dl>
          {block.measureNotes.map((note) => <p className="fq-note" key={note}>{note}</p>)}
        </section>
      )}
      {block.scopeLines.length > 0 && (
        <section aria-label="Phạm vi kiểm tra" className="fq-group">
          <h5>Phạm vi kiểm tra</h5>
          <ul className="fq-list">{block.scopeLines.map((line) => <li key={line}>{line}</li>)}</ul>
        </section>
      )}
      {block.notes.length > 0 && (
        <section aria-label="Lưu ý về kết quả" className="fq-group">
          <h5>Lưu ý về kết quả</h5>
          <ul className="fq-list">{block.notes.map((note) => <li key={note}>{note}</li>)}</ul>
        </section>
      )}
      <GuideLink section="quy-trinh-kiem-chung" small>Tìm hiểu cách hệ thống kiểm tra dự báo</GuideLink>
    </div>
  );
}

/** The methods scored on the same weeks: name, error share and lean of the totals, lowest first. */
function Methods({ methods, open, onToggle }: { methods: NonNullable<QualityBlock["methods"]>; open: boolean; onToggle: () => void }) {
  return (
    <div className="fq-detail">
      {methods.scope && <p className="fq-scope">{methods.scope}</p>}
      <div className="fq-table-wrap">
        <table className="fq-table fq-methods">
          <caption className="sr-only">Tỷ lệ sai số và sai lệch tổng lượng của từng phương pháp trên các tuần được kiểm tra</caption>
          <colgroup><col style={{ width: "47%" }} /><col style={{ width: "23%" }} /><col style={{ width: "30%" }} /></colgroup>
          <thead><tr><th scope="col">Phương pháp</th><th className="fq-num" scope="col">Tỷ lệ sai số</th><th scope="col">Sai lệch tổng lượng</th></tr></thead>
          <tbody>{methods.rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">
                <span className="fq-method-name">{row.name}</span>
                {row.inUse && <span className="fq-tag">Đang dùng</span>}
                {row.lowest && <span className="fq-tag">Thấp nhất trong kỳ</span>}
              </th>
              <td className="fq-num">{row.wape}</td>
              <td>{row.lean}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      {methods.lines.map((line) => <p className="fq-note" key={line}>{line}</p>)}
      <p className="fq-note">{methods.caution}</p>
      {methods.choice && (
        <GuideRow onToggle={onToggle} open={open} small title="Xem căn cứ lựa chọn phương pháp">
          <div className="fq-deep">
            <p>{methods.choice}</p>
            <GuideLink section="so-sanh-phuong-phap" small>Tìm hiểu các phương pháp được so sánh</GuideLink>
          </div>
        </GuideRow>
      )}
      {!methods.choice && <GuideLink section="so-sanh-phuong-phap" small>Tìm hiểu các phương pháp được so sánh</GuideLink>}
    </div>
  );
}

/**
 * Block 3, "Chất lượng dự báo": what was checked, the forecast and the sales of the weeks checked with the official MAE, one main
 * line; then two rows, the weeks (with the chart and the measures under them) and the methods. Each opens on its own.
 */
export function ForecastQuality({ block, unit, correction, history, historyLoading, variantId }: {
  block: QualityBlock; unit: string; correction?: ForecastCorrection; history: ForecastHistory | null; historyLoading: boolean; variantId: string;
}) {
  const [open, setOpen] = useState<ReadonlySet<Row>>(new Set());
  const flip = (row: Row) => setOpen((value) => {
    const next = new Set(value);
    if (next.delete(row)) for (const [child, parent] of Object.entries(PARENT)) { if (parent === row) next.delete(child as Row); }
    else next.add(row);
    return next;
  });
  const hasWeeks = block.weeks.length > 0;
  const publishedRows = block.published && checkWeeks(history).length > 0;
  const measuresOnly = !hasWeeks && !block.published && block.measures.length > 0;
  return (
    <>
      {block.scope && <p className="fq-scope">{block.scope}</p>}
      {block.lead && <Spoken className="fq-line" text={block.lead} />}
      {block.totals && (
        <div aria-label="Kết quả kiểm tra dự báo" className="fq-totals" role="group">
          <dl>
            <div><dt>Tổng dự báo khi kiểm tra</dt><dd>{block.totals.forecast}</dd></div>
            <div><dt>Tổng thực bán</dt><dd>{block.totals.actual}</dd></div>
          </dl>
          {block.mae && <Spoken className="fq-mae" text={block.mae} />}
        </div>
      )}
      {!block.totals && block.mae && <Spoken className="fq-line" text={block.mae} />}
      {block.lines.length > 0 && <div className="fq-lines">{block.lines.map((line) => <Spoken className="fq-line" key={line} text={line} />)}</div>}
      {block.stale && <p className="fq-line">{block.stale}</p>}
      {(hasWeeks || publishedRows || measuresOnly || block.methods) && (
        <div className="sb-guides fq-guides">
          {hasWeeks && (
            <GuideRow description="Dự báo và thực bán của từng tuần" onToggle={() => flip("weeks")} open={open.has("weeks")} title="Xem kết quả kiểm tra từng tuần">
              <div className="fq-detail">
                <p className="fq-lead">{REPLAY_LEAD}</p>
                <WeeksTable block={block} unit={unit} />
                {block.chart && (
                  <GuideRow onToggle={() => flip("chart")} open={open.has("chart")} small title="Xem biểu đồ kết quả kiểm tra">
                    <Suspense fallback={<p className="fq-note" role="status">Đang tải biểu đồ…</p>}>
                      <ReplayWeeksChart unit={unit} weeks={[...block.chart].map((row) => ({ key: row.key, label: row.span, full: row.full, days: row.days, predicted: row.predicted, actual: row.actual }))} />
                    </Suspense>
                    {block.gaps && <p className="fq-note">Các tuần được kiểm tra không liên tiếp; biểu đồ chỉ gồm những tuần có kết quả.</p>}
                  </GuideRow>
                )}
                <GuideRow onToggle={() => flip("measures")} open={open.has("measures")} small title="Xem chỉ số và phạm vi kiểm tra">
                  <Measures block={block} />
                </GuideRow>
              </div>
            </GuideRow>
          )}
          {publishedRows && !historyLoading && (
            <GuideRow description="Dự báo đã đưa ra và số bán thực tế sau đó" onToggle={() => flip("weeks")} open={open.has("weeks")} title="Đối chiếu dự báo đã đưa ra với thực tế">
              <div className="fq-detail">
                <ForecastCheck correction={correction} heading={false} history={history} loading={historyLoading} variantId={variantId} withShop={false} />
                <GuideRow onToggle={() => flip("measures")} open={open.has("measures")} small title="Xem chỉ số và phạm vi kiểm tra">
                  <Measures block={block} />
                </GuideRow>
              </div>
            </GuideRow>
          )}
          {measuresOnly && (
            <GuideRow description="Mức lệch, tỷ lệ sai số và phạm vi kiểm tra" onToggle={() => flip("weeks")} open={open.has("weeks")} title="Xem chỉ số và phạm vi kiểm tra">
              <Measures block={block} />
            </GuideRow>
          )}
          {block.methods && (
            <GuideRow description="Sai số của các phương pháp trong kỳ kiểm tra" onToggle={() => flip("methods")} open={open.has("methods")} title="So sánh các phương pháp dự báo">
              <Methods methods={block.methods} onToggle={() => flip("choice")} open={open.has("choice")} />
            </GuideRow>
          )}
        </div>
      )}
    </>
  );
}
