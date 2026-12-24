import { useState } from "react";
import { RotateCcw, Search } from "lucide-react";
import { Link } from "react-router-dom";
import { purchasesApi, type ReorderPeriod, type ReorderPreview, type ReorderReview } from "@/api/purchases";
import { PurchaseDialog } from "./purchase-dialog";
import { date, Empty, ErrorBox, Field, money, Pager, Status, useAction, useLoad } from "./shared";

const periods: { value: ReorderPeriod; label: string }[] = [
  { value: "week", label: "1 tuần" }, { value: "month", label: "1 tháng" },
  { value: "quarter", label: "1 quý" }, { value: "half_year", label: "6 tháng" }, { value: "year", label: "1 năm" },
];

export function ReorderDialog({ onClose, onSelect }: { onClose: () => void; onSelect: (preview: ReorderPreview) => void }) {
  const [period, setPeriod] = useState<ReorderPeriod>("month");
  const [search, setSearch] = useState("");
  const [term, setTerm] = useState("");
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState("");
  const action = useAction();
  const result = useLoad(() => purchasesApi.reorderCandidates({ period, search: term, page }), [period, term, page]);
  return <PurchaseDialog title="Đặt lại từ đơn cũ" description="Tạo một lần mua thêm bằng cách sao chép toàn bộ số lượng đã đặt của các SKU còn cung cấp. Kiểm tra hàng chờ nhập và giá chào đang lưu trước khi lưu nháp." className="purchase-reorder-dialog" busy={action.busy} onClose={onClose}>
    <fieldset disabled={action.busy}>
      <div className="purchase-reorder-periods" role="group" aria-label="Khoảng thời gian đơn cũ">
        {periods.map(option => <button type="button" key={option.value} aria-pressed={period === option.value} className={period === option.value ? "purchase-primary" : ""} onClick={() => { setPeriod(option.value); setPage(1); action.setError(""); }}>{option.label}</button>)}
      </div>
      <form className="purchase-filters" onSubmit={event => { event.preventDefault(); setTerm(search.trim()); setPage(1); action.setError(""); }}>
        <Field label="Tìm đơn cũ"><input maxLength={255} value={search} onChange={event => setSearch(event.target.value)} placeholder="Mã đơn, nhà cung cấp hoặc SKU" /></Field>
        <button type="submit"><Search size={16} aria-hidden="true" /> Tìm kiếm</button>
      </form>
      {result.data && <p className="purchase-hint" aria-live="polite">{result.data.pagination.total} đơn · Từ {date(result.data.from)} đến {date(result.data.to)}</p>}
      <ErrorBox error={result.error || action.error} />
      {result.error && <button type="button" onClick={result.reload}>Thử lại</button>}
      {result.loading ? <Empty>Đang tải đơn có thể đặt lại…</Empty> : result.data && <>
        <div className="purchase-table"><table><thead><tr><th>Mã đơn / Ngày đặt</th><th>Nhà cung cấp</th><th>Trạng thái</th><th>Sản phẩm</th><th>Giá trị đơn cũ</th><th>Thao tác</th></tr></thead>
          <tbody>{result.data.items.map(order => <tr key={order.id}>
            <td><strong>{order.poCode}</strong><small>{date(order.orderDate)}</small></td><td>{order.supplier.name}</td>
            <td><Status value={order.status} /></td><td>{order.itemCount} SKU<small>Đã đặt {order.orderedQty} sản phẩm</small>{order.remainingQty > 0 && <small className="purchase-line-warning">Còn chờ giao {order.remainingQty}</small>}</td><td>{money(order.orderedAmount)}</td>
            <td><button type="button" className="purchase-reorder-button" disabled={action.busy} aria-label={`Đặt lại đơn ${order.poCode}`} onClick={() => void action.run(async () => {
              setSelectedId(order.id);
              const preview = await purchasesApi.reorderPreview(order.id);
              if (!preview.items.length && !preview.existingDraftCount) throw new Error(`Không còn sản phẩm hợp lệ để đặt lại. ${preview.excluded.map(item => `${item.sku}: ${item.reason}`).join(" ")}`);
              onSelect(preview);
            })}><RotateCcw size={15} aria-hidden="true" />{action.busy && selectedId === order.id ? "Đang chuẩn bị…" : "Đặt lại"}</button></td>
          </tr>)}</tbody></table>
          {!result.data.items.length && <Empty>Không có đơn phù hợp. Chọn khoảng thời gian dài hơn hoặc đổi từ khóa. Đơn nháp, đơn đã hủy và NCC ngừng hợp tác không nằm trong danh sách.</Empty>}
        </div>
        <Pager data={result.data} page={page} setPage={setPage} />
      </>}
    </fieldset>
  </PurchaseDialog>;
}

