import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";

import { getLotSimulation, type LotScenario, type LotSimulation as LotSimulationData, type LotSimulationLot } from "@/api/profit-simulation";
import { Button } from "@/components/ui/button";
import { ErrorBox, useLoad } from "@/pages/purchases/shared";
import { posMoney } from "../pos-format";
import { LotProfitChart } from "./lot-chart";
import { defaultStart, discountsAt, handlingText, lotLinkFor, promotionLinkFor, returnLinkFor, soldOf, termsLinkFor, termsText } from "./lot-model";

type Ready = Extract<LotSimulationData, { status: "READY" }>;
type AtMark = Extract<LotSimulationData, { status: "AT_MARK" }>;
type Phases = Pick<LotSimulationData, "thresholds" | "markDay" | "markDate" | "returnTerms" | "handling" | "markBy" | "returnInfo">;

const money = (value: number) => posMoney(`${Math.round(value)}.00`);
const units = (value: number) => Math.round(value).toLocaleString("vi-VN");
const shortDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const fullDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
const addDays = (day: string, offset: number) => new Date(Date.parse(`${day}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
/** "lãi khoảng 1.200.000 ₫" or "lỗ khoảng 300.000 ₫" */
const profitText = (value: number) => (value >= 0 ? `lãi khoảng ${money(value)}` : `lỗ khoảng ${money(-value)}`);
const signed = (value: number) => `${value >= 0 ? "+" : "−"} ${money(Math.abs(value))}`;
const label = (scenario: LotScenario) => (scenario.discountPercent > 0 ? `Giảm ${scenario.discountPercent}%` : "Giữ giá");

function LotFacts({ lot, phases }: { lot: LotSimulationLot; phases: Phases }) {
  const { thresholds } = phases;
  return (
    <>
      <dl className="lot-facts">
        <div><dt>Số lượng còn</dt><dd>{units(lot.quantity)} sản phẩm</dd></div>
        <div><dt>Hạn dùng</dt><dd>{fullDate(lot.expirationDate)}<small>{lot.daysToExpiry >= 0 ? `Còn ${units(lot.daysToExpiry)} ngày` : "Đã hết hạn"}</small></dd></div>
        <div><dt>Giá bán / giá vốn</dt><dd>{money(Number(lot.unitPrice))}<small>vốn {money(Number(lot.unitCost))}</small></dd></div>
        <div><dt>Vốn đang giữ</dt><dd>{money(lot.quantity * Number(lot.unitCost))}</dd></div>
        <div><dt>Mốc xử lý</dt><dd>{shortDate(phases.markDate)}<small>còn {thresholds.clearanceDays} ngày hạn{phases.markBy === "SUPPLIER" ? ` · sớm hơn mốc SKU (${thresholds.skuClearanceDays ?? "?"} ngày) để kịp trả NCC` : thresholds.custom ? " · mốc riêng của sản phẩm" : ""}</small></dd></div>
        <div><dt>Tại mốc xử lý</dt><dd>{phases.handling === "RETURN" ? "Trả nhà cung cấp" : "Cách ly lô"}<small>{handlingText(phases)}</small></dd></div>
      </dl>
      <p className="bd-modal-note" role="status">
        Từ mốc xử lý cửa hàng ngừng bán lô này. {termsText(phases)}{" "}
        {phases.returnTerms.source === "NONE"
          ? <Link to={termsLinkFor(phases)}>Khai chính sách đổi trả</Link>
          : <Link to={termsLinkFor(phases)}>Xem hoặc sửa chính sách</Link>}
      </p>
      {lot.earlierLots.length > 0 && (
        <p className="bd-modal-note" role="status">
          Sản phẩm này còn {lot.earlierLots.length} lô hết hạn sớm hơn ({lot.earlierLots.map((item) => `${item.lotNumber}: ${units(item.quantity)} sản phẩm, hạn ${shortDate(item.expirationDate)}`).join("; ")}).
          Hàng được bán lô hết hạn sớm trước, nên lô này chỉ bắt đầu bán khi các lô đó hết hàng hoặc đến mốc xử lý của chúng.
        </p>
      )}
    </>
  );
}

function Conclusion({ sim, advised }: { sim: Ready; advised: LotScenario | null }) {
  const base = sim.noPromotion;
  const mark = shortDate(sim.markDate);
  const handle = handlingText(sim);
  let title: string;
  let body: ReactNode;
  if (advised) {
    title = `Nên giảm ${advised.discountPercent}% cho lô từ ${shortDate(addDays(sim.today, advised.startDay))} đến ${mark}`;
    body = (
      <>
        Dự kiến bán khoảng {units(soldOf(advised.mid))} sản phẩm trước mốc xử lý
        {advised.mid.leftover >= 0.5 ? <>, còn khoảng {units(advised.mid.leftover)} sẽ {handle}</> : ", không còn hàng phải xử lý"}.
        {" "}Kết quả của lô: {profitText(advised.mid.result)}, hơn giữ giá khoảng {money(advised.mid.result - base.mid.result)}.
      </>
    );
  } else if (base.mid.leftover < 0.5) {
    title = "Giữ giá, chưa cần khuyến mãi";
    body = <>Với tốc độ bán hiện tại (khoảng {sim.baselinePerDay.toLocaleString("vi-VN")} sản phẩm/ngày), lô dự kiến bán hết trước mốc xử lý {mark}. Chỉ cần theo dõi.</>;
  } else if (!sim.responsive) {
    title = "Chưa gợi ý mức giảm";
    body = <>Chưa ước lượng được giảm giá giúp sản phẩm này bán thêm bao nhiêu. Giữ giá thì đến mốc xử lý {mark} còn khoảng {units(base.mid.leftover)} sản phẩm, sẽ {handle}: {profitText(base.mid.result)}.</>;
  } else {
    title = "Giữ giá là tốt nhất";
    body = <>Không mức giảm 10–50% nào cho kết quả tốt hơn giữ giá. Đến mốc xử lý {mark} còn khoảng {units(base.mid.leftover)} sản phẩm, sẽ {handle}: {profitText(base.mid.result)}.</>;
  }
  const leftAtMark = (advised ?? base).mid.leftover >= 0.5;
  return (
    <section aria-label="Kết luận" className="sl-section lot-result">
      <div className="sl-section-head"><div><h3>{title}</h3><p>{body}</p></div></div>
      {advised && <div className="td-detail-actions"><Button asChild size="sm"><Link to={promotionLinkFor(sim, advised)}>Tạo khuyến mãi giảm {advised.discountPercent}% cho lô</Link></Button></div>}
      {leftAtMark && (
        <p className="bd-modal-note" role="status">
          Số còn lại ở mốc mới chỉ là dự kiến. Đến {mark} hệ thống sẽ báo “Đến mốc xử lý”; khi đó {sim.handling === "RETURN" ? "lập phiếu trả nhà cung cấp" : "cách ly lô"} theo số tồn thật.
        </p>
      )}
    </section>
  );
}

function BreakdownTable({ scenario, sim }: { scenario: LotScenario; sim: Ready }) {
  const b = scenario.mid;
  const price = Number(sim.lot.unitPrice);
  const fullRevenue = b.fullPriceUnits * price;
  return (
    <div className="bd-table-wrap">
      <table className="bd-table sim-response-table">
        <caption className="sr-only">Cách tính kết quả của lô với phương án đã chọn</caption>
        <thead><tr><th>Hạng mục</th><th>Số lượng</th><th>Tiền thu</th><th>Tiền giảm giá</th></tr></thead>
        <tbody>
          {b.fullPriceUnits >= 0.05 && <tr><th scope="row">Bán giá đầy đủ trước mốc xử lý</th><td>{units(b.fullPriceUnits)}</td><td>{money(fullRevenue)}</td><td>—</td></tr>}
          {b.discountedUnits >= 0.05 && <tr><th scope="row">Khuyến mãi giảm {scenario.discountPercent}% đến mốc xử lý</th><td>{units(b.discountedUnits)}</td><td>{money(b.revenue - fullRevenue)}</td><td>{money(b.discountGiven)}</td></tr>}
          {b.leftover >= 0.05 && (sim.handling === "RETURN"
            ? <>
              <tr><th scope="row">Trả nhà cung cấp tại mốc (tiền hoàn {(sim.returnTerms.refundPct ?? 0).toLocaleString("vi-VN")}%{sim.refundCap != null ? `, hạn mức còn ${units(sim.refundCap)}` : ""})</th><td>{units(b.returnedUnits ?? b.leftover)}</td><td>{money(b.refund)}</td><td>—</td></tr>
              {b.leftover - (b.returnedUnits ?? b.leftover) >= 0.05 && <tr><th scope="row">Vượt hạn mức trả: cách ly, hủy khi hết hạn</th><td>{units(b.leftover - (b.returnedUnits ?? b.leftover))}</td><td>{money(0)}</td><td>—</td></tr>}
            </>
            : <tr><th scope="row">Cách ly tại mốc, hủy khi hết hạn</th><td>{units(b.leftover)}</td><td>{money(0)}</td><td>—</td></tr>)}
        </tbody>
        <tfoot>
          <tr><th scope="row">Tổng tiền thu về</th><td /><td>{money(b.revenue + b.refund)}</td><td>{money(b.discountGiven)}</td></tr>
          <tr><th scope="row">Giá vốn cả lô ({units(sim.lot.quantity)} × {money(Number(sim.lot.unitCost))})</th><td /><td>− {money(sim.lot.quantity * Number(sim.lot.unitCost))}</td><td /></tr>
          <tr><th scope="row">Kết quả của lô</th><td /><td><strong className={b.result >= 0 ? "sim-up" : "sim-down"}>{money(b.result)}</strong></td><td /></tr>
        </tfoot>
      </table>
    </div>
  );
}

function Result({ sim }: { sim: Ready }) {
  const [chosenStart, setChosenStart] = useState<number | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const base = sim.noPromotion;
  const advised = sim.scenarios.find((scenario) => scenario.id === sim.recommendedId) ?? null;
  const startDay = chosenStart !== null && sim.startDays.some((item) => item.startDay === chosenStart) ? chosenStart : defaultStart(sim);
  const start = sim.startDays.find((item) => item.startDay === startDay);
  const options = [base, ...discountsAt(sim, startDay)];
  const selected = options.find((scenario) => scenario.id === picked) ?? (advised && advised.startDay === startDay ? advised : base);
  const returns = sim.handling === "RETURN";

  const series = sim.startDays.map((item) => ({
    key: `s${item.startDay}`, label: item.startDay === 1 ? "Giảm từ ngày mai" : `Giảm từ ${shortDate(item.date)} (còn ${sim.thresholds.discountDays} ngày)`,
    points: discountsAt(sim, item.startDay).map((scenario) => ({ discount: scenario.discountPercent, profit: scenario.mid.result })),
  }));
  const chartLabel = `Biểu đồ kết quả của lô theo mức giảm, đã tính phần còn lại ở mốc xử lý. Giữ giá: ${profitText(base.mid.result)}.${advised ? ` Gợi ý giảm ${advised.discountPercent}%: ${profitText(advised.mid.result)}.` : ""}`;

  return (
    <>
      <Conclusion advised={advised} sim={sim} />

      <section aria-label="Các mức giảm" className="sl-section">
        <div className="sl-section-head">
          <div>
            <h3>So sánh với giữ giá</h3>
            <p>Giảm giá từ {shortDate(start?.date ?? addDays(sim.today, 1))} đến mốc xử lý {shortDate(sim.markDate)} ({units(start?.windowDays ?? sim.markDay)} ngày); phần còn lại ở mốc sẽ {handlingText(sim)}. Số liệu là mức dự kiến.</p>
          </div>
        </div>
        {sim.startDays.length > 1 && (
          <div className="lot-field">
            <label htmlFor="lot-start">Bắt đầu giảm giá</label>
            <select id="lot-start" onChange={(event) => { setChosenStart(Number(event.target.value)); setPicked(null); }} value={startDay}>
              {sim.startDays.map((item) => <option key={item.startDay} value={item.startDay}>{item.startDay === 1 ? `Từ ngày mai (${shortDate(item.date)})` : `Từ ${shortDate(item.date)} (còn ${sim.thresholds.discountDays} ngày)`}</option>)}
            </select>
          </div>
        )}
        <div className="bd-table-wrap">
          <table className="bd-table sim-response-table lot-pick-table">
            <caption className="sr-only">Số bán, số còn ở mốc xử lý, vốn mất và kết quả của lô theo từng mức giảm</caption>
            <thead>
              <tr><th>Mức giảm</th><th>Bán đến mốc</th><th>Còn tại mốc</th><th>{returns ? "Vốn mất sau tiền hoàn" : "Vốn mất khi cách ly"}</th><th>Kết quả của lô</th><th>So với giữ giá</th></tr>
            </thead>
            <tbody>
              {options.map((scenario) => {
                const isAdvised = scenario.id === sim.recommendedId;
                const isSelected = scenario.id === selected.id;
                const diff = scenario.mid.result - base.mid.result;
                return (
                  <tr className={`${isSelected ? "selected" : ""}${isAdvised ? " best" : ""}`.trim() || undefined} key={scenario.id}>
                    <th scope="row">
                      <label>
                        <input checked={isSelected} name="lot-discount" onChange={() => setPicked(scenario.id)} type="radio" />
                        <span>{label(scenario)}</span>
                      </label>
                      {isAdvised && <span className="sim-badge">Gợi ý</span>}
                    </th>
                    <td>{units(soldOf(scenario.mid))}</td>
                    <td>{units(scenario.mid.leftover)}</td>
                    <td>{money(scenario.mid.writeOff)}</td>
                    <td><strong className={scenario.mid.result >= 0 ? "sim-up" : "sim-down"}>{money(scenario.mid.result)}</strong></td>
                    <td>{scenario === base ? "—" : <span className={diff >= 0 ? "sim-up" : "sim-down"}>{signed(diff)}</span>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!sim.responsive && <p className="bd-modal-note" role="status">Chưa ước lượng được mức bán tăng thêm khi giảm giá của sản phẩm này, nên không gợi ý mức giảm; bảng cho thấy giảm giá tốn bao nhiêu nếu số bán không tăng.</p>}
        {options.some((scenario) => scenario.extrapolated) && <p className="bd-modal-note">Khuyến mãi kéo dài hơn 28 ngày được tính tiếp theo mức bán của các ngày 15–28.</p>}
        {selected !== base && selected.id !== sim.recommendedId && (
          <div className="td-detail-actions"><Button asChild size="sm" variant="outline"><Link to={promotionLinkFor(sim, selected)}>Tạo khuyến mãi giảm {selected.discountPercent}% cho lô</Link></Button></div>
        )}

        <details className="lot-details">
          <summary>Xem cách tính: {label(selected).toLowerCase()}</summary>
          <BreakdownTable scenario={selected} sim={sim} />
          <p className="bd-modal-note">
            Nếu bán kém hơn hoặc tốt hơn dự kiến: còn tại mốc khoảng {units(selected.high.leftover)}–{units(selected.low.leftover)} sản phẩm, kết quả của lô từ {money(selected.low.result)} đến {money(selected.high.result)}.
          </p>
        </details>
        {sim.startDays.length > 0 && (
          <details className="lot-details">
            <summary>Xem biểu đồ theo mức giảm</summary>
            <LotProfitChart ariaLabel={chartLabel} baseline={base.mid.result} mark={advised ? { seriesKey: `s${advised.startDay}`, discount: advised.discountPercent, profit: advised.mid.result } : null} series={series} />
          </details>
        )}
      </section>

      <details className="lot-basis" aria-label="Dựa vào đâu">
        <summary>Số liệu này dựa vào đâu?</summary>
        <ul className="td-basis">
          <li>Số bán lấy từ mô hình dự báo nhu cầu của sản phẩm, ước lượng từ lịch sử bán và các đợt khuyến mãi trước. Khoảng thấp–cao là kịch bản bán kém và bán tốt, không phải cam kết.</li>
          <li>Hàng được bán lô hết hạn trước bán trước, và mỗi lô ngừng bán ở mốc xử lý của nó; khuyến mãi lô chỉ làm tăng nhu cầu khi lô này đang là lô được bán.</li>
          <li>Phần còn lại ở mốc được tính theo điều kiện đổi trả lúc nhập hàng: trả nhà cung cấp thì được hoàn theo tỷ lệ đã khai, không trả được thì mất toàn bộ vốn.</li>
          <li>Kết quả tính theo giá vốn đang lưu, chưa trừ chi phí khác. Mô hình chỉ ước lượng được mức giảm 10–50%.</li>
        </ul>
      </details>
    </>
  );
}

/** A lot at or past its handling mark: it no longer sells, so only handling it now is left. */
function AtMarkView({ sim }: { sim: AtMark }) {
  const returns = sim.handling === "RETURN";
  return (
    <section aria-label="Đã đến mốc xử lý" className="sl-section lot-result">
      <div className="sl-section-head">
        <div>
          <h3>{returns ? "Đã đến mốc xử lý: trả nhà cung cấp" : "Đã đến mốc xử lý: cách ly lô"}</h3>
          <p>
            Lô còn {units(sim.lot.quantity)} sản phẩm, còn {units(sim.lot.daysToExpiry)} ngày đến hạn và đã qua mốc xử lý ({shortDate(sim.markDate)}).
            {" "}Cửa hàng ngừng bán lô này: {handlingText(sim)}.
          </p>
        </div>
      </div>
      <dl className="lot-stats">
        {returns && <div className="lot-stat"><dt>Nhà cung cấp hoàn</dt><dd>{money(sim.now.refund)}{sim.now.returnedUnits !== undefined && sim.now.returnedUnits < sim.lot.quantity && <small>trả {units(sim.now.returnedUnits)}/{units(sim.lot.quantity)} theo hạn mức kỳ này</small>}</dd></div>}
        <div className="lot-stat down"><dt>Vốn mất</dt><dd>{money(sim.now.writeOff)}</dd></div>
      </dl>
      <div className="td-detail-actions">
        {returns
          ? <Button asChild size="sm"><Link to={returnLinkFor(sim.lot.id)}>Lập phiếu trả nhà cung cấp</Link></Button>
          : (
            <>
              <Button asChild size="sm"><Link to={lotLinkFor(sim.lot.id)}>Cách ly lô</Link></Button>
              <Button asChild size="sm" variant="outline"><Link to={returnLinkFor(sim.lot.id)}>Lập phiếu trả nếu nhà cung cấp đồng ý nhận lại</Link></Button>
            </>
          )}
      </div>
    </section>
  );
}

/** Deciding what to do with one lot before its handling mark: keep the price or discount it, knowing what happens to what is left at the mark. */
export function LotSimulation({ lotItemId }: { lotItemId: string }) {
  const load = useLoad(() => getLotSimulation(lotItemId), [lotItemId]);
  const sim = load.data ?? null;
  return (
    <>
      {load.loading && <div className="bd-notice" role="status">Đang tính cho lô hàng…</div>}
      <ErrorBox error={load.error} />
      {load.error && <Button onClick={load.reload} size="sm" type="button" variant="outline">Thử lại</Button>}
      {sim && (
        <>
          <section aria-label="Lô hàng" className="sl-section">
            <div className="sl-section-head">
              <div>
                <h3>{sim.lot.productName} · Lô {sim.lot.lotNumber}</h3>
                <p>{sim.lot.sku}</p>
              </div>
              <Button asChild size="sm" variant="outline"><Link to={`/app/scenarios?variant=${sim.lot.variantId}`}>Mô phỏng theo cả sản phẩm</Link></Button>
            </div>
            <LotFacts lot={sim.lot} phases={sim} />
          </section>
          {sim.status === "UNAVAILABLE" && (
            <section aria-label="Chưa mô phỏng được" className="sl-section">
              <p className="bd-modal-note" role="status">{sim.reason}</p>
              {sim.markDay >= 1 && <Button asChild size="sm" variant="outline"><Link to={`/promotions?new=1&scope=LOT&lot=${sim.lot.id}`}>Tạo khuyến mãi cho lô</Link></Button>}
            </section>
          )}
          {sim.status === "AT_MARK" && <AtMarkView sim={sim} />}
          {sim.status === "READY" && <Result sim={sim} />}
        </>
      )}
    </>
  );
}
