import { Suspense, lazy, useState } from "react";
import { ChevronDown, Search } from "lucide-react";
import { Link } from "react-router-dom";

import type { PerformanceProduct } from "@/api/product-performance";
import { getProductTrend, type SalesResults } from "@/api/sales-results";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { Pagination } from "@/components/ui/pagination";
import { ErrorBox, useLoad } from "@/pages/purchases/shared";
import { posMoney } from "../pos-format";
import { AmountTable } from "./amount-table";
import { METRIC_LABELS, type TrendMetric } from "./chart-data";
import { productTags } from "./describe-results";
import { centsOf, compactMoney } from "./format";
import { EMPTY_IMPACT, impactOf, lotNoteText, productImpact } from "./lot-impact-text";
import { buildProfitBridge, signedMoney } from "./profit-bridge";

const TrendChart = lazy(() => import("./trend-chart").then((module) => ({ default: module.TrendChart })));
const METRICS: TrendMetric[] = ["netRevenue", "grossProfit", "unitsSold"];
const VARIANT_PAGE = 10;

function Variant({ variant }: { variant: PerformanceProduct["variants"][number] }) {
  const [open, setOpen] = useState(false);
  return (
    <section className="performance-variant">
      <button aria-expanded={open} onClick={() => setOpen(!open)} type="button">
        <span><strong>Mã hàng {variant.sku}</strong><small>Đã bán {variant.current.unitsSold.toLocaleString("vi-VN")} · Doanh thu {posMoney(variant.current.netRevenue)}</small></span>
        <ChevronDown aria-hidden="true" size={18} />
      </button>
      {open && <>
        <AmountTable comparison={variant} />
        <p className="sl-variant-action"><Link to={`/app/scenarios?variant=${variant.id}`}>Mô phỏng cho mã này</Link></p>
      </>}
    </section>
  );
}

