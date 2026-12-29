import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";

import type { ForecastDetail } from "@/api/ai-insights";
import { GuideLink } from "./guide-link";
import { GuideRow } from "./summary-block";
import {
  byOtherMethod, OTHER_METHOD_NOTE, purposeOf, RANGE_LEAD, statusFilters, trackedDetail, trackedGroups,
  type CheckPanel, type Condition, type DataPanel, type TrackedItem, type TrackedPurpose,
} from "./tracked-factors";
import type { TrackedStatus } from "./tracked-status";

/** A row another block asks to show (block A's idle factor, block D's trait); `n` counts the asks, so the same one can come again. */
export type RowAsk = { key: string | null; n: number } | null;

/**
 * Block C. Layer 1: a guide row per purpose with its count; each opens its own list right under it. Opened, a list has its
 * filter chips (when they help) and one table; a row opens to its reason, and from there to its check and data.
 */
export function TrackedFactorsView({ purposes, detail, note, ask, onLevelBasis }: {
  purposes: TrackedPurpose[]; detail: ForecastDetail | null; note: string | null; ask: RowAsk; onLevelBasis: (() => void) | null;
}) {
  const [open, setOpen] = useState<Record<TrackedPurpose["key"], boolean>>({ quantity: false, range: false });
  // An ask waits here until its list has opened and taken it, so reopening a list later does not replay it.
  const [pending, setPending] = useState<(NonNullable<RowAsk> & { target: TrackedPurpose["key"] }) | null>(null);
  const id = useId();
  useEffect(() => {
    if (!ask) return;
    const target = ask.key ? purposeOf(ask.key) : "quantity";
    const present = purposes.some((purpose) => purpose.key === target) ? target : purposes[0]?.key;
    if (!present) return;
    setOpen((value) => ({ ...value, [present]: true }));
    setPending({ ...ask, key: ask.key && present === target ? ask.key : null, target: present });
  }, [ask]); // eslint-disable-line react-hooks/exhaustive-deps
  const anyOpen = purposes.some((purpose) => open[purpose.key]);
  // Another method than the model: said once, above the first list open that has such rows.
  const methodHost = purposes.find((purpose) => open[purpose.key] && purpose.items.some(byOtherMethod))?.key ?? null;
  return (
    <div className="tf">
      {purposes.map((purpose) => (
        <GuideRow
          description={purpose.summary} id={`${id}-${purpose.key}`} key={purpose.key} open={open[purpose.key]}
          onToggle={() => setOpen((value) => ({ ...value, [purpose.key]: !value[purpose.key] }))} title={purpose.title}
        >
          <PurposeList
            ask={pending?.target === purpose.key ? pending : null}
            detail={detail} methodNote={methodHost === purpose.key} note={note} onAsked={() => setPending(null)} onLevelBasis={onLevelBasis} panelId={`${id}-${purpose.key}`} purpose={purpose}
          />
        </GuideRow>
      ))}
      {anyOpen && <GuideLink section="nguyen-tac-dieu-chinh" small>Tìm hiểu cách hệ thống học và kiểm chứng các điều chỉnh</GuideLink>}
    </div>
  );
}

