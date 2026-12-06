import { Suspense, lazy } from "react";
import { AlertTriangle, Eye, Info, TrendingUp } from "lucide-react";
import { Link } from "react-router-dom";

import type { PerformanceProduct } from "@/api/product-performance";
import type { LotImpact, SalesResults } from "@/api/sales-results";
import { waterfallByComponent, waterfallByProduct, type FlowMetric } from "./chart-data";
import { describeResults } from "./describe-results";
import { KpiCards } from "./kpi-cards";
import { Composition } from "./overview-tab";
import { centsOf, changePhrase, compactMoney, fromCents } from "./format";
import { hasLotNotes, impactOf, lotNoteText, productImpact, productImpactLine } from "./lot-impact-text";

const WaterfallChart = lazy(() => import("./waterfall-chart").then((module) => ({ default: module.WaterfallChart })));
const LABELS: Record<FlowMetric, string> = { netRevenue: "Doanh thu thuần", grossProfit: "Lợi nhuận gộp" };

function Contributors({ title, items, metric, onOpen, impact }: { title: string; items: PerformanceProduct[]; metric: FlowMetric; onOpen: (item: PerformanceProduct) => void; impact?: LotImpact }) {
  const total = items.reduce((sum, item) => sum + centsOf(item.changes[metric].difference), 0n);
  const sign = (value: string) => (centsOf(value) > 0n ? `+${compactMoney(value)}` : `-${compactMoney(value.slice(1))}`);
  return (
    <section className="sl-contributors">
      <h4>{title}</h4>
      <p>{items.length ? `Tổng của nhóm: ${sign(fromCents(total))}` : "Không có sản phẩm trong nhóm này."}</p>
      <ul>{items.slice(0, 5).map((item) => (
        <li key={item.id}>
          <span>
            {item.name}
            {impact && hasLotNotes(productImpact(impact, item.id)) && <small className="sl-lot-note"> · {productImpactLine(productImpact(impact, item.id)!)}</small>}
          </span><strong>{sign(item.changes[metric].difference)}</strong>
          <button aria-label={`Xem chi tiết ${item.name}`} className="ai-icon-btn" onClick={() => onOpen(item)} title="Xem chi tiết" type="button"><Eye aria-hidden="true" size={16} /></button>
        </li>
      ))}</ul>
      {items.length > 5 && <p>Các sản phẩm còn lại ({items.length - 5}): <strong>{sign(fromCents(items.slice(5).reduce((sum, item) => sum + centsOf(item.changes[metric].difference), 0n)))}</strong></p>}
    </section>
  );
}

export function WhyTab({ data, days, metric, onMetric, onOpen, askHref }: {
  data: SalesResults; days: number; metric: FlowMetric; onMetric: (metric: FlowMetric) => void; onOpen: (item: PerformanceProduct) => void; askHref: string;
}) {
  const summary = describeResults(data, days);
  const change = data.totals.changes[metric];
  const diff = (item: PerformanceProduct) => centsOf(item.changes[metric].difference);
  const ups = data.items.filter((item) => diff(item) > 0n).sort((a, b) => (diff(b) > diff(a) ? 1 : -1));
  const downs = data.items.filter((item) => diff(item) < 0n).sort((a, b) => (diff(a) > diff(b) ? 1 : -1));
  const byProduct = waterfallByProduct(data.items, data.totals, metric);
  const byComponent = waterfallByComponent(data.components, data.totals, metric);
  const fallback = <p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>;
  const impact = impactOf(data);
  const lotProducts = impact.products.filter((product) => product.lots.length > 0 || centsOf(product.loss.current.value) > 0n || (product.vendorReturn && centsOf(product.vendorReturn.current.loss) !== 0n));
  return (
    <div className="sl-tab">
      {summary.highlights.length > 0 && (
        <section aria-labelledby="sl-notes-title" className="sl-headline">
          <h3 id="sl-notes-title">Điểm đáng chú ý</h3>
          <ul aria-label="Điểm đáng chú ý">
            {summary.highlights.map((item) => (
              <li className={item.tone} key={item.id}>
                {item.tone === "good" ? <TrendingUp aria-hidden="true" size={15} /> : item.tone === "bad" ? <AlertTriangle aria-hidden="true" size={15} /> : <Info aria-hidden="true" size={15} />}
                <span>{item.text}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      <KpiCards data={data} />
      <Composition data={data} />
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
          <Contributors impact={impact} items={downs} metric={metric} onOpen={onOpen} title="Sản phẩm có mức giảm" />
        </div>
      </section>

      {lotProducts.length > 0 && (
        <section className="sl-section">
          <h3>Lô hàng cận date ảnh hưởng đến bán hàng</h3>
          <p className="sl-section-note">
            Lô đến mốc xử lý cận date thì không bán tiếp mà trả nhà cung cấp hoặc cách ly, nên doanh số của sản phẩm có thể giảm
            dù nhu cầu không đổi. Phần mất gồm hàng đã hủy theo phiếu được duyệt và phần giá vốn NCC không hoàn khi trả hàng; hàng đang cách ly chưa tính.
          </p>
          <ul className="sl-lot-impact">
            {lotProducts.map((product) => {
              const item = data.items.find((entry) => entry.id === product.productId);
              const lossNow = centsOf(product.loss.current.value) > 0n;
              const vendorNow = product.vendorReturn && centsOf(product.vendorReturn.current.loss) > 0n ? product.vendorReturn.current : null;
              return (
                <li key={product.productId}>
                  <div className="sl-lot-impact-head">
                    <strong>{product.productName}</strong>
                    {item && <span className={centsOf(item.changes.netRevenue.difference) < 0n ? "sl-change down" : "sl-change up"}>Doanh thu {changePhrase(item.changes.netRevenue)}</span>}
                    {lossNow && <span className="sl-change down">Hủy hàng mất {compactMoney(product.loss.current.value)}</span>}
                    {vendorNow && <span className="sl-change down">Trả NCC mất {compactMoney(vendorNow.loss)}</span>}
                    {item && <button aria-label={`Xem chi tiết ${product.productName}`} className="ai-icon-btn" onClick={() => onOpen(item)} title="Xem chi tiết" type="button"><Eye aria-hidden="true" size={16} /></button>}
                  </div>
                  <ul>{product.lots.map((lot) => <li key={lot.lotItemId}>{lotNoteText(lot)}</li>)}</ul>
                </li>
              );
            })}
          </ul>
          <p className="bd-modal-note"><Link to="/inventory/lots">Xem danh sách lô hàng</Link></p>
        </section>
      )}

      <section className="sl-section">
        <h3>Thay đổi đến từ khoản mục nào?</h3>
        <p className="sl-section-note">Đây là cách chia cùng một mức thay đổi theo công thức, không phải nguyên nhân kinh doanh. Không cộng với phần chia theo sản phẩm ở trên.</p>
        <Suspense fallback={fallback}><WaterfallChart label={`Thay đổi ${LABELS[metric].toLocaleLowerCase("vi")} theo khoản mục`} steps={byComponent} /></Suspense>
        <p className="bd-modal-note">{metric === "netRevenue" ? "Doanh thu thuần = tiền hàng − giảm giá − hoàn tiền." : "Lợi nhuận gộp = doanh thu thuần − giá vốn sau hàng trả đủ điều kiện. Đây không phải lợi nhuận ròng."}</p>
      </section>
    </div>
  );
}
