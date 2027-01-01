import { ArrowRight, ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import type { OrderReceipt, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { shortDate } from "./describe-finding";
import { CLOSE_HINT, orderProgress, receiptTotal, type DoneRow, type OpenRow } from "./order-progress";
import { qtyText } from "./stock-summary";
import { GuideRow, SummaryBlock } from "./summary-block";

/**
 * "Tình hình nhập hàng" (round 3, item 04): what is still to come and the orders to look at, then one row per order in the
 * order the projected stock counts them in — its day and where that day comes from, its code, what is left, what is off —
 * each opening on its own to who it is from, what was ordered and received, what to do and the receipts. Under the list,
 * the runs short between two deliveries the opening does not tell, the way to the chart, and the orders done lately,
 * folded. Nothing at all when there is no order to show.
 */
export function OrderProgressBlock({ supply, unit, projection, onShowChart, id, summarized = false }: {
  supply: SupplyView; unit: string;
  /** The projected stock of the same reading, with the orders placed only (never a quantity tried in the plan). */
  projection: StockProjectionResult | null | undefined;
  /** Opens the stock chart of the alert as it stands ("Nếu không đặt thêm"), where it already is. */
  onShowChart?: () => void;
  /** For the opening's link down to this block. */
  id?: string;
  /** The opening already says what is still to come and what is off: the list starts at once, nothing said twice. */
  summarized?: boolean;
}) {
  const progress = orderProgress(supply, unit, projection);
  const [doneOpen, setDoneOpen] = useState(false);
  if (!progress.waiting && !progress.none) return null;
  const chart = Boolean(onShowChart && progress.open.length && projection?.projection?.stock.length);
  return (
    <div className="ip-anchor" id={id}>
      <SummaryBlock title="Tình hình nhập hàng">
        <div className="ip">
          {progress.waiting ? (summarized ? null : (
            <div className="ip-lead">
              <p className="ip-total">Còn chờ <strong>{progress.waiting.qty}</strong> từ {progress.waiting.orders} đơn</p>
              {progress.issues && <p className="ip-issues">{progress.issues}</p>}
            </div>
          )) : <p className="ip-none">{progress.none}</p>}
          {progress.open.length > 0 && (
            <ul aria-label="Đơn đang chờ nhận" className="ip-list">
              {progress.open.map((row) => <OpenItem key={row.key} row={row} unit={unit} />)}
            </ul>
          )}
          {(progress.mismatch || progress.assumedNote) && (
            <div className="ip-notes">
              {progress.mismatch && <p className="ip-note">{progress.mismatch}</p>}
              {progress.assumedNote && <p className="ip-note">{progress.assumedNote}</p>}
            </div>
          )}
          {progress.between.length > 0 && (
            <div className="ip-between">
              {progress.between.map((line) => <p key={line}>{line}</p>)}
            </div>
          )}
          {chart && (
            <button className="ip-chart-link" onClick={onShowChart} type="button">
              {/* Only when every order on the way is in the line; one outside its days is not drawn, so the name stays plain. */}
              {progress.open.every((row) => row.counted) ? "Xem biểu đồ tồn kho tính cả hàng đang về" : "Xem biểu đồ tồn kho dự kiến"} <ArrowRight aria-hidden="true" size={16} />
            </button>
          )}
          {progress.done.length > 0 && (
            <div className="sb-guides">
              <GuideRow onToggle={() => setDoneOpen((value) => !value)} open={doneOpen} small title={`Đơn đã hoàn tất gần đây · ${progress.done.length} đơn`}>
                <ul aria-label="Các đơn đã hoàn tất" className="ip-list">
                  {progress.done.map((row) => <DoneItem key={row.key} row={row} unit={unit} />)}
                </ul>
                <p className="ip-note">Chỉ hiển thị các đơn đã nhận đủ hoặc đã đóng có lần nhận hàng trong 14 ngày gần đây.</p>
              </GuideRow>
            </div>
          )}
        </div>
      </SummaryBlock>
    </div>
  );
}

/** One row of the list: the whole row a button that opens what is behind it, never a link inside it. */
function RowButton({ open, onToggle, panel, children }: { open: boolean; onToggle: () => void; panel: string; children: ReactNode }) {
  return (
    <button aria-controls={panel} aria-expanded={open} className="ip-row-btn" onClick={onToggle} type="button">
      {children}
      <ChevronDown aria-hidden="true" className="ip-chevron" size={18} />
    </button>
  );
}

export function OpenItem({ row, unit }: { row: OpenRow; unit: string }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <li className={`ip-row${open ? " open" : ""}`}>
      <RowButton onToggle={() => setOpen((value) => !value)} open={open} panel={panel}>
        <span className="ip-row-text">
          <span className="ip-day">{row.day ? <><strong>{shortDate(row.day)}</strong> · {row.dayLabel}</> : row.dayLabel}</span>
          <span className="ip-code">{row.poCode}</span>
          {row.notes.length > 0 && (
            <span className="ip-flags">
              {row.notes.map((note, index) => (
                <span className={`ip-flag ${note.tone}`} key={note.text}>{index > 0 && <span aria-hidden="true" className="ip-dot">·</span>}{note.text}</span>
              ))}
            </span>
          )}
        </span>
        <span className="ip-qty"><small>Còn chờ</small><strong>{qtyText(row.remaining, unit)}</strong></span>
      </RowButton>
      {open && (
        <div className="ip-detail" id={panel}>
          <dl className="ip-facts">
            {row.supplierName && <div><dt>Nhà cung cấp</dt><dd>{row.supplierName}</dd></div>}
            {row.orderDate && <div><dt>Ngày đặt</dt><dd>{shortDate(row.orderDate)}</dd></div>}
            <div><dt>Đã đặt</dt><dd>{row.ordered !== null ? qtyText(row.ordered, unit) : "Chưa xác định"}</dd></div>
            <div><dt>Đã nhận</dt><dd>{row.received === null ? "Chưa xác định" : row.received > 0 ? qtyText(row.received, unit) : "Chưa nhận hàng"}</dd></div>
          </dl>
          {row.legs.length > 0 && (
            <div className="ip-legs">
              <p>Các đợt nhận dùng để tính tồn kho:</p>
              <ul>{row.legs.map((leg) => <li key={leg.day}>{shortDate(leg.day)} · {qtyText(leg.qty, unit)}</li>)}</ul>
            </div>
          )}
          {(row.advice.length > 0 || row.closeHint) && (
            <div className="ip-todo">
              {row.advice.map((line) => <p key={line}>{line}</p>)}
              {row.closeHint && <p>{CLOSE_HINT}</p>}
            </div>
          )}
          <OrderActions poCode={row.poCode} poId={row.poId} receipts={row.receipts} received={row.received} unit={unit} />
        </div>
      )}
    </li>
  );
}

function DoneItem({ row, unit }: { row: DoneRow; unit: string }) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <li className={`ip-row${open ? " open" : ""}`}>
      <RowButton onToggle={() => setOpen((value) => !value)} open={open} panel={panel}>
        <span className="ip-row-text">
          <span className="ip-done-line"><strong>{row.poCode}</strong> · {row.line}</span>
          {row.sub && <span className="ip-flags"><span className="ip-flag neutral">{row.sub}</span></span>}
        </span>
      </RowButton>
      {open && (
        <div className="ip-detail" id={panel}>
          <dl className="ip-facts">
            {row.supplierName && <div><dt>Nhà cung cấp</dt><dd>{row.supplierName}</dd></div>}
            {row.orderDate && <div><dt>Ngày đặt</dt><dd>{shortDate(row.orderDate)}</dd></div>}
            <div><dt>Đã đặt</dt><dd>{qtyText(row.ordered, unit)}</dd></div>
            <div><dt>Đã nhận</dt><dd>{qtyText(row.received, unit)}</dd></div>
          </dl>
          <OrderActions poCode={row.poCode} poId={row.poId} receipts={row.receipts} received={row.received} unit={unit} />
        </div>
      )}
    </li>
  );
}

