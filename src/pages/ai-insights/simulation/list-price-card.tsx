import { useId } from "react";
import { Tags } from "lucide-react";

import type { ListPriceResponse, SimulationBasis } from "@/api/profit-simulation";
import { Button } from "@/components/ui/button";
import { posMoney } from "../pos-format";
import type { Horizon } from "./scenario";

type Ready = Extract<ListPriceResponse, { status: "READY" }>;
export type ListPriceRow = {
  price: number; changePercent: number; units: number; low: number; high: number; upliftPercent: number;
  /** Units that can really be sold from the stock on hand (goods on the way are not counted). */
  sellable: number; capped: boolean; current: boolean; profit: number | null;
};

/**
 * Gross profit at each list price, sold without a discount and limited by the stock the shop can sell now; null without a
 * cost. Units are whole, as shown and as "Thử mức này" fills them in, so the scenario gives the same profit as the row.
 */
export function listPriceRows(ready: Ready, cost: number | null, stock: number): ListPriceRow[] {
  return ready.levels.map((level) => {
    const sellable = Math.min(Math.round(level.units), Math.max(0, Math.floor(stock)));
    return {
      ...level, sellable, capped: level.units > stock, current: level.price === ready.currentPrice,
      profit: cost === null ? null : sellable * (level.price - cost),
    };
  });
}

/** The price with the highest gross profit; null when none can be priced. */
export function bestListPrice(rows: ListPriceRow[]): ListPriceRow | null {
  const priced = rows.filter((row) => row.profit !== null);
  if (!priced.length) return null;
  return priced.reduce((best, row) => ((row.profit as number) > (best.profit as number) + 1e-9 ? row : best));
}

const count = (value: number) => Math.round(value).toLocaleString("vi-VN");
const money = (value: number) => posMoney(`${Math.round(value)}.00`);

type Props = {
  basis: SimulationBasis; days: Horizon; cost: number | null; activePrice: number | null;
  state: { loading: boolean; error: string; data: ListPriceResponse | null };
  onRetry: () => void;
  onApply: (price: number, quantity: number, referenceQuantity: number) => void;
};

/** "What if I changed the price for good?": sales and gross profit at a few list prices around today's. */
export function ListPriceCard({ basis, days, cost, activePrice, state, onRetry, onApply }: Props) {
  const uid = useId();
  const { data } = state;
  const ready = data?.status === "READY" ? data : null;
  const stock = basis.stock.sellable;
  const rows = ready ? listPriceRows(ready, cost, stock) : [];
  const best = bestListPrice(rows);
  const reference = rows.find((row) => row.current);

  return (
    <div aria-labelledby={`${uid}-title`} className="sim-response embedded" role="group">
      <div className="sl-section-head">
        <div>
          <h4 id={`${uid}-title`}><Tags aria-hidden="true" size={16} /> Đổi giá bán thì bán được bao nhiêu?</h4>
          <p>Ước lượng số bán trong {days} ngày tới nếu từ ngày mai đổi hẳn giá bán sang mức mới, không giảm giá thêm. Bấm “Thử mức này” để dùng giá và số bán đó.</p>
        </div>
      </div>
      {state.loading && <p className="bd-modal-note" role="status">Đang ước lượng theo từng mức giá…</p>}
      {state.error && <div className="sim-calc-error"><p className="sim-error">{state.error}</p><Button onClick={onRetry} size="sm" type="button" variant="outline">Thử lại</Button></div>}
      {data?.status === "UNAVAILABLE" && <p className="bd-modal-note">{data.reason} Bạn vẫn có thể tự nhập giá và số lượng ở phần kịch bản.</p>}
      {ready && reference && (
        <>
          {ready.plannedPromotion && <p className="bd-modal-note">Mã hàng này đang có khuyến mãi theo kế hoạch trong kỳ; số bán trong bảng đã tính cả khuyến mãi đó trên giá mới.</p>}
          {ready.selectionReason !== "MODEL" && <p className="bd-modal-note">Mã hàng này bán chậm hoặc có ít ngày bán ổn định, nên mức bán nền lấy theo trung bình gần đây; chỉ phần thay đổi do giá được ước lượng.</p>}
          <div className="bd-table-wrap">
            <table className="bd-table sim-response-table">
              <caption className="sr-only">Số bán và lợi nhuận gộp ước tính theo giá bán mới</caption>
              <thead>
                <tr><th>Giá bán</th><th>Số bán dự kiến ({days} ngày)</th><th>So với giá hiện tại</th><th>Lợi nhuận gộp ước tính</th><th><span className="sr-only">Hành động</span></th></tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const isBest = best !== null && row.price === best.price;
                  return (
                    <tr aria-current={activePrice === row.price ? "true" : undefined} className={isBest ? "best" : undefined} key={row.price}>
                      <th scope="row">
                        {money(row.price)}
                        <small>{row.current ? "Giá hiện tại" : `${row.changePercent > 0 ? "Tăng giá" : "Hạ giá"} ${Math.abs(row.changePercent)}%`}</small>
                        {isBest && <span className="sim-badge">Lợi nhuận cao nhất</span>}
                      </th>
                      <td>
                        <strong>{count(row.units)} cái</strong>
                        {!row.current && <small>khoảng {count(row.low)}–{count(row.high)}</small>}
                        {row.capped && <small className="sim-over-stock">vượt tồn, chỉ tính {count(stock)} cái</small>}
                      </td>
                      <td>{row.current ? "—" : `${row.upliftPercent > 0 ? "+" : ""}${row.upliftPercent.toLocaleString("vi-VN")}%`}</td>
                      <td>{row.profit === null ? "—" : money(row.profit)}</td>
                      <td><Button onClick={() => onApply(row.price, Math.round(row.sellable), Math.round(reference.sellable))} size="sm" type="button" variant="outline">Thử mức này</Button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="bd-modal-note">
            Đây là mức thay đổi điển hình khi đổi giá, mỗi mặt hàng có thể nhạy giá hơn hoặc kém hơn; khoảng nêu là mức có khả năng cao (khoảng 80%).
            Ngay sau khi đổi giá, khách có thể mua chậm lại hoặc mua dồn trong vài ngày; bảng đã tính phần này.
            Lợi nhuận gộp chưa trừ chi phí khác và đã giới hạn theo tồn có thể bán ({count(stock)} cái){basis.stock.incoming > 0 ? `; ${count(basis.stock.incoming)} cái đang về chưa được tính` : ""}. Chỉ ước lượng được giá tăng hoặc giảm tối đa 20%.
          </p>
        </>
      )}
    </div>
  );
}
