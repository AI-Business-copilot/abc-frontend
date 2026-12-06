import { useState } from "react";
import { ArrowDownRight, ArrowUpRight, ChevronDown, Lightbulb } from "lucide-react";
import { Link } from "react-router-dom";

import type { PerformanceProduct } from "@/api/product-performance";
import type { SalesResults } from "@/api/sales-results";
import { posMoney } from "../pos-format";
import { centsOf, changeOf, compactMoney } from "./format";
import { Delta } from "./kpi-cards";
import type { NextStep } from "./next-steps";
import { signedMoney, type ProfitBridge } from "./profit-bridge";

const abs = (value: bigint) => (value < 0n ? -value : value);

/** Three numbers: revenue, the profit left after what stock handling lost, and that loss. */
export function OverviewCards({ data, bridge }: { data: SalesResults; bridge: ProfitBridge }) {
  const { current, previous, changes } = data.totals;
  const lossNow = bridge.stockLoss.current;
  const lossBefore = bridge.stockLoss.previous;
  const left = centsOf(bridge.after);
  const cards = [
    {
      key: "revenue", label: "Doanh thu", value: compactMoney(current.netRevenue), title: posMoney(current.netRevenue),
      change: changes.netRevenue, badWhenUp: false, note: `Kỳ trước ${compactMoney(previous.netRevenue)}`,
    },
    {
      key: "left", label: left < 0n ? "Lỗ sau hàng tồn" : "Lãi còn lại", value: compactMoney(left < 0n ? bridge.after.slice(1) : bridge.after), title: posMoney(bridge.after),
      change: changeOf(bridge.after, bridge.before), badWhenUp: false, note: `Kỳ trước ${compactMoney(bridge.before)} · đã trừ hàng tồn bị mất`,
    },
    {
      key: "loss", label: "Mất do hàng tồn", value: compactMoney(lossNow.total), title: posMoney(lossNow.total),
      change: changeOf(lossNow.total, lossBefore.total), badWhenUp: true,
      note: `Hủy ${compactMoney(lossNow.scrap)} · trả NCC mất ${compactMoney(lossNow.vendor)}`,
    },
  ];
  return (
    <div className="sl-kpis sl-kpis-3">
      {cards.map((card) => (
        <article className={`sl-kpi sl-kpi-${card.key}`} key={card.key}>
          <header><span>{card.label}</span></header>
          <strong title={card.title}>{card.value}</strong>
          <div className="sl-kpi-foot"><Delta badWhenUp={card.badWhenUp} change={card.change} /></div>
          <small>{card.note}</small>
        </article>
      ))}
    </div>
  );
}

/**
 * From the previous period's profit to this one's, factor by factor. Each factor says how much it moved the profit and
 * the product behind it most; it opens to the products that moved it.
 */
export function ProfitBridgeView({ bridge, items, onOpen }: { bridge: ProfitBridge; items: PerformanceProduct[]; onOpen: (item: PerformanceProduct) => void }) {
  const [open, setOpen] = useState<string | null>(null);
  const scale = [centsOf(bridge.before), centsOf(bridge.after), ...bridge.factors.map((factor) => factor.cents)].reduce((max, value) => (abs(value) > max ? abs(value) : max), 1n);
  const width = (cents: bigint) => `${Math.max(2, Number((abs(cents) * 1000n) / scale) / 10)}%`;
  const byId = new Map(items.map((item) => [item.id, item]));
  return (
    <section aria-labelledby="sl-bridge-title" className="sl-section sl-bridge">
      <div className="sl-section-head">
        <div>
          <h3 id="sl-bridge-title">Vì sao lãi thay đổi</h3>
          <p>Từ lãi kỳ trước đến lãi kỳ này, mỗi dòng là một nhân tố; các dòng cộng lại đúng bằng mức chênh. Bấm một dòng để xem sản phẩm.</p>
        </div>
      </div>
      <ol className="sl-bridge-list">
        <li className="sl-bridge-row total">
          <span className="sl-bridge-label">Lãi kỳ trước</span>
          <span className="sl-bridge-track"><i className="ref" style={{ width: width(centsOf(bridge.before)) }} /></span>
          <strong>{compactMoney(bridge.before)}</strong>
        </li>
        {bridge.factors.map((factor) => {
          const up = factor.cents > 0n;
          const Icon = up ? ArrowUpRight : ArrowDownRight;
          const expanded = open === factor.key;
          return (
            <li className={`sl-bridge-row ${up ? "good" : "bad"}`} key={factor.key}>
              <button aria-expanded={expanded} className="sl-bridge-toggle" onClick={() => setOpen(expanded ? null : factor.key)} type="button">
                <span className="sl-bridge-label"><Icon aria-hidden="true" size={15} /> {factor.label}</span>
                <span className="sl-bridge-track"><i style={{ width: width(factor.cents) }} /></span>
                <strong>{signedMoney(factor.cents)}</strong>
                <ChevronDown aria-hidden="true" className="sl-bridge-chevron" size={16} />
              </button>
              {factor.text && <small className="sl-bridge-why">{factor.text}</small>}
              {expanded && (
                <ul className="sl-bridge-products">
                  {factor.products.slice(0, 5).map((entry) => {
                    const item = byId.get(entry.id);
                    return (
                      <li key={entry.id}>
                        <span>{entry.text}</span>
                        <strong>{signedMoney(entry.cents)}</strong>
                        {item && <button className="sl-link-button" onClick={() => onOpen(item)} type="button">Xem</button>}
                      </li>
                    );
                  })}
                  {factor.products.length > 5 && <li><span>Và {factor.products.length - 5} sản phẩm khác</span></li>}
                  {factor.products.length === 0 && <li><span>Tính cho cả cửa hàng, không gắn với sản phẩm cụ thể.</span></li>}
                </ul>
              )}
            </li>
          );
        })}
        <li className="sl-bridge-row total">
          <span className="sl-bridge-label">Lãi kỳ này</span>
          <span className="sl-bridge-track"><i className="now" style={{ width: width(centsOf(bridge.after)) }} /></span>
          <strong>{compactMoney(bridge.after)}</strong>
        </li>
      </ol>
      <p className="bd-modal-note">
        Lãi ở đây là lợi nhuận gộp trừ phần mất do hủy hàng và trả NCC. Các nhân tố được chia theo công thức từ số liệu, cho biết lãi thay đổi ở đâu
        chứ chưa chắc là nguyên nhân kinh doanh; hãy kiểm tra thực tế trước khi quyết định.
      </p>
    </section>
  );
}

/** At most three things to do now, each with where to do it. */
export function NextStepsView({ steps }: { steps: NextStep[] }) {
  if (!steps.length) return null;
  return (
    <section aria-labelledby="sl-next-title" className="sl-section sl-next">
      <h3 id="sl-next-title"><Lightbulb aria-hidden="true" size={16} /> Việc nên làm</h3>
      <ul>
        {steps.map((step) => (
          <li key={step.id}><span>{step.text}</span><Link to={step.link.to}>{step.link.label}</Link></li>
        ))}
      </ul>
    </section>
  );
}
