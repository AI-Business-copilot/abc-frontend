import { useState } from "react";
import { Link } from "react-router-dom";

import { scrapApi } from "@/api/scrap";
import { Button } from "@/components/ui/button";
import { Pagination } from "@/components/ui/pagination";
import { usePermissions } from "@/hooks/use-permissions";
import { progressBrief, quarantineButtonText, termsBrief } from "@/lib/lot-handling-text";
import { LotHandlingOverview, QuarantineDialog } from "@/pages/inventory/scrap/components/lot-handling";
import { Modal } from "@/pages/inventory/scrap/components/scrap-ui";
import type { LotAttentionItem } from "@/types/scrap";
import { formatDate } from "@/pages/inventory/scrap/components/scrap-ui";
import { ErrorBox, useLoad } from "@/pages/purchases/shared";
import { shelfLocationText } from "@/types/shelf";
import { expiryText, handlingLabel, kindLabel, lotLink, nextStep, offersQuarantine, returnLink, summaryText } from "./expired-lots-text";

const PAGE_SIZE = 10;

/**
 * The lots the staff have to deal with: expired lots still in stock, and lots at their near-expiry mark that go back to
 * the supplier or are quarantined. It reads the lots themselves, not an analysis
 * run, so it is as current as the lot list and needs no analysis permission.
 */
export function ExpiredLotsPanel() {
  const [page, setPage] = useState(1);
  const [quarantining, setQuarantining] = useState<LotAttentionItem | null>(null);
  const [viewing, setViewing] = useState<LotAttentionItem | null>(null);
  const [message, setMessage] = useState("");
  const { can, isOwner } = usePermissions();
  const canQuarantineLots = can("inventory.scrap.create");
  const canReturnVendor = isOwner || can("vendor_returns.create");
  const list = useLoad(() => scrapApi.getLotAttention({ skip: (page - 1) * PAGE_SIZE, take: PAGE_SIZE }), [page]);
  const data = list.data;
  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  return (
    <section aria-labelledby="td-expired-title" className="td-expired">
      <h2 id="td-expired-title">Lô hàng cần xử lý</h2>
      <ErrorBox error={list.error} />
      {message && <p className="td-expired-summary" role="status">{message}</p>}
      {list.loading && !data && <p className="bd-range-caption" role="status">Đang tải danh sách lô hàng…</p>}
      {data && (
        <>
          <p className="td-expired-summary">{summaryText(data.summary)}</p>
          {data.items.length === 0 ? (
            <div className="bd-empty-state compact"><h3>Không có lô hàng nào cần xử lý</h3><p>Khi có lô hết hạn còn tồn hoặc lô đến mốc cận date, lô đó sẽ hiện ở đây.</p></div>
          ) : (
            <div className="td-cards">
              {data.items.map((item) => {
                const toSupplier = canReturnVendor ? returnLink(item) : null;
                return (
                <article className={`td-card ${item.kind === "EXPIRED" ? "sev-critical" : "sev-high"}`} key={item.lotItemId}>
                  <header className="td-card-head">
                    <div className="td-card-product">
                      <strong>{item.productName}</strong>
                      <small>{item.sku} · Lô {item.lotNumber}</small>
                    </div>
                    <div className="td-card-badges">
                      <span className={`td-chip ${item.handling === "PENDING" || item.lotHandling?.nextAction === "WAIT_RETURN" ? "status-acknowledged" : item.handling === "REDO" ? "stale" : ""}`}>{handlingLabel(item)}</span>
                      <span className={`ai-sev ${item.kind === "EXPIRED" ? "ai-sev-critical" : "ai-sev-high"}`}>{kindLabel(item)}</span>
                    </div>
                  </header>
                  <h3>{expiryText(item)}</h3>
                  <dl className="td-facts">
                    <div><dt>Hạn dùng</dt><dd>{formatDate(item.expirationDate)}</dd></div>
                    <div><dt>Số lượng còn</dt><dd>{item.quantity.toLocaleString("vi-VN")}</dd></div>
                    <div><dt>Vị trí</dt><dd>{shelfLocationText(item.shelfCell)}</dd></div>
                    {item.kind === "AT_MARK" && item.lotHandling && <div><dt>Đã cách ly</dt><dd>{item.lotHandling.quarantined.toLocaleString("vi-VN")}/{item.lotHandling.stock.toLocaleString("vi-VN")}{item.lotHandling.defective ? ` (${item.lotHandling.defective.toLocaleString("vi-VN")} lỗi)` : ""}</dd></div>}
                    {item.kind === "AT_MARK" && (item.lotHandling?.returned?.quantity ?? 0) > 0 && <div><dt>Đã trả NCC</dt><dd>{item.lotHandling!.returned!.quantity.toLocaleString("vi-VN")} ({item.lotHandling!.returned!.slips} phiếu)</dd></div>}
                  </dl>
                  {item.kind === "AT_MARK" && item.lotHandling && <p className="td-todo">{termsBrief(item.lotHandling.return)}. {progressBrief(item.lotHandling)}.</p>}
                  <p className="td-todo"><strong>Cần làm:</strong> {nextStep(item)}.</p>
                  <footer className="td-card-actions">
                    {toSupplier && <Button asChild size="sm"><Link to={toSupplier}>Tạo phiếu trả NCC</Link></Button>}
                    {canQuarantineLots && offersQuarantine(item) && (
                      <Button onClick={() => setQuarantining(item)} size="sm" variant={toSupplier ? "outline" : "default"}>
                        {quarantineButtonText(item.lotHandling, "Xác nhận cách ly")}
                      </Button>
                    )}
                    {item.kind === "AT_MARK" && item.lotHandling && <Button onClick={() => setViewing(item)} size="sm" type="button" variant="outline">Chi tiết xử lý</Button>}
                    <Button asChild size="sm" variant={toSupplier || offersQuarantine(item) ? "outline" : "default"}><Link to={lotLink(item)}>Xem lô hàng</Link></Button>
                    {item.scrapOrder && (
                      <Button asChild size="sm" variant="outline"><Link to={`/inventory/scrap/${item.scrapOrder.id}`}>Xem phiếu {item.scrapOrder.scrapCode}</Link></Button>
                    )}
                  </footer>
                </article>
                );
              })}
            </div>
          )}
          {data.total > PAGE_SIZE && <div className="bd-pagination"><Pagination onPageChange={setPage} page={page} total={data.total} totalPages={totalPages} /></div>}
        </>
      )}
      {quarantining?.lotHandling && (
        <QuarantineDialog
          handling={quarantining.lotHandling}
          lot={{ id: quarantining.lotItemId, lotId: quarantining.lotId, lotNumber: quarantining.lotNumber, sku: quarantining.sku }}
          onClose={() => setQuarantining(null)}
          onDone={(text) => { setQuarantining(null); setMessage(text); list.reload(); }}
        />
      )}
      {viewing && (
        <Modal
          footer={<Button onClick={() => setViewing(null)} type="button" variant="outline">Đóng</Button>}
          onClose={() => setViewing(null)}
          size="wide"
          title={`Xử lý lô ${viewing.lotNumber} · ${viewing.sku}`}
        >
          <LotHandlingOverview canEditPolicy={can("inventory.receive")} handling={viewing.lotHandling} lotId={viewing.lotId} lotItemId={viewing.lotItemId} />
        </Modal>
      )}
    </section>
  );
}
