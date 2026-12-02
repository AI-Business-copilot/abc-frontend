import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Link } from "react-router-dom";

import { aiInsightsApi, type ReplenishmentItem, type ReplenishmentSupplierOption } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { ErrorBox, money, useLoad } from "@/pages/purchases/shared";
import { SeverityBadge } from "../today/finding-card";
import { formatDate } from "../today/describe-finding";
import { cartLines, lineWarnings, quantityForSupplier, type CartEntry } from "./cart";
import { replenishmentSituation } from "./explain-replenishment";

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const detailNum = (item: ReplenishmentItem, key: string) => (typeof item.details[key] === "number" ? (item.details[key] as number) : null);

function SupplierChooser({ item, current, onPick }: { item: ReplenishmentItem; current: string | null; onPick: (option: ReplenishmentSupplierOption) => void }) {
  const options = useLoad(() => aiInsightsApi.replenishmentSuppliers(item.id), [item.id]);
  if (options.loading) return <p className="bd-modal-note" role="status">Đang tải nhà cung cấp…</p>;
  if (options.error) return <ErrorBox error={options.error} />;
  const list = options.data?.items ?? [];
  if (!list.length) return <p className="bd-modal-note">Chưa có nhà cung cấp nào bán mặt hàng này. <Link to="/purchases/suppliers">Thêm nhà cung cấp</Link></p>;
  return (
    <fieldset className="rp-suppliers">
      <legend>Chọn nhà cung cấp cho {item.productName}</legend>
      {list.map((option) => (
        <label key={option.supplierId}>
          <input checked={current === option.supplierId} name={`supplier-${item.id}`} onChange={() => onPick(option)} type="radio" />
          <span>
            <strong>{option.supplierName}</strong>{option.isSuggested ? " · được gợi ý" : option.isPreferred ? " · ưu tiên" : ""}
            <small>{money(option.supplyPrice)}/sản phẩm · tối thiểu {fmt(option.minOrderQty)}{option.orderMultiple > 1 ? ` · bội số ${fmt(option.orderMultiple)}` : ""}{option.leadTimeDays !== null ? ` · giao ${fmt(option.leadTimeDays)} ngày` : ""}</small>
          </span>
        </label>
      ))}
    </fieldset>
  );
}