/** One purpose's list, mounted only while open: closing it drops its filter and every opened row. */
function PurposeList({ purpose, detail, note, methodNote, ask, onAsked, onLevelBasis, panelId }: {
  purpose: TrackedPurpose; detail: ForecastDetail | null; note: string | null; methodNote: boolean; ask: RowAsk; onAsked: () => void;
  onLevelBasis: (() => void) | null; panelId: string;
}) {
  const [filter, setFilter] = useState<TrackedStatus | null>(null);
  const [rows, setRows] = useState<ReadonlySet<string>>(new Set());
  const ref = useRef<HTMLDivElement>(null);
  // The scroll waits for the row to render; it outlives the ask being taken (which clears it), and goes with the list.
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!ask) return;
    const known = ask.key !== null && purpose.items.some((item) => item.key === ask.key);
    setFilter(null);
    setRows(known ? new Set([ask.key!]) : new Set());
    onAsked();
    // After the row has rendered: to the row asked for, or to the list when there is none to open.
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const target = known ? ref.current?.querySelector(`[data-row="${ask.key}"]`) : document.getElementById(panelId)?.closest(".sb-guide");
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
      // The keyboard follows the link: to the row's own toggle, or to the list's heading row.
      const focus = target?.querySelector<HTMLButtonElement>(known ? "button.tf-toggle" : ".sb-guide-row");
      focus?.focus({ preventScroll: true });
    }, 50);
  }, [ask]); // eslint-disable-line react-hooks/exhaustive-deps
  const chips = statusFilters(purpose.items);
  // A filter with no row left (the data changed under it) is no filter.
  const active = filter && purpose.items.some((item) => item.status === filter) ? filter : null;
  const shown = active ? purpose.items.filter((item) => item.status === active) : purpose.items;
  const pick = (status: TrackedStatus | null) => { setFilter((value) => (status === null || value === status ? null : status)); setRows(new Set()); };
  const flip = (key: string) => setRows((value) => { const next = new Set(value); if (!next.delete(key)) next.add(key); return next; });
  const range = purpose.key === "range";
  return (
    <div className="tf-panel" ref={ref}>
      {range && <p className="tf-lead">{RANGE_LEAD}</p>}
      {methodNote && <p className="tf-note">{OTHER_METHOD_NOTE}</p>}
      {note && <p className="tf-note">{note}</p>}
      {chips.length > 0 && (
        <div aria-label={`Lọc ${purpose.title.toLowerCase()} theo trạng thái`} className="tf-chips" role="group">
          {chips.map((chip) => (
            <button aria-pressed={chip.status === active} className="tf-chip" key={chip.status ?? "all"} onClick={() => pick(chip.status)} type="button">
              {chip.label} <span className="tf-count">{chip.count}</span>
            </button>
          ))}
        </div>
      )}
      <table className="tf-table">
        <caption className="sr-only">{purpose.title}: trạng thái và việc áp dụng trong kỳ của từng yếu tố</caption>
        <colgroup><col className="tf-c-name" /><col className="tf-c-status" /><col className="tf-c-applied" /><col className="tf-c-open" /></colgroup>
        <thead><tr><th scope="col">Yếu tố điều chỉnh</th><th scope="col">Trạng thái</th><th scope="col">Áp dụng trong kỳ</th><th scope="col"><span className="sr-only">Chi tiết</span></th></tr></thead>
        {trackedGroups(shown).map((group) => (
          <tbody key={group.key}>
            {group.title && <tr className="tf-group"><th colSpan={4} scope="colgroup">{group.title}</th></tr>}
            {group.items.map((item) => (
              <TrackedRow detail={detail} item={item} key={item.key} onLevelBasis={onLevelBasis} onToggle={() => flip(item.key)} open={rows.has(item.key)} />
            ))}
          </tbody>
        ))}
      </table>
    </div>
  );
}

function TrackedRow({ item, detail, open, onToggle, onLevelBasis }: {
  item: TrackedItem; detail: ForecastDetail | null; open: boolean; onToggle: () => void; onLevelBasis: (() => void) | null;
}) {
  const panel = useId();
  return (
    <>
      <tr className={`tf-row${open ? " open" : ""}`} data-row={item.key}>
        <th scope="row">
          <span className="tf-name">{item.name}</span>
          {item.phase && <span className="tf-phase">{item.phase}</span>}
        </th>
        <td><span className={`tf-status ${item.status.toLowerCase()}`}>{item.statusLabel}</span></td>
        <td className={item.appliedMuted ? "tf-applied muted" : "tf-applied"}>{item.applied}</td>
        <td className="tf-open">
          <button
            aria-controls={open ? panel : undefined} aria-expanded={open} aria-label={`${open ? "Ẩn" : "Xem"} chi tiết: ${item.fullName}`}
            className="tf-toggle" onClick={onToggle} title={open ? "Ẩn chi tiết" : "Xem chi tiết"} type="button"
          >
            <ChevronDown aria-hidden="true" size={16} />
          </button>
        </td>
      </tr>
      {open && (
        <tr className="tf-detail" id={panel}>
          <td colSpan={4}><RowDetail detail={detail} item={item} onLevelBasis={onLevelBasis} /></td>
        </tr>
      )}
    </>
  );
}

