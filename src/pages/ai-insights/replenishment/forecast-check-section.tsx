import { Suspense, lazy } from "react";

import { aiInsightsApi, type ForecastCorrection, type ForecastDetail, type ForecastHistory } from "@/api/ai-insights";
import { useLoad } from "@/pages/purchases/shared";
import { formatDate } from "../today/describe-finding";
import { checkSentence, checkWeeks, comparable, correctionSentence, deviationText, summarizeCheck, weekNote } from "./forecast-check";

const ForecastCheckChart = lazy(() => import("../charts/forecast-check-chart").then((module) => ({ default: module.ForecastCheckChart })));

const fmt = (value: number | null) => (value === null ? "—" : value.toLocaleString("vi-VN", { maximumFractionDigits: 1 }));

/**
 * How the forecasts of this product compared with what sold in the last weeks, and whether the next forecast was moved
 * because of it. Only the nightly forecast of each week is counted, and a week that ran out of stock is not.
 */
export function ForecastCheck({ history, loading, correction }: { history: ForecastHistory | null | undefined; loading: boolean; correction?: ForecastCorrection }) {
  const weeks = checkWeeks(history);
  const summary = summarizeCheck(weeks);
  const why = correctionSentence(correction, comparable(weeks).length);
  return (
    <section aria-label="Đối chiếu dự báo với thực tế" className="td-detail-section">
      <h4>Đối chiếu dự báo với thực tế</h4>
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
        <p className="bd-modal-note">So sánh dự báo 7 ngày của lần phân tích ban đêm với số bán tại quầy, chưa trừ hàng trả. Tuần chưa kết thúc, có ngày hết hàng hoặc chưa rõ tồn kho không được dùng để đánh giá hay điều chỉnh.</p>
      </>}
    </section>
  );
}

/**
 * The same check for a product seen from an alert. An alert has no replenishment detail to borrow the forecast from, so this
 * reads the product's past forecasts itself and shows nothing until there is a week to compare; only then is the current
 * forecast read, for the correction in use.
 */
export function ProductForecastCheck({ variantId }: { variantId: string }) {
  const history = useLoad<ForecastHistory | null>(() => aiInsightsApi.forecastHistory(variantId).catch(() => null), [variantId]);
  if (history.loading || checkWeeks(history.data).length === 0) return null;
  return <CheckWithCorrection history={history.data ?? null} variantId={variantId} />;
}

function CheckWithCorrection({ variantId, history }: { variantId: string; history: ForecastHistory | null }) {
  const forecast = useLoad<ForecastDetail | null>(() => aiInsightsApi.forecast(variantId).catch(() => null), [variantId]);
  return <ForecastCheck correction={forecast.data?.forecast.details?.correction} history={history} loading={forecast.loading} />;
}
