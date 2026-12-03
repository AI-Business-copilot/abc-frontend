import { useState } from "react";
import { Link } from "react-router-dom";

import { scrapApi } from "@/api/scrap";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { formatDate } from "@/pages/inventory/scrap/components/scrap-ui";
import { ErrorBox, useLoad } from "@/pages/purchases/shared";
import { shelfLocationText } from "@/types/shelf";
import { expiryText, handlingLabel, kindLabel, lotLink, nextStep, summaryText } from "./expired-lots-text";

const PAGE_SIZE = 10;

/**
 * The expired lots still in stock, for the staff. It reads the lots themselves, not an analysis
 * run, so it is as current as the lot list and needs no analysis permission.
 */
export function ExpiredLotsPanel() {
  const [page, setPage] = useState(1);
  const list = useLoad(() => scrapApi.getLotAttention({ skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }), [page]);
  const data = list.data;
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  return (
    <section aria-labelledby="td-expired-title" className="td-expired">
      <h2 id="td-expired-title">Lô hàng đã hết hạn cần xử lý</h2>
      <ErrorBox error={list.error} />
      {list.loading && !data && <p className="bd-range-caption" role="status">Đang tải danh sách lô hàng…</p>}
      {data && (
        <>
          <p className="td-expired-summary">{summaryText(data.summary)}</p>
          {data.items.length === 0 ? (
            <div className="bd-empty-state compact"><h3>Không có lô hàng nào cần xử lý</h3><p>Khi có lô hết hạn còn tồn, lô đó sẽ hiện ở đây.</p></div>
          ) : (
            <div className="td-cards">
              {data.items.map((item) => (
                <article className={`td-card ${item.kind === "EXPIRED" ? "sev-critical" : "sev-high"}`} key={item.lotItemId}>
                  <header className="td-card-head">
                    <div className="td-card-product">
                      <strong>{item.productName}</strong>
                      <small>{item.sku} · Lô {item.lotNumber}</small>
                    </div>
                    <div className="td-card-badges">
                      <span className={`td-chip ${item.handling === "PENDING" ? "status-acknowledged" : item.handling === "REDO" ? "stale" : ""}`}>{handlingLabel(item)}</span>
                      <span className={`ai-sev ${item.kind === "EXPIRED" ? "ai-sev-critical" : "ai-sev-high"}`}>{kindLabel(item)}</span>
                    </div>
                  </header>
                  <h3>{expiryText(item)}</h3>
                  <dl className="td-facts">
                    <div><dt>Hạn dùng</dt><dd>{formatDate(item.expirationDate)}</dd></div>
                    <div><dt>Số lượng còn</dt><dd>{item.quantity.toLocaleString("vi-VN")}</dd></div>
                    <div><dt>Vị trí</dt><dd>{shelfLocationText(item.shelfCell)}</dd></div>
                  </dl>
                  <p className="td-todo"><strong>Cần làm:</strong> {nextStep(item)}.</p>
                  <footer className="td-card-actions">
                    <Button asChild size="sm"><Link to={lotLink(item)}>Xem lô hàng</Link></Button>
                    {item.scrapOrder && (
                      <Button asChild size="sm" variant="outline"><Link to={`/inventory/scrap/${item.scrapOrder.id}`}>Xem phiếu {item.scrapOrder.scrapCode}</Link></Button>
                    )}
                  </footer>
                </article>
              ))}
            </div>
          )}
          {data.total > PAGE_SIZE && <div className="bd-pagination"><Pagination onPageChange={setPage} page={page} total={data.total} totalPages={totalPages} /></div>}
        </>
      )}
    </section>
  );
}
