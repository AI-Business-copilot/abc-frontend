import { ArrowRight, ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import type { Fact } from "./quantity-breakdown";
import { MISSED_BEFORE, ROUNDING_NOTE, type QuantitySplit, type SplitLine } from "./quantity-split";
import { GuideLink } from "./guide-link";

type Part = "sales" | "salesSource" | "reserve" | "reserveBasis" | "terms" | "older";
/** Closing a row closes what was open inside it. */
const INSIDE: Partial<Record<Part, Part>> = { sales: "salesSource", reserve: "reserveBasis" };

function Lines({ lines, label }: { lines: SplitLine[]; label: string }) {
  return (
    <dl aria-label={label} className="qs-lines">
      {lines.map((line) => (
        <div className={`qs-line${line.level ? " sub" : ""}${line.result ? " result" : ""}`} key={line.label}>
          <dt>{line.label}{line.notes?.map((note) => <small key={note}>{note}</small>)}</dt>
          <dd>{line.value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Facts({ facts, label }: { facts: Fact[]; label: string }) {
  return (
    <dl aria-label={label} className="qx-facts">
      {facts.map((fact) => <div key={fact.label}><dt>{fact.label}</dt><dd>{fact.value}{fact.note && <small>{fact.note}</small>}</dd></div>)}
    </dl>
  );
}

/** A further step opened in place: a line of text with a chevron, no box of its own. */
function Deeper({ title, open, onToggle, children }: { title: string; open: boolean; onToggle: () => void; children: ReactNode }) {
  const id = useId();
  return (
    <div className={`qx-deep${open ? " open" : ""}`}>
      <button aria-controls={id} aria-expanded={open} className="qx-deep-row" onClick={onToggle} type="button">
        <span>{title}</span><ChevronDown aria-hidden="true" size={15} />
      </button>
      <div className="qx-deep-panel" hidden={!open} id={id}>{open && children}</div>
    </div>
  );
}

/** A part of the quantity: the whole row is one button when there is more to read, opening under itself. */
function PartRow({ label, sub, value, open, onToggle, children }: {
  label: string; sub: string[]; value: string; open: boolean; onToggle: () => void; children?: ReactNode;
}) {
  const id = useId();
  const head = (
    <>
      <span className="qs-label"><strong>{label}</strong>{sub.map((line) => <small key={line}>{line}</small>)}</span>
      <b className="qs-value">{value}</b>
    </>
  );
  if (!children) return <div className="qs-part"><div className="qs-row static">{head}<span aria-hidden="true" /></div></div>;
  return (
    <div className={`qs-part${open ? " open" : ""}`}>
      <button aria-controls={id} aria-expanded={open} className="qs-row" onClick={onToggle} type="button">
        {head}<ChevronDown aria-hidden="true" className="qs-chevron" size={16} />
      </button>
      <div className="qs-detail" hidden={!open} id={id}>{open && children}</div>
    </div>
  );
}

/**
 * "Vì sao đề xuất nhập X?": the quantity as the parts it is made of, for the sales of the period, to reach the reserve, and
 * from rounding and the ordering terms, each with its grounds under it. The quantity itself is in the title and the action.
 */
export function QuantitySplitView({ split, onShowPlan, older }: {
  split: QuantitySplit;
  /** Opens the plan of ordering where it is in the modal; absent when there is no plan to show. */
  onShowPlan?: () => void;
  /** What an older suggestion without the numbers of the split still says. */
  older?: ReactNode;
}) {
  const [open, setOpen] = useState<ReadonlySet<Part>>(new Set());
  const toggle = (part: Part) => setOpen((parts) => {
    const next = new Set(parts);
    if (next.has(part)) { next.delete(part); const inside = INSIDE[part]; if (inside) next.delete(inside); } else next.add(part);
    return next;
  });
  const { sales, reserve, terms, partial } = split;
  return (
    <div className="qs">
      {split.period && <p className="qs-period">{split.period}</p>}
      {partial && (
        <div className="qs-partial">
          <Facts facts={partial.facts} label="Lượng cần bổ sung và số đề xuất" />
          <p className="qs-note">{partial.line}</p>
        </div>
      )}
      {!sales && !partial && <p className="qs-note">Chưa có đủ số liệu chi tiết cho cách tính này.</p>}
      {(sales || reserve || terms) && (
        <div aria-label="Các phần của số lượng đề xuất" className="qs-list" role="group">
          {sales && (
            <PartRow label="Bổ sung cho nhu cầu bán" onToggle={() => toggle("sales")} open={open.has("sales")} sub={sales.sub} value={sales.value}>
              <Lines label="Nhu cầu bán và hàng có để bán" lines={sales.lines} />
              <p className="qs-conclusion">{sales.conclusion}</p>
              {sales.notes.map((note) => <p className="qs-note" key={note}>{note}</p>)}
              {sales.source.length > 0 && (
                <Deeper onToggle={() => toggle("salesSource")} open={open.has("salesSource")} title="Xem cách xác định hàng có thể bán">
                  <Facts facts={sales.source} label="Cách xác định hàng có thể bán" />
                </Deeper>
              )}
              <GuideLink section="so-luong-de-xuat-nhap" small>Tìm hiểu cách tính số lượng nhập</GuideLink>
            </PartRow>
          )}
          {reserve && (
            <PartRow label="Bổ sung để đạt mức dự phòng" onToggle={() => toggle("reserve")} open={open.has("reserve")} sub={[reserve.sub]} value={reserve.value}>
              {reserve.lines.length > 0 && <Lines label="Mức dự phòng" lines={reserve.lines} />}
              {reserve.text.map((line) => <p key={line}>{line}</p>)}
              {reserve.basis ? (
                <Deeper onToggle={() => toggle("reserveBasis")} open={open.has("reserveBasis")} title="Xem căn cứ tính dự phòng">
                  {reserve.basis.lead.map((line) => <p className="qs-note" key={line}>{line}</p>)}
                  {reserve.basis.level && <Facts facts={[reserve.basis.level]} label="Mức đáp ứng mục tiêu" />}
                  {reserve.basis.target && <p className="qs-note">{reserve.basis.target}</p>}
                  {reserve.basis.facts.length > 0 && <Facts facts={reserve.basis.facts} label="Căn cứ tính dự phòng" />}
                  {reserve.basis.lines.map((line) => <p className="qs-note" key={line}>{line}</p>)}
                  <GuideLink section="ton-kho-du-phong" small>Tìm hiểu cách tính tồn kho dự phòng</GuideLink>
                </Deeper>
              ) : <GuideLink section="ton-kho-du-phong" small>Tìm hiểu cách tính tồn kho dự phòng</GuideLink>}
            </PartRow>
          )}
          {terms && (
            <PartRow label={terms.label} onToggle={() => toggle("terms")} open={open.has("terms")} sub={terms.sub ? [terms.sub] : []} value={terms.value}>
              {terms.detail && (
                <>
                  <Lines label="Các bước điều chỉnh số lượng" lines={terms.detail.steps} />
                  {terms.detail.notes.map((note) => <p className="qs-note" key={note}>{note}</p>)}
                </>
              )}
            </PartRow>
          )}
        </div>
      )}
      {split.missedBefore && <p className="qs-note">{MISSED_BEFORE}</p>}
      {split.rounding && <p className="qs-note">{ROUNDING_NOTE}</p>}
      <div className="qs-day">{split.day.map((line) => <p key={line}>{line}</p>)}</div>
      {split.planLink && onShowPlan && (
        <button className="qs-plan" onClick={onShowPlan} type="button">Xem kế hoạch nhập hàng <ArrowRight aria-hidden="true" size={15} /></button>
      )}
      {/* Whether these numbers were stored by an older way of counting or only lack a field cannot be told: said neutrally. */}
      {older && <Deeper onToggle={() => toggle("older")} open={open.has("older")} title="Xem thông tin tính toán hiện có">{older}</Deeper>}
    </div>
  );
}
