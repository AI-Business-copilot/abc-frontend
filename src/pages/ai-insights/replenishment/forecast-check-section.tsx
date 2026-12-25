import { Fragment, Suspense, lazy, useId, useState, type ReactNode } from "react";

import { aiInsightsApi, type ForecastCorrection, type ForecastFactorsResult, type ForecastHistory, type MethodComparison } from "@/api/ai-insights";
import { useLoad } from "@/pages/purchases/shared";
import { formatDate } from "../today/describe-finding";
import { checkSentence, checkWeeks, comparable, correctionSentence, deviationText, summarizeCheck, weekNote } from "./forecast-check";
import { behaviourLines, factorRows, rowGuide, stateLabel } from "./forecast-factors";
import { guideHref } from "../today/guide-link";
import { MIN_PRODUCTS, methodRows, methodSummary } from "./forecast-methods";
import { ExplainButton, ExplainRow } from "../today/summary-block";

const ForecastCheckChart = lazy(() => import("../charts/forecast-check-chart").then((module) => ({ default: module.ForecastCheckChart })));

const fmt = (value: number | null) => (value === null ? "—" : value.toLocaleString("vi-VN", { maximumFractionDigits: 1 }));

/**
 * How the forecasts of this product compared with what sold in the last weeks, and whether the next forecast was moved
 * because of it. Only the nightly forecast of each week is counted, and a week that ran out of stock is not.
 */
