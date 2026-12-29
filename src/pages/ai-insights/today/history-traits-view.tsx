import { useId, useState } from "react";
import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";

import {
  CATEGORY_METHOD, GROUPING_LINE, METHOD_LINES, NO_RELATED, TRAITS_LEAD, type HistoryTrait, type HistoryTraitsView as View, type PendingTrait,
} from "./history-traits";
import { GuideLink } from "./guide-link";
import { GuideRow } from "./summary-block";

type Deep = "method" | "related";

/**
 * Block D: one list of the traits concluded, each row opening in place to what its figure rests on, then two deeper rows (how
 * a trait is found; how it relates to the adjustments, with links to block C's rows). The dimensions looked at without a
 * conclusion are one closed row apart, by name and reason. Mounted per product and measurement, so nothing opened carries over.
 */
export function HistoryTraitsView({ view, onRow }: { view: View; onRow: (key: string) => void }) {
  const [open, setOpen] = useState<ReadonlyMap<string, ReadonlySet<Deep>>>(new Map());
  const [pendingOpen, setPendingOpen] = useState(false);
  const id = useId();
  if (view.kind === "none") return <p className="ht-empty">{view.text}</p>;
  const flip = (key: string) => setOpen((value) => {
    const next = new Map(value);
    // Closing a trait drops what was opened under it.
    if (!next.delete(key)) next.set(key, new Set());
    return next;
  });
  const flipDeep = (key: string, part: Deep) => setOpen((value) => {
    const next = new Map(value);
    const parts = new Set(next.get(key) ?? []);
    if (!parts.delete(part)) parts.add(part);
    next.set(key, parts);
    return next;
  });
  return (
    <div className="ht">
      {view.traits.length > 0 && (
        <>
          <p className="ht-lead">{TRAITS_LEAD}</p>
          <ul aria-label="Đặc điểm bán hàng đã xác định" className="ht-list">
            {view.traits.map((trait) => {
              const parts = open.get(trait.key);
              const panel = `${id}-${trait.key}`;
              return (
                <li className={`ht-item${parts ? " open" : ""}`} key={trait.key}>
                  <button aria-controls={panel} aria-expanded={!!parts} className="ht-row" onClick={() => flip(trait.key)} type="button">
                    <span className="ht-name"><strong>{trait.name}</strong><small>{trait.source}</small></span>
                    <span className="ht-value">{trait.conclusion}</span>
                    <ChevronDown aria-hidden="true" className="ht-chevron" size={16} />
                  </button>
                  {parts && (
                    <TraitDetail id={panel} onDeep={(part) => flipDeep(trait.key, part)} onRow={onRow} open={parts} trait={trait} />
                  )}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {view.empty && <p className="ht-empty">{view.empty}</p>}
      {view.pending.length > 0 && (
        <GuideRow onToggle={() => setPendingOpen((value) => !value)} open={pendingOpen} title={`Xem ${view.pending.length.toLocaleString("vi-VN")} dịp chưa đủ căn cứ`}>
          <PendingList items={view.pending} />
        </GuideRow>
      )}
    </div>
  );
}

function TraitDetail({ trait, id, open, onDeep, onRow }: {
  trait: HistoryTrait; id: string; open: ReadonlySet<Deep>; onDeep: (part: Deep) => void; onRow: (key: string) => void;
}) {
  return (
    <div className="ht-detail" id={id}>
      {trait.scope && <p className="ht-scope">{trait.scope}</p>}
      <dl className="ht-facts">
        {trait.observed && <div className="ht-fact inline"><dt>{trait.observed.label}</dt><dd>{trait.observed.value}</dd></div>}
        <div className="ht-fact"><dt>Ngày được xét</dt><dd>{trait.counted}</dd></div>
      </dl>
      <div className="ht-deep">
        <GuideRow onToggle={() => onDeep("method")} open={open.has("method")} small title="Xem cách xác định đặc điểm">
          <div className="ht-text">
            {METHOD_LINES.map((line) => <p key={line}>{line}</p>)}
            {!trait.own && <p>{CATEGORY_METHOD}</p>}
            <GuideLink section="lich-su-nhom-hang" small>Tìm hiểu cách xác định đặc điểm bán hàng</GuideLink>
          </div>
        </GuideRow>
        <GuideRow onToggle={() => onDeep("related")} open={open.has("related")} small title="Xem điều chỉnh liên quan">
          <div className="ht-text">
            <p>{GROUPING_LINE}</p>
            <p>{trait.relatedLine}</p>
            {trait.links.length
              ? (
                <div className="ht-links">
                  {trait.links.map((link) => (
                    <Button className="sb-link" key={link.key} onClick={() => onRow(link.key)} size="sm" type="button" variant="link">{link.label} →</Button>
                  ))}
                </div>
              )
              : <p>{NO_RELATED}</p>}
          </div>
        </GuideRow>
      </div>
    </div>
  );
}

function PendingList({ items }: { items: PendingTrait[] }) {
  return (
    <ul aria-label="Các dịp chưa đủ căn cứ" className="ht-pending">
      {items.map((item) => <li key={item.key}><strong>{item.name}</strong><span>{item.reason}</span></li>)}
    </ul>
  );
}
