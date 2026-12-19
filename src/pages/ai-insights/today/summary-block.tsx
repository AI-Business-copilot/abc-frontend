import { ChevronDown, Package, TrendingUp, Truck, type LucideIcon } from "lucide-react";
import { Fragment, useId, useState, type ReactNode } from "react";

import type { EvidenceTone } from "./stock-evidence";

/**
 * One question an owner asks about an alert, answered in a sentence or two (the first layer), with the full detail behind an
 * icon (the second layer). Each block opens on its own; the detail is only built once it is opened, so its charts and the
 * data they read are not loaded for nothing.
 */
export function SummaryBlock({ title, children, detail, className }: {
  title: string;
  children: ReactNode;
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
