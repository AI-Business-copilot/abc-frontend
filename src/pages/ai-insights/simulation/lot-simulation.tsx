import { useMemo, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Tags } from "lucide-react";

import { getLotSimulation, type LotSimulation as LotSimulationData, type LotSimulationLot } from "@/api/profit-simulation";
import { Button } from "@/components/ui/button";
import { ErrorBox, useLoad } from "@/pages/purchases/shared";
import { posMoney } from "../pos-format";
import { LotProfitChart } from "./lot-chart";
import {
  CLEARANCE_DISCOUNTS, DEFAULT_CLEARANCE_DISCOUNT, DEFAULT_HANDLING, DEFAULT_REFUND_PCT, RISK_LABELS, bestStart, clearanceLinkFor, clearanceSellShare, parseRefund, pickBest,
  promotionLinkFor, returnLinkFor, rowsFor, withHandling, type Handling, type LotRow,
} from "./lot-model";

type Ready = Extract<LotSimulationData, { status: "READY" }>;
type Phases = Pick<LotSimulationData, "thresholds" | "markDay" | "markDate" | "today">;
type Method = "CLEARANCE" | "RETURN";

const money = (value: number) => posMoney(`${Math.round(value)}.00`);
const units = (value: number) => Math.round(value).toLocaleString("vi-VN");
const shortDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}`;
const fullDate = (day: string) => `${day.slice(8, 10)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
const addDays = (day: string, offset: number) => new Date(Date.parse(`${day}T00:00:00Z`) + offset * 86_400_000).toISOString().slice(0, 10);
/** "lãi khoảng 1.200.000 ₫" or "lỗ khoảng 300.000 ₫" */
const profitText = (value: number) => (value >= 0 ? `lãi khoảng ${money(value)}` : `lỗ khoảng ${money(-value)}`);
const soldOf = (outcome: { fullPriceUnits: number; discountedUnits: number }) => outcome.fullPriceUnits + outcome.discountedUnits;
const tone = (value: number) => (value >= 0 ? "up" : "down");

function Step({ number, title, subtitle, label, children }: { number: number; title: string; subtitle: ReactNode; label: string; children: ReactNode }) {
  return (
    <section aria-label={label} className="sl-section lot-step">
      <div className="lot-step-head">
        <span aria-hidden="true" className="lot-step-no">{number}</span>
        <div><h3>{title}</h3><p className="sl-section-note">{subtitle}</p></div>
      </div>
      {children}
    </section>
  );
}

function Stat({ label, value, note, kind }: { label: string; value: ReactNode; note?: ReactNode; kind?: "up" | "down" }) {
  return (
    <div className={`lot-stat${kind ? ` ${kind}` : ""}`}>
      <dt>{label}</dt>
      <dd>{value}</dd>
      {note && <small>{note}</small>}
    </div>
  );
}

function LotFacts({ lot, phases }: { lot: LotSimulationLot; phases: Phases }) {
  const { thresholds } = phases;
  return (
    <>
      <dl className="lot-facts">
        <div><dt>Số lượng còn</dt><dd>{units(lot.quantity)} sản phẩm</dd></div>
        <div><dt>Hạn dùng</dt><dd>{fullDate(lot.expirationDate)}<small>{lot.daysToExpiry >= 0 ? `Còn ${units(lot.daysToExpiry)} ngày` : "Đã hết hạn"}</small></dd></div>
        <div><dt>Giá bán / giá vốn</dt><dd>{money(Number(lot.unitPrice))}<small>vốn {money(Number(lot.unitCost))}</small></dd></div>
        <div><dt>Vốn đang giữ</dt><dd>{money(lot.quantity * Number(lot.unitCost))}</dd></div>
        <div><dt>Mốc xử lý</dt><dd>Còn {thresholds.clearanceDays} ngày<small>{shortDate(phases.markDate)}{thresholds.custom ? " · mốc riêng của sản phẩm" : ""}</small></dd></div>
      </dl>
      {lot.earlierLots.length > 0 && (
        <p className="bd-modal-note" role="status">
          Sản phẩm này còn {lot.earlierLots.length} lô hết hạn sớm hơn ({lot.earlierLots.map((item) => `${item.lotNumber}: ${units(item.quantity)} sản phẩm, hạn ${shortDate(item.expirationDate)}`).join("; ")}).
          Hàng được bán lô hết hạn sớm trước, nên lô này chỉ bắt đầu bán khi các lô đó hết hàng hoặc hết hạn.
        </p>
      )}
    </>
  );
}

/** The two phases side by side, as wide as the days they last. */
function Timeline({ sim, startDate }: { sim: Ready; startDate: string }) {
  const past = sim.markDay < 1;
  const promoDays = Math.max(1, sim.markDay);
  const handleDays = Math.max(1, Math.min(sim.thresholds.clearanceDays, sim.lot.daysToExpiry));
  return (
    <ol aria-label="Hai giai đoạn" className="lot-phases">
      {!past && (
        <li className="promo" style={{ flexGrow: promoDays }}>
          <strong>Giai đoạn khuyến mãi</strong>
          <span>từ {shortDate(startDate)} đến {shortDate(sim.markDate)} · còn {units(sim.lot.daysToExpiry)}–{sim.thresholds.clearanceDays} ngày hạn</span>
          <small>Giảm giá để bán bớt hàng.</small>
        </li>
      )}
      <li className="handle" style={{ flexGrow: handleDays }}>
        <strong>Giai đoạn xử lý</strong>
        <span>{past ? "ngay bây giờ" : `từ ${shortDate(addDays(sim.markDate, 1))}`} đến hết hạn {shortDate(sim.lot.expirationDate)}</span>
        <small>Không giảm giá thường nữa: xả rẻ hoặc trả nhà cung cấp.</small>
      </li>
    </ol>
  );
}

function BreakdownTable({ row, sim }: { row: LotRow; sim: Ready }) {
  const b = row.mid;
  const handled = row.kind !== "NOTHING";
  return (
    <div className="bd-table-wrap">
      <table className="bd-table sim-response-table">
        <caption className="sr-only">Cách tính lãi lỗ của phương án đã chọn</caption>
        <thead><tr><th>Hạng mục</th><th>Số lượng</th><th>Tiền thu</th><th>Tiền giảm giá</th></tr></thead>
        <tbody>
          {b.fullPriceUnits >= 0.05 && <tr><th scope="row">{row.kind === "NOTHING" ? "Bán bình thường đến hết hạn" : "Bán giá đầy đủ trước mốc xử lý"}</th><td>{units(b.fullPriceUnits)}</td><td>{money(b.fullRevenue)}</td><td>—</td></tr>}
          {b.discountedUnits >= 0.05 && <tr><th scope="row">Khuyến mãi giảm {b.discountPercent}% đến mốc xử lý</th><td>{units(b.discountedUnits)}</td><td>{money(b.discountedRevenue)}</td><td>{money(b.promotionDiscount)}</td></tr>}
          {handled && b.clearanceUnits >= 0.05 && <tr><th scope="row">Xả rẻ giảm {b.clearancePercent}%</th><td>{units(b.clearanceUnits)}</td><td>{money(b.clearanceRevenue)}</td><td>{money(b.clearanceDiscount)}</td></tr>}
          {handled && b.returnedUnits >= 0.05 && <tr><th scope="row">Trả nhà cung cấp (tiền hoàn)</th><td>{units(b.returnedUnits)}</td><td>{money(b.refund)}</td><td>—</td></tr>}
          {b.destroyedUnits >= 0.05 && <tr><th scope="row">Hủy hoặc hết hạn</th><td>{units(b.destroyedUnits)}</td><td>{money(0)}</td><td>—</td></tr>}
        </tbody>
        <tfoot>
          <tr><th scope="row">Tổng tiền thu</th><td /><td>{money(b.revenue)}</td><td>{money(b.discountGiven)}</td></tr>
          <tr><th scope="row">Giá vốn cả lô ({units(sim.lot.quantity)} × {money(Number(sim.lot.unitCost))})</th><td /><td>− {money(b.cost)}</td><td /></tr>
          <tr><th scope="row">Lãi / lỗ của lô</th><td /><td><strong className={b.profit >= 0 ? "sim-up" : "sim-down"}>{money(b.profit)}</strong></td><td /></tr>
        </tfoot>
      </table>
    </div>
  );
}

const pickLabel = (row: LotRow) => (row.kind === "DISCOUNT" ? `Giảm ${row.scenario.discountPercent}%` : "Không giảm giá");

function Result({ sim }: { sim: Ready }) {
  const pastMark = sim.markDay < 1;
  const [method, setMethod] = useState<Method>("CLEARANCE");
  const [clearancePct, setClearancePct] = useState(DEFAULT_CLEARANCE_DISCOUNT);
  const [refundText, setRefundText] = useState(String(DEFAULT_REFUND_PCT));
  const [chosenStart, setChosenStart] = useState<number | null>(null);
  const [picked, setPicked] = useState<string | null>(null);

  const refund = parseRefund(refundText);
  const clearanceHandling: Handling = { method: "CLEARANCE", deepDiscountPct: clearancePct };
  const returnHandling: Handling | null = refund.ok ? { method: "RETURN", refundPct: refund.value } : null;
  const handling = method === "RETURN" ? returnHandling : clearanceHandling;
  // The table of discounts and the recommendation need some handling to score by; while the refund is wrong the clearance stands in.
  const scoring = handling ?? DEFAULT_HANDLING;

  const defaultStart = useMemo(() => bestStart(sim, scoring), [sim, scoring]);
  const startDay = chosenStart !== null && sim.startDays.some((item) => item.startDay === chosenStart) ? chosenStart : defaultStart;
  const rows = useMemo(() => rowsFor(sim, startDay, scoring), [sim, startDay, scoring]);
  const best = pickBest(rows, sim.responsive);
  const options = pastMark ? [] : [rows.handleOnly, ...rows.discounts];
  const base = options.find((row) => row.id === picked) ?? (pastMark ? rows.handleOnly : best.row);
  const start = sim.startDays.find((item) => item.startDay === startDay);
  const startDate = start?.date ?? addDays(sim.today, 1);
  const sellsOut = rows.nothing.mid.leftover < 0.5;
  const left = base.mid.leftover;
  const hasLeft = left >= 0.5;
  const stepOfHandling = pastMark ? 1 : 2;

  const clearanceRow = withHandling(sim, base, clearanceHandling);
  const returnRow = returnHandling ? withHandling(sim, base, returnHandling) : null;
  const final = handling ? withHandling(sim, base, hasLeft ? handling : { method: "NONE" }) : null;
  const diff = final ? final.profit.mid - rows.nothing.profit.mid : 0;

  const series = sim.startDays.map((item) => ({
    key: `s${item.startDay}`, label: item.startDay === 1 ? "Giảm từ ngày mai" : `Giảm từ ${shortDate(item.date)} (còn ${sim.thresholds.discountDays} ngày)`,
    points: rowsFor(sim, item.startDay, scoring).discounts.map((row) => ({ discount: row.scenario.discountPercent, profit: row.profit.mid })),
  }));
  const chartLabel = `Biểu đồ lãi hoặc lỗ của lô theo mức giảm trong giai đoạn khuyến mãi, đã tính cả cách xử lý ở mốc. Nếu không làm gì: ${profitText(rows.nothing.profit.mid)}. ${best.row.kind === "DISCOUNT" ? `Gợi ý giảm ${best.row.scenario.discountPercent}%: ${profitText(best.row.profit.mid)}.` : `Gợi ý: ${pickLabel(best.row).toLowerCase()}: ${profitText(best.row.profit.mid)}.`}`;

  return (
    <>
      <section aria-label="Nếu không làm gì" className="sl-section">
        <div className="sl-section-head"><div><h3>Nếu không làm gì</h3><p>Bán bình thường với tốc độ hiện tại (khoảng {sim.baselinePerDay.toLocaleString("vi-VN")} sản phẩm/ngày) đến hết hạn.</p></div></div>
        <dl className="lot-stats">
          <Stat label="Bán được trước hạn" note={`trong ${units(sim.lot.daysToExpiry)} ngày còn lại`} value={`khoảng ${units(soldOf(rows.nothing.mid))} sản phẩm`} />
          <Stat kind={sellsOut ? undefined : "down"} label="Hết hạn, phải bỏ" note={sellsOut ? undefined : `vốn ${money(rows.nothing.mid.leftover * Number(sim.lot.unitCost))}`} value={`khoảng ${units(rows.nothing.mid.leftover)} sản phẩm`} />
          <Stat kind={tone(rows.nothing.profit.mid)} label="Lãi / lỗ của lô" value={money(rows.nothing.profit.mid)} />
        </dl>
        <p className="td-summary">Còn khoảng {units(rows.nothing.mid.leftover)} sản phẩm hết hạn: {profitText(rows.nothing.profit.mid)}.</p>
        {sellsOut && <p className="bd-modal-note" role="status">Lô này dự kiến bán hết trước hạn ở tốc độ hiện tại nên chưa cần khuyến mãi hay xử lý; chỉ cần theo dõi.</p>}
      </section>

      <section aria-label="Hai giai đoạn" className="sl-section">
        <div className="sl-section-head"><div><h3>Kế hoạch hai giai đoạn</h3><p>Hạn còn dài thì giảm giá để bán bớt; còn {sim.thresholds.clearanceDays} ngày thì không giảm giá thường nữa mà xử lý phần còn lại.</p></div></div>
        <Timeline sim={sim} startDate={startDate} />
        {pastMark && <p className="bd-modal-note" role="status">Lô đã qua mốc xử lý (còn {units(sim.lot.daysToExpiry)} ngày), nên không còn giai đoạn khuyến mãi: chỉ còn xử lý số hàng này.</p>}
      </section>

      {!pastMark && (
        <Step
          label="Bước 1: giảm giá"
          number={1}
          subtitle={<>Chọn mức giảm cho giai đoạn khuyến mãi, từ {shortDate(startDate)} đến {shortDate(sim.markDate)} ({units(start?.windowDays ?? sim.markDay)} ngày). Số bán tính từ lịch sử bán và các đợt khuyến mãi trước của sản phẩm.</>}
          title="Giảm giá khi hạn còn dài"
        >
          {sim.startDays.length > 1 && (
            <div className="lot-field">
              <label htmlFor="lot-start">Bắt đầu giảm giá</label>
              <select id="lot-start" onChange={(event) => setChosenStart(Number(event.target.value))} value={startDay}>
                {sim.startDays.map((item) => <option key={item.startDay} value={item.startDay}>{item.startDay === 1 ? `Từ ngày mai (${shortDate(item.date)})` : `Từ ${shortDate(item.date)} (còn ${sim.thresholds.discountDays} ngày)`}</option>)}
              </select>
            </div>
          )}
          <div className="bd-table-wrap">
            <table className="bd-table sim-response-table lot-pick-table">
              <caption className="sr-only">Số bán, số còn ở mốc xử lý, tiền giảm giá và lãi lỗ của lô theo từng mức giảm</caption>
              <thead>
                <tr><th>Mức giảm</th><th>Bán đến mốc xử lý</th><th>Còn ở mốc xử lý</th><th>Tiền giảm giá</th><th>Lãi / lỗ cả lô <small>nếu xử lý như bước 2</small></th></tr>
              </thead>
              <tbody>
                {options.map((row) => {
                  const isBest = row.id === best.row.id && (row.kind === "DISCOUNT" || best.beatsNothing);
                  const selected = row.id === base.id;
                  return (
                    <tr className={`${selected ? "selected" : ""}${isBest ? " best" : ""}`.trim() || undefined} key={row.id}>
                      <th scope="row">
                        <label>
                          <input checked={selected} name="lot-discount" onChange={() => setPicked(row.id)} type="radio" />
                          <span>{pickLabel(row)}</span>
                        </label>
                        {isBest && <span className="sim-badge">Gợi ý</span>}
                      </th>
                      <td><strong>{units(soldOf(row.scenario.mid))}</strong><small>khoảng {units(soldOf(row.scenario.low))}–{units(soldOf(row.scenario.high))}</small></td>
                      <td><strong>{units(row.mid.leftover)}</strong><small>khoảng {units(row.high.leftover)}–{units(row.low.leftover)}</small></td>
                      <td>{row.kind === "DISCOUNT" ? money(row.mid.promotionDiscount) : "—"}</td>
                      <td><strong className={row.profit.mid >= 0 ? "sim-up" : "sim-down"}>{money(row.profit.mid)}</strong><small>khoảng {money(row.profit.low)} đến {money(row.profit.high)}</small></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {!sim.responsive && <p className="bd-modal-note" role="status">Chưa ước lượng được mức bán tăng thêm khi giảm giá của sản phẩm này, nên không gợi ý mức giảm; bảng cho thấy giảm giá tốn bao nhiêu nếu số bán không tăng.</p>}
          {rows.discounts.some((row) => row.scenario.extrapolated) && <p className="bd-modal-note">Khuyến mãi kéo dài hơn 28 ngày được tính tiếp theo mức bán của các ngày 15–28.</p>}
        </Step>
      )}

      <Step
        label={pastMark ? "Bước 1: xử lý" : "Bước 2: xử lý"}
        number={stepOfHandling}
        subtitle={pastMark
          ? <>Còn {units(left)} sản phẩm, đã qua mốc xử lý. Chọn cách xử lý.</>
          : hasLeft
            ? <>Với {pickLabel(base).toLowerCase()} ở bước 1, đến mốc xử lý ({shortDate(sim.markDate)}) còn khoảng {units(left)} sản phẩm (khoảng {units(base.high.leftover)}–{units(base.low.leftover)}). Chọn cách xử lý số hàng này.</>
            : <>Với {pickLabel(base).toLowerCase()} ở bước 1, đến mốc xử lý dự kiến không còn hàng, nên không cần xử lý thêm.</>}
        title="Xử lý số hàng còn hạn ngắn"
      >
        {hasLeft && (
          <div className="lot-methods" role="radiogroup" aria-label="Cách xử lý">
            <div className={`lot-method${method === "CLEARANCE" ? " selected" : ""}`}>
              <label className="lot-method-title">
                <input checked={method === "CLEARANCE"} name="lot-method" onChange={() => setMethod("CLEARANCE")} type="radio" />
                <span><strong>Xả rẻ</strong><small>Bán giảm sâu để thu hồi vốn, từ {shortDate(addDays(sim.markDate, 1))} đến hết hạn.</small></span>
              </label>
              <div className="sim-presets" role="group" aria-label="Mức giảm khi xả rẻ">
                {CLEARANCE_DISCOUNTS.map((value) => (
                  <button aria-pressed={clearancePct === value} key={value} onClick={() => { setClearancePct(value); setMethod("CLEARANCE"); }} type="button">Giảm {value}%</button>
                ))}
              </div>
              <p className="lot-method-line">
                Giảm {clearancePct}% dự kiến bán khoảng {units(left * clearanceSellShare(clearancePct))}/{units(left)} sản phẩm; giảm sâu hơn bán được nhiều hơn một ít.
              </p>
              <dl className="lot-method-result">
                <div><dt>Thu về</dt><dd>{money(clearanceRow.mid.clearanceRevenue)}</dd></div>
                <div><dt>Hủy</dt><dd>{units(clearanceRow.mid.destroyedUnits)} sản phẩm</dd></div>
                <div><dt>Lãi / lỗ cả lô</dt><dd className={clearanceRow.profit.mid >= 0 ? "sim-up" : "sim-down"}>{money(clearanceRow.profit.mid)}</dd></div>
              </dl>
              <small className="lot-method-note">Số bán là ước lượng của hệ thống, vì chưa có lịch sử bán ở mức giảm sâu như vậy.</small>
            </div>
            <div className={`lot-method${method === "RETURN" ? " selected" : ""}`}>
              <label className="lot-method-title">
                <input checked={method === "RETURN"} name="lot-method" onChange={() => setMethod("RETURN")} type="radio" />
                <span><strong>Trả nhà cung cấp</strong><small>Trả cả {units(left)} sản phẩm còn lại trước khi hết hạn.</small></span>
              </label>
              <div className={`sim-field${refund.ok ? "" : " invalid"}`}>
                <label htmlFor="lot-refund">Nhà cung cấp hoàn bao nhiêu % giá vốn</label>
                <span className="sim-input">
                  <input aria-invalid={refund.ok ? undefined : true} id="lot-refund" inputMode="decimal" onChange={(event) => { setRefundText(event.target.value); setMethod("RETURN"); }} type="text" value={refundText} />
                  <span>%</span>
                </span>
                {!refund.ok && <small className="sim-error" role="alert">{refund.message}</small>}
              </div>
              <dl className="lot-method-result">
                <div><dt>Tiền hoàn</dt><dd>{returnRow ? money(returnRow.mid.refund) : "—"}</dd></div>
                <div><dt>Hủy</dt><dd>0 sản phẩm</dd></div>
                <div><dt>Lãi / lỗ cả lô</dt><dd className={returnRow && returnRow.profit.mid >= 0 ? "sim-up" : "sim-down"}>{returnRow ? money(returnRow.profit.mid) : "—"}</dd></div>
              </dl>
              <small className="lot-method-note">Tỷ lệ hoàn và hạn trả theo thỏa thuận với nhà cung cấp; hãy xác nhận trước với họ.</small>
            </div>
          </div>
        )}
      </Step>

      {final && (
        <section aria-label="Kết quả dự kiến" className="sl-section lot-result">
          <div className="sl-section-head"><div><h3><Tags aria-hidden="true" size={16} /> Kết quả dự kiến</h3><p>Theo lựa chọn ở các bước trên; có thể đổi để so sánh.</p></div></div>
          <dl className="lot-stats">
            <Stat kind={tone(final.profit.mid)} label="Lãi / lỗ của lô" note={`khoảng ${money(final.profit.low)} đến ${money(final.profit.high)}`} value={money(final.profit.mid)} />
            <Stat kind={tone(diff)} label="So với không làm gì" note={`không làm gì: ${money(rows.nothing.profit.mid)}`} value={`${diff >= 0 ? "+" : "−"} ${money(Math.abs(diff))}`} />
            <Stat label="Tổng tiền giảm giá" note="khuyến mãi và xả rẻ" value={money(final.mid.discountGiven)} />
            <Stat label="Hàng phải hủy" note={`rủi ro: ${RISK_LABELS[final.risk].toLowerCase()}`} value={`${units(final.mid.destroyedUnits)} sản phẩm`} />
          </dl>
          <ol aria-label="Kế hoạch" className="lot-plan">
            {!pastMark && (
              <li>
                <strong>{shortDate(startDate)} – {shortDate(sim.markDate)}:</strong>{" "}
                {base.kind === "DISCOUNT" ? <>giảm {base.scenario.discountPercent}%, dự kiến bán khoảng {units(soldOf(base.scenario.mid))} sản phẩm</> : <>chưa giảm giá, bán bình thường khoảng {units(soldOf(base.scenario.mid))} sản phẩm</>}.
              </li>
            )}
            <li>
              <strong>{pastMark ? "Ngay bây giờ" : `${shortDate(addDays(sim.markDate, 1))} – ${shortDate(sim.lot.expirationDate)}`}:</strong>{" "}
              {!hasLeft && "không còn hàng cần xử lý"}
              {hasLeft && method === "CLEARANCE" && <>xả rẻ giảm {clearancePct}%, dự kiến bán khoảng {units(final.mid.clearanceUnits)} sản phẩm, hủy {units(final.mid.destroyedUnits)}</>}
              {hasLeft && method === "RETURN" && <>trả {units(final.mid.returnedUnits)} sản phẩm cho nhà cung cấp, hoàn {money(final.mid.refund)}</>}.
            </li>
          </ol>
          <p className="td-summary">
            {profitText(final.profit.mid)} thay vì {profitText(rows.nothing.profit.mid)} khi không làm gì.
            {!pastMark && best.row.id === base.id && best.beatsNothing ? " Đây là phương án hệ thống gợi ý." : ""}
          </p>
          {!pastMark && !best.beatsNothing && <p className="bd-modal-note" role="status">Với cách xử lý đang chọn, tiếp tục bán bình thường đến hết hạn cho kết quả tốt hơn hoặc bằng. Hãy thử cách xử lý khác ở bước 2.</p>}
          {final.risk !== "LOW" && <p className="bd-modal-note" role="status">Nếu bán kém hơn dự kiến, có thể phải hủy khoảng {units(final.low.destroyedUnits)} sản phẩm (rủi ro phải hủy hàng: {RISK_LABELS[final.risk].toLowerCase()}).</p>}
          <div className="td-detail-actions">
            {base.kind === "DISCOUNT" && <Button asChild size="sm"><Link to={promotionLinkFor(sim, base.scenario)}>Tạo khuyến mãi giảm {base.scenario.discountPercent}% cho lô</Link></Button>}
            {hasLeft && pastMark && method === "CLEARANCE" && <Button asChild size="sm"><Link to={clearanceLinkFor(sim, clearancePct)}>Tạo khuyến mãi xả rẻ giảm {clearancePct}% cho lô</Link></Button>}
            {hasLeft && pastMark && method === "RETURN" && refund.ok && <Button asChild size="sm"><Link to={returnLinkFor(sim.lot.id, refund.value)}>Lập phiếu trả nhà cung cấp</Link></Button>}
          </div>
          {hasLeft && !pastMark && (
            <p className="bd-modal-note" role="status">
              Số hàng còn lại ở mốc xử lý mới chỉ là dự kiến. Đến {shortDate(sim.markDate)} (còn {sim.thresholds.clearanceDays} ngày) hệ thống sẽ báo “Đến mốc xử lý”; khi đó mở lại màn này và {method === "CLEARANCE" ? "tạo khuyến mãi xả rẻ" : "lập phiếu trả nhà cung cấp"} theo số tồn thật.
            </p>
          )}
          <details className="lot-details">
            <summary>Xem cách tính</summary>
            <BreakdownTable row={final} sim={sim} />
          </details>
        </section>
      )}
      {!final && <section className="sl-section"><p className="bd-modal-note" role="status">Hãy nhập tỷ lệ hoàn hợp lệ ở bước xử lý để xem kết quả.</p></section>}

      {!pastMark && (
        <section aria-label="Biểu đồ" className="sl-section">
          <div className="sl-section-head"><div><h3>Lãi / lỗ của lô theo mức giảm</h3><p>Đường cao nhất là mức giảm cân bằng giữa hàng phải hủy và tiền giảm giá, theo cách xử lý đang chọn.</p></div></div>
          <LotProfitChart ariaLabel={chartLabel} atZero={rows.handleOnly.profit.mid} baseline={rows.nothing.profit.mid} mark={base.kind === "DISCOUNT" ? { seriesKey: `s${startDay}`, discount: base.scenario.discountPercent, profit: base.profit.mid } : null} series={series} />
        </section>
      )}

      <details className="lot-basis" aria-label="Dựa vào đâu">
        <summary>Số liệu này dựa vào đâu?</summary>
        <ul className="td-basis">
          <li>Số bán trong giai đoạn khuyến mãi lấy từ mô hình dự báo nhu cầu của sản phẩm, ước lượng từ lịch sử bán và các đợt khuyến mãi trước. Khoảng thấp–cao là kịch bản bán kém và bán tốt, không phải cam kết.</li>
          <li>Hàng được bán lô hết hạn trước bán trước; khuyến mãi lô chỉ làm tăng nhu cầu khi lô này đang là lô được bán, và chỉ giảm giá cho hàng lấy từ lô này.</li>
          <li>Từ mốc xử lý, phần còn lại chỉ đi vào cách xử lý bạn chọn, không tính bán bình thường thêm. Số bán khi xả rẻ là ước lượng; tiền hoàn của nhà cung cấp là số bạn nhập.</li>
          <li>Lãi/lỗ tính theo giá vốn đang lưu, chưa trừ chi phí khác. Mô hình chỉ ước lượng được mức giảm 10–50% trong giai đoạn khuyến mãi.</li>
        </ul>
      </details>
    </>
  );
}

/** Deciding what to do with one lot: a discount while its expiry is far, then how to clear what is left when it is near. */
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
          {sim.status === "UNAVAILABLE"
            ? (
              <section aria-label="Chưa mô phỏng được" className="sl-section">
                <p className="bd-modal-note" role="status">{sim.reason}</p>
                <Button asChild size="sm" variant="outline"><Link to={`/promotions?new=1&scope=LOT&lot=${sim.lot.id}`}>Tạo khuyến mãi cho lô</Link></Button>
              </section>
            )
            : <Result sim={sim} />}
        </>
      )}
    </>
  );
}
