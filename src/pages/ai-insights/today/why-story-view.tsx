import { CalendarDays, Package, Truck } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { Spoken } from "./summary-block";
import type { StoryRow, WhyStory } from "./why-story";

function Rows({ rows, label }: { rows: StoryRow[]; label: string }) {
  if (rows.length === 0) return null;
  return (
    <dl aria-label={label} className="ws-rows">
      {rows.map((row) => <div className={row.tone ? `ws-${row.tone}` : undefined} key={row.label}><dt>{row.label}</dt><dd>{row.value}</dd></div>)}
    </dl>
  );
}

function Stage({ icon, title, children }: { icon: ReactNode; title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="ws-stage">
      <span aria-hidden="true" className="ws-icon">{icon}</span>
      <div className="ws-body">
        <h5>{title}</h5>
        {children}
      </div>
    </section>
  );
}

/** "Vì sao cần nhập hàng?" as it happens: now, if ordered today, after it lands; one frame, stages set apart lightly. */
export function WhyStoryView({ story, onRetry }: { story: WhyStory; onRetry?: () => void }) {
  const { now, today, after } = story;
  return (
    <div className="ws">
      <Stage icon={<Package size={16} />} title={now.title}>
        <p className={`ws-headline${now.empty ? " empty" : ""}`}>{now.headline}</p>
        {now.lines.map((line) => <Spoken className={line.tone ? `ws-line ${line.tone}` : "ws-line"} key={line.text} text={line.text} />)}
        {now.timeline && (
          <dl aria-label="Hạn đặt, thời gian giao và ngày hết hàng" className="ws-timeline">
            <div><dt>{now.timeline.order.label}</dt><dd>{now.timeline.order.value}</dd>{now.timeline.order.note && <dd className="ws-cond">{now.timeline.order.note}</dd>}</div>
            <div className="ws-lead"><dt>{now.timeline.lead}</dt><dd aria-hidden="true"><span className="ws-rail" /></dd></div>
            <div className="ws-out"><dt>{now.timeline.out.label}</dt><dd>{now.timeline.out.value}</dd>{now.timeline.out.note && <dd className="ws-cond">{now.timeline.out.note}</dd>}</div>
          </dl>
        )}
      </Stage>
      {today && (
        <Stage icon={<Truck size={16} />} title={today.title}>
          <Spoken className="ws-line" text={today.landing} />
          <Rows label="Nhu cầu và lượng hàng trước khi nhận" rows={today.rows} />
          {today.note && (
            <div className="ws-note" role={today.note.loading ? "status" : undefined}>
              <p>{today.note.text}</p>
              {today.note.retry && onRetry && <Button className="wo-retry" onClick={onRetry} size="sm" type="button" variant="outline">Thử lại</Button>}
            </div>
          )}
          {today.conclusion && <Spoken className={`ws-conclusion${today.conclusion.tone ? ` ${today.conclusion.tone}` : ""}`} text={today.conclusion.text} />}
        </Stage>
      )}
      {after && (
        <Stage icon={<CalendarDays size={16} />} title={after.title}>
          <Rows label="Nhu cầu bán và dự phòng sau khi nhận" rows={after.rows} />
          {after.need && <Spoken className="ws-line" text={after.need} />}
          {after.terms && <p className="ws-terms">{after.terms}</p>}
          <p className="ws-qty"><span>Đề xuất nhập</span><b>{after.qty}</b></p>
        </Stage>
      )}
    </div>
  );
}
