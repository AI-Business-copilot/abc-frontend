import { useEffect, useState, type CSSProperties } from "react";

import { Button } from "@/components/ui/button";

import type { ForecastDetail } from "@/api/ai-insights";
import { NOT_SPLIT, NO_SHOP_DATA, dayBreakdowns, weekSpan, weeksInOneYear, type AdjustOverview, type DayBreakdown } from "./adjust-summary";
import { appliedFactors, shareText } from "./applied-factors";
import { amountText, appliedFactorLines, appliedTotal, levelBasis, ROUNDED_NOTE, weekdayLabel, weekdayPattern, WEEKDAY_SHORT, type AppliedTotal, type LevelBasis, type LevelLimit, type WeekdayPattern } from "./applied-view";
import { EVENT_NAMES } from "../charts/forecast-explain";
import { ReplayWeeksChart, type ReplayWeekBar } from "../charts/replay-weeks-chart";
import { LevelChecks } from "./forecast-tab";
import { GuideLink } from "./guide-link";
import type { LevelCorrectionView } from "./level-correction";
import { NO_DAYS_NOTE } from "./quality-block";
import { GuideRow, InlineExpandContext } from "./summary-block";

/** The level basis's row, which block C's link and the forecast tab open and scroll to. */
export const LEVEL_BASIS_ID = "fc-adjust-level-basis";
/** The calendar of the days, which the forecast tab's link opens and scrolls to. */
export const DAYS_ID = "fc-adjust-days";

const isOne = (value: number) => Math.abs(value - 1) <= 1e-9;
const Amount = ({ value, unit }: { value: number; unit: string }) => <>{amountText(value)} <span className="aa-unit">{unit}</span></>;
const OTHER_NOTE = "Phương pháp trung bình 28 ngày không sử dụng các điều chỉnh theo từng ngày.";

/** Opens a row asked for from elsewhere, once it is there: scrolls its part into view and puts the focus on its button. */
function bringIn(id: string) {
  return window.setTimeout(() => {
    const panel = document.getElementById(id);
    const row = panel?.closest("section");
    row?.closest(".aa-part")?.scrollIntoView?.({ behavior: "smooth", block: "start" });
    row?.querySelector<HTMLElement>(":scope > button")?.focus({ preventScroll: true });
  }, 50);
}

/**
 * Block A, "Điều chỉnh đang áp dụng": the 28 days before and after, then what moved them, each part only when it applies:
 * the level correction with its direct basis, and the shop's factors day by day. What the adjustments did in past weeks is
 * block B's; what is tracked and eligible is block C's.
 */
