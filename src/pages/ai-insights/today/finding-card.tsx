import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { Link } from "react-router-dom";

import type { Insight, InsightSeverity } from "@/api/ai-insights";
import { Button } from "@/components/ui/button";
import { money } from "@/pages/purchases/shared";
import { describeFinding, valueNote, type CompareBar } from "./describe-finding";
import { SEVERITY_LABELS, STATUS_LABELS } from "./labels";

export function SeverityBadge({ severity }: { severity: InsightSeverity }) {
  return <span className={`ai-sev ai-sev-${severity.toLowerCase()}`}>{SEVERITY_LABELS[severity]}</span>;
}

export function CompareBars({ bar }: { bar: CompareBar }) {
  const scale = Math.max(bar.a.days, bar.b.days, 1);
  const width = (days: number) => `${Math.max(2, (Math.max(days, 0) / scale) * 100)}%`;
  const Icon = bar.short ? AlertTriangle : CheckCircle2;
  return (
    <div className="td-compare" role="group" aria-label={`${bar.a.label} so với ${bar.b.label}`}>
      <div className="td-compare-row">
        <span>{bar.a.label}</span>
        <div className="td-track"><i className={bar.short ? "bad" : "good"} style={{ width: width(bar.a.days) }} /></div>
        <strong>{bar.a.days === 0 ? "Trong ngày" : `${bar.a.days.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ngày`}</strong>
      </div>
      <div className="td-compare-row">
        <span>{bar.b.label}</span>
        <div className="td-track"><i className="ref" style={{ width: width(bar.b.days) }} /></div>
        <strong>{bar.b.days.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ngày</strong>
      </div>
      <p className={`td-verdict ${bar.short ? "bad" : "good"}`}><Icon aria-hidden="true" size={14} /> {bar.verdict}</p>
    </div>
  );
}

type Handler = (item: Insight, status: "ACKNOWLEDGED" | "DISMISSED" | "OPEN", snoozeDays?: number) => void;

function closeMenu(target: HTMLElement) {
  const menu = target.closest("details");
  if (menu) menu.open = false;
}

export function FindingCard({ item, canManage, busy, onOpen, onStatus }: {
  item: Insight; canManage: boolean; busy: boolean; onOpen: (item: Insight) => void; onStatus: Handler;
}) {
  const view = describeFinding(item);
  const act = (status: "ACKNOWLEDGED" | "DISMISSED" | "OPEN", snoozeDays?: number) => (event: { currentTarget: HTMLElement }) => {
    closeMenu(event.currentTarget);
    onStatus(item, status, snoozeDays);
  };
  return (
    <article className={`td-card sev-${item.severity.toLowerCase()}`}>
      <header className="td-card-head">
        <div className="td-card-product">
          <strong>{item.productName}</strong>
          <small>{item.sku}{item.lotNumber ? ` · Lô ${item.lotNumber}` : ""}{item.category ? ` · ${item.category}` : ""}</small>
        </div>
        <div className="td-card-badges">
          <span className={`td-chip status-${item.status.toLowerCase()}`}>{STATUS_LABELS[item.status]}</span>
          {!item.current && <span className="td-chip stale" title="Thông tin này có thể đã thay đổi. Hãy phân tích lại trước khi quyết định.">Thông tin cũ</span>}
          <SeverityBadge severity={item.severity} />
        </div>
      </header>
      <h3>{view.title}</h3>
      <p className="td-summary">{view.summary}</p>
      <dl className="td-facts">
        {view.facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}</dd></div>)}
      </dl>
      {view.bar && <CompareBars bar={view.bar} />}
      {item.valueAtRisk !== null && item.valueAtRisk > 0 && view.valueLabel && (
        <p className="td-value"><span>{view.valueLabel}</span> <strong>{money(item.valueAtRisk)}</strong><small>{valueNote(item.type)}</small></p>
      )}
      <p className="td-todo"><strong>Nên cân nhắc:</strong> {view.todo}.</p>
      <footer className="td-card-actions">
        <Button asChild size="sm"><Link to={view.primary.to}>{view.primary.label}</Link></Button>
        <Button onClick={() => onOpen(item)} size="sm" type="button" variant="outline">Xem căn cứ</Button>
        {canManage && item.status !== "RESOLVED" && (
          <details className="td-menu">
            <summary aria-label={`Xử lý cảnh báo ${item.productName}`}>Xử lý ▾</summary>
            <div className="td-menu-list">
              {item.status !== "ACKNOWLEDGED" && <button disabled={busy} onClick={act("ACKNOWLEDGED")} type="button">Đã xem, đang xử lý</button>}
              <button disabled={busy} onClick={act("DISMISSED", 7)} type="button">Nhắc lại sau 7 ngày</button>
              <button disabled={busy} onClick={act("DISMISSED", 30)} type="button">Nhắc lại sau 30 ngày</button>
              <button disabled={busy} onClick={act("DISMISSED")} type="button">Không cần nhắc nữa</button>
              {item.status !== "OPEN" && <button disabled={busy} onClick={act("OPEN")} type="button">Mở lại</button>}
            </div>
          </details>
        )}
      </footer>
    </article>
  );
}