/** Layer 3: the reason, the scope, one figure; then the guide rows to layer 4, each closed when the row is. */
function RowDetail({ item, detail, onLevelBasis }: { item: TrackedItem; detail: ForecastDetail | null; onLevelBasis: (() => void) | null }) {
  const view = trackedDetail(item, detail, onLevelBasis !== null);
  const [checks, setChecks] = useState(false);
  const [data, setData] = useState(false);
  return (
    <div className="tf-body">
      {view.lines.map((line, index) => <p className={index === 0 ? "tf-reason" : "tf-line"} key={line}>{line}</p>)}
      {/* With no reason line (eligible, no check kept), what was accepted leads. */}
      {view.value && !view.lines.length && <p className="tf-reason">{view.value.label}: {view.value.value}</p>}
      <p className="tf-meta">Phạm vi học: {view.scope}.</p>
      {view.value && view.lines.length > 0 && <p className="tf-meta">{view.value.label}: <strong>{view.value.value}</strong></p>}
      {view.notes.map((note) => <p className="tf-meta" key={note}>{note}</p>)}
      {(view.checks || view.data) && (
        <div className="tf-deep">
          {view.checks && (
            <GuideRow onToggle={() => setChecks((value) => !value)} open={checks} small title="Xem kết quả kiểm chứng"><ChecksView panel={view.checks} /></GuideRow>
          )}
          {view.data && <GuideRow onToggle={() => setData((value) => !value)} open={data} small title={view.data.title}><DataView panel={view.data} /></GuideRow>}
        </div>
      )}
      <div className="tf-links">
        {view.levelBasis && onLevelBasis && <Button className="sb-link" onClick={onLevelBasis} size="sm" type="button" variant="link">Xem căn cứ tự điều chỉnh mức bán →</Button>}
        <GuideLink section={view.guide.section} small>{view.guide.label}</GuideLink>
      </div>
    </div>
  );
}

function ChecksView({ panel }: { panel: CheckPanel }) {
  return (
    <div className="tf-l4">
      {panel.parts.map((part, index) => (
        <section aria-label={part.title ?? "Kết quả kiểm chứng"} className="tf-check" key={part.title ?? index}>
          {part.title && <h6>{part.title}</h6>}
          {part.scope && <p className="tf-sub">{part.scope}</p>}
          {part.rows.length > 0 && (
            <table className="tf-num">
              <thead><tr><th scope="col"><span className="sr-only">Chỉ số</span></th><th scope="col">{part.columns[0]}</th><th scope="col">{part.columns[1]}</th></tr></thead>
              <tbody>{part.rows.map((row) => <tr key={row.label}><th scope="row">{row.label}</th><td>{row.before}</td><td>{row.after}</td></tr>)}</tbody>
            </table>
          )}
          {part.lines.map((line) => <p key={line}>{line}</p>)}
          {part.verdict && <p className="tf-verdict">{part.verdict}</p>}
          {part.notes.map((note) => <p className="tf-sub" key={note}>{note}</p>)}
        </section>
      ))}
      {panel.figures.length > 0 && <Figures items={panel.figures} />}
      {panel.notes.map((note) => <p className="tf-sub" key={note}>{note}</p>)}
    </div>
  );
}

function Conditions({ title, rows, notes }: { title: string; rows: Condition[]; notes: string[] }) {
  return (
    <section aria-label={title} className="tf-check">
      <h6>{title}</h6>
      {rows.length > 0 && (
        <table className="tf-num tf-cond">
          <thead><tr><th scope="col">Điều kiện</th><th scope="col">Tiến độ</th><th scope="col">Kết quả</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label}><th scope="row">{row.label}</th><td>{row.progress}</td><td className={row.result === "Đã đủ" ? "met" : ""}>{row.result}</td></tr>
            ))}
          </tbody>
        </table>
      )}
      {notes.map((note) => <p className="tf-sub" key={note}>{note}</p>)}
    </section>
  );
}

function Figures({ items }: { items: Array<{ label: string; value: string }> }) {
  return <dl className="tf-figures">{items.map((item) => <div key={item.label}><dt>{item.label}</dt><dd>{item.value}</dd></div>)}</dl>;
}

function DataView({ panel }: { panel: DataPanel }) {
  return (
    <div className="tf-l4">
      {panel.conditions && <Conditions {...panel.conditions} />}
      {panel.checkData && <Conditions {...panel.checkData} />}
      {panel.values && (
        <section aria-label={panel.values.title || "Mức điều chỉnh"} className="tf-check">
          {panel.values.title && <h6>{panel.values.title}</h6>}
          <table className="tf-num">
            <thead><tr><th scope="col">{panel.values.columns[0]}</th><th scope="col">{panel.values.columns[1]}</th></tr></thead>
            <tbody>{panel.values.rows.map(([name, value]) => <tr key={name}><th scope="row">{name}</th><td>{value}</td></tr>)}</tbody>
          </table>
          {panel.values.note && <p className="tf-sub">{panel.values.note}</p>}
        </section>
      )}
      {panel.figures.length > 0 && <Figures items={panel.figures} />}
      {panel.notes.map((note) => <p className="tf-sub" key={note}>{note}</p>)}
    </div>
  );
}
