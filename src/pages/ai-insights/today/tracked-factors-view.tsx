import { useEffect, useId, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";

import { Button } from "@/components/ui/button";

import type { ForecastDetail } from "@/api/ai-insights";
import { GuideLink } from "./guide-link";
import { GuideRow, InlineExpandContext } from "./summary-block";
import {
  groupOf, LIST_NOTE, RANGE_LEAD, singleLeaf, trackedDetail,
  type Condition, type DeepPanel, type FactorGroup, type GroupLine, type RangePart, type TrackedBlock, type TrackedItem, type TrackedUse,
} from "./tracked-factors";

/** A result another block asks to show (block A's idle factor, block D's trait); `n` counts the asks, so the same one can come again. */
export type RowAsk = { key: string | null; n: number } | null;

type Target = "list" | "range";

/** Links out of block C: block A's level basis, block A's calendar of days, block D. Each null when there is nothing to open. */
export interface TrackedLinks {
  onLevelBasis: { text: string; open: () => void } | null;
  onShowDays: (() => void) | null;
  onShowHistory: (() => void) | null;
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);
const useWords = (use: TrackedUse | null) => (use ? `, ${lowerFirst(use.text)}` : "");
const lineWords = (line: GroupLine) => `${line.label ? `${lowerFirst(line.label)} ` : ""}${lowerFirst(line.statusLabel)}${useWords(line.use)}`;

/**
 * Block C. Layer 1: what this forecast applies, in a sentence or two, and the level's link to block A; then two closed rows, the
 * factors and the range. Opened, the factors are a short list by name, each opening in place to its result (or, for an occasion,
 * to its phases); a result opens to one more row with its check and data.
 */
export function TrackedFactorsView({ block, detail, note, ask, links }: {
  block: TrackedBlock; detail: ForecastDetail | null; note: string | null; ask: RowAsk; links: TrackedLinks;
}) {
  const [open, setOpen] = useState<Record<Target, boolean>>({ list: false, range: false });
  // An ask waits here until its list has opened and taken it, so reopening a list later does not replay it.
  const [pending, setPending] = useState<(NonNullable<RowAsk> & { target: Target }) | null>(null);
  const id = useId();
  const hasList = block.groups.length > 0;
  useEffect(() => {
    if (!ask) return;
    const wanted: Target = ask.key?.startsWith("INTERVAL-") ? "range" : "list";
    const target: Target | null = (wanted === "range" ? block.range : hasList) ? wanted : hasList ? "list" : block.range ? "range" : null;
    if (!target) return;
    setOpen((value) => ({ ...value, [target]: true }));
    setPending({ ...ask, key: target === wanted ? ask.key : null, target });
  }, [ask]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <InlineExpandContext.Provider value>
    <div className="tf">
      {(block.lead.length > 0 || note || links.onLevelBasis) && (
        <div className="tf-head">
          {block.lead.map((line) => <p className="tf-lead" key={line}>{line}</p>)}
          {note && <p className="tf-note">{note}</p>}
          {links.onLevelBasis && (
            <Button className="sb-link tf-link" onClick={links.onLevelBasis.open} size="sm" type="button" variant="link">{links.onLevelBasis.text}</Button>
          )}
        </div>
      )}
      {hasList && (
        <GuideRow id={`${id}-list`} onToggle={() => setOpen((value) => ({ ...value, list: !value.list }))} open={open.list} title="Xem các yếu tố hệ thống theo dõi">
          <FactorsList
            ask={pending?.target === "list" ? pending : null} detail={detail} groups={block.groups} links={links}
            onAsked={() => setPending(null)} panelId={`${id}-list`}
          />
        </GuideRow>
      )}
      {block.range && (
        <GuideRow
          description={block.range.summary ?? undefined} id={`${id}-range`} onToggle={() => setOpen((value) => ({ ...value, range: !value.range }))}
          open={open.range} title="Điều chỉnh khoảng có thể bán"
        >
          <RangeList ask={pending?.target === "range" ? pending : null} detail={detail} onAsked={() => setPending(null)} panelId={`${id}-range`} range={block.range} />
        </GuideRow>
      )}
    </div>
    </InlineExpandContext.Provider>
  );
}

/**
 * Follows an ask once the list is mounted: opens what it needs, then scrolls to the result asked for and moves the keyboard to its
 * own toggle, or to the list's row when there is none to open.
 */
function useAsk(ask: RowAsk, onAsked: () => void, panelId: string, open: (key: string) => boolean) {
  const ref = useRef<HTMLDivElement>(null);
  // The scroll waits for the result to render; it outlives the ask being taken (which clears it), and goes with the list.
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  useEffect(() => {
    if (!ask) return;
    const known = ask.key !== null && open(ask.key);
    onAsked();
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => {
      const target = known ? ref.current?.querySelector<HTMLElement>(`[data-row="${ask.key}"]`) : document.getElementById(panelId)?.closest<HTMLElement>(".sb-guide");
      target?.scrollIntoView({ behavior: "smooth", block: "start" });
      const focus = target?.querySelector<HTMLButtonElement>(known ? "button.tf-toggle" : ".sb-guide-row");
      focus?.focus({ preventScroll: true });
    }, 50);
  }, [ask]); // eslint-disable-line react-hooks/exhaustive-deps
  return ref;
}

