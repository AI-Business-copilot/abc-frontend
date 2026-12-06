import { useEffect, useMemo, useRef, useState } from "react";
import { Eye, Search } from "lucide-react";

import type { PerformanceProduct } from "@/api/product-performance";
import type { SalesResults } from "@/api/sales-results";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { FilterField, PaginationSize } from "@/pages/business-data/shared";
import { posMoney } from "../pos-format";
import { groupByCategory, productTags } from "./describe-results";
import { centsOf, changeChip, direction } from "./format";
import { mainReason } from "./profit-bridge";

type SortKey = "revenue" | "profit" | "units" | "change";
type View = "product" | "category";
const SORTS: Record<SortKey, string> = { revenue: "Doanh thu thuần", profit: "Lợi nhuận gộp", units: "Số lượng bán", change: "Mức thay đổi doanh thu" };

const sortValue = (item: PerformanceProduct, key: SortKey): bigint =>
  key === "units" ? BigInt(item.current.unitsSold) : key === "profit" ? centsOf(item.current.grossProfit) : key === "change" ? centsOf(item.changes.netRevenue.difference) : centsOf(item.current.netRevenue);

export function ProductsTab({ data, focusVariant = null, onClearFocus, onOpen }: {
  data: SalesResults;
  /** The variant an alert links to: its product is marked, paged to and scrolled to. */
  focusVariant?: string | null;
  onClearFocus?: () => void;
  onOpen: (item: PerformanceProduct) => void;
}) {
  const [view, setView] = useState<View>("product");
  const [input, setInput] = useState("");
  const [search, setSearch] = useState("");
  const [sort, setSort] = useState<SortKey>("revenue");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);

  const source = useMemo(() => (view === "category" ? groupByCategory(data.items) : data.items), [data.items, view]);
  const rows = useMemo(() => {
    const needle = search.trim().toLocaleLowerCase("vi");
    return source
      .filter((item) => !needle || item.name.toLocaleLowerCase("vi").includes(needle) || (item.category ?? "").toLocaleLowerCase("vi").includes(needle) || item.variants.some((variant) => variant.sku.toLocaleLowerCase("vi").includes(needle)))
      .sort((a, b) => {
        const left = sortValue(a, sort);
        const right = sortValue(b, sort);
        return (left === right ? 0 : left > right ? -1 : 1) || a.name.localeCompare(b.name, "vi") || a.id.localeCompare(b.id);
      });
  }, [source, search, sort]);
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const pageRows = rows.slice((safePage - 1) * pageSize, safePage * pageSize);
  const topRevenue = rows.reduce((max, item) => (centsOf(item.current.netRevenue) > max ? centsOf(item.current.netRevenue) : max), 0n);

  // The product an alert links to is taken to its page and brought to the middle of the screen once, so a refresh of the
  // result does not pull the page back.
  const linked = view === "product" && focusVariant ? data.items.find((item) => item.variants.some((variant) => variant.id === focusVariant)) ?? null : null;
  const linkedId = linked?.id ?? null;
  const linkedSku = linked?.variants.find((variant) => variant.id === focusVariant)?.sku;
  const paged = useRef<string | null>(null);
  const scrolled = useRef<string | null>(null);
  useEffect(() => {
    if (!linkedId || paged.current === linkedId) return;
    const index = rows.findIndex((item) => item.id === linkedId);
    if (index < 0) return;
    paged.current = linkedId;
    setPage(Math.floor(index / pageSize) + 1);
  }, [linkedId, rows, pageSize]);
  useEffect(() => {
    if (!linkedId || scrolled.current === linkedId || paged.current !== linkedId) return;
    const row = document.getElementById(`sl-row-${linkedId}`);
    if (!row) return;
    scrolled.current = linkedId;
    row.scrollIntoView?.({ block: "center", behavior: "smooth" });
  }, [linkedId, safePage, pageRows]);
  const takeOver = () => onClearFocus?.();

  return (
    <div className="sl-tab">
      <div className="sl-section-head">
        <div><h3>Hiệu quả từng {view === "category" ? "nhóm hàng" : "sản phẩm"}</h3><p>Xếp theo kết quả kỳ này. Bấm biểu tượng con mắt để xem xu hướng riêng và từng mã hàng.</p></div>
        <div className="ai-chips" role="group" aria-label="Xem theo">
          <button aria-pressed={view === "product"} className={`ai-chip${view === "product" ? " active" : ""}`} onClick={() => { setView("product"); setPage(1); takeOver(); }} type="button">Sản phẩm</button>
          <button aria-pressed={view === "category"} className={`ai-chip${view === "category" ? " active" : ""}`} onClick={() => { setView("category"); setPage(1); takeOver(); }} type="button">Nhóm hàng</button>
        </div>
      </div>
      {focusVariant && view === "product" && (
        <div className="sl-linked-note" role="status">
          <p>
            {linked
              ? <>Đã đánh dấu <strong>{linked.name}</strong>{linkedSku ? ` (mã ${linkedSku})` : ""} từ cảnh báo. Dòng này gồm cả các mã khác của sản phẩm. Số đã bán ở đây chưa trừ hàng trả nên có thể khác cảnh báo.</>
              : "Sản phẩm trong cảnh báo không phát sinh bán trong hai kỳ này nên không có trong danh sách."}
          </p>
          <button onClick={takeOver} type="button">{linked ? "Bỏ đánh dấu" : "Đóng"}</button>
        </div>
      )}
      <form className="bd-filters" onSubmit={(event) => { event.preventDefault(); setSearch(input); setPage(1); takeOver(); }}>
        <label className="bd-search"><Search aria-hidden="true" size={17} /><input aria-label="Tìm sản phẩm hoặc SKU" maxLength={100} onChange={(event) => setInput(event.target.value)} placeholder="Tìm sản phẩm, nhóm hàng hoặc SKU…" value={input} /></label>
        <Button type="submit" variant="outline">Tìm</Button>
        <FilterField label="Xếp hạng theo"><select onChange={(event) => { setSort(event.target.value as SortKey); setPage(1); takeOver(); }} value={sort}>{(Object.keys(SORTS) as SortKey[]).map((key) => <option key={key} value={key}>{SORTS[key]}</option>)}</select></FilterField>
        <PaginationSize onChange={(value) => { setPageSize(value); setPage(1); }} value={pageSize} />
      </form>
      {pageRows.length ? <>
        <div className="sl-product-list">
          {pageRows.map((item) => {
            const tags = view === "product" ? productTags(item, data.totals, data.lotImpact) : [];
            const reason = view === "product" ? mainReason(item, data.lotImpact) : null;
            const revenue = centsOf(item.current.netRevenue);
            const width = topRevenue > 0n && revenue > 0n ? Number((revenue * 100n) / topRevenue) : 0;
            const isLinked = item.id === linkedId;
            return (
              <article aria-current={isLinked ? "true" : undefined} className={`sl-product${isLinked ? " is-linked" : ""}`} id={`sl-row-${item.id}`} key={item.id}>
                <div className="sl-product-name">
                  <strong>{item.name}</strong>
                  {view === "product" && item.category && <small>{item.category}</small>}
                  {reason && <small className={`sl-reason ${reason.tone}`}>Lý do chính: {reason.label}</small>}
                  {(isLinked || tags.length > 0) && <div className="sl-tags">{isLinked && <span className="sl-linked-chip">Từ cảnh báo</span>}{tags.map((tag) => <span className={`sl-tag ${tag.tone}`} key={tag.id} title={tag.hint}>{tag.label}</span>)}</div>}
                </div>
                <div className="sl-product-units"><strong>{item.current.unitsSold.toLocaleString("vi-VN")} đã bán</strong><small>{item.current.unitsReturned.toLocaleString("vi-VN")} đã trả</small></div>
                <div className="sl-product-revenue">
                  <strong>{posMoney(item.current.netRevenue)}</strong>
                  <i className="sl-bar" style={{ width: `${width}%` }} />
                  <small className={`sl-change ${direction(item.changes.netRevenue)}`}>{changeChip(item.changes.netRevenue)} so với kỳ trước</small>
                </div>
                <div className="sl-product-profit">
                  <strong>{posMoney(item.current.grossProfit)}</strong>
                  <small>{item.current.marginPercent === null ? "Chưa tính được biên lợi nhuận" : `Biên lợi nhuận: ${item.current.marginPercent.replace(".", ",")}%`}</small>
                </div>
                <div className="sl-product-action">
                  {view === "product"
                    ? <button aria-label={`Xem chi tiết ${item.name}`} className="ai-icon-btn" onClick={() => onOpen(item)} title="Xem chi tiết" type="button"><Eye aria-hidden="true" size={18} /></button>
                    : <Button onClick={() => { setView("product"); setInput(item.name); setSearch(item.name); setPage(1); }} size="sm" type="button" variant="outline">Xem sản phẩm</Button>}
                </div>
              </article>
            );
          })}
        </div>
        <div className="bd-pagination"><Pagination onPageChange={setPage} page={safePage} total={rows.length} totalPages={totalPages} /></div>
      </> : <div className="bd-empty-state compact"><h3>{search ? "Không tìm thấy kết quả phù hợp" : "Chưa có sản phẩm trong kết quả"}</h3><p>{search ? "Thử tìm theo tên, nhóm hàng hoặc mã hàng khác." : "Không có sản phẩm nào phát sinh trong hai kỳ."}</p></div>}
      <p className="bd-modal-note">Số đã bán chưa trừ hàng trả; hàng trả và tiền hoàn được tính theo ngày tạo phiếu trả. Giá vốn hoàn lại chỉ tính cho hàng có thể nhập kho và có liên kết đơn bán hợp lệ. Biên lợi nhuận chỉ tính khi doanh thu thuần dương. Tên sản phẩm, nhóm hàng và mã hàng là thông tin hiện tại. Nhãn chỉ là gợi ý để chú ý, dựa trên ngưỡng mặc định.</p>
    </div>
  );
}
