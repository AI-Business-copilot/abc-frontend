import { ArrowRight, ChevronDown, ChevronRight, CircleHelp } from "lucide-react";
import { createContext, Fragment, useContext, useId, useState, type ReactNode } from "react";

import type { Explanation } from "./forecast-model";
import { GuideLink } from "./guide-link";
import type { EvidenceTone } from "./stock-evidence";
import type { QualityTone } from "./stock-summary";

/**
 * One question an owner asks about an alert, answered in a sentence or two (the first layer), with the full detail behind an
 * icon (the second layer). Each block opens on its own; the detail is only built once it is opened, so its charts and the
 * data they read are not loaded for nothing.
 */
export function SummaryBlock({ title, children, detail, className, badge }: {
  title: string;
  children: ReactNode;
  /** A status label beside the title, as the trust of a forecast: an evidence tone, or a quality one (`q-…`). */
  badge?: { label: string; tone: EvidenceTone | `q-${QualityTone}` };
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

/**
 * A row that leads the owner to the next layer of the alert: a question, what opening it shows and an arrow; the whole row
 * opens its content right under it. Unlike the icon of a block, it says what the owner will learn next.
 */
/**
 * Where a row that opens in place shows a chevron down (up once open), as every other row opening in place does; a row
 * that goes elsewhere keeps its arrow to the right. On for the stockout's "Cảnh báo & xử lý" tab; the other tabs keep
 * their own look until they are reworked.
 */
export const InlineExpandContext = createContext(false);

export function GuideRow({ title, description, open, onToggle, children, id, small = false }: {
  title: string; description?: string; open: boolean; onToggle: () => void; children: ReactNode;
  /** The id of the content, for a link that opens the row from elsewhere and scrolls to it. */
  id?: string;
  small?: boolean;
}) {
  const generated = useId();
  const inline = useContext(InlineExpandContext);
  const panel = id ?? generated;
  return (
    <section aria-label={title} className={`sb-guide${open ? " open" : ""}${small ? " small" : ""}`}>
      <button aria-controls={panel} aria-expanded={open} className="sb-guide-row" onClick={onToggle} type="button">
        <span className="sb-guide-text"><strong>{title}</strong>{description && <small>{description}</small>}</span>
        {inline ? <ChevronDown aria-hidden="true" className="sb-guide-arrow down" size={18} /> : <ChevronRight aria-hidden="true" className="sb-guide-arrow" size={18} />}
      </button>
      <div className="sb-guide-panel" hidden={!open} id={panel}>{open && children}</div>
    </section>
  );
}

/** A row like GuideRow that goes somewhere else (another tab) instead of opening under itself. */
export function GuideLinkRow({ title, description, onClick }: { title: string; description: string; onClick: () => void }) {
  return (
    <button className="sb-guide-row sb-guide-go small" onClick={onClick} type="button">
      <span className="sb-guide-text"><strong>{title}</strong><small>{description}</small></span>
      <ArrowRight aria-hidden="true" className="sb-guide-arrow" size={18} />
    </button>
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
