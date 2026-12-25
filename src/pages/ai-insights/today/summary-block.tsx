import { ChevronDown, CircleHelp, Package, TrendingUp, Truck, type LucideIcon } from "lucide-react";
import { Fragment, useId, useState, type ReactNode } from "react";

import type { Explanation } from "./forecast-model";
import { GuideLink } from "./guide-link";
import type { EvidenceTone } from "./stock-evidence";

/**
 * One question an owner asks about an alert, answered in a sentence or two (the first layer), with the full detail behind an
 * icon (the second layer). Each block opens on its own; the detail is only built once it is opened, so its charts and the
 * data they read are not loaded for nothing.
 */
export function SummaryBlock({ title, children, detail, className, badge }: {
  title: string;
  children: ReactNode;
  /** A status label beside the title, as the trust of a forecast. */
  badge?: { label: string; tone: EvidenceTone };
  /** The second layer; without it the block has no icon. */
  detail?: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <section aria-label={title} className={`sb${open ? " open" : ""}${className ? ` ${className}` : ""}`}>
      <header className="sb-head">
        <h4>{title}</h4>
        {badge && <span className={`td-badge ${badge.tone}`}>{badge.label}</span>}
        {detail !== undefined && (
          <button
            aria-controls={panel} aria-expanded={open} aria-label={`${open ? "Ẩn" : "Xem"} chi tiết: ${title}`} className="sb-toggle"
            onClick={() => setOpen((value) => !value)} title={open ? "Ẩn chi tiết" : "Xem chi tiết"} type="button"
          >
            <ChevronDown aria-hidden="true" size={18} />
          </button>
        )}
      </header>
      <div className="sb-body">{children}</div>
      {detail !== undefined && <div className="sb-detail" hidden={!open} id={panel}>{open && detail}</div>}
    </section>
  );
}

/** A sentence whose `**marked**` parts are the numbers the owner should catch first. */
export function Spoken({ text, as: Tag = "p", className }: { text: string; as?: "p" | "span" | "li"; className?: string }) {
  const parts = text.split("**");
  return <Tag className={className}>{parts.map((part, index) => <Fragment key={index}>{index % 2 === 1 ? <strong>{part}</strong> : part}</Fragment>)}</Tag>;
}

/** One reason an alert rests on, as a line: what it says and how far to trust it. */
export interface ReasonLine { key: string; icon: ReasonIcon; text: string; trust: { label: string; tone: EvidenceTone }; note?: string | null }
export type ReasonIcon = "stock" | "rate" | "incoming";
const REASON_ICONS: Record<ReasonIcon, LucideIcon> = { stock: Package, rate: TrendingUp, incoming: Truck };

export function ReasonLines({ lines, label }: { lines: ReasonLine[]; label: string }) {
  return (
    <ul aria-label={label} className="sb-reasons">
      {lines.map((line) => {
        const Icon = REASON_ICONS[line.icon];
        return (
        <li key={line.key}>
          <span aria-hidden="true" className={`sb-icon sb-icon-${line.icon}`}><Icon size={16} strokeWidth={2} /></span>
          <span className="sb-reason-text">
            <Spoken as="span" text={line.text} />
            {line.note && <small>{line.note}</small>}
          </span>
          <span className={`td-badge ${line.trust.tone}`}>{line.trust.label}</span>
        </li>
        );
      })}
    </ul>
  );
}

/** The third layer: a figure that cannot be read at once gets a small question icon; opening it says what the figure is,
 * what it is for and how it is worked out. */
/** The explanation of a table row, as a row of its own right under it. */
export function ExplainRow({ id, title, explain, columns, onClose }: { id: string; title: string; explain: Explanation; columns: number; onClose: () => void }) {
  return <tr className="xp-row"><td colSpan={columns}><ExplainPanel explain={explain} id={id} onClose={onClose} title={title} /></td></tr>;
}

export function ExplainButton({ title, open, controls, onToggle }: { title: string; open: boolean; controls: string; onToggle: () => void }) {
  return (
    <button
      aria-controls={open ? controls : undefined} aria-expanded={open} aria-label={`Giải thích: ${title}`} className={`xp-toggle${open ? " open" : ""}`}
      onClick={onToggle} title="Giải thích" type="button"
    >
      <CircleHelp aria-hidden="true" size={15} />
    </button>
  );
}

export function ExplainPanel({ id, title, explain, onClose }: { id: string; title: string; explain: Explanation; onClose: () => void }) {
  return (
    <div aria-label={`Giải thích: ${title}`} className="xp-panel" id={id} role="region">
      <div className="xp-head">
        <strong>{title}</strong>
        <button className="xp-close" onClick={onClose} type="button">Đóng</button>
      </div>
      <dl>
        <div><dt>Là gì</dt><dd>{explain.what}</dd></div>
        {explain.use && <div><dt>Dùng để làm gì</dt><dd>{explain.use}</dd></div>}
        {explain.how && <div><dt>Cách tính</dt><dd>{explain.how}</dd></div>}
      </dl>
      {explain.guide && <GuideLink section={explain.guide} small>Đọc thêm trong hướng dẫn</GuideLink>}
    </div>
  );
}
