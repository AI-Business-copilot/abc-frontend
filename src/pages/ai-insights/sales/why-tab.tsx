import { Suspense, lazy } from "react";
import { Eye } from "lucide-react";
import { Link } from "react-router-dom";

import type { PerformanceProduct } from "@/api/product-performance";
import type { SalesResults } from "@/api/sales-results";
import { waterfallByComponent, waterfallByProduct, type FlowMetric } from "./chart-data";
import { centsOf, changePhrase, compactMoney, fromCents } from "./format";

const WaterfallChart = lazy(() => import("./waterfall-chart").then((module) => ({ default: module.WaterfallChart })));
const LABELS: Record<FlowMetric, string> = { netRevenue: "Doanh thu thuần", grossProfit: "Lợi nhuận gộp" };

function Contributors({ title, items, metric, onOpen }: { title: string; items: PerformanceProduct[]; metric: FlowMetric; onOpen: (item: PerformanceProduct) => void }) {
  const total = items.reduce((sum, item) => sum + centsOf(item.changes[metric].difference), 0n);
  const sign = (value: string) => (centsOf(value) > 0n ? `+${compactMoney(value)}` : `-${compactMoney(value.slice(1))}`);
  return (
    <section className="sl-contributors">
      <h4>{title}</h4>
      <p>{items.length ? `Tổng của nhóm: ${sign(fromCents(total))}` : "Không có sản phẩm trong nhóm này."}</p>
      <ul>{items.slice(0, 5).map((item) => (
        <li key={item.id}>
          <span>{item.name}</span><strong>{sign(item.changes[metric].difference)}</strong>
          <button aria-label={`Xem chi tiết ${item.name}`} className="ai-icon-btn" onClick={() => onOpen(item)} title="Xem chi tiết" type="button"><Eye aria-hidden="true" size={16} /></button>
        </li>
      ))}</ul>
      {items.length > 5 && <p>Các sản phẩm còn lại ({items.length - 5}): <strong>{sign(fromCents(items.slice(5).reduce((sum, item) => sum + centsOf(item.changes[metric].difference), 0n)))}</strong></p>}
    </section>
  );
}

export function WhyTab({ data, metric, onMetric, onOpen, askHref }: {
  data: SalesResults; metric: FlowMetric; onMetric: (metric: FlowMetric) => void; onOpen: (item: PerformanceProduct) => void; askHref: string;
}) {
  const change = data.totals.changes[metric];
  const diff = (item: PerformanceProduct) => centsOf(item.changes[metric].difference);
  const ups = data.items.filter((item) => diff(item) > 0n).sort((a, b) => (diff(b) > diff(a) ? 1 : -1));
  const downs = data.items.filter((item) => diff(item) < 0n).sort((a, b) => (diff(a) > diff(b) ? 1 : -1));
  const byProduct = waterfallByProduct(data.items, data.totals, metric);
  const byComponent = waterfallByComponent(data.components, data.totals, metric);
  const fallback = <p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>;
  return (
    <div className="sl-tab">
      <div className="sl-section-head">
        <div className="sl-lead">
          <strong>So với kỳ trước, {LABELS[metric].toLocaleLowerCase("vi")} {changePhrase(change)}.</strong>
          <p>Các mức tăng và giảm có thể bù trừ nhau. Số liệu này cho biết cái gì thay đổi, chưa cho biết lý do kinh doanh thực tế.</p>
          <Link to={askHref}>Hỏi trợ lý về mục này</Link>
        </div>
        <div className="ai-chips" role="group" aria-label="Bạn muốn xem thay đổi của">
          {(Object.keys(LABELS) as FlowMetric[]).map((key) => (
            <button aria-pressed={metric === key} className={`ai-chip${metric === key ? " active" : ""}`} key={key} onClick={() => onMetric(key)} type="button">{LABELS[key]}</button>
          ))}
        </div>
      </div>

      <section className="sl-section">
        <h3>Sản phẩm nào góp phần vào thay đổi?</h3>
        <p className="sl-section-note">Mỗi thanh là mức thay đổi của một sản phẩm (kỳ này trừ kỳ trước); 5 sản phẩm tăng và 5 sản phẩm giảm nhiều nhất, phần còn lại gộp chung.</p>
        <Suspense fallback={fallback}><WaterfallChart label={`Thay đổi ${LABELS[metric].toLocaleLowerCase("vi")} theo sản phẩm`} steps={byProduct} /></Suspense>
        <div className="sl-groups">
          <Contributors items={ups} metric={metric} onOpen={onOpen} title="Sản phẩm có mức tăng" />
          <Contributors items={downs} metric={metric} onOpen={onOpen} title="Sản phẩm có mức giảm" />
        </div>
      </section>

      <section className="sl-section">
        <h3>Thay đổi đến từ khoản mục nào?</h3>
        <p className="sl-section-note">Đây là cách chia cùng một mức thay đổi theo công thức, không phải nguyên nhân kinh doanh. Không cộng với phần chia theo sản phẩm ở trên.</p>
        <Suspense fallback={fallback}><WaterfallChart label={`Thay đổi ${LABELS[metric].toLocaleLowerCase("vi")} theo khoản mục`} steps={byComponent} /></Suspense>
        <p className="bd-modal-note">{metric === "netRevenue" ? "Doanh thu thuần = tiền hàng − giảm giá − hoàn tiền." : "Lợi nhuận gộp = doanh thu thuần − giá vốn sau hàng trả đủ điều kiện. Đây không phải lợi nhuận ròng."}</p>
      </section>
    </div>
  );
}
