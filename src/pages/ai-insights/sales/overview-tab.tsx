import { Suspense, lazy, useState } from "react";
import { AlertTriangle, Info, TrendingUp } from "lucide-react";

import type { SalesResults } from "@/api/sales-results";
import { posMoney } from "../pos-format";
import { METRIC_LABELS, type TrendMetric } from "./chart-data";
import { describeResults } from "./describe-results";
import { changeChip, changeOf, direction } from "./format";
import { KpiCards } from "./kpi-cards";

const TrendChart = lazy(() => import("./trend-chart").then((module) => ({ default: module.TrendChart })));
const METRICS: TrendMetric[] = ["netRevenue", "grossProfit", "unitsSold"];
const short = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

function Composition({ data }: { data: SalesResults }) {
  const { current, previous } = data.totals;
  const rows = [
    { label: "Tiền hàng", sign: "", key: "grossSales" as const },
    { label: "Giảm giá", sign: "−", key: "discountAmount" as const },
    { label: "Hoàn tiền", sign: "−", key: "refundAmount" as const },
    { label: "Doanh thu thuần", sign: "=", key: "netRevenue" as const, strong: true },
    { label: "Giá vốn", sign: "−", key: "netCogs" as const },
    { label: "Lợi nhuận gộp", sign: "=", key: "grossProfit" as const, strong: true },
  ];
  return (
    <details className="sl-composition">
      <summary>Xem cách từ tiền hàng ra lợi nhuận gộp</summary>
      <div className="bd-table-wrap"><table className="bd-table">
        <thead><tr><th>Khoản mục</th><th>Kỳ này</th><th>Kỳ trước</th><th>Thay đổi</th></tr></thead>
        <tbody>{rows.map((row) => {
          const change = changeOf(current[row.key], previous[row.key]);
          return (
            <tr className={row.strong ? "sl-row-strong" : ""} key={row.key}>
              <td>{row.sign} {row.label}</td><td>{posMoney(current[row.key])}</td><td>{posMoney(previous[row.key])}</td>
              <td className={`sl-change ${direction(change)}`}>{changeChip(change)}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
      <p className="bd-modal-note">Doanh thu thuần = tiền hàng − giảm giá − hoàn tiền. Lợi nhuận gộp = doanh thu thuần − giá vốn sau hàng trả đủ điều kiện; chưa trừ chi phí vận hành nên không phải lãi ròng.</p>
    </details>
  );
}

export function OverviewTab({ data, days }: { data: SalesResults; days: number }) {
  const [metric, setMetric] = useState<TrendMetric>("netRevenue");
  const summary = describeResults(data, days);
  const unit = data.trend.granularity === "week" ? "tuần" : "ngày";
  return (
    <div className="sl-tab">
      {summary.headline && (
        <section aria-labelledby="sl-headline" className="sl-headline">
          <h2 id="sl-headline">{summary.headline}</h2>
          {summary.highlights.length > 0 && (
            <ul aria-label="Điểm đáng chú ý">
              {summary.highlights.map((item) => (
                <li className={item.tone} key={item.id}>
                  {item.tone === "good" ? <TrendingUp aria-hidden="true" size={15} /> : item.tone === "bad" ? <AlertTriangle aria-hidden="true" size={15} /> : <Info aria-hidden="true" size={15} />}
                  <span>{item.text}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <KpiCards data={data} />
      <section className="sl-section">
        <div className="sl-section-head">
          <div><h3>Xu hướng theo {unit}</h3><p>Mỗi điểm đặt {unit} của kỳ này cạnh {unit} tương ứng của kỳ liền trước ({unit} đầu với {unit} đầu, {unit} thứ hai với {unit} thứ hai…).</p></div>
          <div className="ai-chips" role="group" aria-label="Chỉ số hiển thị">
            {METRICS.map((key) => (
              <button aria-pressed={metric === key} className={`ai-chip${metric === key ? " active" : ""}`} key={key} onClick={() => setMetric(key)} type="button">{METRIC_LABELS[key]}</button>
            ))}
          </div>
        </div>
        <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}>
          <TrendChart metric={metric} trend={data.trend} />
        </Suspense>
        <p className="sl-legend">
          <span><i className="sl-swatch now" /> Kỳ này ({short(data.ranges.current.from)}–{short(data.ranges.current.to)})</span>
          <span><i className="sl-swatch before" /> Kỳ trước ({short(data.ranges.previous.from)}–{short(data.ranges.previous.to)})</span>
          {data.trend.points.some((point) => point.current.partial) && <span>Nét chấm: {unit} chưa kết thúc</span>}
        </p>
        {data.trend.granularity === "week" && <p className="bd-modal-note">Kỳ dài hơn 62 ngày nên số liệu được cộng theo từng khối 7 ngày tính từ đầu kỳ; khối cuối có thể ngắn hơn.</p>}
        <p className="bd-modal-note">Một ngày có thể âm khi hoàn tiền lớn hơn doanh thu, vì hoàn tiền được ghi theo ngày tạo phiếu trả.</p>
      </section>
      <Composition data={data} />
    </div>
  );
}
