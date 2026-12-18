import type { SupplyView } from "@/api/ai-insights";
import { money } from "@/pages/purchases/shared";
import { SUPPLY_STATE_LABELS, incomingLine, lateOrderNote, orderByPhrase, supplyHeadline, supplyStamp } from "./supply-text";

const fmt = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

/**
 * Where the product stands now: what the orders on the way mean, each order with its date, what is still to order,
 * and which numbers are live. Shared by the alert card and the suggestion card so both say the same thing.
 */
export function SupplyPanel({ supply, showSuggestion = true, showIncoming = true, compact = false }: { supply: SupplyView; showSuggestion?: boolean; showIncoming?: boolean; compact?: boolean }) {
  const { suggestion } = supply;
  const orderBy = orderByPhrase(supply);
  const late = showSuggestion ? lateOrderNote(supply) : null;
  return (
    <div className={`sp sp-${supply.state.toLowerCase().replace("_", "-")}`}>
      <p className="sp-status"><span className="sp-chip">{SUPPLY_STATE_LABELS[supply.state]}</span> {supplyHeadline(supply, compact)}</p>
      {showIncoming && supply.incoming.length > 0 && (
        <div className="sp-incoming">
          <strong>Hàng đang về</strong>
          <ul>{supply.incoming.map((order) => <li className={order.overdue ? "overdue" : undefined} key={order.poId}>{incomingLine(order)}</li>)}</ul>
        </div>
      )}
      {showSuggestion && suggestion && (
        <p className="sp-suggestion">
          <strong>Nên nhập thêm {fmt(suggestion.qty)} sản phẩm</strong>
          {supply.onOrder > 0 ? " (đã trừ hàng đang về)" : ""}
          {suggestion.supplierName ? ` · ${suggestion.supplierName}` : ""}{suggestion.amount !== null ? ` · tạm tính ${money(suggestion.amount)}` : ""}
          {orderBy ? ` · ${orderBy}` : ""}
        </p>
      )}
      {late && <p className="sp-late" role="status">{late}</p>}
      <small className="sp-stamp">{supplyStamp(supply)}</small>
    </div>
  );
}
