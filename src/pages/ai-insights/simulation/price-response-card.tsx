import { useId } from "react";
import { TrendingUp } from "lucide-react";

import type { PriceResponse, SimulationBasis } from "@/api/profit-simulation";
import { Button } from "@/components/ui/button";
import { posMoney } from "../pos-format";
import type { Horizon } from "./scenario";

type Ready = Extract<PriceResponse, { status: "READY" }>;
export type PriceRow = {
  discountPercent: number; units: number; low: number; high: number; upliftPercent: number;
  /** Units that can really be sold from the stock on hand and on order. */
  sellable: number; capped: boolean; profit: number | null;
};

/** Gross profit of each discount level, limited by the stock the shop has or has ordered; null when price or cost is unknown. */
export function priceRows(levels: Ready["levels"], price: number | null, cost: number | null, stock: number): PriceRow[] {
  return levels.map((level) => {
    const sellable = Math.min(level.units, stock);
    const profit = price === null || cost === null ? null : sellable * (price * (1 - level.discountPercent / 100) - cost);
    return { ...level, sellable, capped: level.units > stock, profit };
  });
}

export function bestRow(rows: PriceRow[]): PriceRow | null {
  const priced = rows.filter((row) => row.profit !== null);
  if (!priced.length) return null;
  return priced.reduce((best, row) => ((row.profit as number) > (best.profit as number) + 1e-9 ? row : best));
}

const count = (value: number) => Math.round(value).toLocaleString("vi-VN");

type Props = {
  basis: SimulationBasis; days: Horizon; price: number | null; cost: number | null; activeDiscount: number | null;
  state: { loading: boolean; error: string; data: PriceResponse | null };
  onRetry: () => void;
  onApply: (discountPercent: number, quantity: number, referenceQuantity: number) => void;
};

/** "How much more will sell if I cut the price by X%?": the table the discount presets cannot give. */
export function PriceResponseCard({ basis, days, price, cost, activeDiscount, state, onRetry, onApply }: Props) {
  const uid = useId();
  const { data } = state;
  const ready = data?.status === "READY" ? data : null;
  const stock = basis.stock.sellable + basis.stock.incoming;
  const rows = ready ? priceRows(ready.levels, price, cost, stock) : [];
  const best = bestRow(rows);
  const reference = rows.find((row) => row.discountPercent === 0);

  return (
    <section aria-labelledby={`${uid}-title`} className="sl-section sim-response">
      <div className="sl-section-head">
        <div>
          <h3 id={`${uid}-title`}><TrendingUp aria-hidden="true" size={16} /> Giảm bao nhiêu thì bán thêm bao nhiêu?</h3>
          <p>Ước lượng số bán trong {days} ngày tới nếu giảm giá đồng đều cả kỳ, tính theo lịch sử bán, ngày lễ và ngày nghỉ của mã hàng này. Bấm “Thử mức này” để đưa vào kịch bản bên dưới.</p>
        </div>
      </div>
      {state.loading && <p className="bd-modal-note" role="status">Đang ước lượng theo từng mức giảm…</p>}
      {state.error && <div className="sim-calc-error"><p className="sim-error">{state.error}</p><Button onClick={onRetry} size="sm" type="button" variant="outline">Thử lại</Button></div>}
      {data?.status === "UNAVAILABLE" && <p className="bd-modal-note">{data.reason} Bạn vẫn có thể tự nhập số lượng dự kiến ở phần kịch bản.</p>}
      {ready && reference && (
        <>
          {ready.plannedPromotion && <p className="bd-modal-note">Mã hàng này đang có khuyến mãi theo kế hoạch trong kỳ. Bảng dưới thay bằng một mức giảm đồng đều cả kỳ để so sánh.</p>}
          {ready.selectionReason !== "MODEL" && <p className="bd-modal-note">Mã hàng này bán chậm hoặc có ít ngày bán ổn định, nên mức bán nền lấy theo trung bình gần đây; chỉ phần tăng thêm do giảm giá được ước lượng.</p>}
          <div className="bd-table-wrap">
            <table className="bd-table sim-response-table">
              <caption className="sr-only">Số bán và lợi nhuận gộp ước tính theo mức giảm giá</caption>
              <thead>
                <tr><th>Mức giảm</th><th>Số bán dự kiến ({days} ngày)</th><th>Tăng so với không giảm</th><th>Lợi nhuận gộp ước tính</th><th><span className="sr-only">Hành động</span></th></tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const isBest = best !== null && row.discountPercent === best.discountPercent;
                  return (
                    <tr aria-current={activeDiscount === row.discountPercent ? "true" : undefined} className={isBest ? "best" : undefined} key={row.discountPercent}>
                      <th scope="row">{row.discountPercent === 0 ? "Không giảm" : `Giảm ${row.discountPercent}%`}{isBest && <span className="sim-badge">Lợi nhuận cao nhất</span>}</th>
                      <td>
                        <strong>{count(row.units)} cái</strong>
                        {row.discountPercent > 0 && <small>khoảng {count(row.low)}–{count(row.high)}</small>}
                        {row.capped && <small className="sim-over-stock">vượt tồn ({count(stock)} cái)</small>}
                      </td>
                      <td>{row.discountPercent === 0 ? "—" : `+${row.upliftPercent.toLocaleString("vi-VN")}%`}</td>
                      <td>{row.profit === null ? "—" : posMoney(`${Math.round(row.profit)}.00`)}</td>
                      <td><Button onClick={() => onApply(row.discountPercent, Math.round(row.units), Math.round(reference.units))} size="sm" type="button" variant="outline">Thử mức này</Button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <p className="bd-modal-note">
            Đây là mức tăng điển hình khi giảm giá, mỗi mặt hàng có thể nhạy giá hơn hoặc kém hơn; khoảng nêu là mức có khả năng cao (khoảng 80%).
            Lợi nhuận gộp chưa trừ chi phí khác và đã giới hạn theo tồn hiện có và đang về. Mức giảm dưới 10% không được ước lượng vì ít có dữ liệu để tin cậy.
            {ready.clipped && " Mức giảm trên 50% được tính như 50%."}
          </p>
        </>
      )}
    </section>
  );
}
