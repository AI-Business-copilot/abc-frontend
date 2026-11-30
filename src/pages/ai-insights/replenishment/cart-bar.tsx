import { AlertTriangle, ShoppingCart } from "lucide-react";

import { Button } from "@/components/ui/button";
import { money } from "@/pages/purchases/shared";
import type { CartLine, SupplierGroup } from "./cart";
import { groupBySupplier, violatesSupplierTerms } from "./cart";

export const MAX_DRAFT_LINES = 200;

/** Reasons the owner cannot review the order yet; empty means the cart is ready. */
export function cartBlockers(lines: CartLine[], forecastReady: boolean): string[] {
  const blockers: string[] = [];
  if (!forecastReady) blockers.push("Dự báo chưa cập nhật; hãy phân tích lại trước khi tạo đơn nháp.");
  if (lines.length > MAX_DRAFT_LINES) blockers.push(`Chọn tối đa ${MAX_DRAFT_LINES} mặt hàng mỗi lần tạo đơn nháp.`);
  if (lines.some((line) => line.supplierId === null)) blockers.push("Một số mặt hàng đã chọn chưa có nhà cung cấp. Hãy bỏ chọn hoặc chọn nhà cung cấp.");
  const invalid = lines.filter(violatesSupplierTerms);
  if (invalid.length) blockers.push(`${invalid.map((line) => line.item.sku).join(", ")}: số lượng chưa đúng điều kiện đặt hàng của nhà cung cấp đã chọn.`);
  return blockers;
}

export function CartBar({ lines, hiddenCount, forecastReady, busy, onReview, onClear }: {
  lines: CartLine[]; hiddenCount: number; forecastReady: boolean; busy: boolean; onReview: () => void; onClear: () => void;
}) {
  if (!lines.length) return null;
  const groups: SupplierGroup[] = groupBySupplier(lines);
  const suppliers = groups.filter((group) => group.supplierId !== null).length;
  const total = lines.reduce((sum, line) => sum + line.amount, 0);
  const blockers = cartBlockers(lines, forecastReady);
  return (
    <aside aria-label="Giỏ nhập hàng" className="rp-cart">
      <div className="rp-cart-summary">
        <ShoppingCart aria-hidden="true" size={18} />
        <div>
          <strong>Đã chọn {lines.length} mặt hàng{suppliers > 0 ? ` · ${suppliers} nhà cung cấp` : ""} · Tạm tính {money(total)}{hiddenCount > 0 ? ` (gồm ${hiddenCount} mặt hàng đang bị lọc)` : ""}</strong>
          <small>Theo giá nhà cung cấp, chưa gồm phí khác. Đơn nháp chỉ trở thành đơn đặt hàng khi bạn xác nhận.</small>
        </div>
      </div>
      {blockers.length > 0 && <ul className="rp-cart-blockers">{blockers.map((text) => <li key={text}><AlertTriangle aria-hidden="true" size={13} /> {text}</li>)}</ul>}
      <div className="rp-cart-actions">
        <Button disabled={busy} onClick={onClear} size="sm" type="button" variant="ghost">Bỏ chọn tất cả</Button>
        <Button disabled={busy || blockers.length > 0} onClick={onReview} type="button">Xem lại và tạo đơn nháp</Button>
      </div>
    </aside>
  );
}