export function ForecastCheck({ history, loading, correction, variantId, withShop = true, heading = true }: {
  history: ForecastHistory | null | undefined; loading: boolean; correction?: ForecastCorrection; variantId?: string;
  /** Show the shop's factors and comparison of methods under the weeks; false where they are given apart. */
  withShop?: boolean;
  /** Show the section's own heading; false where a title above already names it. */
  heading?: boolean;
}) {
  const weeks = checkWeeks(history);
  const summary = summarizeCheck(weeks);
  const why = correctionSentence(correction, comparable(weeks).length);
  return (
    <section aria-label="Đối chiếu dự báo với thực tế" className="td-detail-section">
      {heading && <h4>Đối chiếu dự báo với thực tế</h4>}
      {loading ? <p className="bd-modal-note" role="status">Đang tải các lần dự báo trước…</p> : <>
        <p>{checkSentence(summary)}</p>
        {why && <p className={correction?.reason === "APPLIED" ? "fc-correction" : "bd-modal-note"}>{why}</p>}
        {weeks.length > 0 && <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}><ForecastCheckChart weeks={weeks} /></Suspense>}
        {weeks.length > 0 && (
          <details className="ai-details">
            <summary>Xem từng tuần</summary>
            <div className="bd-table-wrap td-demand-wrap">
              <table className="bd-table td-demand-table">
                <caption className="sr-only">Dự báo 7 ngày và số thực bán của từng tuần gần đây</caption>
                <thead><tr><th>Tuần</th><th>Dự báo</th><th>Thực bán</th><th>So với thực bán</th><th>Ghi chú</th></tr></thead>
                <tbody>{weeks.map((week) => (
                  <tr key={week.key}>
                    <th scope="row">{formatDate(week.from)} – {formatDate(week.to)}</th>
                    <td>{fmt(week.predicted)}{week.scale !== 1 && <small> (gốc {fmt(week.raw)})</small>}</td>
                    <td>{week.status === "COMPARABLE" ? fmt(week.actual) : "—"}</td>
                    <td>{week.status === "COMPARABLE" ? deviationText(week.predicted, week.actual) : "—"}</td>
                    <td>{weekNote(week)}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          </details>
        )}
        {withShop && <ForecastFactorsPanel correction={correction} variantId={variantId} />}
        {withShop && <ForecastMethodsPanel />}
        <p className="bd-modal-note">So sánh dự báo 7 ngày của lần phân tích ban đêm với số bán tại quầy, chưa trừ hàng trả. Tuần chưa kết thúc, có ngày hết hàng hoặc chưa rõ tồn kho không được dùng để đánh giá hay điều chỉnh.</p>
      </>}
    </section>
  );
}

/**
 * Besides the product's level, the factors the shop's past forecasts are measured on: each one is only taken up once there is
 * enough evidence for it and it made the newest weeks closer. They are measured for now, not yet applied to the forecast.
 */
export function ForecastFactorsPanel({ correction, variantId, data, bare = false, withBehaviour = true, applied }: {
  correction?: ForecastCorrection; variantId?: string;
  /** The shop's factors when the caller already read them. */
  data?: ForecastFactorsResult | null;
  /** Shown as it is, without its own fold (inside a block that already folds). */
  bare?: boolean;
  /** Whether to list what the product's sales history shows; off where that has a block of its own. */
  withBehaviour?: boolean;
  /** Whether each row moves this product's next 28 days, by row key; given, it gets a column of its own. */
  applied?: Record<string, string> | null;
}) {
  const loaded = useLoad<ForecastFactorsResult | null>(() => (data !== undefined ? Promise.resolve(data) : aiInsightsApi.forecastFactors().catch(() => null)), [data]);
  if (loaded.loading || !loaded.data?.factors) return null;
  const rows = factorRows(loaded.data.factors, correction, variantId);
  const reactions = behaviourLines(variantId ? loaded.data.factors.behaviour?.[variantId] : undefined);
  const Wrap = bare ? Bare : Fold;
  return (
    <Wrap className="fc-factors" title="Các yếu tố tự điều chỉnh">
      <p className="bd-modal-note">
        Ngoài mức bán chung, hệ thống đo riêng từng yếu tố làm nhu cầu thay đổi, trên các sản phẩm có lịch sử bán phản ứng giống
        nhau. Một yếu tố chỉ được dùng để chỉnh dự báo khi đủ dữ liệu và chỉnh thử trên những lần gần nhất nó xảy ra (đợt khuyến mãi,
        dịp lễ, 2 tuần gần nhất với thứ trong tuần, hay 2 tháng gần nhất với chu kỳ trong tháng) làm dự báo sát hơn, kể cả khi tính chung
        với các yếu tố đang dùng; các yếu tố khác vẫn được theo dõi cho đến khi đủ điều kiện.
      </p>
      {withBehaviour && reactions.length > 0 && (
        <div className="fc-behaviour">
          <p className="bd-modal-note">Lịch sử bán của sản phẩm này cho thấy:</p>
          <ul>{reactions.map((line) => <li key={line}>{line}</li>)}</ul>
        </div>
      )}
      <div className="bd-table-wrap">
        <table className="bd-table fc-factor-table">
          <caption className="sr-only">Các yếu tố có thể điều chỉnh dự báo và trạng thái của từng yếu tố</caption>
          <thead><tr><th>Yếu tố</th><th>Học từ</th><th>Trạng thái</th>{applied && <th>28 ngày tới</th>}<th>Chi tiết</th></tr></thead>
          <tbody>{rows.map((row) => (
            <tr key={row.key}>
              <th scope="row">{row.label}</th>
              <td>{row.scope}</td>
              <td><span className={`fc-factor-state ${row.state.toLowerCase()}`}>{stateLabel(row)}</span></td>
              {applied && <td>{row.state !== "IN_USE" ? "—" : applied[row.key] ?? "Chưa áp cho mặt hàng này"}</td>}
              <td>
                {row.text}
                {applied && <a aria-label={`Cách tính: ${row.label}`} className="fc-row-guide" href={guideHref(rowGuide(row.key))} rel="noreferrer" target="_blank">Cách tính</a>}
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>
    </Wrap>
  );
}

function Fold({ className, title, children }: { className: string; title: string; children: ReactNode }) {
  return <details className={`ai-details ${className}`}><summary>{title}</summary>{children}</details>;
}

function Bare({ className, title, children }: { className: string; title: string; children: ReactNode }) {
  return <div className={className}><h5>{title}</h5>{children}</div>;
}

/**
 * For the technical reader: every method scored on the same past weeks of the same products of the newest analysis, so the
 * model is measured against simple methods, not only against itself.
 */
export function ForecastMethodsPanel() {
  const loaded = useLoad<MethodComparison | null>(() => aiInsightsApi.forecastMethods().catch(() => null), []);
  const [open, setOpen] = useState<string | null>(null);
  const base = useId();
  const comparison = loaded.data;
  if (loaded.loading || !comparison || comparison.products === 0) return null;
  const summary = methodSummary(comparison);
  return (
    <Fold className="fc-methods" title="So sánh với các phương pháp dự báo khác">
      {summary
        ? <p>{summary}</p>
        : <p className="bd-modal-note">Mới có {comparison.products} sản phẩm đủ số tuần để so sánh (cần ít nhất {MIN_PRODUCTS}); số liệu bên dưới chỉ để tham khảo.</p>}
      <div className="bd-table-wrap">
        <table className="bd-table fc-method-table">
          <caption className="sr-only">Sai lệch của từng phương pháp dự báo trên cùng các tuần gần đây</caption>
          <thead><tr><th>Phương pháp</th><th>Tỷ lệ sai số (WAPE)</th><th>Xu hướng sai lệch (Bias)</th></tr></thead>
          <tbody>{methodRows(comparison).map((row) => (
            <Fragment key={row.method}>
              <tr>
                <th scope="row">
                  {row.label}
                  <ExplainButton controls={`${base}-${row.method}`} onToggle={() => setOpen((value) => value === row.method ? null : row.method)} open={open === row.method} title={row.label} />
                </th>
                <td>{row.error}{row.best && <small className="fc-best">sai số thấp nhất</small>}</td>
                <td>{row.lean}</td>
              </tr>
              {open === row.method && <ExplainRow columns={3} explain={row.explain} id={`${base}-${row.method}`} onClose={() => setOpen(null)} title={row.label} />}
            </Fragment>
          ))}</tbody>
        </table>
      </div>
      <p className="bd-modal-note">
        Đối chiếu {comparison.weeks} tuần của {comparison.products} sản phẩm trong lần phân tích ngày {comparison.asOf ? formatDate(comparison.asOf) : "gần nhất"}:
        mỗi phương pháp dự báo tổng 7 ngày của cùng các tuần (bỏ tuần có ngày hết hàng), rồi so với số thực bán. Sai lệch tính theo
        tổng số sản phẩm bán, nên mặt hàng bán chạy có trọng số lớn hơn.{" "}
        {comparison.methods.some((entry) => entry.method === "SERVED")
          ? "Dự báo đang dùng được chấm với các yếu tố riêng và mức điều chỉnh của đúng thời điểm mỗi tuần, chỉ học từ những tuần trước đó, nên không tuần nào được chấm bằng điều đã học từ chính nó."
          : "Mô hình AI được tính trước các điều chỉnh riêng của cửa hàng."}
      </p>
    </Fold>
  );
}
