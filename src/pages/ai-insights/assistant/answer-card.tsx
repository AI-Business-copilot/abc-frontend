import { Suspense, lazy } from "react";
import { AlertTriangle, CheckCircle2, Info, XCircle } from "lucide-react";
import { Link } from "react-router-dom";

import type { AnswerV2 } from "@/api/assistant";
import { Button } from "@/components/ui/button";
import { changeTone, formatCell, timeOf } from "./format";

const AnswerChart = lazy(() => import("./answer-chart").then((module) => ({ default: module.AnswerChart })));
const ICONS = { good: CheckCircle2, warn: AlertTriangle, bad: XCircle, info: Info } as const;

type Props = { answer: AnswerV2; busy?: boolean; onFollowUp?: (followUp: AnswerV2["followUps"][number]) => void };

/** The one way every answer is shown: the conclusion first, then the numbers, then where they come from and what to do next. */
export function AnswerCard({ answer, busy = false, onFollowUp }: Props) {
  const Icon = ICONS[answer.tone];
  const { table, kpis, chart, basis } = answer;
  return (
    <div className={`qa-answer ${answer.tone}`}>
      <h3 className="qa-headline"><Icon aria-hidden="true" size={20} /> <span>{answer.headline}</span></h3>

      {kpis && kpis.length > 0 && (
        <div className="qa-kpis">
          {kpis.map((kpi) => (
            <article className={`qa-kpi ${kpi.tone ?? ""}`} key={kpi.label}>
              <span>{kpi.label}</span><strong>{kpi.value}</strong>{kpi.sub && <small>{kpi.sub}</small>}
            </article>
          ))}
        </div>
      )}

      {chart && <Suspense fallback={<p className="qa-hint" role="status">Đang tải biểu đồ…</p>}><AnswerChart chart={chart} /></Suspense>}

      {table && table.rows.length > 0 && (
        <div className="qa-table-block">
          <div className="bd-table-wrap">
            <table className="bd-table">
              <thead><tr>{table.columns.map((column) => <th key={column.key} scope="col">{column.label}</th>)}</tr></thead>
              <tbody>
                {table.rows.map((row, index) => (
                  <tr key={index}>
                    {table.columns.map((column) => {
                      const text = formatCell(row[column.key] ?? null, column.kind);
                      return <td className={column.kind === "change" ? `qa-change ${changeTone(text)}` : column.kind && column.kind !== "text" ? "qa-num" : ""} key={column.key}>{text}</td>;
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="qa-hint">
            {table.total > table.rows.length ? `Hiển thị ${table.rows.length} trên ${table.total} dòng. ` : ""}
            {table.link && <Link to={table.link.to}>{table.link.label}</Link>}
          </p>
        </div>
      )}

      <details className="qa-basis">
        <summary>Căn cứ của câu trả lời</summary>
        <dl>
          <div><dt>Dữ liệu dùng</dt><dd>{basis.sources.join("; ")}</dd></div>
          {basis.period && <div><dt>Thời gian</dt><dd>{basis.period}</dd></div>}
          <div><dt>Tính lúc</dt><dd>{timeOf(basis.asOf)}</dd></div>
        </dl>
        {basis.notes.length > 0 && <ul>{basis.notes.map((note) => <li key={note}>{note}</li>)}</ul>}
      </details>

      {(answer.actions.length > 0 || (answer.followUps.length > 0 && onFollowUp)) && (
        <div className="qa-next">
          {answer.actions.length > 0 && (
            <div className="qa-actions" aria-label="Việc nên làm tiếp">
              {answer.actions.map((action) => <Button asChild key={action.label} size="sm" variant="outline"><Link to={action.to}>{action.label}</Link></Button>)}
            </div>
          )}
          {onFollowUp && answer.followUps.length > 0 && (
            <div className="qa-followups" aria-label="Hỏi tiếp">
              <span>Hỏi tiếp:</span>
              {answer.followUps.map((followUp) => <button disabled={busy} key={`${followUp.intent}-${followUp.label}`} onClick={() => onFollowUp(followUp)} type="button">{followUp.label}</button>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
