import { AlertTriangle, CheckCircle2 } from "lucide-react";

import type { Insight } from "@/api/ai-insights";
import { shopToday } from "../hide-utils";
import { shortDate, type CompareBar } from "./describe-finding";
import { assumedLanding, runDates, shortageRuns } from "./stock-summary";

/** One stretch of the timeline, in days from today; `to` is the day after the last one. */
export type TimelineSegment = { from: number; to: number; kind: "stock" | "short" | "later" };
/** A point on the timeline with its label right under it: `title` and `date` on one line, `note` under them. */
export type TimelineMark = { at: number; kind: "now" | "out" | "arrival"; title: string; date: string | null; note: string | null; row: number };
export type StockTimelineModel = {
  span: number;
  segments: TimelineSegment[];
  marks: TimelineMark[];
  rows: number;
  short: boolean;
  /** The shortage ends on a day only assumed for the goods on the way: the verdict is said as a condition. */
  assumed: boolean;
  verdict: string;
};

const dayCount = (value: number) => `${Math.round(value).toLocaleString("vi-VN")} ngày`;
/** "Dự kiến hết hàng: 05/01" → ["Dự kiến hết hàng", "05/01"]. */
const split = (label: string): [string, string | null] => {
  const match = /^(.*?):\s*(\d{2}\/\d{2})$/.exec(label);
  return match ? [match[1], match[2]] : [label, null];
};
/** Labels closer than this (share of the width) go on another row so they never overlap. */
const MIN_GAP = 0.24;

function arrivalMark(label: string, days: number): Pick<TimelineMark, "title" | "date" | "note"> {
  const [title, date] = split(label);
  const lower = title.toLocaleLowerCase("vi-VN");
  if (lower.includes("chưa rõ")) return { title: "Hàng về", date: "chưa rõ", note: "đơn đã quá ngày giao" };
  if (lower.includes("nếu đặt hôm nay")) return { title: "Hàng về", date, note: "nếu đặt hôm nay" };
  if (lower.includes("giao hàng")) return { title: "Hàng về", date, note: "theo đơn đã đặt" };
  return { title, date: date ?? `sau ${dayCount(days)}`, note: null };
}

/** Under "Nếu đặt hàng hôm nay" the guessed arrival is simply the day the goods are expected. */
function todayArrival(mark: Pick<TimelineMark, "title" | "date" | "note">, ifOrderedToday: boolean): Pick<TimelineMark, "title" | "date" | "note"> {
  return ifOrderedToday && mark.note === "nếu đặt hôm nay" ? { ...mark, title: "Dự kiến nhận hàng", note: null } : mark;
}

/**
 * The stock-risk card's compact timeline: from today, the days the stock lasts, the days the shelf would be empty
 * (from the day-by-day walk when the server sends it, otherwise between the stock-out and the arrival) and the day the
 * goods come. A later shortage the goods on the way do not cover is drawn lighter. Each label sits under its own point.
 */
/**
 * `okVerdict`: the sentence said instead of the usual one when the goods come in time. `ifOrderedToday`: the timeline sits
 * under "Nếu đặt hàng hôm nay", so today carries its date, the arrival is the one expected and the stock-out is said to
 * hold only without a new order.
 */
export type TimelineOptions = { okVerdict?: string; ifOrderedToday?: boolean };

