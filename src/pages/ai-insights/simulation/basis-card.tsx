import type { SimulationBasis } from "@/api/profit-simulation";
import { displayDate } from "@/pages/business-data/shared";
import { dayOffset, posMoney } from "../pos-format";
import { HORIZONS, formatNumber, forecastQuantity, type BaselineInfo, type Horizon } from "./scenario";

const margin = (price: string, cost: string) => (Number(price) > 0 ? `${(((Number(price) - Number(cost)) / Number(price)) * 100).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%` : "Chưa tính được");

function Forecast({ basis, days, info }: { basis: SimulationBasis; days: Horizon; info: BaselineInfo }) {
  const quantity = forecastQuantity(basis, days);
  if (basis.forecast.status !== "READY" || quantity === null) {
    return <p><strong>Chưa có dự báo phù hợp</strong><small>{basis.forecast.status === "UNAVAILABLE" ? basis.forecast.reason : ""} Số lượng mốc được lấy theo bán thực tế hoặc do bạn nhập.</small></p>;
  }
  if (info.forecastTooLarge) return <p><strong>Dự báo vượt giới hạn tính toán</strong><small>Số dự báo lớn hơn 1.000.000 nên không được dùng làm mốc. Hãy tự nhập số lượng phù hợp.</small></p>;
  return <p><strong>{formatNumber(String(Math.round(Number(quantity))))} cái</strong><small>Dự kiến bán trong {days} ngày tới, tính từ dữ liệu bán đến hết {displayDate(basis.forecast.dataAsOf)}. Đây là số dự kiến, không đảm bảo sẽ bán được.</small></p>;
}

function Recent({ basis }: { basis: SimulationBasis }) {
  const { recent } = basis;
  const range = `${displayDate(recent.from)} – ${displayDate(recent.to)}`;
  if (recent.unitsSold === 0) return <p><strong>Chưa bán được cái nào</strong><small>Trong {recent.days} ngày qua ({range}).</small></p>;
  const discount = recent.discountPercent !== null && Number(recent.discountPercent) > 0 ? `, giảm giá trung bình ${Number(recent.discountPercent).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%` : "";
  return (
    <p>
      <strong>{recent.unitsSold.toLocaleString("vi-VN")} cái</strong>
      <small>Đã bán trong {recent.days} ngày qua ({range}), giá thực nhận trung bình {recent.avgNetPrice ? posMoney(recent.avgNetPrice) : "—"}{discount}, biên lợi nhuận gộp {recent.marginPercent === null ? "chưa tính được" : `${Number(recent.marginPercent).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%`}. Chưa trừ hàng trả.</small>
    </p>
  );
}

type Props = { basis: SimulationBasis; days: Horizon; info: BaselineInfo; onDays: (days: Horizon) => void };

/** The "why this starting point" card: list price and cost, forecast, what really sold lately and what is in stock. */
export function BasisCard({ basis, days, info, onDays }: Props) {
  const start = dayOffset(basis.today, 1);
  const end = dayOffset(start, days - 1);
  const { variant, stock } = basis;
  return (
    <section aria-labelledby="sim-basis-title" className="sl-section sim-basis">
      <div className="sl-section-head">
        <div>
          <h3 id="sim-basis-title">Mốc hiện tại để so sánh</h3>
          <p>Kỳ thử bắt đầu từ ngày mai: {displayDate(start)} – {displayDate(end)}. Số lượng mốc lấy từ dự báo, nếu chưa có thì theo bán thực tế.</p>
        </div>
        <div aria-label="Kỳ thử" className="sim-segmented" role="group">
          {HORIZONS.map((value) => <button aria-pressed={value === days} key={value} onClick={() => onDays(value)} type="button">{value} ngày</button>)}
        </div>
      </div>
      <div className="sim-facts">
        <article><span>Giá bán và giá vốn hiện tại</span><p><strong>{posMoney(variant.basePrice)}</strong><small>Giá vốn {posMoney(variant.costPrice)} · biên {margin(variant.basePrice, variant.costPrice)}</small></p></article>
        <article><span>Dự báo bán {days} ngày tới</span><Forecast basis={basis} days={days} info={info} /></article>
        <article><span>Thực tế gần đây</span><Recent basis={basis} /></article>
        <article><span>Tồn kho</span><p><strong>{stock.sellable.toLocaleString("vi-VN")} cái có thể bán</strong><small>{stock.incoming > 0 ? `Đang về thêm ${stock.incoming.toLocaleString("vi-VN")} cái từ đơn đặt mua.` : "Chưa có đơn đặt mua đang về."}</small></p></article>
      </div>
    </section>
  );
}