/** The way to the order, and its receipts behind their own toggle (closed again with the row). */
function OrderActions({ poId, poCode, receipts, received, unit }: { poId: string; poCode: string; receipts: OrderReceipt[]; received: number | null; unit: string }) {
  const [history, setHistory] = useState(false);
  const panel = useId();
  return (
    <>
      <div className="ip-actions">
        <Link aria-label={`Xem đơn ${poCode}`} className="ip-link" to={`/purchases/${poId}`}>
          Xem đơn {poCode} <ArrowRight aria-hidden="true" size={14} />
        </Link>
        {receipts.length > 0 && (
          <button aria-controls={panel} aria-expanded={history} className={`ip-toggle${history ? " open" : ""}`} onClick={() => setHistory((value) => !value)} type="button">
            Xem lịch sử nhận hàng · {receipts.length} phiếu <ChevronDown aria-hidden="true" size={15} />
          </button>
        )}
      </div>
      {history && <ReceiptHistory id={panel} poCode={poCode} receipts={receipts} received={received} unit={unit} />}
    </>
  );
}

/** What came in for one order: each receipt with its day and quantity, and what they add up to when that helps. */
function ReceiptHistory({ poCode, receipts, received, unit, id }: { poCode: string; receipts: OrderReceipt[]; received: number | null; unit: string; id: string }) {
  const total = receiptTotal(receipts, received);
  return (
    <section aria-label={`Lịch sử nhận hàng ${poCode}`} className="ip-history" id={id}>
      <table className="ip-receipts">
        <thead><tr><th>Ngày nhận</th><th>Phiếu nhập</th><th>Số đã nhận</th></tr></thead>
        <tbody>
          {receipts.map((receipt, index) => (
            <tr key={`${receipt.code}-${index}`}><td>{shortDate(receipt.date)}</td><td>{receipt.code}</td><td>{qtyText(receipt.qty, unit)}</td></tr>
          ))}
        </tbody>
      </table>
      {/* One receipt that is all of it needs no total; receipts short of what was received always say so. */}
      {(receipts.length > 1 || total.label !== "Tổng đã nhận") && (
        <p className="ip-history-total"><span>{total.label}</span><strong>{qtyText(total.value, unit)}</strong></p>
      )}
    </section>
  );
}

/** On the alert card, for an order past its day already partly received: where to handle the rest, if it will not come. */
export function CloseShortHint({ poId, poCode, className = "td-close-hint" }: { poId: string; poCode: string; className?: string }) {
  return (
    <p className={className}>
      Nếu nhà cung cấp xác nhận không giao phần còn lại, hãy <Link to={`/purchases/${poId}`}>xử lý phần giao thiếu của đơn {poCode}</Link> để hệ thống tính lại nhu cầu nhập.
    </p>
  );
}