const flip = (set: ReadonlySet<string>, key: string) => { const next = new Set(set); if (!next.delete(key)) next.add(key); return next; };

/** The factors opened, mounted only while open: closing it closes every group and result in it. */
function FactorsList({ groups, detail, links, ask, onAsked, panelId }: {
  groups: FactorGroup[]; detail: ForecastDetail | null; links: TrackedLinks; ask: RowAsk; onAsked: () => void; panelId: string;
}) {
  const [openGroups, setOpenGroups] = useState<ReadonlySet<string>>(new Set());
  const [openLeaves, setOpenLeaves] = useState<ReadonlySet<string>>(new Set());
  const ref = useAsk(ask, onAsked, panelId, (key) => {
    const group = groupOf(groups, key);
    if (!group) return false;
    setOpenGroups((value) => new Set(value).add(group.key));
    if (!singleLeaf(group)) setOpenLeaves((value) => new Set(value).add(key));
    return true;
  });
  const toggleGroup = (group: FactorGroup) => {
    const closing = openGroups.has(group.key);
    setOpenGroups((value) => flip(value, group.key));
    // Closing a group closes what was opened under it.
    if (closing) setOpenLeaves((value) => new Set([...value].filter((key) => !group.leaves.concat(group.overlaps).some((item) => item.key === key))));
  };
  return (
    <div className="tf-panel" ref={ref}>
      <div className="tf-intro">
        <p className="tf-note">{LIST_NOTE}</p>
        {links.onShowHistory && <Button className="sb-link tf-link" onClick={links.onShowHistory} size="sm" type="button" variant="link">Xem đặc điểm bán hàng trong lịch sử →</Button>}
      </div>
      <ul aria-label="Các yếu tố hệ thống theo dõi" className="tf-groups">
        {groups.map((group) => (
          <FactorGroupView
            detail={detail} group={group} key={group.key} links={links} onLeaf={(key) => setOpenLeaves((value) => flip(value, key))}
            onToggle={() => toggleGroup(group)} open={openGroups.has(group.key)} openLeaves={openLeaves}
          />
        ))}
      </ul>
      <GuideLink section="nguyen-tac-dieu-chinh" small>Tìm hiểu cách hệ thống học và kiểm chứng các điều chỉnh</GuideLink>
    </div>
  );
}

function States({ lines, extra }: { lines: GroupLine[]; extra: string | null }) {
  return (
    <span className="tf-states">
      {lines.map((line, index) => (
        <span className="tf-state" key={`${line.label}-${index}`}>
          {line.label && <span className="tf-phase">{line.label}</span>}
          <span className={`tf-status ${line.status.toLowerCase()}`}>{line.statusLabel}</span>
          {line.use && <span className={`tf-use${line.use.on ? " on" : ""}`}>{line.use.text}</span>}
        </span>
      ))}
      {extra && <span className="tf-extra">{extra}</span>}
    </span>
  );
}