function Body({ item, data, askHref }: { item: PerformanceProduct; data: SalesResults; askHref: string }) {
  const [metric, setMetric] = useState<TrendMetric>("netRevenue");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const trend = useLoad(() => getProductTrend({ from: data.ranges.current.from, to: data.ranges.current.to }, item.id), [item.id, data.ranges.current.from, data.ranges.current.to]);
  const tags = productTags(item, data.totals, data.lotImpact);
  const lots = productImpact(impactOf(data), item.id);
  // The same factors as the overview, for this product alone.
  const bridge = buildProfitBridge({
    totals: item, items: [item],
    lotImpact: lots ? { loss: lots.loss, vendorReturn: lots.vendorReturn ?? EMPTY_IMPACT.vendorReturn, products: [lots] } : EMPTY_IMPACT,
  });
  const needle = search.trim().toLocaleLowerCase("vi");
  const variants = item.variants.filter((variant) => variant.sku.toLocaleLowerCase("vi").includes(needle));
  const totalPages = Math.max(1, Math.ceil(variants.length / VARIANT_PAGE));
  const safePage = Math.min(page, totalPages);
  return (
    <div className="bd-modal-content sl-drawer">
      <div className="bd-modal-intro"><div><h3>{item.name}</h3>{item.category && <p>{item.category}</p>}</div></div>
      {tags.length > 0 && <div className="sl-tags">{tags.map((tag) => <span className={`sl-tag ${tag.tone}`} key={tag.id} title={tag.hint}>{tag.label} <small>· {tag.hint}</small></span>)}</div>}
      <section className="td-detail-section">
        <h4>Vì sao lãi của sản phẩm thay đổi</h4>
        <p className="bd-modal-note">Lãi còn lại kỳ trước {compactMoney(bridge.before)} → kỳ này {compactMoney(bridge.after)} ({signedMoney(centsOf(bridge.change))}).</p>
        {bridge.factors.length
          ? <ul className="sl-bridge-mini">{bridge.factors.map((factor) => (
            <li className={factor.cents > 0n ? "good" : "bad"} key={factor.key}><span>{factor.label}{factor.text ? ` — ${factor.text.replace(`${item.name}: `, "").replace(`${item.name} `, "")}` : ""}</span><strong>{signedMoney(factor.cents)}</strong></li>
          ))}</ul>
          : <p className="bd-modal-note">Lãi của sản phẩm không đổi giữa hai kỳ.</p>}
      </section>
      <section className="td-detail-section">
        <div className="sl-section-head">
          <h4>Xu hướng của sản phẩm</h4>
          <div className="ai-chips" role="group" aria-label="Chỉ số hiển thị">
            {METRICS.map((key) => <button aria-pressed={metric === key} className={`ai-chip${metric === key ? " active" : ""}`} key={key} onClick={() => setMetric(key)} type="button">{METRIC_LABELS[key]}</button>)}
          </div>
        </div>
        {trend.loading && <p className="bd-modal-note" role="status">Đang tải xu hướng…</p>}
        <ErrorBox error={trend.error} />
        {trend.data && <Suspense fallback={<p className="bd-modal-note" role="status">Đang tải biểu đồ…</p>}><TrendChart metric={metric} trend={trend.data.trend} /></Suspense>}
      </section>
      <section className="td-detail-section">
        <h4>So sánh hai kỳ</h4>
        <AmountTable comparison={item} />
      </section>
      {lots && (lots.lots.length > 0 || lots.loss.current.orders > 0 || lots.loss.previous.orders > 0 || (lots.vendorReturn?.current.slips ?? 0) > 0) && (
        <section className="td-detail-section">
          <h4>Lô cận date, trả NCC và hủy hàng</h4>
          {lots.lots.length > 0 && <ul className="td-basis">{lots.lots.map((lot) => <li key={lot.lotItemId}>{lotNoteText(lot)}.</li>)}</ul>}
          <p className="bd-modal-note">
            Hủy hàng: kỳ này mất {compactMoney(lots.loss.current.value)} ({lots.loss.current.units.toLocaleString("vi-VN")} sản phẩm), kỳ trước {compactMoney(lots.loss.previous.value)}.
            {lots.vendorReturn && lots.vendorReturn.current.units > 0 ? ` Trả NCC kỳ này: ${lots.vendorReturn.current.units.toLocaleString("vi-VN")} sản phẩm, hoàn ${compactMoney(lots.vendorReturn.current.refund)} trên giá vốn ${compactMoney(lots.vendorReturn.current.cost)}.` : ""}
            {" "}Hàng đang cách ly chưa tính. Phần mất này không nằm trong lợi nhuận gộp ở bảng dưới.
          </p>
        </section>
      )}
      <section className="td-detail-section">
        <h4>Theo từng mã hàng</h4>
        {item.variants.length > 1 && <label className="bd-search"><Search aria-hidden="true" size={17} /><input aria-label="Tìm mã hàng trong chi tiết" onChange={(event) => { setSearch(event.target.value); setPage(1); }} placeholder="Tìm mã hàng…" value={search} /></label>}
        {variants.length ? variants.slice((safePage - 1) * VARIANT_PAGE, safePage * VARIANT_PAGE).map((variant) => <Variant key={variant.id} variant={variant} />) : <p className="bd-modal-note">{item.variants.length ? "Không tìm thấy mã hàng phù hợp." : "Không có mã hàng trong kết quả."}</p>}
        {variants.length > VARIANT_PAGE && <div className="bd-pagination"><Pagination onPageChange={setPage} page={safePage} total={variants.length} totalPages={totalPages} /></div>}
      </section>
      <div className="bd-range-actions">
        <Button asChild size="sm" variant="outline"><Link to={`/app/today?q=${encodeURIComponent(item.name)}`}>Xem cảnh báo tồn kho</Link></Button>
        <Button asChild size="sm" variant="outline"><Link to={item.variants.length === 1 ? `/app/scenarios?variant=${item.variants[0].id}` : `/app/scenarios?q=${encodeURIComponent(item.name)}`}>Mô phỏng giá bán</Link></Button>
        <Button asChild size="sm" variant="outline"><Link to={askHref}>Hỏi trợ lý</Link></Button>
      </div>
    </div>
  );
}

export function ProductDrawer({ item, data, askHref, onClose }: { item: PerformanceProduct | null; data: SalesResults; askHref: string; onClose: () => void }) {
  return (
    <Modal onClose={onClose} open={item !== null} size="insight" title="Chi tiết kết quả bán hàng">
      {item && <Body askHref={askHref} data={data} item={item} key={item.id} />}
    </Modal>
  );
}
