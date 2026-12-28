import { ArrowRight, ChevronDown } from "lucide-react";
import { useId, useState } from "react";
import { Link } from "react-router-dom";

import type { OrderReceipt, StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { shortDate } from "./describe-finding";
import { CLOSE_HINT, ORDER_STATUS_LABELS, afterLanding, orderProgress, receiptTotal, type AfterView, type DoneRow, type OpenRow } from "./order-progress";
import { qtyText } from "./stock-summary";
import { GuideRow, Spoken, SummaryBlock } from "./summary-block";

const count = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });

/**
 * "Tình hình nhập hàng": the orders actually placed for the product. A line on what is still to come, one card per order
 * (the order, what is left, what came in of what was ordered and its day, said by where that day comes from), then once
 * for all of them what the stock does after each delivery, and the orders done lately, folded. Nothing at all when there
 * is no order to show.
 */
export function OrderProgressBlock({ supply, unit, projection, onShowChart }: {
  supply: SupplyView; unit: string; projection: StockProjectionResult | null | undefined;
  /** Opens the stock chart of the alert, where it already is. */
  onShowChart?: () => void;
}) {
  const progress = orderProgress(supply, unit);
  const after = progress.open.length ? afterLanding(supply, projection) : null;
  const [afterOpen, setAfterOpen] = useState(false);
  const [doneOpen, setDoneOpen] = useState(false);
  if (!progress.lead) return null;
  return (
    <SummaryBlock title="Tình hình nhập hàng">
      <div className="ip">
        <div className="ip-lead">
          <p>{progress.lead}</p>
          {progress.sub && <p className="ip-sub">{progress.sub}</p>}
        </div>
        {progress.open.length > 0 && (
          <ul aria-label="Các đơn đang chờ nhận" className="ip-orders">
            {progress.open.map((row) => <OpenCard key={row.key} row={row} unit={unit} />)}
          </ul>
        )}
        {after?.kind === "mismatch" && (
          <p className="ip-note">
            {after.reason === "day"
              ? "Chưa đủ căn cứ để dự kiến tình hình sau khi nhận hàng vì danh sách đơn và tồn kho dự kiến không cùng lần tính."
              : "Danh sách đơn đang về chưa khớp với dữ liệu dùng để tính tồn kho dự kiến."}
          </p>
        )}
        {(after?.kind === "groups" || progress.done.length > 0) && (
          <div className="sb-guides">
            {after?.kind === "groups" && (
              <GuideRow description="Dự kiến hết hàng theo các đợt nhận" onToggle={() => setAfterOpen((value) => !value)} open={afterOpen} small title="Xem tình hình sau khi nhận hàng">
                <AfterDetail after={after} onShowChart={onShowChart} unit={unit} />
              </GuideRow>
            )}
            {progress.done.length > 0 && (
              <GuideRow description={progress.doneSummary ?? undefined} onToggle={() => setDoneOpen((value) => !value)} open={doneOpen} small title="Đơn đã hoàn tất gần đây">
                <ul aria-label="Các đơn đã hoàn tất" className="ip-done">
                  {progress.done.map((row) => <DoneCard key={row.key} row={row} unit={unit} />)}
                </ul>
                <p className="ip-note">Chỉ hiển thị các đơn đã nhận đủ hoặc đã đóng có lần nhận hàng trong 14 ngày gần đây.</p>
              </GuideRow>
            )}
          </div>
        )}
      </div>
    </SummaryBlock>
  );
}

/** The order, who it is from and the day it was placed, with the one status of its delivery day. */
function OrderHead({ row }: { row: Pick<OpenRow, "poCode" | "supplierName" | "orderDate" | "status"> }) {
  return (
    <div className="ip-head">
      <div className="ip-name">
        <p><strong>{row.poCode}</strong>{row.supplierName && <span> · {row.supplierName}</span>}</p>
        {row.orderDate && <small>Đặt ngày {shortDate(row.orderDate)}</small>}
      </div>
      <span className={`ip-status ip-${row.status.toLowerCase()}`}>{ORDER_STATUS_LABELS[row.status]}</span>
    </div>
  );
}

function OpenCard({ row, unit }: { row: OpenRow; unit: string }) {
  const [history, setHistory] = useState(false);
  const id = useId();
  const progress = row.received !== null && row.ordered !== null ? { value: count(row.received), unit: qtyText(row.ordered, unit) } : null;
  return (
    <li aria-label={row.poCode} className="ip-order">
      <OrderHead row={row} />
      <dl className="ip-figures">
        <div className="main"><dt>Còn chờ nhận</dt><dd>{qtyText(row.remaining, unit)}</dd></div>
        <div><dt>Đã nhận / Đã đặt</dt><dd className={progress ? undefined : "unknown"}>{progress ? `${progress.value}/${progress.unit}` : "Chưa xác định"}</dd></div>
        <div>
          <dt>{row.date.label}</dt>
          <dd className={row.date.value === "Chưa xác định" ? "unknown" : undefined}>{row.date.value}</dd>
          {row.date.note && <small>{row.date.note}</small>}
        </div>
      </dl>
      {(row.advice || row.closeHint) && (
        <div className="ip-todo">
          {row.advice && <p>{row.advice}</p>}
          {row.closeHint && <p>{CLOSE_HINT}</p>}
        </div>
      )}
      <CardActions history={history} id={id} onHistory={() => setHistory((value) => !value)} poCode={row.poCode} poId={row.poId} receipts={row.receipts} short={row.closeHint} />
      {history && <ReceiptHistory id={id} poCode={row.poCode} receipts={row.receipts} received={row.received} unit={unit} />}
    </li>
  );
}