function FactorGroupView({ group, open, onToggle, openLeaves, onLeaf, detail, links }: {
  group: FactorGroup; open: boolean; onToggle: () => void; openLeaves: ReadonlySet<string>; onLeaf: (key: string) => void;
  detail: ForecastDetail | null; links: TrackedLinks;
}) {
  const panel = useId();
  const single = singleLeaf(group);
  const said = [...group.lines.map(lineWords), ...(group.overlapLine ? [lowerFirst(group.overlapLine)] : [])].join("; ");
  return (
    <li className={`tf-group${open ? " open" : ""}`} data-group={group.key} data-row={single?.key}>
      <button
        aria-controls={open ? panel : undefined} aria-expanded={open} aria-label={`${group.title}${said ? `: ${said}` : ""}`}
        className="tf-toggle tf-gtoggle" onClick={onToggle} type="button"
      >
        <span className="tf-gname">{group.title}</span>
        {/* Opened, an occasion lists its phases below instead; a single result keeps its state in view. */}
        {(single || !open) && <States extra={group.overlapLine} lines={group.lines} />}
        <ChevronDown aria-hidden="true" className="tf-chevron" size={16} />
      </button>
      {open && (
        <div className="tf-gpanel" id={panel}>
          {single ? <LeafDetail detail={detail} item={single} links={links} />
            : (
              <>
                {group.leaves.map((item) => (
                  <LeafRow detail={detail} item={item} key={item.key} label={item.phase ?? item.name} links={links} onToggle={() => onLeaf(item.key)} open={openLeaves.has(item.key)} />
                ))}
                {group.overlaps.length > 0 && (
                  <div className="tf-overlaps">
                    <p className="tf-subhead">Khuyến mãi trùng dịp</p>
                    {group.overlaps.map((item) => (
                      <LeafRow detail={detail} item={item} key={item.key} label={item.phase ?? item.name} links={links} onToggle={() => onLeaf(item.key)} open={openLeaves.has(item.key)} />
                    ))}
                  </div>
                )}
              </>
            )}
        </div>
      )}
    </li>
  );
}

function LeafRow({ item, label, open, onToggle, detail, links }: {
  item: TrackedItem; label: string; open: boolean; onToggle: () => void; detail: ForecastDetail | null; links: TrackedLinks;
}) {
  const panel = useId();
  const line: GroupLine = { label: null, status: item.status, statusLabel: item.statusLabel, use: item.use };
  return (
    <div className={`tf-leaf${open ? " open" : ""}`} data-row={item.key}>
      <button
        aria-controls={open ? panel : undefined} aria-expanded={open} aria-label={`${item.fullName}: ${lineWords(line)}`}
        className="tf-toggle tf-ltoggle" onClick={onToggle} type="button"
      >
        <span className="tf-lname">{label}</span>
        <States extra={null} lines={[line]} />
        <ChevronDown aria-hidden="true" className="tf-chevron" size={16} />
      </button>
      {open && <div className="tf-lpanel" id={panel}><LeafDetail detail={detail} item={item} links={links} /></div>}
    </div>
  );
}

