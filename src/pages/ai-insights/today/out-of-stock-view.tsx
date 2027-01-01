import { ArrowRight } from "lucide-react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import type { FindingAction } from "./describe-finding";
import { OpenItem, CloseShortHint } from "./order-progress-view";
import type { OutOfStock } from "./out-of-stock";

/**
 * The opening of an alert out of stock with goods on the way: nothing to sell now and what is waiting; the order (one card)
 * or the orders (one list) with what is off about them and when there is something to sell again; the step to take about
 * them; and apart, after it, a further order when there is one. No block of the order-to-place layout is built for show.
 */
export function OutOfStockView({ view, unit, mark, orderMore }: {
  view: OutOfStock; unit: string; mark: string | null;
  /** The button to the replenishment page, only with a quantity to order. */
  orderMore: FindingAction | null;
}) {
  return (
    <div className="oos">
      <div className="od-now">
        <p className="od-headline empty">Hiện không còn hàng có thể bán</p>
        {view.lead && <p className="od-incoming">{view.lead}</p>}
        {mark && <p className="ov-note">{mark}</p>}
      </div>

      <section aria-label="Đơn hàng đang chờ nhận" className="oos-orders">
        <h5>Đơn hàng đang chờ nhận</h5>
        {view.one && (
          <div className="oos-card">
            <div className="oos-head">
              <div>
                <strong className="oos-code">{view.one.poCode}</strong>
                {view.one.supplier && <small>{view.one.supplier}</small>}
              </div>
              <span className={`oos-badge ${view.one.badge.tone}`}>{view.one.badge.text}</span>
            </div>
            <dl className="oos-facts">
              {view.one.facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
            </dl>
            {view.one.notes.map((note) => <p className="oos-note" key={note}>{note}</p>)}
          </div>
        )}
        {view.many && (
          <>
            {view.many.issues && <p className="ip-issues">{view.many.issues}</p>}
            <ul aria-label="Đơn đang chờ nhận" className="ip-list">
              {view.many.open.map((row) => <OpenItem key={row.key} row={row} unit={unit} />)}
            </ul>
            {view.many.mismatch && <p className="ip-note">{view.many.mismatch}</p>}
            {view.many.assumedNote && <p className="ip-note">{view.many.assumedNote}</p>}
            {view.many.between.map((line) => <p className="ip-note" key={line}>{line}</p>)}
          </>
        )}
        {view.back.map((line) => <p className="oos-back" key={line}>{line}</p>)}
      </section>

      {/* With a further order to place too, the step is named for what it is about, so the two tasks read apart. */}
      <section aria-label={view.more ? "Xử lý đơn đang chờ" : "Việc cần làm"} className="oos-todo">
        <h5>{view.more ? "Xử lý đơn đang chờ" : "Việc cần làm"}</h5>
        <p>{view.todo.text}</p>
        {view.todo.closeShort && <CloseShortHint className="oos-close" poCode={view.todo.closeShort.poCode} poId={view.todo.closeShort.poId} />}
        {view.todo.order && (
          <Link aria-label={`Xem đơn ${view.todo.order.poCode}`} className="oos-link" to={`/purchases/${view.todo.order.poId}`}>
            Xem đơn {view.todo.order.poCode} <ArrowRight aria-hidden="true" size={15} />
          </Link>
        )}
      </section>

      {view.next.lines.length > 0 && (
        <section aria-label="Đợt nhập tiếp theo" className="oos-next">
          <h5>Đợt nhập tiếp theo</h5>
          {/* Days resting on a delivery day only assumed: the condition over them, the days as a list under it. */}
          {view.next.cond ? (
            <>
              <p>{view.next.cond}</p>
              <ul>{view.next.lines.map((line) => <li key={line}>{line}</li>)}</ul>
            </>
          ) : view.next.lines.map((line) => <p key={line}>{line}</p>)}
        </section>
      )}

      {view.more && (
        <section aria-label="Đề xuất nhập thêm" className="oos-more">
          <h5>Đề xuất nhập thêm</h5>
          {"qty" in view.more ? (
            <>
              <strong className="ov-qty">{view.more.qty}</strong>
              <p className="oos-landing">{view.more.landing}</p>
              <p>{view.more.reason}</p>
              {orderMore && (
                <div className="oos-more-actions">
                  <Button asChild size="sm" variant="outline"><Link to={orderMore.to}>{orderMore.label}</Link></Button>
                </div>
              )}
            </>
          ) : <p>{view.more.story}</p>}
        </section>
      )}
    </div>
  );
}
