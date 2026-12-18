import { Suspense, lazy } from "react";

import { aiInsightsApi, type ForecastDetail, type ForecastFactorsResult, type ForecastHistory } from "@/api/ai-insights";
import { useLoad } from "@/pages/purchases/shared";
import { ForecastExplain } from "../charts/forecast-explain";
import { checkWeeks, summarizeCheck } from "../replenishment/forecast-check";
import { ForecastCheck, ForecastFactorsPanel, ForecastMethodsPanel } from "../replenishment/forecast-check-section";
import { factorRows } from "../replenishment/forecast-factors";
import { periodText } from "./demand-table";
import { DemandPart } from "./detail-parts";
import {
  cumulativeRows, driverBars, factorDays, modelFacts, productMethodRows, productMethodSummary, technicalFacts, weekRows, type Fact,
} from "./forecast-model";
import { forecastReasons, learnedLines, salesOutlook, trustVerdict } from "./forecast-summary";
import { Spoken, SummaryBlock } from "./summary-block";

const DemandChart = lazy(() => import("../charts/demand-chart").then((module) => ({ default: module.DemandChart })));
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

/** Each factor the model was asked about, as a bar from the middle, and the days the shop's own factors moved. */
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
    <>
      {bars.length > 0 && <>
        <h5>Mức tác động của từng yếu tố</h5>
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
        <p className="bd-modal-note">Đo bằng cách bỏ từng yếu tố ra rồi hỏi lại mô hình: cột sang phải là làm dự báo tăng, sang trái là giảm.</p>
      </>}
      {moved.length > 0 && <>
        <h5>Yếu tố riêng của cửa hàng đã áp vào từng ngày</h5>
        <ul aria-label="Các ngày được chỉnh theo yếu tố riêng" className="fc-factor-days">
          {moved.map((run) => <li key={run.from}><span>{periodText(run.from, run.to)}</span><strong>×{run.value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })}</strong></li>)}
        </ul>
      </>}
    </>
  );
}

/** Every method on the same past weeks of this product: the table, a sentence on what it says, and week by week. */
function MethodScores({ detail }: { detail: ForecastDetail }) {
  const details = detail.forecast.details;
  const backtest = details?.backtest;
  const rows = details ? productMethodRows(backtest, details.selectionReason) : null;
  const weeks = details ? weekRows(backtest?.weeks, details.selectionReason) : [];
  return (
    <>
      <h5>Chấm điểm trên các tuần gần nhất</h5>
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
    </>
  );
}

/**
 * The forecast side of an alert as four questions, each answered in plain words first with the technical detail behind its
 * icon: how much will sell, why, how far to trust it and what the system learned from the shop; then the technical facts.
 */
export function ForecastTab({ detail, loading, variantId, unit = "cái" }: { detail: ForecastDetail | null; loading: boolean; variantId: string; unit?: string }) {
  const history = useLoad<ForecastHistory | null>(() => aiInsightsApi.forecastHistory(variantId).catch(() => null), [variantId]);
  const factors = useLoad<ForecastFactorsResult | null>(() => aiInsightsApi.forecastFactors().catch(() => null), []);
  if (loading) return <p className="bd-modal-note" role="status">Đang tải dự báo…</p>;
  const ready = detail?.status === "OK";
  const cumulative = cumulativeRows(detail);
  const correction = detail?.forecast.details?.correction;
  const check = summarizeCheck(checkWeeks(history.data));
  const verdict = trustVerdict(detail, check, history.loading);
  const inUse = factorRows(factors.data?.factors ?? null, correction, variantId).filter((row) => row.state === "IN_USE").length;
  const chartForecast = ready ? { d7: detail.forecast.totals.d7, d14: detail.forecast.totals.d14, d28: detail.forecast.totals.d28, daily: detail.forecast.dailyRates } : null;

  return (
    <div className="sb-stack">
      <SummaryBlock
        detail={detail ? (
          <>
            <DemandPart detail={detail} showChart={false} />
            {cumulative.length > 0 && <>
              <h5>Tổng cộng dồn và khoảng khả năng cao</h5>
              <Suspense fallback={loadingChart}><CumulativeChart rows={cumulative} /></Suspense>
            </>}
          </>
        ) : undefined}
        title="Sắp tới bán được bao nhiêu?"
      >
        <Spoken className="sb-lead" text={salesOutlook(detail, unit)} />
        {detail && detail.history.length > 0 && (
          <Suspense fallback={loadingChart}>
            <DemandChart asOf={detail.asOf} compact forecast={chartForecast} history={detail.history} reference={ready ? detail.forecast.details?.reference?.daily ?? null : null} />
          </Suspense>
        )}
      </SummaryBlock>

      {ready && (
        <SummaryBlock
          detail={(
            <>
              <ForecastExplain closedRanges={detail.closedRanges} forecast={detail.forecast} />
              <DriverBars detail={detail} />
            </>
          )}
          title="Vì sao dự báo như vậy?"
        >
          <ul className="sb-points">{forecastReasons(detail).map((reason) => <li key={reason}><Spoken as="span" text={reason} /></li>)}</ul>
        </SummaryBlock>
      )}

      <SummaryBlock
        detail={(
          <>
            {detail && ready && <Facts facts={modelFacts(detail)} label="Thông tin mô hình" />}
            {detail && ready && <MethodScores detail={detail} />}
            <ForecastCheck correction={correction} history={history.data} loading={history.loading} variantId={variantId} withShop={false} />
            <ForecastMethodsPanel bare />
            <p className="bd-modal-note">Dự báo chỉ để tham khảo; lượng bán thực tế có thể khác do khuyến mãi hoặc thay đổi nhu cầu.</p>
          </>
        )}
        title="Dự báo này tin được tới đâu?"
      >
        <p className="sb-verdict"><span aria-hidden="true" className={`sb-dot ${verdict.tone}`} /><Spoken as="span" text={verdict.text} /></p>
        {detail?.stale && ready && <p className="inventory-stale">Dự báo này chưa được cập nhật gần đây; hãy phân tích lại trước khi dựa vào.</p>}
      </SummaryBlock>

      <SummaryBlock
        detail={<ForecastFactorsPanel bare correction={correction} data={factors.loading ? undefined : factors.data ?? null} variantId={variantId} />}
        title="Hệ thống học được gì từ cửa hàng bạn?"
      >
        {factors.loading
          ? <p className="bd-modal-note" role="status">Đang tải…</p>
          : <ul className="sb-points">{learnedLines(factors.data?.factors, variantId, inUse).map((line) => <li key={line}><Spoken as="span" text={line} /></li>)}</ul>}
      </SummaryBlock>

      {detail && ready && (
        <SummaryBlock detail={<Facts facts={technicalFacts(detail)} label="Thông tin kỹ thuật" />} title="Thông tin kỹ thuật">
          <p className="bd-modal-note">Phiên bản mô hình, ngày dữ liệu và các lưu ý của dịch vụ dự báo.</p>
        </SummaryBlock>
      )}
    </div>
  );
}
