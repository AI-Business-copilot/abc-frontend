import { Suspense, lazy, useState } from "react";

import type { SalesResults } from "@/api/sales-results";
import { posMoney } from "../pos-format";
import { METRIC_LABELS, type TrendMetric } from "./chart-data";
import { changeChip, changeOf, direction } from "./format";
import type { PerformanceProduct } from "@/api/product-performance";
import { nextSteps } from "./next-steps";
import { buildProfitBridge, bridgeHeadline } from "./profit-bridge";
import { NextStepsView, OverviewCards, ProfitBridgeView } from "./profit-bridge-view";
import { impactOf } from "./lot-impact-text";

const TrendChart = lazy(() => import("./trend-chart").then((module) => ({ default: module.TrendChart })));
const METRICS: TrendMetric[] = ["netRevenue", "grossProfit", "unitsSold"];
const short = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;

/** From the goods' price to the profit left, line by line, for both periods. */
export function Composition({ data }: { data: SalesResults }) {
  const { current, previous } = data.totals;
  const impact = impactOf(data);
  const bridge = buildProfitBridge(data);
  const vendor = impact.vendorReturn;
  // Lines that lower the profit are shown red when they grow.
  const extra = [
    { label: "Thiệt hại hủy hàng", sign: "−", key: "scrap", now: impact.loss.current.value, before: impact.loss.previous.value, strong: false, costly: true },
    { label: "Giá vốn hàng trả NCC", sign: "−", key: "vendorCost", now: vendor?.current.cost ?? "0.00", before: vendor?.previous.cost ?? "0.00", strong: false, costly: true },
    { label: "Tiền NCC hoàn (trừ vào công nợ)", sign: "+", key: "vendorRefund", now: vendor?.current.refund ?? "0.00", before: vendor?.previous.refund ?? "0.00", strong: false, costly: false },
    { label: "Lãi còn lại", sign: "=", key: "left", now: bridge.after, before: bridge.before, strong: true, costly: false },
  ];
  const estimated = (vendor?.current.estimatedLines ?? 0) + (vendor?.previous.estimatedLines ?? 0);
  const rows = [
    { label: "Tiền hàng", sign: "", key: "grossSales" as const },
    { label: "Giảm giá", sign: "−", key: "discountAmount" as const },
    { label: "Hoàn tiền", sign: "−", key: "refundAmount" as const },
    { label: "Doanh thu thuần", sign: "=", key: "netRevenue" as const, strong: true },
    { label: "Giá vốn", sign: "−", key: "netCogs" as const },
    { label: "Lợi nhuận gộp", sign: "=", key: "grossProfit" as const, strong: true },
  ];
  return (
    <details className="sl-composition" open>
      <summary>Từ tiền hàng ra lãi còn lại</summary>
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
        })}
        {extra.map((row) => {
          const change = changeOf(row.now, row.before);
          return (
            <tr className={row.strong ? "sl-row-strong" : ""} key={row.key}>
              <td>{row.sign} {row.label}</td><td>{posMoney(row.now)}</td><td>{posMoney(row.before)}</td>
              <td className={`sl-change ${row.costly ? (direction(change) === "up" ? "down" : direction(change) === "down" ? "up" : "flat") : direction(change)}`}>{changeChip(change)}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
      <p className="bd-modal-note">Doanh thu thuần = tiền hàng − giảm giá − hoàn tiền. Lợi nhuận gộp = doanh thu thuần − giá vốn sau hàng trả đủ điều kiện; chưa trừ chi phí vận hành nên không phải lãi ròng.</p>
      <p className="bd-modal-note">Thiệt hại hủy hàng = giá vốn hàng đã hủy theo phiếu hủy được duyệt trong kỳ (tính theo ngày duyệt), trừ khoản được bồi thường. Hàng đang cách ly chưa hủy chưa tính.</p>
      <p className="bd-modal-note">
        Trả NCC tính theo ngày tạo phiếu, bỏ phiếu đã hủy: giá vốn của hàng trả và số tiền NCC hoàn theo phiếu (được trừ vào công nợ phải trả NCC, không phải tiền mặt đã thu).
        {estimated > 0 ? ` ${estimated} dòng của phiếu trả cũ chưa lưu giá vốn nên được ước tính theo giá nhập của lô hoặc giá vốn hiện tại của SKU.` : ""}
      </p>
    </details>
  );
}

export function OverviewTab({ data, days, onOpen }: { data: SalesResults; days: number; onOpen: (item: PerformanceProduct) => void }) {
  const [metric, setMetric] = useState<TrendMetric>("netRevenue");
  const bridge = buildProfitBridge(data);
  const steps = nextSteps(data, bridge);
  const unit = data.trend.granularity === "week" ? "tuần" : "ngày";
  return (
    <div className="sl-tab">
      <section aria-labelledby="sl-headline" className="sl-headline">
        <h2 id="sl-headline">{bridgeHeadline(bridge, days)}</h2>
      </section>
      <OverviewCards bridge={bridge} data={data} />
      <ProfitBridgeView bridge={bridge} items={data.items} onOpen={onOpen} />
      <NextStepsView steps={steps} />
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
    </div>
  );
}