export function stockTimeline(finding: Insight, bar: CompareBar, options: TimelineOptions = {}): StockTimelineModel {
  const { okVerdict, ifOrderedToday = false } = options;
  const { gapRun, laterRun } = shortageRuns(finding.supply);
  const out = Math.max(0, bar.a.days);
  const arrival = Math.max(0, bar.b.days);
  const gap: { from: number; to: number } | null = gapRun
    ? { from: gapRun.fromOffset, to: gapRun.toOffset + 1 }
    : bar.short ? { from: out, to: Math.max(out, arrival) } : null;
  const span = Math.max(1, Math.ceil(Math.max(out, arrival, gap?.to ?? 0, laterRun ? laterRun.fromOffset + 2 : 0)) + 1);

  const segments: TimelineSegment[] = [];
  if (out > 0) segments.push({ from: 0, to: Math.min(out, gap?.from ?? out), kind: "stock" });
  if (gap && gap.to > gap.from) segments.push({ from: gap.from, to: gap.to, kind: "short" });
  if (laterRun) segments.push({ from: laterRun.fromOffset, to: Math.min(span, laterRun.toOffset + 1), kind: "later" });

  const [outTitle, outDate] = split(bar.a.label);
  const outLower = outTitle.toLocaleLowerCase("vi-VN");
  const points: Array<Omit<TimelineMark, "row">> = [
    { at: 0, kind: "now", title: "Hôm nay", date: ifOrderedToday ? shortDate(shopToday()) : null, note: null },
    {
      at: out, kind: "out",
      title: outLower.includes("hết hàng") ? "Hết hàng" : outTitle,
      date: out === 0 ? "hôm nay" : outDate ?? `sau ${dayCount(out)}`,
      note: ifOrderedToday ? "nếu không nhập thêm" : outLower.includes("dự kiến") ? "dự kiến" : null,
    },
    { at: arrival, kind: "arrival", ...todayArrival(arrivalMark(bar.b.label, arrival), ifOrderedToday) },
  ];
  // Left to right; a label too close to the one before it on the same row moves down a row.
  const lastOnRow: number[] = [];
  const marks: TimelineMark[] = [...points].sort((a, b) => a.at - b.at).map((point) => {
    let row = 0;
    while (lastOnRow[row] !== undefined && (point.at - lastOnRow[row]) / span < MIN_GAP) row++;
    lastOnRow[row] = point.at;
    return { ...point, row };
  });

  const days = gapRun ? gapRun.toOffset - gapRun.fromOffset + 1 : null;
  const fine = !gap && !bar.short && !laterRun;
  // A shortage that ends on a day only assumed for the goods on the way (an order past its day, or without one) is said
  // with that assumption, never as a number of days that holds whatever happens.
  const landing = finding.supply && finding.supply.onOrder > 0 ? assumedLanding(finding.supply) : null;
  const period = gapRun ? (gapRun.from === gapRun.to ? `trong ngày ${shortDate(gapRun.from)}` : `từ ${shortDate(gapRun.from)} đến ${shortDate(gapRun.to)}`) : null;
  const verdict = landing && (gapRun || bar.short)
    ? period ? `Nếu hàng về ngày ${shortDate(landing.day)} như hệ thống tạm tính, có thể thiếu hàng ${period}` : "Ngày nhận hàng chỉ là tạm tính nên chưa xác định được thời gian thiếu hàng"
    : gapRun && days !== null ? `Có thể thiếu hàng khoảng ${dayCount(days)} (${runDates(gapRun)})` : fine && okVerdict ? okVerdict : bar.verdict;
  return {
    span, segments, marks, rows: Math.max(...marks.map((mark) => mark.row)) + 1,
    short: Boolean(gap) || bar.short || Boolean(laterRun),
    assumed: Boolean(landing && (gapRun || bar.short)),
    // Under an assumed day the later run rests on it as well: "sau đó" ties it to the same goods.
    verdict: laterRun
      ? landing && (gapRun || bar.short) ? `${verdict}; sau đó, nếu không đặt thêm, có thể thiếu tiếp từ ${shortDate(laterRun.from)}` : `${verdict}. Nếu không đặt thêm, có thể thiếu tiếp từ ${shortDate(laterRun.from)}`
      : verdict,
  };
}

const share = (value: number, span: number) => Math.min(100, Math.max(0, (value / span) * 100));
const pct = (value: number, span: number) => `${share(value, span)}%`;
/** Near the edges a label grows inwards so it is not cut off. */
const anchor = (at: number, span: number) => (share(at, span) < 12 ? "start" : share(at, span) > 88 ? "end" : "middle");
const ROW_REM = 2.35;

export function StockTimeline({ finding, bar, options }: { finding: Insight; bar: CompareBar; options?: TimelineOptions }) {
  const model = stockTimeline(finding, bar, options);
  const Icon = model.short ? AlertTriangle : CheckCircle2;
  return (
    <div className="td-compare td-timeline" role="group" aria-label="Diễn biến tồn kho từ hôm nay">
      <div aria-hidden="true" className="td-tl-track">
        {model.segments.map((segment) => (
          <i
            className={`td-tl-${segment.kind}`}
            key={`${segment.kind}-${segment.from}`}
            style={{ left: pct(segment.from, model.span), width: pct(Math.max(0.15, segment.to - segment.from), model.span) }}
          />
        ))}
        {model.marks.map((mark) => <b className={`td-tl-mark td-tl-${mark.kind}`} key={mark.kind} style={{ left: pct(mark.at, model.span) }} />)}
      </div>
      <ul className="td-tl-labels" style={{ height: `${model.rows * ROW_REM}rem` }}>
        {model.marks.map((mark) => (
          <li
            className={`td-tl-label td-tl-${mark.kind} td-tl-${anchor(mark.at, model.span)}`}
            key={mark.kind}
            style={{ left: pct(mark.at, model.span), top: `${mark.row * ROW_REM}rem` }}
          >
            <span><strong>{mark.title}</strong>{mark.date && <> {mark.date}</>}</span>
            {mark.note && <small>{mark.note}</small>}
          </li>
        ))}
      </ul>
      <ul className="td-tl-key">
        <li className="td-tl-stock">Còn hàng</li>
        {model.segments.some((segment) => segment.kind === "short") && <li className="td-tl-short">Thiếu hàng</li>}
        {model.segments.some((segment) => segment.kind === "later") && <li className="td-tl-later">Thiếu tiếp nếu không đặt thêm</li>}
      </ul>
      <p className={`td-verdict ${model.short ? "bad" : "good"}${model.assumed ? " assumed" : ""}`}><Icon aria-hidden="true" size={14} /> {model.verdict}</p>
    </div>
  );
}