export function AppliedAdjustments({ overview, detail, unit, levelAsk, shopAsk = 0, onShowTracked }: {
  overview: AdjustOverview; detail: ForecastDetail; unit: string;
  /** Counts the asks from block C and the forecast tab to open the level's basis; each new one opens it and scrolls to it. */
  levelAsk: number;
  /** Counts the asks from the forecast tab to open the calendar of the days; each new one opens it and scrolls to it. */
  shopAsk?: number;
  /** Opens block C's list at the factors eligible without a day in this period. */
  onShowTracked: () => void;
}) {
  const [open, setOpen] = useState<ReadonlySet<"basis" | "days">>(new Set());
  const flip = (which: "basis" | "days") => setOpen((value) => { const next = new Set(value); if (!next.delete(which)) next.add(which); return next; });
  const view = appliedFactors(detail);
  const total = appliedTotal(overview, detail, unit);
  const level = levelBasis(detail);
  const basisView = level.state === "applied" || level.state === "off" ? level.view : null;
  const hasBasis = basisView !== null;
  useEffect(() => {
    if (!levelAsk || !hasBasis) return;
    setOpen((value) => new Set(value).add("basis"));
    const timer = bringIn(LEVEL_BASIS_ID);
    return () => window.clearTimeout(timer);
  }, [levelAsk, hasBasis]);
  useEffect(() => {
    if (!shopAsk || !overview.shop.open) return;
    setOpen((value) => new Set(value).add("days"));
    const timer = bringIn(DAYS_ID);
    return () => window.clearTimeout(timer);
  }, [shopAsk, overview.shop.open]);

  const pattern = weekdayPattern(detail, view);
  const shopPart = view.kind === "model" && overview.shop.open;
  const levelFirst = level.state === "applied" || level.state === "unmatched";
  // With no shop's part between them, a short line on the level follows the total without a rule of its own.
  const levelPart = (
    <LevelPart basis={level} onToggle={() => flip("basis")} open={open.has("basis")} plain={!shopPart && !levelFirst} unit={unit} />
  );
  return (
    <InlineExpandContext.Provider value>
      <div className="aa-parts">
        <TotalPart period={overview.totals.period} total={total} unit={unit} />
        {levelFirst && levelPart}
        {shopPart && (
          <ShopPart detail={detail} lines={appliedFactorLines(view)} movesTotal={total.mode === "chain" || (total.mode === "pair" && !levelFirst)}
            onToggle={() => flip("days")} open={open.has("days")} pattern={pattern} separated={view.separated} unit={unit} />
        )}
        {(view.kind === "unknown" || (view.kind === "model" && !view.days)) && total.mode !== "noServed" && <p className="aa-note aa-part-note">{NO_SHOP_DATA}</p>}
        {!levelFirst && levelPart}
        {view.kind === "other" && <p className="aa-note aa-part-note">{OTHER_NOTE}</p>}
        {overview.idle.length > 0 && (
          <p className="aa-idle">
            Có điều chỉnh đã đủ điều kiện nhưng chưa áp dụng trong kỳ này.{" "}
            <Button className="sb-link" onClick={onShowTracked} size="sm" type="button" variant="link">Xem các điều chỉnh hệ thống theo dõi →</Button>
          </p>
        )}
      </div>
    </InlineExpandContext.Provider>
  );
}

/* ------------------------------------------------------------------ the total */

