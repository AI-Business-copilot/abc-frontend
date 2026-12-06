import { ArrowDownRight, ArrowRight, ArrowUpRight, BarChart3, Boxes, CircleDollarSign, ShoppingBag } from "lucide-react";

import type { SalesResults } from "@/api/sales-results";
import { posMoney } from "../pos-format";
import { sparkValues } from "./chart-data";
import { centsOf, changeChip, compactMoney, direction, type Change } from "./format";
import { Sparkline } from "./sparkline";

export function Delta({ change, badWhenUp = false }: { change: Change; badWhenUp?: boolean }) {
  const dir = direction(change);
  const Icon = dir === "up" ? ArrowUpRight : dir === "down" ? ArrowDownRight : ArrowRight;
  const good = dir === "flat" ? null : (dir === "up") !== badWhenUp;
  return <span className={`sl-delta ${good === null ? "flat" : good ? "good" : "bad"}`}><Icon aria-hidden="true" size={14} /> {changeChip(change)}</span>;
}

export function KpiCards({ data }: { data: SalesResults }) {
  const { current, previous, changes } = data.totals;
  const grossLoss = centsOf(current.grossProfit) < 0n;
  const cards = [
    { key: "revenue", icon: CircleDollarSign, label: "Doanh thu thuần", value: compactMoney(current.netRevenue), title: posMoney(current.netRevenue), before: `Kỳ trước: ${compactMoney(previous.netRevenue)}`, change: changes.netRevenue, spark: sparkValues(data.trend, "netRevenue"), tone: "#2563eb" },
    { key: "profit", icon: BarChart3, label: grossLoss ? "Lỗ gộp" : "Lợi nhuận gộp", value: compactMoney(grossLoss ? current.grossProfit.slice(1) : current.grossProfit), title: posMoney(current.grossProfit), before: `Kỳ trước: ${compactMoney(previous.grossProfit)}`, change: changes.grossProfit, spark: sparkValues(data.trend, "grossProfit"), tone: "#16a34a", note: current.marginPercent === null ? "Chưa tính được biên lợi nhuận" : `Biên ${Number(current.marginPercent).toLocaleString("vi-VN", { maximumFractionDigits: 1 })}%` },
    { key: "units", icon: ShoppingBag, label: "Đã bán (chưa trừ hàng trả)", value: current.unitsSold.toLocaleString("vi-VN"), title: undefined, before: `Kỳ trước: ${previous.unitsSold.toLocaleString("vi-VN")}`, change: changes.unitsSold, spark: sparkValues(data.trend, "unitsSold"), tone: "#7c3aed" },
    { key: "returns", icon: Boxes, label: "Hàng trả", value: current.unitsReturned.toLocaleString("vi-VN"), title: undefined, before: `Kỳ trước: ${previous.unitsReturned.toLocaleString("vi-VN")}`, change: changes.unitsReturned, spark: [] as number[], tone: "#dc2626", badWhenUp: true },
  ];
  return (
    <div className="sl-kpis">
      {cards.map(({ key, icon: Icon, label, value, title, before, change, spark, tone, note, badWhenUp }) => (
        <article className="sl-kpi" key={key}>
          <header><span className="sl-kpi-icon"><Icon aria-hidden="true" size={16} /></span><span>{label}</span></header>
          <strong title={title}>{value}</strong>
          <div className="sl-kpi-foot"><Delta badWhenUp={badWhenUp} change={change} /><Sparkline tone={tone} values={spark} /></div>
          <small>{before}{note ? ` · ${note}` : ""}</small>
        </article>
      ))}
    </div>
  );
}
