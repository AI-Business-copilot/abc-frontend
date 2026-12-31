import { shortDay } from "./stock-chart-data";

/** A date that matters to the owner, with what is left or what happens then. */
export interface Milestone {
  key: string;
  /** yyyy-mm-dd */
  day: string;
  title: string;
  value?: string;
  note?: string;
  /** Shown on hover, for detail too long for the card (an order code). */
  hint?: string;
  tone: "now" | "plan" | "discount" | "clearance" | "bad" | "good" | "info";
}

/**
 * The dates of a chart in order, as short cards above it; `compact`: one plain line per date, the date beside what it
 * means (a plan's chart, whose schedule the plan above it has already explained).
 */
export function MilestoneStrip({ items, compact = false }: { items: Milestone[]; compact?: boolean }) {
  if (items.length === 0) return null;
  if (compact) {
    return (
      <ol aria-label="Các mốc ngày" className="td-marks">
        {items.map((item) => (
          <li key={item.key} title={item.hint}>
            <time dateTime={item.day}>{shortDay(item.day)}</time>
            <span>{item.title}{item.value ? `: ${item.value}` : ""}{item.note ? ` (${item.note})` : ""}</span>
          </li>
        ))}
      </ol>
    );
  }
  return (
    <ol aria-label="Các mốc ngày" className="td-milestones">
      {items.map((item) => (
        <li className={item.tone} key={item.key} title={item.hint}>
          <time dateTime={item.day}>{shortDay(item.day)}</time>
          <strong>{item.title}</strong>
          {item.value && <span>{item.value}</span>}
          {item.note && <small>{item.note}</small>}
        </li>
      ))}
    </ol>
  );
}
