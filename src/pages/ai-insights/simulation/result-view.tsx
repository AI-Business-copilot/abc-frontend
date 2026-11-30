import { Suspense, lazy } from "react";
import { AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, CheckCircle2, Info } from "lucide-react";
import { Link } from "react-router-dom";

import type { SimulationBasis, SimulationResult } from "@/api/profit-simulation";
import { Button } from "@/components/ui/button";
import { usePermissions } from "@/hooks/use-permissions";
import { posMoney } from "../pos-format";
import { Delta } from "../sales/kpi-cards";
import { centsOf, compactMoney, direction, fromCents } from "../sales/format";
import { bridgeSteps } from "./charts";
import {
  breakEvenNote, buildWarnings, describeChanges, formatNumber, headline, marginPoints, marginText, promotionLink, type Draft,
} from "./scenario";

const WaterfallChart = lazy(() => import("../sales/waterfall-chart").then((module) => ({ default: module.WaterfallChart })));
const BreakEvenChart = lazy(() => import("./breakeven-chart").then((module) => ({ default: module.BreakEvenChart })));

const TONE_ICON = { up: ArrowUpRight, down: ArrowDownRight, flat: ArrowRight } as const;
const loading = <p className="sim-hint" role="status">Đang tải biểu đồ…</p>;

type Props = { basis: SimulationBasis; result: SimulationResult; baseline: Draft; scenario: Draft; days: number; updating: boolean };

function Kpis({ result }: { result: SimulationResult }) {
  const loss = centsOf(result.scenario.grossProfit) < 0n;
  const points = marginPoints(result);
  const afterExpense = result.scenario.afterExpense !== null && result.baseline.afterExpense !== null && result.changes.afterExpense !== null;
  return (
    <div className="sl-kpis">
      <article className="sl-kpi">
        <header><span>Doanh thu sau giảm giá</span></header>
        <strong title={posMoney(result.scenario.revenue)}>{compactMoney(result.scenario.revenue)}</strong>
        <div className="sl-kpi-foot"><Delta change={result.changes.revenue} /></div>
        <small>Hiện tại: {compactMoney(result.baseline.revenue)}</small>
      </article>
      <article className="sl-kpi">
        <header><span>{loss ? "Lỗ gộp" : "Lợi nhuận gộp"}</span></header>
        <strong title={posMoney(result.scenario.grossProfit)}>{compactMoney(loss ? fromCents(-centsOf(result.scenario.grossProfit)) : result.scenario.grossProfit)}</strong>
        <div className="sl-kpi-foot"><Delta change={result.changes.grossProfit} /></div>
        <small>Hiện tại: {compactMoney(result.baseline.grossProfit)}</small>
      </article>
      <article className="sl-kpi">
        <header><span>Biên lợi nhuận gộp</span></header>
        <strong>{marginText(result.analysis.scenario.marginPercent)}</strong>
        <div className="sl-kpi-foot"><span className="sl-delta flat">{points ?? "Chưa so sánh được"}</span></div>
        <small>Hiện tại: {marginText(result.analysis.baseline.marginPercent)}</small>
      </article>
      {afterExpense && (
        <article className="sl-kpi">
          <header><span>Lãi gộp sau chi phí thêm</span></header>
          <strong title={posMoney(result.scenario.afterExpense!)}>{compactMoney(result.scenario.afterExpense!)}</strong>
          <div className="sl-kpi-foot"><Delta change={result.changes.afterExpense!} /></div>
          <small>Hiện tại: {compactMoney(result.baseline.afterExpense!)} · chưa phải lãi ròng</small>
        </article>
      )}
    </div>
  );
}

function Details({ result }: { result: SimulationResult }) {
  const rows = [
    { label: "Tiền hàng", key: "grossSales" }, { label: "Giảm giá", key: "discountAmount" }, { label: "Doanh thu sau giảm giá", key: "revenue" },
    { label: "Giá vốn", key: "cogs" }, { label: "Lợi nhuận gộp", key: "grossProfit" }, { label: "Sau chi phí phát sinh thêm", key: "afterExpense" },
  ] as const;
  return (
    <details className="sl-composition">
      <summary>Xem bảng so sánh và cách tính</summary>
      <div className="bd-table-wrap"><table className="bd-table">
        <thead><tr><th>Khoản mục</th><th>Hiện tại</th><th>Kịch bản</th><th>Chênh lệch</th></tr></thead>
        <tbody>{rows.map(({ label, key }) => {
          const before = result.baseline[key];
          const after = result.scenario[key];
          const change = key === "revenue" || key === "grossProfit" || key === "afterExpense" ? result.changes[key] : key === "cogs" ? result.changes.cogs : null;
          const difference = before !== null && after !== null ? fromCents(centsOf(after) - centsOf(before)) : null;
          return (
            <tr key={key}>
              <td>{label}</td><td>{before === null ? "Chưa nhập" : posMoney(before)}</td><td>{after === null ? "Chưa nhập" : posMoney(after)}</td>
              <td>{change ? `${posMoney(change.difference)}${change.percent === null ? "" : ` (${change.percent}%)`}` : difference ? posMoney(difference) : "—"}</td>
            </tr>
          );
        })}</tbody>
      </table></div>
      <p className="bd-modal-note">Doanh thu sau giảm giá = tiền hàng − giảm giá. Lợi nhuận gộp = doanh thu sau giảm giá − giá vốn. Chưa gồm thuế, hàng trả và chi phí vận hành chưa nhập, nên không phải lãi ròng.</p>
    </details>
  );
}

