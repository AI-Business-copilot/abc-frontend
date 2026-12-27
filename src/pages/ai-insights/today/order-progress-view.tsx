import { ArrowRight, ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { Link } from "react-router-dom";

import type { StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { shortDate } from "./describe-finding";
import { ORDER_STATUS_LABELS, orderProgress, type OrderRow } from "./order-progress";
import { qtyText } from "./stock-summary";
import { GuideRow, Spoken, SummaryBlock } from "./summary-block";

const count = (value: number) => value.toLocaleString("vi-VN");

/**
 * "Tình hình nhập hàng": the orders already placed, and nothing about what is still to order (that is "Kế hoạch nhập
 * hàng"). One line, a card per order still to come — its progress, when the rest is expected, and behind its own buttons
 * how long the stock lasts after it lands and what came in so far — then the orders done lately, folded. Nothing at all
 * when there is no order to show.
 */
export function OrderProgressBlock({ supply, unit, projection, onShowChart }: {
  supply: SupplyView; unit: string; projection: StockProjectionResult | null | undefined;
  /** Opens the stock chart of the alert, where it already is. */
  onShowChart?: () => void;
}) {
  const progress = orderProgress(supply, unit, projection);
  const [doneOpen, setDoneOpen] = useState(false);
  if (!progress.lead) return null;
  return (
    <SummaryBlock title="Tình hình nhập hàng">
      <Spoken className="sb-lead" text={progress.lead} />
      {progress.open.length > 0 && (
        <ul aria-label="Các đơn đang chờ nhận" className="op-orders">
          {progress.open.map((row) => <OrderCard key={row.poId} onShowChart={onShowChart} row={row} unit={unit} />)}
        </ul>
      )}
      {progress.done.length > 0 && (
        <div className="sb-guides">
          <GuideRow description={progress.doneSummary ?? undefined} onToggle={() => setDoneOpen((value) => !value)} open={doneOpen} small title="Đơn đã hoàn tất gần đây">
            <ul aria-label="Các đơn đã hoàn tất" className="op-orders">
              {progress.done.map((row) => <OrderCard key={row.poId} row={row} unit={unit} />)}
            </ul>
            <p className="bd-modal-note">Chỉ hiển thị các đơn đã nhận đủ hoặc đã đóng có lần nhận hàng trong 14 ngày gần đây.</p>
          </GuideRow>
        </div>
      )}
    </SummaryBlock>
  );
}

type Panel = "after" | "history";

/** One order: who and which, its status, how much came in, what is left and when; the rest behind its own buttons. */
function OrderCard({ row, unit, onShowChart }: { row: OrderRow; unit: string; onShowChart?: () => void }) {
  const [panel, setPanel] = useState<Panel | null>(null);
  const id = useId();
  const percent = Math.round(row.progress * 100);
  const toggle = (which: Panel) => setPanel((current) => (current === which ? null : which));
  const button = (which: Panel, label: string) => (
    <button aria-controls={`${id}-${which}`} aria-expanded={panel === which} className={`op-toggle${panel === which ? " open" : ""}`} onClick={() => toggle(which)} type="button">
      {label} <ChevronDown aria-hidden="true" size={15} />
    </button>
  );
  return (
    <li className={`op-order op-${row.status.toLowerCase()}`}>
      <div className="op-order-head">
        <div className="op-order-name">
          <strong>{row.supplierName ?? row.poCode}</strong>
          {row.supplierName && <small>{row.poCode}</small>}
        </div>
        <span className="op-status">{ORDER_STATUS_LABELS[row.status]}</span>
      </div>
      <div className="op-progress">
        <div className="op-progress-label">
          <span>Đã nhận <b>{count(row.received)}/{qtyText(row.ordered, unit)}</b></span>
        </div>
        <div
          aria-label={`Đã nhận ${count(row.received)} trên ${qtyText(row.ordered, unit)}`}
          aria-valuemax={row.ordered}
          aria-valuemin={0}
          aria-valuenow={row.received}
          className="op-bar"
          role="progressbar"
        >
          <i style={{ width: `${percent}%` }} />
        </div>
      </div>
      <Spoken className="op-when" text={row.when} />
      {row.advice && <p className="op-advice">{row.advice}</p>}
      {row.closeHint && <p className="op-close-hint">Nếu nhà cung cấp không giao tiếp, hãy đóng phần giao thiếu để hệ thống tính lại nhu cầu nhập hàng.</p>}
      <div className="op-actions">
        {row.after.length > 0 && button("after", "Tình hình sau khi nhận hàng")}
        {row.receipts.length > 0 && button("history", "Lịch sử nhận hàng")}
        <span className="op-links">
          {/* One way to the order page; for the rest to close short it says that is done there, not by this link. */}
          <Link to={`/purchases/${row.poId}`}>{row.closeHint ? "Xem đơn để xử lý phần giao thiếu" : "Xem đơn"} <ArrowRight aria-hidden="true" size={14} /></Link>
        </span>
      </div>
      {row.after.length > 0 && (
        <div className="op-panel" hidden={panel !== "after"} id={`${id}-after`}>
          {panel === "after" && <>
            {row.after.map((line) => <Spoken className="op-panel-line" key={line} text={line} />)}
            {onShowChart && <button className="op-chart-link" onClick={onShowChart} type="button">Xem tồn kho có thể bán dự kiến <ArrowRight aria-hidden="true" size={14} /></button>}
          </>}
        </div>
      )}
      {row.receipts.length > 0 && (
        <div className="op-panel" hidden={panel !== "history"} id={`${id}-history`}>
          {panel === "history" && <ReceiptHistory row={row} unit={unit} />}
        </div>
      )}
    </li>
  );
}

/** What came in for one order: each receipt with its day and quantity, and the total. */
function ReceiptHistory({ row, unit }: { row: OrderRow; unit: string }) {
  return (
    <section aria-label={`Lịch sử nhận hàng ${row.poCode}`} className="op-history">
      {row.orderDate && <small className="op-history-date">Đặt ngày {shortDate(row.orderDate)}</small>}
      <table className="op-receipts">
        <thead><tr><th>Ngày nhận</th><th>Phiếu nhập</th><th>Số lượng đã nhận</th></tr></thead>
        <tbody>
          {row.receipts.map((receipt, index) => (
            <tr key={`${receipt.code}-${index}`}><td>{shortDate(receipt.date)}</td><td>{receipt.code}</td><td>{qtyText(receipt.qty, unit)}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="op-history-total">Tổng đã nhận <strong>{qtyText(row.received, unit)}</strong></p>
    </section>
  );
}

/** For an overdue order already partly received: where to stop waiting for the rest. */
export function CloseShortHint({ poId, poCode, className = "op-close-hint" }: { poId: string; poCode: string; className?: string }) {
  return (
    <p className={className}>
      Nếu nhà cung cấp không giao tiếp, <Link to={`/purchases/${poId}`}>đóng phần giao thiếu của đơn {poCode}</Link> để dự kiến thiếu hàng được tính lại cho đúng.
    </p>
  );
}