function TotalPart({ period, total, unit }: { period: string | null; total: AppliedTotal; unit: string }) {
  return (
    <div aria-label="Tổng dự báo 28 ngày" className={`aa-total ${total.mode}`} role="group">
      {period && <p className="aa-period">Kỳ dự báo 28 ngày · {period}</p>}
      {total.mode === "pair" && (
        <div className="aa-pair-box">
          <div className="aa-pair">
            <div><span>Trước điều chỉnh</span><strong><Amount unit={unit} value={total.base} /></strong></div>
            <span aria-hidden="true" className="aa-arrow">→</span>
            <div><span>Sau điều chỉnh</span><strong><Amount unit={unit} value={total.served} /></strong></div>
          </div>
          <p className="aa-change">{total.change}</p>
          {total.rounded && <p className="aa-note">{ROUNDED_NOTE}</p>}
        </div>
      )}
      {total.mode === "chain" && (
        <div className="aa-chain-box">
          <ol aria-label="Tổng dự báo 28 ngày qua từng bước điều chỉnh" className="aa-chain">
            {total.steps.map((step, index) => (
              <li key={step.label}>
                {index > 0 && (
                  <span className="aa-step-move">
                    {total.moves[index - 1]}
                    <span aria-hidden="true" className="aa-arrow across">→</span><span aria-hidden="true" className="aa-arrow down">↓</span>
                  </span>
                )}
                <span className="aa-step"><span>{step.label}</span><strong><Amount unit={unit} value={step.value} /></strong></span>
              </li>
            ))}
          </ol>
          <p className="aa-change">{total.verdict}</p>
          {total.rounded && <p className="aa-note">{ROUNDED_NOTE}</p>}
        </div>
      )}
      {total.mode === "held" && (
        <p className="aa-held">{total.text}: <strong><Amount unit={unit} value={total.served} /></strong>.{total.spread && <> Lượng dự báo được phân bổ lại giữa các ngày.</>}</p>
      )}
      {total.mode === "noBase" && (
        <>
          <p className="aa-held">Dự báo 28 ngày đang dùng: <strong><Amount unit={unit} value={total.served} /></strong>.</p>
          <p className="aa-note">{total.text}</p>
        </>
      )}
      {(total.mode === "kept" || total.mode === "noServed") && <p className="aa-held">{total.text}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ the level correction */

function LevelPart({ basis, open, onToggle, plain, unit }: { basis: LevelBasis; open: boolean; onToggle: () => void; plain: boolean; unit: string }) {
  if (basis.state === "unknown") return <p className="aa-note aa-part-note">{basis.sentence}</p>;
  if (basis.state === "unmatched") {
    return (
      <section aria-label="Tự điều chỉnh mức bán" className="aa-part aa-level">
        <div className="aa-part-head"><h5>Tự điều chỉnh mức bán</h5><span className="aa-part-value">{basis.value}</span></div>
        <p className="aa-note">{basis.note}</p>
      </section>
    );
  }
  if (basis.state === "off") {
    return (
      <section aria-label="Tự điều chỉnh mức bán" className={`aa-part aa-level off${plain ? " plain" : ""}`}>
        <p>{basis.sentence}</p>
        {basis.view && <LevelBasisRow onToggle={onToggle} open={open} unit={unit} view={basis.view} />}
      </section>
    );
  }
  return (
    <section aria-label="Tự điều chỉnh mức bán" className="aa-part aa-level">
      <div className="aa-part-head"><h5>Tự điều chỉnh mức bán</h5><span className="aa-part-value">{basis.value}</span></div>
      <p>{basis.reason}</p>
      {basis.pooled && <p>{basis.pooled}</p>}
      {basis.limit && <LimitPair limit={basis.limit} />}
      <LevelBasisRow onToggle={onToggle} open={open} unit={unit} view={basis.view} />
    </section>
  );
}

/** The correction worked out beside the one applied, when the limits cut it, and the limit in one line. */
function LimitPair({ limit }: { limit: LevelLimit }) {
  return (
    <div className="aa-limit">
      <dl>
        <div><dt>Mức {limit.way} tính được</dt><dd>{limit.needed}</dd></div>
        <div><dt>Mức {limit.way} được áp dụng</dt><dd className="applied">{limit.applied}</dd></div>
      </dl>
      <p className="aa-note">{limit.note}</p>
    </div>
  );
}

/** The level's basis behind one row, closed at first: the weeks it was read from first, the conditions of this decision under them. */
function LevelBasisRow({ view, open, onToggle, unit }: { view: LevelCorrectionView; open: boolean; onToggle: () => void; unit: string }) {
  return (
    <div className="aa-deep">
      <GuideRow id={LEVEL_BASIS_ID} onToggle={onToggle} open={open} small title="Xem căn cứ tự điều chỉnh mức bán">
        <div className="aa-basis">
          {view.weeks.length > 0 && <LevelWeeks judged={view.checks[1]?.state !== "SKIPPED"} unit={unit} weeks={view.weeks} />}
          <div className="aa-checks">
            <h6>Điều kiện tính mức điều chỉnh</h6>
            <LevelChecks checks={view.checks} />
            <p className="aa-note">Các điều kiện được kiểm tra lần lượt; khi một điều kiện chưa đạt, các điều kiện sau chưa được xét.</p>
          </div>
          <GuideLink section="muc-ban" small>Tìm hiểu cách tính mức điều chỉnh</GuideLink>
        </div>
      </GuideRow>
    </div>
  );
}

type LevelWeek = LevelCorrectionView["weeks"][number];
const validDays = (days: unknown): days is number => typeof days === "number" && Number.isInteger(days) && days >= 1 && days <= 7;
const num = (value: number) => value.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
const RULE_NOTE = "Chỉ đối chiếu ngày thường còn hàng để bán, không khuyến mãi hoặc thuộc dịp lễ.";

/**
 * The weeks the level decision read, oldest first, the forecast before any adjustment against what sold on the same
 * ordinary days: a chart of the two, or a short table when a figure is missing or there is one week. Never block B's weeks.
 */
function LevelWeeks({ weeks, judged, unit }: { weeks: LevelWeek[]; judged: boolean; unit: string }) {
  const ordered = [...weeks].reverse();
  const withYear = !weeksInOneYear(weeks);
  const marked = judged && weeks.some((week) => week.recent);
  const drawable = ordered.length >= 2 && ordered.every((week) => Number.isFinite(week.predicted) && Number.isFinite(week.actual));
  const missing = weeks.some((week) => !validDays(week.days));
  const bars: ReplayWeekBar[] = ordered.map((week) => ({
    key: week.from, label: weekSpan(week.from, week.to, withYear), full: weekSpan(week.from, week.to, true),
    days: validDays(week.days) ? `${week.days}/7 ngày` : "—", predicted: week.predicted, actual: week.actual,
    ...(marked && week.recent ? { mark: "Gần nhất" } : {}),
  }));
  return (
    <div className="aa-weeks-part">
      <h6>Các tuần dùng để tự điều chỉnh mức bán</h6>
      {drawable ? <ReplayWeeksChart forecastName="Dự báo gốc" unit={unit} weeks={bars} /> : (
        <table className="aa-weeks">
          <caption className="sr-only">Các tuần dùng để tự điều chỉnh mức bán</caption>
          <thead><tr><th scope="col">Tuần</th>{!weeks.every((week) => !validDays(week.days)) && <th scope="col">Ngày được tính</th>}<th scope="col">Dự báo gốc</th><th scope="col">Thực bán</th></tr></thead>
          <tbody>{ordered.map((week, index) => (
            <tr key={week.from}>
              <th scope="row">{bars[index].label}{bars[index].mark && <small> · {bars[index].mark}</small>}</th>
              {!weeks.every((item) => !validDays(item.days)) && <td>{validDays(week.days) ? `${week.days}/7` : "—"}</td>}
              <td>{Number.isFinite(week.predicted) ? `${num(week.predicted)} ${unit}` : "—"}</td>
              <td>{Number.isFinite(week.actual) ? `${num(week.actual)} ${unit}` : "—"}</td>
            </tr>
          ))}</tbody>
        </table>
      )}
      <p className="aa-note">{RULE_NOTE}{missing ? ` ${NO_DAYS_NOTE}` : ""}</p>
      {marked && <p className="aa-note">“Gần nhất”: các tuần được xét sai lệch có cùng một phía hay không.</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ the shop's factors */

function ShopPart({ detail, pattern, lines, separated, movesTotal, open, onToggle, unit }: {
  detail: ForecastDetail; pattern: WeekdayPattern | null; lines: string[]; separated: boolean; movesTotal: boolean;
  open: boolean; onToggle: () => void; unit: string;
}) {
  const calendar = (
    <div className="aa-deep">
      <GuideRow id={DAYS_ID} onToggle={onToggle} open={open} small title="Xem lịch điều chỉnh từng ngày">
        <DayCalendar detail={detail} unit={unit} />
      </GuideRow>
    </div>
  );
  if (pattern) {
    return (
      <section aria-label="Điều chỉnh dự báo theo thứ trong tuần" className="aa-part aa-shop">
        <div className="aa-part-head"><h5>Điều chỉnh dự báo theo thứ trong tuần</h5></div>
        <p className="aa-note">Mức thay đổi dự báo tính chung cho các ngày cùng thứ, chưa tính tự điều chỉnh mức bán.</p>
        <WeekdayChart pattern={pattern} />
        {pattern.uneven && <p className="aa-note">Mức điều chỉnh của các ngày cùng thứ khác nhau giữa các tuần; xem mức của từng ngày trong lịch.</p>}
        {calendar}
      </section>
    );
  }
  const title = movesTotal ? "Điều chỉnh theo dữ liệu cửa hàng" : "Phân bổ lại dự báo theo ngày";
  return (
    <section aria-label={title} className="aa-part aa-shop">
      <div className="aa-part-head"><h5>{title}</h5></div>
      <p>Hệ thống dùng đặc điểm bán hàng của cửa hàng để điều chỉnh lượng dự báo theo ngày.</p>
      {lines.length > 0 && <ul className="aa-factor-lines">{lines.map((line) => <li key={line}>{line}</li>)}</ul>}
      {!separated && <p className="aa-note">Chưa xác định được điều chỉnh riêng của từng yếu tố. Các ngày trong kỳ có mức điều chỉnh khác nhau; xem lịch điều chỉnh từng ngày.</p>}
      {calendar}
    </section>
  );
}

const pctWords = (share: number) => shareText(1 + share, true);

/**
 * Seven bars about one zero line, the same scale on both sides, the share beside each: where a bar sits says up or down, not
 * its colour. Each bar takes the focus and tells its days and, when they differ, the least and most a day was moved.
 */
function WeekdayChart({ pattern }: { pattern: WeekdayPattern }) {
  const top = Math.max(0.05, ...pattern.bars.map((bar) => Math.abs(bar.share ?? 0)));
  return (
    <ul aria-label="Mức thay đổi dự báo theo thứ trong tuần" className="aa-wd-chart">
      {pattern.bars.map((bar) => {
        const share = bar.share;
        const height = share === null ? 0 : (Math.abs(share) / top) * 100;
        const range = Math.abs(bar.max - bar.min) > 0.005
          ? `Từng ngày: ${weekdayLabel(bar.min)} đến ${weekdayLabel(bar.max)}` : null;
        const spoken = `${bar.name.charAt(0).toUpperCase()}${bar.name.slice(1)}: ${share === null ? "chưa xác định" : pctWords(share).toLowerCase()}, ${bar.days} ngày trong kỳ${range ? `; ${range.toLowerCase()}` : ""}`;
        const side = share === null || Math.abs(share) < 1e-6 ? "zero" : share > 0 ? "up" : "down";
        return (
          <li aria-label={spoken} className={`aa-wd ${side}`} key={bar.weekday} style={{ "--f": height / 100 } as CSSProperties} tabIndex={0}>
            <span aria-hidden="true" className="aa-wd-pos">
              {side === "up" && <><i /><b>{weekdayLabel(share)}</b></>}
            </span>
            <span aria-hidden="true" className="aa-wd-neg">
              {side === "down" && <><i /><b>{weekdayLabel(share)}</b></>}
            </span>
            {side === "zero" && <b aria-hidden="true" className="aa-wd-zero">{weekdayLabel(share)}</b>}
            <span aria-hidden="true" className="aa-wd-name">{WEEKDAY_SHORT[bar.weekday]}</span>
            <span aria-hidden="true" className="aa-wd-tip" role="presentation">
              <strong>{bar.name.charAt(0).toUpperCase()}{bar.name.slice(1)} · {bar.days} ngày</strong>
              <span>{share === null ? "Chưa xác định" : pctWords(share)}</span>
              {range && <span>{range}</span>}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/* ------------------------------------------------------------------ the calendar */

const DAY_NAMES = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const ddmm = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const tone = (day: DayBreakdown) => (day.total === null ? "missing" : isOne(day.total) ? "zero" : day.total > 1 ? "up" : "down");

/**
 * The shop's factors day by day: one calendar of each day's multiplier as served; a day chosen opens under it with its
 * forecast before and after and the factors that make it, named only when the stored forecast accounts for them.
 */
function DayCalendar({ detail, unit }: { detail: ForecastDetail; unit: string }) {
  const days = dayBreakdowns(detail, EVENT_NAMES);
  const [picked, setPicked] = useState<string | null>(null);
  if (!days.length) return null;
  const lead = (new Date(`${days[0].date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const chosen = days.find((day) => day.date === picked) ?? null;
  const missing = days.some((day) => day.total === null);
  const split = days.every((day) => day.total === null || day.parts !== null);
  return (
    <div className="aa-calendar-wrap">
      <p className="aa-note">Mức thay đổi dự báo theo yếu tố cửa hàng, chưa tính tự điều chỉnh mức bán · {weekSpan(days[0].date, days[days.length - 1].date)}</p>
      {!split && <p className="aa-note">{NOT_SPLIT}</p>}
      {missing && <p className="aa-note">Một số ngày chưa có thông tin điều chỉnh. “—”: Chưa xác định mức điều chỉnh.</p>}
      <div aria-label="Mức điều chỉnh theo yếu tố của cửa hàng trong 28 ngày" className="aa-calendar" role="table">
        <div className="aa-cal-row" role="row">{WEEKDAY_SHORT.map((name) => <span className="aa-cal-head" key={name} role="columnheader">{name}</span>)}</div>
        {Array.from({ length: Math.ceil((lead + days.length) / 7) }, (_, week) => (
          <div className="aa-cal-row" key={week} role="row">
            {Array.from({ length: 7 }, (_, column) => {
              const day = days[week * 7 + column - lead];
              if (!day) return <span aria-hidden="true" className="aa-day empty" key={column} role="cell" />;
              const share = day.total === null ? "—" : shareText(day.total);
              const words = day.total === null ? "chưa xác định mức điều chỉnh" : shareText(day.total, true).toLowerCase();
              return (
                <span key={day.date} role="cell">
                  <button aria-label={`${ddmm(day.date)}: ${words}`} aria-pressed={picked === day.date} className={`aa-day ${tone(day)}`} onClick={() => setPicked(day.date)} type="button">
                    <time dateTime={day.date}>{ddmm(day.date)}</time>
                    <strong>{share}</strong>
                  </button>
                </span>
              );
            })}
          </div>
        ))}
      </div>
      {chosen ? <DayDetail day={chosen} unit={unit} /> : <p className="aa-note">Chọn một ngày để xem chi tiết.</p>}
    </div>
  );
}

/** The chosen day: its forecast before and after, the level correction, and the shop's factors that make its multiplier. */
function DayDetail({ day, unit }: { day: DayBreakdown; unit: string }) {
  const name = `${DAY_NAMES[new Date(`${day.date}T00:00:00Z`).getUTCDay()]}, ${ddmm(day.date)}`;
  const extra = day.parts?.some((part) => part.key === "promotion" || part.key.startsWith("event-") || part.key.startsWith("overlap-"));
  const amount = (value: number) => <>{value > 0 && value < 0.005 ? "dưới 0,01" : value.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} <span className="aa-unit">{unit}</span></>;
  return (
    <section aria-label={`Chi tiết ngày ${name}`} className="aa-day-detail">
      <h6>{name}<span>Theo yếu tố cửa hàng: {day.total === null ? "Chưa xác định" : shareText(day.total)}</span></h6>
      {day.base !== null && day.served !== null ? (
        <div className="aa-day-pair">
          <div><span>Dự báo gốc</span><strong>{amount(day.base)}</strong></div>
          <span aria-hidden="true" className="aa-arrow">→</span>
          <div><span>Sau tất cả điều chỉnh</span><strong>{amount(day.served)}</strong></div>
        </div>
      ) : day.served !== null && <p>Dự báo sau tất cả điều chỉnh: <strong>{amount(day.served)}</strong></p>}
      {((day.scale !== null && !isOne(day.scale)) || !!day.parts?.length) && (
        <ul className="aa-day-parts">
          {day.scale !== null && !isOne(day.scale) && <li><span>Tự điều chỉnh mức bán</span><span>{shareText(day.scale, true)}</span></li>}
          {day.parts?.map((part) => (
            <li key={part.key}><span>{part.label}{part.sub && <small>{part.sub}</small>}</span><span>{shareText(part.value, true)}</span></li>
          ))}
        </ul>
      )}
      {day.parts === null && day.total !== null && !isOne(day.total) && <p className="aa-note">Chưa xác định được mức điều chỉnh của từng yếu tố trong ngày này.</p>}
      {day.limited !== null && day.total !== null && (
        <p className="aa-note">Hệ số tổng của ngày đã được giới hạn ở ×{day.total >= 1 ? "2" : "0,5"}; đây là hệ số cuối đã dùng, không cộng các tỷ lệ ở trên.</p>
      )}
      {day.served === 0 && day.total !== null && !isOne(day.total) && <p className="aa-note">Dự báo ngày này là 0, nên tỷ lệ chỉ là hệ số điều chỉnh, lượng dự báo không thay đổi.</p>}
      {extra && <p className="aa-note">Đây là điều chỉnh bổ sung lên dự báo gốc, không phải mức ảnh hưởng do mô hình AI ước tính.</p>}
    </section>
  );
}