export function ItemCard({ item, entry, canOrder, forecastReady, busy, onToggle, onQty, onSupplier, onOpen }: {
  item: ReplenishmentItem; entry: CartEntry | undefined; canOrder: boolean; forecastReady: boolean; busy: boolean;
  onToggle: (item: ReplenishmentItem) => void; onQty: (item: ReplenishmentItem, qty: number) => void;
  onSupplier: (item: ReplenishmentItem, option: ReplenishmentSupplierOption | undefined, qty: number) => void;
  onOpen: (item: ReplenishmentItem) => void;
}) {
  const [choosing, setChoosing] = useState(false);
  const pending = item.status === "PENDING";
  const selected = entry !== undefined;
  const line = entry ? cartLines([item], { [item.id]: entry })[0] : null;
  const warnings = line ? lineWarnings(line) : [];
  const supplierName = line ? line.supplierName : item.supplierName;
  const unitCost = line ? line.unitCost : item.unitCost;
  const qty = entry ? entry.qty : item.suggestedQty;
  const lead = detailNum(item, "leadTimeDays");
  const onOrder = detailNum(item, "onOrder") ?? 0;
  const stock = detailNum(item, "stockAvailable");

  return (
    <article className={`rp-card${pending ? ` sev-${item.urgency.toLowerCase()}` : ""}${selected ? " selected" : ""}`}>
      {canOrder && pending && (
        <div className="rp-check">
          <input
            aria-label={`Chọn ${item.productName} ${item.sku}`}
            checked={selected}
            disabled={busy || (!selected && (!forecastReady || !item.supplierId))}
            onChange={() => onToggle(item)}
            type="checkbox"
          />
        </div>
      )}
      <div className="rp-main">
        <header className="rp-head">
          <div className="rp-product"><strong>{item.productName}</strong><small>{item.sku}{item.category ? ` · ${item.category}` : ""}</small></div>
          <div className="td-card-badges">
            {pending ? <SeverityBadge severity={item.urgency} /> : item.status === "ORDERED" ? <span className="td-chip status-acknowledged">Đã tạo đơn nháp</span> : <span className="td-chip status-dismissed">{item.snoozeUntil ? `Nhắc lại ${formatDate(item.snoozeUntil)}` : "Đã ẩn"}</span>}
          </div>
        </header>
        {pending ? <p className="td-summary">{replenishmentSituation(item)}</p>
          : item.status === "ORDERED" ? <p className="td-summary">{item.poStatus === "DRAFT" ? "Đơn nháp chưa xác nhận, chưa phải hàng đang về." : "Đã tạo đơn; xem đơn để kiểm tra trạng thái."}{item.poId && <> <Link onClick={(event) => event.stopPropagation()} to={`/purchases/${item.poId}`}>{item.poCode ?? "Xem đơn"}</Link></>}</p>
            : <p className="td-summary">Gợi ý đang được ẩn{item.snoozeUntil ? ` đến ${formatDate(item.snoozeUntil)}` : ""}.</p>}
        {pending && (
          <dl className="td-facts">
            <div><dt>Tồn có thể bán</dt><dd>{stock === null ? "—" : fmt(stock)}</dd></div>
            <div><dt>Đang về</dt><dd>{fmt(onOrder)}</dd></div>
            <div><dt>Giao hàng</dt><dd>{lead === null ? "—" : `${fmt(lead)} ngày`}</dd></div>
          </dl>
        )}
        {warnings.length > 0 && <ul className="rp-warnings" aria-label="Lưu ý">{warnings.map((warning) => <li key={warning}><AlertTriangle aria-hidden="true" size={12} /> {warning}</li>)}</ul>}
        {pending && !item.supplierId && !selected && <p className="rp-missing">Chưa có nhà cung cấp nên chưa thể tạo đơn. <Link to="/purchases/suppliers">Thêm nhà cung cấp</Link></p>}
        {choosing && canOrder && selected && (
          <SupplierChooser
            current={line?.supplierId ?? null}
            item={item}
            onPick={(option) => {
              if (option.isSuggested) onSupplier(item, undefined, item.suggestedQty);
              else onSupplier(item, option, quantityForSupplier(item, option));
            }}
          />
        )}
      </div>
      <div className="rp-order">
        {pending ? (
          <>
            {canOrder && selected ? (
              <label className="rp-qty">
                <span>Số lượng nhập</span>
                <input aria-label={`Số lượng nhập ${item.productName} ${item.sku}`} className="ai-qty" disabled={busy} min={1} onChange={(event) => onQty(item, Math.max(1, Math.floor(Number(event.target.value) || 1)))} type="number" value={qty} />
              </label>
            ) : <p className="rp-suggested"><span>Gợi ý nhập</span><strong>{fmt(item.suggestedQty)} sản phẩm</strong></p>}
            <p className="rp-money">{money(qty * unitCost)}<small>tạm tính · {money(unitCost)}/sản phẩm</small></p>
            <p className="rp-supplier">{supplierName ?? <em>Chưa có nhà cung cấp</em>}</p>
            {canOrder && selected && <Button disabled={busy} onClick={() => setChoosing(!choosing)} size="sm" type="button" variant="ghost">{choosing ? "Đóng" : "Đổi nhà cung cấp"}</Button>}
          </>
        ) : null}
        <Button aria-label={`Xem chi tiết ${item.productName} ${item.sku}`} onClick={() => onOpen(item)} size="sm" type="button" variant="outline">Xem căn cứ</Button>
      </div>
    </article>
  );
}
