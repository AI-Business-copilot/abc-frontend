import { useEffect, useState, type ReactNode } from "react";
import { ChevronRight } from "lucide-react";

import { Button } from "@/components/ui/button";

import type { ForecastCorrection, ForecastDetail } from "@/api/ai-insights";
import { DERIVED_NOTE, NOT_SPLIT, dayBreakdowns, weekSpan, weeksInOneYear, type AdjustOverview, type AdjustRow, type DayBreakdown } from "./adjust-summary";
import { appliedScale, shareText } from "./applied-factors";
import { EVENT_NAMES } from "../charts/forecast-explain";
import { LevelChecks } from "./forecast-tab";
import { GuideLink } from "./guide-link";
import { LEVEL_RULE, levelCorrectionView } from "./level-correction";
import { NO_DAYS_NOTE } from "./quality-block";
import { GuideRow } from "./summary-block";

/** The level basis's panel, which block C's row opens and scrolls to. */
export const LEVEL_BASIS_ID = "fc-adjust-level-basis";

const isOne = (value: number) => Math.abs(value - 1) <= 1e-9;
const amount = (value: number, unit: string, digits = 1) => (
  <>{value > 0 && value < 0.5 * 10 ** -digits ? `dưới ${(10 ** -digits).toLocaleString("vi-VN")}` : value.toLocaleString("vi-VN", { maximumFractionDigits: digits })} <span className="aa-unit">{unit}</span></>
);
const pct = (share: number) => `${Math.round(Math.abs(share) * 100)}%`;

/**
 * Block A, "Điều chỉnh đang áp dụng": the 28 days before and after, then the level correction and the shop's factors as two
 * rows of one list, each opening its basis right under it. What the adjustments did in past weeks is block B's; what is
 * tracked and eligible is block C's.
 */
