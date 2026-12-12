import { Suspense, lazy } from "react";

import { aiInsightsApi, type ForecastDetail, type ForecastHistory } from "@/api/ai-insights";
import { useLoad } from "@/pages/purchases/shared";
import { ForecastCheck, ForecastFactorsPanel, ForecastMethodsPanel } from "../replenishment/forecast-check-section";
import { periodText } from "./demand-table";
import { DemandPart, ExplainPart } from "./detail-parts";
import {
  cumulativeRows, driverBars, factorDays, modelFacts, productMethodRows, productMethodSummary, technicalFacts, weekRows, type Fact,
} from "./forecast-model";

const BacktestWeeksChart = lazy(() => import("../charts/backtest-weeks-chart").then((module) => ({ default: module.BacktestWeeksChart })));
const CumulativeChart = lazy(() => import("../charts/cumulative-chart").then((module) => ({ default: module.CumulativeChart })));

const percent = (value: number) => `${Math.round(Math.abs(value) * 100)}%`;
const signedPercent = (value: number) => `${value >= 0 ? "+" : "−"}${percent(value)}`;
const loadingChart = <p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>;

function Facts({ facts, label }: { facts: Fact[]; label: string }) {
  return (
    <dl aria-label={label} className="fc-facts">
      {facts.map((fact, index) => <div key={`${fact.label}-${index}`}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
    </dl>
  );
}

/** Each factor the model was asked about, as a bar from the middle: right when it pushes the forecast up, left when down. */
function DriverBars({ detail }: { detail: ForecastDetail }) {
  const bars = driverBars(detail.forecast.details);
  const days = factorDays(detail);
  if (!bars.length && !days.length) return null;
  const widest = Math.max(0.1, ...bars.map((bar) => Math.abs(bar.effect)));
  // Runs of days with the same multiplier, so the shop's own factors read as periods rather than 28 numbers.
  const runs: Array<{ from: string; to: string; value: number }> = [];
  for (const day of days) {
    const last = runs[runs.length - 1];
    if (last && Math.abs(last.value - day.value) < 0.005) last.to = day.date;
    else runs.push({ from: day.date, to: day.date, value: day.value });
  }
  const moved = runs.filter((run) => Math.abs(run.value - 1) > 0.005);
  return (
    <section aria-label="Mức tác động của từng yếu tố" className="td-detail-section">
      <h4>Mức tác động của từng yếu tố</h4>
      {bars.length > 0 && (
        <ul aria-label="Tác động lên dự báo" className="fc-driver-bars">
          {bars.map((bar) => (
            <li key={bar.key}>
              <span>{bar.label}</span>
              <span className="fc-driver-track">
                <i className={bar.effect >= 0 ? "up" : "down"} style={{ width: `${(Math.abs(bar.effect) / widest) * 50}%` }} />
              </span>
              <strong>{signedPercent(bar.effect)}</strong>
            </li>
          ))}
        </ul>
      )}
      {bars.length > 0 && <p className="bd-modal-note">Đo bằng cách bỏ từng yếu tố ra rồi hỏi lại mô hình: cột sang phải là làm dự báo tăng, sang trái là giảm.</p>}
      {moved.length > 0 && <>
        <h5>Yếu tố riêng của cửa hàng đã áp vào từng ngày</h5>
        <ul aria-label="Các ngày được chỉnh theo yếu tố riêng" className="fc-factor-days">
          {moved.map((run) => <li key={run.from}><span>{periodText(run.from, run.to)}</span><strong>×{run.value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}</strong></li>)}
        </ul>
      </>}
    </section>
  );
}

/** Every method on the same past weeks of this product: the table, a sentence on what it says, and week by week. */
function MethodScores({ detail }: { detail: ForecastDetail }) {
  const details = detail.forecast.details;
  const backtest = details?.backtest;
  const rows = details ? productMethodRows(backtest, details.selectionReason) : null;
  const weeks = details ? weekRows(backtest?.weeks, details.selectionReason) : [];
  return (
    <section aria-label="Chấm điểm trên các tuần gần nhất" className="td-detail-section">
      <h4>Chấm điểm trên các tuần gần nhất</h4>
      {!rows || !backtest
        ? <p className="bd-modal-note">Chưa đủ tuần không hết hàng để chấm điểm các phương pháp cho sản phẩm này.</p>
        : <>
          <p>{productMethodSummary(rows, backtest.count)}</p>
          <div className="bd-table-wrap">
            <table className="bd-table fc-method-table">
              <caption className="sr-only">Sai lệch của từng phương pháp trên các tuần gần nhất của sản phẩm này</caption>
              <thead><tr><th>Phương pháp</th><th>Sai lệch tổng 7 ngày</th><th>Thiên hướng</th></tr></thead>
              <tbody>{rows.map((row) => (
                <tr className={row.best ? "best" : undefined} key={row.method}>
                  <th scope="row">{row.label}{row.inUse && <small className="fc-in-use">đang dùng</small>}</th>
                  <td>{percent(row.wape)}</td>
                  <td>{Math.abs(row.bias) < 0.03 ? "sát" : `${row.bias > 0 ? "cao hơn" : "thấp hơn"} ${percent(row.bias)}`}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {weeks.length > 0 && <Suspense fallback={loadingChart}><BacktestWeeksChart rows={weeks} /></Suspense>}
          <p className="bd-modal-note">
            Mỗi phương pháp chỉ dùng dữ liệu có trước tuần được chấm để dự báo tổng 7 ngày của tuần đó, rồi so với số thực bán; tuần có ngày
            hết hàng không được chấm. Dự báo đang dùng được chấm với các yếu tố riêng của đúng thời điểm mỗi tuần, không học từ chính tuần đó.
          </p>
        </>}
    </section>
  );
}

/**
 * The forecast side of an alert, from what the owner can read at a glance to the technical detail: the forecast, why it is what
 * it is, which model makes it, how each method scored on this product's recent weeks, how past forecasts compared with sales,
 * the shop's own factors, and the versions behind it.
 */
export function ForecastTab({ detail, loading, variantId }: { detail: ForecastDetail | null; loading: boolean; variantId: string }) {
  const history = useLoad<ForecastHistory | null>(() => aiInsightsApi.forecastHistory(variantId).catch(() => null), [variantId]);
  if (loading) return <p className="bd-modal-note" role="status">Đang tải dự báo…</p>;
  const ready = detail?.status === "OK";
  const cumulative = cumulativeRows(detail);
  return (
    <>
      <section aria-label="Dự báo các ngày tới" className="td-detail-section">
        <h4>Dự báo các ngày tới</h4>
        <DemandPart detail={detail} />
        {cumulative.length > 0 && <>
          <h5>Tổng cộng dồn và khoảng khả năng cao</h5>
          <Suspense fallback={loadingChart}><CumulativeChart rows={cumulative} /></Suspense>
        </>}
      </section>
      {detail && ready && <>
        <ExplainPart detail={detail} />
        <DriverBars detail={detail} />
        <section aria-label="Mô hình đang dùng" className="td-detail-section">
          <h4>Mô hình đang dùng</h4>
          <Facts facts={modelFacts(detail)} label="Thông tin mô hình" />
        </section>
        <MethodScores detail={detail} />
      </>}
      <ForecastCheck correction={detail?.forecast.details?.correction} history={history.data} loading={history.loading} variantId={variantId} withShop={false} />
      <section aria-label="Bối cảnh cửa hàng" className="td-detail-section">
        <h4>Bối cảnh cửa hàng</h4>
        <p className="bd-modal-note">Các yếu tố cửa hàng tự điều chỉnh và so sánh các phương pháp trên toàn bộ sản phẩm của cửa hàng.</p>
        <ForecastFactorsPanel correction={detail?.forecast.details?.correction} variantId={variantId} />
        <ForecastMethodsPanel />
      </section>
      {detail && ready && (
        <details className="ai-details">
          <summary>Thông tin kỹ thuật</summary>
          <Facts facts={technicalFacts(detail)} label="Thông tin kỹ thuật" />
        </details>
      )}
    </>
  );
}
