import { Link } from "react-router-dom";

import type { StockProjectionResult, SupplyView } from "@/api/ai-insights";
import { shortDate } from "./describe-finding";
import { ORDER_STATUS_LABELS, orderProgress, type OrderRow, type PlanStep } from "./order-progress";
import { qtyText } from "./stock-summary";
import { Spoken } from "./summary-block";

const count = (value: number) => value.toLocaleString("vi-VN");

/** Layer 1 of "Tình hình nhập hàng": the sentence, a card per order with its progress, and the plan by date. */
export function OrderProgressSummary({ supply, unit, projection, planQty }: {
  supply: SupplyView; unit: string; projection: StockProjectionResult | null | undefined;
  /** A quantity the owner is trying in "Đề xuất nhập hàng" instead of the suggested one. */
  planQty?: number;
}) {
  const progress = orderProgress(supply, unit, projection, planQty);
  return (
    <>
      <Spoken className="sb-lead" text={progress.lead} />
      {progress.rows.length > 0 && (
        <ul aria-label="Các đơn nhập" className="op-orders">
          {progress.rows.map((row) => <OrderLine key={row.poId} row={row} unit={unit} />)}
        </ul>
      )}
      {/* What is already ordered and when it comes in, apart from what is still to order, so the two are not mixed up. */}
      {progress.receiving.length > 0 && (
        <section aria-label="Lịch nhận hàng" className="op-plan-wrap">
          <h5 className="op-section-title">Lịch nhận hàng</h5>
          <ol className="op-plan">{progress.receiving.map((step) => <PlanLine key={step.key} step={step} />)}</ol>
        </section>
      )}
      {progress.ordering.length > 0 && (
        <section aria-label="Kế hoạch đặt hàng" className="op-plan-wrap">
          <h5 className="op-section-title">Kế hoạch đặt hàng</h5>
          <ol className="op-plan">{progress.ordering.map((step) => <PlanLine key={step.key} step={step} />)}</ol>
        </section>
      )}
    </>
  );
}

function OrderLine({ row, unit }: { row: OrderRow; unit: string }) {
  const percent = Math.round(row.progress * 100);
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
          <span>{percent}%</span>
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
      {row.closeHint && <CloseShortHint poCode={row.poCode} poId={row.poId} />}
    </li>
  );
}

const MONTH = (day: string) => `Tháng ${Number(day.slice(5, 7))}`;

function PlanLine({ step }: { step: PlanStep }) {
  return (
    <li className={`op-step op-step-${step.kind}`}>
      <time className="op-date" dateTime={step.date}>
        <b>{step.date.slice(8, 10)}</b>
        <small>{MONTH(step.date)}</small>
      </time>
      <div className="op-step-body">
        <strong>{step.text}</strong>
        {step.sub && <small>{step.sub}</small>}
        {step.note && <Spoken className="op-step-note" text={step.note} />}
      </div>
    </li>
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

/** Layer 2: the receipt history of each order, with the order date and a link to the order. */
export function OrderProgressDetail({ supply, unit }: { supply: SupplyView; unit: string }) {
  const { rows } = orderProgress(supply, unit, null);
  if (!rows.length) return <p className="bd-modal-note">Trong 14 ngày qua chưa có đơn nhập hàng cho mặt hàng này.</p>;
  return (
    <section aria-label="Lịch sử nhận hàng" className="op-history">
      <h5 className="op-section-title">Lịch sử nhận hàng</h5>
      {rows.map((row) => (
        <article className="op-detail" key={row.poId}>
          <header className="op-detail-head">
            <div>
              <strong>{row.poCode}</strong>
              {row.orderDate && <small>Đặt ngày {shortDate(row.orderDate)}</small>}
            </div>
            <Link to={`/purchases/${row.poId}`}>Xem đơn</Link>
          </header>
          {row.receipts.length ? (
            <table className="op-receipts">
              <thead><tr><th>Ngày nhận</th><th>Phiếu nhập</th><th>Số lượng đã nhận</th></tr></thead>
              <tbody>
                {row.receipts.map((receipt, index) => (
                  <tr key={`${receipt.code}-${index}`}><td>{shortDate(receipt.date)}</td><td>{receipt.code}</td><td>{qtyText(receipt.qty, unit)}</td></tr>
                ))}
              </tbody>
            </table>
          ) : <p className="bd-modal-note">Chưa nhận lần nào.</p>}
        </article>
      ))}
      <p className="bd-modal-note">Các đơn đã nhận đủ được hiển thị trong 14 ngày kể từ lần nhận hàng cuối cùng.</p>
    </section>
  );
}