function DoneCard({ row, unit }: { row: DoneRow; unit: string }) {
  const [history, setHistory] = useState(false);
  const id = useId();
  return (
    <li aria-label={row.poCode} className="ip-done-order">
      <OrderHead row={row} />
      <p className="ip-done-line">{row.line}</p>
      <CardActions history={history} id={id} onHistory={() => setHistory((value) => !value)} poCode={row.poCode} poId={row.poId} receipts={row.receipts} short={false} />
      {history && <ReceiptHistory id={id} poCode={row.poCode} receipts={row.receipts} received={row.received} unit={unit} />}
    </li>
  );
}

/** One way to the order (for the rest to handle short, said so), and the receipts behind their own toggle. */
function CardActions({ poId, poCode, receipts, short, history, onHistory, id }: {
  poId: string; poCode: string; receipts: OrderReceipt[]; short: boolean; history: boolean; onHistory: () => void; id: string;
}) {
  return (
    <div className="ip-actions">
      {/* The visible words stay short; a screen reader's list of links says whose order each one opens. */}
      <Link aria-label={short ? `Xem đơn ${poCode} để xử lý phần giao thiếu` : `Xem đơn ${poCode}`} className="ip-link" to={`/purchases/${poId}`}>
        {short ? "Xem đơn để xử lý phần giao thiếu" : "Xem đơn"} <ArrowRight aria-hidden="true" size={14} />
      </Link>
      {receipts.length > 0 && (
        <button aria-controls={`${id}-history`} aria-expanded={history} className={`ip-toggle${history ? " open" : ""}`} onClick={onHistory} type="button">
          Xem lịch sử nhận hàng <ChevronDown aria-hidden="true" size={15} />
        </button>
      )}
    </div>
  );
}

/** What came in for one order line: each receipt with its day and quantity, and what they add up to. */
function ReceiptHistory({ poCode, receipts, received, unit, id }: { poCode: string; receipts: OrderReceipt[]; received: number | null; unit: string; id: string }) {
  const total = receiptTotal(receipts, received);
  return (
    <section aria-label={`Lịch sử nhận hàng ${poCode}`} className="ip-history" id={`${id}-history`}>
      <table className="ip-receipts">
        <thead><tr><th>Ngày nhận</th><th>Phiếu nhập</th><th>Số đã nhận</th></tr></thead>
        <tbody>
          {receipts.map((receipt, index) => (
            <tr key={`${receipt.code}-${index}`}><td>{shortDate(receipt.date)}</td><td>{receipt.code}</td><td>{qtyText(receipt.qty, unit)}</td></tr>
          ))}
        </tbody>
      </table>
      <p className="ip-history-total"><span>{total.label}</span><strong>{qtyText(total.value, unit)}</strong></p>
    </section>
  );
}

/** Behind "Xem tình hình sau khi nhận hàng": each day goods land in the projected stock, what lands, and what follows. */
function AfterDetail({ after, unit, onShowChart }: { after: Extract<AfterView, { kind: "groups" }>; unit: string; onShowChart?: () => void }) {
  return (
    <div className="ip-after">
      <p className="ip-note">Tính theo các đơn đã đặt, không tính đơn đang cân nhắc nhập thêm.</p>
      {after.groups.map((group) => (
        <section aria-label={`Ngày ${shortDate(group.day)}`} className="ip-group" key={group.day}>
          {group.orders.length === 1 ? (
            <>
              <p className="ip-group-day">Ngày nhận dùng để tính: {shortDate(group.day)} · {qtyText(group.total, unit)}</p>
              <p className="ip-group-po">{group.orders[0].poCode}</p>
              {group.sentence && <p className="ip-group-source">{group.sentence}</p>}
            </>
          ) : (
            <>
              <p className="ip-group-day">Ngày {shortDate(group.day)} · Dự kiến nhận tổng {qtyText(group.total, unit)}</p>
              <ul className="ip-group-orders">
                {group.orders.map((order, index) => <li key={`${order.poCode}-${index}`}>{qtyText(order.qty, unit)} từ {order.poCode} · {order.source}</li>)}
              </ul>
            </>
          )}
          <Spoken className="ip-group-result" text={group.conclusion} />
        </section>
      ))}
      {after.outside && <p className="ip-note">{after.outside}</p>}
      {onShowChart && <button className="ip-chart-link" onClick={onShowChart} type="button">Xem biểu đồ tồn kho có thể bán <ArrowRight aria-hidden="true" size={16} /></button>}
    </div>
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