export function AppliedAdjustments({ overview, detail, correction, unit, levelAsk, shopAsk = 0, onShowTracked }: {
  overview: AdjustOverview; detail: ForecastDetail; correction?: ForecastCorrection; unit: string;
  /** Counts the asks from block C to open the level's basis; each new one opens it and scrolls to it. */
  levelAsk: number;
  /** Counts the asks from the forecast tab to open the calendar of the days; each new one opens it and scrolls to it. */
  shopAsk?: number;
  /** Opens block C's list at the factors eligible without a day in this period. */
  onShowTracked: () => void;
}) {
  const [open, setOpen] = useState<ReadonlySet<"steps" | "level" | "shop">>(new Set());
  const flip = (which: "steps" | "level" | "shop") => setOpen((value) => { const next = new Set(value); if (!next.delete(which)) next.add(which); return next; });
  useEffect(() => {
    if (!levelAsk || !overview.level.open) return;
    setOpen((value) => new Set(value).add("level"));
    // After the row has opened: its section, so the row's title shows above the basis.
    const timer = window.setTimeout(() => document.getElementById(LEVEL_BASIS_ID)?.closest("section")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    return () => window.clearTimeout(timer);
  }, [levelAsk, overview.level.open]);
  useEffect(() => {
    if (!shopAsk || !overview.shop.open) return;
    setOpen((value) => new Set(value).add("shop"));
    const timer = window.setTimeout(() => document.getElementById("fc-adjust-days")?.closest("section")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    return () => window.clearTimeout(timer);
  }, [shopAsk, overview.shop.open]);
  const { totals, level, shop } = overview;
  const scale = appliedScale(detail);
  const adjusted = level.on || shop.on;
  return (
    <>
      <div aria-label="Dự báo 28 ngày trước và sau điều chỉnh" className="aa-summary" role="group">
        {totals.period && <p className="aa-period">Dự báo 28 ngày · {totals.period}</p>}
        {totals.served !== null && totals.base !== null && totals.kind !== "kept" ? (
          <div className="aa-pair">
            <div><span>Dự báo gốc</span><strong>{amount(totals.base, unit)}</strong></div>
            <span aria-hidden="true" className="aa-arrow">→</span>
            <div><span>Sau điều chỉnh</span><strong>{amount(totals.served, unit)}</strong></div>
          </div>
        ) : totals.served !== null && (
          <div className="aa-single">
            {/* The period line already says "Dự báo 28 ngày": a label only when the adjusting is confirmed. */}
            {totals.kind === "noBase" && adjusted && <span>Dự báo sau điều chỉnh</span>}
            <strong>{amount(totals.served, unit)}</strong>
          </div>
        )}
        <p className="aa-change">{totals.change}</p>
        {totals.afterLevel !== null && totals.base !== null && totals.served !== null && (
          <div className={`aa-steps${open.has("steps") ? " open" : ""}`}>
            <button aria-controls="fc-adjust-steps" aria-expanded={open.has("steps")} className="aa-steps-head" onClick={() => flip("steps")} type="button">
              <span>Xem từng bước điều chỉnh</span><ChevronRight aria-hidden="true" className="aa-chevron" size={16} />
            </button>
            <div hidden={!open.has("steps")} id="fc-adjust-steps">
              {open.has("steps") && (
                <>
                  <dl aria-label="Dự báo 28 ngày sau từng bước điều chỉnh" className="aa-facts">
                    <div><dt>Dự báo gốc</dt><dd>{amount(totals.base, unit)}</dd></div>
                    <div><dt>Sau tự điều chỉnh mức bán</dt><dd>{amount(totals.afterLevel, unit)}</dd></div>
                    <div><dt>Sau khi áp dụng yếu tố của cửa hàng</dt><dd>{amount(totals.served, unit)}</dd></div>
                  </dl>
                  <p className="aa-note">Các điều chỉnh được tính kết hợp, không cộng trực tiếp các tỷ lệ phần trăm. {DERIVED_NOTE}</p>
                </>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="aa-rows">
        <AdjustRowItem id={LEVEL_BASIS_ID} onToggle={() => flip("level")} open={open.has("level")} panel="Căn cứ tự điều chỉnh mức bán" row={level} title="Tự điều chỉnh mức bán">
          <LevelPanel correction={correction} scale={scale} unit={unit} />
        </AdjustRowItem>
        <AdjustRowItem id="fc-adjust-days" onToggle={() => flip("shop")} open={open.has("shop")} panel="Lịch điều chỉnh từng ngày" row={shop} title="Yếu tố của cửa hàng">
          <DayCalendar detail={detail} unit={unit} />
        </AdjustRowItem>
      </div>

      {overview.idle.length > 0 && (
        <p className="aa-idle">
          Có điều chỉnh đã đủ điều kiện nhưng chưa áp dụng trong kỳ này.{" "}
          <Button className="sb-link" onClick={onShowTracked} size="sm" type="button" variant="link">Xem các điều chỉnh hệ thống theo dõi →</Button>
        </p>
      )}
    </>
  );
}

/** One kind of adjustment: its name and one line, its value at the end; the whole row opens its basis when it has one. */
function AdjustRowItem({ title, row, panel, id, open, onToggle, children }: {
  title: string; row: AdjustRow; panel: string; id: string; open: boolean; onToggle: () => void; children: ReactNode;
}) {
  const content = (
    <>
      <span className="aa-row-main"><strong>{title}</strong>{row.text && <small>{row.text}</small>}</span>
      <span className="aa-row-value">{row.value}</span>
    </>
  );
  return (
    <section aria-label={title} className={`aa-row${open ? " open" : ""}`}>
      {row.open ? (
        <button aria-controls={id} aria-expanded={open} aria-label={`${title}: ${row.value}. ${open ? "Ẩn" : "Xem"} ${panel.charAt(0).toLowerCase()}${panel.slice(1)}`} className="aa-row-head" onClick={onToggle} type="button">
          {content}<ChevronRight aria-hidden="true" className="aa-chevron" size={16} />
        </button>
      ) : <div className="aa-row-head static">{content}</div>}
      {row.open && (
        <div aria-label={panel} className="aa-panel" hidden={!open} id={id} role="region">
          {open && <><h5>{panel}</h5>{children}</>}
        </div>
      )}
    </section>
  );
}

/**
 * Why the level was or was not corrected: the decision first, what it is learned from and applied to, then the weeks and the
 * four conditions each behind its own row. All read from the stored decision; nothing is worked out again.
 */
function LevelPanel({ correction, scale, unit }: { correction?: ForecastCorrection; scale: number | null; unit: string }) {
  const [open, setOpen] = useState<ReadonlySet<"weeks" | "checks">>(new Set());
  const flip = (which: "weeks" | "checks") => setOpen((value) => { const next = new Set(value); if (!next.delete(which)) next.add(which); return next; });
  const view = levelCorrectionView(correction);
  if (!view || !correction) return null;
  const applied = correction.reason === "APPLIED";
  const used = scale ?? correction.scale;
  const up = used > 1;
  return (
    <div className="aa-level">
      {applied ? (
        <>
          <dl className="aa-facts"><div><dt>Mức điều chỉnh đang áp dụng</dt><dd>{shareText(used, true)}</dd></div></dl>
          {/* The weeks judged on one side are `recent`; `windows` only counts the valid weeks. */}
          <p>{correction.recent
            ? `Trong ${correction.recent} tuần đối chiếu gần nhất, số bán ở những ngày thường đều ${up ? "cao" : "thấp"} hơn dự báo gốc.`
            : `Các tuần đối chiếu gần đây có số bán ở ngày thường ${up ? "cao" : "thấp"} hơn dự báo gốc.`}</p>
          {view.limited && view.needed !== null && (
            <p>Mức tính được {view.needed > 1 ? "tăng" : "giảm"} khoảng {pct(view.needed - 1)}, nhưng mức áp dụng được giới hạn ở {pct(used - 1)}.</p>
          )}
          <p className="aa-note">Hệ thống học từ những ngày thường (không khuyến mãi, không thuộc dịp lễ, còn hàng để bán) và áp dụng mức này cho cả kỳ dự báo, kể cả ngày khuyến mãi hoặc dịp lễ.</p>
        </>
      ) : (
        <>
          <p><strong>Mức điều chỉnh chưa được áp dụng.</strong> {view.lead}</p>
          <p className="aa-note">Hệ thống chỉ đối chiếu những ngày thường: không khuyến mãi, không thuộc dịp lễ và còn hàng để bán.</p>
        </>
      )}
      <div className="aa-deep">
        {view.weeks.length > 0 && (
          <GuideRow onToggle={() => flip("weeks")} open={open.has("weeks")} small title="Xem các tuần dùng để đối chiếu">
            <LevelWeeks judged={view.checks[1]?.state !== "SKIPPED"} unit={unit} weeks={view.weeks} />
          </GuideRow>
        )}
        <GuideRow onToggle={() => flip("checks")} open={open.has("checks")} small title="Xem điều kiện và cách tính mức điều chỉnh">
          <LevelChecks checks={view.checks} />
          <p className="aa-note">Hệ thống kiểm tra các điều kiện lần lượt. Khi một điều kiện chưa đạt, những điều kiện tiếp theo chưa được xét.</p>
          {applied && (
            <>
              <dl className="aa-facts"><div><dt>Mức điều chỉnh áp dụng</dt><dd>{shareText(used, true)} <small>×{used.toLocaleString("vi-VN", { maximumFractionDigits: 4 })}</small></dd></div></dl>
              {view.limited && <p className="aa-note">Mức điều chỉnh được giới hạn trong khoảng ×{LEVEL_RULE.min.toLocaleString("vi-VN")}–×{LEVEL_RULE.max.toLocaleString("vi-VN")} để tránh thay đổi dự báo quá mạnh.</p>}
            </>
          )}
        </GuideRow>
      </div>
      <GuideLink section="muc-ban" small>Tìm hiểu cách tính mức điều chỉnh</GuideLink>
    </div>
  );
}

type LevelWeek = NonNullable<ReturnType<typeof levelCorrectionView>>["weeks"][number];
const validDays = (days: unknown): days is number => typeof days === "number" && Number.isInteger(days) && days >= 1 && days <= 7;

/** The weeks the level decision read, newest first: what sold against the forecast before any adjustment. */
function LevelWeeks({ weeks, judged, unit }: { weeks: LevelWeek[]; judged: boolean; unit: string }) {
  const withDays = weeks.some((week) => validDays(week.days));
  const missing = weeks.some((week) => !validDays(week.days));
  const gap = (week: LevelWeek) => {
    const diff = week.actual - week.predicted;
    if (!Number.isFinite(diff)) return "—";
    if (Math.abs(diff) < 1e-9) return "Bằng nhau";
    const size = Math.abs(diff) < 0.05 ? "dưới 0,1" : Math.abs(diff).toLocaleString("vi-VN", { maximumFractionDigits: 1 });
    const share = week.predicted > 0 ? ` (${(Math.abs(diff / week.predicted) * 100).toLocaleString("vi-VN", { maximumFractionDigits: 0 })}%)` : "";
    return `${diff > 0 ? "Cao" : "Thấp"} hơn ${size}${share}`;
  };
  const num = (value: number) => (Number.isFinite(value) ? value.toLocaleString("vi-VN", { maximumFractionDigits: 1 }) : "—");
  return (
    <>
      <div className="bd-table-wrap">
        <table className="bd-table aa-weeks">
          <caption className="sr-only">Các tuần dùng để quyết định tự điều chỉnh mức bán của dự báo hiện tại</caption>
          <thead><tr><th>Tuần</th>{withDays && <th>Ngày được tính</th>}<th>Dự báo gốc ({unit})</th><th>Thực bán ({unit})</th><th>Thực bán so với dự báo gốc</th></tr></thead>
          <tbody>{weeks.map((week) => (
            <tr className={judged && week.recent ? "fc-recent-week" : undefined} key={week.from}>
              <th scope="row">{weekSpan(week.from, week.to, !weeksInOneYear(weeks))}</th>
              {withDays && <td>{validDays(week.days) ? `${week.days}/7` : "—"}</td>}
              <td>{num(week.predicted)}</td>
              <td>{num(week.actual)}</td>
              <td>{gap(week)}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="aa-note">Mỗi tuần chỉ tính những ngày thường còn hàng để bán.{missing ? ` ${NO_DAYS_NOTE}` : ""}</p>
      {judged && weeks.some((week) => week.recent) && <p className="aa-note">Các tuần in đậm là những tuần được xét ở điều kiện “Sai lệch kéo dài về cùng một phía”.</p>}
    </>
  );
}

const WEEKDAY_SHORT = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const DAY_NAMES = ["Chủ Nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];
const ddmm = (date: string) => `${date.slice(8, 10)}/${date.slice(5, 7)}`;
const tone = (day: DayBreakdown) => (day.total === null ? "missing" : isOne(day.total) ? "zero" : day.total > 1 ? "up" : "down");

/**
 * The shop's factors day by day: one calendar of each day's multiplier as served, and the chosen day under it with its
 * forecast before and after and the factors that make it, named only when the stored forecast accounts for them.
 */
function DayCalendar({ detail, unit }: { detail: ForecastDetail; unit: string }) {
  const days = dayBreakdowns(detail, EVENT_NAMES);
  const first = days.find((day) => day.total !== null && !isOne(day.total)) ?? days.find((day) => day.total !== null) ?? null;
  const [picked, setPicked] = useState<string | null>(first?.date ?? null);
  if (!days.length) return null;
  const lead = (new Date(`${days[0].date}T00:00:00Z`).getUTCDay() + 6) % 7;
  const chosen = days.find((day) => day.date === picked) ?? null;
  const missing = days.some((day) => day.total === null);
  const split = days.every((day) => day.total === null || day.parts !== null);
  return (
    <div className="aa-calendar-wrap">
      <p className="aa-note">Các tỷ lệ trên lịch chỉ tính điều chỉnh theo yếu tố của cửa hàng · {weekSpan(days[0].date, days[days.length - 1].date)}</p>
      {!split && <p className="aa-note">{NOT_SPLIT}</p>}
      {missing && <p className="aa-note">Một số ngày chưa có thông tin điều chỉnh. “—”: Chưa xác định mức điều chỉnh.</p>}
      <div aria-label="Mức điều chỉnh theo yếu tố của cửa hàng trong 28 ngày tới" className="aa-calendar" role="table">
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
      {chosen && <DayDetail day={chosen} unit={unit} />}
      {days.some((day) => day.base !== null) && <p className="aa-note">{DERIVED_NOTE}</p>}
    </div>
  );
}

/** The chosen day: its forecast before and after, the level correction, and the shop's factors that make its multiplier. */
function DayDetail({ day, unit }: { day: DayBreakdown; unit: string }) {
  const name = `${DAY_NAMES[new Date(`${day.date}T00:00:00Z`).getUTCDay()]}, ${ddmm(day.date)}`;
  const extra = day.parts?.some((part) => part.key === "promotion" || part.key.startsWith("event-") || part.key.startsWith("overlap-"));
  return (
    <section aria-label={`Chi tiết ngày ${name}`} className="aa-day-detail">
      <h6>{name}<span>Theo yếu tố cửa hàng: {day.total === null ? "Chưa xác định" : shareText(day.total)}</span></h6>
      {day.base !== null && day.served !== null ? (
        <div className="aa-day-pair">
          <div><span>Dự báo gốc</span><strong>{amount(day.base, unit, 2)}</strong></div>
          <span aria-hidden="true" className="aa-arrow">→</span>
          <div><span>Sau tất cả điều chỉnh</span><strong>{amount(day.served, unit, 2)}</strong></div>
        </div>
      ) : day.served !== null && <p>Dự báo sau tất cả điều chỉnh: <strong>{amount(day.served, unit, 2)}</strong></p>}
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
