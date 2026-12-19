import { aiInsightsApi, type OrderPreview } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { ErrorBox, money, useLoad } from "@/pages/purchases/shared";
import { formatDate } from "../today/describe-finding";
import type { CartLine } from "./cart";

const qty = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

export const toOrderInputs = (lines: CartLine[]) => lines.map((line) => ({
  id: line.item.id, qty: line.qty, ...(line.changedSupplier && line.supplierId ? { supplierId: line.supplierId } : {}),
}));

function Preview({ lines, busy, error, onBack, onConfirm }: { lines: CartLine[]; busy: boolean; error: string; onBack: () => void; onConfirm: (confirmed: boolean) => void }) {
  const preview = useLoad<OrderPreview>(() => aiInsightsApi.previewOrders(toOrderInputs(lines)), []);
  const data = preview.data;
  const errors = data?.issues.filter((issue) => issue.level === "error") ?? [];
  const covered = data?.issues.filter((issue) => issue.code === "ALREADY_COVERED") ?? [];
  const warnings = data?.issues.filter((issue) => issue.level === "warning" && issue.code !== "ALREADY_COVERED") ?? [];
  return (
    <div className="bd-modal-content rp-review">
      <p className="ai-howto">Kiểm tra lại trước khi tạo. Hệ thống tạo <strong>một đơn đặt mua cho mỗi nhà cung cấp</strong>. Đơn được ghi nhận là <strong>đã đặt và tính vào hàng đang về</strong>. Hệ thống không gửi đơn cho nhà cung cấp, bạn cần liên hệ họ. Bạn vẫn sửa hoặc hủy đơn được ở trang đơn đặt mua khi chưa nhận hàng.</p>
      {preview.loading && <p className="bd-modal-note" role="status">Đang kiểm tra đơn hàng…</p>}
      <ErrorBox error={preview.error} />
      {preview.error && <Button onClick={preview.reload} size="sm" type="button" variant="outline">Kiểm tra lại</Button>}
      {data && <>
        {errors.length > 0 && <div className="bd-notice warning" role="alert"><strong>Chưa thể tạo đơn:</strong><ul>{errors.map((issue) => <li key={`${issue.id}-${issue.message}`}>{issue.message}</li>)}</ul></div>}
        {covered.length > 0 && <div className="bd-notice warning" role="alert"><strong>Hàng đang về hoặc tồn kho đã đủ:</strong><ul>{covered.map((issue) => <li key={`${issue.id}-${issue.message}`}>{issue.message}</li>)}</ul><p>Nếu vẫn muốn đặt thêm, bấm “Vẫn tạo đơn”.</p></div>}
        {warnings.length > 0 && <div className="rp-review-warnings" role="status"><strong>Lưu ý:</strong><ul>{warnings.map((issue) => <li key={`${issue.id}-${issue.message}`}>{issue.message}</li>)}</ul></div>}
        {data.groups.map((group) => (
          <section className="rp-review-group" key={group.supplierId}>
            <header>
              <h4>{group.supplierName ?? "Nhà cung cấp"}</h4>
              <span>{group.lines.length} mặt hàng · Dự kiến giao {formatDate(group.expectedDeliveryDate)}</span>
            </header>
            <div className="bd-table-wrap"><table className="bd-table">
              <thead><tr><th>Sản phẩm</th><th>Số lượng</th><th>Giá nhập</th><th>Thành tiền</th></tr></thead>
              <tbody>{group.lines.map((line) => (
                <tr key={line.id}><td>{line.productName}<br /><small>{line.sku}</small></td><td>{qty(line.qty)}</td><td>{money(line.unitPrice)}</td><td>{money(line.amount)}</td></tr>
              ))}</tbody>
              <tfoot><tr><th colSpan={3}>Tạm tính đơn này</th><th>{money(group.total)}</th></tr></tfoot>
            </table></div>
          </section>
        ))}
        <p className="rp-review-total">Tổng cộng {data.groups.length} đơn đặt mua · <strong>{money(data.total)}</strong> <small>(chưa gồm thuế và phí khác)</small></p>
      </>}
      <ErrorBox error={error} />
      <div className="bd-range-actions">
        <Button disabled={busy} onClick={onBack} type="button" variant="outline">Quay lại chỉnh</Button>
        <Button disabled={busy || !data || !data.canCreate} onClick={() => onConfirm(Boolean(data?.needsConfirmation))} type="button">{busy ? "Đang tạo…" : data?.needsConfirmation ? "Vẫn tạo đơn" : "Tạo đơn đặt mua"}</Button>
      </div>
    </div>
  );
}

export function ReviewDialog({ open, lines, busy, error, onClose, onConfirm }: {
  open: boolean; lines: CartLine[]; busy: boolean; error: string; onClose: () => void; onConfirm: (confirmed: boolean) => void;
}) {
  return (
    <Modal onClose={onClose} open={open} size="insight" title="Xem lại đơn nhập hàng">
      {open && <Preview busy={busy} error={error} lines={lines} onBack={onClose} onConfirm={onConfirm} />}
    </Modal>
  );
}