export type ReorderAcknowledgements = Omit<ReorderReview, "reviewFingerprint">;
export function emptyReorderAcknowledgements(): ReorderAcknowledgements {
  return { acknowledgeExcluded: false, acknowledgeOpenOrders: false, allowAdditionalDraft: false, reviewedPrices: false, reviewedVariantIds: [] };
}

type ReorderItem = ReorderPreview["items"][number];
function quoteLabel(item: ReorderItem) {
  const quote = item.catalogQuote;
  return quote.purchasePrice != null && quote.purchaseUnit && quote.unitsPerPurchase
    ? `${money(quote.purchasePrice)} / ${quote.purchaseUnit} (${quote.unitsPerPurchase} ${item.baseUnit || "sản phẩm"})`
    : `${money(quote.supplyPrice)} / ${item.baseUnit || "sản phẩm"}`;
}

export function ReorderNotice({ preview, review, busy, onReviewChange, onRefresh }: {
  preview: ReorderPreview; review: ReorderAcknowledgements; busy: boolean;
  onReviewChange: (patch: Partial<ReorderAcknowledgements>) => void; onRefresh: () => void;
}) {
  const changed = preview.items.filter(item => item.priceChanged).length;
  return <section className="purchase-reorder-notice" aria-label="Thông tin đặt lại đơn mua">
    <strong>Đặt lại từ {preview.source.poCode} · {date(preview.source.orderDate)}</strong>
    <p>Đây là lần mua thêm: sao chép toàn bộ số lượng đã đặt của các SKU còn cung cấp, sau đó bạn chỉnh theo nhu cầu. Đơn gốc có {preview.source.itemCount} SKU, đã đặt {preview.source.orderedQty} sản phẩm{preview.source.remainingQty > 0 ? ` và còn ${preview.source.remainingQty} sản phẩm đang chờ giao` : ""}.</p>
    <p>Giá chào đang lưu là thông tin tham khảo từ danh mục NCC. Kiểm tra ngày cập nhật và đối chiếu với NCC cho lần mua này.</p>
    <fieldset disabled={busy}>
      {!!preview.existingDraftCount && <div className="purchase-reorder-warning" role="status">
        <strong>Đã có {preview.existingDraftCount} đơn nháp từ đơn gốc này</strong>
        <ul>{preview.existingDrafts.map(draft => <li key={draft.id}><Link to={`/purchases/${draft.id}/edit`}>Mở bản nháp {draft.poCode}</Link> · {date(draft.orderDate)}</li>)}</ul>
        {preview.existingDraftCount > preview.existingDrafts.length && <p>Đang hiển thị {preview.existingDrafts.length} bản nháp gần nhất.</p>}
        <label className="purchase-reorder-check"><input type="checkbox" checked={review.allowAdditionalDraft} onChange={event => onReviewChange({ allowAdditionalDraft: event.target.checked })} /><span>Tôi chủ động tạo thêm một đơn nháp mới từ đơn gốc này.</span></label>
      </div>}
      {!!preview.openOrderCount && <div className="purchase-reorder-warning" role="status">
        <strong>NCC đang có {preview.openOrderCount} đơn chờ giao</strong>
        <ul>{preview.openOrders.map(order => <li key={order.id}><Link to={`/purchases/${order.id}`}>{order.poCode}</Link> · Còn chờ {order.remainingQty} sản phẩm</li>)}</ul>
        {preview.openOrderCount > preview.openOrders.length && <p>Đang hiển thị {preview.openOrders.length} đơn gần nhất.</p>}
        <label className="purchase-reorder-check"><input type="checkbox" checked={review.acknowledgeOpenOrders} onChange={event => onReviewChange({ acknowledgeOpenOrders: event.target.checked })} /><span>Tôi đã xem các đơn còn chờ giao và vẫn muốn mua thêm.</span></label>
      </div>}
      {!!preview.excluded.length && <div className="purchase-reorder-warning" role="status">
        <strong>Đơn gốc có {preview.source.itemCount} SKU; {preview.items.length} SKU còn đặt được, {preview.excluded.length} SKU bị bỏ:</strong>
        <ul>{preview.excluded.map(item => <li key={item.variantId}>{item.sku}: {item.reason}</li>)}</ul>
        <label className="purchase-reorder-check"><input type="checkbox" checked={review.acknowledgeExcluded} onChange={event => onReviewChange({ acknowledgeExcluded: event.target.checked })} /><span>Tôi đồng ý lập đơn mới với các SKU còn cung cấp và đã xem danh sách bị bỏ.</span></label>
      </div>}
      {!preview.items.length && <p className="purchase-line-warning">Không còn SKU hợp lệ để đặt lại. Bạn có thể mở bản nháp đã có hoặc đóng form và tạo đơn mua mới.</p>}
      <details><summary>Đối chiếu giá chào đang lưu · {changed} SKU thay đổi giá cùng quy cách</summary>
        <div className="purchase-table"><table><thead><tr><th>SKU</th><th>Giá đơn cũ</th><th>Giá chào đang lưu</th><th>Cập nhật ngày</th><th>Cần xử lý</th></tr></thead><tbody>{preview.items.map(item => <tr key={item.variantId}>
          <td>{item.sku}</td><td>{money(item.previousPrice)} / {item.purchaseUnit || item.baseUnit || "sản phẩm"}{!!item.extraQty && <small>Giá lẻ cũ: {money(item.previousExtraPrice ?? "0")}</small>}</td>
          <td>{quoteLabel(item)}{!!item.extraQty && <small>Giá lẻ đang lưu: {money(item.loosePrice)}</small>}</td><td>{date(item.priceUpdatedAt)}</td>
          <td>{item.requiresPriceReview ? "Nhập/chọn lại giá và xác nhận quy cách" : item.priceChanged ? "Giá đã thay đổi" : "Cùng giá đơn cũ"}</td>
        </tr>)}</tbody></table></div>
      </details>
      {!!preview.warnings.length && <details open><summary>Cần kiểm tra trước khi lưu</summary><ul>{preview.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></details>}
      <label className="purchase-reorder-check"><input type="checkbox" checked={review.reviewedPrices} onChange={event => onReviewChange({ reviewedPrices: event.target.checked })} /><span>Tôi đã đối chiếu giá với NCC và kiểm tra giá dùng cho lần mua này.</span></label>
      <button type="button" disabled={busy} onClick={onRefresh}>Cập nhật thông tin đối chiếu</button>
      <small className="purchase-reorder-refresh-hint">Cập nhật lại sẽ giữ số lượng, quy cách và giá bạn đang nhập, bỏ SKU không còn hợp lệ và yêu cầu xác nhận lại.</small>
    </fieldset>
  </section>;
}

export function ReorderLineContext({ item, reviewed, onReviewedChange }: {
  item: ReorderItem | undefined; reviewed: boolean; onReviewedChange: (checked: boolean) => void;
}) {
  if (!item) return null;
  return <div className="purchase-reorder-line-context">
    <dl><div><dt>Tồn hiện tại</dt><dd>{item.onHand} {item.baseUnit || "sản phẩm"}</dd></div><div><dt>Đang chờ nhập · mọi NCC</dt><dd>{item.incomingQty} {item.baseUnit || "sản phẩm"}</dd></div><div><dt>Số lượng đặt ở đơn gốc</dt><dd>{item.orderedQty} {item.baseUnit || "sản phẩm"}</dd></div></dl>
    <p>Giá chào đang lưu: <strong>{quoteLabel(item)}</strong> · Cập nhật {date(item.priceUpdatedAt)}</p>
    {item.requiresPriceReview && <label className="purchase-reorder-check"><input type="checkbox" checked={reviewed} onChange={event => onReviewedChange(event.target.checked)} /><span>Tôi đã chọn/nhập lại giá và kiểm tra quy cách của {item.sku} cho lần mua này.</span></label>}
  </div>;
}
