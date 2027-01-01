import { ArrowRight, ChevronDown } from "lucide-react";
import { useId, useState, type ReactNode } from "react";

import type { Fact } from "./quantity-breakdown";
import { MISSED_BEFORE, ROUNDING_NOTE, type FormulaLine, type QuantityFormula } from "./quantity-formula";
import { GuideLink } from "./guide-link";

type Part = "goods" | "reserve";

function Lines({ lines, label }: { lines: FormulaLine[]; label: string }) {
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

/** One input of the sum: its name and figure in the colour it has in the sum, what it is under it. */
function InputRow({ tone, label, value, text, children }: { tone: string; label: string; value: string; text: string[]; children?: ReactNode }) {
  return (
    <div className={`qf-input ${tone}`}>
      <div className="qf-input-head"><strong>{label}</strong><b>{value}</b></div>
      {text.map((line) => <p key={line}>{line}</p>)}
      {children}
    </div>
  );
}

/** A term of the sum: the operator, the figure and its name under it (beside it when the sum is set out in rows). */
function Term({ tone, op, word, figure, label }: { tone: string; op?: string; word?: string; figure: string; label: string }) {
  return (
    <div className={`qf-term ${tone}`}>
      <span className="qf-op">{op && <><span aria-hidden="true">{op}</span><span className="sr-only">{word}</span></>}</span>
      <b className="qf-figure">{figure}</b>
      <span className="qf-name">{label}</span>
    </div>
  );
}

/**
 * "Vì sao đề xuất nhập X?": the three inputs, the sum they make and the ordering terms that take it to the quantity, all
 * seen at once; only the grounds of an input that has more to it open one step further.
 */
export function QuantityFormulaView({ formula, onShowPlan }: {
  formula: QuantityFormula;
  /** Opens the plan of ordering where it is in the modal; absent when there is no plan to show. */
  onShowPlan?: () => void;
}) {
  const [open, setOpen] = useState<ReadonlySet<Part>>(new Set());
  const toggle = (part: Part) => setOpen((parts) => {
    const next = new Set(parts);
    if (next.has(part)) next.delete(part); else next.add(part);
    return next;
  });
  const { demand, goods, reserve, need, partial, unit } = formula;
  const basis = reserve?.basis;
  return (
    <div className="qs qf">
      {formula.period && <p className="qs-period">{formula.period}</p>}
      {formula.missedBefore && <p className="qs-note">{MISSED_BEFORE}</p>}
      {demand && goods && reserve && need ? (
        <>
          <div className="qf-inputs">
            <InputRow label="Nhu cầu bán" text={demand.text} tone="demand" value={demand.value} />
            <InputRow label="Hàng dự kiến có để bán" text={goods.text} tone="goods" value={goods.value}>
              {goods.detail && (
                <Deeper onToggle={() => toggle("goods")} open={open.has("goods")} title="Xem căn cứ lượng hàng có thể bán">
                  <Lines label="Căn cứ lượng hàng có thể bán" lines={goods.detail.lines} />
                  {goods.detail.notes.map((note) => <p className="qs-note" key={note}>{note}</p>)}
                  {goods.detail.source.length > 0 && <Facts facts={goods.detail.source} label="Cách xác định hàng có thể bán hiện tại" />}
                </Deeper>
              )}
            </InputRow>
            <InputRow label="Tồn kho dự phòng" text={reserve.text} tone="reserve" value={reserve.value}>
              {basis ? (
                <Deeper onToggle={() => toggle("reserve")} open={open.has("reserve")} title="Xem căn cứ dự phòng">
                  {basis.lines.length > 0 && <Lines label="Mức dự phòng" lines={basis.lines} />}
                  {basis.text.map((line) => <p key={line}>{line}</p>)}
                  {basis.lead.map((line) => <p className="qs-note" key={line}>{line}</p>)}
                  {basis.level && <Facts facts={[basis.level]} label="Mức đáp ứng mục tiêu" />}
                  {basis.target && <p className="qs-note">{basis.target}</p>}
                  {basis.facts.length > 0 && <Facts facts={basis.facts} label="Căn cứ tính dự phòng" />}
                  {basis.notes.map((line) => <p className="qs-note" key={line}>{line}</p>)}
                  <GuideLink section="ton-kho-du-phong" small>Tìm hiểu cách tính tồn kho dự phòng</GuideLink>
                </Deeper>
              ) : null}
            </InputRow>
          </div>
          <div aria-label="Phép tính lượng cần bổ sung" className="qf-sum" role="group">
            <div className="qf-eq">
              <Term figure={demand.figure} label="Nhu cầu bán" tone="demand" />
              <Term figure={goods.figure} label="Hàng có để bán" op="−" tone="goods" word="trừ" />
              <Term figure={reserve.figure} label="Dự phòng" op="+" tone="reserve" word="cộng" />
              <Term figure={need.figure} label="Cần bổ sung" op={need.approx ? "≈" : "="} tone="need" word={need.approx ? "xấp xỉ" : "bằng"} />
            </div>
            <p className="qf-unit">Đơn vị: {unit}{need.approx ? `. ${ROUNDING_NOTE}` : ""}</p>
          </div>
        </>
      ) : partial ? (
        <div className="qs-partial">
          <Facts facts={partial.facts} label="Lượng cần bổ sung và số đề xuất" />
          <p className="qs-note">{partial.line}</p>
        </div>
      ) : null}
      {!partial && (
        <div className="qf-result">
          {formula.terms && <p className="qf-terms">{formula.terms}</p>}
          <p className="qf-qty"><span>Đề xuất nhập</span><b>{`${formula.qty.toLocaleString("vi-VN", { maximumFractionDigits: 1 })} ${unit}`}</b></p>
        </div>
      )}
      {formula.day.length > 0 && <div className="qs-day">{formula.day.map((line) => <p key={line}>{line}</p>)}</div>}
      {formula.planLink && onShowPlan && (
        <button className="qs-plan" onClick={onShowPlan} type="button">Xem kế hoạch nhập hàng <ArrowRight aria-hidden="true" size={15} /></button>
      )}
    </div>
  );
}