export function ResultView({ basis, result, baseline, scenario, days, updating }: Props) {
  const changes = describeChanges(baseline, scenario);
  const changed = changes.length > 0;
  const title = headline(result, changes, days);
  const note = breakEvenNote(result.analysis.breakeven, scenario.quantity, baseline.quantity);
  const warnings = buildWarnings(basis, result, scenario);
  const Icon = TONE_ICON[direction(result.changes.grossProfit)];
  const steps = bridgeSteps(result);
  const { can } = usePermissions();
  const promotion = can("promotions.manage") ? promotionLink(basis, baseline, scenario, days) : null;
  return (
    <div aria-busy={updating} aria-live="polite" className={`sim-result${updating ? " updating" : ""}`}>
      <section className={`sl-headline sim-headline ${title.tone}`}>
        <h2><Icon aria-hidden="true" size={20} /> {title.title}</h2>
        {title.detail && <p>{title.detail}</p>}
        <ul>
          {changed && (
            <li className={note.tone === "good" ? "good" : note.tone === "warn" ? "bad" : "info"}>
              {note.tone === "good" ? <CheckCircle2 aria-hidden="true" size={15} /> : note.tone === "warn" ? <AlertTriangle aria-hidden="true" size={15} /> : <Info aria-hidden="true" size={15} />}
              <span>{note.text}</span>
            </li>
          )}
          {warnings.map((warning) => (
            <li className={warning.tone === "danger" ? "bad" : "warn"} key={warning.id}>
              <AlertTriangle aria-hidden="true" size={15} />
              <span>{warning.text}{warning.action && <> <Link className="sim-inline-link" to={warning.action.to}>{warning.action.label}</Link></>}</span>
            </li>
          ))}
        </ul>
        <p className="sl-section-note">Hệ thống không tự đoán khách mua thêm bao nhiêu khi bạn đổi giá; số lượng là con số bạn dự kiến. Đây là kết quả ước tính, không phải lợi nhuận thực tế.</p>
      </section>

      <Kpis result={result} />

      {changed && <>
      <section className="sl-section">
        <div className="sl-section-head"><div><h3>Vì sao lợi nhuận gộp thay đổi?</h3><p>Phần tăng giảm do số lượng bán, do giá bán và giảm giá, và do giá vốn. Cộng lại đúng bằng mức thay đổi.</p></div></div>
        <Suspense fallback={loading}><WaterfallChart label={`Biểu đồ vì sao lợi nhuận gộp thay đổi: ${steps.map((step) => `${step.label} ${step.amount}`).join("; ")}.`} steps={steps} /></Suspense>
      </section>

      <section className="sl-section">
        <div className="sl-section-head"><div><h3>Cần bán bao nhiêu để không thua mốc hiện tại?</h3><p>Đường xanh là lợi nhuận gộp của kịch bản khi bán nhiều hay ít hơn. Đường ngang là lợi nhuận gộp hiện tại; chỗ đường xanh chạm đường ngang là số lượng hòa vốn.</p></div></div>
        <Suspense fallback={loading}><BreakEvenChart result={result} stock={basis.stock.sellable} /></Suspense>
      </section>
      </>}

      <section className="sl-section sim-next">
        <div className="sl-section-head"><div><h3>Nên làm gì tiếp theo?</h3><p>{promotion ? "Khuyến mãi áp dụng cho cả sản phẩm (mọi mã hàng) và chỉ được ghi nhận khi bạn bấm lưu ở trang Khuyến mãi." : "Chưa có thay đổi nào được áp dụng vào giá, tồn kho hay đơn hàng."}</p></div></div>
        <div className="bd-range-actions">
          <Button asChild size="sm" variant="outline"><Link to={`/app/replenishment?variant=${basis.variant.id}`}>Xem gợi ý nhập hàng</Link></Button>
          <Button asChild size="sm" variant="outline"><Link to="/app/sales-results?tab=products">Xem phân tích bán hàng</Link></Button>
          {promotion && <Button asChild size="sm"><Link to={promotion}>Tạo khuyến mãi giảm {formatNumber(scenario.discountPercent)}%</Link></Button>}
          <Button asChild size="sm" variant="outline"><Link to="/app/assistant">Hỏi trợ lý</Link></Button>
        </div>
      </section>

      <Details result={result} />
    </div>
  );
}