/** Layer 3: the conclusion, the figure, the check that decided, the scope; whether this forecast applies it; one row deeper. */
function LeafDetail({ item, detail, links }: { item: TrackedItem; detail: ForecastDetail | null; links: TrackedLinks }) {
  const view = trackedDetail(item, detail);
  const [deep, setDeep] = useState(false);
  const range = item.key.startsWith("INTERVAL-");
  return (
    <div className="tf-body">
      {view.lead && <p className="tf-reason">{view.lead}</p>}
      {view.value && <p className="tf-value">{view.value.label}: <strong>{view.value.value}</strong></p>}
      {view.pair && (
        <div className="tf-pair">
          <p className="tf-pair-label">{view.pair.label}</p>
          <p className="tf-pair-nums"><strong>{view.pair.before}</strong><span aria-label="thành"> → </span><strong>{view.pair.after}</strong></p>
          <p className="tf-line">{view.pair.line}</p>
        </div>
      )}
      {view.lines.map((line) => <p className="tf-line" key={line}>{line}</p>)}
      <p className="tf-meta">Phạm vi học: {view.scope}.</p>
      {view.notes.map((note) => <p className="tf-meta" key={note}>{note}</p>)}
      {view.use && (
        <p className={`tf-usewhere${view.use.on ? " on" : ""}`}>
          {view.use.text}{view.use.days ? (view.use.text.includes(":") ? ` (${view.use.days})` : `: ${view.use.days}`) : ""}.
          {view.use.on && !range && links.onShowDays && (
            <>{" "}<Button className="sb-link tf-link" onClick={links.onShowDays} size="sm" type="button" variant="link">Xem lịch điều chỉnh từng ngày →</Button></>
          )}
        </p>
      )}
      {view.deep && (
        <div className="tf-deep">
          <GuideRow onToggle={() => setDeep((value) => !value)} open={deep} small title={view.deep.title}><DeepView panel={view.deep} /></GuideRow>
        </div>
      )}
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

/** Layer 4: the checks (one table when both were kept), what the factor learns from, its values; the guide's article last. */
function DeepView({ panel }: { panel: DeepPanel }) {
  return (
    <div className="tf-l4">
      {panel.checks && (
        <section aria-label="Số liệu kiểm chứng" className="tf-check">
          <h6>Số liệu kiểm chứng</h6>
          {panel.checks.rows.length > 0 && (
            <table className="tf-num tf-checks">
              <thead><tr><th scope="col">Phép thử</th><th scope="col">Trước</th><th scope="col">Sau</th><th scope="col">Thay đổi tương đối</th></tr></thead>
              <tbody>
                {panel.checks.rows.map((row) => <tr key={row.label}><th scope="row">{row.label}</th><td>{row.before}</td><td>{row.after}</td><td>{row.change}</td></tr>)}
              </tbody>
            </table>
          )}
          {panel.checks.figures.length > 0 && <Figures items={panel.checks.figures} />}
          {panel.checks.notes.map((note) => <p className="tf-sub" key={note}>{note}</p>)}
        </section>
      )}
      {panel.conditions && <Conditions {...panel.conditions} />}
      {panel.checkData && <Conditions {...panel.checkData} />}
      {panel.values && (
        <section aria-label={panel.values.title} className="tf-check">
          <h6>{panel.values.title}</h6>
          <table className="tf-num">
            <thead><tr><th scope="col">{panel.values.columns[0]}</th><th scope="col">{panel.values.columns[1]}</th></tr></thead>
            <tbody>{panel.values.rows.map(([name, value]) => <tr key={name}><th scope="row">{name}</th><td>{value}</td></tr>)}</tbody>
          </table>
          {panel.values.note && <p className="tf-sub">{panel.values.note}</p>}
        </section>
      )}
      {panel.figures.length > 0 && <Figures items={panel.figures} />}
      {panel.notes.map((note) => <p className="tf-sub" key={note}>{note}</p>)}
      <GuideLink section={panel.guide.section} small>{panel.guide.label}</GuideLink>
    </div>
  );
}

/** The range opened: what it changes, said once; a note once when the method or the forecast cannot tell; a row per kind of week. */
function RangeList({ range, detail, ask, onAsked, panelId }: {
  range: RangePart; detail: ForecastDetail | null; ask: RowAsk; onAsked: () => void; panelId: string;
}) {
  const [openLeaves, setOpenLeaves] = useState<ReadonlySet<string>>(new Set());
  const ref = useAsk(ask, onAsked, panelId, (key) => {
    if (!range.items.some((item) => item.key === key)) return false;
    setOpenLeaves((value) => new Set(value).add(key));
    return true;
  });
  const links: TrackedLinks = { onLevelBasis: null, onShowDays: null, onShowHistory: null };
  return (
    <div className="tf-panel" ref={ref}>
      <div className="tf-intro">
        <p className="tf-note">{RANGE_LEAD}</p>
        {range.notes.map((note) => <p className="tf-note" key={note}>{note}</p>)}
      </div>
      <div className="tf-groups tf-range">
        {range.items.map((item) => (
          <LeafRow detail={detail} item={item} key={item.key} label={item.name} links={links} onToggle={() => setOpenLeaves((value) => flip(value, item.key))} open={openLeaves.has(item.key)} />
        ))}
      </div>
    </div>
  );
}
